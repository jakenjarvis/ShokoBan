/**
 * Phase 4 Red Security TDD — Firestore Security Rules
 * 5 Data Invariants & Dirty Dozen 12 Attacks (security_spec.md / batch5-orchestrators-bootstrap-rules.md)
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type FirestoreRuleEvalContext,
  evaluateFirestoreRule,
} from './firestoreRulesEvaluator';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const NOW_MS = 1_700_000_000_000;
const FUTURE_MS = NOW_MS + 7 * 86_400_000;

function validChunkDoc(
  ownerId: string,
  scope: 'global' | 'case',
  caseId: string,
  chunkType: 'vault-config' | 'global-masters' | 'case-index' | 'case-chunk',
  overrides?: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  return {
    ownerId,
    scope,
    caseId,
    chunkType,
    revision: 1,
    suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
    aadCanonical: `${ownerId}|${scope}|${caseId}|${chunkType}|id|1`,
    saltBase64: 'c2FsdDEyMzQ1Njc4OTAxMjM0NTY=',
    aesIvBase64: 'YWVzSXYxMjM0NTY3OA==',
    xchachaNonceBase64: 'eGNoYWNoYU5vbmNlMTIzNDU2Nzg5MDEyMzQ=',
    ciphertextBase64: 'YWJjZGVmZ2hpamtsbW5vcA==',
    blockSize: 256,
    createdAt: NOW_MS,
    updatedAt: NOW_MS,
    ...overrides,
  };
}

function validShareDoc(
  ownerId: string,
  overrides?: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  return {
    ownerId,
    caseId: 'case-1',
    permission: 'view-only',
    revoked: false,
    maxViews: 3,
    viewCount: 0,
    expiresAt: FUTURE_MS,
    passcodeRequired: false,
    suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
    aadCanonical: `${ownerId}|share|case-1|share|s1|1`,
    saltBase64: 'c2FsdDEyMzQ1Njc4OTAxMjM0NTY=',
    aesIvBase64: 'YWVzSXYxMjM0NTY3OA==',
    xchachaNonceBase64: 'eGNoYWNoYU5vbmNlMTIzNDU2Nzg5MDEyMzQ=',
    ciphertextBase64: 'YWJjZGVmZ2hpamtsbW5vcA==',
    blockSize: 256,
    createdAt: NOW_MS,
    ...overrides,
  };
}

function makeOwnerLockDb(allowPublicSignup = false): FirestoreRuleEvalContext['db'] {
  return {
    'system/instanceConfig': {
      ownerUid: 'u1',
      allowPublicSignup,
      createdAt: NOW_MS - 10_000,
    },
  };
}

describe('Firestore Security Rules — Confirmation & Dirty Dozen 12 Attacks (Phase 4 Red)', () => {
  it('FSR-C01: allows first verified owner to create /system/instanceConfig with ownerUid == auth.uid', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'create',
      path: 'system/instanceConfig',
      auth: { uid: 'u1', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: {},
      incoming: {
        ownerUid: 'u1',
        allowPublicSignup: false,
        createdAt: NOW_MS,
      },
    });
    expect(decision).toBe('ALLOW');
  });

  it('FSR-C02: allows verified owner to create/read global and case chunks with valid fields and request.time', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const createGlobal = evaluateFirestoreRule(rules, {
      op: 'create',
      path: 'users/u1/global/vault-config',
      auth: { uid: 'u1', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
      incoming: validChunkDoc('u1', 'global', 'GLOBAL', 'vault-config'),
    });
    expect(createGlobal).toBe('ALLOW');

    const createCase = evaluateFirestoreRule(rules, {
      op: 'create',
      path: 'users/u1/cases/c1/chunks/idx',
      auth: { uid: 'u1', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
      incoming: validChunkDoc('u1', 'case', 'c1', 'case-index'),
    });
    expect(createCase).toBe('ALLOW');
  });

  it('FSR-C03: allows guest to get active share and increment viewCount by strictly +1 with lastAccessedAt == request.time', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const existingShare = validShareDoc('u1', { viewCount: 1, maxViews: 3 });

    const guestGet = evaluateFirestoreRule(rules, {
      op: 'get',
      path: 'shares/share-1',
      auth: null,
      requestTimeMs: NOW_MS,
      db: { ...makeOwnerLockDb(false), 'shares/share-1': existingShare },
    });
    expect(guestGet).toBe('ALLOW');

    const guestUpdate = evaluateFirestoreRule(rules, {
      op: 'update',
      path: 'shares/share-1',
      auth: null,
      requestTimeMs: NOW_MS,
      db: { ...makeOwnerLockDb(false), 'shares/share-1': existingShare },
      incoming: { ...existingShare, viewCount: 2, lastAccessedAt: NOW_MS },
    });
    expect(guestUpdate).toBe('ALLOW');
  });

  it('FSR-F01 (Dirty Dozen #1): denies unauthenticated vault read', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'get',
      path: 'users/u1/global/vault-config',
      auth: null,
      requestTimeMs: NOW_MS,
      db: {
        ...makeOwnerLockDb(false),
        'users/u1/global/vault-config': validChunkDoc('u1', 'global', 'GLOBAL', 'vault-config'),
      },
    });
    expect(decision).toBe('PERMISSION_DENIED');
  });

  it('FSR-F02 (Dirty Dozen #2): denies cross-tenant read by authenticated user u2 on u1 case chunk', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'get',
      path: 'users/u1/cases/c1/chunks/idx',
      auth: { uid: 'u2', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: {
        ...makeOwnerLockDb(true),
        'users/u1/cases/c1/chunks/idx': validChunkDoc('u1', 'case', 'c1', 'case-index'),
      },
    });
    expect(decision).toBe('PERMISSION_DENIED');
  });

  it('FSR-F03 (Dirty Dozen #3): denies non-owner u2 write when owner-only lock is active', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'create',
      path: 'users/u2/global/vault-config',
      auth: { uid: 'u2', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
      incoming: validChunkDoc('u2', 'global', 'GLOBAL', 'vault-config'),
    });
    expect(decision).toBe('PERMISSION_DENIED');
  });

  it('FSR-F04 (Dirty Dozen #4): denies deleting /system/instanceConfig', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'delete',
      path: 'system/instanceConfig',
      auth: { uid: 'u2', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
    });
    expect(decision).toBe('PERMISSION_DENIED');
  });

  it('FSR-F05 (Dirty Dozen #5): denies mutating ownerUid on /system/instanceConfig even by owner', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'update',
      path: 'system/instanceConfig',
      auth: { uid: 'u1', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
      incoming: {
        ownerUid: 'u2',
        allowPublicSignup: false,
        createdAt: NOW_MS - 10_000,
      },
    });
    expect(decision).toBe('PERMISSION_DENIED');
  });

  it('FSR-F06 (Dirty Dozen #6): denies write by authenticated user with email_verified == false', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'create',
      path: 'users/u1/global/vault-config',
      auth: { uid: 'u1', emailVerified: false },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
      incoming: validChunkDoc('u1', 'global', 'GLOBAL', 'vault-config'),
    });
    expect(decision).toBe('PERMISSION_DENIED');
  });

  it('FSR-F07 (Dirty Dozen #7): denies shadow field injection (isAdmin: true) via hasOnly', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'create',
      path: 'users/u1/global/vault-config',
      auth: { uid: 'u1', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
      incoming: validChunkDoc('u1', 'global', 'GLOBAL', 'vault-config', { isAdmin: true }),
    });
    expect(decision).toBe('PERMISSION_DENIED');
  });

  it('FSR-F08 (Dirty Dozen #8): denies invalid characters or >128 char ID poisoning', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const invalidChars = evaluateFirestoreRule(rules, {
      op: 'create',
      path: 'users/u1/global/invalid$id..',
      auth: { uid: 'u1', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
      incoming: validChunkDoc('u1', 'global', 'GLOBAL', 'vault-config'),
    });
    expect(invalidChars).toBe('PERMISSION_DENIED');

    const tooLong = evaluateFirestoreRule(rules, {
      op: 'create',
      path: `users/u1/global/${'a'.repeat(129)}`,
      auth: { uid: 'u1', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
      incoming: validChunkDoc('u1', 'global', 'GLOBAL', 'vault-config'),
    });
    expect(tooLong).toBe('PERMISSION_DENIED');
  });

  it('FSR-F09 (Dirty Dozen #9): denies client timestamp spoofing (createdAt != request.time)', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'create',
      path: 'users/u1/global/vault-config',
      auth: { uid: 'u1', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
      incoming: validChunkDoc('u1', 'global', 'GLOBAL', 'vault-config', {
        createdAt: NOW_MS - 60_000,
      }),
    });
    expect(decision).toBe('PERMISSION_DENIED');
  });

  it('FSR-F10 (Dirty Dozen #10): denies list enumeration on /shares collection', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const decision = evaluateFirestoreRule(rules, {
      op: 'list',
      path: 'shares',
      auth: { uid: 'u1', emailVerified: true },
      requestTimeMs: NOW_MS,
      db: makeOwnerLockDb(false),
    });
    expect(decision).toBe('PERMISSION_DENIED');
  });

  it('FSR-F11 (Dirty Dozen #11): denies guest viewCount reset, +2 jump, or ciphertextBase64 tampering', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');
    const existingShare = validShareDoc('u1', { viewCount: 1, maxViews: 5 });

    const resetAttempt = evaluateFirestoreRule(rules, {
      op: 'update',
      path: 'shares/share-1',
      auth: null,
      requestTimeMs: NOW_MS,
      db: { ...makeOwnerLockDb(false), 'shares/share-1': existingShare },
      incoming: { ...existingShare, viewCount: 0, lastAccessedAt: NOW_MS },
    });
    expect(resetAttempt).toBe('PERMISSION_DENIED');

    const jumpAttempt = evaluateFirestoreRule(rules, {
      op: 'update',
      path: 'shares/share-1',
      auth: null,
      requestTimeMs: NOW_MS,
      db: { ...makeOwnerLockDb(false), 'shares/share-1': existingShare },
      incoming: { ...existingShare, viewCount: 3, lastAccessedAt: NOW_MS },
    });
    expect(jumpAttempt).toBe('PERMISSION_DENIED');

    const tamperAttempt = evaluateFirestoreRule(rules, {
      op: 'update',
      path: 'shares/share-1',
      auth: null,
      requestTimeMs: NOW_MS,
      db: { ...makeOwnerLockDb(false), 'shares/share-1': existingShare },
      incoming: {
        ...existingShare,
        viewCount: 2,
        lastAccessedAt: NOW_MS,
        ciphertextBase64: 'dGFtcGVyZWQ=',
      },
    });
    expect(tamperAttempt).toBe('PERMISSION_DENIED');
  });

  it('FSR-F12 (Dirty Dozen #12): denies guest get/update on revoked, maxViews-exhausted, or expired share and enforces expiresAt > request.time on create', () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf-8');

    const revokedShare = validShareDoc('u1', { revoked: true });
    expect(
      evaluateFirestoreRule(rules, {
        op: 'get',
        path: 'shares/share-revoked',
        auth: null,
        requestTimeMs: NOW_MS,
        db: { ...makeOwnerLockDb(false), 'shares/share-revoked': revokedShare },
      }),
    ).toBe('PERMISSION_DENIED');

    const exhaustedShare = validShareDoc('u1', { viewCount: 3, maxViews: 3 });
    expect(
      evaluateFirestoreRule(rules, {
        op: 'update',
        path: 'shares/share-exhausted',
        auth: null,
        requestTimeMs: NOW_MS,
        db: { ...makeOwnerLockDb(false), 'shares/share-exhausted': exhaustedShare },
        incoming: { ...exhaustedShare, viewCount: 4, lastAccessedAt: NOW_MS },
      }),
    ).toBe('PERMISSION_DENIED');

    const expiredShare = validShareDoc('u1', { expiresAt: NOW_MS - 1 });
    expect(
      evaluateFirestoreRule(rules, {
        op: 'get',
        path: 'shares/share-expired',
        auth: null,
        requestTimeMs: NOW_MS,
        db: { ...makeOwnerLockDb(false), 'shares/share-expired': expiredShare },
      }),
    ).toBe('PERMISSION_DENIED');

    // Also ensure firestore.rules explicitly rejects creating already-expired shares
    expect(rules).toContain('incoming().expiresAt > request.time');
  });
});
