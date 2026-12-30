/**
 * 実装 D-27: SyncConflictResolver
 * 参照IF定義書: docs/interfaces/D27-sync-conflict-resolver.md
 * 所属抽象層: pure-logic-boundary (domain-sync)
 */
import type { DomainErrorCode, Result, VaultScopeRef } from '../common/contracts';
import type {
  ConflictResolutionPlan,
  OfflineSyncQueueEntry,
  SyncableVaultKeyHeaderSnapshot,
  SyncChunkVersionMeta,
  SyncConflictResolver,
  SyncResolutionPlan,
  VaultKeyHeaderMergePlan,
} from './syncConflictResolver.contract';

const FORBIDDEN_CASE_ID_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function isValidIsoTimestamp(iso: string): boolean {
  if (typeof iso !== 'string' || !ISO_TIMESTAMP_RE.test(iso)) {
    return false;
  }
  return !Number.isNaN(Date.parse(iso));
}

function validateMeta(meta: SyncChunkVersionMeta, label: string): Result<SyncChunkVersionMeta> {
  if (typeof meta.chunkId !== 'string' || meta.chunkId.trim().length === 0) {
    return err('INVALID_INPUT', `${label}.chunkId は空文字にできません。`);
  }
  if (!Number.isInteger(meta.revision) || meta.revision < 0) {
    return err('INVALID_INPUT', `${label}.revision は0以上の整数である必要があります。`);
  }
  if (typeof meta.etagOrHash !== 'string' || meta.etagOrHash.trim().length === 0) {
    return err('INVALID_INPUT', `${label}.etagOrHash は空文字にできません。`);
  }
  if (!isValidIsoTimestamp(meta.updatedAtIso)) {
    return err(
      'INVALID_INPUT',
      `${label}.updatedAtIso は有効な ISO 8601 日時である必要があります。`,
    );
  }
  return ok(meta);
}

function formatCompactTimestamp(iso: string): string {
  return iso.replace(/[^0-9]/g, '').slice(0, 17);
}

function isValidScopeRef(scopeRef: VaultScopeRef): boolean {
  if (typeof scopeRef !== 'object' || scopeRef === null) {
    return false;
  }
  if (scopeRef.scope === 'global') {
    return true;
  }
  if (scopeRef.scope === 'case') {
    return typeof scopeRef.caseId === 'string' && scopeRef.caseId.trim().length > 0;
  }
  return false;
}

function scopeRefsEqual(left: VaultScopeRef, right: VaultScopeRef): boolean {
  if (left.scope !== right.scope) {
    return false;
  }
  if (left.scope === 'case' && right.scope === 'case') {
    return left.caseId === right.caseId;
  }
  return true;
}

function validateOfflineQueueEntry(
  entry: OfflineSyncQueueEntry,
  label: string,
): Result<OfflineSyncQueueEntry> {
  if (typeof entry !== 'object' || entry === null) {
    return err('INVALID_INPUT', `${label} が不正なオブジェクトです。`);
  }
  if (typeof entry.chunkKey !== 'string' || entry.chunkKey.trim().length === 0) {
    return err('INVALID_INPUT', `${label}.chunkKey は空文字にできません。`);
  }
  if (typeof entry.chunkId !== 'string' || entry.chunkId.trim().length === 0) {
    return err('INVALID_INPUT', `${label}.chunkId は空文字にできません。`);
  }
  if (!isValidScopeRef(entry.scopeRef)) {
    return err('INVALID_INPUT', `${label}.scopeRef が不正です。`);
  }
  if (!Number.isInteger(entry.revision) || entry.revision < 0) {
    return err('INVALID_INPUT', `${label}.revision は 0 以上の整数である必要があります。`);
  }
  if (!Number.isInteger(entry.retryCount) || entry.retryCount < 0) {
    return err('INVALID_INPUT', `${label}.retryCount は 0 以上の整数である必要があります。`);
  }
  if (!isValidIsoTimestamp(entry.queuedAtIso)) {
    return err(
      'INVALID_INPUT',
      `${label}.queuedAtIso は有効な ISO 8601 日時である必要があります。`,
    );
  }
  if (
    entry.lastErrorCode !== null &&
    (typeof entry.lastErrorCode !== 'string' || entry.lastErrorCode.trim().length === 0)
  ) {
    return err('INVALID_INPUT', `${label}.lastErrorCode が不正です。`);
  }
  return ok(entry);
}

export const syncConflictResolver: SyncConflictResolver = {
  evaluateSyncState(input): Result<SyncResolutionPlan> {
    if (!isValidIsoTimestamp(input.detectedAtIso)) {
      return err('INVALID_INPUT', 'detectedAtIso は有効な ISO 8601 日時である必要があります。');
    }

    const localValidation = validateMeta(input.localMeta, 'localMeta');
    if (!localValidation.ok) {
      return localValidation;
    }

    if (input.baseSyncedMeta !== null) {
      const baseValidation = validateMeta(input.baseSyncedMeta, 'baseSyncedMeta');
      if (!baseValidation.ok) {
        return baseValidation;
      }
      if (input.baseSyncedMeta.chunkId !== input.localMeta.chunkId) {
        return err('INVALID_INPUT', 'baseSyncedMeta と localMeta の chunkId が一致しません。');
      }
    }

    if (input.remoteMeta !== null) {
      const remoteValidation = validateMeta(input.remoteMeta, 'remoteMeta');
      if (!remoteValidation.ok) {
        return remoteValidation;
      }
      if (input.remoteMeta.chunkId !== input.localMeta.chunkId) {
        return err('INVALID_INPUT', 'remoteMeta と localMeta の chunkId が一致しません。');
      }
    }

    const { baseSyncedMeta, localMeta, remoteMeta, detectedAtIso } = input;

    if (remoteMeta === null) {
      return ok({
        chunkId: localMeta.chunkId,
        action: 'fast-forward-push-local',
        nextRevision: localMeta.revision + 1,
        reason: 'リモートに該当チャンクが存在しないため、ローカル最新内容を初回プッシュします。',
      });
    }

    if (localMeta.etagOrHash === remoteMeta.etagOrHash) {
      return ok({
        chunkId: localMeta.chunkId,
        action: 'no-op-identical',
        nextRevision: Math.max(localMeta.revision, remoteMeta.revision),
        reason: 'ローカルとリモートのハッシュ（ETag）が一致しているため同期不要です。',
      });
    }

    const nextRevision = Math.max(localMeta.revision, remoteMeta.revision) + 1;
    const localChangedFromBase =
      baseSyncedMeta === null || localMeta.etagOrHash !== baseSyncedMeta.etagOrHash;
    const remoteChangedFromBase =
      baseSyncedMeta === null || remoteMeta.etagOrHash !== baseSyncedMeta.etagOrHash;

    if (localChangedFromBase && !remoteChangedFromBase) {
      return ok({
        chunkId: localMeta.chunkId,
        action: 'fast-forward-push-local',
        nextRevision,
        reason: 'ローカル側のみ前回同期基準から更新されているため、高速前進プッシュします。',
      });
    }

    if (!localChangedFromBase && remoteChangedFromBase) {
      return ok({
        chunkId: localMeta.chunkId,
        action: 'fast-forward-pull-remote',
        nextRevision,
        reason: 'リモート側のみ前回同期基準から更新されているため、高速前進プルします。',
      });
    }

    const conflictBackupChunkId = `${localMeta.chunkId}__conflict_${formatCompactTimestamp(detectedAtIso)}`;
    return ok({
      chunkId: localMeta.chunkId,
      action: 'conflict-preserve-both',
      nextRevision,
      conflictBackupChunkId,
      reason:
        'ローカルとリモートの双方が独立して変更されているため、自動上書きを禁止し双方を非破壊保全します。',
    });
  },

  coalesceOfflineQueueEntry(
    existingQueue: readonly OfflineSyncQueueEntry[],
    incoming: OfflineSyncQueueEntry,
  ): Result<readonly OfflineSyncQueueEntry[]> {
    if (!Array.isArray(existingQueue)) {
      return err('INVALID_INPUT', 'existingQueue は配列である必要があります。');
    }
    const incomingCheck = validateOfflineQueueEntry(incoming, 'incoming');
    if (!incomingCheck.ok) {
      return incomingCheck;
    }

    for (let index = 0; index < existingQueue.length; index += 1) {
      const entry = existingQueue[index];
      if (!entry) {
        return err('INVALID_INPUT', `existingQueue[${index}] が不正です。`);
      }
      const entryCheck = validateOfflineQueueEntry(entry, `existingQueue[${index}]`);
      if (!entryCheck.ok) {
        return entryCheck;
      }
    }

    const existingIndex = existingQueue.findIndex((entry) => entry.chunkKey === incoming.chunkKey);
    if (existingIndex < 0) {
      return ok([...existingQueue, incoming]);
    }

    const existing = existingQueue[existingIndex];
    if (!existing) {
      return ok([...existingQueue, incoming]);
    }

    if (
      existing.chunkId !== incoming.chunkId ||
      !scopeRefsEqual(existing.scopeRef, incoming.scopeRef)
    ) {
      return err(
        'INVALID_INPUT',
        `同一 chunkKey「${incoming.chunkKey}」に対して chunkId または scopeRef が一致しません。`,
      );
    }

    if (incoming.revision < existing.revision) {
      return ok([...existingQueue]);
    }

    const nextQueue = [...existingQueue];
    nextQueue[existingIndex] = incoming;
    return ok(nextQueue);
  },

  planConflictResolution(input): Result<ConflictResolutionPlan> {
    if (typeof input.chunkId !== 'string' || input.chunkId.trim().length === 0) {
      return err('INVALID_INPUT', 'chunkId は空文字にできません。');
    }
    if (!Number.isInteger(input.localRevision) || input.localRevision < 0) {
      return err('INVALID_INPUT', 'localRevision は 0 以上の整数である必要があります。');
    }
    if (!Number.isInteger(input.remoteRevision) || input.remoteRevision < 0) {
      return err('INVALID_INPUT', 'remoteRevision は 0 以上の整数である必要があります。');
    }
    if (!isValidIsoTimestamp(input.resolvedAtIso)) {
      return err('INVALID_INPUT', 'resolvedAtIso は有効な ISO 8601 日時である必要があります。');
    }
    if (input.decision !== 'keep-local' && input.decision !== 'adopt-remote') {
      return err(
        'INVALID_INPUT',
        'decision は keep-local または adopt-remote である必要があります。',
      );
    }

    const nextRevision = Math.max(input.localRevision, input.remoteRevision) + 1;
    if (input.decision === 'keep-local') {
      return ok({
        chunkId: input.chunkId,
        decision: 'keep-local',
        nextRevision,
        shouldPushToRemote: true,
      });
    }

    if (!input.hasRemoteEnvelope) {
      return err(
        'INVARIANT_VIOLATION',
        'リモート暗号化データが保持されていないため adopt-remote を実行できません。',
      );
    }

    const localBackupChunkId = `${input.chunkId}__local_backup_${formatCompactTimestamp(input.resolvedAtIso)}`;
    return ok({
      chunkId: input.chunkId,
      decision: 'adopt-remote',
      nextRevision,
      shouldPushToRemote: false,
      localBackupChunkId,
    });
  },

  planVaultKeyHeaderMerge(input: {
    readonly local: SyncableVaultKeyHeaderSnapshot;
    readonly remote: SyncableVaultKeyHeaderSnapshot;
  }): Result<VaultKeyHeaderMergePlan> {
    if (!input || typeof input !== 'object') {
      return err('INVALID_INPUT', '鍵ヘッダマージ入力が不正です。');
    }

    const validateIdList = (ids: unknown, label: string): Result<readonly string[]> => {
      if (!Array.isArray(ids)) {
        return err('INVALID_INPUT', `${label} は配列である必要があります。`);
      }
      const unique = new Set<string>();
      for (const rawId of ids) {
        if (typeof rawId !== 'string') {
          return err('INVALID_INPUT', `${label} に文字列以外の要素が含まれています。`);
        }
        const trimmed = rawId.trim();
        if (trimmed.length === 0 || FORBIDDEN_CASE_ID_KEYS.has(trimmed)) {
          return err('INVALID_INPUT', `${label} に空文字または禁止キーが含まれています。`);
        }
        unique.add(trimmed);
      }
      return ok([...unique].sort());
    };

    const validateSnapshot = (
      snap: SyncableVaultKeyHeaderSnapshot,
      label: string,
    ): Result<{
      readonly tenantUid: string;
      readonly headerRevision: number;
      readonly kdfGeneration: number;
      readonly kdfFingerprint: string;
      readonly wrappedCaseKeyIds: readonly string[];
      readonly shreddedCaseIds: readonly string[];
      readonly updatedAtMs: number;
    }> => {
      if (!snap || typeof snap !== 'object') {
        return err('INVALID_INPUT', `${label} が不正なオブジェクトです。`);
      }
      if (snap.version !== 1) {
        return err('INVALID_INPUT', `${label}.version は 1 である必要があります。`);
      }
      if (typeof snap.tenantUid !== 'string' || snap.tenantUid.trim().length === 0) {
        return err('INVALID_INPUT', `${label}.tenantUid は空文字にできません。`);
      }
      if (!Number.isInteger(snap.headerRevision) || snap.headerRevision < 1) {
        return err(
          'INVALID_INPUT',
          `${label}.headerRevision は 1 以上の整数である必要があります。`,
        );
      }
      if (!Number.isInteger(snap.kdfGeneration) || snap.kdfGeneration < 1) {
        return err('INVALID_INPUT', `${label}.kdfGeneration は 1 以上の整数である必要があります。`);
      }
      if (typeof snap.kdfFingerprint !== 'string' || snap.kdfFingerprint.trim().length === 0) {
        return err('INVALID_INPUT', `${label}.kdfFingerprint は空文字にできません。`);
      }
      if (!isValidIsoTimestamp(snap.updatedAtIso)) {
        return err(
          'INVALID_INPUT',
          `${label}.updatedAtIso は有効な ISO 8601 日時である必要があります。`,
        );
      }
      const wrappedRes = validateIdList(snap.wrappedCaseKeyIds, `${label}.wrappedCaseKeyIds`);
      if (!wrappedRes.ok) {
        return wrappedRes;
      }
      const shreddedRes = validateIdList(snap.shreddedCaseIds, `${label}.shreddedCaseIds`);
      if (!shreddedRes.ok) {
        return shreddedRes;
      }
      return ok({
        tenantUid: snap.tenantUid.trim(),
        headerRevision: snap.headerRevision,
        kdfGeneration: snap.kdfGeneration,
        kdfFingerprint: snap.kdfFingerprint.trim(),
        wrappedCaseKeyIds: wrappedRes.value,
        shreddedCaseIds: shreddedRes.value,
        updatedAtMs: Date.parse(snap.updatedAtIso),
      });
    };

    const localCheck = validateSnapshot(input.local, 'local');
    if (!localCheck.ok) {
      return localCheck;
    }
    const remoteCheck = validateSnapshot(input.remote, 'remote');
    if (!remoteCheck.ok) {
      return remoteCheck;
    }

    const local = localCheck.value;
    const remote = remoteCheck.value;

    if (local.tenantUid !== remote.tenantUid) {
      return err(
        'INVARIANT_VIOLATION',
        '異なるテナント（tenantUid）の鍵ヘッダ同士はマージできません。',
      );
    }

    const localShreddedSet = new Set(local.shreddedCaseIds);
    const remoteShreddedSet = new Set(remote.shreddedCaseIds);
    const mergedShreddedSet = new Set([...local.shreddedCaseIds, ...remote.shreddedCaseIds]);
    const mergedShreddedCaseIds = [...mergedShreddedSet].sort();

    const localActiveSet = new Set(
      local.wrappedCaseKeyIds.filter((id) => !mergedShreddedSet.has(id)),
    );
    const remoteActiveSet = new Set(
      remote.wrappedCaseKeyIds.filter((id) => !mergedShreddedSet.has(id)),
    );

    const caseIdsToShredLocally = local.wrappedCaseKeyIds
      .filter((id) => mergedShreddedSet.has(id))
      .sort();

    const adoptRemoteCredentials =
      remote.kdfGeneration > local.kdfGeneration ||
      (remote.kdfGeneration === local.kdfGeneration &&
        remote.kdfFingerprint !== local.kdfFingerprint &&
        remote.updatedAtMs > local.updatedAtMs);

    const requiresRelockForCredentialChange = adoptRemoteCredentials;

    const newRemoteCaseIdsToUnwrap = requiresRelockForCredentialChange
      ? []
      : [...remoteActiveSet].filter((id) => !localActiveSet.has(id)).sort();

    const localOnlyCaseIdsToKeep = [...localActiveSet]
      .filter((id) => !remoteActiveSet.has(id))
      .sort();

    const remoteNeedsShredSync =
      mergedShreddedCaseIds.some((id) => !remoteShreddedSet.has(id)) ||
      remote.wrappedCaseKeyIds.some((id) => mergedShreddedSet.has(id));
    const localHasNewerCredentials =
      local.kdfGeneration > remote.kdfGeneration ||
      (local.kdfGeneration === remote.kdfGeneration &&
        local.kdfFingerprint !== remote.kdfFingerprint &&
        !adoptRemoteCredentials);

    const shouldPushMergedHeader =
      localOnlyCaseIdsToKeep.length > 0 || remoteNeedsShredSync || localHasNewerCredentials;

    const localNeedsShredMetaUpdate = mergedShreddedCaseIds.some((id) => !localShreddedSet.has(id));
    const hasChangesForLocal =
      adoptRemoteCredentials ||
      caseIdsToShredLocally.length > 0 ||
      newRemoteCaseIdsToUnwrap.length > 0 ||
      localNeedsShredMetaUpdate;

    const maxRev = Math.max(local.headerRevision, remote.headerRevision);
    const nextHeaderRevision = hasChangesForLocal || shouldPushMergedHeader ? maxRev + 1 : maxRev;
    const nextKdfGeneration = Math.max(local.kdfGeneration, remote.kdfGeneration);

    return ok({
      tenantUid: local.tenantUid,
      nextHeaderRevision,
      nextKdfGeneration,
      adoptRemoteCredentials,
      requiresRelockForCredentialChange,
      mergedShreddedCaseIds,
      caseIdsToShredLocally,
      newRemoteCaseIdsToUnwrap,
      localOnlyCaseIdsToKeep,
      shouldPushMergedHeader,
      hasChangesForLocal,
    });
  },
};
