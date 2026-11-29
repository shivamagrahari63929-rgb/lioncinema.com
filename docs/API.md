# LIONCINEMA Backend API Documentation

All protected endpoints require a valid Firebase ID token in the `Authorization: Bearer <idToken>` header issued to an email-verified administrator.

## Health & SEO
- `GET /api/health` — Returns service health and active storage mode (`r2`, `s3`, or `local_vault`).
- `GET /robots.txt` — Crawler rules disallowing `/admin` and pointing to `/sitemap.xml`.
- `GET /sitemap.xml` — Dynamic XML sitemap for storefronts and legal pages.

## Storage & Multipart Upload (Admin Only)
- `GET /api/storage/status` — Returns external cloud storage configuration status.
- `GET /api/storage/objects` — Lists stored media objects and calculates byte usage.
- `DELETE /api/storage/objects` — Body: `{ storageKey }`. Deletes an object from R2/S3 or vault.
- `POST /api/storage/multipart/initiate` — Body: `{ folder, fileName, mimeType, fileSize }`. Validates extension/MIME and returns `{ uploadId, storageKey, provider }`.
- `POST /api/storage/multipart/sign-part` — Body: `{ uploadId, storageKey, partNumber }`. Returns presigned S3/R2 `PUT` URL or local chunk endpoint.
- `PUT /api/storage/local-chunk/:uploadId/:partNumber` — Accepts binary chunk buffer when running in local vault mode.
- `POST /api/storage/multipart/complete` — Body: `{ uploadId, storageKey, parts }`. Assembles parts, verifies integrity, returns `{ storageKey, byteSize, sha256, previewUrl }`.
- `POST /api/storage/multipart/abort` — Body: `{ uploadId, storageKey }`. Cancels and cleans up chunks.
- `POST /api/storage/direct-asset` — Uploads posters, backdrops, subtitles (`.vtt`/`.srt`), or ad banners.

## Media Playback & Authorized Downloads
- `POST /api/media/authorize-playback` — Rate-limited. Returns an expiring signed playback URL (`expiresInSeconds: 900`).
- `POST /api/media/authorize-download` — Rate-limited. Checks `licenseAllowsDownload === true` before issuing a 15-minute expiring download URL.
- `GET /api/media/stream/:token` — Serves HMAC-verified media with HTTP `206 Partial Content` byte-range support.
- `GET /api/media/download/:token` — Serves HMAC-verified attachment download.
