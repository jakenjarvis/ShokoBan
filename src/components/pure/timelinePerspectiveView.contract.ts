/**
 * IF契約 U-07: TimelinePerspectiveView (Rev.8)
 * 参照IF定義書: docs/interfaces/U07-timeline-perspective-view.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-150, REQ-151, REQ-155, REQ-156, REQ-158, REQ-163, REQ-164, REQ-166, REQ-167, REQ-169, REQ-170, REQ-172, REQ-173, REQ-174, REQ-175, REQ-177, REQ-179, REQ-181, REQ-182, REQ-183, REQ-185, REQ-186, REQ-187
 *
 * 細分化された時系列系シート（`timeline-swimlane` / `timeline-vertical` / `timeline-list` /
 * `timeline-unplaced`）をそれぞれフルビューポート専任描画する純粋 UI 部品契約。
 * - Rev.8 (CHANGE-v2.5):
 *   1. 必須 `activeSheetKind: TimelinePerspectiveSheetKind` を導入し、旧 3 モード切替バー・11 ボタン種別横並び・
 *      下部未設定トレイ直列積み・上部説明帯を撤去（上部は 1 行 `UiCommandBar`＋絞り込み/前提ポップオーバー）。
 *   2. 必須 `onNotifyMessage` を導入し、`timeline-unplaced` の相対時期設定エラー等を `UiGlobalMessageDock` へ通知。
 *   3. `granularity`（年/月/日）を SVG 時間軸目盛りおよび縦割り区切りへ視覚反映。
 *   4. カード・前提チップ選択時の中間レイヤー下部ミニ操作バー（編集・関連図で表示）＋ダブルクリック即編集を標準装備。
 *   5. 全 SVG テキストへ `UiSvgClippedText`（U-27）、全 UI 要素へ基礎部品（U-17〜U-27）のみを使用。
 */
import type {
  RelativeTemporalExpressionKind,
  Result,
  TemporalExpression,
} from '../../domain/common/contracts';
import type {
  CatalogOption,
  PerspectiveSvgThemeTokens,
  TimelineSwimlaneGroupBy,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  GraphicalTimelineLayoutResult,
  PerspectiveNodeKind,
  TimelinePerspectiveViewModel,
  TimelineZoomGranularity,
} from '../../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import type {
  SheetTimelineZoomRange,
  TimelineSheetKind,
} from '../../domain/graph/workspaceSheetEngine.contract';
import type { UiGlobalMessageTone } from '../primitives/uiGlobalMessageDock.contract';

export type TimelinePerspectiveSheetKind = Exclude<TimelineSheetKind, 'timeline-deadlines'>;

export interface TimelineActorFilterOption {
  readonly actorId: string;
  readonly displayName: string;
}

/** REQ-173 / REQ-174: 時系列未設定ボードのクイック相対時期設定で基準アンカーに選択できる記録（全 9 種・タイトル最優先） */
export interface TimelineTemporalAnchorOption {
  readonly refId: string;
  readonly title: string;
  readonly kindLabel: string;
  readonly dateSummary?: string | null;
}

export type TimelineZoomRange = SheetTimelineZoomRange;

export interface TimelinePerspectiveViewProps {
  /** REQ-183（必須・非オプショナル）: 描画対象の時系列細分化シート種別 */
  readonly activeSheetKind: TimelinePerspectiveSheetKind;
  readonly viewModel: TimelinePerspectiveViewModel;
  readonly graphicalLayout: GraphicalTimelineLayoutResult;
  readonly themeTokens: PerspectiveSvgThemeTokens;
  readonly swimlaneGroupBy: TimelineSwimlaneGroupBy;
  readonly swimlaneGroupByOptions: readonly CatalogOption<TimelineSwimlaneGroupBy>[];
  readonly granularity: TimelineZoomGranularity;
  readonly granularityOptions: readonly CatalogOption<TimelineZoomGranularity>[];
  readonly nodeKindOptions: readonly CatalogOption<PerspectiveNodeKind>[];
  readonly actorOptions: readonly TimelineActorFilterOption[];
  readonly selectedKinds: readonly PerspectiveNodeKind[];
  readonly selectedActorId: string | null;
  readonly searchQuery: string;
  readonly pinnedContextsCollapsed: boolean;
  /** REQ-175 (GAP-04): 必須化（non-optional） */
  readonly selectedNodeId: string | null;
  readonly zoomRange?: TimelineZoomRange;
  /** REQ-173: 相対日時表現 4 種正本カタログ（省略時は D-33 正本定数を使用） */
  readonly relativeTemporalKindOptions?: readonly CatalogOption<RelativeTemporalExpressionKind>[];
  /** REQ-173 / REQ-175: 必須化（non-optional）。全 9 種エンティティの基準アンカー候補一覧 */
  readonly temporalAnchorOptions: readonly TimelineTemporalAnchorOption[];
  readonly onChangeSwimlaneGroupBy: (groupBy: TimelineSwimlaneGroupBy) => void;
  readonly onChangeZoomRange?: (next: TimelineZoomRange) => void;
  readonly onSelectItem: (nodeId: string) => void;
  readonly onTogglePinnedContexts: () => void;
  readonly onChangeGranularity: (next: TimelineZoomGranularity) => void;
  readonly onToggleKind: (kind: PerspectiveNodeKind) => void;
  readonly onSelectActor: (actorId: string | null) => void;
  readonly onSearchQueryChange: (query: string) => void;
  /** REQ-175 / REQ-185: 配置済 nodeId および未配置仮想 ID（unplaced:${refId}）双方を現在画面の中間レイヤー編集窓へ解決 */
  readonly onEditItem: (nodeId: string) => void;
  readonly onJumpToMap: (nodeId: string) => void;
  readonly onAddEvent: () => void;
  readonly onAddContext: () => void;
  readonly onAddDeadline: () => void;
  /** REQ-173 / REQ-185: 失敗時は Result または通知コールバックで UiGlobalMessageDock へ必ず可視通知する */
  readonly onSetTemporalExpression: (
    refId: string,
    expression: TemporalExpression,
  ) => void | Result<unknown> | Promise<void | Result<unknown>>;
  /** REQ-185（必須・非オプショナル）: 操作結果・バリデーション失敗を UiGlobalMessageDock へ通知 */
  readonly onNotifyMessage: (tone: UiGlobalMessageTone, message: string) => void;
}
