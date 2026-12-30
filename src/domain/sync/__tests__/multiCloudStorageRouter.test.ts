/**
 * Phase 4 (Red) テスト: D-26 MultiCloudStorageRouter
 * SSOT: docs/interfaces/D26-multi-cloud-storage-router.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (D26-C01..C02, D26-F01)
 */
import { describe, expect, it } from 'vitest';
import { multiCloudStorageRouter } from '../multiCloudStorageRouter';
import type { StorageProviderQuota } from '../multiCloudStorageRouter.contract';

const MB = 1024 * 1024;

const SAMPLE_QUOTAS: readonly StorageProviderQuota[] = [
  {
    provider: 'google-drive',
    enabled: true,
    priority: 1,
    remainingBytes: 100 * MB,
    maxSingleObjectBytes: 50 * MB,
    safetyMarginBytes: 5 * MB,
  },
  {
    provider: 'dropbox',
    enabled: true,
    priority: 2,
    remainingBytes: 500 * MB,
    maxSingleObjectBytes: 150 * MB,
    safetyMarginBytes: 5 * MB,
  },
  {
    provider: 'cloudflare-r2',
    enabled: true,
    priority: 3,
    remainingBytes: 1000 * MB,
    maxSingleObjectBytes: 500 * MB,
    safetyMarginBytes: 5 * MB,
  },
];

describe('D-26: MultiCloudStorageRouter', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D26-C01: selectRoute は優先プロバイダ選択と容量不足時のフェイルオーバーを決定論的に行う', () => {
      // Act
      const preferredRes = multiCloudStorageRouter.selectRoute(10 * MB, SAMPLE_QUOTAS, 'dropbox');
      const failoverRes = multiCloudStorageRouter.selectRoute(120 * MB, SAMPLE_QUOTAS);

      // Assert
      expect(preferredRes.ok && failoverRes.ok).toBe(true);
      if (preferredRes.ok && failoverRes.ok) {
        expect(preferredRes.value.primaryProvider).toBe('dropbox');
        expect(preferredRes.value.fallbackChain).toContain('google-drive');
        expect(failoverRes.value.primaryProvider).toBe('dropbox');
        expect(failoverRes.value.fallbackChain).toContain('cloudflare-r2');
      }
    });

    it('[Confirmation] D26-C02: planMigration と detectOrphanBlobs は移行可否と未参照孤立 Blob を厳密抽出する', () => {
      // Act
      const migrationRes = multiCloudStorageRouter.planMigration(
        'google-drive',
        'cloudflare-r2',
        [
          { blobId: 'blob_1', sizeBytes: 10 * MB },
          { blobId: 'blob_2', sizeBytes: 20 * MB },
        ],
        SAMPLE_QUOTAS[2],
      );
      const orphansRes = multiCloudStorageRouter.detectOrphanBlobs(
        ['blob_1', 'blob_2', 'blob_3', 'blob_4', 'blob_5'],
        new Set(['blob_1', 'blob_3', 'blob_5']),
      );

      // Assert
      expect(migrationRes.ok && orphansRes.ok).toBe(true);
      if (migrationRes.ok && orphansRes.ok) {
        expect(migrationRes.value.feasible).toBe(true);
        expect(migrationRes.value.totalBytes).toBe(30 * MB);
        expect(migrationRes.value.objectIds).toEqual(['blob_1', 'blob_2']);
        expect(orphansRes.value).toEqual(['blob_2', 'blob_4']);
      }
    });

    it('[Confirmation] D26-C03: 実測値付クォータ（live-api / browser-estimate / configured-cap・R2 usedBytes 単独指定）で casePreferredProvider 最優先選択と移行計画が成立する', () => {
      // Arrange
      const liveQuotas: readonly StorageProviderQuota[] = [
        {
          provider: 'google-drive',
          enabled: true,
          priority: 1,
          remainingBytes: 200 * MB,
          totalBytes: 500 * MB,
          usedBytes: 300 * MB,
          maxSingleObjectBytes: 100 * MB,
          safetyMarginBytes: 10 * MB,
          measurementSource: 'live-api',
        },
        {
          provider: 'cloudflare-r2',
          enabled: true,
          priority: 2,
          remainingBytes: 800 * MB,
          usedBytes: 120 * MB,
          maxSingleObjectBytes: 400 * MB,
          safetyMarginBytes: 10 * MB,
          measurementSource: 'configured-cap',
        },
        {
          provider: 'indexeddb',
          enabled: true,
          priority: 3,
          remainingBytes: 300 * MB,
          totalBytes: 400 * MB,
          usedBytes: 100 * MB,
          maxSingleObjectBytes: 100 * MB,
          safetyMarginBytes: 5 * MB,
          measurementSource: 'browser-estimate',
        },
      ];

      // Act
      const routeRes = multiCloudStorageRouter.selectRoute(20 * MB, liveQuotas, 'cloudflare-r2');
      const migRes = multiCloudStorageRouter.planMigration(
        'google-drive',
        'cloudflare-r2',
        [{ blobId: 'b1', sizeBytes: 50 * MB }],
        liveQuotas[1],
      );

      // Assert
      expect(routeRes.ok).toBe(true);
      if (routeRes.ok) {
        expect(routeRes.value.primaryProvider).toBe('cloudflare-r2');
        expect(routeRes.value.fallbackChain).toEqual(['google-drive', 'indexeddb']);
      }
      expect(migRes.ok).toBe(true);
      if (migRes.ok) {
        expect(migRes.value.feasible).toBe(true);
      }
    });

    it('[Confirmation] D26-C04: casePreferredProvider が無効・残量不足・unavailable の場合に自動フェイルオーバーし、planMigration は unavailable を feasible: false で返す', () => {
      // Arrange
      const quotas: readonly StorageProviderQuota[] = [
        {
          provider: 'dropbox',
          enabled: true,
          priority: 1,
          remainingBytes: 500 * MB,
          maxSingleObjectBytes: 100 * MB,
          safetyMarginBytes: 5 * MB,
          measurementSource: 'unavailable',
        },
        {
          provider: 'google-drive',
          enabled: true,
          priority: 2,
          remainingBytes: 30 * MB,
          maxSingleObjectBytes: 100 * MB,
          safetyMarginBytes: 5 * MB,
          measurementSource: 'live-api',
        },
        {
          provider: 'cloudflare-r2',
          enabled: true,
          priority: 3,
          remainingBytes: 400 * MB,
          maxSingleObjectBytes: 100 * MB,
          safetyMarginBytes: 5 * MB,
          measurementSource: 'configured-cap',
        },
      ];

      // Act
      const unavailablePreferred = multiCloudStorageRouter.selectRoute(50 * MB, quotas, 'dropbox');
      const insufficientPreferred = multiCloudStorageRouter.selectRoute(
        50 * MB,
        quotas,
        'google-drive',
      );
      const unavailableMigration = multiCloudStorageRouter.planMigration(
        'google-drive',
        'dropbox',
        [{ blobId: 'b1', sizeBytes: 10 * MB }],
        quotas[0],
      );

      // Assert
      expect(unavailablePreferred.ok && insufficientPreferred.ok).toBe(true);
      if (unavailablePreferred.ok && insufficientPreferred.ok) {
        expect(unavailablePreferred.value.primaryProvider).toBe('cloudflare-r2');
        expect(insufficientPreferred.value.primaryProvider).toBe('cloudflare-r2');
      }
      expect(unavailableMigration.ok).toBe(true);
      if (unavailableMigration.ok) {
        expect(unavailableMigration.value.feasible).toBe(false);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・負サイズ・同一移行先・容量枯渇/安全マージン境界', () => {
    it('[Falsification #2/#10] D26-F01: 負サイズ・source===target は INVALID_INPUT、全プロバイダ容量/マージン不足は QUOTA_EXCEEDED を返す', () => {
      // Act
      const negPayload = multiCloudStorageRouter.selectRoute(-1, SAMPLE_QUOTAS);
      const sameProvider = multiCloudStorageRouter.planMigration(
        'google-drive',
        'google-drive',
        [],
        SAMPLE_QUOTAS[0],
      );
      const marginExceeded = multiCloudStorageRouter.selectRoute(96 * MB, [SAMPLE_QUOTAS[0]]);

      // Assert
      expect(negPayload.ok).toBe(false);
      if (!negPayload.ok) expect(negPayload.error.code).toBe('INVALID_INPUT');

      expect(sameProvider.ok).toBe(false);
      if (!sameProvider.ok) expect(sameProvider.error.code).toBe('INVALID_INPUT');

      expect(marginExceeded.ok).toBe(false);
      if (!marginExceeded.ok) expect(marginExceeded.error.code).toBe('QUOTA_EXCEEDED');
    });

    it.each([
      {
        label: 'totalBytes < remainingBytes',
        patch: { totalBytes: 50 * MB, remainingBytes: 100 * MB },
      },
      {
        label: 'usedBytes > totalBytes',
        patch: { totalBytes: 100 * MB, usedBytes: 120 * MB, remainingBytes: 10 * MB },
      },
      {
        label: '負の totalBytes',
        patch: { totalBytes: -1 },
      },
      {
        label: '負の usedBytes',
        patch: { usedBytes: -1 },
      },
      {
        label: 'NaN totalBytes',
        patch: { totalBytes: Number.NaN },
      },
      {
        label: 'Infinity usedBytes',
        patch: { usedBytes: Number.POSITIVE_INFINITY },
      },
      {
        label: '未知 measurementSource',
        patch: { measurementSource: 'guessed' as StorageProviderQuota['measurementSource'] },
      },
    ])(
      '[Falsification #2] D26-F02: selectRoute と planMigration の双方が不正クォータ計測値 (%s) を INVALID_INPUT で拒否する',
      ({ patch }) => {
        // Arrange
        const invalidQuota: StorageProviderQuota = {
          ...SAMPLE_QUOTAS[0],
          ...patch,
        };

        // Act
        const routeRes = multiCloudStorageRouter.selectRoute(10 * MB, [invalidQuota]);
        const migRes = multiCloudStorageRouter.planMigration(
          'cloudflare-r2',
          'google-drive',
          [{ blobId: 'b1', sizeBytes: 10 * MB }],
          invalidQuota,
        );

        // Assert
        expect(routeRes.ok).toBe(false);
        if (!routeRes.ok) expect(routeRes.error.code).toBe('INVALID_INPUT');
        expect(migRes.ok).toBe(false);
        if (!migRes.ok) expect(migRes.error.code).toBe('INVALID_INPUT');
      },
    );

    it('[Falsification #10] D26-F03: 有効プロバイダがすべて measurementSource: unavailable のみの場合 selectRoute は QUOTA_EXCEEDED を返す', () => {
      // Arrange
      const unavailableOnly: readonly StorageProviderQuota[] = SAMPLE_QUOTAS.map((quota) => ({
        ...quota,
        measurementSource: 'unavailable',
      }));

      // Act
      const res = multiCloudStorageRouter.selectRoute(1 * MB, unavailableOnly);

      // Assert
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('QUOTA_EXCEEDED');
      }
    });
  });
});
