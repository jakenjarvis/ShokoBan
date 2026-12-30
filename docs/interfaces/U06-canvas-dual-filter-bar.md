# IF定義書 U-06: CanvasDualFilterBar（関係マップ絞り込み＆シート表示範囲ポップオーバー・Rev.4）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/canvasDualFilterBar.contract.ts`

## 1. 基本属性
- **責務ID**: `U-06`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-146`, `REQ-148`, `REQ-149`, `REQ-155`, `REQ-156`, `REQ-176`, `REQ-181`, `REQ-183`, `REQ-186`
- **選択理由（なぜ独立部品か）**: 旧 25 ボタン常時展開帯（`docked` 1 行＋`floating` 2 行）によるキャンバス上部圧迫とボタン乱立を根絶し、`UiCommandBar`（`U-20`）内へ収まるスリムな「絞り込み (N)」トリガー＋`UiPopoverPanel`（`U-18`）構造へ一元化しつつ、案 2（`REQ-183`）の関係マップシート別独立ボード範囲（`nodeScopeMode: 'all-filtered' | 'selected-only'`・`includedNodeIds`・検索付きノードピッカー）を必須 Props 契約で統合提供するため。
- **責務の要約**: 必須 `layoutMode: 'popover'`・`CanvasDualFilterState`・`D-33` 正本カタログ群・必須 6 項目（`nodeScopeMode`, `includedNodeIds`, `availableNodesForPicker`, `onChangeNodeScopeMode`, `onToggleIncludedNodeId`, `onSetAllIncludedNodeIds`）を受け取り、1 クリック展開の有界スクロールポップオーバー内で検索・シート表示範囲切替・ノード種別（全 11 種）・関係線種別（全 12 種）・案 A 人物ノード表示切替・任意既定アンカー方式・リセット・件数サマリーを基礎部品（`U-17`/`U-18`/`U-21`/`U-27`）のみで純粋描画する。
- **非責務 (Non-Responsibilities)**: 実際のノード/エッジのフィルタ計算（`D-34.filterCanvasNodesAndEdges`）・シート状態永続化（`D-37` / ストア）・フィルタ結果 0 件時のキャンバス側空状態オーバーレイ描画（上位コンテナの責務）。

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type CanvasDualFilterBarLayoutMode = 'popover';

export interface RelationSheetNodePickerItem {
  readonly nodeId: string;
  readonly title: string;
  readonly kindLabel: string;
}

export interface CanvasDualFilterBarProps {
  /** 配置モード（必須・非オプショナル）: ポップオーバー型に一元化（旧 25 ボタン常時展開を廃止） */
  readonly layoutMode: CanvasDualFilterBarLayoutMode;
  readonly filterState: CanvasDualFilterState;
  readonly nodeKindOptions: readonly CatalogOption<GraphNodeKind>[];
  readonly edgeKindOptions: readonly CatalogOption<GraphEdgeKind>[];
  readonly defaultAnchorMode?: GraphEdgeAnchorMode;
  readonly anchorModeOptions?: readonly CatalogOption<GraphEdgeAnchorMode>[];
  readonly nodeShownCount: number;
  readonly nodeTotalCount: number;
  readonly edgeShownCount: number;
  readonly edgeTotalCount: number;
  /** 案 2（必須・非オプショナル）: 関係マップシート別表示範囲モード */
  readonly nodeScopeMode: RelationSheetNodeScopeMode;
  readonly includedNodeIds: readonly string[];
  readonly availableNodesForPicker: readonly RelationSheetNodePickerItem[];
  readonly onChangeNodeScopeMode: (mode: RelationSheetNodeScopeMode) => void;
  readonly onToggleIncludedNodeId: (nodeId: string) => void;
  readonly onSetAllIncludedNodeIds: (nodeIds: readonly string[]) => void;
  readonly onToggleNodeKind: (kind: GraphNodeKind) => void;
  readonly onSetAllNodeKinds: (visible: boolean) => void;
  readonly onToggleEdgeKind: (kind: GraphEdgeKind) => void;
  readonly onSetAllEdgeKinds: (visible: boolean) => void;
  readonly onToggleShowActorNodes: (show: boolean) => void;
  readonly onChangeDefaultAnchorMode?: (mode: GraphEdgeAnchorMode) => void;
  readonly onSearchQueryChange: (query: string) => void;
  readonly onResetFilters: () => void;
}
```
- **入力 (Inputs)**: 必須 `layoutMode: 'popover'`、`CanvasDualFilterState`、`D-33` 正本カタログ由来の `nodeKindOptions`（全 11 種）・`edgeKindOptions`（全 12 種）・任意 `anchorModeOptions`、表示/総件数、必須案 2 ボード範囲 Props 6 項目、各操作コールバック。
- **出力 (Outputs)**: ポップオーバー内でのシート表示範囲切替（全件フィルタ連動 ⇄ 選択ノードのみ表示）・表示対象ノードチェック/全選択/全解除・種別切替・全選択/全解除・人物ノード表示切替・アンカー方式切替・検索語入力・リセットをコールバックへ通知する。
- **表示契約（Rev.4・`REQ-181`, `REQ-183`, `REQ-186`）**:
  - **1 行コマンドバー収容トリガー契約**: 常時は `UiCommandBar` 内に収まる単一の「絞り込み（適用件数バッジ付）」トリガー（`UiPopoverPanel` `U-18`、`layer="middle"` → `WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover`［`28`］）と件数サマリーのみを表示し、旧 25 ボタン横並び・旧 `docked`/`floating` 二重バーを完全撤去する。
  - **案 2 シート表示範囲セクション**: ポップオーバー最上部に `UiSegmentedTabs`（`U-19`）または `UiButton`（`U-17`）による「すべての記録（条件絞り込み）」⇄「このシートに選んだノードのみ」切替を配置し、`nodeScopeMode === 'selected-only'` 時は検索付き `availableNodesForPicker` チェック一覧（`UiToggle` `variant="checkbox"` `U-21`＋すべて選択/解除）を表示する。
  - **案 A・リセットガード契約**: 案 A（`showActorNodes === false`）時の `actor` チップ注記・非活性保護、およびフィルタ未適用かつ `nodeScopeMode === 'all-filtered'` 時のリセットボタン `disabled` ガードを維持する。
  - **基礎部品限定（`[UI/FOUNDATION-ONLY]`）**: 内部のボタン・入力・チェック・セレクト・ポップオーバーはすべて `U-17`・`U-18`・`U-19`・`U-21`・`U-27` のみで構成し、生 `<button>`/`<input>`/`<select>` を一切記述しない。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- アクティブな `relation-map` シートごとの `filterState` / `nodeScopeMode` / `includedNodeIds` の保持・永続化（`D-37` / ストア）、`availableNodesForPicker` へのライブ仮名適用済みタイトル注入、`D-34.filterCanvasNodesAndEdges`＋`D-37` 範囲適用による表示/総件数算出。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter / Hook 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API・`window.`/`document.` 参照ゼロ。
- 正本カタログ・Z-index・色コードのハードコードゼロ、ゼロピル規律、`min-h-[44px]` タッチ基準、内部管理 ID 露出ゼロ。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `00-common-contracts`（`GraphEdgeAnchorMode`）、`D-33`（`CatalogOption`, `GraphNodeKind`, `GraphEdgeKind`）、`D-34`（`CanvasDualFilterState`）、`D-37`（`RelationSheetNodeScopeMode`）、基礎 UI 部品 `U-17`・`U-18`・`U-19`・`U-21`・`U-27`。
- **交換境界**: フィルタプリセット保存や複数人物絞り込みチップを追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 旧 25 ボタン常時展開バー（`floating` 2 行・`docked` 複数展開帯）をそのまま残す案。② 案 2 の `nodeScopeMode` / `includedNodeIds` を任意 `?` Props にする案。
- **棄却理由**: ① はユーザー指摘（`REQ-186`：メニューが場所を取りすぎ、ボタンが並んでいるだけ）に反するため `UiPopoverPanel` へ一元化した。② は親コンテナでの渡し忘れを許すため必須 Props とした。
- **v2.5 Rev.4 Phase 1 / Phase 3 改定（REQ-181, REQ-183, REQ-186）**: `layoutMode: 'popover'` 一元化、案 2 必須 6 Props 統合、基礎部品（`U-17〜U-27`）化を契約化（再検証 R-01 解消にて `U-21` 正規名 `UiToggle` へ統一）。

## 6. ステータス（v2.5 Rev.4）
- **現在フェーズ**: v2.5 Rev.4 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
