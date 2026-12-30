# IF定義書: D-13 StatutoryClaimCalculator

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-13`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-finance`
- **目標契約ファイル**: `src/domain/finance/statutoryClaimCalculator.contract.ts`
- **選択理由**: 民法法定利率（3年ごと見直し）および民事訴訟費用等に関する法律（収入印紙代・少額訴訟60万円上限）という法令由来の整数円計算を独立して検証・改定可能にするため。
- **責務の要約**: 厳密整数円演算により、法定/約定遅延損害金（うるう年設定・1円未満切捨て）、少額訴訟60万円上限の一部請求判定、および訴額に応じた収入印紙代を算出する。
- **非責務 (Non-Responsibilities)**:
  - 契約予定展開・通帳残高検算・M:N 充当（`D-12` の責務）
  - 計算基準日の暗黙取得（`Date.now()` 禁止、必ず引数注入）
  - 個別事件における最終的な法的請求額の法的断定（弁護士法72条配慮）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type LeapYearDayCountMode = 'fixed-365' | 'actual-year-days';

export interface DelayDamagesInput {
  readonly principalYen: number;        // 非負整数円
  readonly annualRateBps: number;       // 300 = 年3.00% (0..20000 等の妥当範囲)
  readonly dueDateYmd: string;          // 弁済期日（起算日は原則翌日）
  readonly asOfDateYmd: string;         // 計算基準日（注入）
  readonly leapYearMode: LeapYearDayCountMode;
}

export interface DelayDamagesResult {
  readonly overdueDays: number;
  readonly delayDamagesYen: number; // 1円未満切捨て整数円
  readonly totalClaimYen: number;
}

export interface SmallClaimsCapEvaluation {
  readonly totalAmountYen: number;
  readonly capYen: 600000;
  readonly exceedsCap: boolean;
  readonly excessYen: number;
  readonly guidanceNote: string; // 一部請求（60万円上限）または通常訴訟移行の一般案内
}

export interface StatutoryClaimCalculator {
  calculateDelayDamages(input: DelayDamagesInput): Result<DelayDamagesResult>;
  evaluateSmallClaimsCap(principalClaimYen: number): Result<SmallClaimsCapEvaluation>;
  calculateCourtStampFee(claimAmountYen: number): Result<{ readonly claimAmountYen: number; readonly stampFeeYen: number }>;
}
```
- **入力 (Inputs)**: 未払元本（整数円）、年率（bps 整数）、弁済期日・計算基準日、うるう年計算モード、訴額。
- **出力 (Outputs)**: 遅延日数・遅延損害金（整数円）、60万円上限判定＆一部請求ガイド、収入印紙代（整数円）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 負数・非整数円、`annualRateBps < 0` または異常上限超過、不正日付文字列、訴額 `<= 0`（印紙代計算時）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 計算基準日（`asOfDateYmd`）および適用利率（法定年3%または約定利率）が呼び出し元から注入されること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 演算は `BigInt` 整数演算を用いて `floor(principalYen * annualRateBps * overdueDays / (10000 * denominatorDays))` を算出し、1円未満を厳密に切捨てる（浮動小数点丸め誤差ゼロ）。
- `asOfDateYmd <= dueDateYmd` の場合は遅延日数 `0`・遅延損害金 `0` 円とする。
- `actual-year-days` モード時は年跨ぎ区間の平年（365日）とうるう年（366日）を日割りで厳密按分する。
- 収入印紙代は民事訴訟費用等に関する法律別表第一の階段テーブルに厳密一致する（例：10万円以下 1,000円、〜60万円 6,000円、100万円 10,000円等）。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 民法法定利率の3年見直し改定や、民事訴訟費用等に関する法律の印紙代別表改定時に本部品のみ更新・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 浮動小数点 `Math.floor(principal * (rate / 100) * days / 365)` による簡易計算。
- **棄却理由**: 二進浮動小数点誤差により特定境界値で 1 円の誤差が生じるリスクがあるため、`BigInt` 整数演算を必須不変条件とした。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
