/**
 * Phase 4 (Red) テスト: D-25 MintsSubmissionPlanner
 * SSOT: docs/interfaces/D25-mints-submission-planner.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (D25-C01..C03, D25-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import { mintsSubmissionPlanner } from '../mintsSubmissionPlanner';

const MB = 1024 * 1024;

describe('D-25: MintsSubmissionPlanner', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D25-C01: sanitizeFileName は禁止記号除去・拡張子込み 100 文字以内切詰め・重複回避連番を行う', () => {
      // Arrange
      const used = new Set<string>();
      const longTitle = `${'甲第1号証_賃貸借契約書/特約:*?"<>|'.repeat(6)}`;

      // Act
      const first = mintsSubmissionPlanner.sanitizeFileName(longTitle, '.pdf', used);
      expect(first.ok).toBe(true);
      if (!first.ok) return;

      used.add(first.value);
      const second = mintsSubmissionPlanner.sanitizeFileName(longTitle, '.pdf', used);

      // Assert
      expect(second.ok).toBe(true);
      if (second.ok) {
        expect(first.value.length).toBeLessThanOrEqual(100);
        expect(first.value.endsWith('.pdf')).toBe(true);
        expect(/[/:*?"<>|\\]/.test(first.value)).toBe(false);
        expect(second.value.length).toBeLessThanOrEqual(100);
        expect(second.value).not.toBe(first.value);
      }
    });

    it('[Confirmation] D25-C02: planBatchSubmission は 120MB×2 を各 200MB 以下の 2 バッチへ分割する', () => {
      // Act
      const result = mintsSubmissionPlanner.planBatchSubmission([
        {
          evidenceId: 'E-001',
          exhibitLabel: '甲第1号証',
          originalTitle: '大型動画記録1',
          extension: '.pdf',
          sizeBytes: 120 * MB,
          isPasswordProtectedPdf: false,
          pageSizeSpec: 'A4',
        },
        {
          evidenceId: 'E-002',
          exhibitLabel: '甲第2号証',
          originalTitle: '大型動画記録2',
          extension: '.pdf',
          sizeBytes: 120 * MB,
          isPasswordProtectedPdf: false,
          pageSizeSpec: 'A4',
        },
      ]);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.totalBatches).toBe(2);
        expect(result.value.plannedFiles[0]?.batchIndex).toBe(1);
        expect(result.value.plannedFiles[1]?.batchIndex).toBe(2);
        expect(result.value.blockingErrors).toEqual([]);
      }
    });

    it('[Confirmation] D25-C03: validatePasteText (400/10,000字境界) と buildMultiPartyCsv を正確に処理する', () => {
      // Act
      const ok400 = mintsSubmissionPlanner.validatePasteText('あ'.repeat(400), 'short-400');
      const ng401 = mintsSubmissionPlanner.validatePasteText('あ'.repeat(401), 'short-400');
      const ok10000 = mintsSubmissionPlanner.validatePasteText('あ'.repeat(10000), 'long-10000');
      const ng10001 = mintsSubmissionPlanner.validatePasteText('あ'.repeat(10001), 'long-10000');
      const csvRes = mintsSubmissionPlanner.buildMultiPartyCsv([
        {
          role: 'plaintiff',
          name: '原告太郎',
          postalCode: '100-0001',
          address: '東京都千代田区1-1',
        },
        { role: 'defendant', name: '被告花子', postalCode: '150-0001', address: '東京都渋谷区2-2' },
      ]);

      // Assert
      expect(ok400.ok && ng401.ok && ok10000.ok && ng10001.ok && csvRes.ok).toBe(true);
      if (ok400.ok && ng401.ok && ok10000.ok && ng10001.ok && csvRes.ok) {
        expect(ok400.value.withinLimit).toBe(true);
        expect(ng401.value.withinLimit).toBe(false);
        expect(ok10000.value.withinLimit).toBe(true);
        expect(ng10001.value.withinLimit).toBe(false);
        expect(csvRes.value).toContain('原告太郎');
        expect(csvRes.value).toContain('被告花子');
      }
    });
  });

  describe('[Falsification] 破壊的テスト・200MB超過・PW保護PDF・CSV数式インジェクション', () => {
    it('[Falsification #2/#10] D25-F01: 単一ファイル 200MB 超は SIZE_LIMIT_EXCEEDED、負サイズ・空拡張子は INVALID_INPUT を返す', () => {
      // Act
      const oversized = mintsSubmissionPlanner.planBatchSubmission([
        {
          evidenceId: 'E-BIG',
          exhibitLabel: '甲第1号証',
          originalTitle: '巨大ファイル',
          extension: '.pdf',
          sizeBytes: 200 * MB + 1,
          isPasswordProtectedPdf: false,
        },
      ]);
      const negSize = mintsSubmissionPlanner.planBatchSubmission([
        {
          evidenceId: 'E-NEG',
          exhibitLabel: '甲第1号証',
          originalTitle: '負サイズ',
          extension: '.pdf',
          sizeBytes: -1,
          isPasswordProtectedPdf: false,
        },
      ]);
      const emptyExt = mintsSubmissionPlanner.sanitizeFileName('契約書', '', new Set());

      // Assert
      expect(oversized.ok).toBe(false);
      if (!oversized.ok) expect(oversized.error.code).toBe('SIZE_LIMIT_EXCEEDED');

      expect(negSize.ok).toBe(false);
      if (!negSize.ok) expect(negSize.error.code).toBe('INVALID_INPUT');

      expect(emptyExt.ok).toBe(false);
      if (!emptyExt.ok) expect(emptyExt.error.code).toBe('INVALID_INPUT');
    });

    it('[Falsification #11] D25-F02: パスワード保護 PDF を含む提出候補は PASSWORD_PROTECTED_PDF を返す', () => {
      // Act
      const result = mintsSubmissionPlanner.planBatchSubmission([
        {
          evidenceId: 'E-LOCK',
          exhibitLabel: '甲第1号証',
          originalTitle: '保護付明細',
          extension: '.pdf',
          sizeBytes: 1024,
          isPasswordProtectedPdf: true,
        },
      ]);

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('PASSWORD_PROTECTED_PDF');
      }
    });

    it('[Falsification #11] D25-F03: =, +, -, @ で始まる当事者名・住所は CSV インジェクション対策エスケープで無害化する', () => {
      // Act
      const result = mintsSubmissionPlanner.buildMultiPartyCsv([
        { role: 'defendant', name: '=CMD()|A', postalCode: '+1+1', address: '@SUM(A1)' },
        { role: 'third-party', name: '-2+3', postalCode: '100-0001', address: '通常住所' },
      ]);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toContain("'=CMD()|A");
        expect(result.value).toContain("'+1+1");
        expect(result.value).toContain("'@SUM(A1)");
        expect(result.value).toContain("'-2+3");
      }
    });
  });
});
