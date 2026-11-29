# LIONCINEMA Production Deployment Guide

## 1. Environment Variables
Set the following server-side secrets (never expose in client bundles):
- `R2_ACCOUNT_ID`: Cloudflare account ID
- `R2_ENDPOINT`: `https://<account_id>.r2.cloudflarestorage.com`
- `R2_ACCESS_KEY_ID` & `R2_SECRET_ACCESS_KEY`: Least-privilege R2/S3 API token with read/write access limited to the media bucket
- `R2_BUCKET`: Target bucket name
- `R2_PUBLIC_CDN_URL`: Optional Cloudflare CDN domain for public poster/thumbnail delivery
- `MEDIA_SIGNING_SECRET`: 32+ byte cryptographic secret for local media URL signing

## 2. Database Provisioning & Security Rules
- Firestore is provisioned via `firebase-applet-config.json`.
- Deploy security rules with `npx eslint firestore.rules` followed by Firebase CLI or `DeployRules`.
- For standalone PostgreSQL deployments, use `prisma/schema.prisma` with `npx prisma migrate deploy`.

## 3. Cloud Storage CORS Configuration (Cloudflare R2 / S3)
Configure CORS on your R2/S3 bucket so mobile and desktop admin browsers can upload chunks directly via signed URLs:
```json
[
  {
    "AllowedOrigins": ["https://your-lioncinema-domain.com"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

## 4. Video Processing Worker & HLS
- Transcode master uploads into H.264/AAC HLS renditions (`360p`, `480p`, `720p`, `1080p`, `1440p`) using FFmpeg in a background worker triggered after `/api/storage/multipart/complete`.
- Store resulting `.m3u8` playlists and `.ts`/`.m4s` segments under private keys and serve via signed URLs or Cloudflare Signed Tokens.

## 5. Build, Domain, SSL & Backups
- Build frontend bundle: `npm run build`
- Start production server: `npm run start`
- Terminate TLS/SSL via Cloudflare proxy or Cloud Run managed certificates.
- Enable automated daily Firestore exports and R2 bucket object versioning for disaster recovery.
