import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  optionalAuthMiddleware,
  requireAdminMiddleware,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createSignedMediaUrl,
  deleteStorageObject,
  getStorageStatus,
  initiateMultipartUpload,
  listStorageObjects,
  resolveVaultFile,
  saveLocalChunk,
  signMultipartChunkUrl,
  uploadDirectSmallAsset,
  verifyMediaToken,
} from './server/storage.ts';

const PORT = Number(process.env.PORT) || 3000;

// In-memory sliding window rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    if (rateBuckets.size > 5000) {
      for (const [bucketKey, entry] of rateBuckets.entries()) {
        if (now > entry.resetAt) {
          rateBuckets.delete(bucketKey);
        }
      }
    }
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Rate limit exceeded. Please try again shortly.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

function getMimeTypeForFile(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp4':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.mov':
      return 'video/quicktime';
    case '.mkv':
      return 'video/x-matroska';
    case '.m3u8':
      return 'application/vnd.apple.mpegurl';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.vtt':
      return 'text/vtt';
    case '.srt':
      return 'application/x-subrip';
    default:
      return 'application/octet-stream';
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Health Check
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'LIONCINEMA',
      storage: getStorageStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  // Storage status (public capability indicator without secrets)
  app.get('/api/storage/status', requireAdminMiddleware, (_req, res) => {
    res.json(getStorageStatus());
  });

  // List stored objects (Admin only)
  app.get('/api/storage/objects', requireAdminMiddleware, async (_req, res) => {
    try {
      const listing = await listStorageObjects();
      res.json(listing);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list storage.' });
    }
  });

  // Validate Google AdSense configuration & placement policy readiness (Admin only)
  app.post(
    '/api/ads/validate-adsense',
    requireAdminMiddleware,
    rateLimit(30, 60_000),
    (req, res) => {
      const schema = z.object({
        publisherId: z.string().max(64).optional(),
        slotId: z.string().max(64).optional(),
        format: z.enum(['auto', 'horizontal', 'vertical', 'rectangle']).optional(),
        responsive: z.boolean().optional(),
        placement: z
          .enum([
            'header_banner',
            'below_navigation',
            'hero_section',
            'between_rows',
            'sidebar',
            'movie_detail',
            'above_player',
            'below_player',
            'footer',
            'mobile_banner',
            'in_content',
          ])
          .optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          valid: false,
          error: 'Invalid AdSense validation payload.',
        });
        return;
      }
      const pubId = parsed.data.publisherId?.trim() || '';
      const slotId = parsed.data.slotId?.trim() || '';
      const publisherValid = /^ca-pub-\d{10,20}$/.test(pubId);
      const slotValid = !slotId || /^\d{6,20}$/.test(slotId);
      const placementPolicyNote =
        parsed.data.placement === 'above_player' || parsed.data.placement === 'below_player'
          ? 'Keep clear visual margin between ad unit and video controls to comply with AdSense accidental-click policies.'
          : 'Placement follows standard display spacing guidelines.';

      res.json({
        valid: publisherValid && slotValid,
        publisherValid,
        slotValid,
        hasSlotId: Boolean(slotId),
        scriptUrl: publisherValid
          ? `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(pubId)}`
          : null,
        placementPolicyNote,
        checkedAt: new Date().toISOString(),
      });
    }
  );

  // Delete object (Admin only)
  app.delete('/api/storage/objects', requireAdminMiddleware, async (req, res) => {
    const schema = z.object({ storageKey: z.string().min(1).max(500) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid storageKey.' });
      return;
    }
    try {
      await deleteStorageObject(parsed.data.storageKey);
      res.json({ deleted: true, storageKey: parsed.data.storageKey });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Delete failed.' });
    }
  });

  // Initiate multipart upload (Admin only)
  app.post(
    '/api/storage/multipart/initiate',
    requireAdminMiddleware,
    rateLimit(60, 60_000),
    async (req, res) => {
      const schema = z.object({
        folder: z.enum(['videos', 'posters', 'backdrops', 'subtitles', 'ads']),
        fileName: z.string().min(1).max(255),
        mimeType: z.string().min(1).max(120),
        fileSize: z.number().int().positive().max(15 * 1024 * 1024 * 1024), // 15 GB max
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid upload metadata.', details: parsed.error.flatten() });
        return;
      }

      try {
        const result = await initiateMultipartUpload(parsed.data);
        res.json(result);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Initiate failed.' });
      }
    }
  );

  // Sign part URL for chunked upload (Admin only)
  app.post(
    '/api/storage/multipart/sign-part',
    requireAdminMiddleware,
    rateLimit(500, 60_000),
    async (req, res) => {
      const schema = z.object({
        uploadId: z.string().min(4).max(200),
        storageKey: z.string().min(1).max(500),
        partNumber: z.number().int().min(1).max(10000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid chunk sign request.' });
        return;
      }
      try {
        const signed = await signMultipartChunkUrl(parsed.data);
        res.json(signed);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Signing failed.' });
      }
    }
  );

  // Local chunk receiver when R2/S3 credentials are not configured (Admin only)
  app.put(
    '/api/storage/local-chunk/:uploadId/:partNumber',
    requireAdminMiddleware,
    express.raw({ type: '*/*', limit: '25mb' }),
    async (req, res) => {
      const uploadId = String(req.params.uploadId || '');
      const partNumber = Number(req.params.partNumber);
      if (!Number.isInteger(partNumber) || partNumber < 1) {
        res.status(400).json({ error: 'Invalid part number.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty chunk payload.' });
        return;
      }
      try {
        const { etag } = await saveLocalChunk(uploadId, partNumber, req.body);
        res.setHeader('ETag', etag);
        res.json({ partNumber, etag, bytes: req.body.length });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Chunk write failed.' });
      }
    }
  );

  // Complete multipart upload (Admin only)
  app.post('/api/storage/multipart/complete', requireAdminMiddleware, async (req, res) => {
    const schema = z.object({
      uploadId: z.string().min(4).max(200),
      storageKey: z.string().min(1).max(500),
      parts: z
        .array(
          z.object({
            partNumber: z.number().int().min(1).max(10000),
            etag: z.string().min(1).max(200),
          })
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid completion payload.' });
      return;
    }
    try {
      const completed = await completeMultipartUpload(parsed.data);
      const previewUrl = await createSignedMediaUrl(completed.storageKey, 'stream');
      res.json({ ...completed, previewUrl });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Completion failed.' });
    }
  });

  // Abort multipart upload (Admin only)
  app.post('/api/storage/multipart/abort', requireAdminMiddleware, async (req, res) => {
    const schema = z.object({
      uploadId: z.string().min(4).max(200),
      storageKey: z.string().min(1).max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid abort payload.' });
      return;
    }
    try {
      await abortMultipartUpload(parsed.data.uploadId, parsed.data.storageKey);
      res.json({ aborted: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Abort failed.' });
    }
  });

  // Direct small asset upload for posters, backdrops, subtitles, ad banners (Admin only)
  app.post(
    '/api/storage/direct-asset',
    requireAdminMiddleware,
    express.raw({ type: '*/*', limit: '12mb' }),
    async (req, res) => {
      const folder = String(req.headers['x-asset-folder'] || 'posters') as
        | 'posters'
        | 'backdrops'
        | 'subtitles'
        | 'ads';
      const rawFileName = String(req.headers['x-file-name'] || 'asset.jpg');
      const fileName = path.basename(rawFileName).slice(0, 255) || 'asset.jpg';
      const mimeType = String(req.headers['content-type'] || 'application/octet-stream');

      if (!['posters', 'backdrops', 'subtitles', 'ads'].includes(folder)) {
        res.status(400).json({ error: 'Invalid folder.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty asset payload.' });
        return;
      }
      try {
        const result = await uploadDirectSmallAsset({
          folder,
          fileName,
          mimeType,
          buffer: req.body,
        });
        res.json(result);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Asset upload failed.' });
      }
    }
  );

  // Authorize streaming playback URL (expiring signed URL)
  app.post(
    '/api/media/authorize-playback',
    optionalAuthMiddleware,
    rateLimit(120, 60_000),
    async (req: AuthenticatedRequest, res) => {
      const schema = z.object({
        storageKey: z.string().min(1).max(500).optional(),
        externalStreamUrl: z.string().url().max(1000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid playback request.' });
        return;
      }

      try {
        if (parsed.data.storageKey) {
          const url = await createSignedMediaUrl(parsed.data.storageKey, 'stream');
          res.json({ playbackUrl: url, expiresInSeconds: 900 });
          return;
        }
        if (parsed.data.externalStreamUrl) {
          const u = new URL(parsed.data.externalStreamUrl);
          if (u.protocol !== 'https:' && u.protocol !== 'http:') {
            res.status(400).json({ error: 'Invalid stream protocol.' });
            return;
          }
          res.json({ playbackUrl: parsed.data.externalStreamUrl, expiresInSeconds: 900 });
          return;
        }
        res.status(404).json({ error: 'No media source configured.' });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Playback authorization failed.' });
      }
    }
  );

  // Authorize download URL (rate-limited, expiring signed URL)
  app.post(
    '/api/media/authorize-download',
    optionalAuthMiddleware,
    rateLimit(25, 60_000),
    async (req: AuthenticatedRequest, res) => {
      const schema = z.object({
        storageKey: z.string().min(1).max(500).optional(),
        externalUrl: z.string().url().max(1000).optional(),
        fileName: z.string().min(1).max(160),
        quality: z.enum(['480p', '720p', '1080p']),
        licenseAllowsDownload: z.boolean(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid download request.' });
        return;
      }
      if (!parsed.data.licenseAllowsDownload) {
        res.status(403).json({ error: 'Download not permitted by content license.' });
        return;
      }

      try {
        if (parsed.data.storageKey) {
          const downloadUrl = await createSignedMediaUrl(
            parsed.data.storageKey,
            'download',
            parsed.data.fileName
          );
          res.json({ downloadUrl, expiresInSeconds: 900 });
          return;
        }
        if (parsed.data.externalUrl) {
          const u = new URL(parsed.data.externalUrl);
          if (u.protocol !== 'https:' && u.protocol !== 'http:') {
            res.status(400).json({ error: 'Invalid download URL protocol.' });
            return;
          }
          res.json({ downloadUrl: parsed.data.externalUrl, expiresInSeconds: 900 });
          return;
        }
        res.status(404).json({ error: 'Download rendition unavailable.' });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Download authorization failed.' });
      }
    }
  );

  // Serve signed local vault stream with HTTP 206 Byte-Range support
  app.get('/api/media/stream/:token', (req, res) => {
    try {
      const decoded = verifyMediaToken(String(req.params.token));
      const filePath = resolveVaultFile(decoded.storageKey);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Media asset not found.' });
        return;
      }

      const stat = fs.statSync(filePath);
      const mime = getMimeTypeForFile(filePath);
      const range = req.headers.range;

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
        if (Number.isNaN(start) || start >= stat.size || end >= stat.size || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
          return;
        }
        const chunksize = end - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunksize,
          'Content-Type': mime,
          'Cache-Control': 'private, max-age=900',
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }

      res.writeHead(200, {
        'Content-Length': stat.size,
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, max-age=900',
      });
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Invalid stream token.' });
    }
  });

  // Serve signed local vault download
  app.get('/api/media/download/:token', (req, res) => {
    try {
      const decoded = verifyMediaToken(String(req.params.token));
      const filePath = resolveVaultFile(decoded.storageKey);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      const safeDownloadName = (decoded.downloadName || path.basename(filePath)).replace(/[^a-zA-Z0-9._-]/g, '_');
      res.download(filePath, safeDownloadName);
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Invalid download token.' });
    }
  });

  const resolveSafeBaseUrl = (req: Request): string => {
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl && /^https?:\/\//i.test(envUrl) && envUrl !== 'MY_APP_URL') {
      return envUrl.replace(/\/+$/, '');
    }
    const rawHost = String(req.get('host') || `localhost:${PORT}`);
    const safeHost = rawHost.replace(/[^a-zA-Z0-9.:_-]/g, '');
    const proto = req.protocol === 'https' ? 'https' : 'http';
    return `${proto}://${safeHost || `localhost:${PORT}`}`;
  };

  const escapeXml = (str: string): string =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  // SEO robots.txt
  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolveSafeBaseUrl(req);
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  // SEO XML sitemap
  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolveSafeBaseUrl(req);
    const routes = [
      '/',
      '/movies',
      '/series',
      '/search',
      '/legal/about',
      '/legal/privacy',
      '/legal/terms',
      '/legal/cookies',
      '/legal/copyright',
      '/legal/dmca',
      '/legal/licensing',
      '/legal/contact',
      '/legal/grievance',
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes
  .map(
    (route) => `  <url>
    <loc>${escapeXml(`${baseUrl}${route}`)}</loc>
    <changefreq>daily</changefreq>
    <priority>${route === '/' ? '1.0' : '0.8'}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;
    res.type('application/xml').send(xml);
  });

  // Vite middleware or static build serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LIONCINEMA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
