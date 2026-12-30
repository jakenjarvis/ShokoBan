/**
 * 実装: O-03 SyncAndPreservationOrchestrator
 * 参照IF定義書: docs/interfaces/O03-sync-and-preservation-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import { createVaultContainerCompatibilityCodec } from '../adapters/backup/vaultContainerCompatibilityCodec';
import type { StoredEncryptedChunkRecord } from '../adapters/storage/indexedDbVaultStore.contract';
import type {
  BackupCascadeEnvelope,
  CanonicalVaultBackupBundle,
} from '../domain/backup/vaultBackupSerializer.contract';
import type {
  CascadeEnvelope,
  CloudProviderId,
  DomainError,
  DomainErrorCode,
  Result,
  VaultScopeRef,
} from '../domain/common/contracts';
import type {
  BatchReverificationItem,
  BatchReverificationReport,
} from '../domain/evidence/evidenceIntegrityEngine.contract';
import type { StorageProviderQuota } from '../domain/sync/multiCloudStorageRouter.contract';
import {
  type ConflictResolutionDecision,
  type OfflineSyncQueueEntry,
  type SyncableVaultKeyHeaderSnapshot,
  type SyncChunkVersionMeta,
  VAULT_CONFIG_CHUNK_ID,
  type VaultKeyHeaderMergePlan,
} from '../domain/sync/syncConflictResolver.contract';
import type {
  ConflictResolutionOutcome,
  ExportFullEncryptedBackupInput,
  ExportFullEncryptedBackupOutcome,
  OfflineQueueFlushResult,
  PendingSyncConflictRecord,
  PushEncryptedVaultKeyHeaderInput,
  PushEncryptedVaultKeyHeaderOutcome,
  RestoreFullEncryptedBackupInput,
  RestoreFullEncryptedBackupOutcome,
  SyncAndPreservationOrchestrator,
  SyncAndPreservationOrchestratorDeps,
  SyncLifecycleState,
  SyncStatusSummary,
  VaultKeyHeaderSyncTrigger,
} from './syncAndPreservationOrchestrator.contract';

const ALLOWED_VAULT_KEY_HEADER_TRIGGERS: ReadonlySet<VaultKeyHeaderSyncTrigger> = new Set([
  'vault-init',
  'case-create',
  'case-deep-copy',
  'case-shred',
  'passphrase-change',
  'argon2-change',
]);

interface StoredPendingConflict {
  readonly record: PendingSyncConflictRecord;
  readonly remoteMeta: SyncChunkVersionMeta;
}

const GLOBAL_CHUNK_KEY_RE = /^global\/([^/]+)$/;
const CASE_CHUNK_KEY_RE = /^case\/([^/]+)\/([^/]+)$/;

function buildLocalChunkKey(scopeRef: VaultScopeRef, chunkId: string): string {
  return scopeRef.scope === 'global' ? `global/${chunkId}` : `case/${scopeRef.caseId}/${chunkId}`;
}

function parseLocalChunkKey(
  key: string,
): { readonly scopeRef: VaultScopeRef; readonly chunkId: string } | null {
  const globalMatch = GLOBAL_CHUNK_KEY_RE.exec(key);
  if (globalMatch?.[1]) {
    return { scopeRef: { scope: 'global' }, chunkId: globalMatch[1] };
  }
  const caseMatch = CASE_CHUNK_KEY_RE.exec(key);
  if (caseMatch?.[1] && caseMatch[2]) {
    return {
      scopeRef: { scope: 'case', caseId: caseMatch[1] },
      chunkId: caseMatch[2],
    };
  }
  return null;
}

function isBackupChunkId(chunkId: string): boolean {
  return chunkId.includes('__conflict_') || chunkId.includes('__local_backup_');
}

function isRetryableRemoteError(error: DomainError): boolean {
  return error.retryable === true || error.code === 'TIMEOUT' || error.code === 'EXTERNAL_IO_ERROR';
}

function inferChunkType(
  scopeRef: VaultScopeRef,
  chunkId: string,
): 'vault-config' | 'global-masters' | 'case-index' | 'case-chunk' {
  if (scopeRef.scope === 'global') {
    return chunkId === 'vault-config' ? 'vault-config' : 'global-masters';
  }
  return chunkId === 'case-index' ? 'case-index' : 'case-chunk';
}

export function createSyncAndPreservationOrchestrator(
  deps: SyncAndPreservationOrchestratorDeps,
): SyncAndPreservationOrchestrator {
  let lifecycle: SyncLifecycleState = 'idle';
  let lastSyncedAtIso: string | null = null;
  let lastErrorCode: DomainErrorCode | null = null;
  let providerQuotas: readonly StorageProviderQuota[] = [];
  let offlineQueue: readonly OfflineSyncQueueEntry[] = [];
  const pendingConflicts = new Map<string, StoredPendingConflict>();
  const lastSyncedRevisionByKey = new Map<string, SyncChunkVersionMeta>();
  const adoptedRemoteEtagByKey = new Map<
    string,
    { readonly ciphertextBase64: string; readonly etagOrHash: string }
  >();

  const isCurrentlyOnline = (): boolean => (deps.context.isOnline ? deps.context.isOnline() : true);

  const enqueueOfflineEntry = (entry: OfflineSyncQueueEntry): void => {
    const coalesced = deps.conflictResolver.coalesceOfflineQueueEntry(offlineQueue, entry);
    if (coalesced.ok) {
      offlineQueue = coalesced.value;
    }
  };

  const removeOfflineQueueKey = (chunkKey: string): void => {
    if (offlineQueue.length === 0) return;
    offlineQueue = offlineQueue.filter((item) => item.chunkKey !== chunkKey);
  };

  const computeEnvelopeHash = (envelope: CascadeEnvelope): string => {
    const hashRes = deps.dualHash.computeDualHash(
      new TextEncoder().encode(envelope.ciphertextBase64),
    );
    return hashRes.ok ? hashRes.value.sha256 : envelope.ciphertextBase64;
  };

  const buildLocalMeta = (
    key: string,
    chunkId: string,
    record: StoredEncryptedChunkRecord,
  ): SyncChunkVersionMeta => {
    const adopted = adoptedRemoteEtagByKey.get(key);
    const etagOrHash =
      adopted && adopted.ciphertextBase64 === record.envelope.ciphertextBase64
        ? adopted.etagOrHash
        : computeEnvelopeHash(record.envelope);
    return {
      chunkId,
      revision: record.revision,
      etagOrHash,
      updatedAtIso: record.updatedAtIso,
    };
  };

  const pushChunkToRemote = async (input: {
    readonly scopeRef: VaultScopeRef;
    readonly chunkId: string;
    readonly revision: number;
    readonly updatedAtIso: string;
    readonly envelope: CascadeEnvelope;
    readonly expectedRemoteEtag?: string;
  }): Promise<Result<{ readonly pushed: boolean; readonly remoteMeta?: SyncChunkVersionMeta }>> => {
    const mode = deps.context.getOperationMode();
    if (mode === 'mode-a-local') {
      return { ok: true, value: { pushed: false } };
    }

    if (mode === 'mode-b-byo-cloud') {
      if (!deps.context.pushRemoteChunk) {
        return { ok: true, value: { pushed: false } };
      }
      const res = await deps.context.pushRemoteChunk({
        scopeRef: input.scopeRef,
        chunkId: input.chunkId,
        revision: input.revision,
        updatedAtIso: input.updatedAtIso,
        envelope: input.envelope,
        expectedRemoteEtag: input.expectedRemoteEtag,
      });
      if (!res.ok) return res;
      return { ok: true, value: { pushed: true, remoteMeta: res.value } };
    }

    if (
      (mode === 'mode-c1-byo-firebase' || mode === 'mode-c2-owner-firebase') &&
      deps.firebaseGateway
    ) {
      const tenantUid = deps.context.getTenantUid();
      if (!tenantUid) {
        return {
          ok: false,
          error: { code: 'AUTHORIZATION_DENIED', message: '認証済みテナントIDが未設定です。' },
        };
      }
      const res = await deps.firebaseGateway.writeEncryptedChunk(
        {
          userId: tenantUid,
          scopeRef: input.scopeRef,
          chunkId: input.chunkId,
        },
        {
          ownerId: tenantUid,
          scope: input.scopeRef.scope,
          caseId: input.scopeRef.scope === 'case' ? input.scopeRef.caseId : 'GLOBAL',
          chunkType: inferChunkType(input.scopeRef, input.chunkId),
          revision: input.revision,
          envelope: input.envelope,
        },
      );
      if (!res.ok) return res;
      return { ok: true, value: { pushed: true } };
    }

    return { ok: true, value: { pushed: false } };
  };

  const getSyncStatus = (): SyncStatusSummary => ({
    lifecycle,
    lastSyncedAtIso,
    lastErrorCode,
    unresolvedConflictCount: pendingConflicts.size,
    pendingOfflineQueueCount: offlineQueue.length,
    providerQuotas: [...providerQuotas],
  });

  const refreshProviderQuotas = async (): Promise<Result<readonly StorageProviderQuota[]>> => {
    if (!deps.context.getProviderQuotas) {
      return { ok: true, value: [] };
    }
    const quotasRes = await deps.context.getProviderQuotas();
    if (!quotasRes.ok) {
      lastErrorCode = quotasRes.error.code;
      if (pendingConflicts.size === 0) {
        lifecycle = 'error';
      }
      return quotasRes;
    }
    providerQuotas = [...quotasRes.value];
    return { ok: true, value: [...providerQuotas] };
  };

  const persistEncryptedChunk = async (input: {
    readonly scopeRef: VaultScopeRef;
    readonly chunkId: string;
    readonly envelope: CascadeEnvelope;
  }): Promise<Result<void>> => {
    const key = buildLocalChunkKey(input.scopeRef, input.chunkId);
    const existing = await deps.indexedDbStore.getChunk(key);
    const nextRevision = existing.ok && existing.value ? existing.value.revision + 1 : 1;
    const nowIso = deps.clock.nowIso();

    // Invariant: Always persist locally in IndexedDB (B-02) BEFORE any remote I/O
    const localRes = await deps.indexedDbStore.putChunk({
      key,
      revision: nextRevision,
      updatedAtIso: nowIso,
      envelope: input.envelope,
    });
    if (!localRes.ok) {
      lifecycle = 'error';
      lastErrorCode = localRes.error.code;
      return localRes;
    }

    const mode = deps.context.getOperationMode();
    if (mode === 'mode-a-local') {
      return { ok: true, value: undefined };
    }

    if (!isCurrentlyOnline()) {
      enqueueOfflineEntry({
        chunkKey: key,
        scopeRef: input.scopeRef,
        chunkId: input.chunkId,
        revision: nextRevision,
        queuedAtIso: nowIso,
        retryCount: 0,
        lastErrorCode: null,
      });
      return { ok: true, value: undefined };
    }

    const hasRemoteTransport =
      (mode === 'mode-b-byo-cloud' && Boolean(deps.context.pushRemoteChunk)) ||
      ((mode === 'mode-c1-byo-firebase' || mode === 'mode-c2-owner-firebase') &&
        Boolean(deps.firebaseGateway));
    if (!hasRemoteTransport) {
      return { ok: true, value: undefined };
    }

    if (
      (mode === 'mode-c1-byo-firebase' || mode === 'mode-c2-owner-firebase') &&
      !deps.context.getTenantUid()
    ) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '認証済みテナントIDが未設定です。' },
      };
    }

    const taskId = `persist-chunk-${input.chunkId}-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '暗号化チャンクをリモート同期中');
    const remoteRes = await pushChunkToRemote({
      scopeRef: input.scopeRef,
      chunkId: input.chunkId,
      revision: nextRevision,
      updatedAtIso: nowIso,
      envelope: input.envelope,
    });
    if (!remoteRes.ok) {
      lifecycle = 'error';
      lastErrorCode = remoteRes.error.code;
      if (isRetryableRemoteError(remoteRes.error)) {
        enqueueOfflineEntry({
          chunkKey: key,
          scopeRef: input.scopeRef,
          chunkId: input.chunkId,
          revision: nextRevision,
          queuedAtIso: nowIso,
          retryCount: 0,
          lastErrorCode: remoteRes.error.code,
        });
      }
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: remoteRes.error.message });
      return remoteRes;
    }

    removeOfflineQueueKey(key);
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: undefined };
  };

  const persistEncryptedBlob = async (
    blobId: string,
    encryptedBytes: Uint8Array,
    preferredProvider?: CloudProviderId,
    caseId?: string,
  ): Promise<Result<{ readonly storedProvider: CloudProviderId }>> => {
    const localRes = await deps.indexedDbStore.putEncryptedBlob(blobId, encryptedBytes);
    if (!localRes.ok) {
      lifecycle = 'error';
      lastErrorCode = localRes.error.code;
      return localRes;
    }

    const mode = deps.context.getOperationMode();
    if (mode === 'mode-a-local') {
      return { ok: true, value: { storedProvider: 'indexeddb' } };
    }

    if (!deps.context.getProviderQuotas || !deps.context.putProviderBlob) {
      return { ok: true, value: { storedProvider: 'indexeddb' } };
    }

    const quotasRes = await deps.context.getProviderQuotas();
    if (!quotasRes.ok) {
      lifecycle = 'error';
      lastErrorCode = quotasRes.error.code;
      return quotasRes;
    }
    providerQuotas = quotasRes.value;

    const effectivePreferredProvider =
      preferredProvider ?? (caseId ? deps.context.getCasePreferredProvider?.(caseId) : undefined);

    const routeRes = deps.storageRouter.selectRoute(
      encryptedBytes.byteLength,
      quotasRes.value,
      effectivePreferredProvider,
    );
    if (!routeRes.ok) {
      lifecycle = 'error';
      lastErrorCode = routeRes.error.code;
      return routeRes;
    }

    const providersToTry: readonly CloudProviderId[] = [
      routeRes.value.primaryProvider,
      ...routeRes.value.fallbackChain,
    ];
    for (const provider of providersToTry) {
      if (provider === 'indexeddb') {
        return { ok: true, value: { storedProvider: 'indexeddb' } };
      }
      const remotePut = await deps.context.putProviderBlob(provider, blobId, encryptedBytes);
      if (remotePut.ok) {
        return { ok: true, value: { storedProvider: provider } };
      }
      lastErrorCode = remotePut.error.code;
    }

    lifecycle = 'error';
    return {
      ok: false,
      error: {
        code: lastErrorCode ?? 'EXTERNAL_IO_ERROR',
        message: '利用可能なすべてのリモート保存先への書き込みに失敗しました。',
      },
    };
  };

  const getOfflineQueue = (): readonly OfflineSyncQueueEntry[] => [...offlineQueue];

  const flushOfflineQueue = async (): Promise<Result<OfflineQueueFlushResult>> => {
    if (!isCurrentlyOnline()) {
      return {
        ok: true,
        value: {
          flushedCount: 0,
          failedCount: 0,
          remainingCount: offlineQueue.length,
          skippedOffline: true,
        },
      };
    }

    const snapshot = [...offlineQueue];
    if (snapshot.length === 0) {
      return {
        ok: true,
        value: {
          flushedCount: 0,
          failedCount: 0,
          remainingCount: 0,
          skippedOffline: false,
        },
      };
    }

    const taskId = `flush-offline-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '未送信のオフライン変更を再送中');

    let flushedCount = 0;
    let failedCount = 0;
    const remainingEntries: OfflineSyncQueueEntry[] = [];

    for (let i = 0; i < snapshot.length; i += 1) {
      const entry = snapshot[i];
      if (!entry) continue;
      deps.uiFeedback.updateTaskProgress(taskId, ((i + 1) / snapshot.length) * 100, {
        processed: i + 1,
        total: snapshot.length,
      });

      const localRes = await deps.indexedDbStore.getChunk(entry.chunkKey);
      if (!localRes.ok) {
        failedCount += 1;
        lastErrorCode = localRes.error.code;
        remainingEntries.push({
          ...entry,
          retryCount: entry.retryCount + 1,
          lastErrorCode: localRes.error.code,
        });
        continue;
      }
      if (!localRes.value) {
        // Chunk no longer exists locally; safely drop from queue
        continue;
      }

      const pushRes = await pushChunkToRemote({
        scopeRef: entry.scopeRef,
        chunkId: entry.chunkId,
        revision: localRes.value.revision,
        updatedAtIso: localRes.value.updatedAtIso,
        envelope: localRes.value.envelope,
      });
      if (!pushRes.ok) {
        failedCount += 1;
        lastErrorCode = pushRes.error.code;
        remainingEntries.push({
          ...entry,
          revision: localRes.value.revision,
          retryCount: entry.retryCount + 1,
          lastErrorCode: pushRes.error.code,
        });
        continue;
      }

      flushedCount += 1;
    }

    offlineQueue = remainingEntries;
    deps.uiFeedback.finishTask(
      taskId,
      failedCount === 0
        ? { ok: true }
        : { ok: false, rawErrorMessage: `${failedCount}件の再送に失敗しました。` },
    );

    return {
      ok: true,
      value: {
        flushedCount,
        failedCount,
        remainingCount: offlineQueue.length,
        skippedOffline: false,
      },
    };
  };

  const synchronizeNow = async (): Promise<
    Result<{
      readonly pushedCount: number;
      readonly pulledCount: number;
      readonly conflictCount: number;
    }>
  > => {
    if (lifecycle === 'syncing') {
      return {
        ok: false,
        error: { code: 'CONFLICT', message: '同期処理がすでに実行中です。' },
      };
    }

    const mode = deps.context.getOperationMode();
    if (mode === 'mode-a-local') {
      return { ok: true, value: { pushedCount: 0, pulledCount: 0, conflictCount: 0 } };
    }

    lifecycle = 'syncing';
    lastErrorCode = null;
    const taskId = `sync-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '暗号化金庫を同期中');

    if (!deps.context.listRemoteChunks) {
      lifecycle = pendingConflicts.size > 0 ? 'conflict-pending' : 'idle';
      lastSyncedAtIso = deps.clock.nowIso();
      deps.uiFeedback.finishTask(taskId, { ok: true });
      return { ok: true, value: { pushedCount: 0, pulledCount: 0, conflictCount: 0 } };
    }

    const remoteRes = await deps.context.listRemoteChunks();
    if (!remoteRes.ok) {
      lifecycle = 'error';
      lastErrorCode = remoteRes.error.code;
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: remoteRes.error.message });
      return remoteRes;
    }

    let pushedCount = 0;
    let pulledCount = 0;
    let conflictCount = 0;
    const nowIso = deps.clock.nowIso();
    const processedRemoteKeys = new Set<string>();

    for (const remote of remoteRes.value) {
      const key = buildLocalChunkKey(remote.scopeRef, remote.meta.chunkId);
      processedRemoteKeys.add(key);

      const localRes = await deps.indexedDbStore.getChunk(key);
      if (!localRes.ok) {
        lifecycle = 'error';
        lastErrorCode = localRes.error.code;
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: localRes.error.message });
        return localRes;
      }

      if (!localRes.value) {
        await deps.indexedDbStore.putChunk({
          key,
          revision: remote.meta.revision,
          updatedAtIso: remote.meta.updatedAtIso,
          envelope: remote.envelope,
        });
        lastSyncedRevisionByKey.set(key, remote.meta);
        adoptedRemoteEtagByKey.set(key, {
          ciphertextBase64: remote.envelope.ciphertextBase64,
          etagOrHash: remote.meta.etagOrHash,
        });
        pulledCount += 1;
        continue;
      }

      const localMeta = buildLocalMeta(key, remote.meta.chunkId, localRes.value);
      const baseMeta = lastSyncedRevisionByKey.get(key) ?? null;

      const planRes = deps.conflictResolver.evaluateSyncState({
        baseSyncedMeta: baseMeta,
        localMeta,
        remoteMeta: remote.meta,
        detectedAtIso: nowIso,
      });
      if (!planRes.ok) {
        lifecycle = 'error';
        lastErrorCode = planRes.error.code;
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: planRes.error.message });
        return planRes;
      }

      if (planRes.value.action === 'fast-forward-pull-remote') {
        await deps.indexedDbStore.putChunk({
          key,
          revision: remote.meta.revision,
          updatedAtIso: remote.meta.updatedAtIso,
          envelope: remote.envelope,
        });
        lastSyncedRevisionByKey.set(key, remote.meta);
        adoptedRemoteEtagByKey.set(key, {
          ciphertextBase64: remote.envelope.ciphertextBase64,
          etagOrHash: remote.meta.etagOrHash,
        });
        pulledCount += 1;
      } else if (planRes.value.action === 'fast-forward-push-local') {
        const pushRes = await pushChunkToRemote({
          scopeRef: remote.scopeRef,
          chunkId: remote.meta.chunkId,
          revision: localRes.value.revision,
          updatedAtIso: localRes.value.updatedAtIso,
          envelope: localRes.value.envelope,
          expectedRemoteEtag: remote.meta.etagOrHash,
        });
        if (!pushRes.ok) {
          lastErrorCode = pushRes.error.code;
          if (isRetryableRemoteError(pushRes.error)) {
            enqueueOfflineEntry({
              chunkKey: key,
              scopeRef: remote.scopeRef,
              chunkId: remote.meta.chunkId,
              revision: localRes.value.revision,
              queuedAtIso: nowIso,
              retryCount: 0,
              lastErrorCode: pushRes.error.code,
            });
          }
          continue;
        }
        pushedCount += 1;
        lastSyncedRevisionByKey.set(key, pushRes.value.remoteMeta ?? localMeta);
        removeOfflineQueueKey(key);
      } else if (planRes.value.action === 'conflict-preserve-both') {
        const conflictChunkId =
          planRes.value.conflictBackupChunkId ??
          `${remote.meta.chunkId}__conflict_${deps.clock.nowEpochMs()}`;
        const conflictKey = buildLocalChunkKey(remote.scopeRef, conflictChunkId);
        await deps.indexedDbStore.putChunk({
          key: conflictKey,
          revision: planRes.value.nextRevision,
          updatedAtIso: nowIso,
          envelope: remote.envelope,
        });
        const conflictId = `${key}::${conflictChunkId}`;
        pendingConflicts.set(conflictId, {
          record: {
            conflictId,
            scopeRef: remote.scopeRef,
            chunkId: remote.meta.chunkId,
            localRevision: localRes.value.revision,
            remoteRevision: remote.meta.revision,
            conflictBackupChunkId: conflictChunkId,
            detectedAtIso: nowIso,
            reason: planRes.value.reason,
            remoteEnvelope: remote.envelope,
          },
          remoteMeta: remote.meta,
        });
        conflictCount += 1;
      }
    }

    // Scan local-only real chunks for push (excluding backup chunks)
    const allLocalKeysRes = await deps.indexedDbStore.listKeysByPrefix('');
    if (allLocalKeysRes.ok) {
      for (const localKey of allLocalKeysRes.value) {
        if (processedRemoteKeys.has(localKey)) continue;
        const parsedKey = parseLocalChunkKey(localKey);
        if (!parsedKey || isBackupChunkId(parsedKey.chunkId)) continue;

        const localRes = await deps.indexedDbStore.getChunk(localKey);
        if (!localRes.ok || !localRes.value) continue;

        const localMeta = buildLocalMeta(localKey, parsedKey.chunkId, localRes.value);
        const baseMeta = lastSyncedRevisionByKey.get(localKey) ?? null;
        const planRes = deps.conflictResolver.evaluateSyncState({
          baseSyncedMeta: baseMeta,
          localMeta,
          remoteMeta: null,
          detectedAtIso: nowIso,
        });
        if (!planRes.ok || planRes.value.action !== 'fast-forward-push-local') continue;

        const pushRes = await pushChunkToRemote({
          scopeRef: parsedKey.scopeRef,
          chunkId: parsedKey.chunkId,
          revision: localRes.value.revision,
          updatedAtIso: localRes.value.updatedAtIso,
          envelope: localRes.value.envelope,
        });
        if (!pushRes.ok) {
          lastErrorCode = pushRes.error.code;
          if (isRetryableRemoteError(pushRes.error)) {
            enqueueOfflineEntry({
              chunkKey: localKey,
              scopeRef: parsedKey.scopeRef,
              chunkId: parsedKey.chunkId,
              revision: localRes.value.revision,
              queuedAtIso: nowIso,
              retryCount: 0,
              lastErrorCode: pushRes.error.code,
            });
          }
          continue;
        }
        if (pushRes.value.pushed) {
          pushedCount += 1;
          lastSyncedRevisionByKey.set(localKey, pushRes.value.remoteMeta ?? localMeta);
          removeOfflineQueueKey(localKey);
        }
      }
    }

    lastSyncedAtIso = nowIso;
    lifecycle = pendingConflicts.size > 0 ? 'conflict-pending' : 'idle';
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: { pushedCount, pulledCount, conflictCount } };
  };

  const pushEncryptedVaultKeyHeader = async (
    input: PushEncryptedVaultKeyHeaderInput,
  ): Promise<Result<PushEncryptedVaultKeyHeaderOutcome>> => {
    if (
      !input ||
      !ALLOWED_VAULT_KEY_HEADER_TRIGGERS.has(input.trigger) ||
      !input.envelope ||
      typeof input.envelope.ciphertextBase64 !== 'string' ||
      input.envelope.ciphertextBase64.trim().length === 0 ||
      typeof input.revision !== 'number' ||
      !Number.isInteger(input.revision) ||
      input.revision < 1
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '金庫鍵ヘッダ同期の入力パラメータが不正です。',
        },
      };
    }

    const mode = deps.context.getOperationMode();
    if (mode === 'mode-a-local') {
      return { ok: true, value: { pushed: false, queuedOffline: false } };
    }

    const scopeRef: VaultScopeRef = { scope: 'global' };
    const chunkId = VAULT_CONFIG_CHUNK_ID;
    const chunkKey = buildLocalChunkKey(scopeRef, chunkId);
    const nowIso = deps.clock.nowIso();

    if (!isCurrentlyOnline()) {
      enqueueOfflineEntry({
        chunkKey,
        scopeRef,
        chunkId,
        revision: input.revision,
        queuedAtIso: nowIso,
        retryCount: 0,
        lastErrorCode: null,
      });
      return { ok: true, value: { pushed: false, queuedOffline: true } };
    }

    const pushRes = await pushChunkToRemote({
      scopeRef,
      chunkId,
      revision: input.revision,
      updatedAtIso: nowIso,
      envelope: input.envelope,
    });
    if (!pushRes.ok) {
      lastErrorCode = pushRes.error.code;
      enqueueOfflineEntry({
        chunkKey,
        scopeRef,
        chunkId,
        revision: input.revision,
        queuedAtIso: nowIso,
        retryCount: 0,
        lastErrorCode: pushRes.error.code,
      });
      return { ok: true, value: { pushed: false, queuedOffline: true } };
    }

    if (pushRes.value.pushed) {
      removeOfflineQueueKey(chunkKey);
      return { ok: true, value: { pushed: true, queuedOffline: false } };
    }
    return { ok: true, value: { pushed: false, queuedOffline: false } };
  };

  const reconcileRemoteVaultKeyHeader = (input: {
    readonly local: SyncableVaultKeyHeaderSnapshot;
    readonly remote: SyncableVaultKeyHeaderSnapshot;
  }): Result<VaultKeyHeaderMergePlan> => deps.conflictResolver.planVaultKeyHeaderMerge(input);

  const listPendingConflicts = (): readonly PendingSyncConflictRecord[] =>
    [...pendingConflicts.values()].map((entry) => entry.record);

  const resolvePendingConflict = async (
    conflictId: string,
    decision: ConflictResolutionDecision,
  ): Promise<Result<ConflictResolutionOutcome>> => {
    const stored = pendingConflicts.get(conflictId);
    if (!stored) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '指定された未解決競合が見つかりません。' },
      };
    }

    const { record: conflict, remoteMeta } = stored;
    const nowIso = deps.clock.nowIso();
    const planRes = deps.conflictResolver.planConflictResolution({
      chunkId: conflict.chunkId,
      localRevision: conflict.localRevision,
      remoteRevision: conflict.remoteRevision,
      decision,
      hasRemoteEnvelope: Boolean(conflict.remoteEnvelope),
      resolvedAtIso: nowIso,
    });
    if (!planRes.ok) return planRes;

    const mainKey = buildLocalChunkKey(conflict.scopeRef, conflict.chunkId);
    const localRes = await deps.indexedDbStore.getChunk(mainKey);
    if (!localRes.ok) return localRes;
    if (!localRes.value) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '競合対象のローカルチャンクが見つかりません。' },
      };
    }

    if (decision === 'keep-local') {
      const localEnvelope = localRes.value.envelope;
      const saveRes = await deps.indexedDbStore.putChunk({
        key: mainKey,
        revision: planRes.value.nextRevision,
        updatedAtIso: nowIso,
        envelope: localEnvelope,
      });
      if (!saveRes.ok) return saveRes;

      if (!isCurrentlyOnline()) {
        enqueueOfflineEntry({
          chunkKey: mainKey,
          scopeRef: conflict.scopeRef,
          chunkId: conflict.chunkId,
          revision: planRes.value.nextRevision,
          queuedAtIso: nowIso,
          retryCount: 0,
          lastErrorCode: null,
        });
      } else {
        const pushRes = await pushChunkToRemote({
          scopeRef: conflict.scopeRef,
          chunkId: conflict.chunkId,
          revision: planRes.value.nextRevision,
          updatedAtIso: nowIso,
          envelope: localEnvelope,
        });
        if (!pushRes.ok) {
          lastErrorCode = pushRes.error.code;
          if (isRetryableRemoteError(pushRes.error)) {
            enqueueOfflineEntry({
              chunkKey: mainKey,
              scopeRef: conflict.scopeRef,
              chunkId: conflict.chunkId,
              revision: planRes.value.nextRevision,
              queuedAtIso: nowIso,
              retryCount: 0,
              lastErrorCode: pushRes.error.code,
            });
          } else {
            return pushRes;
          }
        }
      }

      const localHash = computeEnvelopeHash(localEnvelope);
      adoptedRemoteEtagByKey.delete(mainKey);
      lastSyncedRevisionByKey.set(mainKey, {
        chunkId: conflict.chunkId,
        revision: planRes.value.nextRevision,
        etagOrHash: localHash,
        updatedAtIso: nowIso,
      });
      pendingConflicts.delete(conflictId);
      lifecycle = pendingConflicts.size > 0 ? 'conflict-pending' : 'idle';

      return {
        ok: true,
        value: {
          conflictId,
          decision: 'keep-local',
          appliedRevision: planRes.value.nextRevision,
          appliedEnvelope: localEnvelope,
        },
      };
    }

    // decision === 'adopt-remote'
    if (planRes.value.decision !== 'adopt-remote') {
      return {
        ok: false,
        error: { code: 'INVARIANT_VIOLATION', message: '競合解決計画の種別が一致しません。' },
      };
    }
    const backupChunkId = planRes.value.localBackupChunkId;
    const backupKey = buildLocalChunkKey(conflict.scopeRef, backupChunkId);
    const backupSaveRes = await deps.indexedDbStore.putChunk({
      key: backupKey,
      revision: localRes.value.revision,
      updatedAtIso: nowIso,
      envelope: localRes.value.envelope,
    });
    if (!backupSaveRes.ok) return backupSaveRes;

    const adoptSaveRes = await deps.indexedDbStore.putChunk({
      key: mainKey,
      revision: planRes.value.nextRevision,
      updatedAtIso: nowIso,
      envelope: conflict.remoteEnvelope,
    });
    if (!adoptSaveRes.ok) return adoptSaveRes;

    adoptedRemoteEtagByKey.set(mainKey, {
      ciphertextBase64: conflict.remoteEnvelope.ciphertextBase64,
      etagOrHash: remoteMeta.etagOrHash,
    });
    lastSyncedRevisionByKey.set(mainKey, {
      chunkId: conflict.chunkId,
      revision: planRes.value.nextRevision,
      etagOrHash: remoteMeta.etagOrHash,
      updatedAtIso: nowIso,
    });
    pendingConflicts.delete(conflictId);
    lifecycle = pendingConflicts.size > 0 ? 'conflict-pending' : 'idle';

    return {
      ok: true,
      value: {
        conflictId,
        decision: 'adopt-remote',
        appliedRevision: planRes.value.nextRevision,
        appliedEnvelope: conflict.remoteEnvelope,
        localBackupChunkId: backupChunkId,
      },
    };
  };

  const runBatchOriginalHashReverification = async (
    caseId: string,
  ): Promise<Result<BatchReverificationReport>> => {
    const taskId = `reverify-${caseId}-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '原本証跡ハッシュの一括再検証を実行中');

    const records = deps.context.getCaseEvidenceIntegrityRecords(caseId);
    const items: BatchReverificationItem[] = [];

    for (let i = 0; i < records.length; i += 1) {
      const record = records[i];
      if (!record) continue;
      deps.uiFeedback.updateTaskProgress(
        taskId,
        records.length > 0 ? ((i + 1) / records.length) * 100 : 100,
        { processed: i + 1, total: records.length },
      );

      const bytesRes = await deps.context.loadOriginalEvidenceBytes(record.evidenceId, caseId);
      if (!bytesRes.ok) {
        items.push({
          evidenceId: record.evidenceId,
          expected: record.originalHashes,
          actual: null,
        });
        continue;
      }

      const hashRes = await deps.cryptoWorker.computeDualHashAsync(bytesRes.value);
      items.push({
        evidenceId: record.evidenceId,
        expected: record.originalHashes,
        actual: hashRes.ok ? hashRes.value : null,
      });
    }

    const reportRes = deps.evidenceIntegrity.evaluateBatchReverification(
      items,
      deps.clock.nowIso(),
    );
    if (!reportRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: reportRes.error.message });
      return reportRes;
    }

    if (deps.context.updateEvidenceLastVerifiedAt && reportRes.value.passedIds.length > 0) {
      const persistRes = await deps.context.updateEvidenceLastVerifiedAt(
        caseId,
        reportRes.value.verifiedAtIso,
        reportRes.value.passedIds,
      );
      if (!persistRes.ok) {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: persistRes.error.message,
        });
        return persistRes;
      }
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return reportRes;
  };

  const containerCodec =
    deps.containerCodec ??
    createVaultContainerCompatibilityCodec({
      backupSerializer: deps.backupSerializer,
      cryptoWorker: deps.cryptoWorker,
    });

  const exportFullEncryptedBackup = async (
    input: ExportFullEncryptedBackupInput,
  ): Promise<Result<ExportFullEncryptedBackupOutcome>> => {
    const tenantUid = deps.context.getTenantUid();
    if (!tenantUid) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: 'バックアップには解錠済みセッションが必要です。',
        },
      };
    }

    if (!input || typeof input.passphrase !== 'string' || input.passphrase.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'passphrase',
          message: 'バックアップ暗号化に使用するマスターパスフレーズを入力してください。',
        },
      };
    }

    if (deps.context.verifyMasterPassphrase) {
      const verifyRes = await deps.context.verifyMasterPassphrase(input.passphrase);
      if (!verifyRes.ok) {
        return verifyRes;
      }
    }

    const vaultHeader = deps.context.getVaultKeyHeader?.() ?? null;
    if (!vaultHeader) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '金庫鍵ヘッダが存在しないため暗号化バックアップを作成できません。',
        },
      };
    }

    const taskId = `backup-export-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '暗号化フルバックアップを作成中');

    const allKeysRes = await deps.indexedDbStore.listKeysByPrefix('');
    if (!allKeysRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: allKeysRes.error.message });
      return allKeysRes;
    }

    let encryptedGlobal: BackupCascadeEnvelope | null = null;
    const encryptedCases: Record<string, BackupCascadeEnvelope> = {};
    const distinctCaseIds = new Set<string>();

    for (const key of allKeysRes.value) {
      const chunkRes = await deps.indexedDbStore.getChunk(key);
      if (!chunkRes.ok || !chunkRes.value) continue;

      if (key === 'global:global' || key === 'global/global') {
        encryptedGlobal = chunkRes.value.envelope;
      } else if (key.startsWith('global/') || key.startsWith('global:')) {
        if (!encryptedGlobal) {
          encryptedGlobal = chunkRes.value.envelope;
        }
      } else if (key.startsWith('case/')) {
        const parts = key.split('/');
        const caseId = parts[1];
        if (caseId) {
          distinctCaseIds.add(caseId);
          encryptedCases[key] = chunkRes.value.envelope;
        }
      } else if (key.startsWith('case:')) {
        const caseId = key.slice('case:'.length);
        if (caseId) {
          distinctCaseIds.add(caseId);
          encryptedCases[caseId] = chunkRes.value.envelope;
        }
      }
    }

    if (!encryptedGlobal) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: '共通領域（global）の暗号化チャンクが見つかりません。',
      });
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '共通領域（global）の暗号化チャンクが欠落しているためバックアップできません。',
        },
      };
    }

    const encryptedBlobs: Record<string, BackupCascadeEnvelope> = {};
    if (deps.context.exportAllEncryptedBlobs) {
      const blobsRes = await deps.context.exportAllEncryptedBlobs();
      if (!blobsRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: blobsRes.error.message });
        return blobsRes;
      }
      for (const [blobKey, env] of Object.entries(blobsRes.value)) {
        encryptedBlobs[blobKey] = env;
      }
    }

    const missingBlobKeys: string[] = [];
    const referencedBlobIds = deps.context.listReferencedBlobIds();
    const seenReferenced = new Set<string>();
    for (const rawKey of referencedBlobIds) {
      const blobKey = typeof rawKey === 'string' ? rawKey.trim() : '';
      if (!blobKey || seenReferenced.has(blobKey)) continue;
      seenReferenced.add(blobKey);
      if (Object.hasOwn(encryptedBlobs, blobKey)) continue;

      if (deps.context.fetchRemoteEncryptedBlob) {
        const remoteRes = await deps.context.fetchRemoteEncryptedBlob(blobKey);
        if (remoteRes.ok && remoteRes.value) {
          encryptedBlobs[blobKey] = remoteRes.value;
          continue;
        }
      }
      missingBlobKeys.push(blobKey);
    }

    const bundle: CanonicalVaultBackupBundle = {
      exportedAtIso: deps.clock.nowIso(),
      header: vaultHeader,
      encryptedGlobal,
      encryptedCases,
      encryptedBlobs,
    };

    const outerArgon2Params = deps.context.getOuterArgon2Params?.() ?? {
      memoryKiB: 65_536,
      iterations: 3,
      parallelism: 1,
    };

    const encodedRes = await containerCodec.encodeContainer({
      bundle,
      passphrase: input.passphrase,
      outerArgon2Params,
      ...(input.targetFormatVersion !== undefined
        ? { targetFormatVersion: input.targetFormatVersion }
        : {}),
      ...(input.paddingBlockSize !== undefined ? { paddingBlockSize: input.paddingBlockSize } : {}),
    });
    if (!encodedRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: encodedRes.error.message });
      return encodedRes;
    }

    const stamp = deps.clock.nowIso().slice(0, 10).replaceAll('-', '');
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        fileName: `shokoban-backup-${stamp}.shokoban-vault`,
        containerBytes: encodedRes.value.bytes,
        formatVersion: encodedRes.value.formatVersion,
        bundledCaseCount: distinctCaseIds.size,
        bundledBlobCount: encodedRes.value.bundledBlobCount,
        missingBlobKeys,
        totalBytes: encodedRes.value.totalBytes,
        compatibilityWarnings: encodedRes.value.compatibilityWarnings,
      },
    };
  };

  const restoreFullEncryptedBackup = async (
    input: RestoreFullEncryptedBackupInput,
  ): Promise<Result<RestoreFullEncryptedBackupOutcome>> => {
    if (!deps.context.isConfirmationApproved('restore-backup')) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: 'バックアップ復元の確認承認が必要です。' },
      };
    }

    if (!input || !(input.containerBytes instanceof Uint8Array)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'containerBytes',
          message: '復元対象の暗号化コンテナファイル（.shokoban-vault）が不正です。',
        },
      };
    }

    if (typeof input.passphrase !== 'string' || input.passphrase.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'passphrase',
          message: '復号に使用するマスターパスフレーズを入力してください。',
        },
      };
    }

    const taskId = `backup-restore-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '暗号化フルバックアップを検証・復元中');

    // Authenticate-then-Write: decode, verify outer MAC + inner manifest SHA-256 BEFORE any vault write
    const decoded = await containerCodec.decodeContainer({
      containerBytes: input.containerBytes,
      passphrase: input.passphrase,
    });
    if (!decoded.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: decoded.error.message });
      return decoded;
    }

    const { bundle, detectedFormatVersion, bundledBlobCount } = decoded.value;

    // 0. Optional inner vault-bundle cryptographic verification BEFORE any destructive purge
    if (deps.context.verifyRestoredVaultBundle) {
      const verifyRes = await deps.context.verifyRestoredVaultBundle(bundle, input.passphrase);
      if (!verifyRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: verifyRes.error.message });
        return verifyRes;
      }
    }

    // 0.5 Authenticate-then-Purge-then-Write: clean local vault state before writing restored bundle
    const purgeRes = deps.context.purgeLocalVaultDataBeforeRestore
      ? await deps.context.purgeLocalVaultDataBeforeRestore()
      : await deps.indexedDbStore.clearAllLocalData();
    if (!purgeRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: purgeRes.error.message });
      return purgeRes;
    }

    // 1. Apply restored vault key header
    if (deps.context.applyRestoredVaultHeader) {
      const headerRes = await deps.context.applyRestoredVaultHeader(bundle.header);
      if (!headerRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: headerRes.error.message });
        return headerRes;
      }
    }

    // 2. Write encrypted global & case chunks
    const nowIso = deps.clock.nowIso();
    const globalPutRes = await deps.indexedDbStore.putChunk({
      key: 'global/global',
      revision: 1,
      updatedAtIso: nowIso,
      envelope: bundle.encryptedGlobal as CascadeEnvelope,
    });
    if (!globalPutRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: globalPutRes.error.message,
      });
      return globalPutRes;
    }

    const restoredCaseIds = new Set<string>();
    for (const [entryKey, envelope] of Object.entries(bundle.encryptedCases)) {
      const chunkKey = entryKey.startsWith('case/') ? entryKey : `case/${entryKey}/${entryKey}`;
      const caseId = entryKey.startsWith('case/') ? (entryKey.split('/')[1] ?? entryKey) : entryKey;
      restoredCaseIds.add(caseId);
      const putRes = await deps.indexedDbStore.putChunk({
        key: chunkKey,
        revision: 1,
        updatedAtIso: nowIso,
        envelope: envelope as CascadeEnvelope,
      });
      if (!putRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: putRes.error.message });
        return putRes;
      }
    }

    // 3. Restore encrypted blobs
    if (deps.context.restoreEncryptedBlobs) {
      const blobRestoreRes = await deps.context.restoreEncryptedBlobs(
        bundle.encryptedBlobs as Readonly<Record<string, CascadeEnvelope>>,
      );
      if (!blobRestoreRes.ok) {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: blobRestoreRes.error.message,
        });
        return blobRestoreRes;
      }
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        detectedFormatVersion,
        restoredCaseCount: restoredCaseIds.size,
        restoredBlobCount: bundledBlobCount,
      },
    };
  };

  const migrateBetweenClouds = async (
    source: CloudProviderId,
    target: CloudProviderId,
  ): Promise<Result<{ readonly migratedCount: number }>> => {
    if (
      !deps.context.listProviderBlobs ||
      !deps.context.putProviderBlob ||
      !deps.context.getProviderQuotas
    ) {
      return {
        ok: false,
        error: { code: 'INVARIANT_VIOLATION', message: 'クラウド移行プロバイダが未接続です。' },
      };
    }

    const taskId = `cloud-migrate-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'クラウド間の暗号化データ移行を実行中');

    const [sourceBlobsRes, quotasRes] = await Promise.all([
      deps.context.listProviderBlobs(source),
      deps.context.getProviderQuotas(),
    ]);
    if (!sourceBlobsRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: sourceBlobsRes.error.message,
      });
      return sourceBlobsRes;
    }
    if (!quotasRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: quotasRes.error.message });
      return quotasRes;
    }

    const targetQuota = quotasRes.value.find((q) => q.provider === target);
    if (!targetQuota) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: '移行先プロバイダの空き容量情報を取得できませんでした。',
      });
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '移行先プロバイダが見つかりません。' },
      };
    }

    const planRes = deps.storageRouter.planMigration(
      source,
      target,
      sourceBlobsRes.value.map((b) => ({
        blobId: b.blobId,
        sizeBytes: b.bytes?.byteLength ?? 0,
      })),
      targetQuota,
    );
    if (!planRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: planRes.error.message });
      return planRes;
    }
    if (!planRes.value.feasible) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: '移行先の空き容量が不足しています。',
      });
      return {
        ok: false,
        error: { code: 'QUOTA_EXCEEDED', message: '移行先プロバイダの容量が不足しています。' },
      };
    }

    let migratedCount = 0;
    for (const blob of sourceBlobsRes.value) {
      const payload = blob.bytes ?? new Uint8Array();
      const putRes = await deps.context.putProviderBlob(target, blob.blobId, payload);
      if (!putRes.ok) {
        deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: putRes.error.message });
        return putRes;
      }
      migratedCount += 1;
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: { migratedCount } };
  };

  const cleanupOrphanBlobs = async (
    provider: CloudProviderId,
    dryRun: boolean,
  ): Promise<Result<{ readonly orphanIds: readonly string[]; readonly deletedCount: number }>> => {
    if (!dryRun && !deps.context.isConfirmationApproved('cleanup-orphans')) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '孤立ファイル削除の確認承認が必要です。' },
      };
    }
    if (!deps.context.listProviderBlobs) {
      return { ok: true, value: { orphanIds: [], deletedCount: 0 } };
    }

    const taskId = `orphan-clean-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '孤立暗号化ファイルの確認を実行中');

    const blobsRes = await deps.context.listProviderBlobs(provider);
    if (!blobsRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: blobsRes.error.message });
      return blobsRes;
    }

    const referencedSet = new Set(deps.context.listReferencedBlobIds());
    const orphanRes = deps.storageRouter.detectOrphanBlobs(
      blobsRes.value.map((b) => b.blobId),
      referencedSet,
    );
    if (!orphanRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: orphanRes.error.message });
      return orphanRes;
    }

    if (dryRun) {
      deps.uiFeedback.finishTask(taskId, { ok: true });
      return { ok: true, value: { orphanIds: orphanRes.value, deletedCount: 0 } };
    }

    let deletedCount = 0;
    if (deps.context.deleteProviderBlob) {
      for (const orphanId of orphanRes.value) {
        const delRes = await deps.context.deleteProviderBlob(provider, orphanId);
        if (!delRes.ok) {
          deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: delRes.error.message });
          return delRes;
        }
        deletedCount += 1;
      }
    }

    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: { orphanIds: orphanRes.value, deletedCount } };
  };

  return {
    getSyncStatus,
    refreshProviderQuotas,
    persistEncryptedChunk,
    persistEncryptedBlob,
    getOfflineQueue,
    flushOfflineQueue,
    synchronizeNow,
    pushEncryptedVaultKeyHeader,
    reconcileRemoteVaultKeyHeader,
    listPendingConflicts,
    resolvePendingConflict,
    runBatchOriginalHashReverification,
    exportFullEncryptedBackup,
    restoreFullEncryptedBackup,
    migrateBetweenClouds,
    cleanupOrphanBlobs,
  };
}
