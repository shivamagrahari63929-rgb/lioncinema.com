# LIONCINEMA — Full-Stack OTT Streaming & Download Platform

**Tagline:** *Your Entertainment. Your Experience.*

LIONCINEMA is a production-oriented movie, web series, and documentary streaming and authorized download platform designed for mobile, tablet, and desktop browsers.

## Architecture Overview

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, `hls.js` adaptive bitrate streaming, Lucide React icons.
- **Backend Server (`server.ts`):** Express API handling Firebase ID token verification (`server/auth.ts`), Cloudflare R2 / S3 multipart chunked uploads & expiring signed playback/download URLs (`server/storage.ts`), rate limiting, security headers, `/sitemap.xml`, and `/robots.txt`.
- **Database & Auth:** Firebase Firestore (`firebase-blueprint.json`, `firestore.rules`) + Firebase Google Authentication with strict RBAC and PII isolation.
- **Reference SQL Schema:** Normalized PostgreSQL/Prisma schema included in `prisma/schema.prisma`.

## Project Structure

```
/
├── server.ts                     # Express backend + Vite middleware + SEO & media endpoints
├── server/
│   ├── auth.ts                   # Firebase RS256 ID token verifier & admin guard
│   └── storage.ts                # Cloudflare R2 / S3 multipart upload & local vault fallback
├── firestore.rules               # Hardened Eight-Pillar Firestore security rules
├── firebase-blueprint.json       # Entity & collection blueprint IR
├── prisma/schema.prisma          # Relational PostgreSQL/Prisma reference schema
├── src/
│   ├── App.tsx                   # Hash router, auth state, catalog & player orchestrator
│   ├── lib/
│   │   ├── firebase.ts           # Firebase SDK init, testConnection, handleFirestoreError
│   │   └── firestoreService.ts   # Firestore CRUD, subscriptions & demo seeding
│   ├── components/
│   │   ├── HomeView.tsx          # Hero banner & category carousels
│   │   ├── MovieDetailView.tsx   # Movie details, trailer & authorized download hub
│   │   ├── SeriesDetailView.tsx  # Seasons & episodes browser
│   │   ├── BrowseSearchView.tsx  # Debounced search, filters & pagination
│   │   ├── VideoPlayerModal.tsx  # HLS.js adaptive player with subtitles, PiP & resume
│   │   ├── AccountView.tsx       # Watchlist, history, privacy consent & deletion
│   │   ├── LegalPagesView.tsx    # 9 legal pages + DMCA / Contact / Grievance forms
│   │   ├── AdSlot.tsx            # Multi-placement ad renderer & sandboxed HTML5 tags
│   │   └── admin/
│   │       ├── AdminDashboard.tsx
│   │       └── ChunkedUploadEngine.tsx
└── tests/lioncinema.test.ts      # Unit tests for security, storage & signed media tokens
```

## Quick Start

1. `npm install`
2. Configure environment variables in `.env` (see `.env.example`) for Cloudflare R2/S3 object storage if desired. Without R2 credentials, uploads use the confined local chunked vault with byte-range streaming.
3. `npm run dev` (starts Express + Vite on `http://localhost:3000`).
4. Sign in with the configured Administrator Google account (`shivamagrahari63929@gmail.com`) and open `#/admin` to import the development demo catalog or upload authorized films.
