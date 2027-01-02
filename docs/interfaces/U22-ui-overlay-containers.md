# IF定義書 U-22: UiOverlayContainers（統一モーダル ＆ 2 層対応ドロワー部品・Rev.2）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiOverlayContainers.contract.ts`

## 1. 基本属性
- **責務ID**: `U-22`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-182`, `REQ-195`, `REQ-197`
- **選択理由**: 15 箇所に散在していた手書き `role="dialog"` および Z-Index 不統一の引き出しパネル（補助ドロワー・右 AI 相談パネル・モバイル最前面クイック登録/サイドバードロワー）を統一し、3 層空間シェルの厳密な層分離（モーダル＝最前面 `50`、ワークスペース内ドロワー＝中間層 `25`、モバイル最前面ドロワー＝最前面 `45`）を必須 Props で機械保証するため。
- **責務の要約**: 最前面中央モーダル `UiModalDialog`（`foregroundModal: 50`）および必須 `layer: 'middle' | 'foreground'` 指定ドロワー `UiDrawerPanel`（`middle: canvasMiddlePanel(25)` / `foreground: foregroundGlobalPopover(45)`・`position: fixed`＋クリック外閉鎖バックドロップ・`overscroll-contain`・`data-overlay-scroll-container="true"`）を純粋描画する。
- **非責務 (Non-Responsibilities)**: モーダル/ドロワー開閉状態の保持、確認対象業務アクションの実行。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiOverlayContainers.contract.ts` 定義の `UiModalDialogProps` / `UiDrawerPanelProps` / `UiDrawerLayer` を正とする。
- **必須 Props**:
  - `UiModalDialog`: `open`, `title`, `size`, `onClose`, `children`
  - `UiDrawerPanel`: `open`, `side`, **`layer`（`'middle' | 'foreground'`・非オプショナル必須）**, `title`, `onClose`, `children`
- **出力**: `open === false` のときは `null`。`open === true` 時は `role="dialog"`・`aria-modal`（モーダルまたは `layer === 'foreground'` ドロワー時）・Esc キー閉鎖・44px 閉じるボタン付コンテナを描画。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- モーダル/ドロワーの開閉状態管理、呼び出し用途に応じた `layer` 明示指定（ワークスペース内補助ドロワー・デスクトップ右 AI パネルは `'middle'`、モバイル最前面クイック登録/ナビゲーションドロワーは `'foreground'`）、内部フォーム送信・業務処理。
### 3.2 内部不変条件
- `UiModalDialog` は常に `WORKSPACE_LAYER_Z_INDEX.foregroundModal`（50）。
- `UiDrawerPanel` は `layer === 'middle'` 時 `WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel`（25・最前面 3 要素を覆わない）、`layer === 'foreground'` 時 `WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover`（45）を単一 `fixed inset-0` ラッパーへ適用し、同一ラッパー内でバックドロップとドロワー本体を描画することでモバイル上部ヘッダー/下部タブバー（`z=40`）より前面へ非遮蔽展開する（数値直書き・`WORKSPACE_LAYER_Z_INDEX.* ± N` 算術禁止）。`UiDrawerLayer` 型は `src/components/primitives/index.ts` から再エクスポートする。
- すべての `UiDrawerPanel` は `overscroll-contain`・`data-overlay-scroll-container="true"`・`data-drawer-layer={layer}` を備え、内部ホイールスクロールが背面キャンバスへ貫通しない。
- ヘッダータイトルは `min-w-0 truncate` で長文はみ出しを防止。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`WORKSPACE_LAYER_Z_INDEX`）・`U-17`（`UiIconButton`）。
- **交換境界**: 将来フォーカストラップやアニメーション強化を全モーダル/ドロワーへ一括適用する単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `UiModalDialog` / `UiDrawerPanel` に任意の数値 `zIndex` Props を外部公開する案。② `UiDrawerPanel` の `layer` をオプショナル（既定 `'middle'`）にする案。
- **棄却理由**: ① は 3 層空間シェルの階層破綻を再発させる。② は `AppShell` のモバイル最前面ドロワーが `layer` を渡し忘れてモバイルヘッダー/下部タブバー（`z=40`）の背後へ潜り込む欠陥を防ぐため、憲法の「必須 Props 原則」に従い `layer: UiDrawerLayer` を必須（非オプショナル）とした。
- **Rev.2（v2.7・`REQ-195`, `REQ-197`）**: `UiDrawerLayer` 導入、`UiDrawerPanelProps.layer` 必須化、`foreground` 時の単一 `fixed inset-0` ラッパー＋バックドロップ閉鎖・`data-drawer-layer` 属性（Phase 3 F-03 解消）を契約化。

## 6. ステータス（v2.7 Rev.2）
- **現在フェーズ**: v2.7 Rev.2 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
