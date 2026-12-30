/**
 * IF契約 U-05: MultiEdgeSvgLayer
 * 参照IF定義書: docs/interfaces/U05-multi-edge-svg-layer.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-148, REQ-155, REQ-156
 *
 * D-34 が算出した複数平行エッジ・スマートアンカー・非重複ラベル座標（RoutedGraphEdgeGeometry[]）と
 * D-33 のライト/ダーク SVG テーマトークン（CanvasSvgThemeTokens）を受け取り、
 * 矢印マーカー付きパス・14px 透明ヒット領域・高コントラストラベルのみを純粋描画する SVG 部品契約。
 */
import type { CanvasSvgThemeTokens } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { RoutedGraphEdgeGeometry } from '../../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';

export interface MultiEdgeSvgLayerProps {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly edges: readonly RoutedGraphEdgeGeometry[];
  readonly themeTokens: CanvasSvgThemeTokens;
  readonly selectedEdgeId: string | null;
  readonly highlightedEdgeIds?: ReadonlySet<string>;
  readonly dimmedEdgeIds?: ReadonlySet<string>;
  readonly onSelectEdge: (edgeId: string) => void;
  readonly onDoubleClickEdge: (edgeId: string) => void;
}
