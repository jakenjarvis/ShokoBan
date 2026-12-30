/**
 * IF契約 D-12: ContractPaymentLedgerEngine (Rev.2)
 * 参照IF定義書: docs/interfaces/D12-contract-payment-ledger-engine.md
 * 所属抽象層: pure-logic-boundary (domain-finance)
 */
import type { Result } from '../common/contracts';

export type PaymentScheduleType =
  | 'unset'
  | 'installment'
  | 'lump-sum'
  | 'monthly-recurring'
  | 'milestone'
  | 'on-demand'
  | 'other';

export interface PaymentAgreementSpec {
  readonly agreementId: string;
  readonly startDateYmd: string;
  readonly installmentCount: number;
  readonly monthlyDueDay: number;
  readonly amountYenPerInstallment: number;
  readonly scheduleType?: PaymentScheduleType;
  readonly maturityDateYmd?: string | null;
  readonly basisRef?: string;
  readonly terminationClauseRef?: string;
  readonly payerActorId?: string;
  readonly payeeActorId?: string;
}

export interface ScheduledTransaction {
  readonly txId: string;
  readonly agreementId: string;
  readonly installmentIndex: number;
  readonly dueDateYmd: string;
  readonly expectedAmountYen: number;
}

export interface ActualTransaction {
  readonly txId: string;
  readonly actualDateYmd: string;
  readonly amountYen: number;
  readonly kind: 'actual-payment' | 'partial-payment' | 'advance-or-refund';
  readonly agreementId?: string;
  readonly payerActorId?: string;
  readonly payeeActorId?: string;
  readonly evidenceSubAnchor?: string;
  readonly memo?: string;
}

export interface PassbookRow {
  readonly rowIndex: number;
  readonly dateYmd: string;
  readonly depositYen: number;
  readonly withdrawalYen: number;
  readonly statedBalanceYen: number;
}

export interface PassbookStatementRow extends PassbookRow {
  readonly memo: string;
}

export type PassbookImportDirection = 'deposits-only' | 'withdrawals-only' | 'both';

export interface PassbookTransactionBuildOptions {
  readonly direction: PassbookImportDirection;
  readonly sourceEvidenceId?: string;
  readonly agreementId?: string;
  readonly payerActorId?: string;
  readonly payeeActorId?: string;
  readonly depositKind?: ActualTransaction['kind'];
  readonly withdrawalKind?: ActualTransaction['kind'];
}

export interface PassbookTransactionCandidate {
  readonly rowIndex: number;
  readonly actualDateYmd: string;
  readonly amountYen: number;
  readonly flow: 'deposit' | 'withdrawal';
  readonly kind: ActualTransaction['kind'];
  readonly agreementId?: string;
  readonly payerActorId?: string;
  readonly payeeActorId?: string;
  readonly evidenceSubAnchor?: string;
  readonly memo: string;
}

export interface MnAllocation {
  readonly scheduledTxId: string;
  readonly actualTxId: string;
  readonly allocatedYen: number;
}

export interface ReconciledScheduleRow {
  readonly scheduledTxId: string;
  readonly dueDateYmd: string;
  readonly expectedAmountYen: number;
  readonly paidAmountYen: number;
  readonly unpaidAmountYen: number;
  readonly status: 'paid' | 'partial' | 'unpaid';
  readonly latestActualDateYmd: string | null;
}

export interface ContractPaymentLedgerEngine {
  expandPaymentSchedule(spec: PaymentAgreementSpec): Result<readonly ScheduledTransaction[]>;
  parsePassbookOcrText(rawText: string): Result<readonly PassbookRow[]>;
  parsePassbookStatement(rawText: string): Result<readonly PassbookStatementRow[]>;
  auditPassbookBalances(
    openingBalanceYen: number,
    rows: readonly PassbookRow[],
  ): Result<{ readonly balanced: boolean; readonly discrepancyRowIndexes: readonly number[] }>;
  buildTransactionsFromPassbookRows(
    rows: readonly PassbookStatementRow[],
    options: PassbookTransactionBuildOptions,
  ): Result<readonly PassbookTransactionCandidate[]>;
  reconcileMn(
    schedules: readonly ScheduledTransaction[],
    actuals: readonly ActualTransaction[],
    allocations: readonly MnAllocation[],
  ): Result<{
    readonly rows: readonly ReconciledScheduleRow[];
    readonly totalExpectedYen: number;
    readonly totalPaidYen: number;
    readonly totalUnpaidYen: number;
    readonly unallocatedActualYenByTx: Readonly<Record<string, number>>;
  }>;
}
