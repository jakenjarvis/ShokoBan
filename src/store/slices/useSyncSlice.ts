/**
 * Vault Store Slice 2: Sync, Multi-Cloud Routing, Offline Queue, Backup & Integrity Audit (O-03 + B-06 synced)
 * 所属抽象層: orchestrator (store/slices)
 */

import { useCallback, useEffect } from 'react';
import { createVaultContainerCompatibilityCodec } from '../../adapters/backup/vaultContainerCompatibilityCodec';
import type { R2Config } from '../../adapters/contracts';
import { createB01CryptoWorkerClient } from '../../adapters/crypto/b01CryptoWorkerClient';
import { defaultCryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient';
import { triggerBrowserDownload } from '../../adapters/export/browserDownload';
import type { FirestoreEncryptedChunkDoc } from '../../adapters/firebase/firebaseVaultGateway.contract';
import { defaultB02IndexedDbVaultStore } from '../../adapters/storage/b02IndexedDbVaultStore';
import { browserDisplayPreferenceStore } from '../../adapters/storage/browserDisplayPreferenceStore';
import { defaultDropboxClient } from '../../adapters/storage/dropboxClient';
import { defaultGoogleDriveClient } from '../../adapters/storage/googleDriveClient';
import { indexedDbVaultStore } from '../../adapters/storage/indexedDbVaultStore';
import { defaultR2SigV4Client } from '../../adapters/storage/r2SigV4Client';
import type { CanonicalVaultBackupBundle } from '../../domain/backup/vaultBackupSerializer.contract';
import type { CloudProviderId } from '../../domain/common/contracts';
import type { CascadeEnvelope, DataScope, Result, StorageProviderId } from '../../domain/contracts';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import { multiCloudStorageRouter } from '../../domain/sync/multiCloudStorageRouter';
import type {
  StorageProviderQuota,
  StorageRoutingDecision,
} from '../../domain/sync/multiCloudStorageRouter.contract';
import { syncConflictResolver } from '../../domain/sync/syncConflictResolver';
import type { OfflineSyncQueueEntry } from '../../domain/sync/syncConflictResolver.contract';
import type { VaultKeyHeaderSyncTrigger } from '../../orchestrators/syncAndPreservationOrchestrator.contract';
import type {
  CaseRecord,
  CloudSyncStatusSnapshot,
  EvidenceRecord,
  GlobalVaultPayload,
  OfflineSyncQueueRecord,
  SyncConflictEntry,
  VaultBackupBundlePreview,
  VaultBackupExportResult,
  VaultBackupImportResult,
  VaultKeyHeader,
} from '../contracts';
import { applyDisplayPreferencePatch } from '../services/displayPreferenceLifecycle';
import { vaultBackupSerializer } from '../services/vaultBackupSerializer';
import { vaultKeyLifecycleService } from '../services/vaultKeyLifecycleService';
import type { UiFeedbackSliceResult } from './useUiFeedbackSlice';
import {
  type ByoOAuthPendingSession,
  b03DriveClient,
  b04DropboxClient,
  b05R2Client,
  buildRandomUrlSafeString,
  type CloudMigrationSummary,
  DEFAULT_PROVIDER_PRIORITY,
  decryptCascadeCompat,
  fromCloudProviderId,
  getOAuthRedirectUri,
  IDB_KEY_CASE_PREFIX,
  IDB_KEY_GLOBAL,
  IDB_KEY_HEADER,
  IDB_KEY_OFFLINE_QUEUE,
  IDB_KEY_VAULT_CONFIG_ENVELOPE,
  type IntegrityAuditResult,
  LOCAL_IDB_FALLBACK_CAP_BYTES,
  type ModeBRemoteChunkWrapper,
  makeAad,
  type OrphanBlobScanSummary,
  parseModeBRemoteChunkWrapper,
  R2_DEFAULT_CONFIGURED_CAP_BYTES,
  SS_DRIVE_OAUTH_STATE,
  SS_DROPBOX_PKCE_CLIENT_ID,
  SS_DROPBOX_PKCE_REDIRECT,
  SS_DROPBOX_PKCE_STATE,
  SS_DROPBOX_PKCE_VERIFIER,
  storedChunkDocToEnvelope,
  toCloudProviderId,
  toCommonEnvelope,
  toR2ConnectionConfig,
  toStoreResult,
  unwrapKeyCompat,
  VAULT_CONFIG_CHUNK_ID,
  type VaultCoreBridge,
  zeroizeBytes,
} from './vaultStoreTypes';

const b01BackupCryptoWorker = createB01CryptoWorkerClient();

export interface SyncSliceDeps {
  readonly bridge: VaultCoreBridge;
  readonly ui: UiFeedbackSliceResult;
}

export interface SyncSliceResult {
  readonly persistGlobalEncrypted: (
    nextGlobal: GlobalVaultPayload,
    currentHeader: VaultKeyHeader,
  ) => Promise<void>;
  readonly persistCaseEncrypted: (
    nextCase: CaseRecord,
    currentHeader: VaultKeyHeader,
  ) => Promise<void>;
  readonly commitActiveCase: (
    updater: (c: CaseRecord) => CaseRecord,
    taskLabel?: string,
  ) => Promise<void>;
  readonly commitGlobalData: (
    updater: (g: GlobalVaultPayload) => GlobalVaultPayload,
    taskLabel?: string,
  ) => Promise<void>;
  readonly refreshProviderQuotas: () => Promise<readonly StorageProviderQuota[]>;
  readonly buildCurrentProviderQuotas: () => readonly StorageProviderQuota[];
  readonly uploadEncryptedBlobToCloud: (
    provider: StorageProviderId,
    blobKey: string,
    envelope: CascadeEnvelope,
  ) => Promise<Result<{ readonly cloudFileRef: string }>>;
  readonly downloadEncryptedBlobFromCloud: (
    provider: StorageProviderId,
    cloudFileRef: string,
  ) => Promise<Result<CascadeEnvelope>>;
  readonly flushOfflineSyncQueue: () => Promise<
    Result<{ readonly flushedCount: number; readonly remainingCount: number }>
  >;
  readonly getBackupBundlePreview: () => VaultBackupBundlePreview;
  readonly exportFullEncryptedBackup: (
    passphrase: string,
  ) => Promise<Result<VaultBackupExportResult>>;
  readonly importFullEncryptedBackup: (
    containerBytes: Uint8Array,
    passphrase: string,
  ) => Promise<Result<VaultBackupImportResult>>;
  readonly runIntegrityAudit: () => Promise<IntegrityAuditResult>;
  readonly syncEncryptedBackupToGoogleDrive: () => Promise<Result<{ fileId: string }>>;
  readonly syncEncryptedBackupToDropbox: (
    accessToken: string,
  ) => Promise<Result<{ pathDisplay: string }>>;
  readonly syncEncryptedBackupToR2: (cfg: R2Config) => Promise<Result<{ etag: string }>>;
  readonly startGoogleDriveByoOAuth: (clientId: string) => Promise<Result<ByoOAuthPendingSession>>;
  readonly setManualDriveAccessToken: (token: string) => void;
  readonly startDropboxPkceOAuth: (clientId: string) => Promise<Result<ByoOAuthPendingSession>>;
  readonly completeDropboxPkceExchange: (params: {
    clientId: string;
    code: string;
    codeVerifier: string;
    redirectUri?: string;
  }) => Promise<Result<{ expiresInSec: number }>>;
  readonly setManualDropboxAccessToken: (token: string) => void;
  readonly runCloudEtagSyncCheck: () => Promise<Result<CloudSyncStatusSnapshot>>;
  readonly resolveSyncConflict: (
    conflictId: string,
    resolution: 'keep-local' | 'adopt-remote',
  ) => Promise<Result<true>>;
  readonly evaluateMultiCloudRoute: (
    sampleBytes: number,
    preferredProvider?: StorageProviderId,
  ) => Result<StorageRoutingDecision>;
  readonly migrateBlobsBetweenClouds: (
    sourceProvider: StorageProviderId,
    targetProvider: StorageProviderId,
  ) => Promise<Result<CloudMigrationSummary>>;
  readonly scanOrCleanupOrphanBlobs: (
    provider: StorageProviderId,
    dryRun: boolean,
  ) => Promise<Result<OrphanBlobScanSummary>>;
  readonly pushEncryptedVaultKeyHeader: (
    trigger: VaultKeyHeaderSyncTrigger,
    nextHeader: VaultKeyHeader,
  ) => Promise<Result<true>>;
  readonly updateGlobalSettings: (
    patch: Partial<
      Pick<
        GlobalVaultPayload,
        | 'fontSize'
        | 'darkMode'
        | 'autoLockMinutes'
        | 'backgroundLockPolicy'
        | 'reauthTimeoutPreset'
        | 'defaultOutputPosition'
        | 'r2Config'
        | 'dropboxAccessTokenMemo'
        | 'googleDriveByoClientId'
        | 'dropboxByoClientId'
        | 'cloudProviderPriority'
        | 'largeBinaryOffloadThresholdBytes'
        | 'autoEtagSyncEnabled'
        | 'autoEtagSyncIntervalSec'
      >
    >,
  ) => Promise<void>;
}

export function useSyncSlice(deps: SyncSliceDeps): SyncSliceResult {
  const { bridge, ui } = deps;
  const {
    runtime,
    keyRingRef,
    baseSyncedMetaRef,
    localCipherTagRef,
    globalDataRef,
    casesRef,
    headerRef,
    offlineSyncQueueRef,
    isUnlocked,
    header,
    setHeader,
    setHasExistingVault,
    firebaseUser,
    driveAccessToken,
    setDriveAccessToken,
    dropboxAccessToken,
    setDropboxAccessToken,
    driveQuota,
    setDriveQuota,
    liveProviderQuotas,
    setLiveProviderQuotas,
    setOfflineSyncQueue,
    isOnline,
    syncConflicts,
    setSyncConflicts,
    setByoOAuthPending,
    cloudSyncStatus,
    setCloudSyncStatus,
    globalData,
    setGlobalData,
    setCases,
    activeCase,
    decryptAndLoadVaultRef,
    lockVaultNowRef,
  } = bridge;
  const { runTrackedTask, setNoticeBanner } = ui;
  const firebaseGateway = runtime.b06Firebase;

  const resolvePrimaryModeBProvider = useCallback((): Exclude<
    StorageProviderId,
    'indexeddb-local'
  > | null => {
    const priorityOrder = globalDataRef.current.cloudProviderPriority ?? DEFAULT_PROVIDER_PRIORITY;
    const effectiveDropboxToken =
      dropboxAccessToken ?? globalDataRef.current.dropboxAccessTokenMemo ?? null;
    const r2Cfg = globalDataRef.current.r2Config;
    const r2Configured = Boolean(
      r2Cfg?.endpointUrl && r2Cfg?.bucket && r2Cfg?.accessKeyId && r2Cfg?.secretAccessKey,
    );
    const ordered: Exclude<StorageProviderId, 'indexeddb-local'>[] = [];
    for (const p of priorityOrder) {
      if (p !== 'indexeddb-local' && !ordered.includes(p)) ordered.push(p);
    }
    for (const fallback of ['google-drive', 'dropbox', 'r2-s3'] as const) {
      if (!ordered.includes(fallback)) ordered.push(fallback);
    }
    for (const provider of ordered) {
      if (provider === 'google-drive' && driveAccessToken) return 'google-drive';
      if (provider === 'dropbox' && effectiveDropboxToken) return 'dropbox';
      if (provider === 'r2-s3' && r2Configured) return 'r2-s3';
    }
    return null;
  }, [driveAccessToken, dropboxAccessToken, globalDataRef]);

  const enqueueOfflineSyncItem = useCallback(
    async (item: OfflineSyncQueueRecord) => {
      const current = offlineSyncQueueRef.current;
      const toScopeRef = (rec: OfflineSyncQueueRecord) =>
        rec.scope === 'global'
          ? ({ scope: 'global' } as const)
          : ({ scope: 'case', caseId: rec.caseId } as const);
      const d27Existing: OfflineSyncQueueEntry[] = current.map((rec) => ({
        chunkKey: rec.chunkKey,
        scopeRef: toScopeRef(rec),
        chunkId: rec.chunkId,
        revision: rec.revision,
        queuedAtIso: rec.queuedAtIso,
        retryCount: rec.retryCount,
        lastErrorCode: rec.lastErrorCode ?? null,
      }));
      const coalesced = syncConflictResolver.coalesceOfflineQueueEntry(d27Existing, {
        chunkKey: item.chunkKey,
        scopeRef: toScopeRef(item),
        chunkId: item.chunkId,
        revision: item.revision,
        queuedAtIso: item.queuedAtIso,
        retryCount: item.retryCount,
        lastErrorCode: item.lastErrorCode ?? null,
      });
      if (!coalesced.ok) return;
      const metaByKey = new Map(current.map((rec) => [rec.chunkKey, rec]));
      metaByKey.set(item.chunkKey, item);
      const nextQueue: OfflineSyncQueueRecord[] = coalesced.value.map((entry) => {
        const refMeta = metaByKey.get(entry.chunkKey) ?? item;
        return {
          chunkKey: entry.chunkKey,
          scope: refMeta.scope,
          caseId: refMeta.caseId,
          chunkId: entry.chunkId,
          revision: entry.revision,
          queuedAtIso: entry.queuedAtIso,
          retryCount: entry.retryCount,
          lastErrorCode: entry.lastErrorCode ?? null,
          lastErrorMessage:
            entry.chunkKey === item.chunkKey ? item.lastErrorMessage : refMeta.lastErrorMessage,
        };
      });
      offlineSyncQueueRef.current = nextQueue;
      setOfflineSyncQueue(nextQueue);
      await indexedDbVaultStore.set('kv', IDB_KEY_OFFLINE_QUEUE, nextQueue);
    },
    [offlineSyncQueueRef, setOfflineSyncQueue],
  );

  const removeOfflineSyncItem = useCallback(
    async (chunkKey: string) => {
      const current = offlineSyncQueueRef.current;
      if (!current.some((rec) => rec.chunkKey === chunkKey)) return;
      const nextQueue = current.filter((rec) => rec.chunkKey !== chunkKey);
      offlineSyncQueueRef.current = nextQueue;
      setOfflineSyncQueue(nextQueue);
      await indexedDbVaultStore.set('kv', IDB_KEY_OFFLINE_QUEUE, nextQueue);
    },
    [offlineSyncQueueRef, setOfflineSyncQueue],
  );

  const pushEncryptedChunkToModeBCloud = useCallback(
    async (params: {
      readonly scope: DataScope;
      readonly caseId: string;
      readonly chunkId: string;
      readonly revision: number;
      readonly envelope: CascadeEnvelope;
    }): Promise<
      Result<{
        readonly provider: StorageProviderId;
        readonly objectRef: string;
        readonly etag: string;
      }>
    > => {
      const provider = resolvePrimaryModeBProvider();
      if (!provider) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Mode B 同期先のクラウド設定（Drive / Dropbox / R2）が未接続です。',
          },
        };
      }
      const nowIso = new Date().toISOString();
      const fileSlug =
        params.scope === 'global'
          ? params.chunkId === VAULT_CONFIG_CHUNK_ID
            ? VAULT_CONFIG_CHUNK_ID
            : 'global_main'
          : `case_${params.caseId}`;
      const wrapper: ModeBRemoteChunkWrapper = {
        format: 'shokoban-encrypted-chunk-v1',
        scope: params.scope,
        caseId: params.caseId,
        chunkId: params.chunkId,
        revision: params.revision,
        updatedAtIso: nowIso,
        envelope: params.envelope,
      };
      const encodedBytes = new TextEncoder().encode(JSON.stringify(wrapper));

      if (provider === 'google-drive' && driveAccessToken) {
        const fileName = `shokoban_chunk_${fileSlug}.json`;
        const listRes = await b03DriveClient.listAppFiles(driveAccessToken);
        const existing = listRes.ok ? listRes.value.find((f) => f.name === fileName) : undefined;
        const up = await b03DriveClient.uploadEncryptedFile({
          accessToken: driveAccessToken,
          fileName,
          encryptedBytes: encodedBytes,
          existingFileId: existing?.fileId,
        });
        if (!up.ok) return toStoreResult(up);
        return {
          ok: true,
          value: {
            provider: 'google-drive',
            objectRef: up.value.fileId,
            etag: up.value.etagOrMd5 || up.value.modifiedTimeIso || up.value.fileId,
          },
        };
      }

      if (provider === 'dropbox') {
        const token = dropboxAccessToken ?? globalDataRef.current.dropboxAccessTokenMemo ?? '';
        if (!token) {
          return {
            ok: false,
            error: { code: 'CRYPTO_AUTH_FAILED', message: 'Dropbox トークンがありません。' },
          };
        }
        const appFolderPath = `/chunks/shokoban_chunk_${fileSlug}.json`;
        const up = await b04DropboxClient.uploadEncryptedFile({
          accessToken: token,
          appFolderPath,
          encryptedBytes: encodedBytes,
        });
        if (!up.ok) return toStoreResult(up);
        return {
          ok: true,
          value: {
            provider: 'dropbox',
            objectRef: up.value.pathLower || appFolderPath,
            etag: up.value.rev || up.value.serverModifiedIso,
          },
        };
      }

      const r2Cfg = globalDataRef.current.r2Config;
      if (!r2Cfg) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Cloudflare R2 設定が未登録です。' },
        };
      }
      const objectKey = `chunks/shokoban_chunk_${fileSlug}.json`;
      const up = await b05R2Client.putEncryptedObject({
        config: toR2ConnectionConfig(r2Cfg),
        objectKey,
        encryptedBytes: encodedBytes,
        signingDateIso: nowIso,
      });
      if (!up.ok) return toStoreResult(up);
      return {
        ok: true,
        value: {
          provider: 'r2-s3',
          objectRef: up.value.objectKey,
          etag: up.value.etag,
        },
      };
    },
    [resolvePrimaryModeBProvider, driveAccessToken, dropboxAccessToken, globalDataRef],
  );

  const persistGlobalEncrypted = useCallback(
    async (nextGlobal: GlobalVaultPayload, currentHeader: VaultKeyHeader) => {
      const glk = keyRingRef.current.glk;
      if (!glk) return;
      const aad = makeAad(
        currentHeader.tenantUid,
        'global',
        'GLOBAL',
        'global-masters',
        'global_main',
        nextGlobal.revision,
      );
      const envRes = await defaultCryptoWorkerClient.encryptJsonAsync(nextGlobal, glk, aad);
      if (!envRes.ok) return;
      const cipherTag = envRes.value.ciphertextBase64.slice(0, 32);
      localCipherTagRef.current.set('global_main', cipherTag);
      await indexedDbVaultStore.set('kv', IDB_KEY_GLOBAL, envRes.value);
      if (currentHeader.operationMode === 'local') return;

      const nowIso = new Date().toISOString();
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (!online) {
        await enqueueOfflineSyncItem({
          chunkKey: 'global_main',
          scope: 'global',
          caseId: 'GLOBAL',
          chunkId: 'global_main',
          revision: nextGlobal.revision,
          queuedAtIso: nowIso,
          retryCount: 0,
          lastErrorCode: 'EXTERNAL_IO_ERROR',
          lastErrorMessage: 'オフラインのため未送信キューへ退避しました。',
        });
        return;
      }

      if (currentHeader.operationMode === 'byo-cloud') {
        const pushed = await pushEncryptedChunkToModeBCloud({
          scope: 'global',
          caseId: 'GLOBAL',
          chunkId: 'global_main',
          revision: nextGlobal.revision,
          envelope: envRes.value,
        });
        if (pushed.ok) {
          await removeOfflineSyncItem('global_main');
          baseSyncedMetaRef.current.set('global_main', {
            revision: nextGlobal.revision,
            etagOrHash: cipherTag,
            updatedAtIso: nowIso,
          });
          setCloudSyncStatus((prev) => ({
            ...prev,
            lifecycle: syncConflicts.some((c) => !c.resolved) ? 'conflict-pending' : 'idle',
            lastSyncedAtIso: nowIso,
            lastRemoteEtags: {
              ...prev.lastRemoteEtags,
              'chunk:global_main': pushed.value.etag,
            },
            lastErrorMessage: null,
          }));
        } else {
          await enqueueOfflineSyncItem({
            chunkKey: 'global_main',
            scope: 'global',
            caseId: 'GLOBAL',
            chunkId: 'global_main',
            revision: nextGlobal.revision,
            queuedAtIso: nowIso,
            retryCount: 1,
            lastErrorCode: 'EXTERNAL_IO_ERROR',
            lastErrorMessage: pushed.error.message,
          });
          setCloudSyncStatus((prev) => ({
            ...prev,
            lifecycle: prev.lifecycle === 'conflict-pending' ? 'conflict-pending' : 'error',
            lastErrorMessage: pushed.error.message,
          }));
        }
        return;
      }

      if (
        (currentHeader.operationMode === 'owner-firebase' ||
          currentHeader.operationMode === 'byo-firebase') &&
        firebaseUser
      ) {
        const writeRes = await firebaseGateway.writeEncryptedChunk(
          { userId: firebaseUser.uid, scopeRef: { scope: 'global' }, chunkId: 'global_main' },
          {
            ownerId: firebaseUser.uid,
            scope: 'global',
            caseId: 'GLOBAL',
            chunkType: 'global-masters',
            revision: nextGlobal.revision,
            envelope: toCommonEnvelope(envRes.value),
          },
        );
        if (writeRes.ok) {
          await removeOfflineSyncItem('global_main');
          const syncedAt = new Date().toISOString();
          baseSyncedMetaRef.current.set('global_main', {
            revision: nextGlobal.revision,
            etagOrHash: cipherTag,
            updatedAtIso: syncedAt,
          });
          setCloudSyncStatus((prev) => ({
            ...prev,
            lastSyncedAtIso: syncedAt,
            lastErrorMessage: null,
          }));
        } else {
          await enqueueOfflineSyncItem({
            chunkKey: 'global_main',
            scope: 'global',
            caseId: 'GLOBAL',
            chunkId: 'global_main',
            revision: nextGlobal.revision,
            queuedAtIso: nowIso,
            retryCount: 1,
            lastErrorCode: 'EXTERNAL_IO_ERROR',
            lastErrorMessage: writeRes.error.message,
          });
        }
      }
    },
    [
      keyRingRef,
      localCipherTagRef,
      baseSyncedMetaRef,
      firebaseUser,
      firebaseGateway,
      enqueueOfflineSyncItem,
      removeOfflineSyncItem,
      pushEncryptedChunkToModeBCloud,
      syncConflicts,
      setCloudSyncStatus,
    ],
  );

  const pushEncryptedVaultKeyHeader = useCallback(
    async (
      _trigger: VaultKeyHeaderSyncTrigger,
      nextHeader: VaultKeyHeader,
    ): Promise<Result<true>> => {
      const glk = keyRingRef.current.glk;
      if (!glk) {
        return {
          ok: false,
          error: {
            code: 'CRYPTO_INVALID_KEY',
            message: '金庫が解錠されていないため鍵ヘッダーを暗号化同期できません。',
          },
        };
      }
      const headerRevision = nextHeader.headerRevision ?? 1;
      const aad = makeAad(
        nextHeader.tenantUid,
        'global',
        'GLOBAL',
        'vault-config',
        VAULT_CONFIG_CHUNK_ID,
        headerRevision,
      );
      const envRes = await defaultCryptoWorkerClient.encryptJsonAsync(nextHeader, glk, aad);
      if (!envRes.ok) return envRes;
      const cipherTag = envRes.value.ciphertextBase64.slice(0, 32);
      localCipherTagRef.current.set(VAULT_CONFIG_CHUNK_ID, cipherTag);
      await indexedDbVaultStore.set('kv', IDB_KEY_VAULT_CONFIG_ENVELOPE, envRes.value);
      if (nextHeader.operationMode === 'local') {
        return { ok: true, value: true };
      }

      const nowIso = new Date().toISOString();
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (!online) {
        await enqueueOfflineSyncItem({
          chunkKey: VAULT_CONFIG_CHUNK_ID,
          scope: 'global',
          caseId: 'GLOBAL',
          chunkId: VAULT_CONFIG_CHUNK_ID,
          revision: headerRevision,
          queuedAtIso: nowIso,
          retryCount: 0,
          lastErrorCode: 'EXTERNAL_IO_ERROR',
          lastErrorMessage: 'オフラインのため鍵ヘッダー同期を未送信キューへ退避しました。',
        });
        return { ok: true, value: true };
      }

      if (nextHeader.operationMode === 'byo-cloud') {
        const pushed = await pushEncryptedChunkToModeBCloud({
          scope: 'global',
          caseId: 'GLOBAL',
          chunkId: VAULT_CONFIG_CHUNK_ID,
          revision: headerRevision,
          envelope: envRes.value,
        });
        if (pushed.ok) {
          await removeOfflineSyncItem(VAULT_CONFIG_CHUNK_ID);
          baseSyncedMetaRef.current.set(VAULT_CONFIG_CHUNK_ID, {
            revision: headerRevision,
            etagOrHash: cipherTag,
            updatedAtIso: nowIso,
          });
          setCloudSyncStatus((prev) => ({
            ...prev,
            lastSyncedAtIso: nowIso,
            lastRemoteEtags: {
              ...prev.lastRemoteEtags,
              [`chunk:${VAULT_CONFIG_CHUNK_ID}`]: pushed.value.etag,
            },
            lastErrorMessage: null,
          }));
          return { ok: true, value: true };
        }
        await enqueueOfflineSyncItem({
          chunkKey: VAULT_CONFIG_CHUNK_ID,
          scope: 'global',
          caseId: 'GLOBAL',
          chunkId: VAULT_CONFIG_CHUNK_ID,
          revision: headerRevision,
          queuedAtIso: nowIso,
          retryCount: 1,
          lastErrorCode: 'EXTERNAL_IO_ERROR',
          lastErrorMessage: pushed.error.message,
        });
        return pushed;
      }

      if (
        (nextHeader.operationMode === 'owner-firebase' ||
          nextHeader.operationMode === 'byo-firebase') &&
        firebaseUser
      ) {
        const writeRes = await firebaseGateway.writeEncryptedChunk(
          {
            userId: firebaseUser.uid,
            scopeRef: { scope: 'global' },
            chunkId: VAULT_CONFIG_CHUNK_ID,
          },
          {
            ownerId: firebaseUser.uid,
            scope: 'global',
            caseId: 'GLOBAL',
            chunkType: 'vault-config',
            revision: headerRevision,
            envelope: toCommonEnvelope(envRes.value),
          },
        );
        if (writeRes.ok) {
          await removeOfflineSyncItem(VAULT_CONFIG_CHUNK_ID);
          const syncedAt = new Date().toISOString();
          baseSyncedMetaRef.current.set(VAULT_CONFIG_CHUNK_ID, {
            revision: headerRevision,
            etagOrHash: cipherTag,
            updatedAtIso: syncedAt,
          });
          setCloudSyncStatus((prev) => ({
            ...prev,
            lastSyncedAtIso: syncedAt,
            lastErrorMessage: null,
          }));
          return { ok: true, value: true };
        }
        await enqueueOfflineSyncItem({
          chunkKey: VAULT_CONFIG_CHUNK_ID,
          scope: 'global',
          caseId: 'GLOBAL',
          chunkId: VAULT_CONFIG_CHUNK_ID,
          revision: headerRevision,
          queuedAtIso: nowIso,
          retryCount: 1,
          lastErrorCode: 'EXTERNAL_IO_ERROR',
          lastErrorMessage: writeRes.error.message,
        });
        return toStoreResult(writeRes);
      }

      return { ok: true, value: true };
    },
    [
      keyRingRef,
      localCipherTagRef,
      baseSyncedMetaRef,
      firebaseUser,
      firebaseGateway,
      enqueueOfflineSyncItem,
      removeOfflineSyncItem,
      pushEncryptedChunkToModeBCloud,
      setCloudSyncStatus,
    ],
  );

  const reconcileRemoteVaultKeyHeaderEnvelope = useCallback(
    async (
      remoteEnv: CascadeEnvelope,
      remoteRevision: number,
    ): Promise<{ readonly relockedForCredentialChange: boolean }> => {
      const glk = keyRingRef.current.glk;
      const mvk = keyRingRef.current.mvk;
      const curHeader = headerRef.current;
      if (!glk || !curHeader) {
        return { relockedForCredentialChange: false };
      }

      const aadVerFromCanonical = Number(remoteEnv.aadCanonical.split('|')[5] ?? remoteRevision);
      const effectiveVer =
        Number.isInteger(aadVerFromCanonical) && aadVerFromCanonical >= 1
          ? aadVerFromCanonical
          : Math.max(1, remoteRevision);

      const decRes = await defaultCryptoWorkerClient.decryptJsonAsync<VaultKeyHeader>(
        remoteEnv,
        glk,
        makeAad(
          curHeader.tenantUid,
          'global',
          'GLOBAL',
          'vault-config',
          VAULT_CONFIG_CHUNK_ID,
          effectiveVer,
        ),
      );
      if (!decRes.ok) {
        return { relockedForCredentialChange: false };
      }

      const remoteHeader = decRes.value;
      const toSnapshot = (h: VaultKeyHeader) => ({
        version: 1 as const,
        tenantUid: h.tenantUid,
        headerRevision: h.headerRevision ?? 1,
        kdfGeneration: h.kdfGeneration ?? 1,
        kdfFingerprint: `${h.argon2Params.saltBase64}:${h.argon2Params.memoryKiB}:${h.argon2Params.iterations}:${h.argon2Params.parallelism}`,
        wrappedCaseKeyIds: Object.keys(h.wrappedCaseKeysByMvk),
        shreddedCaseIds: h.shreddedCaseIds ?? [],
        updatedAtIso: h.updatedAtIso,
      });

      const planRes = syncConflictResolver.planVaultKeyHeaderMerge({
        local: toSnapshot(curHeader),
        remote: toSnapshot(remoteHeader),
      });
      if (!planRes.ok) {
        return { relockedForCredentialChange: false };
      }

      const {
        nextHeaderRevision,
        nextKdfGeneration,
        adoptRemoteCredentials,
        requiresRelockForCredentialChange,
        mergedShreddedCaseIds,
        caseIdsToShredLocally,
        newRemoteCaseIdsToUnwrap,
        shouldPushMergedHeader,
        hasChangesForLocal,
      } = planRes.value;

      if (!hasChangesForLocal && !shouldPushMergedHeader) {
        return { relockedForCredentialChange: false };
      }

      const credentialSource = adoptRemoteCredentials ? remoteHeader : curHeader;
      const shreddedSet = new Set(mergedShreddedCaseIds);
      const mergedWrappedCaseKeys: Record<string, VaultKeyHeader['wrappedCaseKeysByMvk'][string]> =
        {};
      for (const [cid, env] of Object.entries(curHeader.wrappedCaseKeysByMvk)) {
        if (!shreddedSet.has(cid)) {
          mergedWrappedCaseKeys[cid] = env;
        }
      }
      for (const cid of newRemoteCaseIdsToUnwrap) {
        const remoteWrapped = remoteHeader.wrappedCaseKeysByMvk[cid];
        if (remoteWrapped && !shreddedSet.has(cid)) {
          mergedWrappedCaseKeys[cid] = remoteWrapped;
        }
      }

      const mergedHeader: VaultKeyHeader = {
        ...curHeader,
        argon2Params: credentialSource.argon2Params,
        wrappedMvkByKek: credentialSource.wrappedMvkByKek,
        wrappedMvkByRecovery: credentialSource.wrappedMvkByRecovery,
        wrappedGlkByMvk: credentialSource.wrappedGlkByMvk,
        wrappedCaseKeysByMvk: mergedWrappedCaseKeys,
        headerRevision: nextHeaderRevision,
        kdfGeneration: nextKdfGeneration,
        shreddedCaseIds: [...mergedShreddedCaseIds],
        updatedAtIso:
          remoteHeader.updatedAtIso > curHeader.updatedAtIso
            ? remoteHeader.updatedAtIso
            : curHeader.updatedAtIso,
      };

      // Apply Tombstone-Wins local shred immediately
      if (caseIdsToShredLocally.length > 0) {
        const shredSet = new Set(caseIdsToShredLocally);
        for (const shredCaseId of caseIdsToShredLocally) {
          const ck = keyRingRef.current.caseKeys.get(shredCaseId);
          if (ck) {
            zeroizeBytes(ck);
            keyRingRef.current.caseKeys.delete(shredCaseId);
          }
          await indexedDbVaultStore.remove('kv', `${IDB_KEY_CASE_PREFIX}${shredCaseId}`);
          const targetCase = casesRef.current.find((c) => c.id === shredCaseId);
          if (targetCase) {
            for (const ev of targetCase.evidences) {
              if (ev.storageBlobKey) {
                await indexedDbVaultStore.remove('blobs', ev.storageBlobKey);
              }
            }
            for (const doc of targetCase.documents) {
              if (doc.officeBlobKey) {
                await indexedDbVaultStore.remove('blobs', doc.officeBlobKey);
              }
            }
          }
        }
        const remainingCases = casesRef.current.filter((c) => !shredSet.has(c.id));
        casesRef.current = remainingCases;
        setCases(remainingCases);
      }

      if (requiresRelockForCredentialChange) {
        await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, mergedHeader);
        headerRef.current = mergedHeader;
        setHeader(mergedHeader);
        lockVaultNowRef.current();
        setNoticeBanner({
          tone: 'warn',
          message:
            '他端末でマスターパスフレーズまたは鍵導出設定が変更されたため、金庫を自動ロックしました。新しいパスフレーズで再解錠してください。',
        });
        return { relockedForCredentialChange: true };
      }

      if (mvk && newRemoteCaseIdsToUnwrap.length > 0) {
        for (const cid of newRemoteCaseIdsToUnwrap) {
          const wrapped = mergedHeader.wrappedCaseKeysByMvk[cid];
          if (!wrapped) continue;
          const unwrapped = unwrapKeyCompat(
            wrapped,
            mvk,
            makeAad(mergedHeader.tenantUid, 'case', cid, 'ck', cid),
          );
          if (unwrapped.ok) {
            keyRingRef.current.caseKeys.set(cid, unwrapped.value);
          }
        }
      }

      await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, mergedHeader);
      headerRef.current = mergedHeader;
      setHeader(mergedHeader);
      if (shouldPushMergedHeader) {
        void pushEncryptedVaultKeyHeader('case-create', mergedHeader);
      }
      return { relockedForCredentialChange: false };
    },
    [
      keyRingRef,
      headerRef,
      casesRef,
      setCases,
      setHeader,
      lockVaultNowRef,
      setNoticeBanner,
      pushEncryptedVaultKeyHeader,
    ],
  );

  const persistCaseEncrypted = useCallback(
    async (nextCase: CaseRecord, currentHeader: VaultKeyHeader) => {
      const ck = keyRingRef.current.caseKeys.get(nextCase.id);
      if (!ck) return;
      const aad = makeAad(
        currentHeader.tenantUid,
        'case',
        nextCase.id,
        'case-chunk',
        nextCase.id,
        nextCase.revision,
      );
      const envRes = await defaultCryptoWorkerClient.encryptJsonAsync(nextCase, ck, aad);
      if (!envRes.ok) return;
      const chunkKey = `case:${nextCase.id}:case_main`;
      const cipherTag = envRes.value.ciphertextBase64.slice(0, 32);
      localCipherTagRef.current.set(chunkKey, cipherTag);
      await indexedDbVaultStore.set('kv', `${IDB_KEY_CASE_PREFIX}${nextCase.id}`, envRes.value);
      if (currentHeader.operationMode === 'local') return;

      const nowIso = new Date().toISOString();
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (!online) {
        await enqueueOfflineSyncItem({
          chunkKey,
          scope: 'case',
          caseId: nextCase.id,
          chunkId: 'case_main',
          revision: nextCase.revision,
          queuedAtIso: nowIso,
          retryCount: 0,
          lastErrorCode: 'EXTERNAL_IO_ERROR',
          lastErrorMessage: 'オフラインのため未送信キューへ退避しました。',
        });
        return;
      }

      if (currentHeader.operationMode === 'byo-cloud') {
        const pushed = await pushEncryptedChunkToModeBCloud({
          scope: 'case',
          caseId: nextCase.id,
          chunkId: 'case_main',
          revision: nextCase.revision,
          envelope: envRes.value,
        });
        if (pushed.ok) {
          await removeOfflineSyncItem(chunkKey);
          baseSyncedMetaRef.current.set(chunkKey, {
            revision: nextCase.revision,
            etagOrHash: cipherTag,
            updatedAtIso: nowIso,
          });
          setCloudSyncStatus((prev) => ({
            ...prev,
            lifecycle: syncConflicts.some((c) => !c.resolved) ? 'conflict-pending' : 'idle',
            lastSyncedAtIso: nowIso,
            lastRemoteEtags: {
              ...prev.lastRemoteEtags,
              [`chunk:${chunkKey}`]: pushed.value.etag,
            },
            lastErrorMessage: null,
          }));
        } else {
          await enqueueOfflineSyncItem({
            chunkKey,
            scope: 'case',
            caseId: nextCase.id,
            chunkId: 'case_main',
            revision: nextCase.revision,
            queuedAtIso: nowIso,
            retryCount: 1,
            lastErrorCode: 'EXTERNAL_IO_ERROR',
            lastErrorMessage: pushed.error.message,
          });
          setCloudSyncStatus((prev) => ({
            ...prev,
            lifecycle: prev.lifecycle === 'conflict-pending' ? 'conflict-pending' : 'error',
            lastErrorMessage: pushed.error.message,
          }));
        }
        return;
      }

      if (
        (currentHeader.operationMode === 'owner-firebase' ||
          currentHeader.operationMode === 'byo-firebase') &&
        firebaseUser
      ) {
        const writeRes = await firebaseGateway.writeEncryptedChunk(
          {
            userId: firebaseUser.uid,
            scopeRef: { scope: 'case', caseId: nextCase.id },
            chunkId: 'case_main',
          },
          {
            ownerId: firebaseUser.uid,
            scope: 'case',
            caseId: nextCase.id,
            chunkType: 'case-chunk',
            revision: nextCase.revision,
            envelope: toCommonEnvelope(envRes.value),
          },
        );
        if (writeRes.ok) {
          await removeOfflineSyncItem(chunkKey);
          const syncedAt = new Date().toISOString();
          baseSyncedMetaRef.current.set(chunkKey, {
            revision: nextCase.revision,
            etagOrHash: cipherTag,
            updatedAtIso: syncedAt,
          });
          setCloudSyncStatus((prev) => ({
            ...prev,
            lastSyncedAtIso: syncedAt,
            lastErrorMessage: null,
          }));
        } else {
          await enqueueOfflineSyncItem({
            chunkKey,
            scope: 'case',
            caseId: nextCase.id,
            chunkId: 'case_main',
            revision: nextCase.revision,
            queuedAtIso: nowIso,
            retryCount: 1,
            lastErrorCode: 'EXTERNAL_IO_ERROR',
            lastErrorMessage: writeRes.error.message,
          });
        }
      }
    },
    [
      keyRingRef,
      localCipherTagRef,
      baseSyncedMetaRef,
      firebaseUser,
      firebaseGateway,
      enqueueOfflineSyncItem,
      removeOfflineSyncItem,
      pushEncryptedChunkToModeBCloud,
      syncConflicts,
      setCloudSyncStatus,
    ],
  );

  const flushOfflineSyncQueue = useCallback(async (): Promise<
    Result<{ readonly flushedCount: number; readonly remainingCount: number }>
  > => {
    const curHeader = headerRef.current;
    const queueSnapshot = offlineSyncQueueRef.current;
    if (!curHeader || !isUnlocked) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '金庫が解錠されていません。' },
      };
    }
    if (queueSnapshot.length === 0) {
      return { ok: true, value: { flushedCount: 0, remainingCount: 0 } };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message:
            '現在オフラインのため、未送信キューを再送できません。回線復旧後に再実行されます。',
        },
      };
    }
    if (curHeader.operationMode === 'local') {
      return { ok: true, value: { flushedCount: 0, remainingCount: queueSnapshot.length } };
    }

    return runTrackedTask(
      `未送信の暗号化同期キュー（${queueSnapshot.length}件）を再送中`,
      async (setPct) => {
        let flushedCount = 0;
        const remaining: OfflineSyncQueueRecord[] = [];
        const nowIso = new Date().toISOString();

        for (let i = 0; i < queueSnapshot.length; i += 1) {
          const item = queueSnapshot[i];
          setPct(Math.round(((i + 0.5) / queueSnapshot.length) * 100), i + 1, queueSnapshot.length);
          const isVaultConfig = item.chunkId === VAULT_CONFIG_CHUNK_ID;
          const idbKey = isVaultConfig
            ? IDB_KEY_VAULT_CONFIG_ENVELOPE
            : item.scope === 'global'
              ? IDB_KEY_GLOBAL
              : `${IDB_KEY_CASE_PREFIX}${item.caseId}`;
          const envRes = await indexedDbVaultStore.get<CascadeEnvelope>('kv', idbKey);
          if (!envRes.ok || !envRes.value) {
            flushedCount += 1;
            continue;
          }
          const envelope = envRes.value;
          const cipherTag = envelope.ciphertextBase64.slice(0, 32);

          if (curHeader.operationMode === 'byo-cloud') {
            const pushed = await pushEncryptedChunkToModeBCloud({
              scope: item.scope,
              caseId: item.caseId,
              chunkId: item.chunkId,
              revision: item.revision,
              envelope,
            });
            if (pushed.ok) {
              flushedCount += 1;
              baseSyncedMetaRef.current.set(item.chunkKey, {
                revision: item.revision,
                etagOrHash: cipherTag,
                updatedAtIso: nowIso,
              });
            } else {
              remaining.push({
                ...item,
                retryCount: item.retryCount + 1,
                lastErrorCode: 'EXTERNAL_IO_ERROR',
                lastErrorMessage: pushed.error.message,
              });
            }
          } else if (firebaseUser) {
            const writeRes = await firebaseGateway.writeEncryptedChunk(
              {
                userId: firebaseUser.uid,
                scopeRef:
                  item.scope === 'global'
                    ? { scope: 'global' }
                    : { scope: 'case', caseId: item.caseId },
                chunkId: item.chunkId,
              },
              {
                ownerId: firebaseUser.uid,
                scope: item.scope,
                caseId: item.caseId,
                chunkType: isVaultConfig
                  ? 'vault-config'
                  : item.scope === 'global'
                    ? 'global-masters'
                    : 'case-chunk',
                revision: item.revision,
                envelope: toCommonEnvelope(envelope),
              },
            );
            if (writeRes.ok) {
              flushedCount += 1;
              baseSyncedMetaRef.current.set(item.chunkKey, {
                revision: item.revision,
                etagOrHash: cipherTag,
                updatedAtIso: nowIso,
              });
            } else {
              remaining.push({
                ...item,
                retryCount: item.retryCount + 1,
                lastErrorCode: 'EXTERNAL_IO_ERROR',
                lastErrorMessage: writeRes.error.message,
              });
            }
          } else {
            remaining.push({
              ...item,
              retryCount: item.retryCount + 1,
              lastErrorCode: 'AUTHENTICATION_FAILED',
              lastErrorMessage: 'Firebase サインインが必要です。',
            });
          }
        }

        offlineSyncQueueRef.current = remaining;
        setOfflineSyncQueue(remaining);
        await indexedDbVaultStore.set('kv', IDB_KEY_OFFLINE_QUEUE, remaining);
        setPct(100, queueSnapshot.length, queueSnapshot.length);

        if (flushedCount > 0) {
          setCloudSyncStatus((prev) => ({
            ...prev,
            lifecycle:
              remaining.length > 0
                ? prev.lifecycle === 'conflict-pending'
                  ? 'conflict-pending'
                  : 'error'
                : prev.lifecycle === 'conflict-pending'
                  ? 'conflict-pending'
                  : 'idle',
            lastSyncedAtIso: nowIso,
            lastErrorMessage:
              remaining.length > 0 ? (remaining[0]?.lastErrorMessage ?? null) : null,
          }));
          setNoticeBanner({
            tone: remaining.length === 0 ? 'info' : 'warn',
            message:
              remaining.length === 0
                ? `オフライン未送信キュー ${flushedCount} 件を暗号化同期しました。`
                : `${flushedCount} 件を再送しましたが、${remaining.length} 件が未送信のまま残っています。`,
          });
        }
        return { ok: true, value: { flushedCount, remainingCount: remaining.length } };
      },
    );
  }, [
    headerRef,
    offlineSyncQueueRef,
    baseSyncedMetaRef,
    isUnlocked,
    firebaseUser,
    firebaseGateway,
    runTrackedTask,
    pushEncryptedChunkToModeBCloud,
    setOfflineSyncQueue,
    setCloudSyncStatus,
    setNoticeBanner,
  ]);

  useEffect(() => {
    if (!isOnline || !isUnlocked || !header) return;
    if (header.operationMode === 'local') return;
    if (offlineSyncQueueRef.current.length === 0) return;
    void flushOfflineSyncQueue();
  }, [isOnline, isUnlocked, header, offlineSyncQueueRef, flushOfflineSyncQueue]);

  const commitActiveCase = useCallback(
    async (updater: (c: CaseRecord) => CaseRecord, taskLabel?: string) => {
      const currentHeader = headerRef.current ?? header;
      const targetId = activeCase?.id ?? '';
      const latestCase =
        (targetId ? casesRef.current.find((c) => c.id === targetId) : undefined) ?? activeCase;
      if (!currentHeader || !latestCase) return;
      const nowIso = new Date().toISOString();
      const updated: CaseRecord = {
        ...updater(latestCase),
        updatedAtIso: nowIso,
        revision: latestCase.revision + 1,
      };
      casesRef.current = casesRef.current.map((c) => (c.id === updated.id ? updated : c));
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      const run = async () => {
        await persistCaseEncrypted(updated, currentHeader);
      };
      if (taskLabel) {
        await runTrackedTask(taskLabel, async (setPct) => {
          setPct(45);
          await run();
          setPct(100);
        });
      } else {
        await run();
      }
    },
    [header, headerRef, activeCase, casesRef, setCases, persistCaseEncrypted, runTrackedTask],
  );

  const commitGlobalData = useCallback(
    async (updater: (g: GlobalVaultPayload) => GlobalVaultPayload, taskLabel?: string) => {
      const currentHeader = headerRef.current ?? header;
      if (!currentHeader) return;
      const latestGlobal = globalDataRef.current;
      const updated: GlobalVaultPayload = {
        ...updater(latestGlobal),
        revision: latestGlobal.revision + 1,
      };
      globalDataRef.current = updated;
      setGlobalData(updated);
      const run = async () => {
        await persistGlobalEncrypted(updated, currentHeader);
      };
      if (taskLabel) {
        await runTrackedTask(taskLabel, async (setPct) => {
          setPct(45);
          await run();
          setPct(100);
        });
      } else {
        await run();
      }
    },
    [header, headerRef, globalDataRef, setGlobalData, persistGlobalEncrypted, runTrackedTask],
  );

  const refreshProviderQuotas = useCallback(async (): Promise<readonly StorageProviderQuota[]> => {
    const priorityOrder = globalDataRef.current.cloudProviderPriority ?? DEFAULT_PROVIDER_PRIORITY;
    const rankOf = (provider: StorageProviderId): number => {
      const idx = priorityOrder.indexOf(provider);
      return idx >= 0 ? idx + 1 : 99;
    };
    const buildUnavailableQuota = (
      provider: CloudProviderId,
      priority: number,
      maxSingleObjectBytes: number,
      safetyMarginBytes: number,
    ): StorageProviderQuota => ({
      provider,
      enabled: false,
      priority,
      remainingBytes: 0,
      maxSingleObjectBytes,
      safetyMarginBytes,
      measurementSource: 'unavailable',
    });

    const nowIso = new Date().toISOString();
    const effectiveDropboxToken = dropboxAccessToken ?? globalData.dropboxAccessTokenMemo ?? null;
    const r2Cfg = globalData.r2Config;
    const r2Configured = Boolean(
      r2Cfg?.endpointUrl && r2Cfg?.bucket && r2Cfg?.accessKeyId && r2Cfg?.secretAccessKey,
    );

    const quotas: StorageProviderQuota[] = [];

    const driveRank = rankOf('google-drive');
    const driveQuotaRes = driveAccessToken ? await b03DriveClient.getQuota(driveAccessToken) : null;
    if (driveQuotaRes?.ok) {
      setDriveQuota({
        limitBytes: driveQuotaRes.value.limitBytes,
        usageBytes: driveQuotaRes.value.usageBytes,
        freeBytes: driveQuotaRes.value.remainingBytes,
      });
      quotas.push({
        provider: 'google-drive',
        enabled: true,
        priority: driveRank,
        totalBytes: driveQuotaRes.value.limitBytes,
        usedBytes: driveQuotaRes.value.usageBytes,
        remainingBytes: driveQuotaRes.value.remainingBytes,
        maxSingleObjectBytes: 512 * 1024 * 1024,
        safetyMarginBytes: 32 * 1024 * 1024,
        measurementSource: 'live-api',
      });
    } else {
      quotas.push(
        buildUnavailableQuota('google-drive', driveRank, 512 * 1024 * 1024, 32 * 1024 * 1024),
      );
    }

    const dropboxRank = rankOf('dropbox');
    const dbxQuotaRes = effectiveDropboxToken
      ? await b04DropboxClient.getSpaceUsage(effectiveDropboxToken)
      : null;
    if (dbxQuotaRes?.ok) {
      quotas.push({
        provider: 'dropbox',
        enabled: true,
        priority: dropboxRank,
        totalBytes: dbxQuotaRes.value.allocatedBytes,
        usedBytes: dbxQuotaRes.value.usedBytes,
        remainingBytes: dbxQuotaRes.value.remainingBytes,
        maxSingleObjectBytes: 150 * 1024 * 1024,
        safetyMarginBytes: 16 * 1024 * 1024,
        measurementSource: 'live-api',
      });
    } else {
      quotas.push(
        buildUnavailableQuota('dropbox', dropboxRank, 150 * 1024 * 1024, 16 * 1024 * 1024),
      );
    }

    const r2Rank = rankOf('r2-s3');
    const r2ListRes =
      r2Configured && r2Cfg
        ? await b05R2Client.listObjects(toR2ConnectionConfig(r2Cfg), '', nowIso)
        : null;
    if (r2ListRes?.ok) {
      const usedBytes = r2ListRes.value.reduce((acc, obj) => acc + obj.sizeBytes, 0);
      const remainingBytes = Math.max(0, R2_DEFAULT_CONFIGURED_CAP_BYTES - usedBytes);
      quotas.push({
        provider: 'cloudflare-r2',
        enabled: true,
        priority: r2Rank,
        totalBytes: R2_DEFAULT_CONFIGURED_CAP_BYTES,
        usedBytes,
        remainingBytes,
        maxSingleObjectBytes: 512 * 1024 * 1024,
        safetyMarginBytes: 32 * 1024 * 1024,
        measurementSource: 'configured-cap',
      });
    } else {
      quotas.push(
        buildUnavailableQuota('cloudflare-r2', r2Rank, 512 * 1024 * 1024, 32 * 1024 * 1024),
      );
    }

    let idbQuota: StorageProviderQuota = {
      provider: 'indexeddb',
      enabled: true,
      priority: rankOf('indexeddb-local') + 100,
      totalBytes: LOCAL_IDB_FALLBACK_CAP_BYTES,
      usedBytes: 0,
      remainingBytes: LOCAL_IDB_FALLBACK_CAP_BYTES,
      maxSingleObjectBytes: 128 * 1024 * 1024,
      safetyMarginBytes: 8 * 1024 * 1024,
      measurementSource: 'configured-cap',
    };
    if (typeof navigator !== 'undefined' && typeof navigator.storage?.estimate === 'function') {
      try {
        const est = await navigator.storage.estimate();
        if (typeof est.quota === 'number' && Number.isFinite(est.quota) && est.quota > 0) {
          const usedBytes =
            typeof est.usage === 'number' && Number.isFinite(est.usage) ? est.usage : 0;
          const remainingBytes = Math.max(0, est.quota - usedBytes);
          idbQuota = {
            provider: 'indexeddb',
            enabled: true,
            priority: rankOf('indexeddb-local') + 100,
            totalBytes: est.quota,
            usedBytes,
            remainingBytes,
            maxSingleObjectBytes: 128 * 1024 * 1024,
            safetyMarginBytes: 8 * 1024 * 1024,
            measurementSource: 'browser-estimate',
          };
        }
      } catch {
        idbQuota = { ...idbQuota, measurementSource: 'unavailable' };
      }
    }
    quotas.push(idbQuota);

    setLiveProviderQuotas(quotas);
    return quotas;
  }, [
    globalDataRef,
    driveAccessToken,
    dropboxAccessToken,
    globalData.dropboxAccessTokenMemo,
    globalData.r2Config,
    setDriveQuota,
    setLiveProviderQuotas,
  ]);

  useEffect(() => {
    if (!isUnlocked) return;
    void refreshProviderQuotas();
  }, [isUnlocked, refreshProviderQuotas]);

  const buildCurrentProviderQuotas = useCallback((): readonly StorageProviderQuota[] => {
    const priorityOrder = globalDataRef.current.cloudProviderPriority ?? DEFAULT_PROVIDER_PRIORITY;
    const rankOf = (provider: StorageProviderId): number => {
      const idx = priorityOrder.indexOf(provider);
      return idx >= 0 ? idx + 1 : 99;
    };
    if (liveProviderQuotas.length > 0) {
      return liveProviderQuotas.map((q) => {
        const mappedId = fromCloudProviderId(q.provider);
        const priority =
          q.provider === 'indexeddb' ? rankOf('indexeddb-local') + 100 : rankOf(mappedId);
        return { ...q, priority };
      });
    }
    return [
      {
        provider: 'google-drive',
        enabled: Boolean(driveAccessToken && driveQuota),
        priority: rankOf('google-drive'),
        ...(driveQuota
          ? {
              totalBytes: driveQuota.limitBytes,
              usedBytes: driveQuota.usageBytes,
              remainingBytes: driveQuota.freeBytes,
              measurementSource: 'live-api' as const,
            }
          : { remainingBytes: 0, measurementSource: 'unavailable' as const }),
        maxSingleObjectBytes: 512 * 1024 * 1024,
        safetyMarginBytes: 32 * 1024 * 1024,
      },
      {
        provider: 'dropbox',
        enabled: false,
        priority: rankOf('dropbox'),
        remainingBytes: 0,
        maxSingleObjectBytes: 150 * 1024 * 1024,
        safetyMarginBytes: 16 * 1024 * 1024,
        measurementSource: 'unavailable',
      },
      {
        provider: 'cloudflare-r2',
        enabled: false,
        priority: rankOf('r2-s3'),
        remainingBytes: 0,
        maxSingleObjectBytes: 512 * 1024 * 1024,
        safetyMarginBytes: 32 * 1024 * 1024,
        measurementSource: 'unavailable',
      },
      {
        provider: 'indexeddb',
        enabled: true,
        priority: rankOf('indexeddb-local') + 100,
        totalBytes: LOCAL_IDB_FALLBACK_CAP_BYTES,
        usedBytes: 0,
        remainingBytes: LOCAL_IDB_FALLBACK_CAP_BYTES,
        maxSingleObjectBytes: 128 * 1024 * 1024,
        safetyMarginBytes: 8 * 1024 * 1024,
        measurementSource: 'configured-cap',
      },
    ];
  }, [globalDataRef, liveProviderQuotas, driveAccessToken, driveQuota]);

  const uploadEncryptedBlobToCloud = useCallback(
    async (
      provider: StorageProviderId,
      blobKey: string,
      envelope: CascadeEnvelope,
    ): Promise<Result<{ readonly cloudFileRef: string }>> => {
      if (provider === 'indexeddb-local') {
        await indexedDbVaultStore.set('blobs', blobKey, envelope);
        return { ok: true, value: { cloudFileRef: blobKey } };
      }
      const encodedBytes = new TextEncoder().encode(JSON.stringify(envelope));
      if (provider === 'google-drive') {
        if (!driveAccessToken) {
          return {
            ok: false,
            error: { code: 'CRYPTO_AUTH_FAILED', message: 'Google Drive トークンがありません。' },
          };
        }
        const up = await b03DriveClient.uploadEncryptedFile({
          accessToken: driveAccessToken,
          fileName: `${blobKey}.shokoban-blob.json`,
          encryptedBytes: encodedBytes,
        });
        if (!up.ok) return toStoreResult(up);
        return { ok: true, value: { cloudFileRef: up.value.fileId } };
      }
      if (provider === 'dropbox') {
        const token = dropboxAccessToken ?? globalDataRef.current.dropboxAccessTokenMemo ?? '';
        if (!token) {
          return {
            ok: false,
            error: { code: 'CRYPTO_AUTH_FAILED', message: 'Dropbox トークンがありません。' },
          };
        }
        const path = `/blobs/${blobKey}.shokoban-blob.json`;
        const up = await b04DropboxClient.uploadEncryptedFile({
          accessToken: token,
          appFolderPath: path,
          encryptedBytes: encodedBytes,
        });
        if (!up.ok) return toStoreResult(up);
        return { ok: true, value: { cloudFileRef: up.value.pathLower || path } };
      }
      const r2Cfg = globalDataRef.current.r2Config;
      if (!r2Cfg) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Cloudflare R2 設定が未登録です。' },
        };
      }
      const objectKey = `blobs/${blobKey}.shokoban-blob.json`;
      const up = await b05R2Client.putEncryptedObject({
        config: toR2ConnectionConfig(r2Cfg),
        objectKey,
        encryptedBytes: encodedBytes,
        signingDateIso: new Date().toISOString(),
      });
      if (!up.ok) return toStoreResult(up);
      return { ok: true, value: { cloudFileRef: up.value.objectKey } };
    },
    [driveAccessToken, dropboxAccessToken, globalDataRef],
  );

  const downloadEncryptedBlobFromCloud = useCallback(
    async (provider: StorageProviderId, cloudFileRef: string): Promise<Result<CascadeEnvelope>> => {
      let bytes: Uint8Array | null = null;
      if (provider === 'google-drive') {
        if (!driveAccessToken) {
          return {
            ok: false,
            error: {
              code: 'CRYPTO_AUTH_FAILED',
              message: 'Google Drive からの取得にはアクセストークンが必要です。',
            },
          };
        }
        const dl = await b03DriveClient.downloadEncryptedFile(driveAccessToken, cloudFileRef);
        if (!dl.ok) return toStoreResult(dl);
        bytes = dl.value.bytes;
      } else if (provider === 'dropbox') {
        const token = dropboxAccessToken ?? globalDataRef.current.dropboxAccessTokenMemo ?? '';
        if (!token) {
          return {
            ok: false,
            error: {
              code: 'CRYPTO_AUTH_FAILED',
              message: 'Dropbox からの取得にはアクセストークンが必要です。',
            },
          };
        }
        const dl = await b04DropboxClient.downloadEncryptedFile(token, cloudFileRef);
        if (!dl.ok) return toStoreResult(dl);
        bytes = dl.value.bytes;
      } else if (provider === 'r2-s3') {
        const r2Cfg = globalDataRef.current.r2Config;
        if (!r2Cfg) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: 'Cloudflare R2 設定が未登録です。' },
          };
        }
        const dl = await b05R2Client.getEncryptedObject(
          toR2ConnectionConfig(r2Cfg),
          cloudFileRef,
          new Date().toISOString(),
        );
        if (!dl.ok) return toStoreResult(dl);
        bytes = dl.value.bytes;
      }
      if (!bytes) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '未対応のクラウドプロバイダです。' },
        };
      }
      try {
        const parsed = JSON.parse(new TextDecoder().decode(bytes)) as CascadeEnvelope;
        if (!parsed?.ciphertextBase64 || !parsed?.aadCanonical) {
          return {
            ok: false,
            error: {
              code: 'PARSE_FAILED',
              message: 'クラウド上の暗号化エンベロープ形式が不正です。',
            },
          };
        }
        return { ok: true, value: parsed };
      } catch {
        return {
          ok: false,
          error: { code: 'PARSE_FAILED', message: 'クラウドバイナリの解析に失敗しました。' },
        };
      }
    },
    [driveAccessToken, dropboxAccessToken, globalDataRef],
  );

  const getBackupBundlePreview = useCallback((): VaultBackupBundlePreview => {
    return vaultBackupSerializer.computeBackupBundlePreview({
      globalPayload: globalDataRef.current,
      cases: casesRef.current,
    });
  }, [globalDataRef, casesRef]);

  const buildFullEncryptedBackupPayload = useCallback(async (): Promise<
    Result<{
      readonly bundle: CanonicalVaultBackupBundle<VaultKeyHeader>;
      readonly missingBlobKeys: readonly string[];
    }>
  > => {
    if (!header) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: '金庫ヘッダーがありません。' } };
    }
    const globalEnvRes = await indexedDbVaultStore.get<CascadeEnvelope>('kv', IDB_KEY_GLOBAL);
    if (!globalEnvRes.ok || !globalEnvRes.value) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '暗号化済み共通データが見つかりません。' },
      };
    }
    const encryptedCases: Record<string, CascadeEnvelope> = {};
    for (const cid of Object.keys(header.wrappedCaseKeysByMvk)) {
      const envRes = await indexedDbVaultStore.get<CascadeEnvelope>(
        'kv',
        `${IDB_KEY_CASE_PREFIX}${cid}`,
      );
      if (envRes.ok && envRes.value) encryptedCases[cid] = envRes.value;
    }
    const blobKeysRes = await indexedDbVaultStore.listKeys('blobs');
    if (!blobKeysRes.ok) {
      return blobKeysRes;
    }
    const encryptedBlobs: Record<string, CascadeEnvelope> = {};
    for (const blobKey of blobKeysRes.value) {
      const blobRes = await indexedDbVaultStore.get<CascadeEnvelope>('blobs', blobKey);
      if (!blobRes.ok) {
        return blobRes;
      }
      if (blobRes.value) {
        encryptedBlobs[blobKey] = blobRes.value;
      }
    }

    // Pre-fetch any cloud-offloaded blobs that are not currently cached in local IndexedDB
    const referencedBlobKeys = vaultBackupSerializer.collectReferencedBlobKeysFromVault({
      globalPayload: globalDataRef.current,
      cases: casesRef.current,
    });
    const evidenceByBlobKey = new Map<string, EvidenceRecord>();
    for (const ev of globalDataRef.current.evidences ?? []) {
      if (ev.storageBlobKey) evidenceByBlobKey.set(ev.storageBlobKey, ev);
    }
    for (const c of casesRef.current) {
      for (const ev of c.evidences) {
        if (ev.storageBlobKey) evidenceByBlobKey.set(ev.storageBlobKey, ev);
      }
    }

    const missingBlobKeys: string[] = [];
    for (const blobKey of referencedBlobKeys) {
      if (Object.hasOwn(encryptedBlobs, blobKey)) continue;
      const ev = evidenceByBlobKey.get(blobKey);
      if (ev?.cloudFileRef && ev.storageProvider && ev.storageProvider !== 'indexeddb-local') {
        const remoteRes = await downloadEncryptedBlobFromCloud(ev.storageProvider, ev.cloudFileRef);
        if (remoteRes.ok && remoteRes.value) {
          encryptedBlobs[blobKey] = remoteRes.value;
          continue;
        }
      }
      missingBlobKeys.push(blobKey);
    }

    const assembled = vaultBackupSerializer.assembleCanonicalBundle({
      header,
      encryptedGlobal: globalEnvRes.value,
      encryptedCases,
      encryptedBlobs,
      exportedAtIso: new Date().toISOString(),
    });
    if (!assembled.ok) {
      return assembled;
    }
    return {
      ok: true,
      value: {
        bundle: assembled.value,
        missingBlobKeys,
      },
    };
  }, [header, globalDataRef, casesRef, downloadEncryptedBlobFromCloud]);

  const exportFullEncryptedBackup = useCallback(
    async (passphrase: string): Promise<Result<VaultBackupExportResult>> => {
      if (!header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '金庫が初期化されていません。' },
        };
      }
      if (!passphrase || passphrase.length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'バックアップ暗号化に使用するマスターパスフレーズを入力してください。',
          },
        };
      }
      return runTrackedTask(
        '暗号化済み完全バックアップ（.shokoban-vault）を生成中',
        async (setPct) => {
          // Verify master passphrase before exporting
          const { result: kekRes } = await defaultCryptoWorkerClient.deriveKekAsync(
            passphrase,
            header.argon2Params,
          );
          if (!kekRes.ok) return kekRes;
          const unlockedCheck = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(
            header,
            kekRes.value,
          );
          zeroizeBytes(kekRes.value);
          if (!unlockedCheck.ok) {
            return {
              ok: false,
              error: {
                code: 'CRYPTO_AUTH_FAILED',
                message: 'マスターパスフレーズが一致しません。',
              },
            };
          }
          zeroizeBytes(unlockedCheck.value.mvk);
          zeroizeBytes(unlockedCheck.value.glk);
          for (const ck of unlockedCheck.value.caseKeys.values()) {
            zeroizeBytes(ck);
          }

          setPct(25);
          const built = await buildFullEncryptedBackupPayload();
          if (!built.ok) return built;
          setPct(55);

          const codec = createVaultContainerCompatibilityCodec({
            cryptoWorker: b01BackupCryptoWorker,
          });
          const encodedRes = await codec.encodeContainer({
            bundle: built.value.bundle as unknown as CanonicalVaultBackupBundle,
            passphrase,
            outerArgon2Params: {
              memoryKiB: header.argon2Params.memoryKiB,
              iterations: header.argon2Params.iterations,
              parallelism: header.argon2Params.parallelism,
            },
          });
          if (!encodedRes.ok) {
            return toStoreResult(encodedRes);
          }

          setPct(85);
          const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
          const fileName = `shokoban_backup_${ymd}.shokoban-vault`;
          triggerBrowserDownload(encodedRes.value.bytes, fileName, 'application/octet-stream');
          setPct(100);
          return {
            ok: true,
            value: {
              fileName,
              containerBytes: encodedRes.value.bytes,
              formatVersion: encodedRes.value.formatVersion,
              caseCount: Object.keys(built.value.bundle.encryptedCases).length,
              blobCount: encodedRes.value.bundledBlobCount,
              missingBlobKeys: built.value.missingBlobKeys,
              totalBytes: encodedRes.value.totalBytes,
              compatibilityWarnings: encodedRes.value.compatibilityWarnings,
            },
          };
        },
      );
    },
    [header, buildFullEncryptedBackupPayload, runTrackedTask],
  );

  const importFullEncryptedBackup = useCallback(
    async (
      containerBytes: Uint8Array,
      passphrase: string,
    ): Promise<Result<VaultBackupImportResult>> => {
      if (!(containerBytes instanceof Uint8Array) || containerBytes.byteLength === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '復元対象の .shokoban-vault ファイルを選択してください。',
          },
        };
      }
      if (!passphrase || passphrase.length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '復号に使用するマスターパスフレーズを入力してください。',
          },
        };
      }
      return runTrackedTask(
        '暗号化バックアップ（.shokoban-vault）を検証・復元中',
        async (setPct) => {
          const codec = createVaultContainerCompatibilityCodec({
            cryptoWorker: b01BackupCryptoWorker,
          });
          // Authenticate-then-Write Step 1: full outer MAC + inner SHA-256 verification BEFORE touching IndexedDB
          const decodedRes = await codec.decodeContainer({ containerBytes, passphrase });
          if (!decodedRes.ok) {
            return toStoreResult(decodedRes);
          }
          setPct(35);

          const validated = vaultBackupSerializer.validateCanonicalBundle(decodedRes.value.bundle);
          if (!validated.ok) return validated;

          // Authenticate-then-Write Step 2: verify inner MVK derivation BEFORE writing anything
          const { result: kekRes } = await defaultCryptoWorkerClient.deriveKekAsync(
            passphrase,
            validated.value.header.argon2Params,
          );
          if (!kekRes.ok) return kekRes;
          const unlockedMat = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(
            validated.value.header,
            kekRes.value,
          );
          zeroizeBytes(kekRes.value);
          if (!unlockedMat.ok) {
            return {
              ok: false,
              error: {
                code: 'CRYPTO_AUTH_FAILED',
                message: 'バックアップの復号パスフレーズが一致しません。',
              },
            };
          }
          setPct(60);

          // Authenticate-then-Purge-then-Write Step 3 (REQ-138):
          // Wipe all existing local vault data ONLY AFTER full outer MAC & inner MVK verification succeeded.
          const primaryClear = await indexedDbVaultStore.clearAll();
          if (!primaryClear.ok) {
            vaultKeyLifecycleService.zeroizeKeyMaterial(unlockedMat.value);
            return primaryClear;
          }
          await defaultB02IndexedDbVaultStore.clearAllLocalData();
          localCipherTagRef.current.clear();
          baseSyncedMetaRef.current.clear();
          offlineSyncQueueRef.current = [];
          setOfflineSyncQueue([]);
          setSyncConflicts([]);
          setPct(65);

          // Step 4: persist verified header, chunks, and blobs into the clean store
          await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, validated.value.header);
          await indexedDbVaultStore.set('kv', IDB_KEY_GLOBAL, validated.value.encryptedGlobal);
          const caseEntries = Object.entries(validated.value.encryptedCases);
          for (const [cid, env] of caseEntries) {
            await indexedDbVaultStore.set('kv', `${IDB_KEY_CASE_PREFIX}${cid}`, env);
          }
          const blobEntries = Object.entries(validated.value.encryptedBlobs);
          for (const [blobKey, env] of blobEntries) {
            await indexedDbVaultStore.set('blobs', blobKey, env);
          }
          headerRef.current = validated.value.header;
          setHeader(validated.value.header);
          setHasExistingVault(true);
          setPct(80);

          const loaded = await decryptAndLoadVaultRef.current(
            unlockedMat.value,
            validated.value.header,
          );
          if (!loaded.ok) return loaded;
          setPct(100);
          return {
            ok: true,
            value: {
              detectedFormatVersion: decodedRes.value.detectedFormatVersion,
              restoredCaseCount: caseEntries.length,
              restoredBlobCount: blobEntries.length,
            },
          };
        },
      );
    },
    [
      decryptAndLoadVaultRef,
      runTrackedTask,
      setHeader,
      setHasExistingVault,
      headerRef,
      localCipherTagRef,
      baseSyncedMetaRef,
      offlineSyncQueueRef,
      setOfflineSyncQueue,
      setSyncConflicts,
    ],
  );

  const runIntegrityAudit = useCallback(async (): Promise<IntegrityAuditResult> => {
    if (!header || !activeCase) {
      return {
        checkedAtIso: new Date().toISOString(),
        totalChecked: 0,
        intactCount: 0,
        issues: [],
      };
    }
    const ck = keyRingRef.current.caseKeys.get(activeCase.id);
    return runTrackedTask(
      '原本証跡のSHA-256 / SHA-512 二重ハッシュ一括再検証を実行中',
      async (setPct) => {
        const targetEvidences = activeCase.evidences.filter((e) => !e.softDeleted);
        const issues: { evidenceId: string; title: string; reason: string }[] = [];
        const passedIds: string[] = [];
        let intactCount = 0;

        for (let i = 0; i < targetEvidences.length; i++) {
          const ev = targetEvidences[i];
          setPct(
            ((i + 1) / Math.max(1, targetEvidences.length)) * 90,
            i + 1,
            targetEvidences.length,
          );
          if (!ev.storageBlobKey || !ck) {
            issues.push({
              evidenceId: ev.id,
              title: ev.title,
              reason: 'ローカル暗号化バイナリが見つかりません。',
            });
            continue;
          }
          const envRes = await indexedDbVaultStore.get<CascadeEnvelope>('blobs', ev.storageBlobKey);
          if (!envRes.ok || !envRes.value) {
            issues.push({
              evidenceId: ev.id,
              title: ev.title,
              reason: 'IndexedDB内の原本バイナリが欠損しています。',
            });
            continue;
          }
          const dec = decryptCascadeCompat(
            envRes.value,
            ck,
            makeAad(header.tenantUid, 'case', activeCase.id, 'evidence-blob', ev.id, 1),
          );
          if (!dec.ok) {
            issues.push({
              evidenceId: ev.id,
              title: ev.title,
              reason: `復号認証エラー (${dec.error.code})`,
            });
            continue;
          }
          const recomputed = await defaultCryptoWorkerClient.computeDualHashAsync(dec.value);
          if (!recomputed.ok) {
            issues.push({ evidenceId: ev.id, title: ev.title, reason: 'ハッシュ再計算エラー' });
            continue;
          }
          const sha256Match = dualHashDigestEngine.constantTimeEqualHex(
            ev.hashes.sha256,
            recomputed.value.sha256,
          );
          const sha512Match = dualHashDigestEngine.constantTimeEqualHex(
            ev.hashes.sha512,
            recomputed.value.sha512,
          );
          if (!sha256Match || !sha512Match) {
            issues.push({
              evidenceId: ev.id,
              title: ev.title,
              reason: !sha256Match ? 'SHA-256 不一致' : 'SHA-512 不一致',
            });
          } else {
            intactCount += 1;
            passedIds.push(ev.id);
          }
        }

        const checkedAtIso = new Date().toISOString();
        if (passedIds.length > 0) {
          const passedSet = new Set(passedIds);
          await commitActiveCase((c) => ({
            ...c,
            evidences: c.evidences.map((ev) =>
              passedSet.has(ev.id) ? { ...ev, lastVerifiedAtIso: checkedAtIso } : ev,
            ),
          }));
        }

        setPct(100);
        return {
          checkedAtIso,
          totalChecked: targetEvidences.length,
          intactCount,
          issues,
        };
      },
    );
  }, [header, activeCase, keyRingRef, runTrackedTask, commitActiveCase]);

  const syncEncryptedBackupToGoogleDrive = useCallback(async (): Promise<
    Result<{ fileId: string }>
  > => {
    if (!driveAccessToken) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Google Drive連携トークンがありません。先にGoogle連携してください。',
        },
      };
    }
    return runTrackedTask(
      '暗号化済み金庫バックアップをGoogle Drive（drive.file）へ送信中',
      async (setPct) => {
        const built = await buildFullEncryptedBackupPayload();
        if (!built.ok) return built;
        setPct(45);
        const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const res = await defaultGoogleDriveClient.uploadEncryptedPayload(
          driveAccessToken,
          `shokoban_e2ee_backup_${ymd}.json`,
          JSON.stringify(built.value.bundle),
        );
        setPct(100);
        if (res.ok) {
          setNoticeBanner({
            tone: 'info',
            message: `Google Drive（drive.file専用領域）へ暗号化バックアップを保存しました（ID: ${res.value.fileId}）。`,
          });
        }
        return res;
      },
    );
  }, [driveAccessToken, buildFullEncryptedBackupPayload, runTrackedTask, setNoticeBanner]);

  const syncEncryptedBackupToDropbox = useCallback(
    async (accessToken: string): Promise<Result<{ pathDisplay: string }>> => {
      return runTrackedTask(
        '暗号化済み金庫バックアップをDropbox App Folderへ送信中',
        async (setPct) => {
          const built = await buildFullEncryptedBackupPayload();
          if (!built.ok) return built;
          setPct(45);
          const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
          const res = await defaultDropboxClient.uploadEncryptedPayload(
            accessToken,
            `/shokoban_e2ee_backup_${ymd}.json`,
            JSON.stringify(built.value.bundle),
          );
          setPct(100);
          if (res.ok) {
            setNoticeBanner({
              tone: 'info',
              message: `Dropbox App Folder（${res.value.pathDisplay}）へ暗号化バックアップを保存しました。`,
            });
          }
          return res;
        },
      );
    },
    [buildFullEncryptedBackupPayload, runTrackedTask, setNoticeBanner],
  );

  const syncEncryptedBackupToR2 = useCallback(
    async (cfg: R2Config): Promise<Result<{ etag: string }>> => {
      return runTrackedTask(
        '暗号化済み金庫バックアップをCloudflare R2 / S3（SigV4）へ送信中',
        async (setPct) => {
          const built = await buildFullEncryptedBackupPayload();
          if (!built.ok) return built;
          setPct(45);
          const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
          const bytes = new TextEncoder().encode(JSON.stringify(built.value.bundle));
          const res = await defaultR2SigV4Client.putEncryptedObject(
            cfg,
            `backups/shokoban_e2ee_${ymd}.json`,
            bytes,
          );
          setPct(100);
          if (res.ok) {
            setNoticeBanner({
              tone: 'info',
              message: 'Cloudflare R2 / S3 へ暗号化バックアップを直接PUT保存しました。',
            });
          }
          return res;
        },
      );
    },
    [buildFullEncryptedBackupPayload, runTrackedTask, setNoticeBanner],
  );

  const startGoogleDriveByoOAuth = useCallback(
    async (clientId: string): Promise<Result<ByoOAuthPendingSession>> => {
      const state = buildRandomUrlSafeString(18);
      const redirectUri = getOAuthRedirectUri();
      const urlRes = b03DriveClient.buildByoOAuthAuthorizeUrl({
        clientId,
        redirectUri,
        state,
      });
      if (!urlRes.ok) return toStoreResult(urlRes);
      try {
        window.sessionStorage.setItem(SS_DRIVE_OAUTH_STATE, state);
      } catch {
        const sessionStorageSkipped = true;
        void sessionStorageSkipped;
      }
      const session: ByoOAuthPendingSession = {
        provider: 'google-drive',
        authorizeUrl: urlRes.value,
        state,
        redirectUri,
        clientId: clientId.trim(),
      };
      setByoOAuthPending(session);
      if (isUnlocked && header) {
        await commitGlobalData((g) => ({ ...g, googleDriveByoClientId: clientId.trim() }));
      }
      return { ok: true, value: session };
    },
    [isUnlocked, header, commitGlobalData, setByoOAuthPending],
  );

  const setManualDriveAccessToken = useCallback(
    (token: string) => {
      const trimmed = token.trim();
      setDriveAccessToken(trimmed || null);
      if (trimmed) {
        void defaultGoogleDriveClient.getQuota(trimmed).then((q) => {
          if (q.ok) setDriveQuota(q.value);
        });
        setNoticeBanner({
          tone: 'info',
          message: 'Google Drive アクセストークンをメモリ上に設定しました（ディスク保存なし）。',
        });
      } else {
        setDriveQuota(null);
      }
    },
    [setDriveAccessToken, setDriveQuota, setNoticeBanner],
  );

  const startDropboxPkceOAuth = useCallback(
    async (clientId: string): Promise<Result<ByoOAuthPendingSession>> => {
      const codeVerifier = buildRandomUrlSafeString(48);
      const state = buildRandomUrlSafeString(18);
      const redirectUri = getOAuthRedirectUri();
      const urlRes = await b04DropboxClient.buildPkceAuthorizeUrl({
        clientId,
        redirectUri,
        codeVerifier,
        state,
      });
      if (!urlRes.ok) return toStoreResult(urlRes);
      try {
        window.sessionStorage.setItem(SS_DROPBOX_PKCE_STATE, state);
        window.sessionStorage.setItem(SS_DROPBOX_PKCE_VERIFIER, codeVerifier);
        window.sessionStorage.setItem(SS_DROPBOX_PKCE_CLIENT_ID, clientId.trim());
        window.sessionStorage.setItem(SS_DROPBOX_PKCE_REDIRECT, redirectUri);
      } catch {
        const sessionStorageSkipped = true;
        void sessionStorageSkipped;
      }
      const session: ByoOAuthPendingSession = {
        provider: 'dropbox',
        authorizeUrl: urlRes.value,
        state,
        redirectUri,
        clientId: clientId.trim(),
        codeVerifier,
      };
      setByoOAuthPending(session);
      if (isUnlocked && header) {
        await commitGlobalData((g) => ({ ...g, dropboxByoClientId: clientId.trim() }));
      }
      return { ok: true, value: session };
    },
    [isUnlocked, header, commitGlobalData, setByoOAuthPending],
  );

  const completeDropboxPkceExchange = useCallback(
    async (params: {
      clientId: string;
      code: string;
      codeVerifier: string;
      redirectUri?: string;
    }): Promise<Result<{ expiresInSec: number }>> =>
      runTrackedTask('Dropbox PKCE トークンを交換中', async (setPct) => {
        setPct(40);
        const res = await b04DropboxClient.exchangePkceCode({
          clientId: params.clientId,
          redirectUri: params.redirectUri ?? getOAuthRedirectUri(),
          code: params.code,
          codeVerifier: params.codeVerifier,
        });
        if (!res.ok) return toStoreResult(res);
        setDropboxAccessToken(res.value.accessToken);
        setByoOAuthPending(null);
        setNoticeBanner({
          tone: 'info',
          message: 'Dropbox（OAuth 2.0 PKCE）のアクセストークンをメモリ上に取得しました。',
        });
        setPct(100);
        return { ok: true, value: { expiresInSec: res.value.expiresInSec } };
      }),
    [runTrackedTask, setDropboxAccessToken, setByoOAuthPending, setNoticeBanner],
  );

  const setManualDropboxAccessToken = useCallback(
    (token: string) => {
      const trimmed = token.trim();
      setDropboxAccessToken(trimmed || null);
      if (trimmed) {
        setNoticeBanner({
          tone: 'info',
          message: 'Dropbox アクセストークンをメモリ上に設定しました。',
        });
      }
    },
    [setDropboxAccessToken, setNoticeBanner],
  );

  const runCloudEtagSyncCheck = useCallback(async (): Promise<Result<CloudSyncStatusSnapshot>> => {
    const nowIso = new Date().toISOString();
    setCloudSyncStatus((prev) => ({ ...prev, lifecycle: 'syncing', lastErrorMessage: null }));
    const nextEtags: Record<string, string> = { ...cloudSyncStatus.lastRemoteEtags };
    const newConflicts: SyncConflictEntry[] = [];
    let checkedAny = false;
    let lastError: string | null = null;
    const curHeader = headerRef.current;

    const primaryModeB = resolvePrimaryModeBProvider();
    if (curHeader && curHeader.operationMode === 'byo-cloud' && primaryModeB) {
      checkedAny = true;
      type RemoteChunkRef = {
        readonly objectRef: string;
        readonly etag: string;
        readonly modifiedIso: string;
      };
      const remoteChunkIndex = new Map<string, RemoteChunkRef>();

      if (primaryModeB === 'google-drive' && driveAccessToken) {
        const listRes = await b03DriveClient.listAppFiles(driveAccessToken);
        if (listRes.ok) {
          for (const f of listRes.value) {
            if (f.name.startsWith('shokoban_chunk_') && f.name.endsWith('.json')) {
              const slug = f.name.slice('shokoban_chunk_'.length, -'.json'.length);
              remoteChunkIndex.set(slug, {
                objectRef: f.fileId,
                etag: f.etagOrMd5 || f.modifiedTimeIso || f.fileId,
                modifiedIso: f.modifiedTimeIso || nowIso,
              });
            }
          }
        } else {
          lastError = listRes.error.message;
        }
      } else if (primaryModeB === 'dropbox') {
        const token = dropboxAccessToken ?? globalDataRef.current.dropboxAccessTokenMemo ?? '';
        if (token) {
          const listRes = await b04DropboxClient.listFolderFiles(token, '/chunks');
          if (listRes.ok) {
            for (const f of listRes.value) {
              const base = f.pathLower.split('/').pop() ?? '';
              if (base.startsWith('shokoban_chunk_') && base.endsWith('.json')) {
                const slug = base.slice('shokoban_chunk_'.length, -'.json'.length);
                remoteChunkIndex.set(slug, {
                  objectRef: f.pathLower,
                  etag: f.rev || f.serverModifiedIso,
                  modifiedIso: f.serverModifiedIso || nowIso,
                });
              }
            }
          } else if (listRes.error.code !== 'NOT_FOUND') {
            lastError = listRes.error.message;
          }
        }
      } else if (primaryModeB === 'r2-s3' && globalDataRef.current.r2Config) {
        const listRes = await b05R2Client.listObjects(
          toR2ConnectionConfig(globalDataRef.current.r2Config),
          'chunks/',
          nowIso,
        );
        if (listRes.ok) {
          for (const obj of listRes.value) {
            const base = obj.objectKey.split('/').pop() ?? '';
            if (base.startsWith('shokoban_chunk_') && base.endsWith('.json')) {
              const slug = base.slice('shokoban_chunk_'.length, -'.json'.length);
              remoteChunkIndex.set(slug, {
                objectRef: obj.objectKey,
                etag: obj.etag,
                modifiedIso: obj.lastModifiedIso ?? nowIso,
              });
            }
          }
        } else {
          lastError = listRes.error.message;
        }
      }

      const downloadModeBChunk = async (
        objectRef: string,
      ): Promise<ModeBRemoteChunkWrapper | null> => {
        if (primaryModeB === 'google-drive' && driveAccessToken) {
          const dl = await b03DriveClient.downloadEncryptedFile(driveAccessToken, objectRef);
          return dl.ok ? parseModeBRemoteChunkWrapper(dl.value.bytes) : null;
        }
        if (primaryModeB === 'dropbox') {
          const token = dropboxAccessToken ?? globalDataRef.current.dropboxAccessTokenMemo ?? '';
          if (!token) return null;
          const dl = await b04DropboxClient.downloadEncryptedFile(token, objectRef);
          return dl.ok ? parseModeBRemoteChunkWrapper(dl.value.bytes) : null;
        }
        if (primaryModeB === 'r2-s3' && globalDataRef.current.r2Config) {
          const dl = await b05R2Client.getEncryptedObject(
            toR2ConnectionConfig(globalDataRef.current.r2Config),
            objectRef,
            nowIso,
          );
          return dl.ok ? parseModeBRemoteChunkWrapper(dl.value.bytes) : null;
        }
        return null;
      };

      // REQ-139: Reconcile GLK-encrypted vault-config key header BEFORE syncing data chunks
      const remoteVaultConfigRef = remoteChunkIndex.get(VAULT_CONFIG_CHUNK_ID);
      if (remoteVaultConfigRef) {
        nextEtags[`chunk:${VAULT_CONFIG_CHUNK_ID}`] = remoteVaultConfigRef.etag;
        const remoteConfigWrapper = await downloadModeBChunk(remoteVaultConfigRef.objectRef);
        if (remoteConfigWrapper) {
          const rec = await reconcileRemoteVaultKeyHeaderEnvelope(
            remoteConfigWrapper.envelope,
            remoteConfigWrapper.revision,
          );
          if (rec.relockedForCredentialChange) {
            const relockedSnapshot: CloudSyncStatusSnapshot = {
              lifecycle: 'idle',
              lastSyncedAtIso: nowIso,
              activeFirestoreLiveSync: false,
              activeEtagPolling: Boolean(globalDataRef.current.autoEtagSyncEnabled),
              lastRemoteEtags: nextEtags,
              lastErrorMessage: null,
            };
            setCloudSyncStatus(relockedSnapshot);
            return { ok: true, value: relockedSnapshot };
          }
        }
      } else {
        await pushEncryptedVaultKeyHeader('vault-init', curHeader);
      }

      const targets: {
        readonly slug: string;
        readonly scope: DataScope;
        readonly caseId: string;
        readonly chunkId: string;
        readonly chunkKey: string;
        readonly idbKey: string;
        readonly localRevision: number;
        readonly label: string;
      }[] = [
        {
          slug: 'global_main',
          scope: 'global',
          caseId: 'GLOBAL',
          chunkId: 'global_main',
          chunkKey: 'global_main',
          idbKey: IDB_KEY_GLOBAL,
          localRevision: globalDataRef.current.revision,
          label: '共通マスタ',
        },
        ...casesRef.current.map((c) => ({
          slug: `case_${c.id}`,
          scope: 'case' as const,
          caseId: c.id,
          chunkId: 'case_main',
          chunkKey: `case:${c.id}:case_main`,
          idbKey: `${IDB_KEY_CASE_PREFIX}${c.id}`,
          localRevision: c.revision,
          label: `事案「${c.title}」`,
        })),
      ];

      for (const target of targets) {
        const localEnvRes = await indexedDbVaultStore.get<CascadeEnvelope>('kv', target.idbKey);
        const localEnv = localEnvRes.ok ? localEnvRes.value : undefined;
        const remoteRef = remoteChunkIndex.get(target.slug);

        if (!remoteRef && localEnv) {
          const pushed = await pushEncryptedChunkToModeBCloud({
            scope: target.scope,
            caseId: target.caseId,
            chunkId: target.chunkId,
            revision: target.localRevision,
            envelope: localEnv,
          });
          if (pushed.ok) {
            const tag = localEnv.ciphertextBase64.slice(0, 32);
            localCipherTagRef.current.set(target.chunkKey, tag);
            baseSyncedMetaRef.current.set(target.chunkKey, {
              revision: target.localRevision,
              etagOrHash: tag,
              updatedAtIso: nowIso,
            });
            nextEtags[`chunk:${target.chunkKey}`] = pushed.value.etag;
          } else {
            lastError = pushed.error.message;
          }
          continue;
        }

        if (!remoteRef) continue;
        nextEtags[`chunk:${target.chunkKey}`] = remoteRef.etag;
        const remoteWrapper = await downloadModeBChunk(remoteRef.objectRef);
        if (!remoteWrapper) continue;

        const remoteEnv = remoteWrapper.envelope;
        const remoteTag = remoteEnv.ciphertextBase64.slice(0, 32);
        const localTag =
          localEnv?.ciphertextBase64.slice(0, 32) ??
          localCipherTagRef.current.get(target.chunkKey) ??
          remoteTag;
        const baseMeta = baseSyncedMetaRef.current.get(target.chunkKey) ?? null;

        const planRes = syncConflictResolver.evaluateSyncState({
          baseSyncedMeta: baseMeta ? { chunkId: target.chunkKey, ...baseMeta } : null,
          localMeta: {
            chunkId: target.chunkKey,
            revision: target.localRevision,
            etagOrHash: localTag,
            updatedAtIso: nowIso,
          },
          remoteMeta: {
            chunkId: target.chunkKey,
            revision: remoteWrapper.revision,
            etagOrHash: remoteTag,
            updatedAtIso: remoteWrapper.updatedAtIso || remoteRef.modifiedIso,
          },
          detectedAtIso: nowIso,
        });

        if (!planRes.ok || planRes.value.action === 'no-op-identical') {
          baseSyncedMetaRef.current.set(target.chunkKey, {
            revision: remoteWrapper.revision,
            etagOrHash: remoteTag,
            updatedAtIso: nowIso,
          });
          continue;
        }

        if (planRes.value.action === 'fast-forward-push-local' && localEnv) {
          const pushed = await pushEncryptedChunkToModeBCloud({
            scope: target.scope,
            caseId: target.caseId,
            chunkId: target.chunkId,
            revision: target.localRevision,
            envelope: localEnv,
          });
          if (pushed.ok) {
            baseSyncedMetaRef.current.set(target.chunkKey, {
              revision: target.localRevision,
              etagOrHash: localTag,
              updatedAtIso: nowIso,
            });
            nextEtags[`chunk:${target.chunkKey}`] = pushed.value.etag;
          } else {
            lastError = pushed.error.message;
          }
          continue;
        }

        if (
          planRes.value.action === 'fast-forward-pull-remote' ||
          (baseMeta === null && remoteWrapper.revision > target.localRevision)
        ) {
          if (target.scope === 'global' && keyRingRef.current.glk) {
            const dec = await defaultCryptoWorkerClient.decryptJsonAsync<GlobalVaultPayload>(
              remoteEnv,
              keyRingRef.current.glk,
              makeAad(
                curHeader.tenantUid,
                'global',
                'GLOBAL',
                'global-masters',
                'global_main',
                remoteWrapper.revision,
              ),
            );
            if (dec.ok) {
              await indexedDbVaultStore.set('kv', IDB_KEY_GLOBAL, remoteEnv);
              localCipherTagRef.current.set(target.chunkKey, remoteTag);
              baseSyncedMetaRef.current.set(target.chunkKey, {
                revision: remoteWrapper.revision,
                etagOrHash: remoteTag,
                updatedAtIso: nowIso,
              });
              setGlobalData(dec.value);
            }
          } else if (target.scope === 'case') {
            const ck = keyRingRef.current.caseKeys.get(target.caseId);
            if (ck) {
              const dec = await defaultCryptoWorkerClient.decryptJsonAsync<CaseRecord>(
                remoteEnv,
                ck,
                makeAad(
                  curHeader.tenantUid,
                  'case',
                  target.caseId,
                  'case-chunk',
                  target.caseId,
                  remoteWrapper.revision,
                ),
              );
              if (dec.ok) {
                await indexedDbVaultStore.set('kv', target.idbKey, remoteEnv);
                localCipherTagRef.current.set(target.chunkKey, remoteTag);
                baseSyncedMetaRef.current.set(target.chunkKey, {
                  revision: remoteWrapper.revision,
                  etagOrHash: remoteTag,
                  updatedAtIso: nowIso,
                });
                setCases((prev) => prev.map((c) => (c.id === target.caseId ? dec.value : c)));
              }
            }
          }
          continue;
        }

        if (planRes.value.action === 'conflict-preserve-both') {
          const backupId =
            planRes.value.conflictBackupChunkId ?? `${target.chunkKey}__conflict_${Date.now()}`;
          await indexedDbVaultStore.set('kv', backupId, remoteEnv);
          const alreadyTracked = syncConflicts.some(
            (c) =>
              !c.resolved &&
              c.chunkId === target.chunkKey &&
              c.remoteRevision === remoteWrapper.revision,
          );
          if (!alreadyTracked) {
            newConflicts.push({
              id: `conf_modeb_${target.slug}_${remoteWrapper.revision}_${Date.now()}`,
              scope: target.scope,
              caseId: target.caseId,
              chunkId: target.chunkKey,
              localRevision: target.localRevision,
              remoteRevision: remoteWrapper.revision,
              detectedAtIso: nowIso,
              conflictBackupChunkId: backupId,
              summary: `${target.label}（ローカル rev ${target.localRevision} vs ${primaryModeB} rev ${remoteWrapper.revision}）の同時更新を検知しました。双方を非破壊保全しています。`,
              resolved: false,
              remoteEnvelope: remoteEnv,
              provider: primaryModeB,
              remoteObjectRef: remoteRef.objectRef,
            });
          }
        }
      }
    }

    if (driveAccessToken) {
      checkedAny = true;
      const listRes = await b03DriveClient.listAppFiles(driveAccessToken);
      if (listRes.ok) {
        for (const f of listRes.value) {
          if (!f.name.startsWith('shokoban_e2ee_backup_')) continue;
          const prevEtag = cloudSyncStatus.lastRemoteEtags[`drive:${f.fileId}`];
          const remoteEtag = f.etagOrMd5 || f.modifiedTimeIso || f.fileId;
          nextEtags[`drive:${f.fileId}`] = remoteEtag;
          if (prevEtag && prevEtag !== remoteEtag) {
            nextEtags[`drive_changed:${f.fileId}`] = nowIso;
          }
        }
      } else {
        lastError = listRes.error.message;
      }
    }

    const dbxToken = dropboxAccessToken ?? globalDataRef.current.dropboxAccessTokenMemo ?? '';
    if (dbxToken) {
      checkedAny = true;
      const listRes = await b04DropboxClient.listFolderFiles(dbxToken, '');
      if (listRes.ok) {
        for (const f of listRes.value) {
          if (!f.pathLower.includes('shokoban_e2ee_backup_')) continue;
          const key = `dropbox:${f.pathLower}`;
          nextEtags[key] = f.rev || f.serverModifiedIso;
        }
      } else if (listRes.error.code !== 'NOT_FOUND') {
        lastError = listRes.error.message;
      }
    }

    if (globalDataRef.current.r2Config?.endpointUrl) {
      checkedAny = true;
      const r2Check = await b05R2Client.checkCorsReachability(
        toR2ConnectionConfig(globalDataRef.current.r2Config),
        nowIso,
      );
      if (r2Check.ok) {
        nextEtags['r2:health'] = r2Check.value.reachable ? 'reachable' : 'unreachable';
      } else {
        lastError = r2Check.error.message;
      }
    }

    if (newConflicts.length > 0) {
      setSyncConflicts((prev) => [...prev, ...newConflicts]);
    }
    const hasPendingConflicts = newConflicts.length > 0 || syncConflicts.some((c) => !c.resolved);
    const snapshot: CloudSyncStatusSnapshot = {
      lifecycle: hasPendingConflicts ? 'conflict-pending' : lastError ? 'error' : 'idle',
      lastSyncedAtIso: checkedAny ? nowIso : cloudSyncStatus.lastSyncedAtIso,
      activeFirestoreLiveSync: cloudSyncStatus.activeFirestoreLiveSync,
      activeEtagPolling: Boolean(
        headerRef.current?.operationMode === 'byo-cloud' &&
          globalDataRef.current.autoEtagSyncEnabled,
      ),
      lastRemoteEtags: nextEtags,
      lastErrorMessage: lastError,
      isOnline,
      pendingOfflineQueueCount: offlineSyncQueueRef.current.length,
    };
    setCloudSyncStatus(snapshot);
    return { ok: true, value: snapshot };
  }, [
    headerRef,
    globalDataRef,
    casesRef,
    keyRingRef,
    localCipherTagRef,
    baseSyncedMetaRef,
    offlineSyncQueueRef,
    driveAccessToken,
    dropboxAccessToken,
    cloudSyncStatus,
    syncConflicts,
    isOnline,
    resolvePrimaryModeBProvider,
    pushEncryptedChunkToModeBCloud,
    setCloudSyncStatus,
    setGlobalData,
    setCases,
    setSyncConflicts,
    pushEncryptedVaultKeyHeader,
    reconcileRemoteVaultKeyHeaderEnvelope,
  ]);

  // Mode C-1 / C-2 Firestore onSnapshot live bidirectional subscription via B-06
  useEffect(() => {
    const isFirebaseMode =
      header?.operationMode === 'byo-firebase' || header?.operationMode === 'owner-firebase';
    if (!isUnlocked || !header || !firebaseUser || !isFirebaseMode) {
      setCloudSyncStatus((prev) =>
        prev.activeFirestoreLiveSync ? { ...prev, activeFirestoreLiveSync: false } : prev,
      );
      return;
    }

    let disposed = false;
    setCloudSyncStatus((prev) => ({ ...prev, activeFirestoreLiveSync: true }));
    const unsubs: (() => void)[] = [];

    const handleIncomingGlobal = async (
      chunks: Readonly<Record<string, FirestoreEncryptedChunkDoc>>,
    ) => {
      if (disposed) return;
      const remoteVaultConfigDoc = chunks[VAULT_CONFIG_CHUNK_ID];
      if (remoteVaultConfigDoc) {
        const remoteConfigEnv = storedChunkDocToEnvelope(remoteVaultConfigDoc);
        const rec = await reconcileRemoteVaultKeyHeaderEnvelope(
          remoteConfigEnv,
          remoteVaultConfigDoc.revision,
        );
        if (rec.relockedForCredentialChange || disposed) {
          return;
        }
      }
      const remoteDoc = chunks.global_main;
      const glk = keyRingRef.current.glk;
      const curHeader = headerRef.current;
      if (!remoteDoc || !glk || !curHeader) return;
      const remoteEnv = storedChunkDocToEnvelope(remoteDoc);
      const remoteTag = remoteEnv.ciphertextBase64.slice(0, 32);
      const localTag = localCipherTagRef.current.get('global_main') ?? remoteTag;
      const nowIso = new Date().toISOString();
      const baseMeta = baseSyncedMetaRef.current.get('global_main') ?? null;

      const planRes = syncConflictResolver.evaluateSyncState({
        baseSyncedMeta: baseMeta ? { chunkId: 'global_main', ...baseMeta } : null,
        localMeta: {
          chunkId: 'global_main',
          revision: globalDataRef.current.revision,
          etagOrHash: localTag,
          updatedAtIso: nowIso,
        },
        remoteMeta: {
          chunkId: 'global_main',
          revision: remoteDoc.revision,
          etagOrHash: remoteTag,
          updatedAtIso: nowIso,
        },
        detectedAtIso: nowIso,
      });
      if (!planRes.ok || planRes.value.action === 'no-op-identical') {
        baseSyncedMetaRef.current.set('global_main', {
          revision: remoteDoc.revision,
          etagOrHash: remoteTag,
          updatedAtIso: nowIso,
        });
        return;
      }
      if (
        planRes.value.action === 'fast-forward-pull-remote' ||
        (baseMeta === null && remoteDoc.revision > globalDataRef.current.revision)
      ) {
        const dec = await defaultCryptoWorkerClient.decryptJsonAsync<GlobalVaultPayload>(
          remoteEnv,
          glk,
          makeAad(
            curHeader.tenantUid,
            'global',
            'GLOBAL',
            'global-masters',
            'global_main',
            remoteDoc.revision,
          ),
        );
        if (dec.ok && !disposed) {
          localCipherTagRef.current.set('global_main', remoteTag);
          baseSyncedMetaRef.current.set('global_main', {
            revision: remoteDoc.revision,
            etagOrHash: remoteTag,
            updatedAtIso: nowIso,
          });
          await indexedDbVaultStore.set('kv', IDB_KEY_GLOBAL, remoteEnv);
          setGlobalData(dec.value);
          setCloudSyncStatus((prev) => ({ ...prev, lastSyncedAtIso: nowIso }));
        }
        return;
      }
      if (planRes.value.action === 'conflict-preserve-both') {
        const backupId =
          planRes.value.conflictBackupChunkId ?? `global_main__conflict_${Date.now()}`;
        await indexedDbVaultStore.set('kv', backupId, remoteEnv);
        setSyncConflicts((prev) => {
          if (
            prev.some(
              (c) =>
                !c.resolved &&
                c.chunkId === 'global_main' &&
                c.remoteRevision === remoteDoc.revision,
            )
          ) {
            return prev;
          }
          return [
            ...prev,
            {
              id: `conf_global_${remoteDoc.revision}_${Date.now()}`,
              scope: 'global',
              caseId: 'GLOBAL',
              chunkId: 'global_main',
              localRevision: globalDataRef.current.revision,
              remoteRevision: remoteDoc.revision,
              detectedAtIso: nowIso,
              conflictBackupChunkId: backupId,
              summary: `共通マスタ（rev ${globalDataRef.current.revision} vs リモート rev ${remoteDoc.revision}）の同時更新を検知しました。`,
              resolved: false,
              remoteEnvelope: remoteEnv,
            },
          ];
        });
        setCloudSyncStatus((prev) => ({ ...prev, lifecycle: 'conflict-pending' }));
      }
    };

    const globalSubRes = firebaseGateway.subscribeGlobalChunks(
      firebaseUser.uid,
      (chunks) => {
        void handleIncomingGlobal(chunks);
      },
      () => {
        if (!disposed) {
          setCloudSyncStatus((prev) => ({
            ...prev,
            lastErrorMessage: 'Firestore 共通チャンク購読エラー（オフラインまたは権限未設定）',
          }));
        }
      },
    );
    if (globalSubRes.ok) {
      unsubs.push(globalSubRes.value);
    }

    for (const cid of Object.keys(header.wrappedCaseKeysByMvk)) {
      const caseSubRes = firebaseGateway.subscribeEncryptedChunks(
        firebaseUser.uid,
        cid,
        (chunkId, remoteDoc) => {
          if (chunkId !== 'case_main') return;
          void (async () => {
            if (disposed) return;
            const ck = keyRingRef.current.caseKeys.get(cid);
            const curHeader = headerRef.current;
            const localCase = casesRef.current.find((c) => c.id === cid);
            if (!ck || !curHeader || !localCase) return;
            const chunkKey = `case:${cid}:case_main`;
            const remoteEnv = storedChunkDocToEnvelope(remoteDoc);
            const remoteTag = remoteEnv.ciphertextBase64.slice(0, 32);
            const localTag = localCipherTagRef.current.get(chunkKey) ?? remoteTag;
            const nowIso = new Date().toISOString();
            const baseMeta = baseSyncedMetaRef.current.get(chunkKey) ?? null;

            const planRes = syncConflictResolver.evaluateSyncState({
              baseSyncedMeta: baseMeta ? { chunkId: chunkKey, ...baseMeta } : null,
              localMeta: {
                chunkId: chunkKey,
                revision: localCase.revision,
                etagOrHash: localTag,
                updatedAtIso: localCase.updatedAtIso || nowIso,
              },
              remoteMeta: {
                chunkId: chunkKey,
                revision: remoteDoc.revision,
                etagOrHash: remoteTag,
                updatedAtIso: nowIso,
              },
              detectedAtIso: nowIso,
            });
            if (!planRes.ok || planRes.value.action === 'no-op-identical') {
              baseSyncedMetaRef.current.set(chunkKey, {
                revision: remoteDoc.revision,
                etagOrHash: remoteTag,
                updatedAtIso: nowIso,
              });
              return;
            }
            if (
              planRes.value.action === 'fast-forward-pull-remote' ||
              (baseMeta === null && remoteDoc.revision > localCase.revision)
            ) {
              const dec = await defaultCryptoWorkerClient.decryptJsonAsync<CaseRecord>(
                remoteEnv,
                ck,
                makeAad(curHeader.tenantUid, 'case', cid, 'case-chunk', cid, remoteDoc.revision),
              );
              if (dec.ok && !disposed) {
                localCipherTagRef.current.set(chunkKey, remoteTag);
                baseSyncedMetaRef.current.set(chunkKey, {
                  revision: remoteDoc.revision,
                  etagOrHash: remoteTag,
                  updatedAtIso: nowIso,
                });
                await indexedDbVaultStore.set('kv', `${IDB_KEY_CASE_PREFIX}${cid}`, remoteEnv);
                setCases((prev) => prev.map((c) => (c.id === cid ? dec.value : c)));
                setCloudSyncStatus((prev) => ({ ...prev, lastSyncedAtIso: nowIso }));
              }
              return;
            }
            if (planRes.value.action === 'conflict-preserve-both') {
              const backupId =
                planRes.value.conflictBackupChunkId ?? `${chunkKey}__conflict_${Date.now()}`;
              await indexedDbVaultStore.set('kv', backupId, remoteEnv);
              setSyncConflicts((prev) => {
                if (
                  prev.some(
                    (c) =>
                      !c.resolved &&
                      c.chunkId === chunkKey &&
                      c.remoteRevision === remoteDoc.revision,
                  )
                ) {
                  return prev;
                }
                return [
                  ...prev,
                  {
                    id: `conf_${cid}_${remoteDoc.revision}_${Date.now()}`,
                    scope: 'case',
                    caseId: cid,
                    chunkId: chunkKey,
                    localRevision: localCase.revision,
                    remoteRevision: remoteDoc.revision,
                    detectedAtIso: nowIso,
                    conflictBackupChunkId: backupId,
                    summary: `事案「${localCase.title}」（rev ${localCase.revision} vs リモート rev ${remoteDoc.revision}）の同時更新を検知しました。`,
                    resolved: false,
                    remoteEnvelope: remoteEnv,
                  },
                ];
              });
              setCloudSyncStatus((prev) => ({ ...prev, lifecycle: 'conflict-pending' }));
            }
          })();
        },
        () => {
          // Silent fallback to local IndexedDB
        },
      );
      if (caseSubRes.ok) {
        unsubs.push(caseSubRes.value);
      }
    }

    return () => {
      disposed = true;
      for (const fn of unsubs) fn();
    };
  }, [
    isUnlocked,
    header,
    firebaseUser,
    firebaseGateway,
    keyRingRef,
    headerRef,
    globalDataRef,
    casesRef,
    localCipherTagRef,
    baseSyncedMetaRef,
    setGlobalData,
    setCases,
    setSyncConflicts,
    setCloudSyncStatus,
    reconcileRemoteVaultKeyHeaderEnvelope,
  ]);

  useEffect(() => {
    const shouldPoll =
      isUnlocked &&
      header?.operationMode === 'byo-cloud' &&
      Boolean(globalData.autoEtagSyncEnabled);
    setCloudSyncStatus((prev) =>
      prev.activeEtagPolling !== shouldPoll ? { ...prev, activeEtagPolling: shouldPoll } : prev,
    );
    if (!shouldPoll) return;
    const intervalMs = Math.max(30, globalData.autoEtagSyncIntervalSec ?? 60) * 1000;
    const timer = window.setInterval(() => {
      void runCloudEtagSyncCheck();
    }, intervalMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [
    isUnlocked,
    header?.operationMode,
    globalData.autoEtagSyncEnabled,
    globalData.autoEtagSyncIntervalSec,
    runCloudEtagSyncCheck,
    setCloudSyncStatus,
  ]);

  const resolveSyncConflict = useCallback(
    async (
      conflictId: string,
      resolution: 'keep-local' | 'adopt-remote',
    ): Promise<Result<true>> => {
      const target = syncConflicts.find((c) => c.id === conflictId);
      if (!target) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の競合レコードが見つかりません。' },
        };
      }
      if (!header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '金庫が解錠されていません。' },
        };
      }

      return runTrackedTask('同期競合の非破壊回復処理を実行中', async (setPct) => {
        setPct(20);
        const nowIso = new Date().toISOString();
        const storedRemote =
          resolution === 'adopt-remote'
            ? (target.remoteEnvelope ??
              (await indexedDbVaultStore
                .get<CascadeEnvelope>('kv', target.conflictBackupChunkId)
                .then((r) => (r.ok ? r.value : undefined))))
            : undefined;

        const planRes = syncConflictResolver.planConflictResolution({
          chunkId: target.chunkId,
          localRevision: target.localRevision,
          remoteRevision: target.remoteRevision,
          decision: resolution,
          hasRemoteEnvelope: Boolean(storedRemote),
          resolvedAtIso: nowIso,
        });
        if (!planRes.ok) {
          return toStoreResult(planRes);
        }

        setPct(50);
        if (planRes.value.decision === 'keep-local') {
          const nextRev = planRes.value.nextRevision;
          if (target.scope === 'global') {
            const bumpedGlobal: GlobalVaultPayload = {
              ...globalDataRef.current,
              revision: nextRev,
            };
            setGlobalData(bumpedGlobal);
            await persistGlobalEncrypted(bumpedGlobal, header);
          } else {
            const localCase = casesRef.current.find((c) => c.id === target.caseId);
            if (localCase) {
              const bumped: CaseRecord = {
                ...localCase,
                revision: nextRev,
                updatedAtIso: nowIso,
              };
              setCases((prev) => prev.map((c) => (c.id === bumped.id ? bumped : c)));
              await persistCaseEncrypted(bumped, header);
            }
          }
        } else {
          if (!storedRemote) {
            return {
              ok: false,
              error: {
                code: 'INVALID_INPUT',
                message:
                  'リモート版の暗号化バックアップチャンクがローカルに見つかりません。手動バックアップ復元をご利用ください。',
              },
            };
          }
          const remoteTag = storedRemote.ciphertextBase64.slice(0, 32);
          const idbKey =
            target.scope === 'global' ? IDB_KEY_GLOBAL : `${IDB_KEY_CASE_PREFIX}${target.caseId}`;
          const existingLocalEnv = await indexedDbVaultStore.get<CascadeEnvelope>('kv', idbKey);
          if (existingLocalEnv.ok && existingLocalEnv.value) {
            await indexedDbVaultStore.set(
              'kv',
              planRes.value.localBackupChunkId,
              existingLocalEnv.value,
            );
          }

          if (target.scope === 'global') {
            const glk = keyRingRef.current.glk;
            if (!glk) {
              return {
                ok: false,
                error: { code: 'CRYPTO_INVALID_KEY', message: 'GLK が取得できません。' },
              };
            }
            const dec = await defaultCryptoWorkerClient.decryptJsonAsync<GlobalVaultPayload>(
              storedRemote,
              glk,
              makeAad(
                header.tenantUid,
                'global',
                'GLOBAL',
                'global-masters',
                'global_main',
                target.remoteRevision,
              ),
            );
            if (!dec.ok) return dec;
            await indexedDbVaultStore.set('kv', IDB_KEY_GLOBAL, storedRemote);
            localCipherTagRef.current.set(target.chunkId, remoteTag);
            baseSyncedMetaRef.current.set(target.chunkId, {
              revision: target.remoteRevision,
              etagOrHash: remoteTag,
              updatedAtIso: nowIso,
            });
            setGlobalData(dec.value);
          } else {
            const ck = keyRingRef.current.caseKeys.get(target.caseId);
            if (!ck) {
              return {
                ok: false,
                error: { code: 'CRYPTO_INVALID_KEY', message: '事案鍵が取得できません。' },
              };
            }
            const dec = await defaultCryptoWorkerClient.decryptJsonAsync<CaseRecord>(
              storedRemote,
              ck,
              makeAad(
                header.tenantUid,
                'case',
                target.caseId,
                'case-chunk',
                target.caseId,
                target.remoteRevision,
              ),
            );
            if (!dec.ok) return dec;
            await indexedDbVaultStore.set('kv', idbKey, storedRemote);
            localCipherTagRef.current.set(target.chunkId, remoteTag);
            baseSyncedMetaRef.current.set(target.chunkId, {
              revision: target.remoteRevision,
              etagOrHash: remoteTag,
              updatedAtIso: nowIso,
            });
            setCases((prev) => prev.map((c) => (c.id === target.caseId ? dec.value : c)));
          }
        }

        const nextList = syncConflicts.map((c) =>
          c.id === conflictId ? { ...c, resolved: true } : c,
        );
        setSyncConflicts(nextList);
        const remaining = nextList.filter((c) => !c.resolved).length;
        setCloudSyncStatus((prev) => ({
          ...prev,
          lifecycle: remaining > 0 ? 'conflict-pending' : 'idle',
          lastSyncedAtIso: nowIso,
        }));
        setNoticeBanner({
          tone: 'info',
          message:
            resolution === 'keep-local'
              ? 'ローカル版を優先して競合を解決しました（リモート版コピーは保全済み）。'
              : 'リモート版を採用して競合を解決しました（上書き前のローカル版も保全済み）。',
        });
        setPct(100);
        return { ok: true, value: true };
      });
    },
    [
      syncConflicts,
      header,
      globalDataRef,
      casesRef,
      keyRingRef,
      localCipherTagRef,
      baseSyncedMetaRef,
      persistGlobalEncrypted,
      persistCaseEncrypted,
      runTrackedTask,
      setGlobalData,
      setCases,
      setSyncConflicts,
      setCloudSyncStatus,
      setNoticeBanner,
    ],
  );

  const evaluateMultiCloudRoute = useCallback(
    (
      sampleBytes: number,
      preferredProvider?: StorageProviderId,
    ): Result<StorageRoutingDecision> => {
      const effectivePreferred = preferredProvider ?? activeCase?.preferredStorageProvider;
      return toStoreResult(
        multiCloudStorageRouter.selectRoute(
          sampleBytes,
          buildCurrentProviderQuotas(),
          effectivePreferred ? toCloudProviderId(effectivePreferred) : undefined,
        ),
      );
    },
    [buildCurrentProviderQuotas, activeCase?.preferredStorageProvider],
  );

  const migrateBlobsBetweenClouds = useCallback(
    async (
      sourceProvider: StorageProviderId,
      targetProvider: StorageProviderId,
    ): Promise<Result<CloudMigrationSummary>> => {
      if (!header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '金庫が解錠されていません。' },
        };
      }
      const targetEvidences: { readonly caseId: string; readonly evidence: EvidenceRecord }[] = [];
      for (const c of casesRef.current) {
        for (const ev of c.evidences) {
          if (!ev.softDeleted && ev.storageProvider === sourceProvider && ev.storageBlobKey) {
            targetEvidences.push({ caseId: c.id, evidence: ev });
          }
        }
      }
      const quotas = buildCurrentProviderQuotas();
      const targetQuota = quotas.find((q) => q.provider === toCloudProviderId(targetProvider));
      if (!targetQuota) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '移行先プロバイダが見つかりません。' },
        };
      }
      const planRes = multiCloudStorageRouter.planMigration(
        toCloudProviderId(sourceProvider),
        toCloudProviderId(targetProvider),
        targetEvidences.map((item) => ({
          blobId: item.evidence.storageBlobKey ?? item.evidence.id,
          sizeBytes: item.evidence.sizeBytes,
        })),
        targetQuota,
      );
      if (!planRes.ok) return toStoreResult(planRes);
      if (!planRes.value.feasible) {
        return {
          ok: false,
          error: {
            code: 'NO_STORAGE_CAPACITY',
            message:
              '移行先ストレージが未接続または残容量不足のため移行を実行できません（移行先認証・残容量をご確認ください）。',
          },
        };
      }
      if (targetEvidences.length === 0) {
        return {
          ok: true,
          value: { sourceProvider, targetProvider, migratedCount: 0, totalBytes: 0 },
        };
      }

      return runTrackedTask(
        `暗号化バイナリを ${sourceProvider} から ${targetProvider} へ移行中`,
        async (setPct) => {
          let migratedCount = 0;
          let totalBytes = 0;
          const updatesByCase = new Map<string, Map<string, string | undefined>>();

          for (let i = 0; i < targetEvidences.length; i++) {
            const { caseId, evidence } = targetEvidences[i];
            const blobKey = evidence.storageBlobKey;
            if (!blobKey) continue;
            let env: CascadeEnvelope | undefined;
            const localRes = await indexedDbVaultStore.get<CascadeEnvelope>('blobs', blobKey);
            if (localRes.ok && localRes.value) {
              env = localRes.value;
            } else if (sourceProvider !== 'indexeddb-local' && evidence.cloudFileRef) {
              const dl = await downloadEncryptedBlobFromCloud(
                sourceProvider,
                evidence.cloudFileRef,
              );
              if (dl.ok) env = dl.value;
            }
            if (!env) continue;

            const up = await uploadEncryptedBlobToCloud(targetProvider, blobKey, env);
            if (!up.ok) return up;
            migratedCount += 1;
            totalBytes += evidence.sizeBytes;
            const caseMap = updatesByCase.get(caseId) ?? new Map<string, string | undefined>();
            caseMap.set(
              evidence.id,
              targetProvider === 'indexeddb-local' ? undefined : up.value.cloudFileRef,
            );
            updatesByCase.set(caseId, caseMap);
            setPct(
              Math.round(((i + 1) / targetEvidences.length) * 85),
              i + 1,
              targetEvidences.length,
            );
          }

          const nowIso = new Date().toISOString();
          const updatedCases = casesRef.current.map((c) => {
            const caseMap = updatesByCase.get(c.id);
            if (!caseMap) return c;
            return {
              ...c,
              updatedAtIso: nowIso,
              revision: c.revision + 1,
              evidences: c.evidences.map((ev) =>
                caseMap.has(ev.id)
                  ? {
                      ...ev,
                      storageProvider: targetProvider,
                      cloudFileRef: caseMap.get(ev.id),
                    }
                  : ev,
              ),
            };
          });
          setCases(updatedCases);
          for (const c of updatedCases) {
            if (updatesByCase.has(c.id)) {
              await persistCaseEncrypted(c, header);
            }
          }
          setPct(100);
          setNoticeBanner({
            tone: 'info',
            message: `${migratedCount} 件の暗号化バイナリを ${targetProvider} へ移行しました。`,
          });
          return {
            ok: true,
            value: { sourceProvider, targetProvider, migratedCount, totalBytes },
          };
        },
      );
    },
    [
      header,
      casesRef,
      buildCurrentProviderQuotas,
      downloadEncryptedBlobFromCloud,
      uploadEncryptedBlobToCloud,
      persistCaseEncrypted,
      runTrackedTask,
      setCases,
      setNoticeBanner,
    ],
  );

  const scanOrCleanupOrphanBlobs = useCallback(
    async (provider: StorageProviderId, dryRun: boolean): Promise<Result<OrphanBlobScanSummary>> =>
      runTrackedTask(
        dryRun
          ? `${provider} の孤立暗号化Blobを検査中`
          : `${provider} の未参照孤立Blobを安全削除中`,
        async (setPct) => {
          setPct(15);
          const referenced = new Set<string>();
          for (const c of casesRef.current) {
            for (const ev of c.evidences) {
              if (ev.storageBlobKey) referenced.add(ev.storageBlobKey);
              if (ev.cloudFileRef) referenced.add(ev.cloudFileRef);
            }
            for (const docItem of c.documents) {
              if (docItem.officeBlobKey) referenced.add(docItem.officeBlobKey);
            }
          }
          for (const ev of globalDataRef.current.evidences ?? []) {
            if (ev.storageBlobKey) referenced.add(ev.storageBlobKey);
            if (ev.cloudFileRef) referenced.add(ev.cloudFileRef);
          }

          let remoteIds: string[] = [];
          if (provider === 'indexeddb-local') {
            const keysRes = await indexedDbVaultStore.listKeys('blobs');
            if (!keysRes.ok) return keysRes;
            remoteIds = [...keysRes.value];
          } else if (provider === 'google-drive') {
            if (!driveAccessToken) {
              return {
                ok: false,
                error: {
                  code: 'CRYPTO_AUTH_FAILED',
                  message: 'Google Drive の孤立Blob検査にはアクセストークンが必要です。',
                },
              };
            }
            const listRes = await b03DriveClient.listAppFiles(driveAccessToken);
            if (!listRes.ok) return toStoreResult(listRes);
            remoteIds = listRes.value
              .filter((f) => f.name.endsWith('.shokoban-blob.json'))
              .map((f) => f.fileId);
          } else if (provider === 'dropbox') {
            const token = dropboxAccessToken ?? globalDataRef.current.dropboxAccessTokenMemo ?? '';
            if (!token) {
              return {
                ok: false,
                error: {
                  code: 'CRYPTO_AUTH_FAILED',
                  message: 'Dropbox の孤立Blob検査にはアクセストークンが必要です。',
                },
              };
            }
            const listRes = await b04DropboxClient.listFolderFiles(token, '/blobs');
            if (!listRes.ok) {
              if (listRes.error.code === 'NOT_FOUND') {
                setPct(100);
                return { ok: true, value: { provider, dryRun, orphanIds: [], deletedCount: 0 } };
              }
              return toStoreResult(listRes);
            }
            remoteIds = listRes.value.map((f) => f.pathLower);
          } else {
            return {
              ok: false,
              error: {
                code: 'INVALID_INPUT',
                message:
                  'Cloudflare R2 はバケット一覧APIを省略しているため、ローカルまたはDrive/Dropboxの孤立Blob整理をご利用ください。',
              },
            };
          }

          setPct(50);
          const detectRes = multiCloudStorageRouter.detectOrphanBlobs(remoteIds, referenced);
          if (!detectRes.ok) return toStoreResult(detectRes);
          const orphanIds = detectRes.value;
          if (dryRun || orphanIds.length === 0) {
            setPct(100);
            return { ok: true, value: { provider, dryRun, orphanIds, deletedCount: 0 } };
          }

          let deletedCount = 0;
          for (let i = 0; i < orphanIds.length; i++) {
            const orphanId = orphanIds[i];
            if (provider === 'indexeddb-local') {
              const del = await indexedDbVaultStore.remove('blobs', orphanId);
              if (del.ok) deletedCount += 1;
            } else if (provider === 'google-drive' && driveAccessToken) {
              const del = await b03DriveClient.deleteFile(driveAccessToken, orphanId);
              if (del.ok) deletedCount += 1;
            } else if (provider === 'dropbox') {
              const token =
                dropboxAccessToken ?? globalDataRef.current.dropboxAccessTokenMemo ?? '';
              if (token) {
                const del = await b04DropboxClient.deleteFile(token, orphanId);
                if (del.ok) deletedCount += 1;
              }
            }
            setPct(50 + Math.round(((i + 1) / orphanIds.length) * 45), i + 1, orphanIds.length);
          }
          setNoticeBanner({
            tone: 'info',
            message: `${provider} の未参照孤立Blob ${deletedCount} 件を安全に削除しました。`,
          });
          setPct(100);
          return { ok: true, value: { provider, dryRun: false, orphanIds, deletedCount } };
        },
      ),
    [
      casesRef,
      globalDataRef,
      driveAccessToken,
      dropboxAccessToken,
      runTrackedTask,
      setNoticeBanner,
    ],
  );

  const updateGlobalSettings = useCallback(
    async (
      patch: Partial<
        Pick<
          GlobalVaultPayload,
          | 'fontSize'
          | 'darkMode'
          | 'autoLockMinutes'
          | 'backgroundLockPolicy'
          | 'reauthTimeoutPreset'
          | 'defaultOutputPosition'
          | 'r2Config'
          | 'dropboxAccessTokenMemo'
          | 'googleDriveByoClientId'
          | 'dropboxByoClientId'
          | 'cloudProviderPriority'
          | 'largeBinaryOffloadThresholdBytes'
          | 'autoEtagSyncEnabled'
          | 'autoEtagSyncIntervalSec'
        >
      >,
    ) => {
      const hasDisplayPatch = patch.darkMode !== undefined || patch.fontSize !== undefined;
      const isVaultWritable =
        isUnlocked && Boolean(headerRef.current ?? header) && Boolean(keyRingRef.current.glk);

      if (!isVaultWritable) {
        if (!hasDisplayPatch) {
          return;
        }
        const displayOnlyPatch: Partial<GlobalVaultPayload> = {
          ...(patch.darkMode !== undefined ? { darkMode: patch.darkMode } : {}),
          ...(patch.fontSize !== undefined ? { fontSize: patch.fontSize } : {}),
        };
        const updated = applyDisplayPreferencePatch(
          globalDataRef.current,
          displayOnlyPatch,
          browserDisplayPreferenceStore,
        );
        globalDataRef.current = updated;
        setGlobalData(updated);
        return;
      }

      await commitGlobalData((g) =>
        applyDisplayPreferencePatch(g, patch, browserDisplayPreferenceStore),
      );
    },
    [isUnlocked, header, headerRef, keyRingRef, globalDataRef, setGlobalData, commitGlobalData],
  );

  return {
    persistGlobalEncrypted,
    persistCaseEncrypted,
    commitActiveCase,
    commitGlobalData,
    refreshProviderQuotas,
    buildCurrentProviderQuotas,
    uploadEncryptedBlobToCloud,
    downloadEncryptedBlobFromCloud,
    flushOfflineSyncQueue,
    getBackupBundlePreview,
    exportFullEncryptedBackup,
    importFullEncryptedBackup,
    runIntegrityAudit,
    syncEncryptedBackupToGoogleDrive,
    syncEncryptedBackupToDropbox,
    syncEncryptedBackupToR2,
    startGoogleDriveByoOAuth,
    setManualDriveAccessToken,
    startDropboxPkceOAuth,
    completeDropboxPkceExchange,
    setManualDropboxAccessToken,
    runCloudEtagSyncCheck,
    resolveSyncConflict,
    evaluateMultiCloudRoute,
    migrateBlobsBetweenClouds,
    scanOrCleanupOrphanBlobs,
    pushEncryptedVaultKeyHeader,
    updateGlobalSettings,
  };
}
