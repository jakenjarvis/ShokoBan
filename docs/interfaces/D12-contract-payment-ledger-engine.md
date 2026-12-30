# IF定義書: D-12 ContractPaymentLedgerEngine (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-12`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-finance`
- **目標契約ファイル**: `src/domain/finance/contractPaymentLedgerEngine.contract.ts`
- **選択理由**: 契約条件からの予定取引展開・通帳残高検算・M:N 充当突合という会計/取引台帳の不変条件を、法定利率改正やファイル I/O から分離して厳密検証するため。
- **責務の要約**: 契約条件（`AGR-`）からの支払予定 `TX-` 展開（月末クランプ付）、通帳明細の自動残高検算、M:N 予定⇄実績充当突合、および支払経過・未払残高一覧表データを算出する。
- **非責務 (Non-Responsibilities)**:
  - 法定/約定遅延損害金・60万円上限・収入印紙代の算出（`D-13` の責務）
  - CSV/Excel ファイルの読込/書出 I/O・通帳 OCR 実行（`B-09`, `B-11` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type PaymentScheduleType =
  | 'unset'
  | 'installment'
  | 'lump-sum'
  | 'monthly-recurring'
  | 'milestone'
  | 'on-demand'
  | 'other';

export interface PaymentAgreementSpec {
  readonly agreementId: string; // AGR-NNN
  readonly startDateYmd: string; // YYYY-MM-DD
  readonly installmentCount: number; // 1..600（scheduleType === 'lump-sum' の場合は 1 固定）
  readonly monthlyDueDay: number; // 1..31
  readonly amountYenPerInstallment: number; // 正整数円
  readonly scheduleType?: PaymentScheduleType; // 既定 'installment'
  readonly maturityDateYmd?: string | null; // 任意満期日（YYYY-MM-DD、指定時は startDateYmd 以上かつ展開最終期日以上）
  readonly basisRef?: string; // 任意根拠証跡統一ID（E-NNN / MSG-YYYYMMDD-NNNN / DOC-NNN、任意サブアンカー付）
  readonly terminationClauseRef?: string; // 任意解除・期限の利益喪失条項アンカー（例: E-001#clause5 または #clause5）
  readonly payerActorId?: string; // 任意支払者 ACT-NNN
  readonly payeeActorId?: string; // 任意受取者 ACT-NNN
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
  readonly amountYen: number; // 正整数円
  readonly kind: 'actual-payment' | 'partial-payment' | 'advance-or-refund';
  readonly agreementId?: string; // 任意紐づけ契約 AGR-NNN
  readonly payerActorId?: string; // 任意支払者 ACT-NNN
  readonly payeeActorId?: string; // 任意受取者 ACT-NNN
  readonly evidenceSubAnchor?: string; // e.g. E-001#row12
  readonly memo?: string; // 任意摘要・メモ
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
  readonly sourceEvidenceId?: string; // 任意 E-NNN（指定時は `${sourceEvidenceId}#row${row.rowIndex}` を自動付与）
  readonly agreementId?: string; // 任意 AGR-NNN
  readonly payerActorId?: string; // 任意 ACT-NNN
  readonly payeeActorId?: string; // 任意 ACT-NNN
  readonly depositKind?: ActualTransaction['kind']; // 既定 'actual-payment'
  readonly withdrawalKind?: ActualTransaction['kind']; // 既定 'advance-or-refund'
}

export interface PassbookTransactionCandidate {
  readonly rowIndex: number;
  readonly actualDateYmd: string;
  readonly amountYen: number; // 正整数円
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
```
- **入力 (Inputs)**: 契約条件（支払形態・満期日・根拠証跡・解除条項アンカー・支払/受取者任意指定含む）、通帳 OCR テキスト／銀行 CSV テキスト、通帳明細行・期首残高、一括 `TX-` 候補生成オプション、予定 `TX`・実績 `TX`・M:N 充当リスト。
- **出力 (Outputs)**: 月末クランプ済予定 `TX` 一覧、構造化通帳明細行（`PassbookRow[]` / 摘要付 `PassbookStatementRow[]`）、残高検算結果、一括登録用 `PassbookTransactionCandidate[]`、突合済支払状況一覧表データ。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 非整数または負数の金額、`monthlyDueDay` が `1..31` 外、`installmentCount < 1`（または `scheduleType === 'lump-sum'` かつ `installmentCount !== 1`）、不正な暦日文字列、`maturityDateYmd < startDateYmd` または展開最終予定日が `maturityDateYmd` 超過、不正な `basisRef` / `terminationClauseRef`（`#clause[1-9]\d*` 形式違反）/ `AGR-` / `ACT-` / `E-` ID 形式、同一の `payerActorId === payeeActorId`、空または解析可能行 0 件の通帳テキスト、入出金対象候補 0 件の明細行集合。
  - `INVARIANT_VIOLATION`: 存在しない `scheduledTxId`/`actualTxId` への充当、実績額または予定額を超過する過剰充当。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 対象事案の契約条件・実取引一覧・銀行 CSV / PDF 抽出済テキスト・手動または自動充当マッピングが供給されること。
- 残高不一致の通帳明細を強制取込するか否かの利用者承認判断、および `TX-` 統一 ID 採番（`D-05`）・CK 暗号化永続化は呼び出し元（`O-07`）が担うこと。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 全金額は安全な非負整数円（`Number.isSafeInteger(v) && v >= 0`）で演算し、浮動小数点誤差を構造的に排除する。
- 約定日 `31` が 2月・4月・6月・9月・11月へ展開される場合は必ず当該月の末日へクランプする（うるう年2月29日対応）。
- `expandPaymentSchedule` は全 `scheduleType`（省略時既定 `'installment'` / `'unset'` / `'lump-sum'` / `'monthly-recurring'` / `'milestone'` / `'on-demand'` / `'other'`、未知値は `INVALID_INPUT`）で共通の月加算＋月末クランプ式 `dueDateYmd(i) = (startYear, startMonth + i, min(monthlyDueDay, daysInMonth))`（`i = 0 .. installmentCount - 1`）を適用し、`'lump-sum'` 指定時は `installmentCount === 1` を厳格強制する。`maturityDateYmd` 指定時（`!== undefined && !== null`）は厳密暦日・`maturityDateYmd >= startDateYmd`・全展開 `dueDateYmd <= maturityDateYmd` を検証する。
- 任意指定 ID・アンカー形式は次の厳密正規表現を適用し、空文字・空白・違反形式は `INVALID_INPUT` とする：
  - `basisRef`: `^(?:E-\d{3,}|MSG-\d{8}-\d{4}|DOC-\d{3,})(?:#[A-Za-z0-9_-]+)?$`
  - `terminationClauseRef`: `^(?:(?:E-\d{3,}|DOC-\d{3,}|MSG-\d{8}-\d{4}))?#clause[1-9]\d*$`（`#clause0`・`#` 欠落は拒否）
  - `agreementId`（`ActualTransaction` / `PassbookTransactionBuildOptions`）: `^AGR-\d{3,}$`
  - `payerActorId` / `payeeActorId`: `^ACT-\d{3,}$`（双方指定時は `payerActorId !== payeeActorId` を強制）
  - `sourceEvidenceId`（`PassbookTransactionBuildOptions`）: `^E-\d{3,}$`
- `parsePassbookStatement` / `parsePassbookOcrText` は先頭 UTF-8 BOM（`\uFEFF`）を除去し、RFC 4180 準拠のダブルクォート囲み CSV セル（例: `"50,000"`, `"振込, 山田"`、セル内エスケープ `""` を `"` に復元）および全角数字・記号（`０-９`, `，`, `￥`）を正規化したうえで、CSV/TSV 形式（5列 `日付,摘要,入金,出金,残高` または 4列 `日付,入金,出金,残高`）および自由形式の日本語通帳 OCR 行（西暦・和暦 `R`/`令和`/`H`/`平成`＋整数円数値トークン）を決定論的に解析し、1始まりの連番 `rowIndex` を付与する。`parsePassbookStatement` は正規化済摘要 `memo` を保持し、`parsePassbookOcrText` は後方互換のため `PassbookRow` 5項目のみ返却する。
- 通帳検算は `prevBalance + depositYen - withdrawalYen === statedBalanceYen` を全行厳密検証し、1円でも不一致の行番号を報告する。
- `buildTransactionsFromPassbookRows` は金額 `0` の入出金をスキップし、`direction`（`'deposits-only'` / `'withdrawals-only'` / `'both'`、未知値は `INVALID_INPUT`）に従い正整数円のみを `PassbookTransactionCandidate` へ決定論変換する（同一行に双方正値かつ `'both'` の場合は入金→出金の順で 2 件生成）。`sourceEvidenceId` 指定時は `${sourceEvidenceId}#row${row.rowIndex}` を自動付与し、抽出結果が 0 件なら `INVALID_INPUT` を返す。
- `reconcileMn` は `totalExpectedYen === totalPaidYen + totalUnpaidYen` を常に保証し、`actuals` に任意設定された `agreementId` / `payerActorId` / `payeeActorId` の形式整合および支払者・受取者不一致を検証する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（暦日計算は引数指定 `Date.UTC` のみ使用）。
- **交換境界**: 民法法定充当（費用→利息→元本）の自動充当ポリシーや金融機関別専用 CSV 方言プリセットを追加する場合に分離・拡張する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 旧 `D-05 (financialLedger)` のように法定遅延損害金・60万円上限・収入印紙代を同一部品に混在させる案。② `PaymentsLedgerView.tsx` 内で通帳 OCR / 銀行 CSV を正規表現解析し直接 `FinancialTransaction` を組み立てる案。③ 既存の `PassbookRow` に `memo` フィールドを直接追加する案。
- **棄却理由**: ① 取引台帳の会計整合と法改正による法定請求額計算は変更理由が異なるため `D-12` と `D-13` へ分離した。② GUI 全面改修時の再実装を不要にするため、銀行 CSV クォート解析・摘要抽出・一括 `TX-` 候補生成までを純粋ドメイン部品 `D-12` へ収容した。③ 既存契約テストと後方互換性を維持しつつ摘要保持を追加するため `PassbookStatementRow` を独立公開した。
- **v1.6 Rev.2 Phase 1 改定（REQ-112）**: 支払形態 `PaymentScheduleType` へ `'unset'` / `'milestone'` / `'on-demand'` / `'other'` を追加拡充し、未分類登録および出来高/随時払に対応。

## 6. ステータス（v1.6 Rev.2）
- **現在フェーズ**: v1.6 Rev.2 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。


