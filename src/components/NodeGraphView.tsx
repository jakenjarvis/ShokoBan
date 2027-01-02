import {
  AlertTriangle,
  Briefcase,
  CheckSquare,
  Code2,
  ExternalLink,
  GitBranch,
  LayoutList,
  Link2,
  MoreHorizontal,
  Plus,
  Sparkles,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GraphEdgeAnchorMode } from '../domain/common/contracts';
import {
  CANVAS_DEFAULT_ZOOM,
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  type CanvasCameraState,
  type CanvasContentBounds,
  type CanvasDrawerMode,
  CLAIM_ADMISSION_STATUS_CATALOG,
  CLAIM_SIDE_CATALOG,
  COMPACT_WORKBENCH_HEIGHT_PX,
  COMPACT_WORKBENCH_WIDTH_PX,
  GRAPH_EDGE_ANCHOR_MODE_CATALOG,
  GRAPH_EDGE_KIND_CATALOG,
  GRAPH_NODE_KIND_CATALOG,
  type GraphEdgeKind,
  type GraphNodeKind,
  MODELESS_PLACEMENT_CATALOG,
  type ModelessWindowKind,
  type NodeContextAction,
  type NodeUtilityWindowKind,
  TIMELINE_SWIMLANE_GROUP_BY_CATALOG,
  type TimelineSwimlaneGroupBy,
  UNIFIED_SHELL_LAYOUT,
  WORKSPACE_LAYER_Z_INDEX,
  WORKSPACE_PREF_STORAGE_KEYS,
} from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { GraphEdge, GraphNode } from '../domain/contracts';
import { factEvidenceGraphEngine } from '../domain/graph/factEvidenceGraphEngine';
import type {
  ClaimAdmissionStatus,
  ClaimSide,
} from '../domain/graph/factEvidenceGraphEngine.contract';
import { createNodeMultiPerspectiveLayoutEngine } from '../domain/graph/nodeMultiPerspectiveLayoutEngine';
import {
  type CanvasDualFilterState,
  DEFAULT_NODE_HEIGHT_PX,
  DEFAULT_NODE_WIDTH_PX,
  type NodePerspectiveMode,
  type PerspectiveEdgeKind,
  type PerspectiveNodeKind,
  type TimelineZoomGranularity,
} from '../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import { createWorkspaceSheetEngine } from '../domain/graph/workspaceSheetEngine';
import type {
  RelationSheetNodeScopeMode,
  WorkspaceSheet,
  WorkspaceSheetKind,
  WorkspaceSheetViewConfig,
} from '../domain/graph/workspaceSheetEngine.contract';
import { projectCaseGraphForD17, useVault } from '../store/vaultStore';
import { AiAndLawView } from './AiAndLawView';
import { BacklinkInspectorPanel } from './BacklinkInspectorPanel';
import {
  buildActiveActorMap,
  buildActorPerspectiveInputsFromCase,
  buildCanvasNodeCardModel,
  buildClaimMatrixInputsFromCase,
  buildPerspectiveInputsFromCase,
  NODE_KIND_LABEL_BY_KIND,
  TIMELINE_GRANULARITY_CATALOG,
} from './graph/nodeGraphViewMappers';
import { useModelessWindows } from './modeless/ModelessWindowContext';
import { ModelessWindowBody } from './modeless/ModelessWindowForms';
import {
  UiButton,
  UiCommandBar,
  UiDrawerPanel,
  UiDropdownMenu,
  type UiDropdownMenuItem,
  type UiGlobalMessageTone,
  UiListRow,
  UiNoticeBanner,
  UiSurfaceCard,
} from './primitives';
import { ActorRelationPerspectiveView } from './pure/ActorRelationPerspectiveView';
import { CanvasDualFilterBar } from './pure/CanvasDualFilterBar';
import type { RelationSheetNodePickerItem } from './pure/canvasDualFilterBar.contract';
import { CanvasNodeCardAndOnNodeMenu } from './pure/CanvasNodeCardAndOnNodeMenu';
import { ClaimsMatrixPerspectiveView } from './pure/ClaimsMatrixPerspectiveView';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import { MultiEdgeSvgLayer } from './pure/MultiEdgeSvgLayer';
import { TimelinePerspectiveView } from './pure/TimelinePerspectiveView';
import type { TimelineZoomRange } from './pure/timelinePerspectiveView.contract';
import { UnifiedInteractiveCanvasViewport } from './pure/UnifiedInteractiveCanvasViewport';
import { UnifiedModelessWindowFrame } from './pure/UnifiedModelessWindowFrame';
import { TimelinePersonOrgView } from './TimelinePersonOrgView';

const INITIAL_CANVAS_CAMERA: CanvasCameraState = {
  panX: 28,
  panY: 84,
  scale: CANVAS_DEFAULT_ZOOM,
};

const ALL_NODE_KINDS: readonly GraphNodeKind[] = GRAPH_NODE_KIND_CATALOG.map((o) => o.value);
const ALL_EDGE_KINDS: readonly GraphEdgeKind[] = GRAPH_EDGE_KIND_CATALOG.map((o) => o.value);

const perspectiveEngine = createNodeMultiPerspectiveLayoutEngine();
const sheetEngine = createWorkspaceSheetEngine();

const EDGE_TYPE_LABELS: Readonly<Record<GraphEdge['type'], string>> = Object.fromEntries(
  GRAPH_EDGE_KIND_CATALOG.map((o) => [o.value, o.label]),
) as Record<GraphEdge['type'], string>;

const ADD_MENU_ITEMS: readonly {
  readonly label: string;
  readonly kind: ModelessWindowKind;
  readonly title: string;
  readonly width?: number;
  readonly height?: number;
}[] = [
  { label: '出来事を記録', kind: 'event-quick-record', title: '出来事を記録' },
  {
    label: '前提・背景事情を記録',
    kind: 'context-quick-record',
    title: '前提・背景事情を記録',
  },
  { label: '主張・争点を起票', kind: 'claim-editor', title: '主張を起票' },
  { label: '原本証跡を保全登録', kind: 'evidence-quick-ingest', title: '原本証跡を登録' },
  { label: '作成文書を新規作成', kind: 'doc-quick-create', title: '作成文書を作成' },
  {
    label: 'チャット履歴を取込・閲覧',
    kind: 'chat-workbench',
    title: 'チャット作業台',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  { label: '人物・法人を登録', kind: 'actor-quick-register', title: '人物・法人を登録' },
  { label: '合意・契約を登録', kind: 'agreement-quick-register', title: '合意条件を登録' },
  { label: '金銭取引を記録', kind: 'transaction-quick-record', title: '金銭取引を記録' },
  {
    label: 'e-Gov法令を検索してノード化',
    kind: 'law-research',
    title: 'e-Gov法令検索・条文登録',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  { label: '法的期限を登録', kind: 'deadline-quick-record', title: '法的期限を登録' },
  {
    label: '登録済みデータから配置',
    kind: 'existing-entity-place',
    title: '既存データをキャンバスへ配置',
  },
];

const WORKBENCH_MENU_ITEMS: readonly {
  readonly label: string;
  readonly description: string;
  readonly kind: ModelessWindowKind;
  readonly title: string;
  readonly width: number;
  readonly height: number;
}[] = [
  {
    label: '原本証跡・黒塗り・OCR',
    description: '原本保全、ハッシュ検証、黒塗り焼き込み、OCR検索層',
    kind: 'evidence-workbench',
    title: '原本証跡・黒塗り・OCR作業台',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  {
    label: '作成文書・Markdown・Office',
    description: '陳述書・主張書面・DOCX/XLSXプレビュー・版履歴',
    kind: 'document-workbench',
    title: '作成文書・書面編集作業台',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  {
    label: 'チャット差分取込・名寄せ',
    description: 'LINE/メール取込、話者名寄せ、証拠引用',
    kind: 'chat-workbench',
    title: 'チャット履歴・名寄せ作業台',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  {
    label: '詳細年表・編集監査履歴・期限',
    description: '編集差分履歴、無日付出来事の前後挿入、法的期限管理',
    kind: 'timeline-workbench',
    title: '詳細年表・編集監査履歴・期限管理',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  {
    label: '人物マスタ・人物別ドシエ・仮名',
    description: '関係者一覧、人物別出来事抽出、事案専用仮名上書き',
    kind: 'actor-dossier',
    title: '人物マスタ・人物別ドシエ',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  {
    label: '事実ベース組織図・相関図（出力）',
    description: '組織系統・関係者相関の編集および PDF/PNG/SVG 出力',
    kind: 'org-chart-workbench',
    title: '組織図・関係者相関図',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  {
    label: 'e-Gov法令検索・オフライン条文',
    description: '法令条文の検索・ローカル保全・ノード化',
    kind: 'law-research',
    title: 'e-Gov法令検索・条文登録',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  {
    label: '準備チェックリスト・BYO-AI相談',
    description: '紛争類型別チェックリスト・仮名化プレビュー付きAI監査',
    kind: 'ai-checklist-workbench',
    title: '準備チェックリスト・BYO-AI相談',
    width: COMPACT_WORKBENCH_WIDTH_PX,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
  {
    label: '利用シナリオ案内（手順ガイド）',
    description: 'いまの状況に応じた次の作業手順へ直接ジャンプ',
    kind: 'scenario-guide',
    title: '利用シナリオ案内（いまやるべき操作）',
    width: 440,
    height: COMPACT_WORKBENCH_HEIGHT_PX,
  },
];

function persistCanvasPreference(key: string, value: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function readStoredShowActorNodes(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.localStorage.getItem(WORKSPACE_PREF_STORAGE_KEYS.SHOW_ACTOR_NODES_ON_MAP) === 'true'
    );
  } catch {
    return false;
  }
}

function readStoredAnchorMode(): GraphEdgeAnchorMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PREF_STORAGE_KEYS.DEFAULT_EDGE_ANCHOR_MODE);
    if (raw === 'auto' || raw === 'border-port' || raw === 'center-clipped') return raw;
    return 'auto';
  } catch {
    return 'auto';
  }
}

function readStoredTimelineSwimlaneGroupBy(): TimelineSwimlaneGroupBy {
  if (typeof window === 'undefined') return 'actor';
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PREF_STORAGE_KEYS.TIMELINE_SWIMLANE_GROUP_BY);
    return TIMELINE_SWIMLANE_GROUP_BY_CATALOG.some((o) => o.value === raw)
      ? (raw as TimelineSwimlaneGroupBy)
      : 'actor';
  } catch {
    return 'actor';
  }
}

function preferredSizeForWindowKind(kind: ModelessWindowKind): { width?: number; height?: number } {
  switch (kind) {
    case 'evidence-workbench':
    case 'document-workbench':
    case 'chat-workbench':
    case 'timeline-workbench':
    case 'actor-dossier':
    case 'org-chart-workbench':
    case 'law-research':
    case 'ai-checklist-workbench':
      return { width: COMPACT_WORKBENCH_WIDTH_PX, height: COMPACT_WORKBENCH_HEIGHT_PX };
    default:
      return {};
  }
}

function resolvePerspectiveFromSheetKind(kind: WorkspaceSheetKind): NodePerspectiveMode {
  if (kind === 'relation-map') return 'relation';
  if (kind.startsWith('timeline-')) return 'timeline';
  if (kind.startsWith('actor-')) return 'actor';
  return 'claims';
}

export interface NodeGraphViewProps {
  readonly activeSheet?: WorkspaceSheet;
  readonly onUpdateSheetViewConfig?: (patch: Partial<WorkspaceSheetViewConfig>) => void;
  readonly onSetSheetNodePosition?: (nodeId: string, x: number, y: number) => void;
  readonly onNotifyMessage?: (tone: UiGlobalMessageTone, message: string) => void;
  readonly focusedEntityId?: string | null;
  readonly focusedPerspective?: NodePerspectiveMode | null;
  readonly focusSeq?: number;
  readonly onJumpToPayments?: (refId: string) => void;
  readonly onSendToAiConsultant?: (promptText: string) => void;
  readonly onOpenAiSettings?: () => void;
  readonly selectedNodeId?: string | null;
  readonly onSelectedNodeIdChange?: (nodeId: string | null) => void;
}

export const NodeGraphView: React.FC<NodeGraphViewProps> = ({
  activeSheet,
  onUpdateSheetViewConfig,
  onSetSheetNodePosition,
  onNotifyMessage,
  focusedEntityId,
  focusedPerspective,
  focusSeq,
  onJumpToPayments,
  onSendToAiConsultant,
  onOpenAiSettings,
  selectedNodeId: controlledSelectedNodeId,
  onSelectedNodeIdChange,
}) => {
  const {
    activeCase,
    globalData,
    livePseudonymMode,
    maskText,
    getCurrentIso,
    addGraphNode,
    moveGraphNode,
    addGraphEdge,
    upsertClaim,
    updateEntityTemporalExpression,
    toggleNodeAiFlagResolved,
    normalizeLegacyActorEdgesToAttributes,
  } = useVault();
  const {
    policy,
    windows,
    payloads,
    maximizedBounds,
    registerCanvasCameraGetter,
    openWindow,
    focusWindow,
    moveWindow,
    resizeWindow,
    setWindowPlacement,
    resizeDockWindow,
    minimizeWindow,
    toggleMinimizeWindow,
    toggleMaximizeWindow,
    closeWindow,
    navigateToTab,
    openAiSettings,
  } = useModelessWindows();

  const currentSheetId = activeSheet?.id ?? 'sheet-default-relation';
  const currentSheetKind: WorkspaceSheetKind = activeSheet?.sheetKind ?? 'relation-map';
  const viewCfg = activeSheet?.viewConfig;

  const [fallbackPerspective, setFallbackPerspective] = useState<NodePerspectiveMode>('relation');
  const perspective: NodePerspectiveMode = activeSheet
    ? resolvePerspectiveFromSheetKind(activeSheet.sheetKind)
    : fallbackPerspective;

  const [localTimelineGranularity, setLocalTimelineGranularity] =
    useState<TimelineZoomGranularity>('month');
  const [localVisibleNodeKinds, setLocalVisibleNodeKinds] =
    useState<readonly PerspectiveNodeKind[]>(ALL_NODE_KINDS);
  const [localVisibleEdgeKinds, setLocalVisibleEdgeKinds] =
    useState<readonly PerspectiveEdgeKind[]>(ALL_EDGE_KINDS);
  const [localShowActorNodesOnMap, setLocalShowActorNodesOnMap] =
    useState<boolean>(readStoredShowActorNodes);
  const [localDefaultEdgeAnchorMode, setLocalDefaultEdgeAnchorMode] =
    useState<GraphEdgeAnchorMode>(readStoredAnchorMode);
  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const [localNodeScopeMode, setLocalNodeScopeMode] =
    useState<RelationSheetNodeScopeMode>('all-filtered');
  const [localIncludedNodeIds, setLocalIncludedNodeIds] = useState<readonly string[]>([]);
  const [localTimelineSwimlaneGroupBy, setLocalTimelineSwimlaneGroupBy] =
    useState<TimelineSwimlaneGroupBy>(readStoredTimelineSwimlaneGroupBy);
  const [localTimelineZoomRange, setLocalTimelineZoomRange] = useState<TimelineZoomRange>({
    startRatio: 0,
    endRatio: 1,
  });
  const [localCollapsedBranchIds, setLocalCollapsedBranchIds] = useState<readonly string[]>([]);
  const [localSelectedActorId, setLocalSelectedActorId] = useState<string | null>(null);
  const [localPinnedContextsCollapsed, setLocalPinnedContextsCollapsed] = useState(false);
  const [localTimelineSelectedKinds, setLocalTimelineSelectedKinds] = useState<
    readonly PerspectiveNodeKind[]
  >([]);
  const [localTimelineSelectedActorId, setLocalTimelineSelectedActorId] = useState<string | null>(
    null,
  );

  // Effective sheet-scoped settings (prefer sheet viewConfig when activeSheet is provided)
  const visibleNodeKinds = viewCfg?.visibleNodeKinds ?? localVisibleNodeKinds;
  const visibleEdgeKinds = viewCfg?.visibleEdgeKinds ?? localVisibleEdgeKinds;
  const showActorNodesOnMap = viewCfg?.showActorNodesOnMap ?? localShowActorNodesOnMap;
  const defaultEdgeAnchorMode = viewCfg?.defaultEdgeAnchorMode ?? localDefaultEdgeAnchorMode;
  const searchQuery = viewCfg?.searchQuery ?? localSearchQuery;
  const nodeScopeMode: RelationSheetNodeScopeMode = viewCfg?.nodeScopeMode ?? localNodeScopeMode;
  const includedNodeIds: readonly string[] = viewCfg?.includedNodeIds ?? localIncludedNodeIds;
  const timelineGranularity = viewCfg?.timelineGranularity ?? localTimelineGranularity;
  const timelineSwimlaneGroupBy = viewCfg?.timelineSwimlaneGroupBy ?? localTimelineSwimlaneGroupBy;
  const timelineZoomRange = viewCfg?.timelineZoomRange ?? localTimelineZoomRange;
  const pinnedContextsCollapsed = viewCfg?.pinnedContextsCollapsed ?? localPinnedContextsCollapsed;
  const timelineSelectedKinds = viewCfg?.timelineSelectedKinds ?? localTimelineSelectedKinds;
  const timelineSelectedActorId =
    viewCfg?.timelineSelectedActorId !== undefined
      ? viewCfg.timelineSelectedActorId
      : localTimelineSelectedActorId;
  const collapsedBranchIds = viewCfg?.collapsedBranchIds ?? localCollapsedBranchIds;
  const selectedActorId =
    viewCfg?.focusActorId !== undefined ? viewCfg.focusActorId : localSelectedActorId;

  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [internalSelectedNodeId, setInternalSelectedNodeId] = useState<string | null>(null);
  const selectedNodeId =
    controlledSelectedNodeId !== undefined ? controlledSelectedNodeId : internalSelectedNodeId;
  const setSelectedNodeId = useCallback(
    (next: string | null) => {
      setInternalSelectedNodeId(next);
      onSelectedNodeIdChange?.(next);
    },
    [onSelectedNodeIdChange],
  );
  const [activeDrawer, setActiveDrawer] = useState<CanvasDrawerMode>('none');
  const [connectMode, setConnectMode] = useState<{
    readonly sourceNodeId: string;
    readonly defaultEdgeType: GraphEdgeKind;
  } | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    readonly nodeId: string;
    readonly x: number;
    readonly y: number;
  } | null>(null);
  const [camera, setCamera] = useState<CanvasCameraState>(
    () => viewCfg?.camera ?? INITIAL_CANVAS_CAMERA,
  );

  // Restore sheet camera when switching sheets
  const prevSheetIdRef = useRef<string>(currentSheetId);
  useEffect(() => {
    if (prevSheetIdRef.current !== currentSheetId) {
      prevSheetIdRef.current = currentSheetId;
      setCamera(activeSheet?.viewConfig.camera ?? INITIAL_CANVAS_CAMERA);
      setConnectMode(null);
      setDragPreview(null);
      setActiveDrawer('none');
    }
  }, [currentSheetId, activeSheet]);

  const notifyMessage = useCallback(
    (tone: UiGlobalMessageTone, message: string) => {
      onNotifyMessage?.(tone, message);
    },
    [onNotifyMessage],
  );

  const patchViewConfig = useCallback(
    (patch: Partial<WorkspaceSheetViewConfig>) => {
      onUpdateSheetViewConfig?.(patch);
    },
    [onUpdateSheetViewConfig],
  );

  const handleCameraChange = useCallback(
    (next: CanvasCameraState) => {
      setCamera(next);
      patchViewConfig({ camera: next });
    },
    [patchViewConfig],
  );

  const handleSetVisibleNodeKinds = useCallback(
    (next: readonly PerspectiveNodeKind[]) => {
      setLocalVisibleNodeKinds(next);
      patchViewConfig({ visibleNodeKinds: next });
    },
    [patchViewConfig],
  );

  const handleSetVisibleEdgeKinds = useCallback(
    (next: readonly PerspectiveEdgeKind[]) => {
      setLocalVisibleEdgeKinds(next);
      patchViewConfig({ visibleEdgeKinds: next });
    },
    [patchViewConfig],
  );

  const handleToggleShowActorNodes = useCallback(
    (show: boolean) => {
      setLocalShowActorNodesOnMap(show);
      patchViewConfig({ showActorNodesOnMap: show });
      persistCanvasPreference(WORKSPACE_PREF_STORAGE_KEYS.SHOW_ACTOR_NODES_ON_MAP, String(show));
    },
    [patchViewConfig],
  );

  const handleChangeDefaultAnchorMode = useCallback(
    (mode: GraphEdgeAnchorMode) => {
      setLocalDefaultEdgeAnchorMode(mode);
      patchViewConfig({ defaultEdgeAnchorMode: mode });
      persistCanvasPreference(WORKSPACE_PREF_STORAGE_KEYS.DEFAULT_EDGE_ANCHOR_MODE, mode);
    },
    [patchViewConfig],
  );

  const handleChangeSearchQuery = useCallback(
    (q: string) => {
      setLocalSearchQuery(q);
      patchViewConfig({ searchQuery: q });
    },
    [patchViewConfig],
  );

  const handleChangeNodeScopeMode = useCallback(
    (mode: RelationSheetNodeScopeMode) => {
      setLocalNodeScopeMode(mode);
      patchViewConfig({ nodeScopeMode: mode });
    },
    [patchViewConfig],
  );

  const handleToggleIncludedNodeId = useCallback(
    (nodeId: string) => {
      const next = includedNodeIds.includes(nodeId)
        ? includedNodeIds.filter((id) => id !== nodeId)
        : [...includedNodeIds, nodeId];
      setLocalIncludedNodeIds(next);
      patchViewConfig({ includedNodeIds: next });
    },
    [includedNodeIds, patchViewConfig],
  );

  const handleSetAllIncludedNodeIds = useCallback(
    (ids: readonly string[]) => {
      setLocalIncludedNodeIds(ids);
      patchViewConfig({ includedNodeIds: ids });
    },
    [patchViewConfig],
  );

  const filterKinds = useMemo<readonly PerspectiveNodeKind[]>(() => {
    if (visibleNodeKinds.length === ALL_NODE_KINDS.length) return [];
    return visibleNodeKinds;
  }, [visibleNodeKinds]);

  const cameraRef = useRef<CanvasCameraState>(camera);
  cameraRef.current = camera;

  useEffect(() => {
    registerCanvasCameraGetter(() => cameraRef.current);
    return () => registerCanvasCameraGetter(null);
  }, [registerCanvasCameraGetter]);

  const nodeDragRef = useRef<{
    pointerId: number;
    nodeId: string;
    originX: number;
    originY: number;
    startClientX: number;
    startClientY: number;
    currentX: number;
    currentY: number;
    moved: boolean;
  } | null>(null);
  const moveGraphNodeRef = useRef(moveGraphNode);
  moveGraphNodeRef.current = moveGraphNode;
  const setSheetNodePosRef = useRef(onSetSheetNodePosition);
  setSheetNodePosRef.current = onSetSheetNodePosition;
  const connectModeRef = useRef(connectMode);
  connectModeRef.current = connectMode;

  const interactionPolicy = useMemo(() => {
    const res = policy.resolveCanvasInteractionPolicy(perspective);
    if (res.ok) return res.value;
    return {
      perspective,
      allowFreeNodeDrag: perspective === 'relation',
      allowBackgroundPan: true as const,
      allowPrimaryBackgroundPan: true as const,
      allowMiddleDragPan: true as const,
      allowSpaceDragPan: true as const,
      allowPinchZoom: true as const,
      panTriggerButton: 'primary-or-secondary' as const,
      allowCanvasZoom: true as const,
      minZoom: CANVAS_MIN_ZOOM,
      maxZoom: CANVAS_MAX_ZOOM,
      minNodeMarginPx: 16,
      dragThresholdPx: 3,
      modeHint:
        '自由配置：左ドラッグでノード移動 · 背景左/中/右・Spaceドラッグで移動 · ホイールで拡大縮小',
    };
  }, [policy, perspective]);

  const rawNodes = useMemo(
    () => (activeCase?.graphNodes ?? []).filter((n) => n.softDeleted !== true),
    [activeCase?.graphNodes],
  );

  // Resolve sheet-independent coordinates for relation-map sheets
  const nodes = useMemo<readonly GraphNode[]>(() => {
    if (!activeSheet || activeSheet.sheetKind !== 'relation-map') {
      return rawNodes;
    }
    return rawNodes.map((n) => {
      const coord = sheetEngine.resolveSheetNodePosition(activeSheet, n.id, {
        x: n.x,
        y: n.y,
      });
      if (coord.x === n.x && coord.y === n.y) return n;
      return { ...n, x: coord.x, y: coord.y };
    });
  }, [rawNodes, activeSheet]);

  const activeNodeIdSet = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);
  const edges = useMemo(
    () =>
      (activeCase?.graphEdges ?? []).filter(
        (e) => activeNodeIdSet.has(e.sourceId) && activeNodeIdSet.has(e.targetId),
      ),
    [activeCase?.graphEdges, activeNodeIdSet],
  );
  const activeClaims = useMemo(
    () => (activeCase?.claims ?? []).filter((c) => c.softDeleted !== true),
    [activeCase?.claims],
  );

  const externalJumpRef = useRef<(refOrNodeId: string) => void>(() => undefined);
  useEffect(() => {
    if (!focusSeq || focusSeq <= 0) return;
    if (focusedPerspective && !activeSheet) {
      setFallbackPerspective(focusedPerspective);
    }
    if (!focusedEntityId || !activeCase) return;
    externalJumpRef.current(focusedEntityId);
  }, [focusedEntityId, focusedPerspective, focusSeq, activeCase, activeSheet]);

  const selectedNode = useMemo(
    () => (selectedNodeId ? (nodes.find((n) => n.id === selectedNodeId) ?? null) : null),
    [nodes, selectedNodeId],
  );

  const visibility = useMemo(() => {
    const res = policy.resolveCanvasSurfaceVisibility({
      selectedNodeId: selectedNode?.id ?? null,
      activeDrawer,
    });
    return res.ok
      ? res.value
      : {
          showNodeCanvas: true as const,
          showInlineCreationForms: false as const,
          showNodeActionBar: false,
          showNodeInspector: false,
          showNodeListDrawer: false,
          showAuditDrawer: false,
          showChecklistAiDrawer: false,
        };
  }, [policy, selectedNode?.id, activeDrawer]);

  const todayYmd = useMemo(() => getCurrentIso().slice(0, 10), [getCurrentIso]);

  const activeActorMap = useMemo(() => {
    if (!activeCase) return new Map();
    return buildActiveActorMap(activeCase, globalData, livePseudonymMode, maskText);
  }, [activeCase, globalData, livePseudonymMode, maskText]);

  const perspectiveInputs = useMemo(() => {
    if (!activeCase) {
      return { nodes: [], edges: [], summaryByNodeId: new Map<string, string>() };
    }
    return buildPerspectiveInputsFromCase({
      activeCase,
      nodes,
      edges,
      maskText,
      todayYmd,
      dragPreview,
      edgeKindLabelMap: EDGE_TYPE_LABELS,
    });
  }, [activeCase, nodes, edges, dragPreview, maskText, todayYmd]);

  const dualFilterState = useMemo<CanvasDualFilterState>(
    () => ({
      visibleNodeKinds,
      visibleEdgeKinds,
      showActorNodesOnMap,
      searchQuery,
    }),
    [visibleNodeKinds, visibleEdgeKinds, showActorNodesOnMap, searchQuery],
  );

  const filteredGraph = useMemo(() => {
    const res = perspectiveEngine.filterCanvasNodesAndEdges(
      perspectiveInputs.nodes,
      perspectiveInputs.edges,
      dualFilterState,
    );
    const base = res.ok
      ? res.value
      : {
          visibleNodeIds: perspectiveInputs.nodes.map((n) => n.id),
          visibleEdgeIds: perspectiveInputs.edges.map((e) => e.id),
          projectedActorIdsByNodeId: {},
          nodeShownCount: perspectiveInputs.nodes.length,
          nodeTotalCount: perspectiveInputs.nodes.length,
          edgeShownCount: perspectiveInputs.edges.length,
          edgeTotalCount: perspectiveInputs.edges.length,
        };
    if (nodeScopeMode !== 'selected-only') {
      return base;
    }
    const allowedSet = new Set(includedNodeIds);
    const scopedNodeIds = base.visibleNodeIds.filter((id) => allowedSet.has(id));
    const scopedNodeSet = new Set(scopedNodeIds);
    const scopedEdgeIds = base.visibleEdgeIds.filter((edgeId) => {
      const ed = perspectiveInputs.edges.find((item) => item.id === edgeId);
      return Boolean(ed && scopedNodeSet.has(ed.fromId) && scopedNodeSet.has(ed.toId));
    });
    return {
      ...base,
      visibleNodeIds: scopedNodeIds,
      visibleEdgeIds: scopedEdgeIds,
      nodeShownCount: scopedNodeIds.length,
      edgeShownCount: scopedEdgeIds.length,
    };
  }, [perspectiveInputs, dualFilterState, nodeScopeMode, includedNodeIds]);

  const visibleNodeIdSet = useMemo(
    () => new Set(filteredGraph.visibleNodeIds),
    [filteredGraph.visibleNodeIds],
  );
  const visibleEdgeIdSet = useMemo(
    () => new Set(filteredGraph.visibleEdgeIds),
    [filteredGraph.visibleEdgeIds],
  );

  const availableNodesForPicker = useMemo<readonly RelationSheetNodePickerItem[]>(
    () =>
      nodes.map((n) => ({
        nodeId: n.id,
        title: maskText(n.label),
        kindLabel: NODE_KIND_LABEL_BY_KIND[n.type] ?? n.type,
      })),
    [nodes, maskText],
  );

  const layoutResult = useMemo(() => {
    const res = perspectiveEngine.computePerspectiveLayout(
      perspectiveInputs.nodes,
      perspectiveInputs.edges,
      {
        perspective,
        timelineGranularity,
        focusAnchorNodeId: null,
        filterKinds,
        filterEdgeKinds: visibleEdgeKinds,
        showActorNodesOnMap,
        searchQuery,
      },
    );
    return res.ok ? res.value : null;
  }, [
    perspectiveInputs,
    perspective,
    timelineGranularity,
    filterKinds,
    visibleEdgeKinds,
    showActorNodesOnMap,
    searchQuery,
  ]);

  const visiblePositionedNodes = useMemo(
    () => (layoutResult?.positionedNodes ?? []).filter((n) => visibleNodeIdSet.has(n.id)),
    [layoutResult?.positionedNodes, visibleNodeIdSet],
  );

  const relationContentBounds = useMemo<CanvasContentBounds | null>(() => {
    if (visiblePositionedNodes.length === 0) return null;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const node of visiblePositionedNodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x + DEFAULT_NODE_WIDTH_PX);
      maxY = Math.max(maxY, node.y + DEFAULT_NODE_HEIGHT_PX);
    }
    if (
      !Number.isFinite(minX) ||
      !Number.isFinite(minY) ||
      !Number.isFinite(maxX) ||
      !Number.isFinite(maxY)
    ) {
      return null;
    }
    return {
      minX,
      minY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    };
  }, [visiblePositionedNodes]);

  const routedEdges = useMemo(() => {
    const routedNodes = visiblePositionedNodes.map((n) => ({
      id: n.id,
      x: n.x,
      y: n.y,
      width: DEFAULT_NODE_WIDTH_PX,
      height: DEFAULT_NODE_HEIGHT_PX,
    }));
    const activeEdges = perspectiveInputs.edges.filter((e) => visibleEdgeIdSet.has(e.id));
    const res = perspectiveEngine.computeRoutedGraphEdges(routedNodes, activeEdges, {
      defaultAnchorMode: defaultEdgeAnchorMode,
    });
    return res.ok ? res.value : [];
  }, [visiblePositionedNodes, perspectiveInputs.edges, visibleEdgeIdSet, defaultEdgeAnchorMode]);

  const canvasSvgThemeTokens = useMemo(
    () => policy.resolveCanvasSvgThemeTokens(globalData.darkMode),
    [policy, globalData.darkMode],
  );

  const legacyActorEdgeCount = useMemo(() => {
    const actorNodeIds = new Set(nodes.filter((n) => n.type === 'actor').map((n) => n.id));
    return edges.filter((e) => {
      const srcIsActor = actorNodeIds.has(e.sourceId);
      const dstIsActor = actorNodeIds.has(e.targetId);
      return srcIsActor !== dstIsActor;
    }).length;
  }, [nodes, edges]);

  const timelinePerspectiveInputs = useMemo(() => {
    if (!activeCase) {
      return { nodes: [], edges: [], summaryByNodeId: new Map<string, string>() };
    }
    return buildPerspectiveInputsFromCase({
      activeCase,
      nodes,
      edges,
      maskText,
      todayYmd,
      dragPreview: null,
      edgeKindLabelMap: EDGE_TYPE_LABELS,
      includeUnplacedRecords: true,
    });
  }, [activeCase, nodes, edges, maskText, todayYmd]);

  const timelinePerspectiveVm = useMemo(() => {
    const res = perspectiveEngine.projectTimelinePerspectiveViewModel({
      nodes: timelinePerspectiveInputs.nodes,
      edges: timelinePerspectiveInputs.edges,
      granularity: timelineGranularity,
      filterKinds: timelineSelectedKinds,
      filterActorId: timelineSelectedActorId,
      searchQuery,
    });
    return res.ok ? res.value : null;
  }, [
    timelinePerspectiveInputs.nodes,
    timelinePerspectiveInputs.edges,
    timelineGranularity,
    timelineSelectedKinds,
    timelineSelectedActorId,
    searchQuery,
  ]);

  const timelineTemporalAnchorOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{
      readonly refId: string;
      readonly title: string;
      readonly kindLabel: string;
      readonly dateSummary: string | null;
    }> = [];
    for (const node of timelinePerspectiveInputs.nodes) {
      if (node.kind === 'actor' || node.kind === 'law') continue;
      if (seen.has(node.refId)) continue;
      seen.add(node.refId);
      options.push({
        refId: node.refId,
        title: node.label,
        kindLabel: NODE_KIND_LABEL_BY_KIND[node.kind] ?? node.kind,
        dateSummary: node.displayDateLabel ?? node.canonicalDateYmd ?? null,
      });
    }
    return options;
  }, [timelinePerspectiveInputs.nodes]);

  const perspectiveThemeTokens = useMemo(
    () => policy.resolvePerspectiveSvgThemeTokens(globalData.darkMode),
    [policy, globalData.darkMode],
  );

  const actorNamesById = useMemo<Readonly<Record<string, string>>>(() => {
    const map: Record<string, string> = {};
    for (const actor of activeActorMap.values()) {
      map[actor.actorId] = actor.displayName;
    }
    return map;
  }, [activeActorMap]);

  const timelineGraphicalLayout = useMemo(() => {
    if (!timelinePerspectiveVm) return null;
    const res = perspectiveEngine.computeGraphicalTimelineLayout({
      viewModel: timelinePerspectiveVm,
      edges: timelinePerspectiveInputs.edges,
      actorNamesById,
      swimlaneGroupBy: timelineSwimlaneGroupBy,
      todayYmd,
      zoomStartRatio: timelineZoomRange.startRatio,
      zoomEndRatio: timelineZoomRange.endRatio,
    });
    return res.ok ? res.value : null;
  }, [
    timelinePerspectiveVm,
    timelinePerspectiveInputs.edges,
    actorNamesById,
    timelineSwimlaneGroupBy,
    todayYmd,
    timelineZoomRange,
  ]);

  const actorPerspectiveVm = useMemo(() => {
    if (!activeCase) return null;
    const actorInputs = buildActorPerspectiveInputsFromCase(activeCase, activeActorMap, edges);
    const res = perspectiveEngine.projectActorRelationPerspectiveViewModel({
      actors: actorInputs,
      nodes: perspectiveInputs.nodes,
      edges: perspectiveInputs.edges,
      selectedActorId,
    });
    return res.ok ? res.value : null;
  }, [activeCase, activeActorMap, edges, perspectiveInputs, selectedActorId]);

  const actorGraphicalLayout = useMemo(() => {
    if (!actorPerspectiveVm) return null;
    const res = perspectiveEngine.computeGraphicalActorRelationLayout({
      viewModel: actorPerspectiveVm,
      collapsedBranchIds,
      selectedActorId,
    });
    return res.ok ? res.value : null;
  }, [actorPerspectiveVm, collapsedBranchIds, selectedActorId]);

  const claimsMatrixVm = useMemo(() => {
    if (!activeCase) return null;
    const claimInputs = buildClaimMatrixInputsFromCase(activeCase, nodes, maskText);
    const res = perspectiveEngine.projectClaimsMatrixPerspectiveViewModel({
      claims: claimInputs,
      nodes: perspectiveInputs.nodes,
      edges: perspectiveInputs.edges,
    });
    return res.ok ? res.value : null;
  }, [activeCase, nodes, maskText, perspectiveInputs]);

  const unplacedEntities = useMemo(() => {
    if (!activeCase) return [];
    const placedRefs = new Set(nodes.map((n) => n.refId));
    const list: Array<{ type: GraphNode['type']; refId: string; label: string }> = [];
    const pushIfNew = (type: GraphNode['type'], refId: string, label: string) => {
      if (!placedRefs.has(refId)) {
        placedRefs.add(refId);
        list.push({ type, refId, label });
      }
    };
    for (const c of activeClaims) pushIfNew('claim', c.claimId, c.title);
    for (const ctx of (activeCase.contexts ?? []).filter((x) => !x.softDeleted)) {
      pushIfNew('context', ctx.id, ctx.title);
    }
    for (const e of activeCase.evidences.filter((x) => !x.softDeleted)) {
      pushIfNew('evidence', e.id, e.title);
    }
    for (const d of activeCase.documents.filter((x) => !x.softDeleted)) {
      pushIfNew('document', d.id, d.title);
    }
    for (const ev of activeCase.timelineEvents.filter((x) => !x.softDeleted)) {
      pushIfNew('fact', ev.id, ev.title);
    }
    for (const ddl of activeCase.deadlines.filter((x) => !x.softDeleted)) {
      pushIfNew('deadline', ddl.id, ddl.title);
    }
    for (const act of [...globalData.actors, ...activeCase.actors].filter((x) => !x.softDeleted)) {
      pushIfNew('actor', act.id, `${act.realName}（${act.roleLabel}）`);
    }
    for (const agr of activeCase.agreements.filter((x) => !x.softDeleted)) {
      pushIfNew('agreement', agr.id, agr.title);
    }
    for (const tx of activeCase.transactions.filter((x) => !x.softDeleted)) {
      pushIfNew('transaction', tx.id, `${tx.amountYen.toLocaleString()}円 ${tx.memo ?? ''}`.trim());
    }
    for (const law of [...activeCase.lawRefs, ...globalData.lawBookmarks].filter(
      (x) => !x.softDeleted,
    )) {
      pushIfNew(
        'law',
        law.snapshot.lawRefId,
        `${law.snapshot.lawTitle} ${law.snapshot.articleNum}`,
      );
    }
    return list;
  }, [activeCase, activeClaims, globalData.actors, globalData.lawBookmarks, nodes]);

  const d17Projection = useMemo(() => projectCaseGraphForD17(nodes, edges), [nodes, edges]);

  const auditItems = useMemo<
    readonly { readonly key: string; readonly nodeId: string | null; readonly message: string }[]
  >(() => {
    const res = factEvidenceGraphEngine.auditFactGraph(d17Projection.nodes, d17Projection.edges);
    if (!res.ok) return [];
    const items: Array<{ key: string; nodeId: string | null; message: string }> = [];
    for (const orphanRef of res.value.orphanClaimIds) {
      const matched = nodes.find((n) => n.refId === orphanRef || n.id === orphanRef);
      items.push({
        key: `orphan:${orphanRef}`,
        nodeId: matched?.id ?? null,
        message: `主張 ${orphanRef} に裏付け証跡・出来事が未接続です。`,
      });
    }
    for (const edgeId of res.value.contradictionEdgeIds) {
      const matchedEdge = edges.find((e) => e.id === edgeId);
      items.push({
        key: `contradict:${edgeId}`,
        nodeId: matchedEdge?.sourceId ?? null,
        message: `矛盾・反証エッジ（${edgeId}）が検出されています。争点の整理が必要です。`,
      });
    }
    for (const edgeId of res.value.danglingEdgeIds) {
      items.push({
        key: `dangling:${edgeId}`,
        nodeId: null,
        message: `接続先ノードが存在しない孤立エッジ（${edgeId}）があります。`,
      });
    }
    return items;
  }, [d17Projection, nodes, edges]);

  const mermaidCode = useMemo(() => {
    const res = perspectiveEngine.exportFilteredGraphMermaid({
      nodes: perspectiveInputs.nodes,
      edges: perspectiveInputs.edges,
      filterState: dualFilterState,
    });
    return res.ok ? res.value : 'flowchart LR';
  }, [perspectiveInputs, dualFilterState]);

  const selectedNodeActions = useMemo<readonly NodeContextAction[]>(() => {
    if (!selectedNode) return [];
    const res = policy.listNodeContextActions(selectedNode.type);
    return res.ok ? res.value : [];
  }, [policy, selectedNode]);

  const emptyCanvasActions = useMemo<readonly NodeContextAction[]>(() => {
    const res = policy.listNodeContextActions('canvas-empty');
    return res.ok ? res.value : [];
  }, [policy]);

  const connectionCountByNodeId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const edge of edges) {
      counts.set(edge.sourceId, (counts.get(edge.sourceId) ?? 0) + 1);
      counts.set(edge.targetId, (counts.get(edge.targetId) ?? 0) + 1);
    }
    return counts;
  }, [edges]);

  const activeUtilityWindowsByNodeId = useMemo(() => {
    const map = new Map<string, NodeUtilityWindowKind[]>();
    for (const win of windows) {
      if (win.minimized || !win.originNodeId) continue;
      if (win.originSheetId && win.originSheetId !== currentSheetId) continue;
      if (
        win.kind === 'node-connections' ||
        win.kind === 'node-detail' ||
        win.kind === 'node-flag'
      ) {
        const list = map.get(win.originNodeId) ?? [];
        list.push(win.kind);
        map.set(win.originNodeId, list);
      }
    }
    return map;
  }, [windows, currentSheetId]);

  const launchContextAction = (action: NodeContextAction, origin: GraphNode | null) => {
    if (action.launch.kind === 'canvas-connect-edge') {
      if (!origin) return;
      setConnectMode({
        sourceNodeId: origin.id,
        defaultEdgeType: action.launch.defaultEdgeType,
      });
      return;
    }
    if (action.launch.kind === 'navigate-detail') {
      if (action.launch.targetTab === 'payments' && origin && onJumpToPayments) {
        onJumpToPayments(origin.refId);
        return;
      }
      navigateToTab(action.launch.targetTab, action.launch.targetSubTab ?? null);
      return;
    }

    const { windowKind, autoConnectEdge } = action.launch;
    const isClaimEdit = windowKind === 'claim-editor' && origin?.type === 'claim';
    const dedupeKey = isClaimEdit
      ? `claim-editor:${origin.refId}`
      : `${windowKind}:${origin?.id ?? 'canvas'}`;
    const size = preferredSizeForWindowKind(windowKind);

    openWindow({
      dedupeKey,
      kind: windowKind,
      title: isClaimEdit
        ? `主張を編集 (${origin.refId})`
        : origin
          ? `${action.label}（${origin.refId}）`
          : action.label,
      originNodeId: origin?.id ?? null,
      originRefId: origin?.refId ?? null,
      preferredWidth: size.width,
      preferredHeight: size.height,
      payload: {
        editingClaimId: isClaimEdit ? origin.refId : undefined,
        focusedEntityId: origin?.refId ?? undefined,
        initialSubTab: action.id === 'claim-ai-audit' ? 'ai-audit' : undefined,
        autoConnectEdge,
        originNodeLabel: origin ? maskText(origin.label) : undefined,
        originNodePosition: origin ? { x: origin.x, y: origin.y } : undefined,
      },
    });
  };

  const handleAutoPopulateUnplaced = async () => {
    if (!activeCase || unplacedEntities.length === 0) return;
    let idx = activeCase.graphNodes.length;
    const batch = unplacedEntities.slice(0, 20);
    for (const item of batch) {
      await addGraphNode({
        type: item.type,
        refId: item.refId,
        label: item.label,
        x: 40 + (idx % 4) * 220,
        y: 44 + Math.floor(idx / 4) * 124,
      });
      idx += 1;
    }
    notifyMessage('success', `未配置データ ${batch.length} 件をキャンバスへ配置しました。`);
  };

  const toggleDrawer = (mode: CanvasDrawerMode) => {
    setActiveDrawer((prev) => (prev === mode ? 'none' : mode));
  };

  const toggleKindFilter = (kind: PerspectiveNodeKind) => {
    const next = visibleNodeKinds.includes(kind)
      ? visibleNodeKinds.filter((k) => k !== kind)
      : [...visibleNodeKinds, kind];
    handleSetVisibleNodeKinds(next);
  };

  const toggleEdgeKindFilter = (kind: PerspectiveEdgeKind) => {
    const next = visibleEdgeKinds.includes(kind)
      ? visibleEdgeKinds.filter((k) => k !== kind)
      : [...visibleEdgeKinds, kind];
    handleSetVisibleEdgeKinds(next);
  };

  const handleOpenEntityEditor = (node: GraphNode) => {
    const isActor = node.type === 'actor';
    openWindow({
      dedupeKey: isActor ? `actor-editor:${node.refId}` : `entity-full-editor:${node.id}`,
      kind: isActor ? 'actor-editor' : 'entity-full-editor',
      title: isActor
        ? `人物・法人を編集 (${node.refId})`
        : `${NODE_KIND_LABEL_BY_KIND[node.type]}を編集 (${node.refId})`,
      originNodeId: node.id,
      originRefId: node.refId,
      preferredWidth: 520,
      preferredHeight: 540,
      payload: {
        editingNodeId: node.id,
        editingActorId: isActor ? node.refId : undefined,
        originNodeLabel: maskText(node.label),
        originNodePosition: { x: node.x, y: node.y },
      },
    });
  };

  const handleOpenActorEditorById = (actorId: string) => {
    const summary = activeActorMap.get(actorId);
    openWindow({
      dedupeKey: `actor-editor:${actorId}`,
      kind: 'actor-editor',
      title: `人物・法人を編集 (${summary?.displayName ?? actorId})`,
      originRefId: actorId,
      preferredWidth: 520,
      preferredHeight: 520,
      payload: { editingActorId: actorId },
    });
  };

  const handleOpenEdgeEditor = (edgeId: string) => {
    setSelectedEdgeId(edgeId);
    openWindow({
      dedupeKey: `edge-editor:${edgeId}`,
      kind: 'edge-editor',
      title: '関係線を編集',
      preferredWidth: 460,
      preferredHeight: 480,
      payload: { editingEdgeId: edgeId },
    });
  };

  const resolveUnplacedEntityKind = (refId: string): GraphNodeKind | null => {
    if (!activeCase) return null;
    if (activeCase.timelineEvents.some((e) => !e.softDeleted && e.id === refId)) return 'fact';
    if ((activeCase.contexts ?? []).some((c) => !c.softDeleted && c.id === refId)) return 'context';
    if (activeClaims.some((c) => c.claimId === refId)) return 'claim';
    if (activeCase.evidences.some((e) => !e.softDeleted && e.id === refId)) return 'evidence';
    if (activeCase.documents.some((d) => !d.softDeleted && d.id === refId)) return 'document';
    if (activeCase.messages.some((m) => !m.softDeleted && m.id === refId)) return 'message';
    if (activeCase.agreements.some((a) => !a.softDeleted && a.id === refId)) return 'agreement';
    if (activeCase.transactions.some((t) => !t.softDeleted && t.id === refId)) return 'transaction';
    if (activeCase.deadlines.some((d) => !d.softDeleted && d.id === refId)) return 'deadline';
    if (
      [...activeCase.lawRefs, ...globalData.lawBookmarks].some(
        (l) => !l.softDeleted && l.snapshot.lawRefId === refId,
      )
    ) {
      return 'law';
    }
    return null;
  };

  const handleOpenUnplacedEntityEditor = (kind: GraphNodeKind, refId: string) => {
    if (kind === 'actor') {
      handleOpenActorEditorById(refId);
      return;
    }
    openWindow({
      dedupeKey: `entity-full-editor:unplaced:${refId}`,
      kind: 'entity-full-editor',
      title: `${NODE_KIND_LABEL_BY_KIND[kind]}を編集 (${refId})`,
      originRefId: refId,
      preferredWidth: 520,
      preferredHeight: 540,
      payload: {
        editingEntityKind: kind,
        editingEntityRefId: refId,
      },
    });
  };

  const handleUnifiedJump = (refOrNodeId: string) => {
    for (const win of windows) {
      if (win.maximized && !win.minimized) {
        minimizeWindow(win.id);
      }
    }
    const rawId = refOrNodeId.startsWith('unplaced:')
      ? refOrNodeId.slice('unplaced:'.length)
      : refOrNodeId;
    const matched = nodes.find((n) => n.id === rawId || n.refId === rawId);
    if (matched) {
      const hiddenByKind = !visibleNodeKinds.includes(matched.type);
      const hiddenByActorToggle = matched.type === 'actor' && !showActorNodesOnMap;
      const hiddenBySearch = searchQuery.trim().length > 0 && !visibleNodeIdSet.has(matched.id);
      const hiddenByScope =
        nodeScopeMode === 'selected-only' && !includedNodeIds.includes(matched.id);
      const hiddenByFilter =
        hiddenByKind ||
        hiddenByActorToggle ||
        hiddenBySearch ||
        hiddenByScope ||
        !visibleNodeIdSet.has(matched.id);
      if (hiddenByFilter) {
        handleSetVisibleNodeKinds(ALL_NODE_KINDS);
        handleChangeSearchQuery('');
        if (hiddenByActorToggle) {
          handleToggleShowActorNodes(true);
        }
        if (hiddenByScope) {
          handleToggleIncludedNodeId(matched.id);
        }
        notifyMessage('info', 'フィルタを解除して対象を表示しました。');
      }
      if (!activeSheet) {
        setFallbackPerspective('relation');
      }
      setSelectedNodeId(matched.id);
      setActiveDrawer('none');
      handleCameraChange({
        ...cameraRef.current,
        panX: Math.round(-matched.x * cameraRef.current.scale + 240),
        panY: Math.round(-matched.y * cameraRef.current.scale + 180),
      });
      return;
    }
    if (activeActorMap.has(rawId)) {
      setLocalSelectedActorId(rawId);
      patchViewConfig({ focusActorId: rawId });
      setActiveDrawer('none');
      handleOpenActorEditorById(rawId);
      return;
    }
    const unplacedKind = resolveUnplacedEntityKind(rawId);
    if (unplacedKind) {
      setActiveDrawer('none');
      handleOpenUnplacedEntityEditor(unplacedKind, rawId);
    }
  };
  externalJumpRef.current = handleUnifiedJump;

  const handleLaunchNodeUtilityWindow = (nodeId: string, windowKind: NodeUtilityWindowKind) => {
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const titlePrefix =
      windowKind === 'node-connections'
        ? '接続関係'
        : windowKind === 'node-flag'
          ? '要確認・AI検証フラグ'
          : '詳細・逆引き・編集';
    openWindow({
      dedupeKey: `${windowKind}:${node.id}`,
      kind: windowKind,
      title: `${titlePrefix} (${node.refId})`,
      originNodeId: node.id,
      originRefId: node.refId,
      preferredWidth: 360,
      preferredHeight: 400,
      payload: {
        editingNodeId: node.id,
        originNodeLabel: maskText(node.label),
        originNodePosition: { x: node.x + DEFAULT_NODE_WIDTH_PX + 24, y: node.y },
        onFocusPeerNode: handleUnifiedJump,
        onSendNodeToAi: (targetId: string) => {
          const target = nodes.find((n) => n.id === targetId);
          if (!target) return;
          const summary = perspectiveInputs.summaryByNodeId.get(target.id) ?? '';
          const promptText = `次のノードについて客観的な事実整理・立証不足の確認をお願いします。\n[${target.refId}] ${maskText(target.label)}${summary ? `\n${summary}` : ''}`;
          onSendToAiConsultant?.(promptText);
        },
        onToggleAiFlagResolved: async (targetId: string, flagId: string) => {
          await toggleNodeAiFlagResolved(targetId, flagId);
        },
      },
    });
  };

  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      const activeNodeDrag = nodeDragRef.current;
      if (activeNodeDrag && e.pointerId === activeNodeDrag.pointerId) {
        const calc = policy.computeDraggedNodePosition({
          originX: activeNodeDrag.originX,
          originY: activeNodeDrag.originY,
          startClientX: activeNodeDrag.startClientX,
          startClientY: activeNodeDrag.startClientY,
          currentClientX: e.clientX,
          currentClientY: e.clientY,
          startScrollLeft: 0,
          startScrollTop: 0,
          currentScrollLeft: 0,
          currentScrollTop: 0,
          allowNegativeCoords: true,
          canvasScale: cameraRef.current.scale,
        });
        if (!calc.ok) return;
        activeNodeDrag.currentX = calc.value.x;
        activeNodeDrag.currentY = calc.value.y;
        if (calc.value.moved) {
          activeNodeDrag.moved = true;
        }
        setDragPreview({
          nodeId: activeNodeDrag.nodeId,
          x: calc.value.x,
          y: calc.value.y,
        });
      }
    };

    const finishPointerInteraction = (e: PointerEvent) => {
      const activeNodeDrag = nodeDragRef.current;
      if (activeNodeDrag && e.pointerId === activeNodeDrag.pointerId) {
        nodeDragRef.current = null;
        const { nodeId, currentX, currentY, moved } = activeNodeDrag;
        if (moved) {
          if (setSheetNodePosRef.current) {
            setSheetNodePosRef.current(nodeId, currentX, currentY);
          } else {
            void moveGraphNodeRef.current(nodeId, currentX, currentY);
          }
        }
        setDragPreview(null);
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', finishPointerInteraction);
    window.addEventListener('pointercancel', finishPointerInteraction);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', finishPointerInteraction);
      window.removeEventListener('pointercancel', finishPointerInteraction);
    };
  }, [policy]);

  useEffect(() => {
    if (!interactionPolicy.allowFreeNodeDrag && nodeDragRef.current) {
      nodeDragRef.current = null;
      setDragPreview(null);
    }
  }, [interactionPolicy.allowFreeNodeDrag]);

  const handleNodePointerDown = (
    e: React.PointerEvent<HTMLElement>,
    node: GraphNode,
    renderedX: number,
    renderedY: number,
  ) => {
    if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
      return;
    }
    const targetEl = e.target instanceof Element ? e.target : null;
    if (targetEl?.closest('button,input,select,textarea,a')) {
      return;
    }
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (connectMode) {
      if (connectMode.sourceNodeId !== node.id) {
        const sourceNode = nodes.find((n) => n.id === connectMode.sourceNodeId);
        openWindow({
          dedupeKey: `edge-connect:${connectMode.sourceNodeId}:${node.id}`,
          kind: 'edge-connect',
          title: 'ノード間を接続',
          originNodeId: connectMode.sourceNodeId,
          originRefId: sourceNode?.refId ?? null,
          payload: {
            originNodeLabel: sourceNode ? maskText(sourceNode.label) : undefined,
            prefillEdgeSourceId: connectMode.sourceNodeId,
            prefillEdgeTargetId: node.id,
            prefillEdgeType: connectMode.defaultEdgeType,
          },
        });
        setConnectMode(null);
      }
      return;
    }

    setSelectedNodeId(node.id);
    if (!interactionPolicy.allowFreeNodeDrag) {
      return;
    }

    e.preventDefault();
    const originX = Number.isFinite(renderedX) ? renderedX : node.x;
    const originY = Number.isFinite(renderedY) ? renderedY : node.y;
    nodeDragRef.current = {
      pointerId: e.pointerId,
      nodeId: node.id,
      originX,
      originY,
      startClientX: e.clientX,
      startClientY: e.clientY,
      currentX: originX,
      currentY: originY,
      moved: false,
    };
    setDragPreview({ nodeId: node.id, x: originX, y: originY });
  };

  if (!activeCase) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <UiSurfaceCard padding="md" className="max-w-xl text-sm text-slate-600 dark:text-slate-300">
          事案を選択するか、上部メニューから新規事案を作成してください。
        </UiSurfaceCard>
      </div>
    );
  }

  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  const handleClearAllFilters = () => {
    handleSetVisibleNodeKinds(ALL_NODE_KINDS);
    handleSetVisibleEdgeKinds(ALL_EDGE_KINDS);
    handleChangeSearchQuery('');
    handleChangeNodeScopeMode('all-filtered');
    setSelectedEdgeId(null);
  };

  const handleOpenMermaidExport = () => {
    openWindow({
      dedupeKey: 'mermaid-export:canvas',
      kind: 'mermaid-export',
      title: 'Mermaid 構文出力',
      preferredWidth: 440,
      preferredHeight: 420,
      payload: { mermaidCode },
    });
  };

  const addDropdownItems: readonly UiDropdownMenuItem[] = ADD_MENU_ITEMS.map((item) => ({
    id: `add-${item.kind}`,
    label: item.label,
    onSelect: () => {
      openWindow({
        dedupeKey: `add:${item.kind}`,
        kind: item.kind,
        title: item.title,
        preferredWidth: item.width,
        preferredHeight: item.height,
      });
    },
  }));

  const workbenchDropdownItems: readonly UiDropdownMenuItem[] = WORKBENCH_MENU_ITEMS.map(
    (item) => ({
      id: `wb-${item.kind}`,
      label: item.label,
      description: item.description,
      onSelect: () => {
        openWindow({
          dedupeKey: `workbench:${item.kind}`,
          kind: item.kind,
          title: item.title,
          preferredWidth: item.width,
          preferredHeight: item.height,
        });
      },
    }),
  );

  const toolsDropdownItems: UiDropdownMenuItem[] = [
    {
      id: 'drawer-node-list',
      label: `全ノード一覧 (${nodes.length})`,
      description: '配置済みノードと逆引きパネルを確認',
      icon: <LayoutList className="h-4 w-4" />,
      checked: visibility.showNodeListDrawer,
      onSelect: () => toggleDrawer('node-list'),
    },
    {
      id: 'drawer-audit',
      label: `立証監査・要確認 (${auditItems.length})`,
      description: '裏付け未接続主張・矛盾エッジを点検',
      icon: <AlertTriangle className="h-4 w-4" />,
      checked: visibility.showAuditDrawer,
      onSelect: () => toggleDrawer('audit'),
    },
    {
      id: 'drawer-checklist-ai',
      label: 'チェックリスト・法令・AIパネル',
      description: '準備チェックリスト・e-Gov法令・BYO-AI相談',
      icon: <CheckSquare className="h-4 w-4" />,
      checked: visibility.showChecklistAiDrawer,
      onSelect: () => toggleDrawer('checklist-ai'),
    },
    {
      id: 'export-mermaid',
      label: 'Mermaid 構文を出力',
      description: '現在の絞り込み結果を Mermaid 記法へ書き出し',
      icon: <Code2 className="h-4 w-4" />,
      onSelect: handleOpenMermaidExport,
    },
  ];
  if (unplacedEntities.length > 0) {
    toolsDropdownItems.unshift({
      id: 'auto-place-unplaced',
      label: `未配置データを自動配置 (${unplacedEntities.length}件)`,
      description: '事案内の未配置記録を関係マップへ一括配置',
      icon: <Sparkles className="h-4 w-4" />,
      onSelect: () => {
        void handleAutoPopulateUnplaced();
      },
    });
  }
  if (legacyActorEdgeCount > 0) {
    toolsDropdownItems.push({
      id: 'normalize-legacy-actor-edges',
      label: `旧人物線を関与者属性へ整理 (${legacyActorEdgeCount}件)`,
      description: '旧形式の人物接続線をノード関与者属性へ統合',
      onSelect: () => {
        void (async () => {
          const res = await normalizeLegacyActorEdgesToAttributes();
          if (res.ok) {
            notifyMessage(
              'success',
              `人物接続線 ${res.value.removedEdgeCount} 件を ${res.value.normalizedEntityCount} 件の関与者属性へ整理しました。`,
            );
          } else {
            notifyMessage('error', `整理エラー: ${res.error.message}`);
          }
        })();
      },
    });
  }

  // Non-relation dedicated sheets (11 kinds)
  if (currentSheetKind === 'timeline-deadlines') {
    return (
      <div
        style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer }}
        className="relative h-full w-full overflow-y-auto overscroll-contain bg-slate-50 px-4 py-4 pb-16 dark:bg-slate-950 sm:px-6"
      >
        <TimelinePersonOrgView
          sheetMode="timeline-deadlines"
          focusedEntityId={focusedEntityId}
          focusSeq={focusSeq}
          onJumpToGraph={handleUnifiedJump}
          onNotifyMessage={notifyMessage}
        />
      </div>
    );
  }

  if (currentSheetKind === 'actor-dossier') {
    return (
      <div
        style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer }}
        className="relative h-full w-full overflow-y-auto overscroll-contain bg-slate-50 px-4 py-4 pb-16 dark:bg-slate-950 sm:px-6"
      >
        <TimelinePersonOrgView
          sheetMode="actor-dossier"
          focusedEntityId={focusedEntityId}
          focusSeq={focusSeq}
          onJumpToGraph={handleUnifiedJump}
          onNotifyMessage={notifyMessage}
        />
      </div>
    );
  }

  if (
    currentSheetKind === 'timeline-swimlane' ||
    currentSheetKind === 'timeline-vertical' ||
    currentSheetKind === 'timeline-list' ||
    currentSheetKind === 'timeline-unplaced'
  ) {
    return (
      <div
        style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer }}
        className="relative h-full w-full overflow-hidden bg-slate-50 dark:bg-slate-950"
      >
        {timelinePerspectiveVm && timelineGraphicalLayout ? (
          <TimelinePerspectiveView
            activeSheetKind={currentSheetKind}
            viewModel={timelinePerspectiveVm}
            graphicalLayout={timelineGraphicalLayout}
            themeTokens={perspectiveThemeTokens}
            swimlaneGroupBy={timelineSwimlaneGroupBy}
            swimlaneGroupByOptions={TIMELINE_SWIMLANE_GROUP_BY_CATALOG}
            granularity={timelineGranularity}
            granularityOptions={TIMELINE_GRANULARITY_CATALOG}
            nodeKindOptions={GRAPH_NODE_KIND_CATALOG}
            actorOptions={[...activeActorMap.values()].map((a) => ({
              actorId: a.actorId,
              displayName: a.displayName,
            }))}
            selectedKinds={timelineSelectedKinds}
            selectedActorId={timelineSelectedActorId}
            searchQuery={searchQuery}
            pinnedContextsCollapsed={pinnedContextsCollapsed}
            selectedNodeId={selectedNodeId}
            zoomRange={timelineZoomRange}
            temporalAnchorOptions={timelineTemporalAnchorOptions}
            onSetTemporalExpression={async (refId, expression) => {
              const res = await updateEntityTemporalExpression({
                entityRefId: refId,
                temporalExpression: expression,
              });
              if (!res.ok) {
                notifyMessage('error', res.error.message);
                return {
                  ok: false as const,
                  error: { code: 'INVALID_INPUT' as const, message: res.error.message },
                };
              }
              return { ok: true as const, value: res.value };
            }}
            onNotifyMessage={notifyMessage}
            onChangeSwimlaneGroupBy={(groupBy) => {
              setLocalTimelineSwimlaneGroupBy(groupBy);
              patchViewConfig({ timelineSwimlaneGroupBy: groupBy });
              persistCanvasPreference(
                WORKSPACE_PREF_STORAGE_KEYS.TIMELINE_SWIMLANE_GROUP_BY,
                groupBy,
              );
            }}
            onChangeZoomRange={(range) => {
              setLocalTimelineZoomRange(range);
              patchViewConfig({ timelineZoomRange: range });
            }}
            onSelectItem={setSelectedNodeId}
            onTogglePinnedContexts={() => {
              const next = !pinnedContextsCollapsed;
              setLocalPinnedContextsCollapsed(next);
              patchViewConfig({ pinnedContextsCollapsed: next });
            }}
            onChangeGranularity={(g) => {
              setLocalTimelineGranularity(g);
              patchViewConfig({ timelineGranularity: g });
            }}
            onToggleKind={(kind) => {
              const next = timelineSelectedKinds.includes(kind)
                ? timelineSelectedKinds.filter((k) => k !== kind)
                : [...timelineSelectedKinds, kind];
              setLocalTimelineSelectedKinds(next);
              patchViewConfig({ timelineSelectedKinds: next });
            }}
            onSelectActor={(actorId) => {
              setLocalTimelineSelectedActorId(actorId);
              patchViewConfig({ timelineSelectedActorId: actorId });
            }}
            onSearchQueryChange={handleChangeSearchQuery}
            onEditItem={(nodeId) => {
              if (nodeId.startsWith('unplaced:')) {
                const refId = nodeId.slice('unplaced:'.length);
                const kind = resolveUnplacedEntityKind(refId);
                if (kind) {
                  handleOpenUnplacedEntityEditor(kind, refId);
                }
                return;
              }
              const node = nodeById.get(nodeId);
              if (node) handleOpenEntityEditor(node);
            }}
            onJumpToMap={handleUnifiedJump}
            onAddEvent={() =>
              openWindow({
                dedupeKey: 'add:event-quick-record',
                kind: 'event-quick-record',
                title: '出来事を記録',
              })
            }
            onAddContext={() =>
              openWindow({
                dedupeKey: 'add:context-quick-record',
                kind: 'context-quick-record',
                title: '前提・背景事情を記録',
              })
            }
            onAddDeadline={() =>
              openWindow({
                dedupeKey: 'add:deadline-quick-record',
                kind: 'deadline-quick-record',
                title: '法的期限を登録',
              })
            }
          />
        ) : null}
      </div>
    );
  }

  if (
    currentSheetKind === 'actor-org-chart' ||
    currentSheetKind === 'actor-sociogram' ||
    currentSheetKind === 'actor-ego-network' ||
    currentSheetKind === 'actor-heatmap'
  ) {
    return (
      <div
        style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer }}
        className="relative h-full w-full overflow-hidden bg-slate-50 dark:bg-slate-950"
      >
        {actorPerspectiveVm && actorGraphicalLayout ? (
          <ActorRelationPerspectiveView
            activeSheetKind={currentSheetKind}
            viewModel={actorPerspectiveVm}
            graphicalLayout={actorGraphicalLayout}
            themeTokens={perspectiveThemeTokens}
            collapsedBranchIds={collapsedBranchIds}
            searchQuery={searchQuery}
            onToggleBranchCollapse={(actorId) => {
              const next = collapsedBranchIds.includes(actorId)
                ? collapsedBranchIds.filter((id) => id !== actorId)
                : [...collapsedBranchIds, actorId];
              setLocalCollapsedBranchIds(next);
              patchViewConfig({ collapsedBranchIds: next });
            }}
            onSearchQueryChange={handleChangeSearchQuery}
            onSelectActor={(actorId) => {
              setLocalSelectedActorId(actorId);
              patchViewConfig({ focusActorId: actorId });
            }}
            onEditActor={handleOpenActorEditorById}
            onAddActor={() =>
              openWindow({
                dedupeKey: 'add:actor-quick-register',
                kind: 'actor-quick-register',
                title: '人物・法人を登録',
              })
            }
            onAddActorRelation={(fromActorId) => {
              openWindow({
                dedupeKey: `org-relation:${fromActorId ?? 'new'}`,
                kind: 'org-relation-record',
                title: '人物・組織間の関係を登録',
                payload: {
                  prefillFromActorId: fromActorId ?? undefined,
                },
              });
            }}
            onEditRelation={handleOpenEdgeEditor}
            onOpenActivityItem={handleUnifiedJump}
            onExportOrgChart={(format) =>
              openWindow({
                dedupeKey: 'workbench:org-chart-workbench',
                kind: 'org-chart-workbench',
                title: '組織図・関係者相関図（PDF/PNG/SVG出力）',
                preferredWidth: COMPACT_WORKBENCH_WIDTH_PX,
                preferredHeight: COMPACT_WORKBENCH_HEIGHT_PX,
                payload: { requestedFormat: format },
              })
            }
          />
        ) : null}
      </div>
    );
  }

  if (currentSheetKind === 'claims-matrix') {
    return (
      <div
        style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer }}
        className="relative h-full w-full overflow-y-auto overscroll-contain bg-slate-50 px-4 py-4 pb-16 dark:bg-slate-950 sm:px-6"
      >
        {claimsMatrixVm ? (
          <ClaimsMatrixPerspectiveView
            viewModel={claimsMatrixVm}
            claimSideOptions={CLAIM_SIDE_CATALOG}
            admissionStatusOptions={CLAIM_ADMISSION_STATUS_CATALOG}
            onEditClaim={(claimId) => {
              const target = nodes.find((n) => n.type === 'claim' && n.refId === claimId);
              if (target) {
                handleOpenEntityEditor(target);
              } else {
                openWindow({
                  dedupeKey: `claim-editor:${claimId}`,
                  kind: 'claim-editor',
                  title: `主張を編集 (${claimId})`,
                  payload: { editingClaimId: claimId },
                });
              }
            }}
            onAddClaim={(side: ClaimSide) =>
              openWindow({
                dedupeKey: `add:claim-editor:${side}`,
                kind: 'claim-editor',
                title: '主張を起票',
                payload: { prefillClaimSide: side },
              })
            }
            onChangeAdmissionStatus={async (claimId: string, nextStatus: ClaimAdmissionStatus) => {
              const existing = activeClaims.find((c) => c.claimId === claimId);
              if (!existing) return;
              await upsertClaim({
                claimId: existing.claimId,
                side: existing.side,
                title: existing.title,
                statement: existing.statement,
                admissionStatus: nextStatus,
                rebuttalNote: existing.rebuttalNote,
                referenceDateYmd: existing.referenceDateYmd,
                linkedRefs: existing.linkedRefs,
                involvedActorIds: existing.involvedActorIds,
              });
            }}
            onOpenBackingRef={handleUnifiedJump}
            onLinkBackingToClaim={(claimId) => {
              const target = nodes.find((n) => n.type === 'claim' && n.refId === claimId);
              if (target) {
                openWindow({
                  dedupeKey: `edge-connect:claim:${claimId}`,
                  kind: 'edge-connect',
                  title: '主張へ裏付けを接続',
                  payload: {
                    prefillEdgeTargetId: target.id,
                    prefillEdgeType: 'supports',
                  },
                });
                return;
              }
              handleOpenUnplacedEntityEditor('claim', claimId);
            }}
            onAddContradictionEdge={async (selfClaimId, opponentClaimId) => {
              const src = nodes.find((n) => n.type === 'claim' && n.refId === selfClaimId);
              const dst = nodes.find((n) => n.type === 'claim' && n.refId === opponentClaimId);
              if (src && dst) {
                await addGraphEdge({
                  sourceId: src.id,
                  targetId: dst.id,
                  type: 'contradicts',
                  direction: 'bidirectional',
                  label: '対立・反証',
                  basisRefs: [],
                });
                return;
              }
              const selfClaim = activeClaims.find((c) => c.claimId === selfClaimId);
              const opponentClaim = activeClaims.find((c) => c.claimId === opponentClaimId);
              if (selfClaim && !selfClaim.linkedRefs.includes(opponentClaimId)) {
                await upsertClaim({
                  claimId: selfClaim.claimId,
                  side: selfClaim.side,
                  title: selfClaim.title,
                  statement: selfClaim.statement,
                  admissionStatus: selfClaim.admissionStatus,
                  rebuttalNote: selfClaim.rebuttalNote,
                  referenceDateYmd: selfClaim.referenceDateYmd,
                  linkedRefs: [...selfClaim.linkedRefs, opponentClaimId],
                  involvedActorIds: selfClaim.involvedActorIds,
                });
              }
              if (opponentClaim && !opponentClaim.linkedRefs.includes(selfClaimId)) {
                await upsertClaim({
                  claimId: opponentClaim.claimId,
                  side: opponentClaim.side,
                  title: opponentClaim.title,
                  statement: opponentClaim.statement,
                  admissionStatus: opponentClaim.admissionStatus,
                  rebuttalNote: opponentClaim.rebuttalNote,
                  referenceDateYmd: opponentClaim.referenceDateYmd,
                  linkedRefs: [...opponentClaim.linkedRefs, selfClaimId],
                  involvedActorIds: opponentClaim.involvedActorIds,
                });
              }
            }}
          />
        ) : null}
      </div>
    );
  }

  // Default: relation-map full-bleed infinite node canvas + middle HUD
  const canvasScopedWindows = windows.filter(
    (win) =>
      !win.minimized &&
      (win.placement ?? 'canvas') === 'canvas' &&
      !win.maximized &&
      (!win.originSheetId || win.originSheetId === currentSheetId),
  );

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* BACK LAYER (z=10): Infinite Node Canvas */}
      <div style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer }} className="absolute inset-0">
        <UnifiedInteractiveCanvasViewport
          ariaLabel="関係マップキャンバス"
          viewportTestId="relation-canvas-viewport"
          panSurfaceMode="background-only"
          controlsPlacement="floating-bottom-right"
          fullBleed={true}
          showResetOriginButton={true}
          camera={camera}
          onCameraChange={handleCameraChange}
          contentBounds={relationContentBounds}
          fitInsets={{ topPx: UNIFIED_SHELL_LAYOUT.canvasStageTopSafePx + 56 }}
          onBackgroundClick={() => {
            if (!connectModeRef.current) {
              setSelectedNodeId(null);
            }
          }}
        >
          <MultiEdgeSvgLayer
            widthPx={Math.max(1200, layoutResult?.canvasWidth ?? 1200)}
            heightPx={Math.max(800, layoutResult?.canvasHeight ?? 800)}
            edges={routedEdges}
            themeTokens={canvasSvgThemeTokens}
            selectedEdgeId={selectedEdgeId}
            highlightedEdgeIds={
              selectedNode
                ? new Set(
                    routedEdges
                      .filter((e) => e.fromId === selectedNode.id || e.toId === selectedNode.id)
                      .map((e) => e.edgeId),
                  )
                : undefined
            }
            onSelectEdge={(edgeId) => setSelectedEdgeId(edgeId)}
            onDoubleClickEdge={(edgeId) => handleOpenEdgeEditor(edgeId)}
          />

          {visiblePositionedNodes.map((pNode) => {
            const rawNode = nodeById.get(pNode.id);
            if (!rawNode) return null;
            const isSelected = selectedNode?.id === pNode.id;
            const isConnectSource = connectMode?.sourceNodeId === pNode.id;
            const resolvedDateLabel =
              pNode.canonicalDateYmd ??
              (pNode.isRelativeUndatedSlot
                ? (pNode.inferredRangeLabel ?? '相対時期（推定）')
                : null);
            const cardModel = buildCanvasNodeCardModel({
              rawNode,
              x: pNode.x,
              y: pNode.y,
              widthPx: DEFAULT_NODE_WIDTH_PX,
              title: pNode.label,
              summaryText: perspectiveInputs.summaryByNodeId.get(pNode.id) ?? '',
              dateLabel: resolvedDateLabel,
              isSelected: isSelected || isConnectSource,
              isHighlighted: pNode.highlighted,
              isDimmed: pNode.dimmed,
              isMissingBacking: pNode.missingBacking,
              projectedActorIds: filteredGraph.projectedActorIdsByNodeId[pNode.id] ?? [],
              actorMap: activeActorMap,
              connectionCount: connectionCountByNodeId.get(pNode.id) ?? 0,
            });
            return (
              <div
                key={pNode.id}
                data-canvas-node="true"
                onPointerDown={(e) => handleNodePointerDown(e, rawNode, pNode.x, pNode.y)}
                className="pointer-events-auto"
              >
                <CanvasNodeCardAndOnNodeMenu
                  node={cardModel}
                  activeUtilityWindowKinds={activeUtilityWindowsByNodeId.get(pNode.id) ?? []}
                  onSelectNode={(nodeId) => setSelectedNodeId(nodeId)}
                  onDoubleClickNode={(nodeId) => {
                    const target = nodeById.get(nodeId);
                    if (target) handleOpenEntityEditor(target);
                  }}
                  onLaunchUtilityWindow={handleLaunchNodeUtilityWindow}
                  onClickActorBadge={handleOpenActorEditorById}
                />
              </div>
            );
          })}

          {canvasScopedWindows.map((win) => {
            const payload = payloads[win.id];
            return (
              <div key={win.id} data-modeless-window="true" className="pointer-events-auto">
                <UnifiedModelessWindowFrame
                  instance={win}
                  maximizedBounds={maximizedBounds}
                  effectiveZIndex={WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel + (win.zIndex % 3)}
                  placementOptions={MODELESS_PLACEMENT_CATALOG}
                  canPlaceOnCanvas={true}
                  canvasScale={camera.scale}
                  subtitle={payload?.originNodeLabel ?? null}
                  onFocus={focusWindow}
                  onMove={moveWindow}
                  onResize={resizeWindow}
                  onChangePlacement={setWindowPlacement}
                  onResizeDock={resizeDockWindow}
                  onToggleMinimize={toggleMinimizeWindow}
                  onToggleMaximize={toggleMaximizeWindow}
                  onClose={closeWindow}
                >
                  <ModelessWindowBody
                    instance={win}
                    payload={payload}
                    onClose={() => closeWindow(win.id)}
                  />
                </UnifiedModelessWindowFrame>
              </div>
            );
          })}
        </UnifiedInteractiveCanvasViewport>
      </div>

      {/* Empty Canvas Onboarding Launcher */}
      {nodes.length === 0 && windows.filter((w) => !w.minimized).length === 0 ? (
        <div
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud }}
          className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 pt-20"
        >
          <UiSurfaceCard padding="md" className="pointer-events-auto w-full max-w-xl shadow-lg">
            <div className="flex items-center gap-2 text-sm font-bold text-brand dark:text-sky-300">
              <GitBranch className="h-4 w-4 shrink-0" />
              <span>関係マップから事案の整理を始めましょう</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              出来事・前提事情・主張・原本証跡・法令を配置すると、下部のシートタブから時系列・人物組織・争点認否の各シートへ即座に連動します。
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {emptyCanvasActions.slice(0, 4).map((action) => (
                <UiButton
                  key={action.id}
                  variant={action.primary ? 'primary' : 'secondary'}
                  size="md"
                  fullWidth
                  onClick={() => launchContextAction(action, null)}
                >
                  {action.label}
                </UiButton>
              ))}
            </div>
            {unplacedEntities.length > 0 ? (
              <div className="mt-3">
                <UiButton
                  variant="accent"
                  size="md"
                  fullWidth
                  leadingIcon={<Sparkles className="h-4 w-4" />}
                  onClick={() => void handleAutoPopulateUnplaced()}
                >
                  登録済みのデータ {unplacedEntities.length} 件を自動でノード配置する
                </UiButton>
              </div>
            ) : null}
          </UiSurfaceCard>
        </div>
      ) : null}

      {/* MIDDLE HUD (z=20): Single-row UiCommandBar floating over canvas */}
      <div
        data-canvas-hud-stack="true"
        data-canvas-overlay="true"
        style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud }}
        className="pointer-events-none absolute inset-x-0 top-3 flex flex-col gap-2 px-3 sm:px-5"
      >
        <div className="pointer-events-auto mx-auto w-full max-w-7xl">
          <UiCommandBar
            ariaLabel="関係マップコマンドバー"
            leadingSlot={
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <GitBranch className="h-4 w-4 text-brand dark:text-sky-400 shrink-0" />
                  <span className="max-w-[180px] truncate">
                    {maskText(activeSheet?.title ?? '関係マップ')}
                  </span>
                </span>
                <UiDropdownMenu
                  triggerLabel="追加"
                  triggerAriaLabel="ノードを追加"
                  triggerVariant="primary"
                  triggerSize="sm"
                  triggerIcon={<Plus className="h-4 w-4" />}
                  items={addDropdownItems}
                  placement="bottom-start"
                  layer="middle"
                />
                <CanvasDualFilterBar
                  layoutMode="popover"
                  filterState={dualFilterState}
                  nodeKindOptions={GRAPH_NODE_KIND_CATALOG}
                  edgeKindOptions={GRAPH_EDGE_KIND_CATALOG}
                  defaultAnchorMode={defaultEdgeAnchorMode}
                  anchorModeOptions={GRAPH_EDGE_ANCHOR_MODE_CATALOG}
                  nodeShownCount={filteredGraph.nodeShownCount}
                  nodeTotalCount={filteredGraph.nodeTotalCount}
                  edgeShownCount={filteredGraph.edgeShownCount}
                  edgeTotalCount={filteredGraph.edgeTotalCount}
                  nodeScopeMode={nodeScopeMode}
                  includedNodeIds={includedNodeIds}
                  availableNodesForPicker={availableNodesForPicker}
                  onChangeNodeScopeMode={handleChangeNodeScopeMode}
                  onToggleIncludedNodeId={handleToggleIncludedNodeId}
                  onSetAllIncludedNodeIds={handleSetAllIncludedNodeIds}
                  onToggleNodeKind={toggleKindFilter}
                  onSetAllNodeKinds={(visible) =>
                    handleSetVisibleNodeKinds(visible ? ALL_NODE_KINDS : [])
                  }
                  onToggleEdgeKind={toggleEdgeKindFilter}
                  onSetAllEdgeKinds={(visible) =>
                    handleSetVisibleEdgeKinds(visible ? ALL_EDGE_KINDS : [])
                  }
                  onToggleShowActorNodes={handleToggleShowActorNodes}
                  onChangeDefaultAnchorMode={handleChangeDefaultAnchorMode}
                  onSearchQueryChange={handleChangeSearchQuery}
                  onResetFilters={handleClearAllFilters}
                />
              </div>
            }
            trailingSlot={
              <div className="flex flex-wrap items-center gap-1.5">
                <UiDropdownMenu
                  triggerLabel="作業台"
                  triggerAriaLabel="専門作業台を開く"
                  triggerVariant="accent"
                  triggerSize="sm"
                  triggerIcon={<Briefcase className="h-3.5 w-3.5" />}
                  items={workbenchDropdownItems}
                  placement="bottom-end"
                  layer="middle"
                />
                <UiDropdownMenu
                  triggerLabel="ツール"
                  triggerAriaLabel="一覧・監査・出力ツールを開く"
                  triggerVariant="secondary"
                  triggerSize="sm"
                  triggerIcon={<MoreHorizontal className="h-4 w-4" />}
                  badgeCount={auditItems.length > 0 ? auditItems.length : undefined}
                  items={toolsDropdownItems}
                  placement="bottom-end"
                  layer="middle"
                />
              </div>
            }
          />
        </div>

        {connectMode ? (
          <div className="pointer-events-auto mx-auto w-full max-w-3xl">
            <UiNoticeBanner
              tone="info"
              message="接続モード中：接続先となる別ノードをキャンバス上でクリックしてください。"
              actionLabel="キャンセル"
              onAction={() => setConnectMode(null)}
            />
          </div>
        ) : null}
      </div>

      {/* Bottom-Center Contextual Node Action Bar */}
      {visibility.showNodeActionBar && selectedNode ? (
        <div
          data-canvas-overlay="true"
          data-testid="node-context-action-bar"
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud }}
          className="pointer-events-auto absolute bottom-16 left-3 right-3 sm:left-1/2 sm:right-auto sm:w-fit sm:-translate-x-1/2 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 px-3 py-2 shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
        >
          <div className="mr-1 max-w-[200px] min-w-0">
            <HumanFirstEntityTitle
              title={maskText(selectedNode.label)}
              entityId={selectedNode.refId}
              kindLabel={NODE_KIND_LABEL_BY_KIND[selectedNode.type]}
              displayMode="compact"
              showSubtleId={true}
            />
          </div>
          {selectedNodeActions.map((action) => (
            <UiButton
              key={action.id}
              variant={
                action.primary
                  ? 'primary'
                  : action.launch.kind === 'modeless-window'
                    ? 'accent'
                    : 'secondary'
              }
              size="sm"
              leadingIcon={
                action.launch.kind === 'navigate-detail' ? (
                  <ExternalLink className="h-3.5 w-3.5" />
                ) : action.launch.kind === 'canvas-connect-edge' ? (
                  <Link2 className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )
              }
              onClick={() => launchContextAction(action, selectedNode)}
            >
              {action.label}
            </UiButton>
          ))}
        </div>
      ) : null}

      {/* Middle-Layer Drawers via UiDrawerPanel */}
      <UiDrawerPanel
        open={visibility.showNodeListDrawer}
        side="bottom"
        layer="middle"
        title={`全ノード・主張・接続一覧（${nodes.length}ノード / ${edges.length}接続）`}
        onClose={() => setActiveDrawer('none')}
      >
        <div className="space-y-3">
          {nodes.length === 0 ? (
            <p className="text-xs text-slate-500">まだノードがありません。</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
              {nodes.map((node) => (
                <UiSurfaceCard
                  key={node.id}
                  padding="sm"
                  interactive
                  selected={selectedNode?.id === node.id}
                  onClick={() => handleUnifiedJump(node.id)}
                >
                  <HumanFirstEntityTitle
                    title={maskText(node.label)}
                    entityId={node.refId}
                    kindLabel={NODE_KIND_LABEL_BY_KIND[node.type]}
                    displayMode="compact"
                    showSubtleId={true}
                  />
                </UiSurfaceCard>
              ))}
            </div>
          )}
          {selectedNode ? (
            <BacklinkInspectorPanel
              activeCase={activeCase}
              targetEntityId={selectedNode.refId || selectedNode.id}
              maskText={maskText}
              compact
              onJumpToEntity={handleUnifiedJump}
            />
          ) : null}
        </div>
      </UiDrawerPanel>

      <UiDrawerPanel
        open={visibility.showAuditDrawer}
        side="bottom"
        layer="middle"
        title={`立証構造の自動監査（要確認 ${auditItems.length} 件）`}
        onClose={() => setActiveDrawer('none')}
      >
        {auditItems.length === 0 ? (
          <p className="text-xs text-emerald-700 dark:text-emerald-300">
            未裏付け主張・矛盾エッジ・孤立エッジは検出されていません。
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {auditItems.map((item) => (
              <UiListRow
                key={item.key}
                contentSlot={
                  <span className="text-xs text-amber-950 dark:text-amber-200">{item.message}</span>
                }
                trailingSlot={
                  item.nodeId ? (
                    <UiButton
                      variant="secondary"
                      size="sm"
                      onClick={() => handleUnifiedJump(item.nodeId as string)}
                    >
                      該当ノードを選択
                    </UiButton>
                  ) : undefined
                }
              />
            ))}
          </div>
        )}
      </UiDrawerPanel>

      <UiDrawerPanel
        open={visibility.showChecklistAiDrawer}
        side="bottom"
        layer="middle"
        title="証拠収集チェックリスト・e-Gov法令検索・BYO-AI検証"
        headerActions={
          <UiButton
            variant="secondary"
            size="sm"
            onClick={() => {
              setActiveDrawer('none');
              openWindow({
                dedupeKey: 'workbench:ai-checklist',
                kind: 'ai-checklist-workbench',
                title: 'チェックリスト・e-Gov法令・BYO-AI作業台',
                preferredWidth: COMPACT_WORKBENCH_WIDTH_PX,
                preferredHeight: COMPACT_WORKBENCH_HEIGHT_PX,
              });
            }}
          >
            モーダレス窓で開く
          </UiButton>
        }
        onClose={() => setActiveDrawer('none')}
      >
        <AiAndLawView
          originNodeId={selectedNode?.id ?? null}
          onJumpToGraph={handleUnifiedJump}
          onOpenAiSettings={onOpenAiSettings ?? openAiSettings}
        />
      </UiDrawerPanel>
    </div>
  );
};
