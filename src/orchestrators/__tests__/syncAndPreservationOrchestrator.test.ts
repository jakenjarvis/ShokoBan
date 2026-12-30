import { describe, expect, it, vi } from 'vitest';
import type { CryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient.contract';
import type { FirebaseVaultGateway } from '../../adapters/firebase/firebaseVaultGateway.contract';
import type {
  IndexedDbVaultStore,
  StoredEncryptedChunkRecord,
} from '../../adapters/storage/indexedDbVaultStore.contract';
import { vaultBackupSerializer } from '../../domain/backup/vaultBackupSerializer';
import type {
  CascadeEnvelope,
  ClockPort,
  CloudProviderId,
  DomainErrorCode,
  OperationMode,
  Result,
} from '../../domain/common/contracts';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import { evidenceIntegrityEngine } from '../../domain/evidence/evidenceIntegrityEngine';
import type { EvidenceIntegrityRecord } from '../../domain/evidence/evidenceIntegrityEngine.contract';
import { multiCloudStorageRouter } from '../../domain/sync/multiCloudStorageRouter';
import type { StorageProviderQuota } from '../../domain/sync/multiCloudStorageRouter.contract';
import { syncConflictResolver } from '../../domain/sync/syncConflictResolver';
import type { SyncChunkVersionMeta } from '../../domain/sync/syncConflictResolver.contract';
import { createSyncAndPreservationOrchestrator } from '../syncAndPreservationOrchestrator';
import type {
  RemoteChunkPushInput,
  RemoteChunkSnapshot,
  SyncAndPreservationContextPort,
} from '../syncAndPreservationOrchestrator.contract';
import type { WorkspaceUiFeedbackOrchestrator } from '../workspaceUiFeedbackOrchestrator.contract';

function makeEnvelope(tag: string): CascadeEnvelope {
  return {
    suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
    saltBase64: 'c2FsdDEyMzQ1Njc4OTAxMjM0NTY=',
    aesIvBase64: 'YWVzSXYxMjM0NTY3OA==',
    xchachaNonceBase64: 'eGNoYWNoYU5vbmNlMTIzNDU2Nzg5MDEyMzQ=',
    ciphertextBase64: Buffer.from(`cipher-${tag}`).toString('base64'),
    aadCanonical: `u1|case|case-1|chunk|${tag}|1`,
    blockSize: 256,
  };
}

function createFixture(options?: {
  mode?: OperationMode;
  isOnline?: boolean;
  remoteChunks?: readonly RemoteChunkSnapshot[];
  remoteWriteError?: DomainErrorCode | null;
  evidenceRecords?: readonly EvidenceIntegrityRecord[];
  evidenceBytes?: Readonly<Record<string, Uint8Array>>;
  exportedBlobs?: Readonly<Record<string, CascadeEnvelope>>;
  remoteEncryptedBlobs?: Readonly<Record<string, CascadeEnvelope | null>>;
  referencedBlobIds?: readonly string[];
  vaultKeyHeader?: Readonly<Record<string, unknown>> | null;
  omitGlobalChunk?: boolean;
  verifyMasterPassphraseOk?: boolean;
  confirmationApproved?: boolean;
  updateVerifiedError?: boolean;
  casePreferredProviders?: Readonly<Record<string, CloudProviderId>>;
  providerQuotas?: readonly StorageProviderQuota[];
  providerQuotasError?: DomainErrorCode | null;
  pushRemoteChunkImpl?: (input: RemoteChunkPushInput) => Promise<Result<SyncChunkVersionMeta>>;
}) {
  const mode: OperationMode = options?.mode ?? 'mode-c2-owner-firebase';
  let online = options?.isOnline ?? true;
  const chunks = new Map<string, StoredEncryptedChunkRecord>();
  const blobs = new Map<string, Uint8Array>();
  const providerBlobs = new Map<CloudProviderId, Map<string, Uint8Array>>([
    ['google-drive', new Map([['blob-orphan-1', new Uint8Array([1, 2, 3])]])],
    ['cloudflare-r2', new Map()],
  ]);
  const callOrder: string[] = [];

  const indexedDbStore: IndexedDbVaultStore = {
    putChunk: vi.fn(async (record: StoredEncryptedChunkRecord) => {
      callOrder.push('idb:putChunk');
      chunks.set(record.key, record);
      return { ok: true as const, value: undefined };
    }),
    getChunk: vi.fn(async (key: string) => ({
      ok: true as const,
      value: chunks.get(key) ?? null,
    })),
    listKeysByPrefix: vi.fn(async (prefix: string) => ({
      ok: true as const,
      value: [...chunks.keys()].filter((k) => k.startsWith(prefix)),
    })),
    deleteChunk: vi.fn(async (key: string) => {
      chunks.delete(key);
      return { ok: true as const, value: undefined };
    }),
    putEncryptedBlob: vi.fn(async (blobId: string, bytes: Uint8Array) => {
      callOrder.push('idb:putBlob');
      blobs.set(blobId, bytes);
      return { ok: true as const, value: undefined };
    }),
    getEncryptedBlob: vi.fn(async (blobId: string) => ({
      ok: true as const,
      value: blobs.get(blobId) ?? null,
    })),
    deleteEncryptedBlob: vi.fn(async (blobId: string) => {
      blobs.delete(blobId);
      return { ok: true as const, value: undefined };
    }),
    putPublicLawCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getPublicLawCache: vi.fn(async () => ({ ok: true as const, value: null })),
    listPublicLawCache: vi.fn(async () => ({ ok: true as const, value: [] })),
    deletePublicLawCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    clearPublicLawCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    putEgovCacheEntry: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getEgovCacheEntry: vi.fn(async () => ({ ok: true as const, value: null })),
    listEgovCacheEntries: vi.fn(async () => ({ ok: true as const, value: [] })),
    deleteEgovCacheEntry: vi.fn(async () => ({ ok: true as const, value: undefined })),
    clearEgovCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    estimateStorageQuota: vi.fn(async () => ({
      ok: true as const,
      value: { usageBytes: 100, quotaBytes: 50_000_000 },
    })),
    clearAllLocalData: vi.fn(async () => {
      chunks.clear();
      blobs.clear();
      return { ok: true as const, value: undefined };
    }),
  };

  const firebaseGateway: FirebaseVaultGateway = {
    connectDefaultOrByo: vi.fn(async () => ({
      ok: true as const,
      value: { projectId: 'proj', isByo: false },
    })),
    testConnection: vi.fn(async () => ({ ok: true as const, value: { reachable: true } })),
    subscribeAuthState: vi.fn(() => ({ ok: true as const, value: () => undefined })),
    signInWithGoogle: vi.fn(async () => ({
      ok: true as const,
      value: { uid: 'u1', emailVerified: true },
    })),
    signOut: vi.fn(async () => ({ ok: true as const, value: undefined })),
    readOrClaimOwnerLock: vi.fn(async () => ({
      ok: true as const,
      value: {
        state: { initialized: true, ownerUid: 'u1', allowPublicSignup: false },
        isAuthorizedTenant: true,
      },
    })),
    subscribeGlobalChunks: vi.fn(() => ({ ok: true as const, value: () => undefined })),
    deleteCaseChunks: vi.fn(async () => ({ ok: true as const, value: { deletedCount: 0 } })),
    writeEncryptedChunk: vi.fn(async () => {
      callOrder.push('firebase:writeChunk');
      if (options?.remoteWriteError) {
        return {
          ok: false as const,
          error: { code: options.remoteWriteError, message: `remote ${options.remoteWriteError}` },
        };
      }
      return { ok: true as const, value: undefined };
    }),
    readEncryptedChunk: vi.fn(async () => ({ ok: true as const, value: null })),
    subscribeEncryptedChunks: vi.fn(() => ({ ok: true as const, value: () => undefined })),
    createScopedShare: vi.fn(async () => ({ ok: true as const, value: undefined })),
    fetchAndIncrementScopedShare: vi.fn(async () => ({
      ok: false as const,
      error: { code: 'NOT_FOUND' as const, message: 'not found' },
    })),
    revokeScopedShare: vi.fn(async () => ({ ok: true as const, value: undefined })),
  };

  const cryptoWorker: CryptoWorkerClient = {
    deriveMvkAsync: vi.fn(async (passphrase: string, salt: Uint8Array) => {
      const p = new TextEncoder().encode(passphrase);
      const out = new Uint8Array(32);
      for (let i = 0; i < 32; i += 1) {
        out[i] = (p[i % Math.max(1, p.length)] ?? 0x33) ^ (salt[i % salt.length] ?? 0) ^ i;
      }
      return { ok: true as const, value: out };
    }),
    encryptBytesAsync: vi.fn(async () => ({ ok: true as const, value: makeEnvelope('enc') })),
    decryptBytesAsync: vi.fn(async () => ({ ok: true as const, value: new Uint8Array([1]) })),
    computeDualHashAsync: vi.fn(async (data: Uint8Array) =>
      dualHashDigestEngine.computeDualHash(data),
    ),
    terminateWorker: vi.fn(),
  };

  const uiFeedback: WorkspaceUiFeedbackOrchestrator = {
    getState: vi.fn(() => ({
      displayMode: 'real-name' as const,
      fontSize: 'medium-16' as const,
      rootFontPx: 16 as const,
      theme: 'system' as const,
      activeTasks: [],
      pendingConfirmDialog: null,
      safeDocumentTitle: '証拠番',
      temporarilyRevealedEvidenceIds: [],
      quickActionSheetOpen: false,
      pendingQuickAction: null,
    })),
    setNameDisplayMode: vi.fn(),
    evaluateThumbnailShield: vi.fn(() => ({
      mustBlur: false,
      reason: null,
    })),
    revealThumbnailTemporarily: vi.fn(),
    setFontSize: vi.fn(() => ({ ok: true as const, value: undefined })),
    setTheme: vi.fn(),
    beginTask: vi.fn(),
    updateTaskProgress: vi.fn(),
    finishTask: vi.fn(),
    runTrackedTask: vi.fn(async (_rawLabel, executor) => executor(() => undefined)),
    dismissFinishedTasks: vi.fn(),
    requestConfirmation: vi.fn(),
    dismissConfirmation: vi.fn(),
    listQuickActions: vi.fn(() => []),
    openQuickActionSheet: vi.fn(),
    closeQuickActionSheet: vi.fn(),
    triggerQuickAction: vi.fn(),
    consumePendingQuickAction: vi.fn(() => null),
  };

  const putProviderBlobSpy = vi.fn(
    async (provider: CloudProviderId, blobId: string, bytes: Uint8Array) => {
      callOrder.push(`remote:${provider}:putBlob`);
      const map = providerBlobs.get(provider) ?? new Map<string, Uint8Array>();
      map.set(blobId, bytes);
      providerBlobs.set(provider, map);
      return { ok: true as const, value: undefined };
    },
  );
  const deleteProviderBlobSpy = vi.fn(async (provider: CloudProviderId, blobId: string) => {
    providerBlobs.get(provider)?.delete(blobId);
    return { ok: true as const, value: undefined };
  });

  const pushRemoteChunkSpy = vi.fn(
    async (input: RemoteChunkPushInput): Promise<Result<SyncChunkVersionMeta>> => {
      callOrder.push(`remote:pushChunk:${input.chunkId}`);
      if (options?.pushRemoteChunkImpl) {
        return options.pushRemoteChunkImpl(input);
      }
      if (options?.remoteWriteError) {
        return {
          ok: false as const,
          error: { code: options.remoteWriteError, message: `remote ${options.remoteWriteError}` },
        };
      }
      return {
        ok: true as const,
        value: {
          chunkId: input.chunkId,
          revision: input.revision,
          etagOrHash: `etag-${input.chunkId}-${input.revision}`,
          updatedAtIso: input.updatedAtIso,
        },
      };
    },
  );

  const defaultQuotas: readonly StorageProviderQuota[] = [
    {
      provider: 'google-drive' as const,
      enabled: true,
      priority: 1,
      remainingBytes: 14_999_999_000,
      maxSingleObjectBytes: 5_000_000_000,
      safetyMarginBytes: 100_000_000,
    },
    {
      provider: 'cloudflare-r2' as const,
      enabled: true,
      priority: 2,
      remainingBytes: 10_000_000_000,
      maxSingleObjectBytes: 5_000_000_000,
      safetyMarginBytes: 100_000_000,
    },
  ];

  const context: SyncAndPreservationContextPort = {
    getOperationMode: () => mode,
    getTenantUid: () => 'u1',
    isOnline: () => online,
    isConfirmationApproved: () => options?.confirmationApproved ?? true,
    getCaseEvidenceIntegrityRecords: () => options?.evidenceRecords ?? [],
    loadOriginalEvidenceBytes: async (evidenceId: string) => {
      const bytes = options?.evidenceBytes?.[evidenceId];
      if (!bytes) {
        return { ok: false as const, error: { code: 'NOT_FOUND' as const, message: 'missing' } };
      }
      return { ok: true as const, value: bytes };
    },
    listReferencedBlobIds: () => options?.referencedBlobIds ?? ['blob-keep-1'],
    getCasePreferredProvider: (caseId: string) => options?.casePreferredProviders?.[caseId],
    listRemoteChunks: vi.fn(async () => ({
      ok: true as const,
      value: options?.remoteChunks ?? [],
    })),
    pushRemoteChunk: pushRemoteChunkSpy,
    listProviderBlobs: vi.fn(async (provider: CloudProviderId) => {
      const map = providerBlobs.get(provider) ?? new Map<string, Uint8Array>();
      return {
        ok: true as const,
        value: [...map.entries()].map(([blobId, bytes]) => ({ blobId, bytes })),
      };
    }),
    putProviderBlob: putProviderBlobSpy,
    deleteProviderBlob: deleteProviderBlobSpy,
    getProviderQuotas: vi.fn(async () => {
      if (options?.providerQuotasError) {
        return {
          ok: false as const,
          error: { code: options.providerQuotasError, message: 'quota fetch failed' },
        };
      }
      return {
        ok: true as const,
        value: options?.providerQuotas ?? defaultQuotas,
      };
    }),
    updateEvidenceLastVerifiedAt: vi.fn(async () => {
      if (options?.updateVerifiedError) {
        return {
          ok: false as const,
          error: { code: 'EXTERNAL_IO_ERROR' as const, message: 'persist failed' },
        };
      }
      return { ok: true as const, value: undefined };
    }),
    exportAllEncryptedBlobs: vi.fn(async () => ({
      ok: true as const,
      value: options?.exportedBlobs ?? {},
    })),
    restoreEncryptedBlobs: vi.fn(async () => ({ ok: true as const, value: undefined })),
    verifyMasterPassphrase: vi.fn(async (passphrase: string) => {
      if (options?.verifyMasterPassphraseOk === false || passphrase === 'wrong-pass') {
        return {
          ok: false as const,
          error: { code: 'AUTHENTICATION_FAILED' as const, message: 'passphrase mismatch' },
        };
      }
      return { ok: true as const, value: true as const };
    }),
    getOuterArgon2Params: () => ({ memoryKiB: 65536, iterations: 3, parallelism: 1 }),
    getVaultKeyHeader: () =>
      options && 'vaultKeyHeader' in options
        ? (options.vaultKeyHeader ?? null)
        : { version: 1, vaultId: 'v-test-1' },
    fetchRemoteEncryptedBlob: vi.fn(async (blobKey: string) => ({
      ok: true as const,
      value: options?.remoteEncryptedBlobs?.[blobKey] ?? null,
    })),
    applyRestoredVaultHeader: vi.fn(async () => ({ ok: true as const, value: undefined })),
  };

  if (!options?.omitGlobalChunk) {
    chunks.set('global:global', {
      key: 'global:global',
      revision: 1,
      updatedAtIso: '2026-04-01T12:00:00.000Z',
      envelope: makeEnvelope('global-root'),
    });
  }

  const clock: ClockPort = {
    nowEpochMs: () => 1_700_000_000_000,
    nowIso: () => '2026-04-01T12:00:00.000Z',
  };

  const orchestrator = createSyncAndPreservationOrchestrator({
    dualHash: dualHashDigestEngine,
    evidenceIntegrity: evidenceIntegrityEngine,
    storageRouter: multiCloudStorageRouter,
    conflictResolver: syncConflictResolver,
    backupSerializer: vaultBackupSerializer,
    cryptoWorker,
    indexedDbStore,
    firebaseGateway,
    uiFeedback,
    context,
    clock,
  });

  return {
    orchestrator,
    indexedDbStore,
    chunks,
    callOrder,
    firebaseGateway,
    pushRemoteChunkSpy,
    putProviderBlobSpy,
    deleteProviderBlobSpy,
    uiFeedback,
    context,
    setOnline: (value: boolean) => {
      online = value;
    },
  };
}

describe('O-03 SyncAndPreservationOrchestrator (Phase 4 Red)', () => {
  it('O03-C01: persists locally to B-02 before remote in Mode C and emits zero external calls in Mode A', async () => {
    const modeC = createFixture({ mode: 'mode-c2-owner-firebase' });
    const chunkRes = await modeC.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'chunk-1',
      envelope: makeEnvelope('1'),
    });
    expect(chunkRes.ok).toBe(true);
    expect(modeC.callOrder.slice(0, 2)).toEqual(['idb:putChunk', 'firebase:writeChunk']);

    const blobRes = await modeC.orchestrator.persistEncryptedBlob(
      'blob-1',
      new Uint8Array([10, 20, 30]),
    );
    expect(blobRes.ok).toBe(true);
    expect(modeC.callOrder).toContain('idb:putBlob');

    const modeA = createFixture({ mode: 'mode-a-local' });
    expect(
      (
        await modeA.orchestrator.persistEncryptedChunk({
          scopeRef: { scope: 'global' },
          chunkId: 'vault-config',
          envelope: makeEnvelope('local'),
        })
      ).ok,
    ).toBe(true);
    const localBlob = await modeA.orchestrator.persistEncryptedBlob(
      'blob-local',
      new Uint8Array([5]),
    );
    expect(localBlob.ok).toBe(true);
    if (localBlob.ok) {
      expect(localBlob.value.storedProvider).toBe('indexeddb');
    }
    expect(modeA.firebaseGateway.writeEncryptedChunk).toHaveBeenCalledTimes(0);
    expect(modeA.putProviderBlobSpy).toHaveBeenCalledTimes(0);
  });

  it('O03-C02: preserves non-destructive conflict copy and enters conflict-pending during synchronizeNow', async () => {
    const remoteEnv = makeEnvelope('remote-conflict');
    const fixture = createFixture({
      mode: 'mode-c2-owner-firebase',
      remoteChunks: [
        {
          meta: {
            chunkId: 'chunk-1',
            revision: 2,
            etagOrHash: 'remote-hash-2',
            updatedAtIso: '2026-04-01T11:59:00.000Z',
          },
          scopeRef: { scope: 'case', caseId: 'case-1' },
          envelope: remoteEnv,
        },
      ],
    });

    await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'chunk-1',
      envelope: makeEnvelope('local-diverged'),
    });

    const syncRes = await fixture.orchestrator.synchronizeNow();
    expect(syncRes.ok).toBe(true);
    if (syncRes.ok) {
      expect(syncRes.value.conflictCount).toBe(1);
    }
    expect(fixture.orchestrator.getSyncStatus().lifecycle).toBe('conflict-pending');
    expect([...fixture.chunks.keys()].some((k) => k.includes('conflict'))).toBe(true);
  });

  it('O03-C03: runs batch hash reverification, full encrypted backup roundtrip, cloud migration, and dryRun/apply orphan cleanup', async () => {
    const sampleBytes = new Uint8Array([1, 2, 3, 4, 5]);
    const digestRes = dualHashDigestEngine.computeDualHash(sampleBytes);
    expect(digestRes.ok).toBe(true);
    if (!digestRes.ok) return;

    const fixture = createFixture({
      mode: 'mode-b-byo-cloud',
      evidenceRecords: [
        {
          evidenceId: 'E-001',
          originalHashes: digestRes.value,
          isPasswordProtectedPdf: false,
          softDeleted: false,
          lastVerifiedAtIso: '2026-04-01T11:00:00.000Z',
        },
      ],
      evidenceBytes: { 'E-001': sampleBytes },
    });

    await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'case-index',
      envelope: makeEnvelope('case-idx'),
    });

    const reverify = await fixture.orchestrator.runBatchOriginalHashReverification('case-1');
    expect(reverify.ok).toBe(true);
    if (reverify.ok) {
      expect(reverify.value.passedIds).toEqual(['E-001']);
      expect(reverify.value.corruptedIds).toHaveLength(0);
    }

    const exported = await fixture.orchestrator.exportFullEncryptedBackup({
      passphrase: 'master-passphrase',
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    expect(exported.value.fileName).toMatch(/\.shokoban-vault$/);
    expect(exported.value.fileName).not.toContain('.json');

    const restored = await fixture.orchestrator.restoreFullEncryptedBackup({
      containerBytes: exported.value.containerBytes,
      passphrase: 'master-passphrase',
    });
    expect(restored.ok).toBe(true);

    const migrated = await fixture.orchestrator.migrateBetweenClouds(
      'google-drive',
      'cloudflare-r2',
    );
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.value.migratedCount).toBe(1);
    }

    const dryClean = await fixture.orchestrator.cleanupOrphanBlobs('google-drive', true);
    expect(dryClean.ok).toBe(true);
    if (dryClean.ok) {
      expect(dryClean.value.orphanIds).toEqual(['blob-orphan-1']);
      expect(dryClean.value.deletedCount).toBe(0);
    }
    expect(fixture.deleteProviderBlobSpy).toHaveBeenCalledTimes(0);

    const realClean = await fixture.orchestrator.cleanupOrphanBlobs('google-drive', false);
    expect(realClean.ok).toBe(true);
    if (realClean.ok) {
      expect(realClean.value.deletedCount).toBe(1);
    }
    expect(vi.mocked(fixture.uiFeedback.beginTask).mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it('O03-F01: returns CONFLICT immediately on concurrent synchronizeNow while syncing', async () => {
    const gate: { release: (() => void) | null } = { release: null };
    const fixture = createFixture({ mode: 'mode-c2-owner-firebase' });
    const listRemoteChunksMock = fixture.context.listRemoteChunks;
    expect(listRemoteChunksMock).toBeDefined();
    if (!listRemoteChunksMock) return;
    vi.mocked(listRemoteChunksMock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          gate.release = () => resolve({ ok: true, value: [] });
        }),
    );

    const firstPromise = fixture.orchestrator.synchronizeNow();
    expect(fixture.orchestrator.getSyncStatus().lifecycle).toBe('syncing');

    const secondRes = await fixture.orchestrator.synchronizeNow();
    expect(secondRes.ok).toBe(false);
    if (!secondRes.ok) {
      expect(secondRes.error.code).toBe('CONFLICT');
    }

    gate.release?.();
    const firstRes = await firstPromise;
    expect(firstRes.ok).toBe(true);
  });

  it('O03-F02: keeps local B-02 chunk intact, sets error/TIMEOUT status, and notifies O-05 on remote failure', async () => {
    const fixture = createFixture({
      mode: 'mode-c2-owner-firebase',
      remoteWriteError: 'TIMEOUT',
      omitGlobalChunk: true,
    });

    const res = await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'chunk-timeout',
      envelope: makeEnvelope('timeout'),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('TIMEOUT');
    }

    expect(fixture.chunks.size).toBe(1);
    const status = fixture.orchestrator.getSyncStatus();
    expect(status.lifecycle).toBe('error');
    expect(status.lastErrorCode).toBe('TIMEOUT');
    expect(fixture.uiFeedback.finishTask).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ ok: false }),
    );
  });

  it('[Confirmation] O03-C04: 一括再検証で合格IDのみ updateEvidenceLastVerifiedAt を永続更新し、フルバックアップ往復で encryptedBlobs を出力・復元する', async () => {
    // Arrange
    const intactBytes = new Uint8Array([1, 2, 3, 4]);
    const corruptedBytes = new Uint8Array([9, 9, 9, 9]);
    const intactHash = dualHashDigestEngine.computeDualHash(intactBytes);
    expect(intactHash.ok).toBe(true);
    if (!intactHash.ok) return;

    const blobEnvelope = makeEnvelope('blob-ev-001');
    const fixture = createFixture({
      mode: 'mode-a-local',
      evidenceRecords: [
        {
          evidenceId: 'E-001',
          originalHashes: intactHash.value,
          isPasswordProtectedPdf: false,
          softDeleted: false,
          lastVerifiedAtIso: null,
        },
        {
          evidenceId: 'E-002',
          originalHashes: intactHash.value,
          isPasswordProtectedPdf: false,
          softDeleted: false,
          lastVerifiedAtIso: null,
        },
      ],
      evidenceBytes: {
        'E-001': intactBytes,
        'E-002': corruptedBytes,
      },
      exportedBlobs: {
        'blob:E-001': blobEnvelope,
      },
    });

    // Act 1: Batch reverification
    const reverifyRes = await fixture.orchestrator.runBatchOriginalHashReverification('case-1');

    // Assert 1: only passed ID E-001 is persisted
    expect(reverifyRes.ok).toBe(true);
    if (reverifyRes.ok) {
      expect(reverifyRes.value.passedIds).toEqual(['E-001']);
      expect(reverifyRes.value.corruptedIds).toEqual(['E-002']);
    }
    expect(fixture.context.updateEvidenceLastVerifiedAt).toHaveBeenCalledWith(
      'case-1',
      '2026-04-01T12:00:00.000Z',
      ['E-001'],
    );

    // Act 2: Full backup export & restore with encryptedBlobs via .shokoban-vault binary container
    const exported = await fixture.orchestrator.exportFullEncryptedBackup({
      passphrase: 'master-passphrase',
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    expect(exported.value.bundledBlobCount).toBe(1);
    expect(exported.value.formatVersion).toBe('1.0.0');

    const restored = await fixture.orchestrator.restoreFullEncryptedBackup({
      containerBytes: exported.value.containerBytes,
      passphrase: 'master-passphrase',
    });
    expect(restored.ok).toBe(true);
    expect(fixture.context.restoreEncryptedBlobs).toHaveBeenCalledWith({
      'blob:E-001': blobEnvelope,
    });
  });

  it('[Falsification #6/#7/#11] O03-F03: 改ざん v2 バックアップ復元では IDB/Blob へ一切書き込まず INVARIANT_VIOLATION、lastVerifiedAtIso 永続化失敗時はエラー伝播＆タスク失敗通知する', async () => {
    // Arrange
    const intactBytes = new Uint8Array([7, 8, 9]);
    const intactHash = dualHashDigestEngine.computeDualHash(intactBytes);
    expect(intactHash.ok).toBe(true);
    if (!intactHash.ok) return;

    const fixture = createFixture({
      mode: 'mode-a-local',
      evidenceRecords: [
        {
          evidenceId: 'E-001',
          originalHashes: intactHash.value,
          isPasswordProtectedPdf: false,
          softDeleted: false,
          lastVerifiedAtIso: null,
        },
      ],
      evidenceBytes: { 'E-001': intactBytes },
      exportedBlobs: { 'blob:E-001': makeEnvelope('blob-secret') },
      updateVerifiedError: true,
    });

    const exported = await fixture.orchestrator.exportFullEncryptedBackup({
      passphrase: 'master-passphrase',
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    const tampered = new Uint8Array(exported.value.containerBytes);
    tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff;

    // Act 1: tampered restore
    const restoreRes = await fixture.orchestrator.restoreFullEncryptedBackup({
      containerBytes: tampered,
      passphrase: 'master-passphrase',
    });

    // Assert 1
    expect(restoreRes.ok).toBe(false);
    if (!restoreRes.ok) expect(restoreRes.error.code).toBe('AUTHENTICATION_FAILED');
    expect(fixture.context.restoreEncryptedBlobs).toHaveBeenCalledTimes(0);

    // Act 2: persistence failure during reverification
    const reverifyRes = await fixture.orchestrator.runBatchOriginalHashReverification('case-1');
    expect(reverifyRes.ok).toBe(false);
    if (!reverifyRes.ok) expect(reverifyRes.error.code).toBe('EXTERNAL_IO_ERROR');
    expect(fixture.uiFeedback.finishTask).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ ok: false }),
    );
  });

  it('[Confirmation] O03-C05: refreshProviderQuotas は実残量を SyncStatusSummary へ反映し、persistEncryptedBlob は事案別既定保存先優先・明示最優先・残量不足フェイルオーバーを実行する', async () => {
    // Arrange
    const liveQuotas: readonly StorageProviderQuota[] = [
      {
        provider: 'google-drive',
        enabled: true,
        priority: 1,
        remainingBytes: 500_000_000,
        totalBytes: 1_000_000_000,
        usedBytes: 500_000_000,
        maxSingleObjectBytes: 200_000_000,
        safetyMarginBytes: 10_000_000,
        measurementSource: 'live-api',
      },
      {
        provider: 'cloudflare-r2',
        enabled: true,
        priority: 2,
        remainingBytes: 1_000_000_000,
        usedBytes: 100_000_000,
        maxSingleObjectBytes: 200_000_000,
        safetyMarginBytes: 10_000_000,
        measurementSource: 'configured-cap',
      },
      {
        provider: 'dropbox',
        enabled: true,
        priority: 3,
        remainingBytes: 100,
        maxSingleObjectBytes: 200_000_000,
        safetyMarginBytes: 10_000_000,
        measurementSource: 'live-api',
      },
    ];
    const fixture = createFixture({
      mode: 'mode-b-byo-cloud',
      providerQuotas: liveQuotas,
      casePreferredProviders: {
        'case-r2': 'cloudflare-r2',
        'case-full': 'dropbox',
      },
    });

    // Act
    const refreshed = await fixture.orchestrator.refreshProviderQuotas();
    const casePreferredRes = await fixture.orchestrator.persistEncryptedBlob(
      'blob-r2',
      new Uint8Array([1, 2, 3]),
      undefined,
      'case-r2',
    );
    const explicitWinsRes = await fixture.orchestrator.persistEncryptedBlob(
      'blob-explicit',
      new Uint8Array([4, 5, 6]),
      'google-drive',
      'case-r2',
    );
    const failoverRes = await fixture.orchestrator.persistEncryptedBlob(
      'blob-failover',
      new Uint8Array([7, 8, 9]),
      undefined,
      'case-full',
    );

    // Assert
    expect(refreshed.ok).toBe(true);
    expect(fixture.orchestrator.getSyncStatus().providerQuotas).toEqual(liveQuotas);
    expect(casePreferredRes.ok).toBe(true);
    if (casePreferredRes.ok) expect(casePreferredRes.value.storedProvider).toBe('cloudflare-r2');
    expect(explicitWinsRes.ok).toBe(true);
    if (explicitWinsRes.ok) expect(explicitWinsRes.value.storedProvider).toBe('google-drive');
    expect(failoverRes.ok).toBe(true);
    if (failoverRes.ok) expect(failoverRes.value.storedProvider).toBe('google-drive');
  });

  it('[Confirmation] O03-C06: Mode B の synchronizeNow はローカル専有・高速前進チャンクを pushRemoteChunk 実送信し、リモート専有をプルしつつ退避チャンクをプッシュ除外する', async () => {
    // Arrange
    const remoteOnlyEnv = makeEnvelope('remote-only');
    const sharedEnvV1 = makeEnvelope('shared-v1');
    const fixture = createFixture({
      mode: 'mode-b-byo-cloud',
      remoteChunks: [
        {
          meta: {
            chunkId: 'remote-only-chunk',
            revision: 1,
            etagOrHash: 'remote-only-hash',
            updatedAtIso: '2026-04-01T11:00:00.000Z',
          },
          scopeRef: { scope: 'case', caseId: 'case-1' },
          envelope: remoteOnlyEnv,
        },
        {
          meta: {
            chunkId: 'shared-chunk',
            revision: 1,
            etagOrHash: 'shared-hash-v1',
            updatedAtIso: '2026-04-01T11:00:00.000Z',
          },
          scopeRef: { scope: 'case', caseId: 'case-1' },
          envelope: sharedEnvV1,
        },
      ],
    });

    // Seed local-only chunk and backup chunks (which must be excluded from push)
    fixture.chunks.set('case/case-1/local-only', {
      key: 'case/case-1/local-only',
      revision: 1,
      updatedAtIso: '2026-04-01T11:30:00.000Z',
      envelope: makeEnvelope('local-only'),
    });
    fixture.chunks.set('case/case-1/shared-chunk__conflict_20260401110000000', {
      key: 'case/case-1/shared-chunk__conflict_20260401110000000',
      revision: 1,
      updatedAtIso: '2026-04-01T11:30:00.000Z',
      envelope: makeEnvelope('conflict-backup'),
    });
    fixture.chunks.set('case/case-1/shared-chunk__local_backup_20260401110000000', {
      key: 'case/case-1/shared-chunk__local_backup_20260401110000000',
      revision: 1,
      updatedAtIso: '2026-04-01T11:30:00.000Z',
      envelope: makeEnvelope('local-backup'),
    });

    // Act 1: Initial sync pulls remote-only & shared-chunk, pushes local-only, skips backups
    const firstSync = await fixture.orchestrator.synchronizeNow();
    expect(firstSync.ok).toBe(true);
    if (!firstSync.ok) return;
    expect(firstSync.value.pulledCount).toBe(2);
    expect(firstSync.value.pushedCount).toBe(1);
    expect(firstSync.value.conflictCount).toBe(0);
    expect(fixture.chunks.has('case/case-1/remote-only-chunk')).toBe(true);

    // Mutate shared-chunk locally (baseSyncedRevision is now 1) -> fast-forward-push-local
    fixture.chunks.set('case/case-1/shared-chunk', {
      key: 'case/case-1/shared-chunk',
      revision: 2,
      updatedAtIso: '2026-04-01T12:00:00.000Z',
      envelope: makeEnvelope('shared-v2-local'),
    });
    fixture.pushRemoteChunkSpy.mockClear();

    // Act 2: Second sync fast-forward pushes shared-chunk (and local-only if not yet in remote list)
    const secondSync = await fixture.orchestrator.synchronizeNow();
    expect(secondSync.ok).toBe(true);
    if (!secondSync.ok) return;
    expect(secondSync.value.conflictCount).toBe(0);

    const pushedIds = fixture.pushRemoteChunkSpy.mock.calls.map((c) => c[0].chunkId);
    expect(pushedIds).toContain('shared-chunk');
    expect(
      pushedIds.some((id) => id.includes('__conflict_') || id.includes('__local_backup_')),
    ).toBe(false);
  });

  it('[Confirmation] O03-C07: オフライン時は通信0回でキューへコアレス積載して ok を返し、回線復旧後の flushOfflineQueue で O-05 進捗付き順次再送しキューを空にする', async () => {
    // Arrange
    const fixture = createFixture({
      mode: 'mode-b-byo-cloud',
      isOnline: false,
    });

    // Act 1: Two offline saves on same chunk key
    const p1 = await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'case-index',
      envelope: makeEnvelope('offline-v1'),
    });
    const p2 = await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'case-index',
      envelope: makeEnvelope('offline-v2'),
    });

    // Assert 1: Offline queued & coalesced
    expect(p1.ok && p2.ok).toBe(true);
    expect(fixture.pushRemoteChunkSpy).toHaveBeenCalledTimes(0);
    expect(fixture.orchestrator.getOfflineQueue()).toHaveLength(1);
    expect(fixture.orchestrator.getSyncStatus().pendingOfflineQueueCount).toBe(1);

    // Act 2: Reconnect and flush
    fixture.setOnline(true);
    const flushed = await fixture.orchestrator.flushOfflineQueue();

    // Assert 2
    expect(flushed.ok).toBe(true);
    if (flushed.ok) {
      expect(flushed.value).toEqual({
        flushedCount: 1,
        failedCount: 0,
        remainingCount: 0,
        skippedOffline: false,
      });
    }
    expect(fixture.pushRemoteChunkSpy).toHaveBeenCalledTimes(1);
    expect(fixture.orchestrator.getOfflineQueue()).toHaveLength(0);
    expect(fixture.orchestrator.getSyncStatus().pendingOfflineQueueCount).toBe(0);
    expect(fixture.uiFeedback.beginTask).toHaveBeenCalled();
    expect(fixture.uiFeedback.updateTaskProgress).toHaveBeenCalled();
    expect(fixture.uiFeedback.finishTask).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ ok: true }),
    );
  });

  it('[Confirmation] O03-C08: 競合解決 keep-local（再送信）および adopt-remote（ローカル非破壊退避＋remoteEnvelope適用＋再同期無競合）が完全成立する', async () => {
    // Arrange: keep-local scenario
    const remoteEnvKeep = makeEnvelope('remote-keep');
    const localEnvKeep = makeEnvelope('local-keep');
    const fxKeep = createFixture({
      mode: 'mode-b-byo-cloud',
      remoteChunks: [
        {
          meta: {
            chunkId: 'chunk-keep',
            revision: 3,
            etagOrHash: 'remote-hash-3',
            updatedAtIso: '2026-04-01T11:50:00.000Z',
          },
          scopeRef: { scope: 'case', caseId: 'case-1' },
          envelope: remoteEnvKeep,
        },
      ],
    });
    await fxKeep.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'chunk-keep',
      envelope: localEnvKeep,
    });
    await fxKeep.orchestrator.synchronizeNow();
    const keepConflicts = fxKeep.orchestrator.listPendingConflicts();
    expect(keepConflicts).toHaveLength(1);
    expect(keepConflicts[0]?.remoteEnvelope).toEqual(remoteEnvKeep);
    fxKeep.pushRemoteChunkSpy.mockClear();

    // Act 1: resolve keep-local
    const keepRes = await fxKeep.orchestrator.resolvePendingConflict(
      keepConflicts[0]!.conflictId,
      'keep-local',
    );
    expect(keepRes.ok).toBe(true);
    if (keepRes.ok) {
      expect(keepRes.value.decision).toBe('keep-local');
      expect(keepRes.value.appliedRevision).toBe(4);
      expect(keepRes.value.appliedEnvelope).toEqual(localEnvKeep);
    }
    expect(fxKeep.pushRemoteChunkSpy).toHaveBeenCalledTimes(1);
    expect(fxKeep.orchestrator.listPendingConflicts()).toHaveLength(0);
    expect(fxKeep.orchestrator.getSyncStatus().lifecycle).toBe('idle');
    expect(fxKeep.orchestrator.getSyncStatus().unresolvedConflictCount).toBe(0);

    // Arrange: adopt-remote scenario
    const remoteEnvAdopt = makeEnvelope('remote-adopt');
    const localEnvAdopt = makeEnvelope('local-adopt');
    const fxAdopt = createFixture({
      mode: 'mode-b-byo-cloud',
      remoteChunks: [
        {
          meta: {
            chunkId: 'chunk-adopt',
            revision: 3,
            etagOrHash: 'remote-hash-adopt-3',
            updatedAtIso: '2026-04-01T11:50:00.000Z',
          },
          scopeRef: { scope: 'case', caseId: 'case-1' },
          envelope: remoteEnvAdopt,
        },
      ],
    });
    await fxAdopt.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'chunk-adopt',
      envelope: localEnvAdopt,
    });
    await fxAdopt.orchestrator.synchronizeNow();
    const adoptConflicts = fxAdopt.orchestrator.listPendingConflicts();
    expect(adoptConflicts).toHaveLength(1);

    // Act 2: resolve adopt-remote
    const adoptRes = await fxAdopt.orchestrator.resolvePendingConflict(
      adoptConflicts[0]!.conflictId,
      'adopt-remote',
    );
    expect(adoptRes.ok).toBe(true);
    if (!adoptRes.ok) return;
    expect(adoptRes.value.decision).toBe('adopt-remote');
    expect(adoptRes.value.appliedEnvelope).toEqual(remoteEnvAdopt);
    expect(adoptRes.value.localBackupChunkId).toContain('chunk-adopt__local_backup_');
    expect(fxAdopt.chunks.get('case/case-1/chunk-adopt')?.envelope).toEqual(remoteEnvAdopt);
    expect(
      fxAdopt.chunks.get(`case/case-1/${adoptRes.value.localBackupChunkId}`)?.envelope,
    ).toEqual(localEnvAdopt);
    expect(fxAdopt.orchestrator.getSyncStatus().lifecycle).toBe('idle');
    expect(fxAdopt.orchestrator.getSyncStatus().unresolvedConflictCount).toBe(0);

    // Next synchronizeNow must NOT re-trigger conflict on adopted remote envelope
    const resync = await fxAdopt.orchestrator.synchronizeNow();
    expect(resync.ok).toBe(true);
    if (resync.ok) {
      expect(resync.value.conflictCount).toBe(0);
    }
  });

  it('[Falsification #6/#8] O03-F04: オンライン送信のリトライ可能障害(TIMEOUT/EXTERNAL_IO_ERROR)は err を返しつつキューへ自動積載し、非リトライ障害(AUTHORIZATION_DENIED)は積載しない', async () => {
    // Arrange
    const retryableFx = createFixture({
      mode: 'mode-c2-owner-firebase',
      remoteWriteError: 'EXTERNAL_IO_ERROR',
    });
    const nonRetryableFx = createFixture({
      mode: 'mode-c2-owner-firebase',
      remoteWriteError: 'AUTHORIZATION_DENIED',
    });

    // Act
    const retryableRes = await retryableFx.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'chunk-retry',
      envelope: makeEnvelope('retry'),
    });
    const nonRetryableRes = await nonRetryableFx.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'chunk-auth',
      envelope: makeEnvelope('auth'),
    });

    // Assert
    expect(retryableRes.ok).toBe(false);
    if (!retryableRes.ok) expect(retryableRes.error.code).toBe('EXTERNAL_IO_ERROR');
    expect(retryableFx.orchestrator.getOfflineQueue()).toHaveLength(1);
    expect(retryableFx.orchestrator.getSyncStatus().pendingOfflineQueueCount).toBe(1);
    expect(retryableFx.orchestrator.getSyncStatus().lifecycle).toBe('error');

    expect(nonRetryableRes.ok).toBe(false);
    if (!nonRetryableRes.ok) expect(nonRetryableRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(nonRetryableFx.orchestrator.getOfflineQueue()).toHaveLength(0);
    expect(nonRetryableFx.orchestrator.getSyncStatus().pendingOfflineQueueCount).toBe(0);
  });

  it('[Falsification #6/#8] O03-F05: flushOfflineQueue はオフライン時スキップし、オンライン部分失敗時は成功分を除去・失敗分の retryCount と lastErrorCode を更新残置する', async () => {
    // Arrange
    const fixture = createFixture({
      mode: 'mode-b-byo-cloud',
      isOnline: false,
      pushRemoteChunkImpl: async (input) => {
        if (input.chunkId === 'chunk-fail') {
          return { ok: false, error: { code: 'TIMEOUT', message: 'timeout on 2nd' } };
        }
        return {
          ok: true,
          value: {
            chunkId: input.chunkId,
            revision: input.revision,
            etagOrHash: 'ok-etag',
            updatedAtIso: input.updatedAtIso,
          },
        };
      },
    });
    await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'chunk-ok',
      envelope: makeEnvelope('ok'),
    });
    await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'chunk-fail',
      envelope: makeEnvelope('fail'),
    });

    // Act 1: offline flush -> skipped
    const offlineRes = await fixture.orchestrator.flushOfflineQueue();
    expect(offlineRes.ok).toBe(true);
    if (offlineRes.ok) {
      expect(offlineRes.value).toEqual({
        flushedCount: 0,
        failedCount: 0,
        remainingCount: 2,
        skippedOffline: true,
      });
    }
    expect(fixture.pushRemoteChunkSpy).toHaveBeenCalledTimes(0);

    // Act 2: online flush -> 1st succeeds, 2nd fails
    fixture.setOnline(true);
    const partialRes = await fixture.orchestrator.flushOfflineQueue();

    // Assert
    expect(partialRes.ok).toBe(true);
    if (partialRes.ok) {
      expect(partialRes.value).toEqual({
        flushedCount: 1,
        failedCount: 1,
        remainingCount: 1,
        skippedOffline: false,
      });
    }
    const remaining = fixture.orchestrator.getOfflineQueue();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.chunkId).toBe('chunk-fail');
    expect(remaining[0]?.retryCount).toBe(1);
    expect(remaining[0]?.lastErrorCode).toBe('TIMEOUT');
  });

  it('[Falsification #5/#8/#9] O03-F06: resolvePendingConflict は未存在IDで NOT_FOUND・複数競合中1件解決で conflict-pending 維持、refreshProviderQuotas は失敗を伝播する', async () => {
    // Arrange
    const fixture = createFixture({
      mode: 'mode-b-byo-cloud',
      providerQuotasError: 'EXTERNAL_IO_ERROR',
      remoteChunks: [
        {
          meta: {
            chunkId: 'c-1',
            revision: 2,
            etagOrHash: 'r-1',
            updatedAtIso: '2026-04-01T11:00:00.000Z',
          },
          scopeRef: { scope: 'case', caseId: 'case-1' },
          envelope: makeEnvelope('r-1'),
        },
        {
          meta: {
            chunkId: 'c-2',
            revision: 2,
            etagOrHash: 'r-2',
            updatedAtIso: '2026-04-01T11:00:00.000Z',
          },
          scopeRef: { scope: 'case', caseId: 'case-1' },
          envelope: makeEnvelope('r-2'),
        },
      ],
    });
    await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'c-1',
      envelope: makeEnvelope('l-1'),
    });
    await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'c-2',
      envelope: makeEnvelope('l-2'),
    });
    await fixture.orchestrator.synchronizeNow();
    const conflicts = fixture.orchestrator.listPendingConflicts();
    expect(conflicts).toHaveLength(2);

    // Act
    const missingRes = await fixture.orchestrator.resolvePendingConflict(
      'nonexistent-conflict',
      'keep-local',
    );
    const resolvedOne = await fixture.orchestrator.resolvePendingConflict(
      conflicts[0]!.conflictId,
      'keep-local',
    );
    const quotaFail = await fixture.orchestrator.refreshProviderQuotas();

    // Assert
    expect(missingRes.ok).toBe(false);
    if (!missingRes.ok) expect(missingRes.error.code).toBe('NOT_FOUND');
    expect(resolvedOne.ok).toBe(true);
    expect(fixture.orchestrator.getSyncStatus().lifecycle).toBe('conflict-pending');
    expect(fixture.orchestrator.getSyncStatus().unresolvedConflictCount).toBe(1);
    expect(quotaFail.ok).toBe(false);
    if (!quotaFail.ok) expect(quotaFail.error.code).toBe('EXTERNAL_IO_ERROR');
  });

  it('[Confirmation] O03-C07(v1.7): 全原本同梱 .shokoban-vault 出力でクラウド未キャッシュ原本を自動回収・回収不能キーを missingBlobKeys 開示し、リストアで Authenticate-then-Write 3段書込する', async () => {
    const localBlob = makeEnvelope('local-e1');
    const cloudBlob = makeEnvelope('cloud-e2');
    const fixture = createFixture({
      mode: 'mode-c2-owner-firebase',
      exportedBlobs: { 'blob:case-1:E-001': localBlob },
      referencedBlobIds: ['blob:case-1:E-001', 'blob:case-1:E-002', 'blob:case-1:E-003-offline'],
      remoteEncryptedBlobs: {
        'blob:case-1:E-002': cloudBlob,
        'blob:case-1:E-003-offline': null,
      },
    });
    await fixture.orchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: 'case-1' },
      chunkId: 'case-1',
      envelope: makeEnvelope('case-1-root'),
    });

    const exported = await fixture.orchestrator.exportFullEncryptedBackup({
      passphrase: 'strong-passphrase',
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    expect(exported.value.fileName).toMatch(/\.shokoban-vault$/);
    expect(exported.value.formatVersion).toBe('1.0.0');
    expect(exported.value.bundledBlobCount).toBe(2);
    expect(exported.value.missingBlobKeys).toEqual(['blob:case-1:E-003-offline']);
    expect(fixture.context.verifyMasterPassphrase).toHaveBeenCalledWith('strong-passphrase');
    expect(fixture.context.fetchRemoteEncryptedBlob).toHaveBeenCalledWith('blob:case-1:E-002');

    // Restore verifies full container first, then applies header + chunks + blobs
    const restored = await fixture.orchestrator.restoreFullEncryptedBackup({
      containerBytes: exported.value.containerBytes,
      passphrase: 'strong-passphrase',
    });
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.detectedFormatVersion).toBe('1.0.0');
    expect(restored.value.restoredBlobCount).toBe(2);
    expect(fixture.context.applyRestoredVaultHeader).toHaveBeenCalledTimes(1);
    expect(fixture.context.restoreEncryptedBlobs).toHaveBeenCalledWith({
      'blob:case-1:E-001': localBlob,
      'blob:case-1:E-002': cloudBlob,
    });
  });

  it('[Falsification #7/#9/#11] O03-F07(v1.7): 本人パスフレーズ不一致・必須金庫ヘッダ/共通欠落・リストア未承認/改ざん/旧JSON時に Authenticate-then-Write (既存書込0回) を保証する', async () => {
    // 1. Export fails when passphrase check fails
    const badPassFx = createFixture({ verifyMasterPassphraseOk: false });
    const badPassRes = await badPassFx.orchestrator.exportFullEncryptedBackup({
      passphrase: 'wrong-pass',
    });
    expect(badPassRes).toMatchObject({ ok: false, error: { code: 'AUTHENTICATION_FAILED' } });

    // 2. Missing vault header or global chunk -> INVARIANT_VIOLATION
    const noHeaderFx = createFixture({ vaultKeyHeader: null });
    expect(
      await noHeaderFx.orchestrator.exportFullEncryptedBackup({ passphrase: 'ok-pass' }),
    ).toMatchObject({ ok: false, error: { code: 'INVARIANT_VIOLATION' } });

    const noGlobalFx = createFixture({ omitGlobalChunk: true });
    expect(
      await noGlobalFx.orchestrator.exportFullEncryptedBackup({ passphrase: 'ok-pass' }),
    ).toMatchObject({ ok: false, error: { code: 'INVARIANT_VIOLATION' } });

    // 3. Unapproved restore -> AUTHORIZATION_DENIED with 0 writes
    const unapprovedFx = createFixture({ confirmationApproved: false });
    const unapprovedRes = await unapprovedFx.orchestrator.restoreFullEncryptedBackup({
      containerBytes: new Uint8Array([1, 2, 3]),
      passphrase: 'ok-pass',
    });
    expect(unapprovedRes).toMatchObject({ ok: false, error: { code: 'AUTHORIZATION_DENIED' } });
    expect(unapprovedFx.context.applyRestoredVaultHeader).toHaveBeenCalledTimes(0);
    expect(unapprovedFx.context.restoreEncryptedBlobs).toHaveBeenCalledTimes(0);

    // 4. Legacy JSON file & wrong passphrase -> 0 writes to existing vault
    const validFx = createFixture({ exportedBlobs: { 'blob:1': makeEnvelope('b1') } });
    const exported = await validFx.orchestrator.exportFullEncryptedBackup({
      passphrase: 'ok-pass',
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const targetFx = createFixture();
    vi.mocked(targetFx.context.applyRestoredVaultHeader!).mockClear();
    vi.mocked(targetFx.context.restoreEncryptedBlobs!).mockClear();

    const wrongPassRestore = await targetFx.orchestrator.restoreFullEncryptedBackup({
      containerBytes: exported.value.containerBytes,
      passphrase: 'different-pass',
    });
    const legacyJsonRestore = await targetFx.orchestrator.restoreFullEncryptedBackup({
      containerBytes: new TextEncoder().encode(JSON.stringify({ formatVersion: 2 })),
      passphrase: 'ok-pass',
    });
    expect(wrongPassRestore).toMatchObject({ ok: false, error: { code: 'AUTHENTICATION_FAILED' } });
    expect(legacyJsonRestore).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(targetFx.context.applyRestoredVaultHeader).toHaveBeenCalledTimes(0);
    expect(targetFx.context.restoreEncryptedBlobs).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] O03-C08 (v1.8 Rev.3 REQ-138): restoreFullEncryptedBackup は Authenticate-then-Purge-then-Write の厳密順序でローカル旧データをクリーン置換する', async () => {
    const validFx = createFixture({ exportedBlobs: { 'blob:case-1:E-001': makeEnvelope('e1') } });
    const exported = await validFx.orchestrator.exportFullEncryptedBackup({
      passphrase: 'restore-order-pass',
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const callOrder: string[] = [];
    const targetFx = createFixture();
    const mutableCtx = targetFx.context as unknown as Record<string, unknown>;
    mutableCtx.verifyRestoredVaultBundle = vi.fn(async () => {
      callOrder.push('verifyRestoredVaultBundle');
      return { ok: true as const, value: undefined };
    });
    mutableCtx.purgeLocalVaultDataBeforeRestore = vi.fn(async () => {
      callOrder.push('purgeLocalVaultDataBeforeRestore');
      return { ok: true as const, value: undefined };
    });
    mutableCtx.applyRestoredVaultHeader = vi.fn(async () => {
      callOrder.push('applyRestoredVaultHeader');
      return { ok: true as const, value: undefined };
    });
    vi.mocked(targetFx.indexedDbStore.putChunk).mockImplementation(async () => {
      if (!callOrder.includes('putChunk')) callOrder.push('putChunk');
      return { ok: true, value: undefined };
    });
    mutableCtx.restoreEncryptedBlobs = vi.fn(async () => {
      callOrder.push('restoreEncryptedBlobs');
      return { ok: true as const, value: undefined };
    });

    const restored = await targetFx.orchestrator.restoreFullEncryptedBackup({
      containerBytes: exported.value.containerBytes,
      passphrase: 'restore-order-pass',
    });
    expect(restored.ok).toBe(true);
    expect(callOrder).toEqual([
      'verifyRestoredVaultBundle',
      'purgeLocalVaultDataBeforeRestore',
      'applyRestoredVaultHeader',
      'putChunk',
      'restoreEncryptedBlobs',
    ]);
  });

  it('[Falsification #7/#11] O03-F08 (v1.8 Rev.3 REQ-138): verifyRestoredVaultBundle 失敗時に purgeLocalVaultDataBeforeRestore / clearAll / 書き込みが厳密 0 回であることを保証する', async () => {
    const validFx = createFixture({ exportedBlobs: { 'blob:case-1:E-001': makeEnvelope('e1') } });
    const exported = await validFx.orchestrator.exportFullEncryptedBackup({
      passphrase: 'outer-ok-inner-bad',
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    const targetFx = createFixture();
    const purgeSpy = vi.fn(async () => ({ ok: true as const, value: undefined }));
    const mutableCtx = targetFx.context as unknown as Record<string, unknown>;
    mutableCtx.verifyRestoredVaultBundle = vi.fn(async () => ({
      ok: false as const,
      error: { code: 'AUTHENTICATION_FAILED' as const, message: '鍵階層復号失敗' },
    }));
    mutableCtx.purgeLocalVaultDataBeforeRestore = purgeSpy;
    vi.mocked(targetFx.context.applyRestoredVaultHeader!).mockClear();
    vi.mocked(targetFx.context.restoreEncryptedBlobs!).mockClear();
    vi.mocked(targetFx.indexedDbStore.clearAllLocalData).mockClear();
    vi.mocked(targetFx.indexedDbStore.putChunk).mockClear();

    const failRes = await targetFx.orchestrator.restoreFullEncryptedBackup({
      containerBytes: exported.value.containerBytes,
      passphrase: 'outer-ok-inner-bad',
    });
    expect(failRes).toMatchObject({ ok: false, error: { code: 'AUTHENTICATION_FAILED' } });
    expect(purgeSpy).toHaveBeenCalledTimes(0);
    expect(targetFx.indexedDbStore.clearAllLocalData).toHaveBeenCalledTimes(0);
    expect(targetFx.context.applyRestoredVaultHeader).toHaveBeenCalledTimes(0);
    expect(targetFx.indexedDbStore.putChunk).toHaveBeenCalledTimes(0);
    expect(targetFx.context.restoreEncryptedBlobs).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] O03-C09 (v1.8 Rev.3 REQ-139): pushEncryptedVaultKeyHeader は全6トリガーで Mode A 無操作 / Mode B・C vault-config 送信 / オフラインキュー退避を正確実行し、reconcileRemoteVaultKeyHeader を委譲する', async () => {
    const triggers = [
      'vault-init',
      'case-create',
      'case-deep-copy',
      'case-shred',
      'passphrase-change',
      'argon2-change',
    ] as const;

    // 1. Mode A local -> always no-op
    const localFx = createFixture({ mode: 'mode-a-local' });
    for (const trigger of triggers) {
      const res = await localFx.orchestrator.pushEncryptedVaultKeyHeader?.({
        trigger,
        envelope: makeEnvelope(`hdr-${trigger}`),
        revision: 2,
      });
      expect(res).toEqual({ ok: true, value: { pushed: false, queuedOffline: false } });
    }
    expect(localFx.pushRemoteChunkSpy).toHaveBeenCalledTimes(0);
    expect(localFx.orchestrator.getOfflineQueue()).toHaveLength(0);

    // 2. Mode B online -> pushes to scope:'global', chunkId:'vault-config'
    const onlineFx = createFixture({ mode: 'mode-b-byo-cloud', isOnline: true });
    for (const [idx, trigger] of triggers.entries()) {
      const res = await onlineFx.orchestrator.pushEncryptedVaultKeyHeader?.({
        trigger,
        envelope: makeEnvelope(`hdr-online-${trigger}`),
        revision: idx + 1,
      });
      expect(res).toEqual({ ok: true, value: { pushed: true, queuedOffline: false } });
    }
    expect(onlineFx.pushRemoteChunkSpy).toHaveBeenCalledTimes(6);
    for (const call of onlineFx.pushRemoteChunkSpy.mock.calls) {
      expect(call[0].scopeRef).toEqual({ scope: 'global' });
      expect(call[0].chunkId).toBe('vault-config');
    }

    // 3. Mode C offline -> queues to offline queue without throwing
    const offlineFx = createFixture({ mode: 'mode-c2-owner-firebase', isOnline: false });
    const queuedRes = await offlineFx.orchestrator.pushEncryptedVaultKeyHeader?.({
      trigger: 'case-shred',
      envelope: makeEnvelope('hdr-offline'),
      revision: 5,
    });
    expect(queuedRes).toEqual({ ok: true, value: { pushed: false, queuedOffline: true } });
    expect(offlineFx.orchestrator.getOfflineQueue()).toEqual(
      expect.arrayContaining([expect.objectContaining({ chunkId: 'vault-config', revision: 5 })]),
    );

    // 4. reconcileRemoteVaultKeyHeader delegates to D-27
    const reconciled = onlineFx.orchestrator.reconcileRemoteVaultKeyHeader?.({
      local: {
        version: 1,
        tenantUid: 'tenant-1',
        headerRevision: 2,
        kdfGeneration: 1,
        kdfFingerprint: 'fp-1',
        wrappedCaseKeyIds: ['case-1'],
        shreddedCaseIds: [],
        updatedAtIso: '2026-12-23T01:00:00.000Z',
      },
      remote: {
        version: 1,
        tenantUid: 'tenant-1',
        headerRevision: 3,
        kdfGeneration: 1,
        kdfFingerprint: 'fp-1',
        wrappedCaseKeyIds: ['case-1', 'case-2'],
        shreddedCaseIds: [],
        updatedAtIso: '2026-12-23T01:05:00.000Z',
      },
    });
    expect(reconciled?.ok).toBe(true);
    if (reconciled && reconciled.ok) {
      expect(reconciled.value.newRemoteCaseIdsToUnwrap).toEqual(['case-2']);
    }
  });

  it('[Falsification #1/#2/#6/#8] O03-F09 (v1.8 Rev.3 REQ-139): pushEncryptedVaultKeyHeader は不正trigger/envelope/revisionを INVALID_INPUT で拒否し、送信失敗時はオフラインキュー退避する', async () => {
    const fx = createFixture({ mode: 'mode-b-byo-cloud', isOnline: true });

    const invalidInputs = [
      { trigger: 'invalid-trigger' as 'case-create', envelope: makeEnvelope('a'), revision: 1 },
      {
        trigger: 'case-create' as const,
        envelope: { ...makeEnvelope('a'), ciphertextBase64: '' },
        revision: 1,
      },
      { trigger: 'case-create' as const, envelope: makeEnvelope('a'), revision: 0 },
      { trigger: 'case-create' as const, envelope: makeEnvelope('a'), revision: 1.5 },
    ];
    for (const bad of invalidInputs) {
      const res = await fx.orchestrator.pushEncryptedVaultKeyHeader?.(bad);
      expect(res?.ok).toBe(false);
      if (res && !res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }
    expect(fx.pushRemoteChunkSpy).toHaveBeenCalledTimes(0);

    // Network failure during online push -> gracefully queued offline
    fx.pushRemoteChunkSpy.mockResolvedValueOnce({
      ok: false,
      error: { code: 'EXTERNAL_IO_ERROR', message: 'network down' },
    });
    const fallbackRes = await fx.orchestrator.pushEncryptedVaultKeyHeader?.({
      trigger: 'passphrase-change',
      envelope: makeEnvelope('hdr-net-fail'),
      revision: 9,
    });
    expect(fallbackRes).toEqual({ ok: true, value: { pushed: false, queuedOffline: true } });
    expect(
      fx.orchestrator
        .getOfflineQueue()
        .some((q) => q.chunkId === 'vault-config' && q.revision === 9),
    ).toBe(true);
  });
});
