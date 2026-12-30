/**
 * IF契約 D-37: WorkspaceSheetEngine (Rev.1)
 * 参照IF定義書: docs/interfaces/D37-workspace-sheet-engine.md
 * 所属抽象層: pure-logic-boundary (domain-graph)
 * 要件: REQ-183, REQ-184, REQ-185
 *
 * Excel / draw.io 型の細分化マルチシート（全 12 種・同種複数作成無制限・初回デフォルトは
 * 関係マップ 1 枚・案 2 関係マップ独立ボード選択＆独立座標・暗号化 Vault 後方互換正規化）と、
 * 左サイドメニューの専門画面を「完全に閉じられる通常 Web ページタブ」として管理する
 * セッション一時ページタブ群の純粋ライフサイクル契約。
 * - 外部 I/O・暗黙時刻・暗黙乱数・Store/DOM 依存ゼロ。時刻は引数 `nowIso` で明示注入する。
 */
import type { GraphEdgeAnchorMode, Result } from '../common/contracts';
import type {
  CanvasCameraState,
  GraphEdgeKind,
  GraphNodeKind,
  TimelineSwimlaneGroupBy,
  UnifiedShellViewId,
} from '../config/workspaceFlowAndWindowPolicy.contract';
import type {
  PerspectiveNodeKind,
  TimelineZoomGranularity,
} from './nodeMultiPerspectiveLayoutEngine.contract';

export type WorkspaceSheetCategory = 'relation' | 'timeline' | 'actor' | 'claims';

export type RelationSheetKind = 'relation-map';

export type TimelineSheetKind =
  | 'timeline-swimlane'
  | 'timeline-vertical'
  | 'timeline-list'
  | 'timeline-deadlines'
  | 'timeline-unplaced';

export type ActorGraphicalSheetKind =
  | 'actor-org-chart'
  | 'actor-sociogram'
  | 'actor-ego-network'
  | 'actor-heatmap';

export type ActorSheetKind = ActorGraphicalSheetKind | 'actor-dossier';

export type ClaimsSheetKind = 'claims-matrix';

/** 全 12 種の細分化ワークスペースシート種別（REQ-183） */
export type WorkspaceSheetKind =
  | RelationSheetKind
  | TimelineSheetKind
  | ActorSheetKind
  | ClaimsSheetKind;

/** 案 2: 関係マップシートの表示ノード範囲モード */
export type RelationSheetNodeScopeMode = 'all-filtered' | 'selected-only';

export interface SheetNodeCoord {
  readonly x: number;
  readonly y: number;
}

export interface SheetTimelineZoomRange {
  readonly startRatio: number;
  readonly endRatio: number;
}

/**
 * シートごとの独立表示設定（データ本体は単一正本 CaseRecord を全シートで共有・即時同期）
 */
export interface WorkspaceSheetViewConfig {
  readonly camera?: CanvasCameraState;
  readonly visibleNodeKinds?: readonly GraphNodeKind[];
  readonly visibleEdgeKinds?: readonly GraphEdgeKind[];
  readonly showActorNodesOnMap?: boolean;
  readonly defaultEdgeAnchorMode?: GraphEdgeAnchorMode;
  readonly searchQuery?: string;
  /** 案 2: relation-map 専用（未指定時は 'all-filtered'） */
  readonly nodeScopeMode?: RelationSheetNodeScopeMode;
  /** 案 2: relation-map の 'selected-only' 時に表示するノード ID 一覧 */
  readonly includedNodeIds?: readonly string[];
  /** 案 2: relation-map のシート固有ノード座標（未設定ノードは GraphNode.x/y へフォールバック） */
  readonly nodePositionsById?: Readonly<Record<string, SheetNodeCoord>>;
  /** 時系列シート専用設定 */
  readonly timelineSwimlaneGroupBy?: TimelineSwimlaneGroupBy;
  readonly timelineGranularity?: TimelineZoomGranularity;
  readonly timelineSelectedKinds?: readonly PerspectiveNodeKind[];
  readonly timelineSelectedActorId?: string | null;
  readonly timelineZoomRange?: SheetTimelineZoomRange;
  readonly pinnedContextsCollapsed?: boolean;
  /** 人物・組織シート専用設定 */
  readonly focusActorId?: string | null;
  readonly collapsedBranchIds?: readonly string[];
  /** 争点・認否シート専用設定 */
  readonly claimsAdmissionFilter?: 'all' | 'pending' | 'admitted' | 'denied' | 'unknown';
}

export interface WorkspaceSheet {
  readonly id: string;
  readonly sheetKind: WorkspaceSheetKind;
  readonly title: string;
  readonly order: number;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly viewConfig: WorkspaceSheetViewConfig;
}

export interface WorkspaceSheetKindDescriptor {
  readonly kind: WorkspaceSheetKind;
  readonly category: WorkspaceSheetCategory;
  readonly categoryLabel: string;
  readonly defaultTitle: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly isGraphicalCanvas: boolean;
}

/** セッション一時管理の「通常 Web ページタブ」（左サイドメニュー専門画面・×で完全閉鎖可） */
export interface OpenPageTab {
  readonly viewId: UnifiedShellViewId;
  readonly title: string;
  readonly openedAtIso: string;
}

export interface WorkspaceSheetCollectionState {
  readonly sheets: readonly WorkspaceSheet[];
  readonly activeSheetId: string;
}

export interface OpenPageTabCollectionState {
  readonly tabs: readonly OpenPageTab[];
  readonly activePageViewId: UnifiedShellViewId | null;
}

export const DEFAULT_INITIAL_SHEET_ID = 'sheet-default-relation' as const;
export const DEFAULT_INITIAL_SHEET_TITLE = '関係マップ' as const;
export const WORKSPACE_SHEET_TITLE_MAX_LENGTH = 60 as const;
export const MAX_WORKSPACE_SHEETS_PER_CASE = 64 as const;

/** 全 12 種の細分化ワークスペースシート正本カタログ */
export const WORKSPACE_SHEET_KIND_CATALOG: readonly WorkspaceSheetKindDescriptor[] = [
  {
    kind: 'relation-map',
    category: 'relation',
    categoryLabel: '関係・構成',
    defaultTitle: '関係マップ',
    shortLabel: '関係マップ',
    description: '主張・出来事・証跡・契約・取引を自由配置し関係線で構造化するマップ',
    isGraphicalCanvas: true,
  },
  {
    kind: 'timeline-swimlane',
    category: 'timeline',
    categoryLabel: '時系列',
    defaultTitle: 'スイムレーン年表',
    shortLabel: 'スイムレーン',
    description: '当事者・種別レーン×時間比例軸・期間バー・存在可能範囲バーの俯瞰図',
    isGraphicalCanvas: true,
  },
  {
    kind: 'timeline-vertical',
    category: 'timeline',
    categoryLabel: '時系列',
    defaultTitle: '左右対比年表',
    shortLabel: '左右対比',
    description: '中央時間軸を挟み当方・中立と相手方の出来事を左右対比表示',
    isGraphicalCanvas: true,
  },
  {
    kind: 'timeline-list',
    category: 'timeline',
    categoryLabel: '時系列',
    defaultTitle: '時系列一覧',
    shortLabel: '年表一覧',
    description: '時系列順に整理されたテキスト中心のコンパクト一覧表',
    isGraphicalCanvas: false,
  },
  {
    kind: 'timeline-deadlines',
    category: 'timeline',
    categoryLabel: '時系列',
    defaultTitle: '法的期限',
    shortLabel: '法的期限',
    description: '消滅時効・裁判期日・提出期限のカウントダウンと緊急度管理',
    isGraphicalCanvas: false,
  },
  {
    kind: 'timeline-unplaced',
    category: 'timeline',
    categoryLabel: '時系列',
    defaultTitle: '時期・順序未設定',
    shortLabel: '未設定ボード',
    description: '日時や前後関係が未指定の記録をまとめて相対時期・日時設定するボード',
    isGraphicalCanvas: false,
  },
  {
    kind: 'actor-org-chart',
    category: 'actor',
    categoryLabel: '人物・組織',
    defaultTitle: '組織図',
    shortLabel: '組織図',
    description: '法人・部署の包含枠と直交線で指揮命令・所属階層を描画（4形式出力対応）',
    isGraphicalCanvas: true,
  },
  {
    kind: 'actor-sociogram',
    category: 'actor',
    categoryLabel: '人物・組織',
    defaultTitle: '人物相関図',
    shortLabel: '相関図',
    description: '当方・相手方・第三者陣営ごとの人物関係と接触頻度を可視化',
    isGraphicalCanvas: true,
  },
  {
    kind: 'actor-ego-network',
    category: 'actor',
    categoryLabel: '人物・組織',
    defaultTitle: '中心人物ネットワーク',
    shortLabel: '中心放射図',
    description: '選んだ人物を中心に1次・2次関係者を同心円上に配置',
    isGraphicalCanvas: true,
  },
  {
    kind: 'actor-heatmap',
    category: 'actor',
    categoryLabel: '人物・組織',
    defaultTitle: '関係ヒートマップ',
    shortLabel: 'ヒートマップ',
    description: '多人数でも一望できる関係強度の濃淡マトリクス',
    isGraphicalCanvas: false,
  },
  {
    kind: 'actor-dossier',
    category: 'actor',
    categoryLabel: '人物・組織',
    defaultTitle: '人物マスタ・ドシエ',
    shortLabel: '人物ドシエ',
    description: '人物・法人マスタの編集、共通⇄事案移設、人物別横断ドシエ一覧',
    isGraphicalCanvas: false,
  },
  {
    kind: 'claims-matrix',
    category: 'claims',
    categoryLabel: '争点・認否',
    defaultTitle: '争点・認否マトリクス',
    shortLabel: '争点認否',
    description: '当方・相手方主張の対立ペア、認否ステータス、客観裏付け証跡の対照表',
    isGraphicalCanvas: false,
  },
] as const;

export const RELATION_SHEET_NODE_SCOPE_CATALOG: readonly {
  readonly value: RelationSheetNodeScopeMode;
  readonly label: string;
  readonly description: string;
}[] = [
  {
    value: 'all-filtered',
    label: '全件・フィルタ連動',
    description: '事案内の全ノードを種別・関係線・検索フィルタで絞り込んで表示',
  },
  {
    value: 'selected-only',
    label: '選択ノードのみ（テーマ別ボード）',
    description: 'このシートへ選んだノードだけを独立配置して整理（内容は全シート連動）',
  },
] as const;

export interface CreateWorkspaceSheetInput {
  readonly id: string;
  readonly sheetKind: WorkspaceSheetKind;
  readonly title?: string;
  readonly nowIso: string;
  readonly initialViewConfig?: WorkspaceSheetViewConfig;
}

export interface DuplicateWorkspaceSheetInput {
  readonly sourceSheetId: string;
  readonly newSheetId: string;
  readonly nowIso: string;
}

export interface WorkspaceSheetEngine {
  listSheetKindCatalog(): readonly WorkspaceSheetKindDescriptor[];
  getSheetKindDescriptor(kind: WorkspaceSheetKind): Result<WorkspaceSheetKindDescriptor>;
  createDefaultSheetState(nowIso: string): Result<WorkspaceSheetCollectionState>;
  normalizeSheetState(
    sheets: readonly WorkspaceSheet[] | undefined | null,
    activeSheetId: string | null | undefined,
    fallbackNowIso: string,
  ): Result<WorkspaceSheetCollectionState>;
  addSheet(
    state: WorkspaceSheetCollectionState,
    input: CreateWorkspaceSheetInput,
  ): Result<WorkspaceSheetCollectionState>;
  duplicateSheet(
    state: WorkspaceSheetCollectionState,
    input: DuplicateWorkspaceSheetInput,
  ): Result<WorkspaceSheetCollectionState>;
  renameSheet(
    state: WorkspaceSheetCollectionState,
    sheetId: string,
    nextTitle: string,
    nowIso: string,
  ): Result<WorkspaceSheetCollectionState>;
  reorderSheets(
    state: WorkspaceSheetCollectionState,
    fromIndex: number,
    toIndex: number,
    nowIso: string,
  ): Result<WorkspaceSheetCollectionState>;
  deleteSheet(
    state: WorkspaceSheetCollectionState,
    sheetId: string,
  ): Result<WorkspaceSheetCollectionState>;
  selectSheet(
    state: WorkspaceSheetCollectionState,
    sheetId: string,
  ): Result<WorkspaceSheetCollectionState>;
  updateSheetViewConfig(
    state: WorkspaceSheetCollectionState,
    sheetId: string,
    patch: Partial<WorkspaceSheetViewConfig>,
    nowIso: string,
  ): Result<WorkspaceSheetCollectionState>;
  /** 案 2: relation-map シート固有ノード座標を更新（他シート・GraphNode.x/y へ非波及） */
  setSheetNodePosition(
    state: WorkspaceSheetCollectionState,
    sheetId: string,
    nodeId: string,
    coord: SheetNodeCoord,
    nowIso: string,
  ): Result<WorkspaceSheetCollectionState>;
  /** 案 2: relation-map シート固有ノード座標を優先解決（未設定時は GraphNode.x/y フォールバック） */
  resolveSheetNodePosition(
    sheet: WorkspaceSheet,
    nodeId: string,
    fallbackCoord: SheetNodeCoord,
  ): SheetNodeCoord;
  /** 左サイドバー専門画面の一時ページタブ：新規開く or 既存フォーカス（重複禁止） */
  openOrFocusPageTab(
    state: OpenPageTabCollectionState,
    viewId: UnifiedShellViewId,
    title: string,
    nowIso: string,
  ): Result<OpenPageTabCollectionState>;
  /** 一時ページタブを完全に閉じる（アクティブだった場合は次タブまたは null〔直前シート復帰〕） */
  closePageTab(
    state: OpenPageTabCollectionState,
    viewId: UnifiedShellViewId,
  ): Result<OpenPageTabCollectionState>;
  /** 一時ページタブの右ゾーン内並び替え */
  reorderPageTabs(
    state: OpenPageTabCollectionState,
    fromIndex: number,
    toIndex: number,
  ): Result<OpenPageTabCollectionState>;
  /** 永続シートを選択した際に一時ページタブのアクティブ状態を解除する */
  clearActivePageTab(state: OpenPageTabCollectionState): OpenPageTabCollectionState;
  /** 対象ビュー ID が一時専門ページタブ対象か判定する（graph / timeline はシート側） */
  isSpecializedPageTabView(viewId: UnifiedShellViewId): boolean;
}
