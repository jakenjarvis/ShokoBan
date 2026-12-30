# IF定義書 U-16: UnifiedTemporalExpressionPicker（統一時期・相対日時ピッカー共通部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/unifiedTemporalExpressionPicker.contract.ts`

## 1. 基本属性
- **責務ID**: `U-16`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-170`, `REQ-173`, `REQ-174`, `REQ-178`（`CHANGE-v2.4` `GAP-07` / `GAP-15`）
- **選択理由（なぜ独立部品か）**: 全 10 種の統一日時・相対時期表現（暦日 5 種＋`between` / `after` / `before` / `around`＋`unknown`・日時×全 9 種レコード混在端点・アンカー検索・タイトル最優先表示・自己参照/逆転のインライン検証）は、`U-02`（完全編集フォーム）と `ModelessWindowForms.tsx` 内の時系列対象クイック登録フォーム全 8 種（計 9 箇所）で完全対称に共有する必要がある独立した UI 状態・検証責務を持つため。
- **責務の要約**: `TemporalExpression` 判別共用体・全 9 種アンカー候補一覧・`D-33` 正本カタログ 2 種・自己 `refId`・無効状態・外部エラー・コンパクト密度フラグを受け取り、全 10 種切替・暦日入力・日時/記録ハイブリッド境界選択・アンカー絞り込み・`D-14` 準拠の即時プレビュー文およびインライン検証フィードバックを純粋描画する。
- **非責務 (Non-Responsibilities)**: ストア永続化・時系列関連エッジ双方向同期（`O-07`）、全 9 種エンティティからのアンカー候補収集やライブ仮名マスク変換（上位コンテナ／`D-19`）、フォーム全体の送信制御（`U-02` / `ModelessWindowForms`）。

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface TemporalPickerAnchorOption {
  readonly refId: string;
  /** ライブ仮名適用済みの人間向け短いタイトル */
  readonly title: string;
  /** 種別ラベル（例: '出来事', '前提・背景', '原本証跡'） */
  readonly kindLabel: string;
  /** 任意の参考日付要約（未設定・不要時は明示的に null） */
  readonly dateSummary: string | null;
}

export interface UnifiedTemporalExpressionPickerProps {
  /** 現在の統一日時表現（全 10 種判別共用体） */
  readonly value: TemporalExpression;
  /** 値変更コールバック（常に型安全な TemporalExpression 判別共用体を通知） */
  readonly onChange: (next: TemporalExpression) => void;
  /** 全 9 種エンティティの基準アンカー候補一覧（タイトル最優先・仮名適用済。selfRefId は部品内で自動除外） */
  readonly anchorOptions: readonly TemporalPickerAnchorOption[];
  /** 正本カタログ（D-33 TEMPORAL_EXPRESSION_KIND_CATALOG・全 10 種） */
  readonly expressionKindOptions: readonly CatalogOption<TemporalExpressionKind>[];
  /** 正本カタログ（D-33 TEMPORAL_BOUND_KIND_CATALOG・全 2 種: date / entity） */
  readonly boundKindOptions: readonly CatalogOption<TemporalBoundKind>[];
  /** 編集対象自身の refId（新規作成時は null。指定時はアンカー候補から自動除外し自己参照を防止） */
  readonly selfRefId: string | null;
  /** 送信中・読取専用時の全コントロールロックフラグ */
  readonly disabled: boolean;
  /** 親フォーム側からの追加検証エラー文言（なければ null。内部検証エラーと併せてインライン表示） */
  readonly externalValidationError: string | null;
  /** 狭幅モーダレスクイック登録窓向けコンパクト密度モード */
  readonly compact: boolean;
}

export const CALENDAR_DATE_PRECISIONS: readonly CalendarDatePrecision[] = [
  'second',
  'minute',
  'day',
  'month',
  'year',
] as const;

/**
 * 保存前バリデーション等に親フォーム（U-02 / クイック登録フォーム）も再利用できる純粋検証結果型。
 * 実装（`UnifiedTemporalExpressionPicker.tsx` のエクスポート関数 `evaluateTemporalExpressionPickerValidation`）は
 * `D-14.validateTemporalExpression` の契約規則と完全一致させる。
 */
export interface TemporalExpressionPickerValidationState {
  readonly isValid: boolean;
  readonly errorMessage: string | null;
}

export type TemporalExpressionPickerValidator = (
  value: TemporalExpression,
  selfRefId: string | null,
) => TemporalExpressionPickerValidationState;

// 実装モジュール `src/components/pure/UnifiedTemporalExpressionPicker.tsx` の名前付きエクスポート:
// export const evaluateTemporalExpressionPickerValidation: TemporalExpressionPickerValidator
```
- **入力 (Inputs)**: すべて必須（非オプショナル）の 9 Props。`expressionKindOptions` および `boundKindOptions` は `D-33` 正本カタログから供給され、部品内部に選択肢文字列をハードコードしない。
- **出力 (Outputs)**:
  - **種別切替（全 10 種）**: `expressionKindOptions` の `.map()` により全 10 種（`second` / `minute` / `day` / `month` / `year` / `between` / `after` / `before` / `around` / `unknown`）を選択可能にする。
    - 暦日 5 種へ切り替えたときは既存の `dateText`（暦日→暦日切替時）を極力引き継ぎ、非暦日からの切替時は `{ kind, dateText: '' }` を送出する。
    - 範囲・相対 4 種（`between` / `after` / `before` / `around`）へ切り替えたときの既定端点 `defaultBound` は決定論的に決定する：`selfRefId` を除外した有効 `anchorOptions` が 1 件以上あれば `{ kind: 'entity', refId: '' }`、0 件であれば `{ kind: 'date', dateText: '', precision: 'day' }` を既定値とする（既存 `lower` / `upper` / `anchor` が存在すれば優先再利用）。`between` は `{ kind: 'between', lower, upper }`、`after` は `{ kind: 'after', lower }`、`before` は `{ kind: 'before', upper }`、`around` は `{ kind: 'around', anchor }`、`unknown` は `{ kind: 'unknown' }` を送出する。
  - **ハイブリッド境界入力（`between` / `after` / `before` / `around`）**:
    - 各端点（`between` は「開始側（これより後）」と「終了側（これより前）」の 2 端点、`after` は下限、`before` は上限、`around` は基準点）ごとに `boundKindOptions` 由来の切替（`'date'` 暦日入力 ⇄ `'entity'` 事案内レコード選択）を提供する。
    - `kind === 'entity'` 時：
      - `anchorOptions` から `option.refId !== selfRefId` のみを抽出した候補一覧を表示する。
      - 候補が 0 件のときは「参照できる記録がまだありません（暦日での範囲指定は利用可能）」と明示案内し、`kind: 'date'` への切替を妨げない。
      - 候補絞り込み用の軽量アンカー検索入力（部品内ローカル状態。`query.trim().toLowerCase()` が `title` または `kindLabel` に部分一致する候補を表示、ただし現在選択中 `bound.refId` が存在する場合は見失い防止のため候補へ常時残す）を提供する。
      - 各 `<option>` ラベルはタイトル最優先表記（`${title}（${kindLabel}）` または日付要約付き）とし、管理 ID（`EVT-...` 等）を先頭表示・強調表示しない。
    - `kind === 'date'` 時：`props.expressionKindOptions` を `CALENDAR_DATE_PRECISIONS` でフィルタした暦日 5 精度選択肢（内部ハードコード 0 件）と日時テキスト入力（例：`2025-10-15` / `2025-10` / `2025`）を提供する。
  - **即時プレビュー文表示**: `D-14.formatTemporalExpressionLabel` 契約に準拠し、現在の入力値に対応する人間向け日本語プレビュー（例：`賃貸借契約締結 と 解約通知送付 の間` / `2025年10月15日 より後` / `時期未指定`）を常に表示する。
  - **インライン検証 ＆ 親フォーム連携**:
    - `evaluateTemporalExpressionPickerValidation(value, selfRefId)` は以下を検証し、違反時は日本語の具体的エラー文言を返す：
      1. 暦日 5 種：`dateText.trim()` が空、または当該精度に対する不正暦日（存在しない 2/30 等・形式違反）。
      2. `entity` 端点：`refId.trim()` が空、または `selfRefId !== null && refId.trim() === selfRefId.trim()`（自己参照）。
      3. `between`：両端がともに `entity` かつ同一 `refId`（同一記録指定）、または両端がともに `date` で下限が上限より後（暦日逆転）。
      4. `date` 端点：`dateText.trim()` が空または不正暦日。
      5. `unknown`：常に `isValid: true`。
    - 内部検証エラーまたは `externalValidationError` が存在するとき、`role="alert"` のインライン警告領域へ明示表示する（入力値は保持しクリアしない）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 事案内全 9 種エンティティからの `anchorOptions` 収集とライブ仮名マスク適用（`maskText` 済み `title` の注入）。
- `selfRefId` の正確な供給（既存編集時は対象 `refId`、新規作成時は `null`）。
- フォーム送信時の `evaluateTemporalExpressionPickerValidation` 結果確認（保存抑止）および保存後の `O-07.updateEntityTemporalExpression` 実行・時系列エッジ双方向同期（`REQ-171`）。
- 循環参照（複数ノードを跨ぐ A→B→A 等）のグラフ全体検証（`D-14` / `O-07` の責務。エラー時は `externalValidationError` 経由で本部品へ戻す）。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter / Hook 依存ゼロ、暗黙時刻（`Date.now()` / 引数なし `new Date()`）・乱数・禁止ブラウザ API（`window.alert`/`confirm`/`open`）・`window.`/`document.` 参照ゼロ。
- 日時表現 10 種・境界種別 2 種の選択肢ラベルを内部ハードコードせず、Props 経由の `expressionKindOptions` / `boundKindOptions` から描画する。
- `selfRefId` と一致する `anchorOptions` 項目を選択肢から常に除外する。
- `disabled === true` のときはすべての `<select>`・`<input>`・切替ボタンを `disabled` とし二重操作を防止する。
- ゼロピル規律（`rounded-full` 禁止）、全主要ボタン・入力コントロールの最小タッチ領域 `min-h-[44px]`、テーマトークン準拠（Hex/`rgba` 直書き禁止）、狭幅 375px / 19px フォント時の 1 カラム安全折返し。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `00-common-contracts`（`CalendarDatePrecision`, `TemporalBound`, `TemporalBoundKind`, `TemporalExpression`, `TemporalExpressionKind`）、`D-14`（`validateTemporalExpression`, `formatTemporalExpressionLabel`）、`D-33`（`CatalogOption`）。
- **交換境界**: 将来的に和暦直接入力補助・カレンダーポップアップ・複数範囲候補比較を追加する場合に本部品を拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `U-02`（`EntityFullEditorForm`）内部へ直書きされた時期入力 JSX を 8 つのクイック登録フォームへコピー＆ペーストする案。② クイック登録フォームには旧 6 粒度日付入力のみを残し、相対時期設定は保存後の完全編集窓（`U-02`）へ誘導する案。③ 検証ロジックを `U-16` 内部で独自再実装し `D-14` と二重管理する案。
- **棄却理由**: ① は 9 箇所への保守負債と検証・表記の乖離を招く。② は作成時と編集時でできることが異なる CRUD 非対称（`GAP-07`）を引き起こす。③ は `D-14` と UI の検証境界ズレ（Falsification 欠陥）を生むため、独立純粋 UI 部品 `U-16` として抽出し、`D-14` の検証・フォーマット契約と完全一致する設計とした。
- **v2.4 Rev.1 Phase 1 起草（REQ-178 / GAP-07, GAP-15）**: `CHANGE-v2.4` Phase 0C 全画面 UI 影響全数インベントリに基づき新規純粋 UI 部品 `U-16` として起草。
- **v2.4 Rev.1 Phase 3 リファクタリング記録（F-02 解消）**: 契約ファイルと `CALENDAR_DATE_PRECISIONS` / `TemporalExpressionPickerValidator` / `evaluateTemporalExpressionPickerValidation` シンボルを完全一致させ、暦日 5 精度の `expressionKindOptions` フィルタ導出規則・決定論 `defaultBound` 選択規則・アンカー検索時の選択中値保持規則を §2.1 へ厳密明記した。

## 6. ステータス（v2.4 Rev.1）
- **現在フェーズ**: v2.4 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
