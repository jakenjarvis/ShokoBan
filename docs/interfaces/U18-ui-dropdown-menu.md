# IF定義書 U-18: UiDropdownMenu ＆ UiPopoverPanel（ポータル対応統一メニュー・構造化ポップオーバー部品・Rev.2）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiDropdownMenu.contract.ts`

## 1. 基本属性
- **責務ID**: `U-18`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-186`, `REQ-195`, `REQ-197`
- **選択理由**: 各画面上部に並んでいた 10〜25 個のボタン羅列および手書き `top-full` ドロップダウンを根絶し、「説明文・アイコン・チェック状態を備えた構造化メニュー」と「絞り込み／設定パネル収容ポップオーバー」を 3 層空間シェルの Z-Index 階梯に厳密準拠させつつ、親要素の `overflow-hidden` / `overflow-x-auto` / スタッキング文脈による切り取り・背後潜り込みを React Portal＋`D-33.computeAnchoredPopoverLayout` で一括根治するため。
- **責務の要約**: 構造化メニュー `UiDropdownMenu` および任意コンテンツ収容パネル `UiPopoverPanel` を、`triggerRef.current.ownerDocument.body` への React Portal（`position: fixed`）・`D-33.computeAnchoredPopoverLayout` による上下反転（Flip）＆左右クランプ（Clamp）＆最大高/最大幅収容・`WORKSPACE_LAYER_Z_INDEX`（`middle: canvasMiddlePopover(28)` / `foreground: foregroundGlobalPopover(45)`）・Esc 閉鎖・クリック外閉鎖・トリガーへのフォーカス復帰・ゼロピル規律で純粋描画する。
- **非責務 (Non-Responsibilities)**: メニュー項目実行後の業務データ更新、フィルタ状態の永続化、配置幾何計算本体（`D-33` の責務）、グローバル `window.`/`document.` の直接参照。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiDropdownMenu.contract.ts` 定義の `UiDropdownMenuProps` / `UiPopoverPanelProps` を正とする（`UiPopoverPlacement = AnchoredPopoverPlacement`）。
- **必須 Props**:
  - `UiDropdownMenu`: `triggerLabel`, `triggerAriaLabel`, `triggerVariant`, `triggerSize`, `items`, `placement`, `layer`（`middle` か `foreground` を必ず明示指定させ Z-Index 事故を防止）。
  - `UiPopoverPanel`: `open`, `onOpenChange`, `trigger`, `panelTitle`, `placement`, `layer`, `children`。
- **出力**: トリガー＋展開時のみ `triggerRef.current.ownerDocument.body` へ React Portal で透明バックドロップと `role="menu"` / `role="dialog"` 相当パネルを `position: fixed` 描画する（テスト環境等で `ownerDocument.body` が未取得時のみ安全にインライン描画へフォールバック）。`Esc` キー押下（`stopPropagation` 付き）またはバックドロップクリックで必ず閉じ、閉鎖後にトリガー要素へフォーカスを復帰する。
- **想定内エラー**: 例外を投げない全関数（`items` が空、または `getBoundingClientRect` が `0×0` を返してもクラッシュせず安全描画）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- メニューが中間レイヤー（`layer="middle"`）か最前面グローバルナビ・オーバーレイ（`layer="foreground"`）かの指定。
- ライブ仮名マスク済みラベル・説明文の供給。

### 3.2 内部不変条件（部品内部で保証）
- `layer === 'middle'` は `WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover`（28）、`layer === 'foreground'` は `WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover`（45）のみを使用し、バックドロップとパネル本体は同一の定数値（DOM 順序：バックドロップ先・パネル後）で適用する（数値直書き・`WORKSPACE_LAYER_Z_INDEX.* ± N` 算術禁止）。
- 展開時の `left` / `top` / `maxWidth` / `maxHeight` は必ず `D-33.computeAnchoredPopoverLayout` で算出し、親の `overflow-hidden` / `overflow-x-auto` / 低 z-index スタッキング文脈から解放された `ownerDocument.body` 直下へ `position: fixed` 描画することで、ビューポート 4 辺完全収容・上下自動反転・狭幅左右クランプを保証する。
- 展開パネルルートへ `data-popover-portal="true"`（ポータル描画時）・`data-popover-layer={layer}`・`data-popover-placement={resolvedPlacement}` を付与し、単体テストおよび実ブラウザ `M-08` から配置状態を決定論的に検証可能とする。
- 展開中は `triggerRef.current?.ownerDocument.defaultView` 経由で `resize` / capture `scroll` / `keydown(Escape)` を購読し（アンマウント・閉鎖時に確実に解除）、スクロール・リサイズに追従再計算する。**グローバル識別子 `window.` / `document.` は一切直接参照しない**（`[UI/PURE-COMPONENT]` 厳守）。
- パネル本文は `overflow-y-auto overscroll-contain` を標準付与し、縦長メニューのスクロール到達性とキャンバスホイール貫通防止を保証する。
- 全メニュー項目・トリガーは `min-h-[44px]`、ゼロピル、テーマトークン準拠。
- Store / Adapter 参照ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`WORKSPACE_LAYER_Z_INDEX`, `computeAnchoredPopoverLayout`, `AnchoredPopoverPlacement`）・`U-17`（`UiButton` / `UiIconButton`）。
- **交換境界**: 全画面のドロップダウン・ポップオーバー描画・配置戦略を一括更新する単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① グローバル `window.` / `document.` を直接参照してポータル配置する案。② `position: absolute` のまま各呼び出し元画面の `overflow-hidden` を個別撤去して回る案。
- **棄却理由**: ① は `[UI/PURE-COMPONENT]` 規約に違反するため、React Ref 経由の `ownerDocument` / `defaultView` のみを使用する設計を採用した。② は `UiSheetTabBar` の `overflow-x-auto` や `UnifiedModelessWindowFrame` の `overflow-hidden`、`<main style={{ zIndex: 10 }}>` のスタッキング制約と構造的に両立しないため、`U-18` 一箇所でのポータル化＋`D-33` 純粋配置計算へ一元化した。
- **Rev.2（v2.7・`REQ-195`, `REQ-197`）**: React Portal（`ownerDocument.body`）描画・`D-33.computeAnchoredPopoverLayout` 連動・`defaultView` リサイズ/スクロール追従・Esc `stopPropagation` ＆フォーカス復帰・Phase 3 F-03 解消（z-index 算術禁止バックドロップ構造＆`data-popover-*` 属性）を契約化。

## 6. ステータス（v2.7 Rev.2）
- **現在フェーズ**: v2.7 Rev.2 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
