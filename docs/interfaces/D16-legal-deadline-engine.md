# IF定義書: D-16 LegalDeadlineEngine (Rev.3)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-16`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-timeline`
- **目標契約ファイル**: `src/domain/timeline/legalDeadlineEngine.contract.ts`
- **選択理由**: 法的期限・消滅時効・裁判期日（`DDL-`）の残日数・切迫アラート計算を、現在日時の暗黙参照なしで厳密検証するため。
- **責務の要約**: 法的期限・消滅時効・除斥期間・控訴/不服申立・クーリングオフ・支払期限等（`DDL-`・正規11分類［`'unset'`・`'other'` 含む］＋旧互換2エイリアス＝計13値）の起算出来事・根拠法令からの満了日計算、基準日からの残日数カウントダウン、および切迫アラート水準を判定する。
- **非責務 (Non-Responsibilities)**:
  - `Date.now()` の暗黙参照（基準日は必ず引数注入）
  - 消滅時効の最終的な起算点・完成猶予/更新の法的断定（弁護士法72条免責を必ず付記）
  - プッシュ通知・メール送信 I/O

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type DeadlineUrgency = 'overdue' | 'critical-7d' | 'warning-30d' | 'upcoming-90d' | 'normal';

export type CanonicalLegalDeadlineCategory =
  | 'unset'
  | 'statute-of-limitations'
  | 'exclusion-period'
  | 'appeal'
  | 'submission'
  | 'court-date'
  | 'notice-response'
  | 'cooling-off'
  | 'contract-cancellation'
  | 'payment-due'
  | 'other';

export type LegacyLegalDeadlineCategoryAlias = 'submission-due' | 'court-hearing';
export type LegalDeadlineCategory = CanonicalLegalDeadlineCategory | LegacyLegalDeadlineCategoryAlias;

export const CANONICAL_LEGAL_DEADLINE_CATEGORIES: readonly {
  readonly value: CanonicalLegalDeadlineCategory;
  readonly label: string;
}[]; // 正規 11 種単一正本カタログ（旧エイリアス submission-due / court-hearing は新規UI選択肢へ出さない）

export interface LegalDeadlineRecord {
  readonly deadlineId: string; // DDL-YYYYMMDD-NNN
  readonly title: string;
  readonly description?: string;
  readonly category: LegalDeadlineCategory;
  readonly dueDateYmd: string;
  readonly triggerEntityId?: string; // EVT- / TX-
  readonly basisLawId?: string;      // LAW-
  readonly involvedActorIds?: readonly string[];
  readonly completed: boolean;
}

export interface EvaluatedDeadline {
  readonly deadlineId: string;
  readonly dueDateYmd: string;
  readonly remainingDays: number; // 負数は超過日数
  readonly urgency: DeadlineUrgency;
  readonly disclaimerNote: string;
}

export interface LegalDeadlineEngine {
  evaluateDeadlines(
    deadlines: readonly LegalDeadlineRecord[],
    asOfDateYmd: string,
  ): Result<readonly EvaluatedDeadline[]>;
  computeDueDateByYears(triggerDateYmd: string, years: number): Result<string>;
  normalizeCategory(raw: string): CanonicalLegalDeadlineCategory;
  isCanonicalCategory(raw: string): raw is CanonicalLegalDeadlineCategory;
}
```
- **入力 (Inputs)**: 法的期限レコード一覧（`category` は未設定 `'unset'` および `'other'` を含む 13 種）、計算基準日（`YYYY-MM-DD`）、起算日および年数。
- **出力 (Outputs)**: 残日数・切迫水準・免責注記付き評価結果（切迫順ソート）、満了目安日。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 不正な暦日文字列（例：`2026-02-30`）、`years <= 0` または非整数、未定義の `category`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 評価基準日（`asOfDateYmd`）が `ClockPort` 等から注入されること。
- 完了済期限を表示対象に含めるかどうかの UI フィルタ。
- 未設定（`'unset'`）レコードを AI 分類提案の対象とするかどうかのオーケストレータ判断。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 日数差分はすべて UTC 暦日ベースの厳密整数日（サマータイム等の影響ゼロ）で算出する。
- 2月29日起算の年加算で平年に到達した場合は2月28日（月末クランプ）とする。
- `category` は `LegalDeadlineCategory` の 13 種（`'unset'`・`'other'` および後方互換キー `'submission-due'`/`'court-hearing'` を含む）のみを受理し、未知の値は `INVALID_INPUT` で拒否する。
- 消滅時効（`'statute-of-limitations'`）・除斥期間（`'exclusion-period'`）・控訴/不服申立（`'appeal'`）・クーリングオフ（`'cooling-off'`）を含むすべての評価結果に「起算点・更新事由・法定期限の最終判断は弁護士または裁判所へ確認」旨の一般免責注記を付与する。

- `normalizeCategory(raw)` は `'submission-due' -> 'submission'`、`'court-hearing' -> 'court-date'` へ正規化し、正規 11 種以外の未知値は `'unset'` へ安全フォールバックする（`REQ-144`, `REQ-155`）。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 裁判所休庁日（祝日・年末年始）補正や時効種別プリセットを拡充する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 時系列エンジン `D-14` の末尾に時効カウントダウン関数を同居させる旧構成。また `'unset'` を許容せず初回登録時に強引に分類選択を強制する案、および UI 側でハードコード配列に旧エイリアス `submission-due` 等を混在させる案。
- **棄却理由**: 過去の時系列順序付けと未来の法的期限・時効リスク管理は責務と変更理由が異なるため分離した。v1.9 Rev.3（`REQ-144`, `REQ-155`）ではハードコーディング禁止規範に基づき、正規 11 種カタログ `CANONICAL_LEGAL_DEADLINE_CATEGORIES` と `normalizeCategory` を `D-16` の単一正本として公開した。

- **v1.9 Rev.3 Phase 3 リファクタリング記録（F-06 解消）**: §1 要約文の分類数表現を「正規 11 分類（`'unset'`・`'other'` 含む）＋旧互換 2 エイリアス＝計 13 値」へ厳密化した。

## 6. ステータス（v1.9 Rev.3）
- **現在フェーズ**: v1.9 Rev.3 Phase 3 リファクタリング完了（Phase 2 再監査待ち）。
