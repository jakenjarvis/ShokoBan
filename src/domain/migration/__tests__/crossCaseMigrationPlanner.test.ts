/**
 * Phase 4 (Red) テスト: D-04 CrossCaseMigrationPlanner
 * SSOT: docs/interfaces/D04-cross-case-migration-planner.md
 * テスト設計: docs/test-designs/batch1-crypto-config-security.md (D04-C01..C04, D04-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import type { DualHashDigest } from '../../common/contracts';
import { crossCaseMigrationPlanner } from '../crossCaseMigrationPlanner';
import type {
  CaseReferenceSnapshot,
  MigratableAssetKind,
  MigrationMode,
} from '../crossCaseMigrationPlanner.contract';

const SAMPLE_DIGEST: DualHashDigest = {
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  sha512:
    'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
};

const ALL_MIGRATABLE_KINDS: readonly MigratableAssetKind[] = [
  'actor',
  'law',
  'pii-rule',
  'evidence',
  'document',
  'template',
];

describe('D-04: CrossCaseMigrationPlanner', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    const matrix: ReadonlyArray<readonly [MigratableAssetKind, MigrationMode]> =
      ALL_MIGRATABLE_KINDS.flatMap((kind) => [
        [kind, 'move'] as const,
        [kind, 'independent-copy'] as const,
      ]);

    it.each(matrix)(
      '[Confirmation] D04-C01: case-to-global の %s (%s) は4フェーズ順序とロールバック指針付き計画を生成する',
      (assetKind, mode) => {
        // Arrange
        const allCases: readonly CaseReferenceSnapshot[] = [
          { caseId: 'case_a', caseTitle: '事案A', referencedAssetIds: ['ACT-001'] },
        ];

        // Act
        const planResult = crossCaseMigrationPlanner.planMigration({
          direction: 'case-to-global',
          mode,
          assetKind,
          assetId: 'ACT-001',
          targetCaseId: 'case_a',
          expectedSourceDigest: SAMPLE_DIGEST,
          allCases,
        });

        // Assert
        expect(planResult.ok).toBe(true);
        if (!planResult.ok) {
          return;
        }
        expect(planResult.value.sourceScope).toBe('case');
        expect(planResult.value.targetScope).toBe('global');
        expect(planResult.value.phases).toEqual([
          'prepare-reencrypt',
          'verify-digest',
          'write-target',
          'delete-source-if-move',
        ]);
        expect(planResult.value.rollbackPolicy).toBe(
          'keep-source-untouched-and-discard-target-staging',
        );

        const commitResult = crossCaseMigrationPlanner.verifyReencryptedCommit(
          planResult.value,
          SAMPLE_DIGEST,
        );
        expect(commitResult.ok).toBe(true);
        if (commitResult.ok) {
          expect(commitResult.value.commitAllowed).toBe(true);
          expect(commitResult.value.shouldDeleteSource).toBe(mode === 'move');
        }
      },
    );

    it('[Confirmation] D04-C02: global-to-case の move は対象事案のみの参照であれば他事案参照ゼロとして許可する', () => {
      // Arrange
      const allCases: readonly CaseReferenceSnapshot[] = [
        { caseId: 'case_target', caseTitle: '移設先事案', referencedAssetIds: ['LAW-001'] },
        { caseId: 'case_other', caseTitle: '別事案', referencedAssetIds: ['LAW-999'] },
      ];

      // Act
      const scan = crossCaseMigrationPlanner.scanCrossCaseReferences(
        'LAW-001',
        'case_target',
        allCases,
      );
      const plan = crossCaseMigrationPlanner.planMigration({
        direction: 'global-to-case',
        mode: 'move',
        assetKind: 'law',
        assetId: 'LAW-001',
        targetCaseId: 'case_target',
        expectedSourceDigest: SAMPLE_DIGEST,
        allCases,
      });

      // Assert
      expect(scan.ok).toBe(true);
      if (scan.ok) {
        expect(scan.value.blockingCaseIds).toEqual([]);
        expect(scan.value.canMoveSafely).toBe(true);
      }
      expect(plan.ok).toBe(true);
      if (plan.ok) {
        expect(plan.value.sourceScope).toBe('global');
        expect(plan.value.targetScope).toBe('case');
        expect(plan.value.targetCaseId).toBe('case_target');
      }
    });

    it('[Confirmation] D04-C03: global-to-case の independent-copy は他事案参照があってもブロックせず元スコープ削除なしを保証する', () => {
      // Arrange
      const allCases: readonly CaseReferenceSnapshot[] = [
        { caseId: 'case_target', caseTitle: '対象事案', referencedAssetIds: ['ACT-007'] },
        { caseId: 'case_b', caseTitle: '別事案B', referencedAssetIds: ['ACT-007'] },
      ];

      // Act
      const plan = crossCaseMigrationPlanner.planMigration({
        direction: 'global-to-case',
        mode: 'independent-copy',
        assetKind: 'actor',
        assetId: 'ACT-007',
        targetCaseId: 'case_target',
        expectedSourceDigest: SAMPLE_DIGEST,
        allCases,
      });

      // Assert
      expect(plan.ok).toBe(true);
      if (!plan.ok) {
        return;
      }
      const commit = crossCaseMigrationPlanner.verifyReencryptedCommit(plan.value, SAMPLE_DIGEST);
      expect(commit.ok).toBe(true);
      if (commit.ok) {
        expect(commit.value.commitAllowed).toBe(true);
        expect(commit.value.shouldDeleteSource).toBe(false);
      }
    });

    it('[Confirmation] D04-C04: verifyReencryptedCommit は計画の expectedSourceDigest と完全一致する場合のみ commitAllowed: true を返す', () => {
      // Arrange
      const plan = crossCaseMigrationPlanner.planMigration({
        direction: 'case-to-global',
        mode: 'move',
        assetKind: 'evidence',
        assetId: 'E-001',
        targetCaseId: 'case_a',
        expectedSourceDigest: SAMPLE_DIGEST,
        allCases: [],
      });
      expect(plan.ok).toBe(true);
      if (!plan.ok) {
        return;
      }

      // Act
      const verify = crossCaseMigrationPlanner.verifyReencryptedCommit(plan.value, {
        ...SAMPLE_DIGEST,
      });

      // Assert
      expect(verify.ok).toBe(true);
      if (verify.ok) {
        expect(verify.value.commitAllowed).toBe(true);
        expect(verify.value.shouldDeleteSource).toBe(true);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・他事案参照ガード・コミット整合性', () => {
    it('[Falsification #4/#7] D04-F01: global-to-case の move で他事案参照が残存する場合 REFERENCED_BY_OTHER_CASE と blockingCaseIds を返す', () => {
      // Arrange
      const allCases: readonly CaseReferenceSnapshot[] = [
        { caseId: 'case_a', caseTitle: '対象事案A', referencedAssetIds: ['ACT-010'] },
        { caseId: 'case_b', caseTitle: '参照事案B', referencedAssetIds: ['ACT-010'] },
        { caseId: 'case_c', caseTitle: '参照事案C', referencedAssetIds: ['ACT-010'] },
      ];

      // Act
      const plan = crossCaseMigrationPlanner.planMigration({
        direction: 'global-to-case',
        mode: 'move',
        assetKind: 'actor',
        assetId: 'ACT-010',
        targetCaseId: 'case_a',
        expectedSourceDigest: SAMPLE_DIGEST,
        allCases,
      });

      // Assert
      expect(plan.ok).toBe(false);
      if (!plan.ok) {
        expect(plan.error.code).toBe('REFERENCED_BY_OTHER_CASE');
        expect(plan.error.details?.blockingCaseIds).toEqual(['case_b', 'case_c']);
        expect(plan.error.details?.recommendedMode).toBe('independent-copy');
      }
    });

    it.each(['timeline', 'event', 'chat', 'agreement', 'transaction', 'deadline', 'share'])(
      '[Falsification #1/#3] D04-F02: 非移設対象種別 (%s) は INVALID_INPUT で拒否する',
      (forbiddenKind) => {
        // Act
        const result = crossCaseMigrationPlanner.planMigration({
          direction: 'case-to-global',
          mode: 'move',
          assetKind: forbiddenKind as unknown as MigratableAssetKind,
          assetId: 'EVT-001',
          targetCaseId: 'case_a',
          expectedSourceDigest: SAMPLE_DIGEST,
          allCases: [],
        });

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #1/#3] D04-F02: 空の assetId または空の targetCaseId は INVALID_INPUT を返す', () => {
      // Act
      const emptyAsset = crossCaseMigrationPlanner.planMigration({
        direction: 'global-to-case',
        mode: 'move',
        assetKind: 'actor',
        assetId: '  ',
        targetCaseId: 'case_a',
        expectedSourceDigest: SAMPLE_DIGEST,
        allCases: [],
      });
      const emptyTarget = crossCaseMigrationPlanner.planMigration({
        direction: 'global-to-case',
        mode: 'move',
        assetKind: 'actor',
        assetId: 'ACT-001',
        targetCaseId: '',
        expectedSourceDigest: SAMPLE_DIGEST,
        allCases: [],
      });

      // Assert
      expect(emptyAsset.ok).toBe(false);
      expect(emptyTarget.ok).toBe(false);
      if (!emptyAsset.ok) {
        expect(emptyAsset.error.code).toBe('INVALID_INPUT');
      }
      if (!emptyTarget.ok) {
        expect(emptyTarget.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #7] D04-F03: verifyReencryptedCommit は SHA-256 または SHA-512 が 1 文字異なる場合に INVARIANT_VIOLATION を返す', () => {
      // Arrange
      const plan = crossCaseMigrationPlanner.planMigration({
        direction: 'case-to-global',
        mode: 'move',
        assetKind: 'document',
        assetId: 'DOC-001',
        targetCaseId: 'case_a',
        expectedSourceDigest: SAMPLE_DIGEST,
        allCases: [],
      });
      expect(plan.ok).toBe(true);
      if (!plan.ok) {
        return;
      }

      const diffSha256: DualHashDigest = {
        sha256: `${SAMPLE_DIGEST.sha256.slice(0, 63)}e`,
        sha512: SAMPLE_DIGEST.sha512,
      };
      const diffSha512: DualHashDigest = {
        sha256: SAMPLE_DIGEST.sha256,
        sha512: `${SAMPLE_DIGEST.sha512.slice(0, 127)}0`,
      };

      // Act
      const res256 = crossCaseMigrationPlanner.verifyReencryptedCommit(plan.value, diffSha256);
      const res512 = crossCaseMigrationPlanner.verifyReencryptedCommit(plan.value, diffSha512);

      // Assert
      expect(res256.ok).toBe(false);
      expect(res512.ok).toBe(false);
      if (!res256.ok) {
        expect(res256.error.code).toBe('INVARIANT_VIOLATION');
      }
      if (!res512.ok) {
        expect(res512.error.code).toBe('INVARIANT_VIOLATION');
      }
    });
  });

  describe('[v1.6] 3方向（case-to-case 含む）移設・独立コピー契約', () => {
    it.each(ALL_MIGRATABLE_KINDS)(
      '[Confirmation] D04-C05: case-to-case (%s) の move は sourceScope=case / targetScope=case で他事案参照ガードにブロックされず計画を生成する',
      (assetKind) => {
        // Arrange
        const allCases: readonly CaseReferenceSnapshot[] = [
          { caseId: 'case_a', caseTitle: '事案A', referencedAssetIds: ['ACT-001'] },
          { caseId: 'case_b', caseTitle: '事案B', referencedAssetIds: [] },
          { caseId: 'case_c', caseTitle: '事案C', referencedAssetIds: ['ACT-001'] },
        ];

        // Act
        const plan = crossCaseMigrationPlanner.planMigration({
          direction: 'case-to-case',
          mode: 'move',
          assetKind,
          assetId: 'ACT-001',
          sourceCaseId: 'case_a',
          targetCaseId: 'case_b',
          expectedSourceDigest: SAMPLE_DIGEST,
          allCases,
        });

        // Assert
        expect(plan.ok).toBe(true);
        if (!plan.ok) {
          return;
        }
        expect(plan.value.direction).toBe('case-to-case');
        expect(plan.value.sourceCaseId).toBe('case_a');
        expect(plan.value.targetCaseId).toBe('case_b');
        expect(plan.value.sourceScope).toBe('case');
        expect(plan.value.targetScope).toBe('case');
        const commit = crossCaseMigrationPlanner.verifyReencryptedCommit(plan.value, SAMPLE_DIGEST);
        expect(commit.ok).toBe(true);
        if (commit.ok) {
          expect(commit.value.commitAllowed).toBe(true);
          expect(commit.value.shouldDeleteSource).toBe(true);
        }
      },
    );

    it('[Confirmation] D04-C06: case-to-case の independent-copy は元事案削除なし（shouldDeleteSource: false）を保証する', () => {
      // Act
      const plan = crossCaseMigrationPlanner.planMigration({
        direction: 'case-to-case',
        mode: 'independent-copy',
        assetKind: 'pii-rule',
        assetId: 'PII-001',
        sourceCaseId: 'case_a',
        targetCaseId: 'case_b',
        expectedSourceDigest: SAMPLE_DIGEST,
        allCases: [],
      });

      // Assert
      expect(plan.ok).toBe(true);
      if (!plan.ok) {
        return;
      }
      expect(plan.value.sourceScope).toBe('case');
      expect(plan.value.targetScope).toBe('case');
      const commit = crossCaseMigrationPlanner.verifyReencryptedCommit(plan.value, SAMPLE_DIGEST);
      expect(commit.ok).toBe(true);
      if (commit.ok) {
        expect(commit.value.shouldDeleteSource).toBe(false);
      }
    });

    it.each([
      ['同一事案', 'case_a', 'case_a'],
      ['空白トリム後同一事案', ' case_a ', 'case_a'],
      ['空 sourceCaseId', '', 'case_b'],
      ['空白のみ sourceCaseId', '   ', 'case_b'],
      ['空 targetCaseId', 'case_a', ''],
    ])(
      '[Falsification #1/#4] D04-F04: case-to-case で %s を渡すと INVALID_INPUT で拒否する',
      (_label, sourceCaseId, targetCaseId) => {
        // Act
        const result = crossCaseMigrationPlanner.planMigration({
          direction: 'case-to-case',
          mode: 'move',
          assetKind: 'actor',
          assetId: 'ACT-001',
          sourceCaseId,
          targetCaseId,
          expectedSourceDigest: SAMPLE_DIGEST,
          allCases: [],
        });

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );
  });

  describe('[v1.7 REQ-133] ワークスペース完全コピー計画（planWorkspaceDeepCopy）', () => {
    it('[Confirmation] D04-C05(v1.7): 既定でゴミ箱除外・AI相談履歴同梱・共有全リセット・容量増加注意書き付ディープコピー計画を生成する', () => {
      const planRes = crossCaseMigrationPlanner.planWorkspaceDeepCopy({
        sourceCaseId: 'case_origin',
        sourceCaseTitle: '敷金返還請求',
        newCaseId: 'case_cloned_1',
        newTitle: '敷金返還請求（引継コピー）',
        existingCaseIds: ['case_origin', 'case_other'],
        blobs: [
          {
            blobKey: 'blob:case_origin:E-001',
            assetKind: 'evidence',
            assetId: 'E-001',
            expectedDigest: SAMPLE_DIGEST,
            byteLength: 2_097_152,
          },
          {
            blobKey: 'blob:case_origin:DOC-001',
            assetKind: 'document',
            assetId: 'DOC-001',
            expectedDigest: SAMPLE_DIGEST,
            byteLength: 1_048_576,
          },
          {
            blobKey: 'blob:case_origin:E-TRASH',
            assetKind: 'evidence',
            assetId: 'E-TRASH',
            expectedDigest: SAMPLE_DIGEST,
            byteLength: 5_000_000,
            isTrashed: true,
          },
        ],
      });

      expect(planRes.ok).toBe(true);
      if (!planRes.ok) return;
      expect(planRes.value.includeTrash).toBe(false);
      expect(planRes.value.includeAiChatHistory).toBe(true);
      expect(planRes.value.resetSharePackages).toBe(true);
      expect(planRes.value.evidenceFileCount).toBe(1);
      expect(planRes.value.documentBlobCount).toBe(1);
      expect(planRes.value.totalBlobCount).toBe(2);
      expect(planRes.value.estimatedAddedBytes).toBe(3_145_728);
      expect(planRes.value.blobSteps).toHaveLength(2);
      for (const step of planRes.value.blobSteps) {
        expect(step.targetBlobKey).not.toBe(step.sourceBlobKey);
        expect(step.targetBlobKey).toContain('case_cloned_1');
      }
      expect(planRes.value.phases).toEqual([
        'allocate-case-key',
        'reencrypt-blobs-with-dual-hash-verify',
        'commit-cloned-case',
        'zeroize-temp-keys',
      ]);
      expect(planRes.value.rollbackPolicy).toBe(
        'keep-source-untouched-and-discard-cloned-case-and-blobs',
      );
      expect(planRes.value.storageGrowthWarning).toMatch(/複製|コピー/);
      expect(planRes.value.storageGrowthWarning).toMatch(/容量|サイズ|2倍|約/);
      expect(planRes.value.storageGrowthWarning).not.toMatch(/REQ-\d+|\b[DOBA]-\d{2}\b/);

      // includeTrash: true includes trashed blobs
      const withTrash = crossCaseMigrationPlanner.planWorkspaceDeepCopy({
        sourceCaseId: 'case_origin',
        sourceCaseTitle: '敷金返還請求',
        newCaseId: 'case_cloned_2',
        newTitle: 'ゴミ箱込みコピー',
        existingCaseIds: ['case_origin'],
        includeTrash: true,
        includeAiChatHistory: false,
        blobs: [
          {
            blobKey: 'blob:case_origin:E-TRASH',
            assetKind: 'evidence',
            assetId: 'E-TRASH',
            expectedDigest: SAMPLE_DIGEST,
            byteLength: 5_000_000,
            isTrashed: true,
          },
        ],
      });
      expect(withTrash.ok).toBe(true);
      if (withTrash.ok) {
        expect(withTrash.value.includeTrash).toBe(true);
        expect(withTrash.value.includeAiChatHistory).toBe(false);
        expect(withTrash.value.totalBlobCount).toBe(1);
      }

      // 0-blob workspace still succeeds cleanly
      const zeroBlobs = crossCaseMigrationPlanner.planWorkspaceDeepCopy({
        sourceCaseId: 'case_origin',
        sourceCaseTitle: '空事案',
        newCaseId: 'case_cloned_3',
        newTitle: '空事案コピー',
        existingCaseIds: ['case_origin'],
        blobs: [],
      });
      expect(zeroBlobs.ok).toBe(true);
      if (zeroBlobs.ok) {
        expect(zeroBlobs.value.totalBlobCount).toBe(0);
        expect(zeroBlobs.value.estimatedAddedBytes).toBe(0);
        expect(zeroBlobs.value.storageGrowthWarning.length).toBeGreaterThan(0);
      }
    });

    it('[Falsification #1/#2/#4] D04-F05: 重複caseId・同一ID・空タイトル・重複blobKey・負数サイズ・不正ハッシュを拒否する', () => {
      const base = {
        sourceCaseId: 'case_origin',
        sourceCaseTitle: '元事案',
        newCaseId: 'case_new',
        newTitle: '新事案',
        existingCaseIds: ['case_origin', 'case_taken'],
        blobs: [],
      };
      const badInputs = [
        { ...base, sourceCaseId: '   ' },
        { ...base, newCaseId: '' },
        { ...base, newTitle: '  ' },
        { ...base, newCaseId: 'case_origin' },
        { ...base, newCaseId: 'case_taken' },
        {
          ...base,
          blobs: [
            {
              blobKey: 'blob:dup',
              assetKind: 'evidence' as const,
              assetId: 'E-1',
              expectedDigest: SAMPLE_DIGEST,
              byteLength: 100,
            },
            {
              blobKey: 'blob:dup',
              assetKind: 'evidence' as const,
              assetId: 'E-2',
              expectedDigest: SAMPLE_DIGEST,
              byteLength: 100,
            },
          ],
        },
        {
          ...base,
          blobs: [
            {
              blobKey: 'blob:neg',
              assetKind: 'evidence' as const,
              assetId: 'E-1',
              expectedDigest: SAMPLE_DIGEST,
              byteLength: -1,
            },
          ],
        },
        {
          ...base,
          blobs: [
            {
              blobKey: 'blob:badhash',
              assetKind: 'evidence' as const,
              assetId: 'E-1',
              expectedDigest: { sha256: 'not-hex', sha512: SAMPLE_DIGEST.sha512 },
              byteLength: 100,
            },
          ],
        },
      ];
      for (const bad of badInputs) {
        const res = crossCaseMigrationPlanner.planWorkspaceDeepCopy(bad);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(['INVALID_INPUT', 'CONFLICT']).toContain(res.error.code);
        }
      }
    });
  });

  describe('[v1.8 Rev.4 REQ-137] 正規Blob AAD仕様(resolveBlobAadSpec)＆ゴミ箱グラフ剪定(filterGraphForWorkspaceDeepCopy)', () => {
    it('[Confirmation] D04-C06: resolveBlobAadSpec と planWorkspaceDeepCopy が原本=evidence-blob(assetId) / Office文書=office-doc(blobKey) を付与し0B Office文書を許容する', () => {
      const evAad = crossCaseMigrationPlanner.resolveBlobAadSpec(
        'evidence',
        ' E-001 ',
        'blob:case_a:evidence:E-001',
      );
      const docAad = crossCaseMigrationPlanner.resolveBlobAadSpec(
        'document',
        'DOC-001',
        ' office:case_a:DOC-001:v1 ',
      );

      expect(evAad).toEqual({
        ok: true,
        value: { recordType: 'evidence-blob', recordId: 'E-001', keyVersion: 1 },
      });
      expect(docAad).toEqual({
        ok: true,
        value: { recordType: 'office-doc', recordId: 'office:case_a:DOC-001:v1', keyVersion: 1 },
      });

      const planRes = crossCaseMigrationPlanner.planWorkspaceDeepCopy({
        sourceCaseId: 'case_a',
        sourceCaseTitle: '元事案',
        newCaseId: 'case_b',
        newTitle: 'コピー事案',
        existingCaseIds: ['case_a'],
        blobs: [
          {
            blobKey: 'blob:case_a:evidence:E-001',
            assetKind: 'evidence',
            assetId: 'E-001',
            expectedDigest: SAMPLE_DIGEST,
            byteLength: 4096,
          },
          {
            blobKey: 'office:case_a:DOC-001:v1',
            assetKind: 'document',
            assetId: 'DOC-001',
            expectedDigest: SAMPLE_DIGEST,
            byteLength: 0, // Legacy Office doc without stored byte size must be accepted
          },
        ],
      });

      expect(planRes.ok).toBe(true);
      if (!planRes.ok) return;
      expect(planRes.value.blobSteps).toHaveLength(2);
      const [evStep, docStep] = planRes.value.blobSteps;
      expect(evStep?.sourceAad).toEqual({
        recordType: 'evidence-blob',
        recordId: 'E-001',
        keyVersion: 1,
      });
      expect(evStep?.targetAad).toEqual({
        recordType: 'evidence-blob',
        recordId: 'E-001',
        keyVersion: 1,
      });
      expect(docStep?.sourceAad).toEqual({
        recordType: 'office-doc',
        recordId: 'office:case_a:DOC-001:v1',
        keyVersion: 1,
      });
      expect(docStep?.targetAad).toEqual({
        recordType: 'office-doc',
        recordId: docStep?.targetBlobKey,
        keyVersion: 1,
      });
      for (const step of planRes.value.blobSteps) {
        expect((step.sourceAad.recordType as string) === 'blob').toBe(false);
        expect((step.targetAad.recordType as string) === 'blob').toBe(false);
      }
    });

    it('[Confirmation] D04-C07: filterGraphForWorkspaceDeepCopy は includeTrash:false で論理削除ノード＆ゴミ箱参照ノードと接続全エッジを除外し入力順を保持する', () => {
      const nodes = [
        { id: ' n-keep-1 ', refId: 'E-001', softDeleted: false },
        { id: 'n-soft-del', refId: 'EVT-002', softDeleted: true },
        { id: 'n-ref-trashed', refId: ' DOC-TRASH ' },
        { id: 'n-keep-2', refId: 'ACT-001' },
        { id: 'n-keep-1', refId: 'E-001' }, // duplicate ID should deduplicate first-wins
      ];
      const edges = [
        { id: 'edge-valid', fromNodeId: 'n-keep-1', toNodeId: 'n-keep-2' },
        { id: 'edge-to-soft', fromNodeId: 'n-keep-1', toNodeId: 'n-soft-del' },
        { id: 'edge-from-trashed', fromNodeId: 'n-ref-trashed', toNodeId: 'n-keep-2' },
        { id: 'edge-dangling', fromNodeId: 'n-keep-1', toNodeId: 'n-missing' },
        { id: 'edge-valid', fromNodeId: 'n-keep-1', toNodeId: 'n-keep-2' }, // duplicate edge
      ];

      const excludedRes = crossCaseMigrationPlanner.filterGraphForWorkspaceDeepCopy({
        includeTrash: false,
        trashedEntityIds: ['DOC-TRASH'],
        nodes,
        edges,
      });
      expect(excludedRes).toEqual({
        ok: true,
        value: {
          keptNodeIds: ['n-keep-1', 'n-keep-2'],
          excludedNodeIds: ['n-soft-del', 'n-ref-trashed'],
          keptEdgeIds: ['edge-valid'],
          excludedEdgeIds: ['edge-to-soft', 'edge-from-trashed', 'edge-dangling'],
        },
      });

      const includedRes = crossCaseMigrationPlanner.filterGraphForWorkspaceDeepCopy({
        includeTrash: true,
        trashedEntityIds: ['DOC-TRASH'],
        nodes,
        edges,
      });
      expect(includedRes).toEqual({
        ok: true,
        value: {
          keptNodeIds: ['n-keep-1', 'n-soft-del', 'n-ref-trashed', 'n-keep-2'],
          excludedNodeIds: [],
          keptEdgeIds: ['edge-valid', 'edge-to-soft', 'edge-from-trashed'],
          excludedEdgeIds: ['edge-dangling'],
        },
      });
    });

    it('[Falsification #1/#2/#3/#11] D04-F06: resolveBlobAadSpec / filterGraphForWorkspaceDeepCopy の不正入力・区切り文字・非整数サイズを INVALID_INPUT で拒否する', () => {
      const badAads = [
        crossCaseMigrationPlanner.resolveBlobAadSpec('blob' as 'evidence', 'E-001', 'blob:1'),
        crossCaseMigrationPlanner.resolveBlobAadSpec('evidence', '  ', 'blob:1'),
        crossCaseMigrationPlanner.resolveBlobAadSpec('evidence', 'E|001', 'blob:1'),
        crossCaseMigrationPlanner.resolveBlobAadSpec('document', 'DOC-1', ''),
        crossCaseMigrationPlanner.resolveBlobAadSpec('document', 'DOC-1', 'office|bad'),
      ];
      for (const res of badAads) {
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }

      const badFloatSize = crossCaseMigrationPlanner.planWorkspaceDeepCopy({
        sourceCaseId: 'case_a',
        sourceCaseTitle: 'A',
        newCaseId: 'case_b',
        newTitle: 'B',
        existingCaseIds: ['case_a'],
        blobs: [
          {
            blobKey: 'office:case_a:DOC-1',
            assetKind: 'document',
            assetId: 'DOC-1',
            expectedDigest: SAMPLE_DIGEST,
            byteLength: 12.5,
          },
        ],
      });
      expect(badFloatSize.ok).toBe(false);
      if (!badFloatSize.ok) expect(badFloatSize.error.code).toBe('INVALID_INPUT');

      const badGraphInputs = [
        crossCaseMigrationPlanner.filterGraphForWorkspaceDeepCopy({
          includeTrash: 'false' as unknown as boolean,
          trashedEntityIds: [],
          nodes: [],
          edges: [],
        }),
        crossCaseMigrationPlanner.filterGraphForWorkspaceDeepCopy({
          includeTrash: false,
          trashedEntityIds: [],
          nodes: [{ id: '   ' }],
          edges: [],
        }),
        crossCaseMigrationPlanner.filterGraphForWorkspaceDeepCopy({
          includeTrash: false,
          trashedEntityIds: [],
          nodes: [{ id: 'n1' }],
          edges: [{ id: '', fromNodeId: 'n1', toNodeId: 'n1' }],
        }),
      ];
      for (const res of badGraphInputs) {
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });
  });
});
