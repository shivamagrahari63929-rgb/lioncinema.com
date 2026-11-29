/**
 * LIONCINEMA Firestore Security Rules Test Specification (Dirty Dozen Suite)
 * Run with Firebase Emulator Suite (`@firebase/rules-unit-testing`) in CI/local verification.
 */
import assert from 'node:assert/strict';

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const dirtyDozenCases: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Privilege Escalation on User Create',
    collectionPath: 'users/user123',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Standard user attempts to create profile with role: "admin".'
  },
  {
    id: 2,
    name: 'Admin Registry Poisoning',
    collectionPath: 'admins/user123',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Non-admin attempts to add themselves to /admins.'
  },
  {
    id: 3,
    name: 'PII Cross-Read',
    collectionPath: 'users/userB/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'User A attempts to read User B private email and TOTP settings.'
  },
  {
    id: 4,
    name: 'Draft Movie Leak',
    collectionPath: 'movies/draft_movie_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Visitor attempts to read unpublished draft movie.'
  },
  {
    id: 5,
    name: 'Shadow Ghost Field Injection',
    collectionPath: 'users/user123/watchlist/item_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User injects undeclared field isAdminOverride: true.'
  },
  {
    id: 6,
    name: 'Email Spoofing Attack',
    collectionPath: 'movies/movie_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Caller with admin email but email_verified: false tries to publish movie.'
  },
  {
    id: 7,
    name: 'ID Poisoning',
    collectionPath: 'users/user123/watchlist/..invalid..id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Document ID violates ^[a-zA-Z0-9_\\-]+$ regex.'
  },
  {
    id: 8,
    name: 'Timestamp Forgery',
    collectionPath: 'users/user123/watchlist/item_2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Client supplies past timestamp instead of request.time.'
  },
  {
    id: 9,
    name: 'Orphaned Episode Creation',
    collectionPath: 'series/nonexistent_series/episodes/ep_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Episode created when parent /series document does not exist.'
  },
  {
    id: 10,
    name: 'Takedown Pre-Resolution Spoofing',
    collectionPath: 'takedownRequests/req_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Public caller attempts to submit takedown with status: "resolved".'
  },
  {
    id: 11,
    name: 'Watchlist Ownership Hijack',
    collectionPath: 'users/userB/watchlist/item_3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User A attempts to write into User B watchlist.'
  },
  {
    id: 12,
    name: 'Audit Log Tampering',
    collectionPath: 'auditLogs/log_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    description: 'Attempt to delete immutable security audit logs.'
  }
];

assert.equal(dirtyDozenCases.length, 12);
