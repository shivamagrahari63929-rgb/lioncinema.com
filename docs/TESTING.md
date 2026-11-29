# LIONCINEMA Testing Guide

## Automated Unit & Security Verification
Run the unit test suite covering storage key sanitization, path traversal protection, signed media token generation/expiry, and Firestore security Dirty Dozen definitions:
```bash
npm test
```

## Static Type-Checking & Build Verification
```bash
npm run lint
npm run build
npx eslint firestore.rules
```

## Manual Verification Matrix (Mobile, Tablet, Desktop)
1. **Admin Auth & RBAC:** Sign in as non-admin and verify `#/admin` blocks access; sign in as verified admin and verify full 18-section dashboard loads.
2. **Multipart Chunked Upload:** Upload a test `.mp4` file in Admin -> Upload Movie; test Pause, Resume, and Cancel controls; verify preview playback works.
3. **HLS Playback & Controls:** Open a published movie, verify adaptive quality menu, playback speed, subtitles menu, seek bar, and keyboard shortcuts (`Space`, `M`, `F`).
4. **Authorized Downloads:** Open a downloadable title and verify 15-minute signed URL generation and `downloadLogs` recording.
5. **Ad Placements & Consent:** Toggle Ad Consent in Footer Preferences and verify ads hide/show immediately; verify impressions/clicks update in Admin -> Ad Analytics.
