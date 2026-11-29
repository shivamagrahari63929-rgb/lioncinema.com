import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const VAULT_ROOT = path.resolve(process.cwd(), '.lioncinema_vault');
const CHUNKS_ROOT = path.join(VAULT_ROOT, '_chunks');
const FILES_ROOT = path.join(VAULT_ROOT, 'files');

fs.mkdirSync(CHUNKS_ROOT, { recursive: true });
fs.mkdirSync(FILES_ROOT, { recursive: true });

// Signing secret for expiring playback & download tokens
const SIGNING_SECRET =
  process.env.MEDIA_SIGNING_SECRET && process.env.MEDIA_SIGNING_SECRET.length >= 16
    ? process.env.MEDIA_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/vtt',
  'application/x-subrip',
]);

export const ALLOWED_EXTENSIONS = new Set([
  '.mp4',
  '.webm',
  '.mov',
  '.mkv',
  '.m3u8',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.vtt',
  '.srt',
]);

export interface StorageConfigStatus {
  configured: boolean;
  provider: 'r2' | 's3' | 'local_vault';
  bucket: string | null;
  region: string;
  endpointConfigured: boolean;
}

export function getStorageStatus(): StorageConfigStatus {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim() || null;
  const endpoint =
    process.env.R2_ENDPOINT?.trim() ||
    (process.env.R2_ACCOUNT_ID?.trim()
      ? `https://${process.env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com`
      : '');
  const region = process.env.S3_REGION?.trim() || 'auto';

  const configured = Boolean(accessKeyId && secretAccessKey && bucket && endpoint);
  return {
    configured,
    provider: configured ? (endpoint.includes('r2.cloudflarestorage.com') ? 'r2' : 's3') : 'local_vault',
    bucket,
    region,
    endpointConfigured: Boolean(endpoint),
  };
}

function getS3Client(): { client: S3Client; bucket: string } | null {
  const status = getStorageStatus();
  if (!status.configured || !status.bucket) {
    return null;
  }
  const endpoint =
    process.env.R2_ENDPOINT?.trim() ||
    `https://${process.env.R2_ACCOUNT_ID!.trim()}.r2.cloudflarestorage.com`;

  const client = new S3Client({
    region: status.region,
    endpoint,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!.trim(),
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!.trim(),
    },
  });

  return { client, bucket: status.bucket };
}

export function sanitizeStorageKey(rawKey: string): string {
  const cleaned = rawKey.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || !/^[a-zA-Z0-9_\-./]+$/.test(cleaned)) {
    throw new Error('Invalid storage key.');
  }
  return cleaned;
}

export function resolveVaultFile(storageKey: string): string {
  const safeKey = sanitizeStorageKey(storageKey);
  const resolved = path.resolve(FILES_ROOT, safeKey);
  if (!resolved.startsWith(FILES_ROOT + path.sep)) {
    throw new Error('Storage path traversal blocked.');
  }
  return resolved;
}

export function resolveChunkDir(uploadId: string): string {
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(uploadId)) {
    throw new Error('Invalid upload ID.');
  }
  const resolved = path.resolve(CHUNKS_ROOT, uploadId);
  if (!resolved.startsWith(CHUNKS_ROOT + path.sep)) {
    throw new Error('Chunk directory traversal blocked.');
  }
  return resolved;
}

const EXTENSION_TO_DEFAULT_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.vtt': 'text/vtt',
  '.srt': 'application/x-subrip',
};

function resolveValidatedMimeType(ext: string, rawMime: string): string {
  const cleanMime = rawMime.split(';')[0].trim().toLowerCase();
  if (!cleanMime || cleanMime === 'application/octet-stream') {
    return EXTENSION_TO_DEFAULT_MIME[ext] || cleanMime;
  }
  if (cleanMime === 'text/plain' && (ext === '.vtt' || ext === '.srt')) {
    return EXTENSION_TO_DEFAULT_MIME[ext];
  }
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(cleanMime)) {
    throw new Error(`Unsupported MIME type: ${rawMime}`);
  }
  return cleanMime;
}

export async function initiateMultipartUpload(params: {
  folder: 'videos' | 'posters' | 'backdrops' | 'subtitles' | 'ads';
  fileName: string;
  mimeType: string;
}): Promise<{
  uploadId: string;
  storageKey: string;
  provider: 'r2' | 's3' | 'local_vault';
}> {
  const ext = path.extname(params.fileName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file extension: ${ext}`);
  }
  const validatedMimeType = resolveValidatedMimeType(ext, params.mimeType);

  const baseName = path
    .basename(params.fileName, ext)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .slice(0, 48);
  const uniquePrefix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const storageKey = sanitizeStorageKey(`${params.folder}/${uniquePrefix}-${baseName || 'asset'}${ext}`);

  const s3 = getS3Client();
  if (s3) {
    const cmd = new CreateMultipartUploadCommand({
      Bucket: s3.bucket,
      Key: storageKey,
      ContentType: validatedMimeType,
    });
    const out = await s3.client.send(cmd);
    if (!out.UploadId) {
      throw new Error('Cloud storage did not return an UploadId.');
    }
    const status = getStorageStatus();
    return {
      uploadId: out.UploadId,
      storageKey,
      provider: status.provider,
    };
  }

  const uploadId = `local_${crypto.randomBytes(12).toString('hex')}`;
  const chunkDir = resolveChunkDir(uploadId);
  fs.mkdirSync(chunkDir, { recursive: true });
  fs.writeFileSync(
    path.join(chunkDir, 'meta.json'),
    JSON.stringify({ storageKey, mimeType: validatedMimeType, createdAt: Date.now() })
  );

  return {
    uploadId,
    storageKey,
    provider: 'local_vault',
  };
}

export async function signMultipartChunkUrl(params: {
  uploadId: string;
  storageKey: string;
  partNumber: number;
}): Promise<{ url: string; mode: 's3_presigned' | 'local_endpoint' }> {
  const safeKey = sanitizeStorageKey(params.storageKey);
  const s3 = getS3Client();
  if (s3 && !params.uploadId.startsWith('local_')) {
    const cmd = new UploadPartCommand({
      Bucket: s3.bucket,
      Key: safeKey,
      UploadId: params.uploadId,
      PartNumber: params.partNumber,
    });
    const url = await getSignedUrl(s3.client, cmd, { expiresIn: 900 });
    return { url, mode: 's3_presigned' };
  }

  return {
    url: `/api/storage/local-chunk/${encodeURIComponent(params.uploadId)}/${params.partNumber}`,
    mode: 'local_endpoint',
  };
}

export async function saveLocalChunk(uploadId: string, partNumber: number, data: Buffer): Promise<{ etag: string }> {
  const chunkDir = resolveChunkDir(uploadId);
  if (!fs.existsSync(chunkDir)) {
    throw new Error('Upload session not found.');
  }
  const chunkPath = path.join(chunkDir, `part_${String(partNumber).padStart(6, '0')}`);
  fs.writeFileSync(chunkPath, data);
  const etag = crypto.createHash('md5').update(data).digest('hex');
  return { etag };
}

export async function completeMultipartUpload(params: {
  uploadId: string;
  storageKey: string;
  parts: Array<{ partNumber: number; etag: string }>;
}): Promise<{ storageKey: string; byteSize: number; sha256: string }> {
  const safeKey = sanitizeStorageKey(params.storageKey);
  const dedupedParts = Array.from(
    new Map(params.parts.map((p) => [p.partNumber, p])).values()
  ).sort((a, b) => a.partNumber - b.partNumber);

  const s3 = getS3Client();
  if (s3 && !params.uploadId.startsWith('local_')) {
    await s3.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: s3.bucket,
        Key: safeKey,
        UploadId: params.uploadId,
        MultipartUpload: {
          Parts: dedupedParts.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
        },
      })
    );
    const head = await s3.client.send(
      new HeadObjectCommand({ Bucket: s3.bucket, Key: safeKey })
    );
    return {
      storageKey: safeKey,
      byteSize: Number(head.ContentLength || 0),
      sha256: head.ETag?.replace(/"/g, '') || '',
    };
  }

  const chunkDir = resolveChunkDir(params.uploadId);
  const destPath = resolveVaultFile(safeKey);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });

  const hash = crypto.createHash('sha256');
  const writeStream = fs.createWriteStream(destPath);
  let totalBytes = 0;

  try {
    for (const part of dedupedParts) {
      const chunkPath = path.join(chunkDir, `part_${String(part.partNumber).padStart(6, '0')}`);
      if (!fs.existsSync(chunkPath)) {
        throw new Error(`Missing chunk ${part.partNumber}`);
      }
      const buf = fs.readFileSync(chunkPath);
      totalBytes += buf.length;
      hash.update(buf);
      writeStream.write(buf);
    }

    await new Promise<void>((resolve, reject) => {
      writeStream.once('finish', () => resolve());
      writeStream.once('error', reject);
      writeStream.end();
    });
  } catch (err) {
    writeStream.destroy();
    fs.rmSync(destPath, { force: true });
    throw err;
  }

  fs.rmSync(chunkDir, { recursive: true, force: true });

  return {
    storageKey: safeKey,
    byteSize: totalBytes,
    sha256: hash.digest('hex'),
  };
}

export async function abortMultipartUpload(uploadId: string, storageKey: string): Promise<void> {
  const safeKey = sanitizeStorageKey(storageKey);
  const s3 = getS3Client();
  if (s3 && !uploadId.startsWith('local_')) {
    await s3.client.send(
      new AbortMultipartUploadCommand({
        Bucket: s3.bucket,
        Key: safeKey,
        UploadId: uploadId,
      })
    );
    return;
  }

  const chunkDir = resolveChunkDir(uploadId);
  if (fs.existsSync(chunkDir)) {
    fs.rmSync(chunkDir, { recursive: true, force: true });
  }
}

export async function uploadDirectSmallAsset(params: {
  folder: 'posters' | 'backdrops' | 'subtitles' | 'ads';
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{ storageKey: string; publicUrl: string }> {
  const ext = path.extname(params.fileName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error('Unsupported asset file extension.');
  }
  const validatedMimeType = resolveValidatedMimeType(ext, params.mimeType);
  const baseName = path
    .basename(params.fileName, ext)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .slice(0, 48);
  const storageKey = sanitizeStorageKey(
    `${params.folder}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${baseName || 'img'}${ext}`
  );

  const s3 = getS3Client();
  if (s3) {
    await s3.client.send(
      new PutObjectCommand({
        Bucket: s3.bucket,
        Key: storageKey,
        Body: params.buffer,
        ContentType: validatedMimeType,
      })
    );
    const cdn = process.env.R2_PUBLIC_CDN_URL?.trim();
    const publicUrl = cdn
      ? `${cdn.replace(/\/+$/, '')}/${storageKey}`
      : await createSignedMediaUrl(storageKey, 'stream');
    return { storageKey, publicUrl };
  }

  const destPath = resolveVaultFile(storageKey);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, params.buffer);
  const token = createMediaToken({ storageKey, mode: 'stream', expiresInSeconds: 86400 * 30 });
  return {
    storageKey,
    publicUrl: `/api/media/stream/${encodeURIComponent(token)}`,
  };
}

export function createMediaToken(params: {
  storageKey: string;
  mode: 'stream' | 'download';
  expiresInSeconds?: number;
  downloadName?: string;
}): string {
  const exp = Math.floor(Date.now() / 1000) + (params.expiresInSeconds ?? 900);
  const payload = JSON.stringify({
    k: sanitizeStorageKey(params.storageKey),
    m: params.mode,
    exp,
    n: params.downloadName || undefined,
  });
  const payloadB64 = Buffer.from(payload, 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyMediaToken(token: string): {
  storageKey: string;
  mode: 'stream' | 'download';
  downloadName?: string;
} {
  const segments = token.split('.');
  if (segments.length !== 2 || !segments[0] || !segments[1]) {
    throw new Error('Invalid media token.');
  }
  const [payloadB64, sig] = segments;
  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new Error('Media token signature mismatch.');
  }

  let payload: {
    k?: unknown;
    m?: unknown;
    exp?: unknown;
    n?: unknown;
  };
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
  } catch {
    throw new Error('Malformed media token payload.');
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.k !== 'string' ||
    (payload.m !== 'stream' && payload.m !== 'download') ||
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp)
  ) {
    throw new Error('Invalid media token claims.');
  }
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error('Media URL expired.');
  }
  return {
    storageKey: sanitizeStorageKey(payload.k),
    mode: payload.m,
    downloadName: typeof payload.n === 'string' ? payload.n : undefined,
  };
}

export async function createSignedMediaUrl(
  storageKey: string,
  mode: 'stream' | 'download',
  downloadName?: string
): Promise<string> {
  const safeKey = sanitizeStorageKey(storageKey);
  const s3 = getS3Client();
  if (s3) {
    const cmd = new GetObjectCommand({
      Bucket: s3.bucket,
      Key: safeKey,
      ...(mode === 'download' && downloadName
        ? { ResponseContentDisposition: `attachment; filename="${downloadName.replace(/"/g, '')}"` }
        : {}),
    });
    return getSignedUrl(s3.client, cmd, { expiresIn: 900 });
  }

  const token = createMediaToken({
    storageKey: safeKey,
    mode,
    expiresInSeconds: 900,
    downloadName,
  });
  return mode === 'download'
    ? `/api/media/download/${encodeURIComponent(token)}`
    : `/api/media/stream/${encodeURIComponent(token)}`;
}

export interface VaultObjectSummary {
  key: string;
  size: number;
  lastModified: string;
}

export async function listStorageObjects(): Promise<{
  provider: string;
  totalBytes: number;
  objectCount: number;
  objects: VaultObjectSummary[];
}> {
  const s3 = getS3Client();
  if (s3) {
    const res = await s3.client.send(
      new ListObjectsV2Command({ Bucket: s3.bucket, MaxKeys: 200 })
    );
    const objects = (res.Contents || []).map((obj) => ({
      key: obj.Key || '',
      size: Number(obj.Size || 0),
      lastModified: obj.LastModified ? obj.LastModified.toISOString() : new Date().toISOString(),
    }));
    const totalBytes = objects.reduce((sum, o) => sum + o.size, 0);
    return {
      provider: getStorageStatus().provider,
      totalBytes,
      objectCount: objects.length,
      objects,
    };
  }

  const objects: VaultObjectSummary[] = [];
  function walk(dir: string) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        const stats = fs.statSync(fullPath);
        const relKey = path.relative(FILES_ROOT, fullPath).replace(/\\/g, '/');
        objects.push({
          key: relKey,
          size: stats.size,
          lastModified: stats.mtime.toISOString(),
        });
      }
    }
  }
  walk(FILES_ROOT);

  return {
    provider: 'local_vault',
    totalBytes: objects.reduce((sum, o) => sum + o.size, 0),
    objectCount: objects.length,
    objects,
  };
}

export async function deleteStorageObject(storageKey: string): Promise<void> {
  const safeKey = sanitizeStorageKey(storageKey);
  const s3 = getS3Client();
  if (s3) {
    await s3.client.send(new DeleteObjectCommand({ Bucket: s3.bucket, Key: safeKey }));
    return;
  }
  const filePath = resolveVaultFile(safeKey);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}
