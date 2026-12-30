# IF定義書: D-34 NodeMultiPerspectiveLayoutEngine (Rev.7)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-34`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-graph`
- **目標契約ファイル**: `src/domain/graph/nodeMultiPerspectiveLayoutEngine.contract.ts`
- **選択理由**: 主軸であるノード編集画面および 3 つの目的特化視点において、全 11 種エンティティノード群・全 12 種エッジ群のレイアウト投影、複数平行エッジの非重複ジオメトリ・スマートアンカー・ラベル幅算出、デュアルフィルタ＆案A人物タグ射影、3 目的特化ビューモデル生成に加え、**時系列ビュー（暦日時間比例軸＋日付 0 件時の相対順序軸 `relative-order`・スイムレーン＋期間バー＋存在可能範囲バー `uncertaintyBands`・中央軸左右対比＆範囲連動エントリ `verticalSplitRangeEntries`）および人物・組織相関ビュー（包含コンテナ＋直交エルボー組織図・陣営クラスタ型ソシオグラム・エゴネットワーク同心円放射図・ヒートマップ型ソシオマトリクス）の全 SVG 座標計算**を React/SVG 描画から分離して純粋関数として厳密検証するため。
- **責務の要約**: 全 11 種エンティティノード群・全 12 種エッジ群を入力として、(1) 4 視点の非重複決定論 2D 座標、(2) 複数平行線・相互参照線の非重複 Bezier 経路およびスマートアンカー座標、(3) ノード×関係線デュアルフィルタ＆案A人物タグ射影、(4) 3 目的特化視点ビューモデル（`axisMode`・`rangeItems`・`edges?` 時系列関連エッジ対応含む）、(5) 時系列本格グラフィカル座標計算（`computeGraphicalTimelineLayout`：暦日軸／相対順序軸・存在可能範囲バー・左右対比範囲連動エントリ含む）、および (6) 人物・組織相関 4 表現グラフィカル座標計算（`computeGraphicalActorRelationLayout`）を純粋決定論で算出する。
- **非責務 (Non-Responsibilities)**:
  - SVG / HTML / React の描画、ズーム・パンのポインター操作、DOM 寸法計測（`U-04`〜`U-09` および `NodeGraphView.tsx` の責務）
  - 主張認否のドメイン検証・エッジ永続化（`D-17`, `O-07` の責務）
  - LexoRank 文字列生成やテキスト年表行生成（`D-14` の責務）
  - 画面遷移・モーダレスウィンドウ状態管理・ライト/ダーク SVG テーマトークン・ホイールルーティング（`D-33` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
import type {
  ContextCategory,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  RelativeTemporalExpressionKind,
  Result,
  TemporalExpression,
  TimelineAxisMode,
} from '../common/contracts';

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
  readonly displayDateLabel?: string | null;
  readonly endDateYmd?: string | null;
  readonly partySide?: 'self' | 'opponent' | 'third-party' | 'neutral';
  readonly actorIds: readonly string[];
  readonly deadlineUrgency?: DeadlineUrgency;
  readonly afterNodeId?: string | null;
  readonly beforeNodeId?: string | null;
  readonly lexoRank?: string | null;
  readonly contextCategory?: ContextCategory;
  readonly periodNote?: string;
  /** REQ-170: 全 9 種エンティティ共通の統一日時表現（暦日 5 種・相対/範囲 4 種・未指定） */
  readonly temporalExpression?: TemporalExpression | null;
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
export const EDGE_HIT_STROKE_WIDTH_PX = 14 as const;
export const EDGE_LABEL_HEIGHT_PX = 22 as const;
export const EDGE_LABEL_MIN_WIDTH_PX = 48 as const;
export const EDGE_LABEL_MAX_WIDTH_PX = 240 as const;
export const EDGE_MAX_BORDER_PORTS_PER_SIDE = 4 as const;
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

// Rev.3 追加型・メソッド要約（完全型定義は nodeMultiPerspectiveLayoutEngine.contract.ts が正本）:
//   - RoutedEdgeOptions: maxBorderPortsPerSide?, defaultAnchorMode?
//   - RoutedGraphEdgeGeometry: displayLabel, fullLabel, isCurvedFanOut
//   - TimelineEntryItem: elapsedFromPreviousLabel?, relativeAnchorNote?
//   - ActorRelationPerspectiveViewModel: orgTreeRoots (ActorOrgTreeNode[]), relationMatrixCells (ActorRelationMatrixCell[])
//   - ClaimsMatrixPerspectiveViewModel: 3値 ClaimSide ('self-claim' | 'opponent-allegation' | 'neutral') + neutralClaims
//   - computeRoutedGraphEdges / computeEdgeLabelWidthPx / filterCanvasNodesAndEdges / exportFilteredGraphMermaid
//   - projectTimelinePerspectiveViewModel / projectActorRelationPerspectiveViewModel / projectClaimsMatrixPerspectiveViewModel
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
// Rev.4〜Rev.6 追加型・メソッド要約（完全型定義は nodeMultiPerspectiveLayoutEngine.contract.ts が正本）:
//   - PerspectiveGraphNodeInput / TimelineEntryItem: displayDateLabel?, endDateYmd?, partySide?, temporalExpression? 追加（後方互換任意）
//   - TimelineEntryItem: isUncertaintyRange?, rangeDisplayLabel?, hasTemporalConflict?, temporalConflictNote?, relativeOrderStep? 追加（Rev.6 / REQ-170, REQ-172）
//   - TimelinePerspectiveViewModel: axisMode?: TimelineAxisMode, rangeItems?: readonly TimelineEntryItem[] 追加（Rev.6 / REQ-169, REQ-172; D-34 は常時設定）
//   - ActorFactionZone = 'self' | 'opponent' | 'third-party'
//   - ActorPerspectiveCardItem: actorKind?, factionZone?, periodNote?, bankAccountMemo? 追加（後方互換任意）
//   - GraphicalTimelineUncertaintyBand / GraphicalTimelineSplitRangeEntry 追加（Rev.6 / REQ-172）
//   - GraphicalTimelineLayoutInput / GraphicalTimelineLayoutResult（axisTicks, gapBreaks, referenceLines, ganttSpans, swimlanes, crossLaneArrows, densityBins, verticalSplitEntries, +axisMode?, +uncertaintyBands?, +verticalSplitRangeEntries?）
//   - GraphicalActorRelationLayoutInput / GraphicalActorRelationLayoutResult（orgChart, sociogram, egoNetwork, heatmapMatrix）
  computeGraphicalTimelineLayout(
    input: GraphicalTimelineLayoutInput,
  ): Result<GraphicalTimelineLayoutResult>;
  computeGraphicalActorRelationLayout(
    input: GraphicalActorRelationLayoutInput,
  ): Result<GraphicalActorRelationLayoutResult>;
}
```
- **入力 (Inputs)**: 全 11 種エンティティの正規化ノード配列（任意 `description` / `contextCategory` / `periodNote` / `displayDateLabel` / `endDateYmd` / `partySide` / `afterNodeId` / `beforeNodeId` / `lexoRank` / `temporalExpression` 付）、全 12 種エッジ配列（任意 `direction` / `anchorMode` 付。`projectTimelinePerspectiveViewModel` へも任意 `edges?` として供給）、ノード矩形ジオメトリ、視点・粒度（`year`/`month`/`day`/`detail`）・デュアルフィルタ状態（`CanvasDualFilterState`）・人物/主張メタ配列、およびグラフィカルレイアウト入力（`GraphicalTimelineLayoutInput` / `GraphicalActorRelationLayoutInput`：現在日 `todayYmd` 明示注入・ズーム窓比率 `[0,1]`・折りたたみブランチ ID 配列・ビューポート基準幅）。
- **出力 (Outputs)**: キャンバス配置結果（`NodePerspectiveLayoutResult`）、非重複平行エッジジオメトリ配列（`RoutedGraphEdgeGeometry[]`）、ラベル幅 px、デュアルフィルタ結果＆案A人物タグ射影マップ（`FilteredCanvasGraphResult`）、3 目的特化視点ビューモデル（`axisMode`・`rangeItems` 含む）、時系列本格グラフィカルレイアウト（`GraphicalTimelineLayoutResult`：`axisMode`・`uncertaintyBands`・`verticalSplitRangeEntries` 含む）、および人物・組織相関 4 表現グラフィカルレイアウト（`GraphicalActorRelationLayoutResult`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`:
    - `nodes` / `edges` が配列でない（`projectTimelinePerspectiveViewModel` の任意 `edges` が `undefined` 以外で配列でない場合を含む）、`query` / `filterState` / 各プロジェクタ・グラフィカルレイアウト入力が非オブジェクト。
    - `query.perspective` が規定 4 値以外、`timelineGranularity` / `granularity` が規定 4 値以外、`swimlaneGroupBy` が `'actor' | 'kind'` 以外。
    - `computeGraphicalTimelineLayout`: `viewportWidthPx` が指定時に正の有限数でない（`field: 'viewportWidthPx'`）、`zoomStartRatio` / `zoomEndRatio` が `[0, 1]` 範囲外または `zoomStartRatio >= zoomEndRatio`（`field: 'zoomRange'`）、`gapCompressThresholdDays` が指定時に正の有限数でない（`field: 'gapCompressThresholdDays'`）、`todayYmd` が指定時に `YYYY-MM-DD` 形式違反（`field: 'todayYmd'`）。
    - `computeGraphicalActorRelationLayout`: `viewportWidthPx` が指定時に正の有限数でない（`field: 'viewportWidthPx'`）、`collapsedBranchIds` が配列でないまたは非文字列要素を含む（`field: 'collapsedBranchIds'`）。
    - `filterKinds` / `visibleNodeKinds` が配列でないまたは規定 11 種以外の要素を含む、`visibleEdgeKinds` が配列でないまたは規定 12 種以外の要素を含む。
    - `computeRoutedGraphEdges`: ノードの `x`/`y` が非有限、`width <= 0` / `height <= 0`、エッジの `direction` が規定 3 値以外、`anchorMode` が規定 3 値以外、`parallelPitchPx <= 0` / `borderMarginPx < 0`。
    - ノード `kind` が規定 11 種以外、エッジ `kind` が規定 12 種以外（`projectTimelinePerspectiveViewModel` の `edges?` 要素を含む）、空 ID・不正暦日。
  - `DUPLICATE_ENTITY`:
    - `nodes` / `edges`（`projectTimelinePerspectiveViewModel` の `edges?` を含む） / `actors` / `claims` 内に同一 ID（トリム後）が重複して存在する場合。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ライブ仮名モード有効時は、呼び出し元（UI / Store）が `label` に仮名適用済テキストを渡すこと。
- 各エンティティの代表日付（出来事の日付、期限日、取引日、合意締結日、証跡取得/作成日、チャット先頭日時、文書更新日）を軸配置用の `canonicalDateYmd`（`YYYY-MM-DD`）へ正規化するとともに、全 9 種エンティティの `temporalExpression`（設定時）および関係マップの全エッジ（`edges`）を供給すること（厳格 ISO 形式に加え、空白区切り日時 `YYYY-MM-DD HH:mm(:ss)`・スラッシュ/ハイフン 1 桁区切り `YYYY/M/D` / `YYYY-M-D`・和文表記 `YYYY年M月D日` / `YYYY年M月` / `YYYY年`・年月/年のみ `YYYY-MM` / `YYYY/MM` / `YYYY` を実在暦日検証付きで正規化し、無効暦日は `null` とする）。`YYYY`・`YYYY-MM`・`YYYY年`・`YYYY年M月` 等の部分精度日付は元レコードの `occurredAt` を絶対に書き換えず、`displayDateLabel` へ元精度表記（例：`2024年`・`2024-04`）を供給して `REQ-160`（日付捏造禁止）と両立させること。また `endDateYmd`（`EVT.endDateYmd`・`AGR.maturityDateYmd`・`CTX` 起終日）および `partySide`（`EVT.partySide`・`CLM.side` マッピング）を漏れなく供給し、時系列視点ではグラフ配置済ノードに加えて未配置の有効事案レコード全 9 種（`EVT`/`CTX`/`CLM`/`DDL`/`AGR`/`TX`/`MSG`/`E`/`DOC`・`softDeleted !== true`、`ACT`/`LAW` 除外）も決定的仮想 ID（`unplaced:${refId}`）で重複なく投影すること（出来事の `anchorPrevEventId` / `anchorNextEventId` および `temporalExpression` 内の `entity.refId` は配置済＋未配置の統合マップから解決する）。
- 期限の緊急度（`overdue` / `urgent` / `upcoming` / `none`）は `D-16` の現在日基準計算結果から供給すること（本部品は暗黙時刻を持たない）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
1. **入力非破壊・決定論出力・既定値正規化・全 12 種エッジ受理（`REQ-135`）**:
   - 引数 `nodes`, `edges`, `query` を破壊変更しない。同一入力に対し常に同一の座標・順序を返す。
   - **全 12 種 `PerspectiveEdgeKind` 受理**: `unset` / `timeline-next` / `causes` / `communication` / `affiliated` / `involves` を含む全 12 種エッジを受理し、エッジ接続によってレイアウト計算が `INVALID_INPUT` 失敗し全ノードが消失する不具合を完全に根絶する。
   - `deadlineUrgency` 省略時は `'none'` として扱う。
   - すべての座標および `canvasWidth` / `canvasHeight` は有限数値であり、`canvasWidth >= PERSPECTIVE_MIN_CANVAS_WIDTH`、`canvasHeight >= PERSPECTIVE_MIN_CANVAS_HEIGHT` を満たす。
2. **フィルタリング規則**:
   - `filterKinds` が非空の場合、`kind` が含まれるノードのみを対象とする。ただし `perspective === 'timeline'` かつ `focusAnchorNodeId` が無日付ノードを指している場合、そのアンカーノード自体は操作解除できるよう保持する。
   - `searchQuery.trim().length > 0` の場合、`label` または `refId` に大文字小文字区別なしで部分一致するノードのみを対象とする（上記 `focusAnchorNodeId` 保持例外を除く）。
3. **決定論的ソート順位と 4 視点投影規則**:
   - 種別順位 `kindRank(kind)` は `NODE_KIND_SORT_ORDER` のインデックス昇順とする。
   - **`relation`（関係マップ）**: フィルタ後ノードの `(freeX, freeY)` をそのまま保持する（`laneKey: 'free'`、入力順維持、`isRelativeUndatedSlot: false`, `inferredRangeLabel: null`）。`undatedRailItems = []`, `axisTicks = []`, `groupBands = []`。
   - **`timeline`（時系列整列・相対前後関係保持・`REQ-135`）**:
     - `canonicalDateYmd !== null` のフィルタ後ノードは `(canonicalDateYmd ASC, kindRank ASC, id ASC)` で整列し、`timelineGranularity`（`'day'`=`YYYY-MM-DD` / `'month'`=`YYYY-MM` / `'year'`=`YYYY`）ごとの日付バケットへ分類する（`isRelativeUndatedSlot: false`, `inferredRangeLabel: null`）。
     - **相対前後関係制約グラフの構築**: フィルタ後ノード集合 `V` に対して以下の有向制約 `u → v`（`u !== v` かつ `u, v ∈ V`）を収集する（自己参照 `afterNodeId === node.id` / `beforeNodeId === node.id` や、存在しない・フィルタ除外されたノードを指すダングリング参照は `INVALID_INPUT` とせず安全に無視し、ノード消失を防止する）：
       - ノード `v` の `afterNodeId === u`（`u → v`）
       - ノード `u` の `beforeNodeId === v`（`u → v`）
       - エッジ `e` の `kind` が `'timeline-next'` または `'causes'` かつ `e.fromId === u, e.toId === v`（`u → v`）
     - **日付なしノードのアンカー判定**: `canonicalDateYmd === null` のフィルタ後ノード `u` のうち、上記制約グラフにおいて入次数または出次数が 1 以上（日付付ノードまたは他の日付なしノードと前後関係制約で結ばれている）のノードを **インライン相対配置対象（`isRelativeUndatedSlot: true`）** とし、どの前後関係制約にも参加しない完全孤立無日付ノードのみを `undatedRailItems` へ分離する。
     - **循環安全・逆転安全なスロット配置アルゴリズム**:
       - 各インライン無日付ノード `u` について、制約グラフの有向到達性（visited 集合付き BFS/DFS により循環があっても無限ループしない）から、到達可能な日付付祖先ノード群の最大 `canonicalDateYmd`（下限 `lowerDate`）と、到達可能な日付付子孫ノード群の最小 `canonicalDateYmd`（上限 `upperDate`）を算出する。
       - スロット位置と `inferredRangeLabel` を以下で決定論的に割り当てる：
         1. **両側バウンド正常（`lowerDate`・`upperDate` 双方存在かつ `lowerDate <= upperDate`）**: `bucket(lowerDate)` の直後（`bucket(upperDate)` より前）の相対スロット群へ配置。`inferredRangeLabel = bucket(lowerDate) === bucket(upperDate) ? '推定: ' + bucket(lowerDate) + ' 前後' : '推定: ' + bucket(lowerDate) + ' 〜 ' + bucket(upperDate)'`。
         2. **両側バウンド逆転（`lowerDate > upperDate`）**: ノードを消失させず `bucket(lowerDate)` 直後の相対スロットへ安全配置し、`inferredRangeLabel = '推定: ' + bucket(lowerDate) + ' の後（前後関係確認）'`。
         3. **前方片側アンカー（`lowerDate` のみ存在、`A → U`）**: `bucket(lowerDate)` 直後の相対スロットへ配置、`inferredRangeLabel = '推定: ' + bucket(lowerDate) + ' の後'`。
         4. **後方片側アンカー（`upperDate` のみ存在、`U → B`）**: `bucket(upperDate)` 直前の相対スロットへ配置、`inferredRangeLabel = '推定: ' + bucket(upperDate) + ' の前'`。
         5. **日付なしチェーン（`lowerDate`・`upperDate` ともに不在、`U1 → U2`）**: 日付バケット群の直後（日付ノード 0 件時は先頭）の相対スロット群へ配置、`inferredRangeLabel = '前後順'`。
       - 同一スロット範囲内に複数ホップの無日付連鎖（例：`A → U1 → U2 → B`）が存在する場合、無日付サブグラフ上で Kahn 法（循環時は残りノードを `lexoRank ASC (存在時), kindRank ASC, id ASC` で決定論的ブレーク）によりトポロジカル段数（depth `0, 1, 2, ...`）を算出し、段数ごとに独立した X 列へ順に配置することで **`x(A) < x(U1) < x(U2) < x(B)`** の厳密な左右順序を保証する。同一段数内の複数ノードは `(lexoRank ASC [null末尾], kindRank ASC, id ASC)` 順で Y 軸へ非重複縦積み配置する。
     - 全列（日付バケット列および相対スロット列）を左から順に `colIndex = 0, 1, ...` へ整列し、`x = TIMELINE_ORIGIN_X + colIndex * TIMELINE_BUCKET_STEP_X`・`y = TIMELINE_ORIGIN_Y + rowIndex * TIMELINE_ROW_STEP_Y` を割り当てる。各列に対応する `PerspectiveAxisTick`（相対スロット列は `isRelativeSlot: true`、日付バケット列は `isRelativeSlot: false`）を生成する。
     - `undatedRailItems` に残った完全孤立無日付ノードは `(kindRank ASC, id ASC)` で整列し、`connectedDatedNodeCount` は既存規則で算出する。
   - **`actor`（人物・相関配置）**: Rev.1 と同一規則（全配置済ノードは `isRelativeUndatedSlot: false`, `inferredRangeLabel: null`）。
   - **`claims`（争点・認否レイアウト）**: Rev.1 と同一規則（全配置済ノードは `isRelativeUndatedSlot: false`, `inferredRangeLabel: null`）。
4. **アンカー強調・エッジ可視性規則**:
   - `focusAnchorNodeId` 強調およびエッジ可視性規則は Rev.1 と同一。インライン相対配置された無日付ノードも `positionedNodes` に含まれるため、日付付ノード⇄相対無日付ノード間・相対無日付ノード同士のエッジは自動的に `visible: true` となり、`focusAnchorNodeId` がインライン相対無日付ノードを指す場合も日付付ノードと同一に当該ノードおよび直接接続ノード/エッジを `highlighted: true`、無関係要素を `dimmed: true` とする。
5. **サマリ指標の整合性**:
   - `summary.totalInputNodes === nodes.length`。
   - `summary.visibleCanvasNodes === positionedNodes.length`。
   - `summary.undatedRailCount === undatedRailItems.length`。
   - `summary.inlineRelativeUndatedCount === positionedNodes.filter((node) => node.isRelativeUndatedSlot).length`（`timeline` 以外の視点では常に `0`）。
   - `summary.unbackedClaimCount` / `summary.urgentDeadlineCount` は Rev.1 と同一。

6. **複数平行エッジ・スマートアンカー・ラベル非重複配置の不変条件（Rev.3・`REQ-148`）**:
   - `computeRoutedGraphEdges` は無向ノードペア `{ min(fromId, toId), max(fromId, toId) }` ごとにすべてのエッジを束ね（`A→B` と `B→A` の相互参照も含む）、`parallelTotal` と `parallelIndex (0..parallelTotal-1)` を決定論的に割り当てる。
   - **スマートアンカー解決規則 (`resolvedAnchorMode`)**:
     - 個別エッジの `anchorMode === 'border-port'` → `'border-port'`、`anchorMode === 'center-clipped'` → `'center-clipped'`。
     - `anchorMode === 'auto'` または未指定: `options.defaultAnchorMode` が `'border-port'` / `'center-clipped'` ならそれを適用。`'auto'`（既定）の場合は、**構造・フロー系種別（`'timeline-next' | 'causes' | 'money-flow' | 'hierarchy'`）または `parallelTotal >= 2` なら `'border-port'`**、それ以外の単一関係線（`'supports' | 'contradicts' | 'legal-basis' | 'communication' | 'affiliated' | 'involves' | 'relation' | 'unset'` かつ `parallelTotal === 1`）は `'center-clipped'` を選択する。
   - **`'center-clipped'`**: 両ノード中心を結ぶ直線と各ノード外接矩形（幅 `width`・高さ `height`）との交点を `startPoint` / `endPoint` とし、1 本直線（または極小曲率）経路を生成する。両ノード中心が一致するゼロ距離ケースでも `NaN` / `Infinity` を発生させず有限フォールバック座標を返す。
   - **`'border-port'`**: 対向する外辺上に `parallelPitchPx`（既定 `EDGE_PARALLEL_PITCH_PX = 22`）間隔で均等オフセットしたポート点（枠線端から `borderMarginPx` 以上内側へクランプ）を `startPoint` / `endPoint` とする。同一ペアの本数が `maxBorderPortsPerSide`（既定 `EDGE_MAX_BORDER_PORTS_PER_SIDE = 4`）を超える 5 本以上になった場合はポート幅を内側にクランプしつつ曲線ファンアウト（`isCurvedFanOut: true`）で確実に分離する。複数本のラベル位置 `labelPoint` は法線方向または経路パラメータ `t` をずらし、同一ペア内の他エッジラベル矩形と重ならないことを保証する。
   - **ラベル省略と全文保持**: `fullLabel` に全文を保持し、`displayLabel` は `EDGE_LABEL_MAX_DISPLAY_CHARS`（`20` 文字）超過時に省略記号（`…`）付きで切り詰める。
   - **矢印フラグ**: `direction` 未指定時は `'directed'`（`hasStartArrow: false, hasEndArrow: true`）、`'bidirectional'` は `(true, true)`、`'undirected'` は `(false, false)`。
   - `computeEdgeLabelWidthPx(label)` は全角/半角幅を純粋決定論で推定し `[EDGE_LABEL_MIN_WIDTH_PX (48), EDGE_LABEL_MAX_WIDTH_PX (240)]` へクランプする。
7. **ノード×エッジ デュアルフィルタ・案A人物タグ射影・Mermaid 出力の不変条件（Rev.3・`REQ-146`, `REQ-149`）**:
   - `filterCanvasNodesAndEdges` は `showActorNodesOnMap === false`（既定）のとき `kind === 'actor'` ノードを `visibleNodeIds` から除外する一方、各可視ノードの `actorIds` および非表示人物ノードとの既存エッジから接続人物 ID を集約し `projectedActorIdsByNodeId[nodeId]`（重複除去・昇順）へ射影する。
   - エッジは「両端ノードが `visibleNodeIds` に含まれる」かつ「`visibleEdgeKinds` に `edge.kind` が含まれる」場合のみ `visibleEdgeIds` に含める。`nodeShownCount` / `nodeTotalCount` / `edgeShownCount` / `edgeTotalCount` を正確に算出する。
   - `exportFilteredGraphMermaid` は `filterCanvasNodesAndEdges` 通過後の可視ノード・可視エッジのみを対象とし、`direction` に応じた矢印記法（`-->` / `<-->` / `---`）で安全な Mermaid `flowchart LR` を決定論生成する。
8. **3 目的特化視点（非ノード表現）ビューモデル投影の不変条件（Rev.3・`REQ-150`, `REQ-151`）**:
   - `projectTimelinePerspectiveViewModel`: `kind === 'context'` ノードを `pinnedContexts`（上部固定帯）へ分離し、残りの日付付ノードを `granularity`（`year` / `month` / `day` / `detail`）に応じた時系列バケット `datedBuckets` へ昇順配置（前要素との経過時間目安 `elapsedFromPreviousLabel`・相対アンカー注記 `relativeAnchorNote` を算出）、無日付ノードを `undatedItems` へ配置する。`filterKinds` / `filterActorId` / `searchQuery` を適用し、件数カウンタを整合させる。
   - `projectActorRelationPerspectiveViewModel`: 全人物の `linkedItemCount`（`node.actorIds` 参照＋人物関連エッジの重複除去件数）を算出し、`relations` は両端が人物のエッジのみ抽出する。さらにノードキャンバスと全く異なる専用表現として、`hierarchy` / `affiliated` エッジから循環安全な組織ツリー `orgTreeRoots`（`ActorOrgTreeNode[]`）と、人物ペア×関係種別マトリクス `relationMatrixCells`（`ActorRelationMatrixCell[]`）を決定論生成する。`selectedActorId` 指定時は当該人物に紐づく全エンティティ（`EVT`/`CTX`/`CLM`/`E`/`DOC`/`TX`/`AGR`/`DDL`/`LAW`/`MSG`）を日付昇順で `selectedActorActivities` へ集約し、紐づけ 0 件の人物 ID を `orphanActorIds` へ列挙する。
   - `projectClaimsMatrixPerspectiveViewModel`: 主張を 3 値 `ClaimSide`（`'self-claim' | 'opponent-allegation' | 'neutral'`）に基づき `selfClaims`・`opponentClaims`・`neutralClaims` に厳密分離し、`contradicts` エッジから対立ペア `contradictionPairs` および各行の `opposingClaimIds` を算出する。各主張の `backingRefs` には紐づく全関連参照（`fact` / `context` / `evidence` / `law` / `agreement` / `transaction` / `message` 等）を可視化する一方、**`hasObjectiveBacking` の認定は `D-17` および `REQ-150` と厳密一致させ、客観証跡・法令 5 種（`'evidence' | 'message' | 'transaction' | 'agreement' | 'law'`）の直接リンクまたは直接/`fact` 経由の客観ノード接続が 1 件以上存在する場合のみ `true`** とし、0 件（`fact` や `context` のみ含む）の主張は `hasObjectiveBacking: false` として `unbackedClaimIds` へ収録する。

9. **時系列ビュー本格グラフィカル座標計算の不変条件（Rev.4・`REQ-158`）**:
   - `computeGraphicalTimelineLayout` は暗黙の `Date.now()` / `new Date()` を一切使用せず、基準日（`todayYmd`）は呼び出し元から明示注入される（省略時は今日基準線を出力しない）。日付付ノード 0 件（空ケース）でも例外や `NaN` を発生させず、有限の最小 SVG 寸法・`minDateYmd: null`・`maxDateYmd: null`・空の軸/レーン/矢印配列を `ok(...)` で返却する。
   - **時間比例横軸＋空白期間自動圧縮（`gapBreaks`）**: 日付付イベント群の昇順暦日差が `gapCompressThresholdDays`（既定 `90` 日）を超える区間を自動検出し、空白幅を固定圧縮幅へ収めるとともに `// Nヶ月経過 //` 等の `elapsedLabel` を持つ `GraphicalTimelineGapBreak` を生成する。これにより数年に跨る事案でも密集期が重ならず判読性を維持する。
   - **ズーム範囲（`zoomStartRatio`..`zoomEndRatio`）＆概要密度ミニマップ（`densityBins`）**: 全期間を一定ビン数（既定 `24` ビン）へ分割した正規化密度ヒストグラム（`normalizedHeight ∈ [0, 1]`）を決定論算出し、選択ズーム窓に応じてメイン SVG の座標系をスケールする。
   - **期間バー（ガント）トラック（`ganttSpans`）**: `pinnedContexts`（`CTX-` の `periodNote` 解析）および `endDateYmd` を持つ `agreement` / 期間要素から、衝突回避された段（`rowIndex`）へ水平期間バーを配置する。終了日未定（継続中）は `ongoingEnd: true` で右端まで延伸する。
   - **スイムレーン衝突回避段組み ＆ SVG 水平内包不変条件（`swimlanes` / `ganttSpans`）**: `swimlaneGroupBy === 'actor'` では関与人物別レーン（人物未指定は「未割当・共通」レーン）、`'kind'` では `NODE_KIND_SORT_ORDER` 順の種別レーンを生成する。同一レーン内で X 座標範囲が重なるイベントカードは自動的に複数段（`staggerRow = 0, 1, 2, ...`）へ振り分け、カード重なりゼロと決定論高さを保証する。**さらに全イベントカードおよび全ガント期間バーについて、最大日付（`maxDay`）配置要素や単日イベントを含めて `ev.xPx >= laneLabelWidthPx` かつ `ev.xPx + ev.widthPx <= svgWidth`、`span.startX >= laneLabelWidthPx` かつ `span.startX + span.widthPx <= svgWidth` を満たし、右端カードおよび期間バーが SVG `viewBox` 外へ見切れないこと**を保証する。
   - **レーン間有向矢印（`crossLaneArrows`）**: 入力 `edges` のうち可視イベント同士を結ぶ有向エッジ（特に `causes` / `timeline-next` / `money-flow` / `communication` / `contradicts` / `supports`）の滑らかな三次ベジェ `svgPathD` を生成する（すべて有限数値）。
   - **中央軸・左右対比（`verticalSplitEntries`）**: `partySide === 'opponent'` は `'right'`、`'self'`・`'third-party'` または既定の中立事実・背景・契約・証跡は `'left'`、共通節目（`deadline` 等）は `'center'` へ決定論配置し、直前項目からの経過期間ラベル（`elapsedGapLabel`）および長期空白フラグ（`isLongGap`）を算出する。各エントリの `dateLabel` は `item.displayDateLabel` が非空であればそれを優先し、省略時は `item.canonicalDateYmd` を用いる。
    - **元精度表示ラベルの伝播（Rev.5・`REQ-166`）**: `projectTimelinePerspectiveViewModel` は入力ノードの `displayDateLabel` を `TimelineEntryItem.displayDateLabel` へそのまま伝播し（未指定時は省略または `undefined`）、`YYYY` や `YYYY-MM` の元精度を保持したまま `canonicalDateYmd` 基準で時系列バケット整列・座標配置を行う。
    - **粒度別 SVG 時間軸目盛り生成（Rev.7・`REQ-185` / `AC-12`）**: `computeGraphicalTimelineLayout` は暦日軸（`axisMode === 'calendar'`）の `axisTicks` を生成する際、`input.viewModel.granularity` に応じて目盛り刻み・日本語ラベル書式を決定論的に切り替える（同一データでも `year` / `month` / `day` 切替で目盛りが視覚変化すること）：
      - `'year'`: 年境界（1 月 1 日または対象期間内の代表年点）ごとに `YYYY年` 形式で生成（過密時は年ステップを自動間引き）。
      - `'month'`: 月境界ごとに `YYYY年M月` 形式で生成（長期スパン時は月ステップを自動間引き）。
      - `'day'` / `'detail'`: 日単位で `M/D`（年跨ぎ先頭または複数年スパン時は `YYYY/M/D`）形式で生成（長期スパン時は日ステップを自動間引き）。
      - すべての `axisTicks` は `xPx ∈ [laneLabelWidthPx, svgWidth]` の有限数値かつ単調増加（重複キーゼロ）を満たす。
      - `axisMode === 'relative-order'`（有日付 0 件の相対順序軸）では `granularity` 値にかかわらず `順序 1`, `順序 2`, ... の等間隔順序目盛りを維持する。
10. **時系列最上位不変原則・統一日時表現・相対順序軸・存在可能範囲バー・タイトル最優先ラベルの不変条件（Rev.6・`REQ-169`, `REQ-170`, `REQ-172`, `REQ-174`）**:
    - **相対順序制約の統合抽出（全 9 種対象）**: `projectTimelinePerspectiveViewModel` および `computePerspectiveLayout` は、全 9 種ノードの ① `temporalExpression`（`between` / `after` / `before` / `around`＋暦日 5 種）、② 旧 `afterNodeId` / `beforeNodeId`（`temporalExpression` 未設定時の後方互換フォールバック）、および ③ `edges` 内の時系列関連 2 種（`timeline-next` / `causes` のみ。他の非時系列 10 種エッジは順序・範囲に一切混入させない）を統合評価する。`temporalExpression.kind` の `bound.kind === 'entity'` は `node.id` または `node.refId` のいずれからも決定論解決し、自己参照・論理削除/フィルタ除外アンカーは `INVALID_INPUT` とせず安全に警告・フォールバック処理してノード消失ゼロを保証する。
    - **`axisMode` の 3 値決定論判定（`REQ-169`）**:
      - `'calendar'`: 暦日確定項目が 1 件以上存在する（または `between` 等の境界に有効な `date` 境界が 1 件以上存在し暦日軸を生成できる）場合。
      - `'relative-order'`: 暦日確定項目が 0 件かつ `date` 境界も 0 件だが、相対日時表現（`between` / `after` / `before` / `around`）または時系列関連エッジ（`timeline-next` / `causes`）に参加する項目が 1 件以上存在する場合。このとき Kahn 法（循環時は `lexoRank ASC, kindRank ASC, id ASC` で決定論的ブレークし `hasTemporalConflict: true` を付与）により `relativeOrderStep = 1, 2, ...` の相対順序軸を構築し、**日付 0 件でも `datedBuckets`（順序ステップ別バケット：`順序 1`・`順序 2` 等）および `rangeItems` を埋めて全 3 表示モードを正常描画可能とする**。
      - `'empty'`: 暦日項目・相対指定項目・時系列エッジ参加項目のすべてが 0 件の場合（完全孤立の時期不明項目のみ、または全 0 件）。
    - **存在可能範囲（`rangeItems`）の分離と捏造禁止（`REQ-170`, `REQ-172`）**:
      - `between` / `after` / `before` / `around`（および複数エッジ由来で区間制約を持つ無日付項目）は、A と B の間に 10 件・30 件の他出来事があっても勝手な 1 点（A の直後や中点日付等）へ捏造配置せず、`viewModel.rangeItems`（`isUncertaintyRange: true`, `rangeDisplayLabel` は人間向けタイトル最優先表記、例：`賃貸借契約 〜 督促送付 の間`）へ収録する。
      - ただし `axisMode === 'relative-order'` で純粋な直線チェーン（例：`A → B → C` の `timeline-next` / `causes` または単一アンカー連鎖で他ノードの基準となっているアンカーノード）は Kahn 順序ステップ（`relativeOrderStep`）の基準点として `datedBuckets` へ配置し、純粋な存在可能範囲指定項目（`between(A, B)` や `around(A)` 等）を `rangeItems` として区間表現する。
      - `undatedItems`（下段「時期・順序未指定」トレイ）へ残るのは、暦日・相対日時表現・時系列関連エッジ（`timeline-next`/`causes`）のいずれも一切持たない**完全孤立項目のみ**とする。
      - 循環や矛盾（例：`between(dateA, dateB)` の逆転・`after(B)` かつ `before(A)` で `B > A`）はノードを絶対に消失させず、`hasTemporalConflict: true` かつ日本語の `temporalConflictNote` を付与して安全配置する。
    - **スイムレーン図 存在可能範囲バー（`uncertaintyBands`）の幾何＆水平内包不変条件**:
      - `computeGraphicalTimelineLayout` は常に `axisMode`・`uncertaintyBands`・`verticalSplitRangeEntries` を設定して返却する（`axisMode === 'relative-order'` では `axisTicks` に `順序 1`, `順序 2`, ... の等間隔順序目盛りを生成し、`swimlanes` と `uncertaintyBands` と `verticalSplitEntries` を完全算出する）。
      - 各 `GraphicalTimelineUncertaintyBand` は対応する対象スイムレーン（`laneId`）内に配置し、既存点イベントと衝突しない独立段（`staggerRow`）へ割り当ててレーン高さを拡張する。
      - 開始境界 `startX`・終了境界 `endX` の解決：`between(A, B)` は `A` 位置から `B` 位置まで（`openStart: false, openEnd: false`）、`after(A)` は `A` から右端方向へ（`openEnd: true`）、`before(B)` は左端方向から `B` まで（`openStart: true`）、`around(A)` は `A` を中心とした対称許容帯（`openStart: false, openEnd: false`）。最小視認幅を確保しつつ、**全 `band` について `band.startX >= laneLabelWidthPx` かつ `band.startX + band.widthPx <= svgWidth`（および `band.widthPx > 0`・全座標有限数値）を厳密保証**する。
    - **中央軸・左右対比 範囲連動エントリ（`verticalSplitRangeEntries`）の不変条件**:
      - `rangeItems` の各項目について、当該範囲がまたぐ `verticalSplitEntries` の `item.id` 一覧を以下の決定論規則で算出し、`verticalSplitEntries` 内の登場順を保持して `coveredEntryIds` へ格納する（`verticalSplitEntries` の中央時系列行へ架空の 1 点として割り込ませない）：
        - 順序位置 `pos(e)` は `axisMode === 'calendar'` では `canonicalDateYmd`（同一日は `verticalSplitEntries` のインデックス順）、`axisMode === 'relative-order'` では `relativeOrderStep`（同ステップはインデックス順）とする。
        - `between(lower, upper)`: `pos(lower)` と `pos(upper)` がともに解決可能なとき `pos(lower) <= pos(e) <= pos(upper)` を満たす全エントリ（逆転時 `pos(lower) > pos(upper)` は `min..max` ではなく `hasConflict: true` を立てたうえで両端アンカー自体が `verticalSplitEntries` に存在すればそれらを含める）。片側のみ解決可能なら解決側を基準に `after`/`before` 準拠で収集する。
        - `after(lower)`: `pos(lower)` が解決可能なとき `pos(e) >= pos(lower)` を満たす全エントリ。
        - `before(upper)`: `pos(upper)` が解決可能なとき `pos(e) <= pos(upper)` を満たす全エントリ。
        - `around(anchor)`: `anchor` 自体（存在時）および `anchor` と同一バケット／同一 `relativeOrderStep`（`calendar` で `date` 境界の場合は同日または同一月バケット）に属するエントリ群。
        - いずれの境界アンカーも解決不能（論理削除・フィルタ除外等）な場合でも範囲エントリ自体は消失させず、`coveredEntryIds: []` として安全に返却する。
    - **人間向け「タイトル最優先・ID 控えめ」ラベル不変条件（`REQ-174`）**:
      - `GraphicalTimelineReferenceLine`（期限基準線 `kind === 'deadline'`）の `label` は `期限: タイトル` とし、先頭へ `DDL-...` ID を結合しない。
      - `rangeDisplayLabel` / `GraphicalTimelineUncertaintyBand.rangeLabel` / `GraphicalTimelineSplitRangeEntry.rangeLabel` / `inferredRangeLabel` は常にアンカーの人間向けタイトル（未解決時のみ控えめ補助表記）を用いる。
11. **人物・組織相関ビュー 4 表現グラフィカル座標計算の不変条件（Rev.4・`REQ-159`）**:
    - `computeGraphicalActorRelationLayout` は 1 回の純粋呼び出しで 4 表現すべての決定論座標を算出し、すべての数値が有限・非負・重複ゼロであることを保証する。人物 0 件（空ケース）でも例外や `NaN` を発生させず、4 表現すべて有限最小寸法・空配列・`egoNetwork.centerActorId: null` を `ok(...)` で返却する。
    - **本格組織図 SVG（`orgChart`）**: `actorKind` が `'organization' | 'department' | 'public-agency'` または子要素を持つ組織ノードを包含コンテナ（`enclosureBoxes`）として階層配置し、配下の部署・個人ボックス（`nodeBoxes`）を同階層横揃えで配置する。`hierarchy` / `affiliated` 接続は直交エルボー経路（`M x1 y1 V midY H x2 V y2`・`style: 'solid'`）、非公式/一般関係は破線（`style: 'dashed'`）で生成する。`collapsedBranchIds` に含まれる組織は子孫ボックスを折りたたみ、`descendantCount` へ格納する。循環親子関係が存在しても無限ループせず安全に切断する。
    - **陣営クラスタ型ソシオグラム（`sociogram`）**: 各人物の `factionZone`（明示未指定時は `roleLabel`/`actorKind` から決定論推定：`'self' | 'opponent' | 'third-party'`）に基づき 3 つの陣営ゾーン（当方側・相手方側・第三者/機関/専門家）へ分離配置し、関係エッジは重複ペアを扇状ベジェ曲線へ分離、接触・関連件数に応じた線幅（`strokeWidthPx ∈ [1.5, 5]`）を決定論算出する。
    - **エゴネットワーク同心円放射図（`egoNetwork`）**: 選択人物（未指定時は関連件数最多人物または先頭人物）を中心（`ring: 0`）へ配置し、直接接続された 1 次関係者を内円（`ring: 1`）、2 ホップ間接関係者を外円（`ring: 2`）へ等角放射配置する。関係者同士の接続（Alter-Alter Tie）は `isAlterAlterTie: true` の補助弧として生成する。
    - **ヒートマップ型ソシオマトリクス（`heatmapMatrix`）**: 陣営クラスタ順で人物を配列し、全ペアのセルへ関係件数・5 段階強度レベル（`intensityLevel: 0 | 1 | 2 | 3 | 4`）・代表種別（`dominantKind`）を割り当てる。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（完全純粋・ゼロ I/O）。共通型 `ContextCategory`, `GraphEdgeDirection`, `GraphEdgeAnchorMode`, `RelativeTemporalExpressionKind`, `Result`, `TemporalExpression`, `TimelineAxisMode`、`D-33` 契約型（`TimelineDisplayMode`, `TimelineSwimlaneGroupBy`, `ActorGraphicalDisplayMode`）、および `D-17` 契約型（`ClaimSide`, `ClaimAdmissionStatus`）のみ参照。
- **交換境界**: 将来的に水平スイムレーンやフォースレイアウトを追加・高度化する場合も、本部品の純粋レイアウト契約を維持したまま `U-05`〜`U-09` の描画層と独立交換できる。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**:
  1〜5. Rev.1〜Rev.3 記載のとおり。
  6. スイムレーン・ガント・組織図・ソシオグラム・エゴネットワークの SVG 座標計算を `U-07` / `U-08` React コンポーネント内部の `useMemo` へ直接記述する案。
  7. 日付 0 件の相対順序ケースを空白案内画面へ逃がす旧方針（旧 `REQ-166` #3）、および `between(A, B)` 項目を A と B の中点日付や A 直後の 1 点スロットへ架空配置する案。
- **棄却理由**:
  6. v2.0（`REQ-158`, `REQ-159`）では、空白期間圧縮・衝突回避段組み・包含コンテナ直交エルボー・陣営クラスタ・2 ホップ同心円放射配置といった複雑な幾何計算を DOM 非依存の純粋単体テストで厳密検証する必要があるため、すべての座標計算を `D-34` Rev.4 へ集約し、`U-07` / `U-08` は `D-34` 算出ジオメトリ＋`D-33` テーマトークンの純粋描画に専念させる構造とした。
  7. v2.3 Rev.6（`REQ-169`, `REQ-170`, `REQ-172`, `REQ-174`）では、「時系列とは、時間がなくても並ぶものである」「A と B の間には大量の他出来事があり得るため単一点捏造は事実歪曲になる」という最上位原則に基づき、日付 0 件でも Kahn 相対順序軸（`axisMode: 'relative-order'`）で全 3 モードを描画し、範囲指定は `rangeItems`／レーン内 `uncertaintyBands`（水平内包保証）／左右対比 `verticalSplitRangeEntries`（`coveredEntryIds` 区間連動）として誠実に表現する契約へ昇格させた。
- **v1.9 Phase 3 リファクタリング記録（F-01 解消）**: `exportFilteredGraphMermaid` の入力型および `PerspectiveGraphNodeInput` / `PerspectiveGraphEdgeInput` / `NodePerspectiveQuery` / `PerspectiveEdgeRenderItem` を `.contract.ts` と完全一致させ、`hasObjectiveBacking` の認定対象を `D-17` と同一の客観 5 種（`evidence`/`message`/`transaction`/`agreement`/`law`）へ厳密統一した。
- **v2.2 Rev.5 Phase 1 改定（REQ-166）**: `PerspectiveGraphNodeInput.partySide` 4 値定義を `.contract.ts` と同期し、部分精度日付の元表記を保持するための `displayDateLabel?: string | null`（`REQ-160` 日付捏造禁止との両立）、全 9 種未配置レコード投影（`unplaced:${refId}`）・`endDateYmd`/`partySide` 配線・右端カード水平内包不変条件を正式契約化した。
- **v2.3 Rev.6 Phase 1 改定（REQ-169, REQ-170, REQ-172, REQ-174）**: `axisMode`（`'calendar' | 'relative-order' | 'empty'`）、`rangeItems`、`edges?` 入力、`GraphicalTimelineUncertaintyBand`、`GraphicalTimelineSplitRangeEntry`、およびタイトル最優先ラベル規約を追加した。
- **v2.3 Rev.6 Phase 3 リファクタリング記録（F-04 解消）**: §2.1 入力/出力要約へ `temporalExpression`・`edges?`・`axisMode`・`rangeItems`・`uncertaintyBands`・`verticalSplitRangeEntries` を同期し、`projectTimelinePerspectiveViewModel` における `edges?` のエラー境界（`INVALID_INPUT` / `DUPLICATE_ENTITY`）および `verticalSplitRangeEntries[].coveredEntryIds` の 4 種別別決定論規則を §3.2 #10 へ厳密明記した。
- **v2.5 Rev.7 Phase 3 リファクタリング記録（R-02 解消・`REQ-185` / `AC-12`）**: `computeGraphicalTimelineLayout` の暦日軸 `axisTicks` 生成へ `input.viewModel.granularity`（`'year' | 'month' | 'day' | 'detail'`）に応じた目盛り刻み・日本語書式切替規則（`YYYY年` / `YYYY年M月` / `M/D`）および `relative-order` 維持規則を契約化した。

## 6. ステータス（v2.5 Rev.7）
- **現在フェーズ**: v2.5 Rev.7 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
