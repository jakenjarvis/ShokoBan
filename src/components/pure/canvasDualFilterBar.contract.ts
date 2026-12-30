/**
 * IF契約 U-06: CanvasDualFilterBar (Rev.4)
 * 参照IF定義書: docs/interfaces/U06-canvas-dual-filter-bar.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-146, REQ-148, REQ-149, REQ-155, REQ-156, REQ-176, REQ-181, REQ-183, REQ-186
 *
 * 旧 25 ボタン常時展開帯を全廃し、`UiPopoverPanel`（U-18）ベースのスリム「絞り込み (N)」
 * ポップオーバーパネルへ統一した関係マップ絞り込み＆シート表示範囲制御の純粋 UI 部品契約。
 * - Rev.4 (REQ-183 / REQ-186 / 案 2): `layoutMode` を `'popover'` に一元化し、
 *   関係マップシート別の独立ボード範囲設定（`nodeScopeMode: 'all-filtered' | 'selected-only'`・
 *   `includedNodeIds`・検索付きノードピッカー）を必須（non-optional）Props として統合。
 * - 内部全ボタン・入力・選択は基礎部品（U-17 / U-18 / U-21 / U-27）のみで構成する。
 */
import type { GraphEdgeAnchorMode } from '../../domain/common/contracts';
import type {
  CatalogOption,
  GraphEdgeKind,
  GraphNodeKind,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { CanvasDualFilterState } from '../../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import type { RelationSheetNodeScopeMode } from '../../domain/graph/workspaceSheetEngine.contract';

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
