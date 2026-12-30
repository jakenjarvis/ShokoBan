/**
 * Phase 4 (Red) テスト: D-27 SyncConflictResolver
 * SSOT: docs/interfaces/D27-sync-conflict-resolver.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (D27-C01, D27-F01)
 */
import { describe, expect, it } from 'vitest';
import { syncConflictResolver } from '../syncConflictResolver';
import type { OfflineSyncQueueEntry, SyncChunkVersionMeta } from '../syncConflictResolver.contract';

const BASE_META: SyncChunkVersionMeta = {
  chunkId: 'case_001_meta',
  revision: 3,
  etagOrHash: 'hash_v3',
  updatedAtIso: '2026-04-01T00:00:00.000Z',
};

describe('D-27: SyncConflictResolver', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D27-C01: evaluateSyncState は 4 パターン（同一・ローカル更新・リモート更新・双方競合）を非破壊判定する', () => {
      // Act
      const identical = syncConflictResolver.evaluateSyncState({
        baseSyncedMeta: BASE_META,
        localMeta: { ...BASE_META },
        remoteMeta: { ...BASE_META },
        detectedAtIso: '2026-04-02T00:00:00.000Z',
      });
      const pushLocal = syncConflictResolver.evaluateSyncState({
        baseSyncedMeta: BASE_META,
        localMeta: { ...BASE_META, revision: 4, etagOrHash: 'hash_local_4' },
        remoteMeta: { ...BASE_META },
        detectedAtIso: '2026-04-02T00:00:00.000Z',
      });
      const pullRemote = syncConflictResolver.evaluateSyncState({
        baseSyncedMeta: BASE_META,
        localMeta: { ...BASE_META },
        remoteMeta: { ...BASE_META, revision: 4, etagOrHash: 'hash_remote_4' },
        detectedAtIso: '2026-04-02T00:00:00.000Z',
      });
      const conflict = syncConflictResolver.evaluateSyncState({
        baseSyncedMeta: BASE_META,
        localMeta: { ...BASE_META, revision: 4, etagOrHash: 'hash_local_4' },
        remoteMeta: { ...BASE_META, revision: 5, etagOrHash: 'hash_remote_5' },
        detectedAtIso: '2026-04-02T00:00:00.000Z',
      });

      // Assert
      expect(identical.ok && pushLocal.ok && pullRemote.ok && conflict.ok).toBe(true);
      if (identical.ok && pushLocal.ok && pullRemote.ok && conflict.ok) {
        expect(identical.value.action).toBe('no-op-identical');
        expect(pushLocal.value.action).toBe('fast-forward-push-local');
        expect(pushLocal.value.nextRevision).toBe(5);
        expect(pullRemote.value.action).toBe('fast-forward-pull-remote');
        expect(pullRemote.value.nextRevision).toBe(5);
        expect(conflict.value.action).toBe('conflict-preserve-both');
        expect(conflict.value.nextRevision).toBe(6);
        expect(conflict.value.conflictBackupChunkId).toBeTruthy();
      }
    });

    it('[Confirmation] D27-C02: coalesceOfflineQueueEntry は FIFO 末尾追記・同一キー上位/同値リビジョン同位置置換・古い遅延リビジョン保持を非破壊で行う', () => {
      // Arrange
      const entryA: OfflineSyncQueueEntry = {
        chunkKey: 'case:case-1:chunk-a',
        scopeRef: { scope: 'case', caseId: 'case-1' },
        chunkId: 'chunk-a',
        revision: 2,
        queuedAtIso: '2026-04-02T00:00:00.000Z',
        retryCount: 0,
        lastErrorCode: null,
      };
      const entryB: OfflineSyncQueueEntry = {
        chunkKey: 'global:vault-config',
        scopeRef: { scope: 'global' },
        chunkId: 'vault-config',
        revision: 1,
        queuedAtIso: '2026-04-02T00:01:00.000Z',
        retryCount: 0,
        lastErrorCode: null,
      };
      const baseQueue: readonly OfflineSyncQueueEntry[] = [entryA];
      const baseSnapshot = structuredClone(baseQueue);

      // Act
      const appended = syncConflictResolver.coalesceOfflineQueueEntry(baseQueue, entryB);
      expect(appended.ok).toBe(true);
      if (!appended.ok) return;

      const entryAHigher: OfflineSyncQueueEntry = {
        ...entryA,
        revision: 3,
        queuedAtIso: '2026-04-02T00:02:00.000Z',
        retryCount: 1,
        lastErrorCode: 'TIMEOUT',
      };
      const replacedHigher = syncConflictResolver.coalesceOfflineQueueEntry(
        appended.value,
        entryAHigher,
      );
      expect(replacedHigher.ok).toBe(true);
      if (!replacedHigher.ok) return;

      const entryAEqual: OfflineSyncQueueEntry = {
        ...entryAHigher,
        queuedAtIso: '2026-04-02T00:03:00.000Z',
        retryCount: 2,
      };
      const replacedEqual = syncConflictResolver.coalesceOfflineQueueEntry(
        replacedHigher.value,
        entryAEqual,
      );
      expect(replacedEqual.ok).toBe(true);
      if (!replacedEqual.ok) return;

      const entryAStale: OfflineSyncQueueEntry = {
        ...entryA,
        revision: 1,
        queuedAtIso: '2026-04-02T00:04:00.000Z',
      };
      const keptOnStale = syncConflictResolver.coalesceOfflineQueueEntry(
        replacedEqual.value,
        entryAStale,
      );

      // Assert
      expect(baseQueue).toEqual(baseSnapshot);
      expect(appended.value.map((e) => e.chunkKey)).toEqual([
        'case:case-1:chunk-a',
        'global:vault-config',
      ]);
      expect(replacedHigher.value.map((e) => e.chunkKey)).toEqual([
        'case:case-1:chunk-a',
        'global:vault-config',
      ]);
      expect(replacedHigher.value[0]?.revision).toBe(3);
      expect(replacedEqual.value[0]?.retryCount).toBe(2);
      expect(keptOnStale.ok).toBe(true);
      if (keptOnStale.ok) {
        expect(keptOnStale.value).toHaveLength(2);
        expect(keptOnStale.value[0]?.revision).toBe(3);
        expect(keptOnStale.value[0]?.retryCount).toBe(2);
      }
    });

    it('[Confirmation] D27-C03: planConflictResolution は keep-local と adopt-remote 双方で決定論的リビジョン繰上げと退避IDを返す', () => {
      // Act
      const keepLocal = syncConflictResolver.planConflictResolution({
        chunkId: 'case_001_meta',
        localRevision: 4,
        remoteRevision: 5,
        decision: 'keep-local',
        hasRemoteEnvelope: false,
        resolvedAtIso: '2026-04-02T01:02:03.000Z',
      });
      const adoptRemote = syncConflictResolver.planConflictResolution({
        chunkId: 'case_001_meta',
        localRevision: 4,
        remoteRevision: 5,
        decision: 'adopt-remote',
        hasRemoteEnvelope: true,
        resolvedAtIso: '2026-04-02T01:02:03.000Z',
      });

      // Assert
      expect(keepLocal.ok).toBe(true);
      if (keepLocal.ok) {
        expect(keepLocal.value).toEqual({
          chunkId: 'case_001_meta',
          decision: 'keep-local',
          nextRevision: 6,
          shouldPushToRemote: true,
        });
      }
      expect(adoptRemote.ok).toBe(true);
      if (adoptRemote.ok) {
        expect(adoptRemote.value).toEqual({
          chunkId: 'case_001_meta',
          decision: 'adopt-remote',
          nextRevision: 6,
          shouldPushToRemote: false,
          localBackupChunkId: 'case_001_meta__local_backup_20260402010203000',
        });
      }
    });
  });

  describe('[Falsification] 破壊的テスト・不正リビジョン・chunkId不一致・空ハッシュ', () => {
    it('[Falsification #1/#2/#7] D27-F01: revision 負数/小数・chunkId 不一致・空 etagOrHash は INVALID_INPUT を返す', () => {
      // Act
      const negRev = syncConflictResolver.evaluateSyncState({
        baseSyncedMeta: null,
        localMeta: { ...BASE_META, revision: -1 },
        remoteMeta: null,
        detectedAtIso: '2026-04-02T00:00:00.000Z',
      });
      const floatRev = syncConflictResolver.evaluateSyncState({
        baseSyncedMeta: null,
        localMeta: { ...BASE_META, revision: 1.5 },
        remoteMeta: null,
        detectedAtIso: '2026-04-02T00:00:00.000Z',
      });
      const mismatchedChunk = syncConflictResolver.evaluateSyncState({
        baseSyncedMeta: BASE_META,
        localMeta: BASE_META,
        remoteMeta: { ...BASE_META, chunkId: 'other_chunk' },
        detectedAtIso: '2026-04-02T00:00:00.000Z',
      });
      const emptyHash = syncConflictResolver.evaluateSyncState({
        baseSyncedMeta: null,
        localMeta: { ...BASE_META, etagOrHash: '   ' },
        remoteMeta: null,
        detectedAtIso: '2026-04-02T00:00:00.000Z',
      });

      // Assert
      for (const failure of [negRev, floatRev, mismatchedChunk, emptyHash]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #1/#2/#4] D27-F02: coalesceOfflineQueueEntry は不正フィールド・既存キュー不正要素・同一キーメタ矛盾を INVALID_INPUT で拒否する', () => {
      // Arrange
      const validEntry: OfflineSyncQueueEntry = {
        chunkKey: 'case:case-1:chunk-a',
        scopeRef: { scope: 'case', caseId: 'case-1' },
        chunkId: 'chunk-a',
        revision: 1,
        queuedAtIso: '2026-04-02T00:00:00.000Z',
        retryCount: 0,
        lastErrorCode: null,
      };

      // Act
      const cases = [
        syncConflictResolver.coalesceOfflineQueueEntry([], { ...validEntry, chunkKey: '  ' }),
        syncConflictResolver.coalesceOfflineQueueEntry([], { ...validEntry, chunkId: '' }),
        syncConflictResolver.coalesceOfflineQueueEntry([], {
          ...validEntry,
          scopeRef: { scope: 'case', caseId: '   ' },
        }),
        syncConflictResolver.coalesceOfflineQueueEntry([], { ...validEntry, revision: -1 }),
        syncConflictResolver.coalesceOfflineQueueEntry([], { ...validEntry, revision: 1.2 }),
        syncConflictResolver.coalesceOfflineQueueEntry([], { ...validEntry, retryCount: -1 }),
        syncConflictResolver.coalesceOfflineQueueEntry([], { ...validEntry, retryCount: 0.5 }),
        syncConflictResolver.coalesceOfflineQueueEntry([], { ...validEntry, queuedAtIso: 'bad' }),
        syncConflictResolver.coalesceOfflineQueueEntry([validEntry], {
          ...validEntry,
          chunkId: 'chunk-other',
        }),
        syncConflictResolver.coalesceOfflineQueueEntry([validEntry], {
          ...validEntry,
          scopeRef: { scope: 'case', caseId: 'case-2' },
        }),
        syncConflictResolver.coalesceOfflineQueueEntry([{ ...validEntry, chunkKey: '' }], {
          ...validEntry,
          chunkKey: 'global:cfg',
          scopeRef: { scope: 'global' },
          chunkId: 'cfg',
        }),
      ];

      // Assert
      for (const failure of cases) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #1/#2/#7] D27-F03: planConflictResolution は remoteEnvelope 欠損の adopt-remote を INVARIANT_VIOLATION、不正入力を INVALID_INPUT で拒否する', () => {
      // Act
      const missingEnvelope = syncConflictResolver.planConflictResolution({
        chunkId: 'case_001_meta',
        localRevision: 2,
        remoteRevision: 3,
        decision: 'adopt-remote',
        hasRemoteEnvelope: false,
        resolvedAtIso: '2026-04-02T01:02:03.000Z',
      });
      const invalidCases = [
        syncConflictResolver.planConflictResolution({
          chunkId: '  ',
          localRevision: 2,
          remoteRevision: 3,
          decision: 'keep-local',
          hasRemoteEnvelope: true,
          resolvedAtIso: '2026-04-02T01:02:03.000Z',
        }),
        syncConflictResolver.planConflictResolution({
          chunkId: 'c1',
          localRevision: -1,
          remoteRevision: 3,
          decision: 'keep-local',
          hasRemoteEnvelope: true,
          resolvedAtIso: '2026-04-02T01:02:03.000Z',
        }),
        syncConflictResolver.planConflictResolution({
          chunkId: 'c1',
          localRevision: 2,
          remoteRevision: 3.5,
          decision: 'keep-local',
          hasRemoteEnvelope: true,
          resolvedAtIso: '2026-04-02T01:02:03.000Z',
        }),
        syncConflictResolver.planConflictResolution({
          chunkId: 'c1',
          localRevision: 2,
          remoteRevision: 3,
          decision: 'keep-local',
          hasRemoteEnvelope: true,
          resolvedAtIso: 'invalid-date',
        }),
        syncConflictResolver.planConflictResolution({
          chunkId: 'c1',
          localRevision: 2,
          remoteRevision: 3,
          decision: 'merge' as 'keep-local',
          hasRemoteEnvelope: true,
          resolvedAtIso: '2026-04-02T01:02:03.000Z',
        }),
      ];

      // Assert
      expect(missingEnvelope.ok).toBe(false);
      if (!missingEnvelope.ok) {
        expect(missingEnvelope.error.code).toBe('INVARIANT_VIOLATION');
      }
      for (const failure of invalidCases) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });
  });

  describe('[v1.8 Rev.2 REQ-139] 暗号化鍵ヘッダ決定論マージ (planVaultKeyHeaderMerge / VAULT_CONFIG_CHUNK_ID)', () => {
    const baseSnapshot = {
      version: 1 as const,
      tenantUid: 'tenant-owner-1',
      headerRevision: 3,
      kdfGeneration: 1,
      kdfFingerprint: 'kdf-fp-gen1',
      wrappedCaseKeyIds: ['case-1'],
      shreddedCaseIds: [] as readonly string[],
      updatedAtIso: '2026-12-23T01:00:00.000Z',
    };

    it('[Confirmation] D27-C05: VAULT_CONFIG_CHUNK_ID===vault-config かつ no-op・相互新規事案・Tombstone-Wins・他端末パスフレーズ変更(kdfGeneration進捗/厳密>タイムスタンプ)を決定論判定する', async () => {
      const { VAULT_CONFIG_CHUNK_ID } = await import('../syncConflictResolver.contract');
      expect(VAULT_CONFIG_CHUNK_ID).toBe('vault-config');

      // 1. Identical no-op
      const noop = syncConflictResolver.planVaultKeyHeaderMerge({
        local: baseSnapshot,
        remote: { ...baseSnapshot },
      });
      expect(noop).toEqual({
        ok: true,
        value: {
          tenantUid: 'tenant-owner-1',
          nextHeaderRevision: 3,
          nextKdfGeneration: 1,
          adoptRemoteCredentials: false,
          requiresRelockForCredentialChange: false,
          mergedShreddedCaseIds: [],
          caseIdsToShredLocally: [],
          newRemoteCaseIdsToUnwrap: [],
          localOnlyCaseIdsToKeep: [],
          shouldPushMergedHeader: false,
          hasChangesForLocal: false,
        },
      });

      // 2. Mutual new cases on same KDF generation
      const mutual = syncConflictResolver.planVaultKeyHeaderMerge({
        local: { ...baseSnapshot, wrappedCaseKeyIds: ['case-1', 'case-local-2'] },
        remote: {
          ...baseSnapshot,
          headerRevision: 4,
          wrappedCaseKeyIds: ['case-1', 'case-remote-3'],
        },
      });
      expect(mutual).toEqual({
        ok: true,
        value: {
          tenantUid: 'tenant-owner-1',
          nextHeaderRevision: 5,
          nextKdfGeneration: 1,
          adoptRemoteCredentials: false,
          requiresRelockForCredentialChange: false,
          mergedShreddedCaseIds: [],
          caseIdsToShredLocally: [],
          newRemoteCaseIdsToUnwrap: ['case-remote-3'],
          localOnlyCaseIdsToKeep: ['case-local-2'],
          shouldPushMergedHeader: true,
          hasChangesForLocal: true,
        },
      });

      // 3. Remote shred Tombstone-Wins
      const shredded = syncConflictResolver.planVaultKeyHeaderMerge({
        local: { ...baseSnapshot, wrappedCaseKeyIds: ['case-1', 'case-2'] },
        remote: {
          ...baseSnapshot,
          headerRevision: 4,
          wrappedCaseKeyIds: ['case-1'],
          shreddedCaseIds: ['case-2'],
        },
      });
      expect(shredded).toEqual({
        ok: true,
        value: {
          tenantUid: 'tenant-owner-1',
          nextHeaderRevision: 5,
          nextKdfGeneration: 1,
          adoptRemoteCredentials: false,
          requiresRelockForCredentialChange: false,
          mergedShreddedCaseIds: ['case-2'],
          caseIdsToShredLocally: ['case-2'],
          newRemoteCaseIdsToUnwrap: [],
          localOnlyCaseIdsToKeep: [],
          shouldPushMergedHeader: false,
          hasChangesForLocal: true,
        },
      });

      // 4a. Remote kdfGeneration advance -> adoptRemoteCredentials & requiresRelock & NO unwrap with stale MVK
      const kdfAdvance = syncConflictResolver.planVaultKeyHeaderMerge({
        local: baseSnapshot,
        remote: {
          ...baseSnapshot,
          headerRevision: 4,
          kdfGeneration: 2,
          kdfFingerprint: 'kdf-fp-gen2',
          wrappedCaseKeyIds: ['case-1', 'case-new-after-rot'],
          updatedAtIso: '2026-12-23T02:00:00.000Z',
        },
      });
      expect(kdfAdvance).toEqual({
        ok: true,
        value: {
          tenantUid: 'tenant-owner-1',
          nextHeaderRevision: 5,
          nextKdfGeneration: 2,
          adoptRemoteCredentials: true,
          requiresRelockForCredentialChange: true,
          mergedShreddedCaseIds: [],
          caseIdsToShredLocally: [],
          newRemoteCaseIdsToUnwrap: [],
          localOnlyCaseIdsToKeep: [],
          shouldPushMergedHeader: false,
          hasChangesForLocal: true,
        },
      });

      // 4b. Same kdfGeneration + different kdfFingerprint + strict remote > local timestamp -> adoptRemoteCredentials
      const sameGenNewer = syncConflictResolver.planVaultKeyHeaderMerge({
        local: baseSnapshot,
        remote: {
          ...baseSnapshot,
          kdfFingerprint: 'kdf-fp-other',
          updatedAtIso: '2026-12-23T01:00:00.001Z',
        },
      });
      expect(sameGenNewer.ok).toBe(true);
      if (sameGenNewer.ok) {
        expect(sameGenNewer.value.adoptRemoteCredentials).toBe(true);
        expect(sameGenNewer.value.requiresRelockForCredentialChange).toBe(true);
        expect(sameGenNewer.value.newRemoteCaseIdsToUnwrap).toEqual([]);
      }
    });

    it('[Falsification #1/#2/#3/#11] D27-F05: 異テナントは INVARIANT_VIOLATION、不正バージョン・リビジョン・ISO日時・空要素・プロトタイプ汚染キーは INVALID_INPUT で拒否する', () => {
      const crossTenant = syncConflictResolver.planVaultKeyHeaderMerge({
        local: baseSnapshot,
        remote: { ...baseSnapshot, tenantUid: 'tenant-other-2' },
      });
      expect(crossTenant.ok).toBe(false);
      if (!crossTenant.ok) expect(crossTenant.error.code).toBe('INVARIANT_VIOLATION');

      const badPairs = [
        { local: { ...baseSnapshot, version: 2 as 1 }, remote: baseSnapshot },
        { local: { ...baseSnapshot, tenantUid: '  ' }, remote: baseSnapshot },
        { local: { ...baseSnapshot, headerRevision: 0 }, remote: baseSnapshot },
        { local: { ...baseSnapshot, headerRevision: 1.5 }, remote: baseSnapshot },
        { local: { ...baseSnapshot, kdfGeneration: 0 }, remote: baseSnapshot },
        { local: { ...baseSnapshot, kdfFingerprint: '' }, remote: baseSnapshot },
        { local: { ...baseSnapshot, updatedAtIso: 'not-a-date' }, remote: baseSnapshot },
        { local: baseSnapshot, remote: { ...baseSnapshot, wrappedCaseKeyIds: [''] } },
        { local: baseSnapshot, remote: { ...baseSnapshot, wrappedCaseKeyIds: ['__proto__'] } },
        { local: baseSnapshot, remote: { ...baseSnapshot, shreddedCaseIds: ['constructor'] } },
        { local: { ...baseSnapshot, shreddedCaseIds: ['prototype'] }, remote: baseSnapshot },
      ];
      for (const pair of badPairs) {
        const res = syncConflictResolver.planVaultKeyHeaderMerge(pair);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #4/#5/#9] D27-F06: 同一スナップショット重複時のTombstone優先・同値タイムスタンプでのローカル維持・古いリモート世代のローカル優先を保証する', () => {
      // 1. Overlap between wrappedCaseKeyIds and shreddedCaseIds in same snapshot -> Tombstone wins
      const overlap = syncConflictResolver.planVaultKeyHeaderMerge({
        local: { ...baseSnapshot, wrappedCaseKeyIds: ['case-1', 'case-x'], shreddedCaseIds: [] },
        remote: {
          ...baseSnapshot,
          wrappedCaseKeyIds: ['case-1', 'case-x'],
          shreddedCaseIds: ['case-x'],
        },
      });
      expect(overlap.ok).toBe(true);
      if (overlap.ok) {
        expect(overlap.value.mergedShreddedCaseIds).toEqual(['case-x']);
        expect(overlap.value.caseIdsToShredLocally).toEqual(['case-x']);
        expect(overlap.value.newRemoteCaseIdsToUnwrap).toEqual([]);
        expect(overlap.value.localOnlyCaseIdsToKeep).toEqual([]);
      }

      // 2. Exact timestamp tie with different kdfFingerprint on same kdfGeneration -> keep local (strict >)
      const tie = syncConflictResolver.planVaultKeyHeaderMerge({
        local: baseSnapshot,
        remote: {
          ...baseSnapshot,
          kdfFingerprint: 'kdf-fp-tie',
          updatedAtIso: baseSnapshot.updatedAtIso,
        },
      });
      expect(tie.ok).toBe(true);
      if (tie.ok) {
        expect(tie.value.adoptRemoteCredentials).toBe(false);
        expect(tie.value.requiresRelockForCredentialChange).toBe(false);
        expect(tie.value.shouldPushMergedHeader).toBe(true);
      }

      // 3. Local kdfGeneration > remote kdfGeneration -> keep local and push merged header
      const localNewerGen = syncConflictResolver.planVaultKeyHeaderMerge({
        local: { ...baseSnapshot, kdfGeneration: 3, kdfFingerprint: 'kdf-fp-gen3' },
        remote: { ...baseSnapshot, kdfGeneration: 2, kdfFingerprint: 'kdf-fp-gen2' },
      });
      expect(localNewerGen.ok).toBe(true);
      if (localNewerGen.ok) {
        expect(localNewerGen.value.adoptRemoteCredentials).toBe(false);
        expect(localNewerGen.value.nextKdfGeneration).toBe(3);
        expect(localNewerGen.value.shouldPushMergedHeader).toBe(true);
      }
    });
  });
});
