# IF定義書 U-18: UiDropdownMenu ＆ UiPopoverPanel（統一メニュー・構造化ポップオーバー部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiDropdownMenu.contract.ts`

## 1. 基本属性
- **責務ID**: `U-18`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-186`
- **選択理由**: 各画面上部に並んでいた 10〜25 個のボタン羅列および手書き `top-full` ドロップダウンを根絶し、「説明文・アイコン・チェック状態を備えた構造化メニュー」と「絞り込み／設定パネル収容ポップオーバー」を 3 層空間シェルの Z-Index 階梯に厳密準拠させて統一するため。
- **責務の要約**: 構造化メニュー `UiDropdownMenu` および任意コンテンツ収容パネル `UiPopoverPanel` を、`WORKSPACE_LAYER_Z_INDEX`（`middle: canvasMiddlePopover(28)` / `foreground: foregroundGlobalPopover(45)`）・Esc 閉鎖・クリック外閉鎖・ゼロピル規律で純粋描画する。
- **非責務 (Non-Responsibilities)**: メニュー項目実行後の業務データ更新、フィルタ状態の永続化、`window.`/`document.` グローバルリスナ登録。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiDropdownMenu.contract.ts` 定義の `UiDropdownMenuProps` / `UiPopoverPanelProps` を正とする。
- **必須 Props**:
  - `UiDropdownMenu`: `triggerLabel`, `triggerAriaLabel`, `triggerVariant`, `triggerSize`, `items`, `placement`, `layer`（`middle` か `foreground` を必ず明示指定させ Z-Index 事故を防止）。
  - `UiPopoverPanel`: `open`, `onOpenChange`, `trigger`, `panelTitle`, `placement`, `layer`, `children`。
- **出力**: トリガー＋展開時のみ純粋透明バックドロップと `role="menu"` / `role="dialog"` 相当パネルを描画。`Esc` キー押下またはバックドロップクリックで必ず閉じる。
- **想定内エラー**: 例外を投げない全関数（`items` が空でもクラッシュせず安全描画）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- メニューが中間レイヤー（`layer="middle"`）か最前面グローバルナビ（`layer="foreground"`）かの指定。
- ライブ仮名マスク済みラベル・説明文の供給。

### 3.2 内部不変条件（部品内部で保証）
- `layer === 'middle'` は `WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover`（28）、`layer === 'foreground'` は `WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover`（45）のみを使用（数値直書き・算術禁止）。
- パネル本文は `max-h-[70dvh] overflow-y-auto overscroll-contain` を標準付与し、画面外はみ出しおよびキャンバスホイール貫通を防止。
- 全メニュー項目・トリガーは `min-h-[44px]`、ゼロピル、テーマトークン準拠。
- `window.` / `document.` / Store / Adapter 参照ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`WORKSPACE_LAYER_Z_INDEX`）・`U-17`（`UiButton` / `UiIconButton`）。
- **交換境界**: 将来 Floating UI 等の動的衝突回避配置へ切り替える際の単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `document.addEventListener('mousedown', ...)` を使う案。② `layer` を省略可能にして既定で最前面 Z-Index を使う案。
- **棄却理由**: ① は純粋 UI 部品の `document.` 禁止規約に違反する（純粋 React 透明バックドロップ＋`onKeyDown` Esc 処理で完全完結できる）。② は中間レイヤーのポップオーバーが最前面グローバルナビやメッセージエリアを覆う事故を再発させるため `layer` を必須化した。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
