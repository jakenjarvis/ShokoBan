/**
 * IF契約 U-08: ActorRelationPerspectiveView (Rev.7)
 * 参照IF定義書: docs/interfaces/U08-actor-relation-perspective-view.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-146, REQ-150, REQ-155, REQ-156, REQ-159, REQ-163, REQ-164, REQ-167, REQ-174, REQ-181, REQ-182, REQ-183, REQ-186, REQ-187
 *
 * 細分化された人物・組織グラフィカル系 4 シート（`actor-org-chart` / `actor-sociogram` /
 * `actor-ego-network` / `actor-heatmap`）をそれぞれフルビューポート専任描画する純粋 UI 部品契約。
 * - Rev.7 (CHANGE-v2.5):
 *   1. 必須 `activeSheetKind: ActorGraphicalSheetKind` を導入し、内部 4 モード切替バーと上部説明帯を撤去。
 *   2. 全 SVG テキスト（組織図ノード・役割・囲み枠・相関図・エゴネットワーク）を `UiSvgClippedText`（U-27）へ置換し横はみ出し＆`▾` 衝突を根治。
 *   3. 人物ディレクトリ・右アクティビティペインを折りたたみ可能な中間レイヤー補助パネルへ整理し、基礎部品（U-17〜U-27）のみで構成。
 */
import type { PerspectiveSvgThemeTokens } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  ActorRelationPerspectiveViewModel,
  GraphicalActorRelationLayoutResult,
} from '../../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import type { ActorGraphicalSheetKind } from '../../domain/graph/workspaceSheetEngine.contract';

export type ActorOrgChartExportFormat = 'svg' | 'png' | 'pdf' | 'mermaid';

export interface ActorRelationPerspectiveViewProps {
  /** REQ-183（必須・非オプショナル）: 描画対象の人物・組織細分化シート種別 */
  readonly activeSheetKind: ActorGraphicalSheetKind;
  readonly viewModel: ActorRelationPerspectiveViewModel;
  readonly graphicalLayout: GraphicalActorRelationLayoutResult;
  readonly themeTokens: PerspectiveSvgThemeTokens;
  readonly collapsedBranchIds?: readonly string[];
  readonly searchQuery?: string;
  readonly onToggleBranchCollapse?: (actorId: string) => void;
  readonly onSearchQueryChange?: (query: string) => void;
  readonly onSelectActor: (actorId: string) => void;
  readonly onEditActor: (actorId: string) => void;
  readonly onAddActor: () => void;
  readonly onAddActorRelation: (fromActorId?: string) => void;
  readonly onEditRelation: (edgeId: string) => void;
  readonly onOpenActivityItem: (nodeId: string) => void;
  readonly onExportOrgChart?: (format: ActorOrgChartExportFormat) => void;
}
