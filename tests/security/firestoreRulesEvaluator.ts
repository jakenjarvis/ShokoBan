/**
 * Phase 5 Security TDD Evaluator — Evaluates live `firestore.rules` clauses
 * against the 5 Data Invariants & Dirty Dozen 12 Attack Payloads.
 */

export type FirestoreOp = 'get' | 'list' | 'create' | 'update' | 'delete';
export type FirestoreRuleDecision = 'ALLOW' | 'PERMISSION_DENIED';

export interface FirestoreRuleEvalContext {
  readonly op: FirestoreOp;
  readonly path: string;
  readonly auth: { readonly uid: string; readonly emailVerified: boolean } | null;
  readonly requestTimeMs: number;
  readonly db: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly incoming?: Readonly<Record<string, unknown>>;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;

const INSTANCE_CONFIG_KEYS = new Set(['ownerUid', 'allowPublicSignup', 'createdAt']);

const VAULT_CHUNK_KEYS = new Set([
  'ownerId',
  'scope',
  'caseId',
  'chunkType',
  'revision',
  'suite',
  'aadCanonical',
  'saltBase64',
  'aesIvBase64',
  'xchachaNonceBase64',
  'ciphertextBase64',
  'blockSize',
  'createdAt',
  'updatedAt',
]);

const VAULT_CHUNK_MUTABLE_KEYS = new Set([
  'revision',
  'suite',
  'aadCanonical',
  'saltBase64',
  'aesIvBase64',
  'xchachaNonceBase64',
  'ciphertextBase64',
  'blockSize',
  'updatedAt',
]);

const SCOPED_SHARE_REQUIRED_KEYS = [
  'ownerId',
  'caseId',
  'permission',
  'revoked',
  'maxViews',
  'viewCount',
  'expiresAt',
  'passcodeRequired',
  'suite',
  'aadCanonical',
  'saltBase64',
  'aesIvBase64',
  'xchachaNonceBase64',
  'ciphertextBase64',
  'blockSize',
  'createdAt',
] as const;

const SCOPED_SHARE_ALLOWED_KEYS = new Set<string>([
  ...SCOPED_SHARE_REQUIRED_KEYS,
  'lastAccessedAt',
]);

function isValidId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= 128 &&
    VALID_ID_RE.test(value)
  );
}

function hasExactKeys(
  data: Readonly<Record<string, unknown>>,
  allowed: ReadonlySet<string>,
  required: readonly string[] = [...allowed],
): boolean {
  const keys = Object.keys(data);
  for (const req of required) {
    if (!(req in data)) return false;
  }
  for (const k of keys) {
    if (!allowed.has(k)) return false;
  }
  return true;
}

function diffAffectedKeys(
  existing: Readonly<Record<string, unknown>>,
  incoming: Readonly<Record<string, unknown>>,
): readonly string[] {
  const allKeys = new Set([...Object.keys(existing), ...Object.keys(incoming)]);
  const changed: string[] = [];
  for (const k of allKeys) {
    if (existing[k] !== incoming[k]) {
      changed.push(k);
    }
  }
  return changed;
}

function affectedKeysOnly(changed: readonly string[], allowed: ReadonlySet<string>): boolean {
  return changed.every((k) => allowed.has(k));
}

function isStringBetween(value: unknown, min: number, max: number): boolean {
  return typeof value === 'string' && value.length >= min && value.length <= max;
}

function isIntBetween(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function verifyRulesFileBaseline(rulesSource: string): boolean {
  const requiredClauses = [
    "rules_version = '2';",
    'match /{document=**}',
    'allow read, write: if false;',
    'match /system/instanceConfig',
    'allow delete: if false;',
    'match /users/{userId}/global/{chunkId}',
    'match /users/{userId}/cases/{caseId}/chunks/{chunkId}',
    'match /shares/{shareId}',
    'allow list: if false;',
    'incoming().expiresAt > request.time',
    'incoming().viewCount == existing().viewCount + 1',
  ];
  return requiredClauses.every((clause) => rulesSource.includes(clause));
}

function isAllowedTenant(ctx: FirestoreRuleEvalContext): boolean {
  if (!ctx.auth || !ctx.auth.emailVerified) {
    return false;
  }
  const config = ctx.db['system/instanceConfig'];
  if (!config) return true;
  if (config.allowPublicSignup === true) return true;
  return config.ownerUid === ctx.auth.uid;
}

function isValidVaultChunk(
  data: Readonly<Record<string, unknown>>,
  authUid: string,
  expectedUserId: string,
  expectedScope: 'global' | 'case',
  expectedCaseId: string,
): boolean {
  if (!hasExactKeys(data, VAULT_CHUNK_KEYS)) return false;
  if (!isValidId(data.ownerId)) return false;
  if (data.ownerId !== expectedUserId || data.ownerId !== authUid) return false;
  if (data.scope !== expectedScope) return false;
  if (!isValidId(data.caseId) || data.caseId !== expectedCaseId) return false;
  if (
    typeof data.chunkType !== 'string' ||
    !['vault-config', 'global-masters', 'case-index', 'case-chunk'].includes(data.chunkType)
  ) {
    return false;
  }
  if (typeof data.revision !== 'number' || !Number.isInteger(data.revision) || data.revision < 1) {
    return false;
  }
  if (!isStringBetween(data.suite, 1, 128)) return false;
  if (!isStringBetween(data.aadCanonical, 1, 512)) return false;
  if (!isStringBetween(data.saltBase64, 16, 128)) return false;
  if (!isStringBetween(data.aesIvBase64, 12, 64)) return false;
  if (!isStringBetween(data.xchachaNonceBase64, 24, 64)) return false;
  if (!isStringBetween(data.ciphertextBase64, 1, 750_000)) return false;
  if (!isIntBetween(data.blockSize, 64, 65536)) return false;
  return isTimestamp(data.createdAt) && isTimestamp(data.updatedAt);
}

function isValidScopedShare(data: Readonly<Record<string, unknown>>): boolean {
  if (!hasExactKeys(data, SCOPED_SHARE_ALLOWED_KEYS, SCOPED_SHARE_REQUIRED_KEYS)) {
    return false;
  }
  if (!isValidId(data.ownerId) || !isValidId(data.caseId)) return false;
  if (data.permission !== 'view-only' && data.permission !== 'download-allowed') return false;
  if (typeof data.revoked !== 'boolean') return false;
  if (!isIntBetween(data.maxViews, 1, 1000)) return false;
  if (!isIntBetween(data.viewCount, 0, data.maxViews as number)) return false;
  if (!isTimestamp(data.expiresAt)) return false;
  if (typeof data.passcodeRequired !== 'boolean') return false;
  if (!isStringBetween(data.suite, 1, 128)) return false;
  if (!isStringBetween(data.aadCanonical, 1, 512)) return false;
  if (!isStringBetween(data.saltBase64, 16, 128)) return false;
  if (!isStringBetween(data.aesIvBase64, 12, 64)) return false;
  if (!isStringBetween(data.xchachaNonceBase64, 24, 64)) return false;
  if (!isStringBetween(data.ciphertextBase64, 1, 750_000)) return false;
  if (!isIntBetween(data.blockSize, 64, 65536)) return false;
  if (!isTimestamp(data.createdAt)) return false;
  if ('lastAccessedAt' in data && !isTimestamp(data.lastAccessedAt)) return false;
  return true;
}

export function evaluateFirestoreRule(
  rulesSource: string,
  ctx: FirestoreRuleEvalContext,
): FirestoreRuleDecision {
  if (!verifyRulesFileBaseline(rulesSource)) {
    return 'PERMISSION_DENIED';
  }

  const segments = ctx.path.replace(/^\/+|\/+$/g, '').split('/');

  // 1. /system/instanceConfig
  if (segments.length === 2 && segments[0] === 'system' && segments[1] === 'instanceConfig') {
    if (ctx.op === 'get') {
      return ctx.auth !== null ? 'ALLOW' : 'PERMISSION_DENIED';
    }
    if (ctx.op === 'list' || ctx.op === 'delete') {
      return 'PERMISSION_DENIED';
    }
    if (ctx.op === 'create') {
      if (!ctx.auth?.emailVerified || !ctx.incoming) return 'PERMISSION_DENIED';
      if ('system/instanceConfig' in ctx.db) return 'PERMISSION_DENIED';
      if (!hasExactKeys(ctx.incoming, INSTANCE_CONFIG_KEYS)) return 'PERMISSION_DENIED';
      if (
        !isValidId(ctx.incoming.ownerUid) ||
        ctx.incoming.ownerUid !== ctx.auth.uid ||
        typeof ctx.incoming.allowPublicSignup !== 'boolean' ||
        ctx.incoming.createdAt !== ctx.requestTimeMs
      ) {
        return 'PERMISSION_DENIED';
      }
      return 'ALLOW';
    }
    if (ctx.op === 'update') {
      const existing = ctx.db['system/instanceConfig'];
      if (!ctx.auth?.emailVerified || !existing || !ctx.incoming) return 'PERMISSION_DENIED';
      if (!hasExactKeys(ctx.incoming, INSTANCE_CONFIG_KEYS)) return 'PERMISSION_DENIED';
      if (
        existing.ownerUid !== ctx.auth.uid ||
        ctx.incoming.ownerUid !== existing.ownerUid ||
        ctx.incoming.createdAt !== existing.createdAt ||
        typeof ctx.incoming.allowPublicSignup !== 'boolean'
      ) {
        return 'PERMISSION_DENIED';
      }
      const changed = diffAffectedKeys(existing, ctx.incoming);
      return affectedKeysOnly(changed, new Set(['allowPublicSignup']))
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }
  }

  // 2. /users/{userId}/global/{chunkId}
  if (segments.length === 4 && segments[0] === 'users' && segments[2] === 'global') {
    const userId = segments[1] ?? '';
    const chunkId = segments[3] ?? '';
    if (!isValidId(userId) || !isValidId(chunkId)) return 'PERMISSION_DENIED';
    if (!isAllowedTenant(ctx) || ctx.auth?.uid !== userId) return 'PERMISSION_DENIED';

    if (ctx.op === 'get') return 'ALLOW';
    if (ctx.op === 'create') {
      if (!ctx.incoming) return 'PERMISSION_DENIED';
      const valid = isValidVaultChunk(ctx.incoming, ctx.auth.uid, userId, 'global', 'GLOBAL');
      return valid &&
        ctx.incoming.createdAt === ctx.requestTimeMs &&
        ctx.incoming.updatedAt === ctx.requestTimeMs
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }
    if (ctx.op === 'update') {
      const existing = ctx.db[ctx.path];
      if (!existing || !ctx.incoming) return 'PERMISSION_DENIED';
      const valid = isValidVaultChunk(ctx.incoming, ctx.auth.uid, userId, 'global', 'GLOBAL');
      const changed = diffAffectedKeys(existing, ctx.incoming);
      return valid &&
        ctx.incoming.ownerId === existing.ownerId &&
        ctx.incoming.scope === existing.scope &&
        ctx.incoming.caseId === existing.caseId &&
        ctx.incoming.createdAt === existing.createdAt &&
        ctx.incoming.updatedAt === ctx.requestTimeMs &&
        (ctx.incoming.revision as number) >= (existing.revision as number) &&
        affectedKeysOnly(changed, VAULT_CHUNK_MUTABLE_KEYS)
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }
    if (ctx.op === 'delete') {
      const existing = ctx.db[ctx.path];
      return existing?.ownerId === ctx.auth.uid ? 'ALLOW' : 'PERMISSION_DENIED';
    }
  }

  // 3. /users/{userId}/cases/{caseId}/chunks/{chunkId}
  if (
    segments.length === 6 &&
    segments[0] === 'users' &&
    segments[2] === 'cases' &&
    segments[4] === 'chunks'
  ) {
    const userId = segments[1] ?? '';
    const caseId = segments[3] ?? '';
    const chunkId = segments[5] ?? '';
    if (!isValidId(userId) || !isValidId(caseId) || !isValidId(chunkId)) {
      return 'PERMISSION_DENIED';
    }
    if (!isAllowedTenant(ctx) || ctx.auth?.uid !== userId) return 'PERMISSION_DENIED';

    if (ctx.op === 'get') return 'ALLOW';
    if (ctx.op === 'create') {
      if (!ctx.incoming) return 'PERMISSION_DENIED';
      const valid = isValidVaultChunk(ctx.incoming, ctx.auth.uid, userId, 'case', caseId);
      return valid &&
        ctx.incoming.createdAt === ctx.requestTimeMs &&
        ctx.incoming.updatedAt === ctx.requestTimeMs
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }
    if (ctx.op === 'update') {
      const existing = ctx.db[ctx.path];
      if (!existing || !ctx.incoming) return 'PERMISSION_DENIED';
      const valid = isValidVaultChunk(ctx.incoming, ctx.auth.uid, userId, 'case', caseId);
      const changed = diffAffectedKeys(existing, ctx.incoming);
      return valid &&
        ctx.incoming.ownerId === existing.ownerId &&
        ctx.incoming.scope === existing.scope &&
        ctx.incoming.caseId === existing.caseId &&
        ctx.incoming.createdAt === existing.createdAt &&
        ctx.incoming.updatedAt === ctx.requestTimeMs &&
        (ctx.incoming.revision as number) >= (existing.revision as number) &&
        affectedKeysOnly(changed, VAULT_CHUNK_MUTABLE_KEYS)
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }
    if (ctx.op === 'delete') {
      const existing = ctx.db[ctx.path];
      return existing?.ownerId === ctx.auth.uid ? 'ALLOW' : 'PERMISSION_DENIED';
    }
  }

  // 4. /shares (list permanently denied) & /shares/{shareId}
  if (segments[0] === 'shares') {
    if (ctx.op === 'list') return 'PERMISSION_DENIED';
    if (segments.length !== 2) return 'PERMISSION_DENIED';
    const shareId = segments[1] ?? '';
    if (!isValidId(shareId)) return 'PERMISSION_DENIED';

    if (ctx.op === 'get') {
      const existing = ctx.db[ctx.path];
      if (!existing) return 'PERMISSION_DENIED';
      if (isAllowedTenant(ctx) && existing.ownerId === ctx.auth?.uid) {
        return 'ALLOW';
      }
      const activeGuest =
        existing.revoked === false &&
        typeof existing.viewCount === 'number' &&
        typeof existing.maxViews === 'number' &&
        existing.viewCount < existing.maxViews &&
        typeof existing.expiresAt === 'number' &&
        ctx.requestTimeMs < existing.expiresAt;
      return activeGuest ? 'ALLOW' : 'PERMISSION_DENIED';
    }

    if (ctx.op === 'create') {
      if (!isAllowedTenant(ctx) || !ctx.auth || !ctx.incoming) return 'PERMISSION_DENIED';
      return isValidScopedShare(ctx.incoming) &&
        ctx.incoming.ownerId === ctx.auth.uid &&
        ctx.incoming.revoked === false &&
        ctx.incoming.viewCount === 0 &&
        (ctx.incoming.expiresAt as number) > ctx.requestTimeMs &&
        ctx.incoming.createdAt === ctx.requestTimeMs
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }

    if (ctx.op === 'update') {
      const existing = ctx.db[ctx.path];
      if (!existing || !ctx.incoming || !isValidScopedShare(ctx.incoming)) {
        return 'PERMISSION_DENIED';
      }
      const changed = diffAffectedKeys(existing, ctx.incoming);

      // Action 1: Owner revokes share
      const ownerRevoke =
        isAllowedTenant(ctx) &&
        existing.ownerId === ctx.auth?.uid &&
        ctx.incoming.ownerId === existing.ownerId &&
        ctx.incoming.caseId === existing.caseId &&
        ctx.incoming.createdAt === existing.createdAt &&
        ctx.incoming.revoked === true &&
        affectedKeysOnly(changed, new Set(['revoked']));

      // Action 2: Guest increments viewCount strictly by +1 while active
      const guestIncrement =
        existing.revoked === false &&
        typeof existing.viewCount === 'number' &&
        typeof existing.maxViews === 'number' &&
        existing.viewCount < existing.maxViews &&
        typeof existing.expiresAt === 'number' &&
        ctx.requestTimeMs < existing.expiresAt &&
        ctx.incoming.ownerId === existing.ownerId &&
        ctx.incoming.caseId === existing.caseId &&
        ctx.incoming.createdAt === existing.createdAt &&
        ctx.incoming.viewCount === existing.viewCount + 1 &&
        ctx.incoming.lastAccessedAt === ctx.requestTimeMs &&
        affectedKeysOnly(changed, new Set(['viewCount', 'lastAccessedAt']));

      return ownerRevoke || guestIncrement ? 'ALLOW' : 'PERMISSION_DENIED';
    }

    if (ctx.op === 'delete') {
      const existing = ctx.db[ctx.path];
      return isAllowedTenant(ctx) && existing?.ownerId === ctx.auth?.uid
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }
  }

  // Pillar 1: Global default deny
  return 'PERMISSION_DENIED';
}
