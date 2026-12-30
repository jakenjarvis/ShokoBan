/**
 * 実装 B-11: PaymentExcelExportAdapter
 * 参照IF定義書: docs/interfaces/B11-payment-excel-export-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import * as XLSX from 'xlsx';
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import type {
  PaymentExcelExportAdapter,
  PaymentExcelExportInput,
} from './paymentExcelExportAdapter.contract';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const ATTORNEY_ACT_72_NOTE =
  '本計算書は入力された事実データに基づく機械的集計であり、弁護士法第72条に基づく法的判断を行うものではありません。';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function sanitizeExcelText(value: string): string {
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

function isValidInteger(value: number): boolean {
  return typeof value === 'number' && Number.isInteger(value);
}

export const paymentExcelExportAdapter: PaymentExcelExportAdapter = {
  async generateWorkbookBytes(input: PaymentExcelExportInput): Promise<Result<Uint8Array>> {
    if (typeof input.caseTitle !== 'string' || input.caseTitle.trim().length === 0) {
      return err('INVALID_INPUT', 'caseTitle は空文字にできません。');
    }
    if (typeof input.asOfDateYmd !== 'string' || input.asOfDateYmd.trim().length === 0) {
      return err('INVALID_INPUT', 'asOfDateYmd は空文字にできません。');
    }
    if (
      !isValidInteger(input.totalUnpaidPrincipalYen) ||
      !isValidInteger(input.totalDelayDamagesYen) ||
      !isValidInteger(input.stampFeeYen)
    ) {
      return err('INVALID_INPUT', '合計金額・印紙代はすべて整数（円単位）である必要があります。');
    }

    for (const row of input.rows) {
      if (
        !isValidInteger(row.expectedAmountYen) ||
        !isValidInteger(row.paidAmountYen) ||
        !isValidInteger(row.unpaidAmountYen) ||
        !isValidInteger(row.overdueDays) ||
        !isValidInteger(row.delayDamagesYen)
      ) {
        return err(
          'INVALID_INPUT',
          `行 ${row.scheduledTxId} に非整数の金額または日数が含まれています。`,
        );
      }
    }

    try {
      const workbook = XLSX.utils.book_new();

      const detailHeader = [
        '予定ID',
        '支払期日',
        '約定金額(円)',
        '既払金額(円)',
        '未払残高(円)',
        '状況',
        '遅延日数',
        '遅延損害金(円)',
        '根拠証跡',
      ];
      const detailAoa: (string | number)[][] = [
        detailHeader,
        ...input.rows.map((row) => [
          sanitizeExcelText(row.scheduledTxId),
          sanitizeExcelText(row.dueDateYmd),
          row.expectedAmountYen,
          row.paidAmountYen,
          row.unpaidAmountYen,
          sanitizeExcelText(row.statusLabel),
          row.overdueDays,
          row.delayDamagesYen,
          sanitizeExcelText(row.evidenceBasisRef),
        ]),
      ];

      const detailSheet = XLSX.utils.aoa_to_sheet(detailAoa);
      // 金額列に通貨整数書式を設定
      for (let rowIdx = 1; rowIdx < detailAoa.length; rowIdx++) {
        for (const colIdx of [2, 3, 4, 7]) {
          const cellRef = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
          const cell = detailSheet[cellRef];
          if (cell) {
            cell.z = '#,##0';
          }
        }
      }
      XLSX.utils.book_append_sheet(workbook, detailSheet, '支払経過明細');

      const summaryAoa: (string | number)[][] = [
        ['項目', '値'],
        ['事案タイトル', sanitizeExcelText(input.caseTitle.trim())],
        ['計算基準日', sanitizeExcelText(input.asOfDateYmd.trim())],
        ['未払元本合計(円)', input.totalUnpaidPrincipalYen],
        ['遅延損害金合計(円)', input.totalDelayDamagesYen],
        ['請求合計目安(円)', input.totalUnpaidPrincipalYen + input.totalDelayDamagesYen],
        ['訴額に対する印紙代目安(円)', input.stampFeeYen],
        ['免責注記', ATTORNEY_ACT_72_NOTE],
      ];
      const summarySheet = XLSX.utils.aoa_to_sheet(summaryAoa);
      for (const rowIdx of [3, 4, 5, 6]) {
        const cellRef = XLSX.utils.encode_cell({ r: rowIdx, c: 1 });
        const cell = summarySheet[cellRef];
        if (cell) {
          cell.z = '#,##0';
        }
      }
      XLSX.utils.book_append_sheet(workbook, summarySheet, '集計サマリ');

      const outBuffer = XLSX.write(workbook, {
        type: 'array',
        bookType: 'xlsx',
      }) as ArrayBuffer | Uint8Array;
      const bytes = outBuffer instanceof Uint8Array ? outBuffer : new Uint8Array(outBuffer);
      return ok(bytes);
    } catch {
      return err('EXTERNAL_IO_ERROR', 'Excel ワークブック（.xlsx）の生成に失敗しました。');
    }
  },
};
