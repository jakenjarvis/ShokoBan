# IF定義書 U-20: UiCommandBar（中間レイヤー上部 1 行スリムコマンドバー部品・Rev.1）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/primitives/uiCommandBar.contract.ts`

## 1. 基本属性
- **責務ID**: `U-20`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-primitives`）
- **対象要件**: `REQ-181`, `REQ-186`
- **選択理由**: 旧 54px 空ドック帯（`shokoban-canvas-dock-slot`）および 350〜500px を占有していた多段ボタン羅列ツールバーを廃止し、全 12 種ワークスペースシートの中間レイヤー上部を均一な 1 行スリムバーへ構造統一するため。
- **責務の要約**: 左スロット（シート主制御）、任意中央スロット、右スロット（検索・絞り込み・追加・メニュー集約）を中間レイヤー HUD（`WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud: 20`）上の 1 行バーとして純粋描画する。
- **非責務 (Non-Responsibilities)**: 個別シートのコマンド内容決定、ポップオーバー状態管理、ツールバー業務処理。

## 2. 契約 (Contract)
### 2.1 シグネチャ
`src/components/primitives/uiCommandBar.contract.ts` 定義の `UiCommandBarProps` を正とする。
- **必須 Props**: `ariaLabel`, `leadingSlot`, `trailingSlot`。
- **出力**: `role="toolbar"`・`zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud`・最小高 48px・横幅不足時は破綻なく折返し収容するコンパクトバー。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト
- アクティブシートに応じた操作群（`UiDropdownMenu` / `UiPopoverPanel` / `UiButton`）の組み立て。
### 3.2 内部不変条件
- 常に中間レイヤー `canvasMiddleHud`（20）に留まり、最前面 3 要素（35/38/40）を覆わない。
- `min-w-0`・テーマトークン準拠・ゼロピル・外部依存ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`WORKSPACE_LAYER_Z_INDEX`）。
- **交換境界**: 将来コマンドパレット統合やレスポンシブ自動オーバーフローメニュー化を行う際の単一交換点。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 各シートコンポーネント内に `<div className="flex ...">` を手書き配置する案。
- **棄却理由**: シートごとに高さ・背景・枠線・Z-Index・折返し規則がバラつき「上部メニューが場所を取りすぎる」問題が再発するため基礎部品化した。

## 6. ステータス（v2.5 Rev.1）
- **現在フェーズ**: v2.5 Rev.1 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
