# IF定義書 U-22: UiOverlayContainers（統一モーダル ＆ 中間レイヤードロワー部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiOverlayContainers.contract.ts`

## 1. 基本属性
- **責務ID**: `U-22`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-182`
- **選択理由**: 15 箇所に散在していた手書き `role="dialog"` および Z-Index 不統一の引き出しパネル（補助ドロワー・右 AI 相談パネル）を廃止し、3 層空間シェルの厳密な層分離（モーダル＝最前面 `50`、ドロワー＝中間層 `25`）を機械保証するため。
- **責務の要約**: 最前面中央モーダル `UiModalDialog`（`foregroundModal: 50`）および中間レイヤー引き出しパネル `UiDrawerPanel`（`canvasMiddlePanel: 25`・`overscroll-contain`・`data-modeless-window="true"` 相当のホイール遮断）を純粋描画する。
- **非責務 (Non-Responsibilities)**: モーダル開閉状態の保持、確認対象業務アクションの実行。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiOverlayContainers.contract.ts` 定義の `UiModalDialogProps` / `UiDrawerPanelProps` を正とする。
- **必須 Props**:
  - `UiModalDialog`: `open`, `title`, `size`, `onClose`, `children`
  - `UiDrawerPanel`: `open`, `side`, `title`, `onClose`, `children`
- **出力**: `open === false` のときは `null`。`open === true` 時は `role="dialog"`・`aria-modal`（モーダル時）・Esc キー閉鎖・44px 閉じるボタン付コンテナを描画。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- モーダル/ドロワーの開閉状態管理、内部フォーム送信・業務処理。
### 3.2 内部不変条件
- `UiModalDialog` は常に `WORKSPACE_LAYER_Z_INDEX.foregroundModal`（50）。
- `UiDrawerPanel` は常に `WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel`（25）かつ `overscroll-contain`・`data-overlay-scroll-container="true"` を備え、最前面 3 要素を覆わず、内部ホイールスクロールが背面キャンバスへ貫通しない。
- ヘッダータイトルは `min-w-0 truncate` で長文はみ出しを防止。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`WORKSPACE_LAYER_Z_INDEX`）・`U-17`（`UiIconButton`）。
- **交換境界**: 将来フォーカストラップやアニメーション強化を全モーダル/ドロワーへ一括適用する単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: `UiModalDialog` に `zIndex` 数値 Props を外部公開する案。
- **棄却理由**: 呼び出し元による任意 Z-Index 指定を許すと 3 層空間シェルの階層破綻が再発するため、部品内部で `WORKSPACE_LAYER_Z_INDEX` 定数へ固定した。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
