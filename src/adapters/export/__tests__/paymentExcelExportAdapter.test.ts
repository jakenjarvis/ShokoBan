/**
 * Phase 4 (Red) テスト: B-11 PaymentExcelExportAdapter
 * SSOT: docs/interfaces/B11-payment-excel-export-adapter.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-11)
 */
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { paymentExcelExportAdapter } from '../paymentExcelExportAdapter';

describe('B-11: PaymentExcelExportAdapter', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B11-C01: generateWorkbookBytes は有効な .xlsx (PK) バイナリを生成し再パースで金額・数式インジェクション対策が検証できる', async () => {
      // Act
      const result = await paymentExcelExportAdapter.generateWorkbookBytes({
        caseTitle: '=CMD()悪意タイトル',
        asOfDateYmd: '2026-04-01',
        rows: [
          {
            scheduledTxId: 'TX-001',
            dueDateYmd: '2025-10-01',
            expectedAmountYen: 100000,
            paidAmountYen: 40000,
            unpaidAmountYen: 60000,
            statusLabel: '一部未払',
            overdueDays: 182,
            delayDamagesYen: 897,
            evidenceBasisRef: '=SUM(A1:A2)',
          },
        ],
        totalUnpaidPrincipalYen: 60000,
        totalDelayDamagesYen: 897,
        stampFeeYen: 1000,
      });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value[0]).toBe(0x50); // 'P'
        expect(result.value[1]).toBe(0x4b); // 'K'
        const workbook = XLSX.read(result.value, { type: 'array' });
        expect(workbook.SheetNames.length).toBeGreaterThanOrEqual(2);
        const firstSheet = workbook.Sheets[workbook.SheetNames[0] ?? ''];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);
        expect(rows.length).toBeGreaterThanOrEqual(1);
        const rawJson = JSON.stringify(rows);
        expect(rawJson).toContain("'=SUM(A1:A2)");
      }
    });
  });

  describe('[Falsification] 破壊的テスト・空事案名・非整数金額', () => {
    it('[Falsification #1/#2] B11-F01: 空caseTitleおよび非整数金額（小数）は INVALID_INPUT を返す', async () => {
      // Act
      const emptyTitle = await paymentExcelExportAdapter.generateWorkbookBytes({
        caseTitle: '  ',
        asOfDateYmd: '2026-04-01',
        rows: [],
        totalUnpaidPrincipalYen: 0,
        totalDelayDamagesYen: 0,
        stampFeeYen: 1000,
      });
      const floatAmount = await paymentExcelExportAdapter.generateWorkbookBytes({
        caseTitle: '事案A',
        asOfDateYmd: '2026-04-01',
        rows: [
          {
            scheduledTxId: 'TX-001',
            dueDateYmd: '2025-10-01',
            expectedAmountYen: 100.5,
            paidAmountYen: 0,
            unpaidAmountYen: 100.5,
            statusLabel: '未払',
            overdueDays: 10,
            delayDamagesYen: 0,
            evidenceBasisRef: 'E-001',
          },
        ],
        totalUnpaidPrincipalYen: 100,
        totalDelayDamagesYen: 0,
        stampFeeYen: 1000,
      });

      // Assert
      for (const failure of [emptyTitle, floatAmount]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
    });
  });
});
