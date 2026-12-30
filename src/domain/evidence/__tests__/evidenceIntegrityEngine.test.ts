/**
 * Phase 4 (Red) テスト: D-07 EvidenceIntegrityEngine
 * SSOT: docs/interfaces/D07-evidence-integrity-engine.md
 * テスト設計: docs/test-designs/batch2-identity-evidence-docs-chat.md (D07-C01..C04, D07-F01..F04)
 */
import { describe, expect, it } from 'vitest';
import type { DualHashDigest } from '../../common/contracts';
import { evidenceIntegrityEngine } from '../evidenceIntegrityEngine';
import type {
  BatchReverificationItem,
  EvidenceIntegrityRecord,
} from '../evidenceIntegrityEngine.contract';

const DIGEST_A: DualHashDigest = {
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  sha512:
    'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
};

const DIGEST_B: DualHashDigest = {
  sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  sha512:
    'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
};

function makeRecord(overrides: Partial<EvidenceIntegrityRecord> = {}): EvidenceIntegrityRecord {
  return {
    evidenceId: 'E-001',
    originalHashes: DIGEST_A,
    isPasswordProtectedPdf: false,
    softDeleted: false,
    lastVerifiedAtIso: '2026-04-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('D-07: EvidenceIntegrityEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D07-C01: detectDuplicateBySha256 は重複有無と該当 evidenceId 一覧を正確に判定する', () => {
      // Arrange
      const existing: readonly EvidenceIntegrityRecord[] = [
        makeRecord({ evidenceId: 'E-001', originalHashes: DIGEST_A }),
        makeRecord({ evidenceId: 'E-002', originalHashes: DIGEST_A }),
      ];

      // Act
      const dupRes = evidenceIntegrityEngine.detectDuplicateBySha256(DIGEST_A.sha256, existing);
      const uniqueRes = evidenceIntegrityEngine.detectDuplicateBySha256(DIGEST_B.sha256, existing);

      // Assert
      expect(dupRes.ok).toBe(true);
      expect(uniqueRes.ok).toBe(true);
      if (dupRes.ok && uniqueRes.ok) {
        expect(dupRes.value.isDuplicate).toBe(true);
        expect(dupRes.value.matchedEvidenceIds).toEqual(['E-001', 'E-002']);
        expect(uniqueRes.value.isDuplicate).toBe(false);
        expect(uniqueRes.value.matchedEvidenceIds).toEqual([]);
      }
    });

    it('[Confirmation] D07-C02: evaluateBatchReverification は全一致・改ざん・欠損を厳密分類し allIntact を判定する', () => {
      // Arrange
      const allGood: readonly BatchReverificationItem[] = [
        { evidenceId: 'E-001', expected: DIGEST_A, actual: DIGEST_A },
      ];
      const mixed: readonly BatchReverificationItem[] = [
        { evidenceId: 'E-001', expected: DIGEST_A, actual: DIGEST_A },
        { evidenceId: 'E-002', expected: DIGEST_A, actual: DIGEST_B },
        { evidenceId: 'E-003', expected: DIGEST_A, actual: null },
      ];

      // Act
      const goodReport = evidenceIntegrityEngine.evaluateBatchReverification(
        allGood,
        '2026-04-02T10:00:00.000Z',
      );
      const mixedReport = evidenceIntegrityEngine.evaluateBatchReverification(
        mixed,
        '2026-04-02T10:00:00.000Z',
      );

      // Assert
      expect(goodReport.ok).toBe(true);
      expect(mixedReport.ok).toBe(true);
      if (goodReport.ok && mixedReport.ok) {
        expect(goodReport.value.allIntact).toBe(true);
        expect(goodReport.value.passedIds).toEqual(['E-001']);

        expect(mixedReport.value.totalCount).toBe(3);
        expect(mixedReport.value.passedIds).toEqual(['E-001']);
        expect(mixedReport.value.corruptedIds).toEqual(['E-002']);
        expect(mixedReport.value.missingIds).toEqual(['E-003']);
        expect(mixedReport.value.allIntact).toBe(false);
      }
    });

    it('[Confirmation] D07-C03: assessPasswordProtectedPdf は暗号化 PDF で mints 提出不可と解除案内を返す', () => {
      // Act
      const protectedRes = evidenceIntegrityEngine.assessPasswordProtectedPdf(
        true,
        'meisai_locked.pdf',
      );
      const normalRes = evidenceIntegrityEngine.assessPasswordProtectedPdf(false, 'normal.pdf');

      // Assert
      expect(protectedRes.ok).toBe(true);
      expect(normalRes.ok).toBe(true);
      if (protectedRes.ok && normalRes.ok) {
        expect(protectedRes.value.blockedForMints).toBe(true);
        expect(protectedRes.value.warningMessage).toBeTruthy();
        expect(normalRes.value.blockedForMints).toBe(false);
        expect(normalRes.value.warningMessage).toBeNull();
      }
    });

    it('[Confirmation] D07-C04: transitionTrashState は originalHashes を不変のままゴミ箱移動と復元を行う', () => {
      // Arrange
      const active = makeRecord({ softDeleted: false });

      // Act
      const trashed = evidenceIntegrityEngine.transitionTrashState(
        active,
        true,
        '2026-04-03T00:00:00.000Z',
      );

      // Assert
      expect(trashed.ok).toBe(true);
      if (!trashed.ok) {
        return;
      }
      expect(trashed.value.changed).toBe(true);
      expect(trashed.value.nextRecord.softDeleted).toBe(true);
      expect(trashed.value.nextRecord.originalHashes).toEqual(active.originalHashes);

      const restored = evidenceIntegrityEngine.transitionTrashState(
        trashed.value.nextRecord,
        false,
        '2026-04-04T00:00:00.000Z',
      );
      expect(restored.ok).toBe(true);
      if (restored.ok) {
        expect(restored.value.changed).toBe(true);
        expect(restored.value.nextRecord.softDeleted).toBe(false);
        expect(restored.value.nextRecord.originalHashes).toEqual(active.originalHashes);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・異常入力・冪等性・空集合', () => {
    it('[Falsification #1/#3] D07-F01: 不正 SHA-256・空 verifiedAtIso・空 evidenceId は INVALID_INPUT を返す', () => {
      // Act
      const badSha = evidenceIntegrityEngine.detectDuplicateBySha256('NOT-A-VALID-SHA256', []);
      const upperSha = evidenceIntegrityEngine.detectDuplicateBySha256(
        DIGEST_A.sha256.toUpperCase(),
        [],
      );
      const emptyIso = evidenceIntegrityEngine.evaluateBatchReverification([], '  ');
      const emptyId = evidenceIntegrityEngine.evaluateBatchReverification(
        [{ evidenceId: '', expected: DIGEST_A, actual: DIGEST_A }],
        '2026-04-01T00:00:00.000Z',
      );

      // Assert
      for (const failure of [badSha, upperSha, emptyIso, emptyId]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #7] D07-F02: originalHashes が破損/不正形式のレコードで状態遷移を試みると INVARIANT_VIOLATION または INVALID_INPUT を返す', () => {
      // Arrange
      const corruptedRecord = makeRecord({
        originalHashes: { sha256: 'corrupted', sha512: 'corrupted' },
      });

      // Act
      const result = evidenceIntegrityEngine.transitionTrashState(
        corruptedRecord,
        true,
        '2026-04-03T00:00:00.000Z',
      );

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(['INVARIANT_VIOLATION', 'INVALID_INPUT']).toContain(result.error.code);
      }
    });

    it('[Falsification #9] D07-F03: 既に softDeleted: true のレコードへ再度 targetSoftDeleted: true を渡しても冪等に changed: false で原本を保持する', () => {
      // Arrange
      const alreadyTrashed = makeRecord({ softDeleted: true });

      // Act
      const result = evidenceIntegrityEngine.transitionTrashState(
        alreadyTrashed,
        true,
        '2026-04-05T00:00:00.000Z',
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.changed).toBe(false);
        expect(result.value.nextRecord.softDeleted).toBe(true);
        expect(result.value.nextRecord.originalHashes).toEqual(alreadyTrashed.originalHashes);
      }
    });

    it('[Falsification #1] D07-F04: evaluateBatchReverification は空配列に対し totalCount: 0, allIntact: true を返す', () => {
      // Act
      const result = evidenceIntegrityEngine.evaluateBatchReverification(
        [],
        '2026-04-05T00:00:00.000Z',
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.totalCount).toBe(0);
        expect(result.value.allIntact).toBe(true);
        expect(result.value.corruptedIds).toEqual([]);
        expect(result.value.missingIds).toEqual([]);
      }
    });
  });
});
