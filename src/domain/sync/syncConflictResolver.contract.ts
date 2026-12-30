/**
 * IF契約 D-27: SyncConflictResolver (Rev.2)
 * 参照IF定義書: docs/interfaces/D27-sync-conflict-resolver.md
 * 所属抽象層: pure-logic-boundary (domain-sync)
 */
import type { DomainErrorCode, Result, VaultScopeRef } from '../common/contracts';

export interface SyncChunkVersionMeta {
  readonly chunkId: string;
  readonly revision: number;
  readonly etagOrHash: string;
  readonly updatedAtIso: string;
}

export type SyncResolutionAction =
  | 'no-op-identical'
  | 'fast-forward-push-local'
  | 'fast-forward-pull-remote'
  | 'conflict-preserve-both';

export interface SyncResolutionPlan {
  readonly chunkId: string;
  readonly action: SyncResolutionAction;
  readonly nextRevision: number;
  readonly conflictBackupChunkId?: string;
  readonly reason: string;
}

export interface OfflineSyncQueueEntry {
  readonly chunkKey: string;
  readonly scopeRef: VaultScopeRef;
  readonly chunkId: string;
  readonly revision: number;
  readonly queuedAtIso: string;
  readonly retryCount: number;
  readonly lastErrorCode: DomainErrorCode | null;
}

export type ConflictResolutionDecision = 'keep-local' | 'adopt-remote';

export type ConflictResolutionPlan =
  | {
      readonly chunkId: string;
      readonly decision: 'keep-local';
      readonly nextRevision: number;
      readonly shouldPushToRemote: true;
    }
  | {
      readonly chunkId: string;
      readonly decision: 'adopt-remote';
      readonly nextRevision: number;
      readonly shouldPushToRemote: false;
      readonly localBackupChunkId: string;
    };

export const VAULT_CONFIG_CHUNK_ID = 'vault-config' as const;

export interface SyncableVaultKeyHeaderSnapshot {
  readonly version: 1;
  readonly tenantUid: string;
  readonly headerRevision: number;
  readonly kdfGeneration: number;
  readonly kdfFingerprint: string;
  readonly wrappedCaseKeyIds: readonly string[];
  readonly shreddedCaseIds: readonly string[];
  readonly updatedAtIso: string;
}

export interface VaultKeyHeaderMergePlan {
  readonly tenantUid: string;
  readonly nextHeaderRevision: number;
  readonly nextKdfGeneration: number;
  readonly adoptRemoteCredentials: boolean;
  readonly requiresRelockForCredentialChange: boolean;
  readonly mergedShreddedCaseIds: readonly string[];
  readonly caseIdsToShredLocally: readonly string[];
  readonly newRemoteCaseIdsToUnwrap: readonly string[];
  readonly localOnlyCaseIdsToKeep: readonly string[];
  readonly shouldPushMergedHeader: boolean;
  readonly hasChangesForLocal: boolean;
}

export interface SyncConflictResolver {
  evaluateSyncState(input: {
    readonly baseSyncedMeta: SyncChunkVersionMeta | null;
    readonly localMeta: SyncChunkVersionMeta;
    readonly remoteMeta: SyncChunkVersionMeta | null;
    readonly detectedAtIso: string;
  }): Result<SyncResolutionPlan>;
  coalesceOfflineQueueEntry(
    existingQueue: readonly OfflineSyncQueueEntry[],
    incoming: OfflineSyncQueueEntry,
  ): Result<readonly OfflineSyncQueueEntry[]>;
  planConflictResolution(input: {
    readonly chunkId: string;
    readonly localRevision: number;
    readonly remoteRevision: number;
    readonly decision: ConflictResolutionDecision;
    readonly hasRemoteEnvelope: boolean;
    readonly resolvedAtIso: string;
  }): Result<ConflictResolutionPlan>;
  planVaultKeyHeaderMerge(input: {
    readonly local: SyncableVaultKeyHeaderSnapshot;
    readonly remote: SyncableVaultKeyHeaderSnapshot;
  }): Result<VaultKeyHeaderMergePlan>;
}
