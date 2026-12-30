/**
 * IF契約 D-34: NodeMultiPerspectiveLayoutEngine (Rev.7)
 * 参照IF定義書: docs/interfaces/D34-node-multi-perspective-layout-engine.md
 * 所属抽象層: pure-logic-boundary (domain-graph)
 * Rev.6 (REQ-169, REQ-170, REQ-172, REQ-174):
 * - 時系列最上位原則（「時間がなくても並ぶ」）に基づき `axisMode: 'calendar' | 'relative-order' | 'empty'` を導入。
 *   有日付 0 件でも相対日時表現または時系列関連エッジがあれば相対順序軸で全 3 モードを描画する。
 * - `PerspectiveGraphNodeInput` / `TimelineEntryItem` へ `temporalExpression?`・`isUncertaintyRange?`・
 *   `hasTemporalConflict?`・`temporalConflictNote?`・`rangeDisplayLabel?`・`relativeOrderStep?` を追加。
 * - `projectTimelinePerspectiveViewModel` へ任意 `edges?` と `rangeItems?` / `axisMode?` を追加。
 * - `computeGraphicalTimelineLayout` へ `uncertaintyBands?`（スイムレーン存在可能範囲バー・SVG水平内包保証）
 *   および `verticalSplitRangeEntries?`（左右対比の捏造配置ゼロ範囲セクション＋該当区間ハイライト連動）を追加。
 * - 期限基準線および範囲表記から先頭 ID を撤廃し人間向けタイトル最優先へ統一（REQ-174）。
 * Rev.7 (REQ-185 / AC-12):
 * - `computeGraphicalTimelineLayout` の暦日軸（`axisMode === 'calendar'`）において、
 *   `input.viewModel.granularity`（`'year' | 'month' | 'day' | 'detail'`）に応じた
 *   決定論的な目盛り間隔および日本語ラベル書式（`year`: `YYYY年` / `month`: `YYYY年M月` /
 *   `day`・`detail`: `M/D` または年跨ぎ時 `YYYY/M/D`）を `axisTicks` へ出力する契約を厳密化。
 *   `axisMode === 'relative-order'` 時は粒度にかかわらず `順序 1`, `順序 2`, ... を維持する。
 */
import type {
  ContextCategory,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  RelativeTemporalExpressionKind,
  Result,
  TemporalExpression,
  TimelineAxisMode,
} from '../common/contracts';
import type {
  ActorGraphicalDisplayMode,
  TimelineDisplayMode,
  TimelineSwimlaneGroupBy,
} from '../config/workspaceFlowAndWindowPolicy.contract';
import type { ClaimAdmissionStatus, ClaimSide } from './factEvidenceGraphEngine.contract';

export type {
  ActorGraphicalDisplayMode,
  TimelineAxisMode,
  TimelineDisplayMode,
  TimelineSwimlaneGroupBy,
};

export type NodePerspectiveMode = 'relation' | 'timeline' | 'actor' | 'claims';

export type TimelineZoomGranularity = 'year' | 'month' | 'day' | 'detail';

export type PerspectiveNodeKind =
  | 'claim'
  | 'fact'
  | 'context'
  | 'evidence'
  | 'document'
  | 'message'
  | 'actor'
  | 'agreement'
  | 'transaction'
  | 'law'
  | 'deadline';

export type PerspectiveEdgeKind =
  | 'unset'
  | 'supports'
  | 'contradicts'
  | 'money-flow'
  | 'legal-basis'
  | 'hierarchy'
  | 'causes'
  | 'timeline-next'
  | 'communication'
  | 'affiliated'
  | 'involves'
  | 'relation';

export type DeadlineUrgency = 'overdue' | 'urgent' | 'upcoming' | 'none';

export interface PerspectiveGraphNodeInput {
  readonly id: string;
  readonly refId: string;
  readonly kind: PerspectiveNodeKind;
  readonly label: string;
  readonly description?: string;
  readonly freeX: number;
  readonly freeY: number;
  readonly canonicalDateYmd: string | null;
  /** 部分精度（例: `2024年` / `2024-04`）をカード表示上でそのまま保持するための任意表示ラベル（省略時は canonicalDateYmd） */
  readonly displayDateLabel?: string | null;
  readonly actorIds: readonly string[];
  readonly deadlineUrgency?: DeadlineUrgency;
  readonly afterNodeId?: string | null;
  readonly beforeNodeId?: string | null;
  readonly lexoRank?: string | null;
  /** REQ-170: 統一日時表現（任意・未指定時は canonicalDateYmd / afterNodeId / beforeNodeId から自動解釈） */
  readonly temporalExpression?: TemporalExpression | null;
  readonly contextCategory?: ContextCategory;
  readonly periodNote?: string;
  readonly endDateYmd?: string | null;
  readonly partySide?: 'self' | 'opponent' | 'third-party' | 'neutral';
}

export interface PerspectiveGraphEdgeInput {
  readonly id: string;
  readonly fromId: string;
  readonly toId: string;
  readonly kind: PerspectiveEdgeKind;
  readonly label?: string;
  readonly direction?: GraphEdgeDirection;
  readonly anchorMode?: GraphEdgeAnchorMode;
}

export interface NodePerspectiveQuery {
  readonly perspective: NodePerspectiveMode;
  readonly timelineGranularity: TimelineZoomGranularity;
  readonly filterKinds: readonly PerspectiveNodeKind[];
  readonly filterEdgeKinds?: readonly PerspectiveEdgeKind[];
  readonly showActorNodesOnMap?: boolean;
  readonly focusAnchorNodeId: string | null;
  readonly searchQuery: string;
}

export interface PositionedPerspectiveNode {
  readonly id: string;
  readonly refId: string;
  readonly kind: PerspectiveNodeKind;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly canonicalDateYmd: string | null;
  readonly laneKey: string;
  readonly highlighted: boolean;
  readonly dimmed: boolean;
  readonly missingBacking: boolean;
  readonly deadlineUrgency: DeadlineUrgency;
  readonly isRelativeUndatedSlot: boolean;
  readonly inferredRangeLabel?: string | null;
}

export interface PerspectiveAxisTick {
  readonly key: string;
  readonly label: string;
  readonly x: number;
  readonly nodeCount: number;
  readonly isRelativeSlot?: boolean;
}

export interface PerspectiveGroupBand {
  readonly key: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly accentKind: 'neutral' | 'warning' | 'actor' | 'claim';
}

export interface UndatedRailItem {
  readonly id: string;
  readonly refId: string;
  readonly kind: PerspectiveNodeKind;
  readonly label: string;
  readonly connectedDatedNodeCount: number;
  readonly isFocused: boolean;
}

export interface PerspectiveEdgeRenderItem {
  readonly id: string;
  readonly fromId: string;
  readonly toId: string;
  readonly kind: PerspectiveEdgeKind;
  readonly label?: string;
  readonly direction: GraphEdgeDirection;
  readonly anchorMode: GraphEdgeAnchorMode;
  readonly visible: boolean;
  readonly highlighted: boolean;
  readonly dimmed: boolean;
}

export interface NodePerspectiveLayoutSummary {
  readonly totalInputNodes: number;
  readonly visibleCanvasNodes: number;
  readonly undatedRailCount: number;
  readonly inlineRelativeUndatedCount: number;
  readonly unbackedClaimCount: number;
  readonly urgentDeadlineCount: number;
}

export interface NodePerspectiveLayoutResult {
  readonly perspective: NodePerspectiveMode;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly positionedNodes: readonly PositionedPerspectiveNode[];
  readonly undatedRailItems: readonly UndatedRailItem[];
  readonly axisTicks: readonly PerspectiveAxisTick[];
  readonly groupBands: readonly PerspectiveGroupBand[];
  readonly edges: readonly PerspectiveEdgeRenderItem[];
  readonly summary: NodePerspectiveLayoutSummary;
}

// ============================================================================
// REQ-148: 複数平行線・スマートアンカー・非重複ラベル配置ジオメトリ契約
// ============================================================================

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface RoutedNodeGeometryInput {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface RoutedEdgeInput {
  readonly id: string;
  readonly fromId: string;
  readonly toId: string;
  readonly kind: PerspectiveEdgeKind;
  readonly label?: string;
  readonly direction?: GraphEdgeDirection;
  readonly anchorMode?: GraphEdgeAnchorMode;
}

export interface RoutedEdgeOptions {
  readonly parallelPitchPx?: number;
  readonly borderMarginPx?: number;
  readonly maxBorderPortsPerSide?: number;
  readonly defaultAnchorMode?: GraphEdgeAnchorMode;
}

export type ResolvedEdgeAnchorMode = 'border-port' | 'center-clipped';

export interface RoutedGraphEdgeGeometry {
  readonly edgeId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly kind: PerspectiveEdgeKind;
  readonly label: string;
  readonly displayLabel: string;
  readonly fullLabel: string;
  readonly direction: GraphEdgeDirection;
  readonly resolvedAnchorMode: ResolvedEdgeAnchorMode;
  readonly isCurvedFanOut: boolean;
  readonly startPoint: Point2D;
  readonly endPoint: Point2D;
  readonly controlPoint: Point2D;
  readonly svgPathD: string;
  readonly labelPoint: Point2D;
  readonly labelWidthPx: number;
  readonly labelHeightPx: number;
  readonly parallelIndex: number;
  readonly parallelTotal: number;
  readonly hasStartArrow: boolean;
  readonly hasEndArrow: boolean;
}

// ============================================================================
// REQ-146 / REQ-149: ノード×関係線デュアルフィルタ＆案A人物タグ射影契約
// ============================================================================

export interface CanvasDualFilterState {
  readonly visibleNodeKinds: readonly PerspectiveNodeKind[];
  readonly visibleEdgeKinds: readonly PerspectiveEdgeKind[];
  readonly showActorNodesOnMap: boolean;
  readonly searchQuery: string;
  readonly focusActorId?: string | null;
}

export interface FilteredCanvasGraphResult {
  readonly visibleNodeIds: readonly string[];
  readonly visibleEdgeIds: readonly string[];
  readonly projectedActorIdsByNodeId: Readonly<Record<string, readonly string[]>>;
  readonly nodeShownCount: number;
  readonly nodeTotalCount: number;
  readonly edgeShownCount: number;
  readonly edgeTotalCount: number;
}

// ============================================================================
// REQ-150 / REQ-151: 3目的特化視点（時系列・人物相関・争点認否）ビューモデル契約
// ============================================================================

export interface TimelinePinnedContextItem {
  readonly id: string;
  readonly refId: string;
  readonly title: string;
  readonly description: string;
  readonly category: ContextCategory;
  readonly periodNote?: string;
  readonly actorIds: readonly string[];
}

export interface TimelineEntryItem {
  readonly id: string;
  readonly refId: string;
  readonly kind: PerspectiveNodeKind;
  readonly title: string;
  readonly description: string;
  readonly canonicalDateYmd: string | null;
  /** 元精度の日付表示ラベル（`2024年` / `2024-04` 等）。未指定時は `canonicalDateYmd` を表示する。 */
  readonly displayDateLabel?: string | null;
  readonly endDateYmd?: string | null;
  readonly partySide?: 'self' | 'opponent' | 'third-party' | 'neutral';
  readonly actorIds: readonly string[];
  readonly deadlineUrgency: DeadlineUrgency;
  readonly inferredRangeLabel?: string | null;
  readonly elapsedFromPreviousLabel?: string | null;
  readonly relativeAnchorNote?: string | null;
  /** REQ-170 / REQ-172: 解決済の統一日時表現・存在可能範囲フラグ・タイトル最優先範囲表記・矛盾警告・相対順序ステップ */
  readonly temporalExpression?: TemporalExpression | null;
  readonly isUncertaintyRange?: boolean;
  readonly rangeDisplayLabel?: string | null;
  readonly hasTemporalConflict?: boolean;
  readonly temporalConflictNote?: string | null;
  readonly relativeOrderStep?: number | null;
}

export interface TimelineBucketGroup {
  readonly bucketKey: string;
  readonly label: string;
  readonly items: readonly TimelineEntryItem[];
}

export interface TimelinePerspectiveViewModel {
  readonly granularity: TimelineZoomGranularity;
  readonly pinnedContexts: readonly TimelinePinnedContextItem[];
  readonly datedBuckets: readonly TimelineBucketGroup[];
  readonly undatedItems: readonly TimelineEntryItem[];
  readonly totalItemCount: number;
  readonly filteredItemCount: number;
  /** REQ-169 / REQ-172: 時系列軸モード（D-34.projectTimelinePerspectiveViewModel は常時設定する） */
  readonly axisMode?: TimelineAxisMode;
  /** REQ-172: 存在可能範囲項目（between / after / before / around・特定1点へ捏造配置しない） */
  readonly rangeItems?: readonly TimelineEntryItem[];
}

export type ActorFactionZone = 'self' | 'opponent' | 'third-party';

export interface ActorPerspectiveCardItem {
  readonly actorId: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly kindLabel: string;
  readonly actorKind?: string;
  readonly factionZone?: ActorFactionZone;
  readonly periodNote?: string;
  readonly bankAccountMemo?: string;
  readonly parentActorId?: string | null;
  readonly linkedItemCount: number;
}

export interface ActorPerspectiveRelationItem {
  readonly id: string;
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly kind: PerspectiveEdgeKind;
  readonly label: string;
  readonly direction: GraphEdgeDirection;
}

export interface ActorLinkedActivityItem {
  readonly nodeId: string;
  readonly refId: string;
  readonly kind: PerspectiveNodeKind;
  readonly title: string;
  readonly description: string;
  readonly canonicalDateYmd: string | null;
}

export interface ActorOrgTreeNode {
  readonly actorId: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly kindLabel: string;
  readonly depth: number;
  readonly children: readonly ActorOrgTreeNode[];
}

export interface ActorRelationMatrixCell {
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly relations: readonly ActorPerspectiveRelationItem[];
}

export interface ActorRelationPerspectiveViewModel {
  readonly actors: readonly ActorPerspectiveCardItem[];
  readonly relations: readonly ActorPerspectiveRelationItem[];
  readonly orgTreeRoots: readonly ActorOrgTreeNode[];
  readonly relationMatrixCells: readonly ActorRelationMatrixCell[];
  readonly selectedActorId: string | null;
  readonly selectedActorActivities: readonly ActorLinkedActivityItem[];
  readonly orphanActorIds: readonly string[];
}

export interface ClaimMatrixItemInput {
  readonly claimId: string;
  readonly nodeId?: string;
  readonly side: ClaimSide;
  readonly title: string;
  readonly statement: string;
  readonly admissionStatus: ClaimAdmissionStatus;
  readonly rebuttalNote?: string;
  readonly linkedRefs: readonly string[];
  readonly actorIds: readonly string[];
}

export interface ClaimMatrixBackingRef {
  readonly refId: string;
  readonly kind: PerspectiveNodeKind;
  readonly label: string;
}

export interface ClaimMatrixRow {
  readonly claimId: string;
  readonly nodeId?: string;
  readonly side: ClaimSide;
  readonly title: string;
  readonly statement: string;
  readonly admissionStatus: ClaimAdmissionStatus;
  readonly rebuttalNote?: string;
  readonly backingRefs: readonly ClaimMatrixBackingRef[];
  readonly opposingClaimIds: readonly string[];
  readonly hasObjectiveBacking: boolean;
  readonly actorIds: readonly string[];
}

export interface ClaimContradictionPair {
  readonly edgeId: string;
  readonly selfClaimId: string;
  readonly opponentClaimId: string;
  readonly label: string;
}

export interface ClaimsMatrixPerspectiveViewModel {
  readonly selfClaims: readonly ClaimMatrixRow[];
  readonly opponentClaims: readonly ClaimMatrixRow[];
  readonly neutralClaims: readonly ClaimMatrixRow[];
  readonly contradictionPairs: readonly ClaimContradictionPair[];
  readonly unbackedClaimIds: readonly string[];
  readonly disputedCount: number;
  readonly totalClaimCount: number;
}

// ============================================================================
// REQ-158: 時系列ビュー本格グラフィカル座標レイアウト契約（スイムレーン＋期間バー＆左右対比）
// ============================================================================

export interface GraphicalTimelineLayoutInput {
  readonly viewModel: TimelinePerspectiveViewModel;
  readonly edges?: readonly PerspectiveGraphEdgeInput[];
  readonly actorNamesById?: Readonly<Record<string, string>>;
  readonly swimlaneGroupBy: TimelineSwimlaneGroupBy;
  readonly todayYmd?: string | null;
  readonly viewportWidthPx?: number;
  readonly zoomStartRatio?: number;
  readonly zoomEndRatio?: number;
  readonly gapCompressThresholdDays?: number;
}

export interface GraphicalTimelineAxisTick {
  readonly key: string;
  readonly label: string;
  readonly xPx: number;
  readonly dateYmd: string;
}

export interface GraphicalTimelineGapBreak {
  readonly id: string;
  readonly xPx: number;
  readonly widthPx: number;
  readonly fromDateYmd: string;
  readonly toDateYmd: string;
  readonly elapsedLabel: string;
}

export interface GraphicalTimelineReferenceLine {
  readonly id: string;
  readonly kind: 'today' | 'deadline';
  readonly xPx: number;
  readonly label: string;
  readonly dateYmd: string;
  readonly urgency?: DeadlineUrgency;
}

export interface GraphicalTimelineGanttSpan {
  readonly id: string;
  readonly refId: string;
  readonly kind: PerspectiveNodeKind;
  readonly title: string;
  readonly startX: number;
  readonly widthPx: number;
  readonly rowIndex: number;
  readonly yPx: number;
  readonly periodLabel: string;
  readonly ongoingEnd: boolean;
}

export interface GraphicalTimelinePositionedEvent {
  readonly item: TimelineEntryItem;
  readonly xPx: number;
  readonly yPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly staggerRow: number;
  readonly laneId: string;
}

export interface GraphicalTimelineSwimlane {
  readonly laneId: string;
  readonly label: string;
  readonly laneIndex: number;
  readonly yPx: number;
  readonly heightPx: number;
  readonly rowCount: number;
  readonly events: readonly GraphicalTimelinePositionedEvent[];
}

export interface GraphicalTimelineCrossLaneArrow {
  readonly edgeId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly kind: PerspectiveEdgeKind;
  readonly label: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly svgPathD: string;
}

export interface GraphicalTimelineDensityBin {
  readonly binIndex: number;
  readonly startRatio: number;
  readonly endRatio: number;
  readonly count: number;
  readonly normalizedHeight: number;
  readonly label: string;
}

export interface GraphicalTimelineSplitEntry {
  readonly item: TimelineEntryItem;
  readonly side: 'left' | 'right' | 'center';
  readonly elapsedGapLabel: string | null;
  readonly isLongGap: boolean;
  readonly dateLabel: string;
}

export interface GraphicalTimelineUncertaintyBand {
  readonly id: string;
  readonly item: TimelineEntryItem;
  readonly laneId: string;
  readonly rangeKind: RelativeTemporalExpressionKind;
  readonly startX: number;
  readonly endX: number;
  readonly widthPx: number;
  readonly yPx: number;
  readonly heightPx: number;
  readonly staggerRow: number;
  readonly openStart: boolean;
  readonly openEnd: boolean;
  /** 人間向けタイトル最優先の範囲ラベル（例: 「賃貸借契約 〜 督促送付 の間」） */
  readonly rangeLabel: string;
  readonly anchorRefIds: readonly string[];
  readonly hasConflict: boolean;
  readonly conflictNote: string | null;
}

export interface GraphicalTimelineSplitRangeEntry {
  readonly item: TimelineEntryItem;
  readonly side: 'left' | 'right' | 'center';
  readonly rangeKind: RelativeTemporalExpressionKind;
  readonly rangeLabel: string;
  /** 本範囲項目がまたぐ確定/順序エントリの nodeId 一覧（選択時の区間縦ブラケット・ハイライト連動用） */
  readonly coveredEntryIds: readonly string[];
  readonly anchorRefIds: readonly string[];
  readonly hasConflict: boolean;
  readonly conflictNote: string | null;
}

export interface GraphicalTimelineLayoutResult {
  readonly svgWidth: number;
  readonly svgHeight: number;
  readonly laneLabelWidthPx: number;
  readonly ganttTrackTopY: number;
  readonly ganttTrackHeightPx: number;
  readonly minDateYmd: string | null;
  readonly maxDateYmd: string | null;
  readonly axisTicks: readonly GraphicalTimelineAxisTick[];
  readonly gapBreaks: readonly GraphicalTimelineGapBreak[];
  readonly referenceLines: readonly GraphicalTimelineReferenceLine[];
  readonly ganttSpans: readonly GraphicalTimelineGanttSpan[];
  readonly swimlanes: readonly GraphicalTimelineSwimlane[];
  readonly crossLaneArrows: readonly GraphicalTimelineCrossLaneArrow[];
  readonly densityBins: readonly GraphicalTimelineDensityBin[];
  readonly verticalSplitEntries: readonly GraphicalTimelineSplitEntry[];
  /** REQ-169 / REQ-172: 算出済の軸モード（D-34.computeGraphicalTimelineLayout は常時設定する） */
  readonly axisMode?: TimelineAxisMode;
  /** REQ-172: スイムレーン内の存在可能範囲バー配列（SVG 水平内包保証） */
  readonly uncertaintyBands?: readonly GraphicalTimelineUncertaintyBand[];
  /** REQ-172: 中央軸・左右対比ビュー用の範囲指定連動エントリ配列（捏造割り込み禁止） */
  readonly verticalSplitRangeEntries?: readonly GraphicalTimelineSplitRangeEntry[];
}

// ============================================================================
// REQ-159: 人物・組織相関ビュー本格グラフィカル座標レイアウト契約（4表現）
// ============================================================================

export interface GraphicalActorRelationLayoutInput {
  readonly viewModel: ActorRelationPerspectiveViewModel;
  readonly collapsedBranchIds?: readonly string[];
  readonly selectedActorId?: string | null;
  readonly viewportWidthPx?: number;
}

export interface OrgChartEnclosureBox {
  readonly actorId: string;
  readonly label: string;
  readonly kindLabel: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly isCollapsed: boolean;
  readonly descendantCount: number;
}

export interface OrgChartNodeBox {
  readonly actorId: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly kindLabel: string;
  readonly periodNote?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly isOrphan: boolean;
  readonly isSelected: boolean;
  readonly hasChildren: boolean;
  readonly isCollapsed: boolean;
  readonly linkedItemCount: number;
}

export interface OrgChartElbowConnector {
  readonly id: string;
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly kind: PerspectiveEdgeKind;
  readonly label: string;
  readonly style: 'solid' | 'dashed';
  readonly svgPathD: string;
}

export interface SociogramFactionZoneBox {
  readonly zone: ActorFactionZone;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly actorCount: number;
}

export interface SociogramActorNode {
  readonly actorId: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly kindLabel: string;
  readonly zone: ActorFactionZone;
  readonly x: number;
  readonly y: number;
  readonly radiusPx: number;
  readonly linkedItemCount: number;
  readonly isSelected: boolean;
  readonly isOrphan: boolean;
}

export interface SociogramRelationEdge {
  readonly edgeId: string;
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly kind: PerspectiveEdgeKind;
  readonly label: string;
  readonly direction: GraphEdgeDirection;
  readonly svgPathD: string;
  readonly labelX: number;
  readonly labelY: number;
  readonly strokeWidthPx: number;
  readonly interactionWeight: number;
  readonly isDashed: boolean;
}

export interface EgoNetworkActorNode {
  readonly actorId: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly kindLabel: string;
  readonly ring: 0 | 1 | 2;
  readonly x: number;
  readonly y: number;
  readonly angleRad: number;
  readonly linkedItemCount: number;
  readonly relationSummary: string;
}

export interface EgoNetworkEdge {
  readonly edgeId: string;
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly kind: PerspectiveEdgeKind;
  readonly label: string;
  readonly direction: GraphEdgeDirection;
  readonly svgPathD: string;
  readonly isAlterAlterTie: boolean;
}

export interface HeatmapMatrixCell {
  readonly fromActorId: string;
  readonly toActorId: string;
  readonly relationCount: number;
  readonly intensityLevel: 0 | 1 | 2 | 3 | 4;
  readonly dominantKind: PerspectiveEdgeKind | null;
  readonly relations: readonly ActorPerspectiveRelationItem[];
}

export interface GraphicalActorRelationLayoutResult {
  readonly orgChart: {
    readonly svgWidth: number;
    readonly svgHeight: number;
    readonly enclosureBoxes: readonly OrgChartEnclosureBox[];
    readonly nodeBoxes: readonly OrgChartNodeBox[];
    readonly elbowConnectors: readonly OrgChartElbowConnector[];
  };
  readonly sociogram: {
    readonly svgWidth: number;
    readonly svgHeight: number;
    readonly factionZones: readonly SociogramFactionZoneBox[];
    readonly nodes: readonly SociogramActorNode[];
    readonly edges: readonly SociogramRelationEdge[];
  };
  readonly egoNetwork: {
    readonly svgWidth: number;
    readonly svgHeight: number;
    readonly centerActorId: string | null;
    readonly centerX: number;
    readonly centerY: number;
    readonly innerRingRadiusPx: number;
    readonly outerRingRadiusPx: number;
    readonly nodes: readonly EgoNetworkActorNode[];
    readonly edges: readonly EgoNetworkEdge[];
  };
  readonly heatmapMatrix: {
    readonly orderedActorIds: readonly string[];
    readonly actorMetaById: Readonly<
      Record<
        string,
        {
          readonly displayName: string;
          readonly roleLabel: string;
          readonly kindLabel: string;
          readonly factionZone: ActorFactionZone;
        }
      >
    >;
    readonly cells: readonly HeatmapMatrixCell[];
  };
}

export const PERSPECTIVE_MIN_CANVAS_WIDTH = 1100 as const;
export const PERSPECTIVE_MIN_CANVAS_HEIGHT = 680 as const;
export const TIMELINE_ORIGIN_X = 120 as const;
export const TIMELINE_ORIGIN_Y = 110 as const;
export const TIMELINE_BUCKET_STEP_X = 260 as const;
export const TIMELINE_ROW_STEP_Y = 116 as const;
export const GROUP_ORIGIN_X = 100 as const;
export const GROUP_ORIGIN_Y = 110 as const;
export const GROUP_COLUMN_STEP_X = 320 as const;
export const GROUP_ROW_STEP_Y = 112 as const;
export const GROUP_BAND_WIDTH = 280 as const;
export const GROUP_BAND_TOP_Y = 56 as const;
export const GROUP_BAND_PADDING_BOTTOM = 44 as const;
export const DEFAULT_NODE_WIDTH_PX = 240 as const;
export const DEFAULT_NODE_HEIGHT_PX = 104 as const;
export const EDGE_PARALLEL_PITCH_PX = 22 as const;
export const EDGE_MAX_BORDER_PORTS_PER_SIDE = 4 as const;
export const EDGE_HIT_STROKE_WIDTH_PX = 14 as const;
export const EDGE_LABEL_HEIGHT_PX = 22 as const;
export const EDGE_LABEL_MIN_WIDTH_PX = 48 as const;
export const EDGE_LABEL_MAX_WIDTH_PX = 240 as const;
export const EDGE_LABEL_MAX_DISPLAY_CHARS = 20 as const;
export const NODE_KIND_SORT_ORDER: readonly PerspectiveNodeKind[] = [
  'deadline',
  'fact',
  'context',
  'claim',
  'agreement',
  'transaction',
  'evidence',
  'message',
  'document',
  'actor',
  'law',
] as const;

export interface NodeMultiPerspectiveLayoutEngine {
  computePerspectiveLayout(
    nodes: readonly PerspectiveGraphNodeInput[],
    edges: readonly PerspectiveGraphEdgeInput[],
    query: NodePerspectiveQuery,
  ): Result<NodePerspectiveLayoutResult>;
  computeRoutedGraphEdges(
    nodes: readonly RoutedNodeGeometryInput[],
    edges: readonly RoutedEdgeInput[],
    options?: RoutedEdgeOptions,
  ): Result<readonly RoutedGraphEdgeGeometry[]>;
  computeEdgeLabelWidthPx(label: string): number;
  filterCanvasNodesAndEdges(
    nodes: readonly PerspectiveGraphNodeInput[],
    edges: readonly PerspectiveGraphEdgeInput[],
    filterState: CanvasDualFilterState,
  ): Result<FilteredCanvasGraphResult>;
  exportFilteredGraphMermaid(input: {
    readonly nodes: readonly PerspectiveGraphNodeInput[];
    readonly edges: readonly PerspectiveGraphEdgeInput[];
    readonly filterState?: CanvasDualFilterState;
    readonly includeFilteredOut?: boolean;
  }): Result<string>;
  projectTimelinePerspectiveViewModel(input: {
    readonly nodes: readonly PerspectiveGraphNodeInput[];
    /** REQ-169 / REQ-172: 時系列関連エッジ（timeline-next / causes）による相対順序・範囲解決用の任意エッジ一覧 */
    readonly edges?: readonly PerspectiveGraphEdgeInput[];
    readonly granularity: TimelineZoomGranularity;
    readonly filterKinds?: readonly PerspectiveNodeKind[];
    readonly filterActorId?: string | null;
    readonly searchQuery?: string;
  }): Result<TimelinePerspectiveViewModel>;
  projectActorRelationPerspectiveViewModel(input: {
    readonly actors: readonly Omit<ActorPerspectiveCardItem, 'linkedItemCount'>[];
    readonly nodes: readonly PerspectiveGraphNodeInput[];
    readonly edges: readonly PerspectiveGraphEdgeInput[];
    readonly selectedActorId?: string | null;
  }): Result<ActorRelationPerspectiveViewModel>;
  projectClaimsMatrixPerspectiveViewModel(input: {
    readonly claims: readonly ClaimMatrixItemInput[];
    readonly nodes: readonly PerspectiveGraphNodeInput[];
    readonly edges: readonly PerspectiveGraphEdgeInput[];
  }): Result<ClaimsMatrixPerspectiveViewModel>;
  computeGraphicalTimelineLayout(
    input: GraphicalTimelineLayoutInput,
  ): Result<GraphicalTimelineLayoutResult>;
  computeGraphicalActorRelationLayout(
    input: GraphicalActorRelationLayoutInput,
  ): Result<GraphicalActorRelationLayoutResult>;
}
