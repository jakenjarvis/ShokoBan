# IF定義書 U-11: UnifiedModelessWindowFrame（3層中間レイヤー4配置モード切替モーダレス窓フレーム・Rev.5）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/unifiedModelessWindowFrame.contract.ts`

## 1. 基本属性
- **責務ID**: `U-11`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-147`, `REQ-154`, `REQ-155`, `REQ-156`, `REQ-157`, `REQ-181`, `REQ-182`, `REQ-185`, `REQ-187`, `REQ-195`, `REQ-197`
- **選択理由（なぜ独立部品か）**: キャンバス上に任意サイズで並べてズーム/パン連動参照できる利点（`canvas` 配置）を全窓で活かしつつ、画面上固定浮動（`viewport`）・画面端ドッキング（`dock-left` / `dock-right` / `dock-bottom`）・メイン領域最大化（`maximized`）の 4 配置モードを 1 クリック切替でき、かつ収納メニュー（HUD）や他ウィンドウとの層構造競合を起こさない統一フレームを独立純粋 UI 部品として標準化するため。
- **責務の要約**: `ModelessWindowInstance`・最大化境界 `maximizedBounds`・実効 `effectiveZIndex`・配置モードカタログ `placementOptions`・`canPlaceOnCanvas`・`canvasScale` を受け取り、配置に応じた `absolute` / `fixed` 描画、ドラッグ移動（`canvas` 時は `canvasScale` でポインタ移動量を除算補正）、通常リサイズ・ドッキング辺リサイズ、配置切替ボタン、前面フォーカス・最小化・最大化/元に戻す・閉じる操作、および `@container` レスポンシブ本文枠を純粋描画する。
- **非責務**: 複数窓（最大 6 窓）の配置・クランプ・ドッキング寸法計算・最大化境界計算（右 AI パネル展開時は `Col 2` 内へ収容）・z-index 採番（`D-33` の責務）、窓配列状態保持・マウント先（キャンバス層 vs ビューポート Portal）の振分け（上位コンテナ／`O-05` の責務）。

## 2. 契約 (Contract)
```ts
export interface UnifiedModelessWindowFrameProps {
  readonly instance: ModelessWindowInstance;
  readonly maximizedBounds: ModelessWindowBounds;
  readonly effectiveZIndex: number;
  readonly placementOptions: readonly CatalogOption<ModelessWindowPlacement>[];
  /** 非キャンバス画面（時系列・精算・提出等）では `'canvas'` 配置を無効化する */
  readonly canPlaceOnCanvas: boolean;
  /** `placement === 'canvas'` 時の現在ズーム倍率（ドラッグ・リサイズ移動量補正用） */
  readonly canvasScale?: number;
  readonly subtitle?: string | null;
  readonly children: ReactNode;
  readonly onFocus: (windowId: string) => void;
  readonly onMove: (windowId: string, nextX: number, nextY: number) => void;
  readonly onResize: (windowId: string, nextWidth: number, nextHeight: number) => void;
  readonly onChangePlacement: (windowId: string, nextPlacement: ModelessWindowPlacement) => void;
  readonly onResizeDock?: (windowId: string, nextDockSizePx: number) => void;
  readonly onToggleMinimize: (windowId: string) => void;
  readonly onToggleMaximize: (windowId: string) => void;
  readonly onClose: (windowId: string) => void;
}
```
- **入力**: 窓状態 `instance`、`D-33.computeMaximizedModelessBounds` で算出した `maximizedBounds`、`D-33` 由来 `effectiveZIndex`、配置モード正本カタログ `placementOptions`、キャンバス配置可否 `canPlaceOnCanvas`、任意の `canvasScale`・`subtitle`、子要素、移動/リサイズ/配置切替/ドック辺リサイズ/最小化/最大化/フォーカス/閉じるコールバック。
- **出力**: 枠クリック・ポインタダウンで `onFocus`、タイトルバードラッグで `onMove`、リサイズハンドルドラッグで `onResize`、配置切替操作で `onChangePlacement`、ドッキング境界ドラッグで `onResizeDock`、各ヘッダーボタン押下で `onToggleMinimize` / `onToggleMaximize` / `onClose` を通知する。
- **レイアウト・層構造契約**:
  - `instance.placement === 'canvas'` かつ非最大化時: `position: absolute` でキャンバス座標系（`instance.bounds`）に配置し、ドラッグ・リサイズ時の画面移動量（`dx / dy`）を `canvasScale ?? 1` で補正して `onMove` / `onResize` へ渡す。
  - `instance.placement === 'viewport'` かつ非最大化時: `position: fixed` で `instance.bounds` と `zIndex: effectiveZIndex`（**厳密 3 層空間シェル中間レイヤー `WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel`［`25`］帯**。最前面 3 要素 `35..50` より常に下位）を適用する。
  - `instance.placement` が `dock-left` / `dock-right` / `dock-bottom` かつ非最大化時: `position: fixed` で指定画面端へドッキングし、`dockSizePx` を反映するとともに内側境界へリサイズハンドル（`onResizeDock`）を提供する。
  - `instance.maximized === true` 時: `position: fixed` で `maximizedBounds`（上部 52px グローバルメニュー・左サイドバー・下部 44px シートタブバー・右 AI ドロワーを覆わない安全領域）を適用する。
  - `canPlaceOnCanvas === false` 時は配置切替メニュー内の `'canvas'` 選択肢を無効化する。
  - 最小化時（`instance.minimized === true`）はタイトルバーのみを表示し本文領域を非表示にする。
  - ヘッダーのタイトル領域へ `min-w-0 flex-1 truncate`＋`title={instance.title}` 全文ツールチップを適用し、配置切替（`UiDropdownMenu` `U-18`・`layer="foreground"` ポータル描画により窓本体 `overflow-hidden` 切り取りゼロ）・最小化・最大化/復元・閉じるボタン（`UiIconButton` `U-17`）へ `shrink-0` と最小タッチ領域 `44px × 44px` を保証する（長文タイトルによる右側ボタン押し出しゼロ・生 `<button>` ゼロ）。
  - 窓ルート要素に `tabIndex={-1}` および `onKeyDown` を備え、窓内フォーカス時の `Escape` キー押下で `onClose(instance.id)` を呼び出す（内側 `U-18` ドロップダウンが開いている場合は内側が先に閉じて `stopPropagation` するため窓自体は誤閉鎖しない・`REQ-195`）。
  - 本文ラッパーに `@container`（CSS Container Queries）・`min-h-0`・`overflow-y-auto`・`overscroll-contain` を設定し、ルート要素へ `data-modeless-window="true"` を必ず付与する（`REQ-157`）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- モーダレス窓一覧配列（最大 6 窓）の保持、`D-33.resolveModelessWindowLaunchPlacement` による起動時配置＆`originSheetId` 解決（非 `relation-map`・ページタブ・作業台二次起動時は必ず `viewport`）、`placement === 'canvas'` 窓の生成元 `relation-map` シート内描画とそれ以外のビューポート中間レイヤー Portal マウント振分け、9 段階単調 z-index 体系（`canvasBackLayer(10) < canvasMiddleHud(20) < canvasMiddlePanel(25) < canvasMiddlePopover(28) < foregroundSidebar(35) < foregroundMessageDock(38) < foregroundGlobalNav(40) < foregroundGlobalPopover(45) < foregroundModal(50)`）の遵守。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API ゼロ。
- z-index 数値・配置ラベル・最大/最小寸法定数・生 `<button>` をコンポーネント内部へハードコードしない（すべて Props および基礎部品 `U-17`/`U-18` 経由）。
- ポインタキャプチャ解除（`pointerup` / `pointercancel`）を確実にクリーンアップし、ドラッグ取り残しを起こさない。
- ゼロピル規律・最小タッチ領域 `44px`・内部管理 ID 露出ゼロ・タイトル横はみ出しゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`CatalogOption`, `ModelessWindowInstance`, `ModelessWindowBounds`, `ModelessWindowPlacement`）の型契約、および基礎 UI 部品 `U-17`（`UiIconButton`）・`U-18`（`UiDropdownMenu`）。
- **交換境界**: モバイル端末向けのボトムシート自動切替やキーボードによる窓移動操作を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① キャンバス内窓を全面廃止してビューポート固定のみへ強制一本化する案。② モーダレス窓を最前面 z=40 帯に置き左サイドバーやグローバルメニューを覆い隠す旧設計。
- **棄却理由**: `REQ-182` の厳密 3 層空間シェルに従い、モーダレス窓を中間レイヤー `canvasMiddlePanel`（`25`）帯へ統一配置し、さらにヘッダーボタンを `U-17`/`U-18` 基礎部品＋タイトル `truncate` へ移行することで操作統一性と横はみ出しゼロを両立した。
- **v2.5 Rev.4 Phase 1〜3 改定（REQ-181, REQ-182, REQ-185, REQ-187）**: 中間レイヤー `z=25` 体系対応、`U-17`/`U-18` 移行、タイトル長文省略＋ボタン `shrink-0` 保護を契約化（Phase 3 F-02 解消にて契約 JSDoc Rev.4 を同期）。
- **v2.7 Rev.5 Phase 1 改定（REQ-195, REQ-197）**: `Escape` キー閉鎖（内側メニュー優先閉鎖保護付き）およびヘッダー「ウィンドウ配置」メニュー（`U-18`）の `layer="foreground"` ポータル展開を契約化。

## 6. ステータス（v2.7 Rev.5）
- **現在フェーズ**: v2.7 Rev.5 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
