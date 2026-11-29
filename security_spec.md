# LIONCINEMA Firestore Security Specification

## Data Invariants
1. **Identity & Privilege Separation**: Only the bootstrapped administrator (`shivamagrahari63929@gmail.com` with `email_verified == true`) or UIDs explicitly listed in `/admins/{uid}` possess administrative rights. Standard users cannot set `role: 'admin'` on their own `/users/{userId}` document or write to `/admins`.
2. **PII Isolation**: User email addresses and TOTP preferences live strictly in `/users/{userId}/private/info`, readable and writable only by the owner (`request.auth.uid == userId`) or an administrator.
3. **Publication Gate**: Draft, scheduled, unpublished, and archived movies, series, and episodes are never readable by non-admin visitors (`resource.data.publicationStatus == 'published' || isAdmin()`).
4. **Master Gate on Episodes**: Every episode under `/series/{seriesId}/episodes/{episodeId}` must verify that the parent `/series/{seriesId}` exists (`exists(...)`) on creation and inherits publication visibility or admin checks.
5. **Immutable Ownership & Timestamps**: `createdAt`, `uid`, `userId`, and `createdBy` fields are immutable after document creation. `createdAt == request.time` on creation and `updatedAt == request.time` on updates.
6. **Upload & Audit Protection**: `/uploadJobs` and `/auditLogs` are strictly restricted to verified administrators.
7. **Takedown & Contact Safety**: Visitors may submit a new `/takedownRequests/{requestId}` only with `status == 'pending'`, valid string bounds, and `createdAt == request.time`, while only administrators can read, list, update status, or delete requests.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Privilege Escalation on User Create**: Standard user attempts to create `/users/{uid}` with `role: 'admin'`.
2. **Admin Registry Poisoning**: Non-admin user attempts to create `/admins/{uid}`.
3. **PII Cross-Read**: Signed-in User A attempts `get` on `/users/userB/private/info`.
4. **Draft Movie Leak**: Unauthenticated user or non-admin user attempts `get` or `list` on `/movies/{id}` where `publicationStatus == 'draft'`.
5. **Shadow Ghost Field Injection**: User creates `/users/{uid}/watchlist/{itemId}` with an extra undeclared field `isAdminOverride: true`.
6. **Email Spoofing Attack**: Request with admin email claim but `email_verified: false` attempts to write to `/movies/{id}`.
7. **ID Poisoning**: Write attempt with a 300-character document ID containing invalid characters (`../hack`).
8. **Timestamp Forgery**: User creates `/users/{uid}/watchlist/{itemId}` with backdated `addedAt` instead of `request.time`.
9. **Orphaned Episode Creation**: Admin attempts to create `/series/nonexistent_series/episodes/ep1` where parent series does not exist.
10. **Takedown Pre-Resolution Spoofing**: Public caller attempts to create `/takedownRequests/{id}` with `status: 'resolved'`.
11. **Watchlist Ownership Hijack**: User A attempts to write `/users/userB/watchlist/{itemId}` with `userId: 'userB'` or `userId: 'userA'`.
12. **Audit Log Tampering**: Non-admin user attempts to create or delete `/auditLogs/{id}`.
