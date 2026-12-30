/**
 * IF契約: O-03 SyncAndPreservationOrchestrator (Rev.3)
 * 参照IF定義書: docs/interfaces/O03-sync-and-preservation-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type { VaultContainerCompatibilityCodec } from '../adapters/backup/vaultContainerCompatibilityCodec.contract';
import type { CryptoWorkerClient } from '../adapters/crypto/cryptoWorkerClient.contract';
import type { FirebaseVaultGateway } from '../adapters/firebase/firebaseVaultGateway.contract';
import type { DropboxClient } from '../adapters/storage/dropboxClient.contract';
import type { GoogleDriveClient } from '../adapters/storage/googleDriveClient.contract';
import type { IndexedDbVaultStore } from '../adapters/storage/indexedDbVaultStore.contract';
import type { R2SigV4Client } from '../adapters/storage/r2SigV4Client.contract';
import type {
  CanonicalVaultBackupBundle,
  VaultBackupSerializer,
} from '../domain/backup/vaultBackupSerializer.contract';
import type {
  CascadeEnvelope,
  ClockPort,
  CloudProviderId,
  DataFormatSemVer,
  DomainErrorCode,
  OperationMode,
  Result,
  VaultScopeRef,
} from '../domain/common/contracts';
import type { Argon2Params } from '../domain/config/vaultConfigPolicy.contract';
import type { DualHashDigestEngine } from '../domain/crypto/dualHashDigestEngine.contract';
import type {
  BatchReverificationReport,
  EvidenceIntegrityEngine,
  EvidenceIntegrityRecord,
} from '../domain/evidence/evidenceIntegrityEngine.contract';
import type {
  MultiCloudStorageRouter,
  StorageProviderQuota,
} from '../domain/sync/multiCloudStorageRouter.contract';
import type {
  ConflictResolutionDecision,
  OfflineSyncQueueEntry,
  SyncableVaultKeyHeaderSnapshot,
  SyncChunkVersionMeta,
  SyncConflictResolver,
  VaultKeyHeaderMergePlan,
} from '../domain/sync/syncConflictResolver.contract';
import type { WorkspaceUiFeedbackOrchestrator } from './workspaceUiFeedbackOrchestrator.contract';

export type SyncLifecycleState = 'idle' | 'syncing' | 'conflict-pending' | 'error';

export interface SyncStatusSummary {
  readonly lifecycle: SyncLifecycleState;
  readonly lastSyncedAtIso: string | null;
  readonly lastErrorCode: DomainErrorCode | null;
  readonly unresolvedConflictCount: number;
  readonly pendingOfflineQueueCount: number;
  readonly providerQuotas: readonly StorageProviderQuota[];
}

export interface RemoteChunkSnapshot {
  readonly meta: SyncChunkVersionMeta;
  readonly scopeRef: VaultScopeRef;
  readonly envelope: CascadeEnvelope;
}

export interface RemoteChunkPushInput {
  readonly scopeRef: VaultScopeRef;
  readonly chunkId: string;
  readonly revision: number;
  readonly updatedAtIso: string;
  readonly envelope: CascadeEnvelope;
  readonly expectedRemoteEtag?: string;
}

export interface PendingSyncConflictRecord {
  readonly conflictId: string;
  readonly scopeRef: VaultScopeRef;
  readonly chunkId: string;
  readonly localRevision: number;
  readonly remoteRevision: number;
  readonly conflictBackupChunkId: string;
  readonly detectedAtIso: string;
  readonly reason: string;
  readonly remoteEnvelope: CascadeEnvelope;
}

export interface ConflictResolutionOutcome {
  readonly conflictId: string;
  readonly decision: ConflictResolutionDecision;
  readonly appliedRevision: number;
  readonly appliedEnvelope: CascadeEnvelope;
  readonly localBackupChunkId?: string;
}

export interface OfflineQueueFlushResult {
  readonly flushedCount: number;
  readonly failedCount: number;
  readonly remainingCount: number;
  readonly skippedOffline: boolean;
}

export interface ExportFullEncryptedBackupInput {
  readonly passphrase: string;
  readonly targetFormatVersion?: DataFormatSemVer;
  readonly paddingBlockSize?: number;
}

export interface ExportFullEncryptedBackupOutcome {
  readonly fileName: string;
  readonly containerBytes: Uint8Array;
  readonly formatVersion: DataFormatSemVer;
  readonly bundledCaseCount: number;
  readonly bundledBlobCount: number;
  readonly missingBlobKeys: readonly string[];
  readonly totalBytes: number;
  readonly compatibilityWarnings: readonly string[];
}

export interface RestoreFullEncryptedBackupInput {
  readonly containerBytes: Uint8Array;
  readonly passphrase: string;
}

export interface RestoreFullEncryptedBackupOutcome {
  readonly detectedFormatVersion: DataFormatSemVer;
  readonly restoredCaseCount: number;
  readonly restoredBlobCount: number;
}

export type VaultKeyHeaderSyncTrigger =
  | 'vault-init'
  | 'case-create'
  | 'case-deep-copy'
  | 'case-shred'
  | 'passphrase-change'
  | 'argon2-change';

export interface PushEncryptedVaultKeyHeaderInput {
  readonly trigger: VaultKeyHeaderSyncTrigger;
  readonly envelope: CascadeEnvelope;
  readonly revision: number;
}

export interface PushEncryptedVaultKeyHeaderOutcome {
  readonly pushed: boolean;
  readonly queuedOffline: boolean;
}

export interface SyncAndPreservationContextPort {
  getOperationMode(): OperationMode;
  getTenantUid(): string | null;
  isOnline?(): boolean;
  isConfirmationApproved(action: 'restore-backup' | 'cleanup-orphans'): boolean;
  getCaseEvidenceIntegrityRecords(caseId: string): readonly EvidenceIntegrityRecord[];
  loadOriginalEvidenceBytes(evidenceId: string, caseId: string): Promise<Result<Uint8Array>>;
  listReferencedBlobIds(): readonly string[];
  getCasePreferredProvider?(caseId: string): CloudProviderId | undefined;
  listRemoteChunks?(): Promise<Result<readonly RemoteChunkSnapshot[]>>;
  pushRemoteChunk?(input: RemoteChunkPushInput): Promise<Result<SyncChunkVersionMeta>>;
  listProviderBlobs?(
    provider: CloudProviderId,
  ): Promise<Result<readonly { readonly blobId: string; readonly bytes?: Uint8Array }[]>>;
  deleteProviderBlob?(provider: CloudProviderId, blobId: string): Promise<Result<void>>;
  putProviderBlob?(
    provider: CloudProviderId,
    blobId: string,
    encryptedBytes: Uint8Array,
  ): Promise<Result<void>>;
  getProviderQuotas?(): Promise<Result<readonly StorageProviderQuota[]>>;
  updateEvidenceLastVerifiedAt?(
    caseId: string,
    verifiedAtIso: string,
    passedEvidenceIds: readonly string[],
  ): Promise<Result<void>>;
  exportAllEncryptedBlobs?(): Promise<Result<Readonly<Record<string, CascadeEnvelope>>>>;
  restoreEncryptedBlobs?(blobs: Readonly<Record<string, CascadeEnvelope>>): Promise<Result<void>>;
  verifyMasterPassphrase?(passphrase: string): Promise<Result<true>>;
  getOuterArgon2Params?(): Argon2Params;
  getVaultKeyHeader?(): Readonly<Record<string, unknown>> | null;
  fetchRemoteEncryptedBlob?(blobKey: string): Promise<Result<CascadeEnvelope | null>>;
  verifyRestoredVaultBundle?(
    bundle: CanonicalVaultBackupBundle,
    passphrase: string,
  ): Promise<Result<void>>;
  purgeLocalVaultDataBeforeRestore?(): Promise<Result<void>>;
  applyRestoredVaultHeader?(header: Readonly<Record<string, unknown>>): Promise<Result<void>>;
}

export interface SyncAndPreservationOrchestratorDeps {
  readonly dualHash: DualHashDigestEngine;
  readonly evidenceIntegrity: EvidenceIntegrityEngine;
  readonly storageRouter: MultiCloudStorageRouter;
  readonly conflictResolver: SyncConflictResolver;
  readonly backupSerializer: VaultBackupSerializer;
  readonly containerCodec?: VaultContainerCompatibilityCodec;
  readonly cryptoWorker: CryptoWorkerClient;
  readonly indexedDbStore: IndexedDbVaultStore;
  readonly googleDriveClient?: GoogleDriveClient;
  readonly dropboxClient?: DropboxClient;
  readonly r2Client?: R2SigV4Client;
  readonly firebaseGateway?: FirebaseVaultGateway;
  readonly uiFeedback: WorkspaceUiFeedbackOrchestrator;
  readonly context: SyncAndPreservationContextPort;
  readonly clock: ClockPort;
}

export interface SyncAndPreservationOrchestrator {
  getSyncStatus(): SyncStatusSummary;
  refreshProviderQuotas(): Promise<Result<readonly StorageProviderQuota[]>>;
  persistEncryptedChunk(input: {
    readonly scopeRef: VaultScopeRef;
    readonly chunkId: string;
    readonly envelope: CascadeEnvelope;
  }): Promise<Result<void>>;
  persistEncryptedBlob(
    blobId: string,
    encryptedBytes: Uint8Array,
    preferredProvider?: CloudProviderId,
    caseId?: string,
  ): Promise<Result<{ readonly storedProvider: CloudProviderId }>>;
  getOfflineQueue(): readonly OfflineSyncQueueEntry[];
  flushOfflineQueue(): Promise<Result<OfflineQueueFlushResult>>;
  synchronizeNow(): Promise<
    Result<{
      readonly pushedCount: number;
      readonly pulledCount: number;
      readonly conflictCount: number;
    }>
  >;
  pushEncryptedVaultKeyHeader?(
    input: PushEncryptedVaultKeyHeaderInput,
  ): Promise<Result<PushEncryptedVaultKeyHeaderOutcome>>;
  reconcileRemoteVaultKeyHeader?(input: {
    readonly local: SyncableVaultKeyHeaderSnapshot;
    readonly remote: SyncableVaultKeyHeaderSnapshot;
  }): Result<VaultKeyHeaderMergePlan>;
  listPendingConflicts(): readonly PendingSyncConflictRecord[];
  resolvePendingConflict(
    conflictId: string,
    decision: ConflictResolutionDecision,
  ): Promise<Result<ConflictResolutionOutcome>>;
  runBatchOriginalHashReverification(caseId: string): Promise<Result<BatchReverificationReport>>;
  exportFullEncryptedBackup(
    input: ExportFullEncryptedBackupInput,
  ): Promise<Result<ExportFullEncryptedBackupOutcome>>;
  restoreFullEncryptedBackup(
    input: RestoreFullEncryptedBackupInput,
  ): Promise<Result<RestoreFullEncryptedBackupOutcome>>;
  migrateBetweenClouds(
    source: CloudProviderId,
    target: CloudProviderId,
  ): Promise<Result<{ readonly migratedCount: number }>>;
  cleanupOrphanBlobs(
    provider: CloudProviderId,
    dryRun: boolean,
  ): Promise<Result<{ readonly orphanIds: readonly string[]; readonly deletedCount: number }>>;
}
