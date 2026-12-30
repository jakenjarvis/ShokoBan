# IF定義書 U-21: UiFormControls（基礎統一フォーム入力群部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiFormControls.contract.ts`

## 1. 基本属性
- **責務ID**: `U-21`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-188`
- **選択理由**: リポジトリ内 43 ファイルに散在していた生 `<input>`（251 件）・`<select>`（124 件）・`<textarea>`（43 件）および手書き `<option>` / 無検証 `as` キャストを根絶し、統一デザイン・44px タッチ基準・`aria-invalid`・正本カタログ型安全選択を一元強制するため。
- **責務の要約**: `UiTextField`・`UiTextArea`・正本カタログ限定 `UiSelect<T>`・`UiToggle`（checkbox / switch）の 4 基礎フォーム入力部品を純粋描画する。
- **非責務 (Non-Responsibilities)**: 業務バリデーションロジック・フォーム送信・暗号化保存。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiFormControls.contract.ts` 定義の 4 インターフェースを正とする。
- **必須 Props**:
  - `UiTextField`: `value`, `onChange`, `ariaLabel`
  - `UiTextArea`: `value`, `onChange`, `ariaLabel`
  - `UiSelect<T>`: `value`, `onChange`, `options`（`CatalogOption<T>[]`）, `ariaLabel`
  - `UiToggle`: `checked`, `onChange`, `label`
- **型安全選択保証**: `UiSelect<T>` は `onChange` 発火時に `options`（および `optionGroups`）内に実在する `opt.value` と一致検証した値のみコールバックへ渡し、無検証 `e.target.value as T` を構造的に排除する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- 業務バリデーション結果（`error` 文言）と正本カタログ `CatalogOption<T>[]` の供給。
### 3.2 内部不変条件
- 全コントロールが `min-h-[44px]`・`min-w-0 max-w-full`・`aria-invalid={Boolean(error)}`・`error` 時 `role="alert"` テキスト表示・ゼロピル・テーマトークン準拠。
- `UiSelect<T>` は `options` / `optionGroups` に存在しない DOM 値変更を無視し型安全を保証。
- Store / Adapter / DOM グローバル依存ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`CatalogOption<T>` 型契約のみ）。
- **交換境界**: 将来カスタムコンボボックス・日付ピッカー統一強化を行う際の単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 入力 4 種を 4 別ファイルへさらに細分化する案。
- **棄却理由**: 4 種はいずれもフォームラベル・エラー表示・枠線トークン・44px 基準を共有する単一の「基礎フォーム入力群」責務であり、過剰なファイル乱立を避け凝集度を高めた。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
