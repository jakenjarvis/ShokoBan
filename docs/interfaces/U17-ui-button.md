# IF定義書 U-17: UiButton ＆ UiIconButton（基礎統一ボタン部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiButton.contract.ts`

## 1. 基本属性
- **責務ID**: `U-17`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-188`（`CHANGE-v2.5` 基礎 11 カテゴリ）
- **選択理由**: 全 43 TSX ファイルに 664 箇所散在していた生 `<button>` 直書きを廃止し、見栄え・44px タッチ領域・ゼロピル規律・フォーカスリング・無効/読込/選択状態（`aria-pressed`）を単一正本部品へ集約するため。
- **責務の要約**: 5 役割トーン（`primary` / `secondary` / `ghost` / `danger` / `accent`）× 3 サイズ（`sm` / `md` / `lg`）の統一ボタン `UiButton` および必須 `ariaLabel` 付アイコンボタン `UiIconButton` を純粋描画する。
- **非責務 (Non-Responsibilities)**: ビジネスロジック実行、Store/Adapter 参照、ツールチップ状態の独自管理、確認ダイアログ起動。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiButton.contract.ts` 定義の `UiButtonProps` / `UiIconButtonProps` を正とする。
- **必須 Props**: `UiButton` は `variant` / `size` / `children`。`UiIconButton` は `variant` / `size` / `icon` / `ariaLabel`（アクセシビリティラベル欠落をコンパイル時封殺）。
- **出力**: 純粋 React 要素（`<button type={type ?? 'button'}>`）。`loading === true` 時は `disabled` かつ `aria-busy="true"`、`active !== undefined` 時は `aria-pressed={active}` を付与。
- **想定内エラー**: 例外を投げない全関数（Total Component）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 押下時のビジネス処理・実行前ガード判定（`D-33.evaluateActionPreconditions`）と `disabled` / `loading` 状態の供給。
- ライブ仮名マスク済ラベルの供給。

### 3.2 内部不変条件（部品内部で保証）
- すべてのサイズで `min-h-[44px]`（`UiIconButton` は `min-w-[44px] min-h-[44px]`）を満たしモバイル 44px タッチ基準を厳守。
- ゼロピル規律（`rounded-full` 禁止・`rounded-md` / `rounded-lg` のみ）・テーマセマンティックトークン使用（Hex/`rgba` 直書きゼロ）・ライト／ダーク両対応。
- `type` 未指定時は必ず `'button'` とし、フォーム内での意図しない `submit` 暴発を防止。
- Store / Adapter / Orchestrator / Hook / `window.` / `document.` / 暗黙時刻依存ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（最下層基礎部品）。
- **交換境界**: 全画面のボタントーン体系・フォーカス可視化・モーション規定を一括改定する際の単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① Tailwind CSS クラス文字列ヘルパーのみ提供して生 `<button>` を許容する案。② `UiIconButton` の `ariaLabel` をオプショナルにする案。
- **棄却理由**: ① では `[UI/FOUNDATION-ONLY]` 機械検証で独自ボタン再侵入を封殺できない。② はスクリーンリーダー・テストのアクセシビリティ欠陥を生むため必須 Props 化した。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
