/**
 * 実装 D-26: MultiCloudStorageRouter
 * 参照IF定義書: docs/interfaces/D26-multi-cloud-storage-router.md
 * 所属抽象層: pure-logic-boundary (domain-sync)
 */
import type { CloudProviderId, DomainErrorCode, Result } from '../common/contracts';
import type {
  MultiCloudStorageRouter,
  StorageProviderQuota,
  StorageRoutingDecision,
} from './multiCloudStorageRouter.contract';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function isValidNonNegativeFinite(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

const VALID_MEASUREMENT_SOURCES = new Set([
  'live-api',
  'browser-estimate',
  'configured-cap',
  'unavailable',
]);

function isValidQuota(quota: StorageProviderQuota): boolean {
  if (
    typeof quota !== 'object' ||
    quota === null ||
    typeof quota.enabled !== 'boolean' ||
    typeof quota.priority !== 'number' ||
    !Number.isFinite(quota.priority) ||
    !isValidNonNegativeFinite(quota.remainingBytes) ||
    !isValidNonNegativeFinite(quota.maxSingleObjectBytes) ||
    !isValidNonNegativeFinite(quota.safetyMarginBytes)
  ) {
    return false;
  }
  if (quota.totalBytes !== undefined) {
    if (!isValidNonNegativeFinite(quota.totalBytes) || quota.totalBytes < quota.remainingBytes) {
      return false;
    }
  }
  if (quota.usedBytes !== undefined) {
    if (!isValidNonNegativeFinite(quota.usedBytes)) {
      return false;
    }
    if (quota.totalBytes !== undefined && quota.usedBytes > quota.totalBytes) {
      return false;
    }
  }
  if (
    quota.measurementSource !== undefined &&
    !VALID_MEASUREMENT_SOURCES.has(quota.measurementSource)
  ) {
    return false;
  }
  return true;
}

function canFitPayload(quota: StorageProviderQuota, payloadSizeBytes: number): boolean {
  if (!quota.enabled || quota.measurementSource === 'unavailable') {
    return false;
  }
  const usableBytes = quota.remainingBytes - quota.safetyMarginBytes;
  return usableBytes >= payloadSizeBytes && quota.maxSingleObjectBytes >= payloadSizeBytes;
}

export const multiCloudStorageRouter: MultiCloudStorageRouter = {
  selectRoute(
    payloadSizeBytes: number,
    quotas: readonly StorageProviderQuota[],
    casePreferredProvider?: CloudProviderId,
  ): Result<StorageRoutingDecision> {
    if (!isValidNonNegativeFinite(payloadSizeBytes)) {
      return err('INVALID_INPUT', 'payloadSizeBytes は0以上の有限数である必要があります。');
    }
    if (!Array.isArray(quotas)) {
      return err('INVALID_INPUT', 'quotas は配列である必要があります。');
    }

    for (const quota of quotas) {
      if (!isValidQuota(quota)) {
        return err('INVALID_INPUT', 'StorageProviderQuota に不正な数値が含まれています。');
      }
    }

    const eligible = quotas.filter((quota) => canFitPayload(quota, payloadSizeBytes));
    if (eligible.length === 0) {
      return err(
        'QUOTA_EXCEEDED',
        'すべての有効ストレージプロバイダが残容量（安全マージン控除後）または単体サイズ上限を満たしません。',
      );
    }

    const sorted = [...eligible].sort((left, right) => {
      const leftPreferred =
        casePreferredProvider !== undefined && left.provider === casePreferredProvider;
      const rightPreferred =
        casePreferredProvider !== undefined && right.provider === casePreferredProvider;
      if (leftPreferred !== rightPreferred) {
        return leftPreferred ? -1 : 1;
      }
      if (left.priority !== right.priority) {
        return left.priority - right.priority;
      }
      if (left.remainingBytes !== right.remainingBytes) {
        return right.remainingBytes - left.remainingBytes;
      }
      return left.provider.localeCompare(right.provider);
    });

    const primary = sorted[0];
    if (!primary) {
      return err('QUOTA_EXCEEDED', '保存先プロバイダを決定できませんでした。');
    }

    return ok({
      primaryProvider: primary.provider,
      fallbackChain: sorted.slice(1).map((quota) => quota.provider),
    });
  },

  planMigration(
    sourceProvider: CloudProviderId,
    targetProvider: CloudProviderId,
    objects: readonly { readonly blobId: string; readonly sizeBytes: number }[],
    targetQuota: StorageProviderQuota,
  ) {
    if (sourceProvider === targetProvider) {
      return err('INVALID_INPUT', '移行元と移行先に同一のストレージプロバイダは指定できません。');
    }
    if (!Array.isArray(objects)) {
      return err('INVALID_INPUT', 'objects は配列である必要があります。');
    }
    if (!isValidQuota(targetQuota) || targetQuota.provider !== targetProvider) {
      return err('INVALID_INPUT', 'targetQuota が不正または移行先プロバイダと一致しません。');
    }

    let totalBytes = 0;
    let maxObjectBytes = 0;
    const objectIds: string[] = [];

    for (const obj of objects) {
      if (typeof obj.blobId !== 'string' || obj.blobId.trim().length === 0) {
        return err('INVALID_INPUT', 'blobId は空文字にできません。');
      }
      if (!isValidNonNegativeFinite(obj.sizeBytes)) {
        return err('INVALID_INPUT', `blobId「${obj.blobId}」のサイズが不正です。`);
      }
      totalBytes += obj.sizeBytes;
      maxObjectBytes = Math.max(maxObjectBytes, obj.sizeBytes);
      objectIds.push(obj.blobId);
    }

    const usableTargetBytes = targetQuota.remainingBytes - targetQuota.safetyMarginBytes;
    const feasible =
      targetQuota.enabled &&
      targetQuota.measurementSource !== 'unavailable' &&
      usableTargetBytes >= totalBytes &&
      maxObjectBytes <= targetQuota.maxSingleObjectBytes;

    return ok({
      totalBytes,
      objectIds,
      feasible,
    });
  },

  detectOrphanBlobs(
    remoteBlobIds: readonly string[],
    referencedBlobIds: ReadonlySet<string>,
  ): Result<readonly string[]> {
    if (!Array.isArray(remoteBlobIds)) {
      return err('INVALID_INPUT', 'remoteBlobIds は配列である必要があります。');
    }
    if (!(referencedBlobIds instanceof Set)) {
      return err('INVALID_INPUT', 'referencedBlobIds は Set である必要があります。');
    }

    const seen = new Set<string>();
    const orphans: string[] = [];
    for (const blobId of remoteBlobIds) {
      if (typeof blobId !== 'string' || blobId.trim().length === 0) {
        return err('INVALID_INPUT', 'remoteBlobIds に空のIDが含まれています。');
      }
      if (referencedBlobIds.has(blobId) || seen.has(blobId)) {
        continue;
      }
      seen.add(blobId);
      orphans.push(blobId);
    }

    return ok(orphans);
  },
};
