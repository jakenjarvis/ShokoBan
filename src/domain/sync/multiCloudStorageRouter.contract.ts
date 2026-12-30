/**
 * IF契約 D-26: MultiCloudStorageRouter
 * 参照IF定義書: docs/interfaces/D26-multi-cloud-storage-router.md
 * 所属抽象層: pure-logic-boundary (domain-sync)
 */
import type { CloudProviderId, Result } from '../common/contracts';

export type StorageQuotaMeasurementSource =
  | 'live-api'
  | 'browser-estimate'
  | 'configured-cap'
  | 'unavailable';

export interface StorageProviderQuota {
  readonly provider: CloudProviderId;
  readonly enabled: boolean;
  readonly priority: number;
  readonly remainingBytes: number;
  readonly maxSingleObjectBytes: number;
  readonly safetyMarginBytes: number;
  readonly totalBytes?: number;
  readonly usedBytes?: number;
  readonly measurementSource?: StorageQuotaMeasurementSource;
}

export interface StorageRoutingDecision {
  readonly primaryProvider: CloudProviderId;
  readonly fallbackChain: readonly CloudProviderId[];
}

export interface MultiCloudStorageRouter {
  selectRoute(
    payloadSizeBytes: number,
    quotas: readonly StorageProviderQuota[],
    casePreferredProvider?: CloudProviderId,
  ): Result<StorageRoutingDecision>;
  planMigration(
    sourceProvider: CloudProviderId,
    targetProvider: CloudProviderId,
    objects: readonly { readonly blobId: string; readonly sizeBytes: number }[],
    targetQuota: StorageProviderQuota,
  ): Result<{
    readonly totalBytes: number;
    readonly objectIds: readonly string[];
    readonly feasible: boolean;
  }>;
  detectOrphanBlobs(
    remoteBlobIds: readonly string[],
    referencedBlobIds: ReadonlySet<string>,
  ): Result<readonly string[]>;
}
