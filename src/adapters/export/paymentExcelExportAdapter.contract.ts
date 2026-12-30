/**
 * IF契約 B-11: PaymentExcelExportAdapter
 * 参照IF定義書: docs/interfaces/B11-payment-excel-export-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import type { Result } from '../../domain/common/contracts';

export interface PaymentExcelSheetRow {
  readonly scheduledTxId: string;
  readonly dueDateYmd: string;
  readonly expectedAmountYen: number;
  readonly paidAmountYen: number;
  readonly unpaidAmountYen: number;
  readonly statusLabel: string;
  readonly overdueDays: number;
  readonly delayDamagesYen: number;
  readonly evidenceBasisRef: string;
}

export interface PaymentExcelExportInput {
  readonly caseTitle: string;
  readonly asOfDateYmd: string;
  readonly rows: readonly PaymentExcelSheetRow[];
  readonly totalUnpaidPrincipalYen: number;
  readonly totalDelayDamagesYen: number;
  readonly stampFeeYen: number;
}

export interface PaymentExcelExportAdapter {
  generateWorkbookBytes(input: PaymentExcelExportInput): Promise<Result<Uint8Array>>;
}
