# IF定義書: B-11 PaymentExcelExportAdapter

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-11`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-export`
- **目標契約ファイル**: `src/adapters/export/paymentExcelExportAdapter.contract.ts`
- **選択理由**: 支払経過・未払残高・遅延損害金計算書の Excel（`.xlsx`）ワークブックバイナリ生成を、金銭計算ドメインロジックおよび PDF/ZIP 出力から独立隔離するため。
- **責務の要約**: 支払経過・未払残高・遅延損害金計算書の構造データから Excel（`.xlsx`）ワークブックバイナリを生成する。
- **非責務 (Non-Responsibilities)**:
  - 支払突合・遅延損害金・印紙代の金額計算（`D-12`, `D-13` の責務）
  - ブラウザダウンロードトリガー（UI 層の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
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
```
- **入力 (Inputs)**: 事案タイトル（仮名適用済可）、計算基準日、突合済行一覧、合計未払元本・遅延損害金・印紙代。
- **出力 (Outputs)**: 有効な OOXML `.xlsx` バイナリ（ZIP マジックバイト `PK` 開始 `Uint8Array`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空 `caseTitle`、非整数金額。
  - `EXTERNAL_IO_ERROR`: Excel ライブラリ生成障害。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 仮名出力時は `caseTitle` 等が `D-19` で置換済みであり、全金額が `D-12`/`D-13` で算出済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- テキストセル先頭の `=`, `+`, `-`, `@` による Excel 数式インジェクションを安全に文字列リテラル化する。
- 金額セルは整数数値型（通貨書式 `#,##0`）で格納し、合計サマリシートおよび免責注記行を含める。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-12`, `D-13`（型契約）。
- **交換境界**: Excel 生成ライブラリ（`xlsx` / `exceljs` 等）を差し替える際に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 旧 `B-07` 内に PDF/ZIP と一緒に同居させる案。
- **棄却理由**: `.xlsx` 出力ライブラリはバンドルサイズが大きく遅延読み込み対象としても独立性が高いため、`B-11` へ分離した。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
