import assert from 'node:assert/strict';
import test from 'node:test';
import {
  abortMultipartUpload,
  createMediaToken,
  initiateMultipartUpload,
  resolveChunkDir,
  resolveVaultFile,
  sanitizeStorageKey,
  verifyMediaToken,
} from '../server/storage.ts';
import { dirtyDozenCases } from '../firestore.rules.test.ts';
import {
  deriveAdSenseVerificationStatus,
  isAdSenseCampaign,
  isSafeDestinationUrl,
  isValidAdSensePublisherId,
  isValidAdSenseSlotId,
  parseAdDimensions,
  resolveAdSource,
  sanitizeHtmlCreative,
  selectAdForPlacement,
} from '../src/lib/adsense.ts';
import type { Advertisement } from '../src/types/lioncinema.ts';

test('sanitizeStorageKey accepts safe nested asset keys', () => {
  const key = sanitizeStorageKey('/videos/170000-sample-film.mp4');
  assert.equal(key, 'videos/170000-sample-film.mp4');
});

test('sanitizeStorageKey rejects path traversal attempts', () => {
  assert.throws(() => sanitizeStorageKey('../etc/passwd'), /Invalid storage key/);
  assert.throws(() => sanitizeStorageKey('videos/../../secret.key'), /Invalid storage key/);
  assert.throws(() => sanitizeStorageKey('videos/file with spaces;rm -rf.mp4'), /Invalid storage key/);
});

test('resolveVaultFile and resolveChunkDir enforce directory confinement', () => {
  const safeFile = resolveVaultFile('posters/poster_01.jpg');
  assert.ok(safeFile.includes('posters'));
  assert.throws(() => resolveChunkDir('../outside'), /Invalid upload ID/);
});

test('signed media tokens verify valid payloads and reject tampering or expiry without crashing on length mismatch', () => {
  const token = createMediaToken({
    storageKey: 'videos/demo_film.mp4',
    mode: 'download',
    expiresInSeconds: 60,
    downloadName: 'demo-film-720p.mp4',
  });
  const decoded = verifyMediaToken(token);
  assert.equal(decoded.storageKey, 'videos/demo_film.mp4');
  assert.equal(decoded.mode, 'download');
  assert.equal(decoded.downloadName, 'demo-film-720p.mp4');

  const tampered = `${token.slice(0, -4)}AAAA`;
  assert.throws(() => verifyMediaToken(tampered), /signature mismatch|Invalid/);

  // Different length signature must throw clean mismatch error instead of RangeError
  const shortSigToken = `${token.split('.')[0]}.short`;
  assert.throws(() => verifyMediaToken(shortSigToken), /Media token signature mismatch/);

  // Malformed token segments must be rejected cleanly
  assert.throws(() => verifyMediaToken('not-a-valid-token'), /Invalid media token/);
  assert.throws(() => verifyMediaToken('a.b.c'), /Invalid media token/);

  const expired = createMediaToken({
    storageKey: 'videos/demo_film.mp4',
    mode: 'stream',
    expiresInSeconds: -10,
  });
  assert.throws(() => verifyMediaToken(expired), /expired/);
});

test('initiateMultipartUpload accepts browser fallback MIME types for valid extensions and rejects unsafe extensions', async () => {
  const mkvSession = await initiateMultipartUpload({
    folder: 'videos',
    fileName: 'festival-cut.mkv',
    mimeType: 'application/octet-stream',
  });
  try {
    assert.ok(mkvSession.storageKey.endsWith('.mkv'));
  } finally {
    await abortMultipartUpload(mkvSession.uploadId, mkvSession.storageKey);
  }

  const vttSession = await initiateMultipartUpload({
    folder: 'subtitles',
    fileName: 'english-subtitles.vtt',
    mimeType: 'text/plain',
  });
  try {
    assert.ok(vttSession.storageKey.endsWith('.vtt'));
  } finally {
    await abortMultipartUpload(vttSession.uploadId, vttSession.storageKey);
  }

  await assert.rejects(
    () =>
      initiateMultipartUpload({
        folder: 'videos',
        fileName: 'payload.html',
        mimeType: 'text/html',
      }),
    /Unsupported file extension/
  );
});

test('Firestore security Dirty Dozen specification covers all 12 adversarial cases', () => {
  assert.equal(dirtyDozenCases.length, 12);
});

test('AdSense Publisher ID and Slot ID validation enforces strict official formats', () => {
  assert.equal(isValidAdSensePublisherId('ca-pub-1234567890123456'), true);
  assert.equal(isValidAdSensePublisherId('ca-pub-123'), false);
  assert.equal(isValidAdSensePublisherId('pub-1234567890123456'), false);
  assert.equal(isValidAdSensePublisherId(''), false);

  assert.equal(isValidAdSenseSlotId('9876543210'), true);
  assert.equal(isValidAdSenseSlotId('12345'), false);
  assert.equal(isValidAdSenseSlotId('abc123456'), false);
});

test('resolveAdSource and isAdSenseCampaign preserve backward compatibility for direct ads', () => {
  assert.equal(
    resolveAdSource({ format: 'direct' }),
    'direct'
  );
  assert.equal(
    isAdSenseCampaign({ format: 'image_banner' }),
    false
  );
  assert.equal(
    resolveAdSource({ adSource: 'adsense', format: 'adsense', adsenseSlotId: '1234567890' }),
    'adsense'
  );
  assert.equal(
    isAdSenseCampaign({ adSource: 'adsense', format: 'adsense' }),
    true
  );
  assert.deepEqual(parseAdDimensions('728x90'), { width: 728, height: 90 });
  assert.deepEqual(parseAdDimensions('Responsive'), {});
});

test('selectAdForPlacement rotates fairly among direct ads and respects scheduling, device target, and AdSense completeness', () => {
  const baseAds: Advertisement[] = [
    {
      id: 'direct_1',
      adSource: 'direct',
      title: 'Direct Campaign One',
      advertiserName: 'Brand A',
      placement: 'below_navigation',
      format: 'direct',
      deviceTarget: 'all',
      active: true,
      impressions: 0,
      clicks: 0,
      createdBy: 'admin_1',
    },
    {
      id: 'direct_2',
      adSource: 'direct',
      title: 'Direct Campaign Two',
      advertiserName: 'Brand B',
      placement: 'below_navigation',
      format: 'image_banner',
      deviceTarget: 'all',
      active: true,
      impressions: 0,
      clicks: 0,
      createdBy: 'admin_1',
    },
    {
      id: 'adsense_incomplete',
      adSource: 'adsense',
      title: 'Incomplete AdSense',
      advertiserName: 'Google AdSense',
      placement: 'header_banner',
      format: 'adsense',
      deviceTarget: 'all',
      active: true,
      impressions: 0,
      clicks: 0,
      createdBy: 'admin_1',
    },
    {
      id: 'scheduled_future',
      adSource: 'direct',
      title: 'Future Promo',
      advertiserName: 'Brand C',
      placement: 'footer',
      format: 'direct',
      deviceTarget: 'desktop',
      startDate: '2099-01-01',
      active: true,
      impressions: 0,
      clicks: 0,
      createdBy: 'admin_1',
    },
  ];

  const first = selectAdForPlacement(baseAds, {
    placement: 'below_navigation',
    isMobile: false,
    adsenseEnabled: true,
    rotationCursor: 0,
    todayIso: '2026-11-28',
  });
  const second = selectAdForPlacement(baseAds, {
    placement: 'below_navigation',
    isMobile: false,
    adsenseEnabled: true,
    rotationCursor: 1,
    todayIso: '2026-11-28',
  });
  assert.equal(first?.id, 'direct_1');
  assert.equal(second?.id, 'direct_2');

  // Incomplete AdSense config must return undefined rather than crashing or rendering fake ads
  const suppressedAdSense = selectAdForPlacement(baseAds, {
    placement: 'header_banner',
    isMobile: false,
    adsenseEnabled: true,
    requireValidAdSenseConfig: true,
    todayIso: '2026-11-28',
  });
  assert.equal(suppressedAdSense, undefined);

  // Future scheduled campaign must not render today
  const scheduled = selectAdForPlacement(baseAds, {
    placement: 'footer',
    isMobile: false,
    adsenseEnabled: true,
    todayIso: '2026-11-28',
  });
  assert.equal(scheduled, undefined);
});

test('sanitizeHtmlCreative and isSafeDestinationUrl block arbitrary script execution and unsafe schemes', () => {
  const dirty = '<div onclick="alert(1)">Promo</div><script>fetch("https://evil.example")</script><a href="javascript:alert(2)">Click</a>';
  const clean = sanitizeHtmlCreative(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.ok(clean.includes('<div>Promo</div>'));

  assert.equal(isSafeDestinationUrl('https://example.com/offer'), true);
  assert.equal(isSafeDestinationUrl('#/legal/licensing'), true);
  assert.equal(isSafeDestinationUrl('javascript:alert(1)'), false);
  assert.equal(isSafeDestinationUrl('data:text/html,<script>alert(1)</script>'), false);

  assert.equal(deriveAdSenseVerificationStatus({ adsenseEnabled: true, publisherId: '' }), 'unconfigured');
  assert.equal(
    deriveAdSenseVerificationStatus({ adsenseEnabled: false, publisherId: 'ca-pub-1234567890123456' }),
    'pending_verification'
  );
  assert.equal(
    deriveAdSenseVerificationStatus({ adsenseEnabled: true, publisherId: 'ca-pub-1234567890123456' }),
    'configured'
  );
});

