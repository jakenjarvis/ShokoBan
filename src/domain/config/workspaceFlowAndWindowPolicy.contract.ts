/**
 * IF契約 D-33: WorkspaceFlowAndWindowPolicy (Rev.19)
 * 参照IF定義書: docs/interfaces/D33-workspace-flow-and-window-policy.md
 * 所属抽象層: pure-logic-boundary (domain-config)
 * Rev.16 (REQ-163, REQ-164, REQ-165):
 * - グラフィカル 3 画面（関係マップ・時系列・人物/組織相関）共通操作部品 U-14 向け純粋契約を追加。
 * Rev.17 (REQ-170, REQ-172, REQ-173, REQ-174):
 * - `PerspectiveSvgThemeTokens` へ存在可能範囲バー・矛盾警告・縦ブラケット用 6 トークンおよび
 *   `ResolvedPerspectiveSvgThemeTokens = Required<PerspectiveSvgThemeTokens>` を追加。
 * - 日時表現正本カタログ 3 種（`TEMPORAL_EXPRESSION_KIND_CATALOG` 10 種 /
 *   `RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG` 4 種 / `TEMPORAL_BOUND_KIND_CATALOG` 2 種、計 17 カタログ）を追加。
 * - 全画面「タイトル最優先・ID 控えめ表示」向け純粋整形 `formatHumanFirstEntityLabel` を追加。
 * Rev.18 (REQ-182, REQ-185, REQ-186):
 * - 厳密 3 層空間シェル 9 段階単調 Z-Index 体系（`canvasBackLayer: 10 < canvasMiddleHud: 20 < canvasMiddlePanel: 25 < canvasMiddlePopover: 28 < foregroundSidebar: 35 < foregroundMessageDock: 38 < foregroundGlobalNav: 40 < foregroundGlobalPopover: 45 < foregroundModal: 50`）へ刷新し、中間層モーダレス窓・パネルが最前面 3 要素を覆わない構造を保証。
 * - `ModelessWindowInstance` / `OpenModelessWindowRequest` へ `originSheetId?: string | null` を追加し、
 *   純粋ホスト解決契約 `resolveModelessWindowLaunchPlacement` により誤画面モーダレス表示を根治。
 * Rev.19 (REQ-195, REQ-197):
 * - ポータル描画ポップオーバー（`U-18`）の画面内 4 辺完全収容・上下自動反転（Flip）・左右クランプ（Clamp）・
 *   最大高/最大幅制限を純粋算出する `computeAnchoredPopoverLayout` および関連型・定数群を追加。
 */
import type {
  ContextCategory,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  OperationMode,
  RelativeTemporalExpressionKind,
  Result,
  TemporalBoundKind,
  TemporalExpressionKind,
} from '../common/contracts';
import type { WorkspaceSheetKind } from '../graph/workspaceSheetEngine.contract';

export type AppTopPage = 'landing' | 'app' | 'help';

export type AppGateScreenMode = 'create-only' | 'unlock-only' | 'workspace';

export interface EntryPageRouteInput {
  readonly requestedPage: AppTopPage;
  readonly hasExistingVault: boolean;
  readonly isUnlocked: boolean;
  readonly explicitStayOnLanding?: boolean;
}

export type EntryPageRouteResolution =
  | {
      readonly activePage: 'landing';
      readonly redirected: false;
    }
  | {
      readonly activePage: 'help';
      readonly redirected: false;
      readonly returnToPage: 'landing' | 'app';
    }
  | {
      readonly activePage: 'app';
      readonly redirected: boolean;
      readonly gateMode: AppGateScreenMode;
    };

export type WorkspaceNavGroupId = 'organize' | 'finance' | 'output' | 'manage';

export type WorkspaceTabKey = 'graph' | 'payments' | 'output' | 'settings';

export type AppSurfaceId = WorkspaceTabKey | 'landing' | 'vault-gate' | 'help';

export type GraphNodeKind =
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

export type GraphEdgeKind =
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

export type UserScenarioId =
  | 'intake-first-case'
  | 'build-claims-and-proof'
  | 'collect-originals-and-chat'
  | 'organize-timeline-and-actors'
  | 'reconcile-money-and-damages'
  | 'research-law-and-ai-audit'
  | 'prepare-submission-and-share'
  | 'manage-vault-and-sync';

export type ModelessWindowKind =
  | 'claim-editor'
  | 'evidence-quick-ingest'
  | 'event-quick-record'
  | 'context-quick-record'
  | 'deadline-quick-record'
  | 'actor-quick-register'
  | 'agreement-quick-register'
  | 'transaction-quick-record'
  | 'org-relation-record'
  | 'doc-quick-create'
  | 'entity-full-editor'
  | 'edge-editor'
  | 'actor-editor'
  | 'node-connections'
  | 'node-detail'
  | 'edge-connect'
  | 'node-flag'
  | 'existing-entity-place'
  | 'mermaid-export'
  | 'scenario-guide'
  | 'evidence-workbench'
  | 'document-workbench'
  | 'chat-workbench'
  | 'actor-dossier'
  | 'timeline-workbench'
  | 'org-chart-workbench'
  | 'law-research'
  | 'ai-checklist-workbench';

export type CanvasDrawerMode = 'none' | 'node-list' | 'audit' | 'checklist-ai';

export type CreationFormDefaultPolicy = 'never' | 'when-empty';

export interface WorkspaceNavDescriptor {
  readonly tab: WorkspaceTabKey;
  readonly group: WorkspaceNavGroupId;
  readonly groupLabel: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly responsibilitySummary: string;
  readonly isPrimaryWorkspace: boolean;
}

export interface ScreenSubViewSpec {
  readonly id: string;
  readonly label: string;
  readonly responsibility: string;
  readonly defaultExpandedCreationForm: CreationFormDefaultPolicy;
}

export interface ScreenWorkflowSpec {
  readonly surface: AppSurfaceId;
  readonly title: string;
  readonly primarySurfaceSummary: string;
  readonly subViews: readonly ScreenSubViewSpec[];
  readonly alwaysVisibleItems: readonly string[];
  readonly onDemandItems: readonly string[];
  readonly contextualModelessKinds: readonly ModelessWindowKind[];
}

export interface ScreenFormDisclosureInput {
  readonly surface: AppSurfaceId;
  readonly subViewId: string;
  readonly existingRecordCount: number;
  readonly userRequestedOpen: boolean;
}

export interface ScreenFormDisclosure {
  readonly showInlineForm: boolean;
  readonly showEmptyStateCta: boolean;
  readonly preferModelessLaunch: boolean;
  readonly showAdvancedDisclosure: false;
}

export interface ModeSettingsVisibilityInput {
  readonly operationMode: OperationMode;
  readonly configuredCloudProviderCount: number;
}

export interface ModeSettingsVisibility {
  readonly showLocalBackup: true;
  readonly showByoCloudProviders: boolean;
  readonly showByoFirebaseConfig: boolean;
  readonly showOwnerFirebaseAuth: boolean;
  readonly showCloudSyncActions: boolean;
  readonly showCaseCloudOverride: boolean;
}

export interface UserScenarioDescriptor {
  readonly id: UserScenarioId;
  readonly group: WorkspaceNavGroupId;
  readonly title: string;
  readonly userGoal: string;
  readonly whenToUse: string;
  readonly targetTab: WorkspaceTabKey;
  readonly targetSubTab: string | null;
  readonly quickModelessKind: ModelessWindowKind | null;
}

export interface CaseWorkflowMetrics {
  readonly nodeCount: number;
  readonly claimCount: number;
  readonly unbackedClaimCount: number;
  readonly evidenceCount: number;
  readonly eventCount: number;
  readonly transactionCount: number;
  readonly overdueDeadlineCount: number;
}

export interface ScenarioRecommendation {
  readonly scenario: UserScenarioDescriptor;
  readonly priority: 'high' | 'normal';
  readonly reason: string;
}

export interface AutoConnectEdgeSpec {
  readonly edgeType: GraphEdgeKind;
  readonly direction: 'from-origin-to-new' | 'from-new-to-origin';
}

export type NodeActionLaunchTarget =
  | {
      readonly kind: 'modeless-window';
      readonly windowKind: ModelessWindowKind;
      readonly autoConnectEdge?: AutoConnectEdgeSpec;
    }
  | {
      readonly kind: 'canvas-connect-edge';
      readonly defaultEdgeType: GraphEdgeKind;
    }
  | {
      readonly kind: 'navigate-detail';
      readonly targetTab: WorkspaceTabKey;
      readonly targetSubTab?: string;
    };

export interface NodeContextAction {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly primary: boolean;
  readonly launch: NodeActionLaunchTarget;
}

export interface ViewportRect {
  readonly width: number;
  readonly height: number;
}

export type AnchoredPopoverPlacement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

export interface AnchorRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface AnchoredPopoverLayoutInput {
  readonly triggerRect: AnchorRect;
  readonly popoverSize: ViewportRect;
  readonly viewport: ViewportRect;
  readonly preferredPlacement: AnchoredPopoverPlacement;
  readonly marginPx?: number;
  readonly gapPx?: number;
  readonly maxHeightRatio?: number;
}

export interface AnchoredPopoverLayout {
  readonly left: number;
  readonly top: number;
  readonly maxHeight: number;
  readonly maxWidth: number;
  readonly resolvedPlacement: AnchoredPopoverPlacement;
  readonly flippedVertically: boolean;
}

export interface ModelessWindowBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type ModelessWindowPlacement =
  | 'canvas'
  | 'viewport'
  | 'dock-left'
  | 'dock-right'
  | 'dock-bottom';

export type NodeUtilityWindowKind = 'node-connections' | 'node-detail' | 'node-flag';

export interface MaximizedViewportInsets {
  readonly topInsetPx?: number;
  readonly leftInsetPx?: number;
  readonly rightInsetPx?: number;
}

export interface ModelessWindowInstance {
  readonly id: string;
  readonly dedupeKey: string;
  readonly kind: ModelessWindowKind;
  readonly title: string;
  readonly originNodeId: string | null;
  readonly originRefId: string | null;
  /** REQ-185: placement === 'canvas' の窓を生成元 relation-map シートへ厳密紐づけする識別子 */
  readonly originSheetId?: string | null;
  readonly bounds: ModelessWindowBounds;
  readonly placement?: ModelessWindowPlacement;
  readonly dockSizePx?: number;
  readonly restoreBounds?: ModelessWindowBounds;
  readonly zIndex: number;
  readonly minimized: boolean;
  readonly maximized: boolean;
}

export interface OpenModelessWindowRequest {
  readonly id: string;
  readonly dedupeKey: string;
  readonly kind: ModelessWindowKind;
  readonly title: string;
  readonly originNodeId?: string | null;
  readonly originRefId?: string | null;
  readonly originSheetId?: string | null;
  readonly preferredWidth?: number;
  readonly preferredHeight?: number;
  readonly placement?: ModelessWindowPlacement;
  readonly dockSizePx?: number;
}

export interface ModelessLaunchPlacementInput {
  readonly requestedPlacement?: ModelessWindowPlacement;
  readonly isPageTabActive: boolean;
  readonly activeSheetKind: WorkspaceSheetKind | null;
  readonly activeSheetId: string | null;
  readonly launchedFromWorkbenchWindow: boolean;
}

export interface ModelessLaunchPlacementResolution {
  readonly placement: ModelessWindowPlacement;
  readonly originSheetId: string | null;
}

export interface CanvasSurfaceVisibility {
  readonly showNodeCanvas: true;
  readonly showInlineCreationForms: false;
  readonly showNodeActionBar: boolean;
  /** REQ-147: 単一クリック時の常駐右インスペクタは廃止（常に false） */
  readonly showNodeInspector: false;
  readonly showNodeListDrawer: boolean;
  readonly showAuditDrawer: boolean;
  readonly showChecklistAiDrawer: boolean;
}

export type CanvasPerspectiveMode = 'relation' | 'timeline' | 'actor' | 'claims';

export type CanvasPanTriggerMode = 'primary-or-secondary' | 'secondary';

export interface CanvasInteractionPolicy {
  readonly perspective: CanvasPerspectiveMode;
  readonly allowFreeNodeDrag: boolean;
  readonly allowBackgroundPan: true;
  readonly allowPrimaryBackgroundPan: true;
  readonly allowMiddleDragPan: true;
  readonly allowSpaceDragPan: true;
  readonly allowPinchZoom: true;
  readonly panTriggerButton: CanvasPanTriggerMode;
  readonly allowCanvasZoom: true;
  readonly minZoom: typeof CANVAS_MIN_ZOOM;
  readonly maxZoom: typeof CANVAS_MAX_ZOOM;
  readonly minNodeMarginPx: number;
  readonly dragThresholdPx: number;
  readonly modeHint: string;
}

export interface NodeDragDeltaInput {
  readonly originX: number;
  readonly originY: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly currentClientX: number;
  readonly currentClientY: number;
  readonly startScrollLeft: number;
  readonly startScrollTop: number;
  readonly currentScrollLeft: number;
  readonly currentScrollTop: number;
  readonly minMarginPx?: number;
  readonly allowNegativeCoords?: boolean;
  readonly canvasScale?: number;
}

export interface NodeDragPositionResult {
  readonly x: number;
  readonly y: number;
  readonly moved: boolean;
}

export interface CanvasCameraOffset {
  readonly panX: number;
  readonly panY: number;
  readonly scale?: number;
}

export interface CanvasCameraState {
  readonly panX: number;
  readonly panY: number;
  readonly scale: number;
}

export interface CanvasZoomInput {
  readonly camera: CanvasCameraOffset;
  readonly nextScale: number;
  readonly anchorClientX: number;
  readonly anchorClientY: number;
}

export interface CanvasContentBounds {
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
}

export interface CanvasFitBoundsInsets {
  readonly topPx?: number;
  readonly rightPx?: number;
  readonly bottomPx?: number;
  readonly leftPx?: number;
}

export interface CanvasFitBoundsInput {
  readonly contentBounds: CanvasContentBounds;
  readonly viewport: ViewportRect;
  readonly paddingPx?: number;
  readonly insets?: CanvasFitBoundsInsets;
  readonly minScale?: number;
  readonly maxScale?: number;
}

export type InteractiveCanvasWheelBehavior = 'zoom' | 'scroll-unless-modifier';

export interface InteractiveViewportWheelInput {
  readonly wheelBehavior: InteractiveCanvasWheelBehavior;
  readonly deltaX: number;
  readonly deltaY: number;
  readonly ctrlOrMetaKey: boolean;
  readonly shiftKey: boolean;
  readonly isInsideModelessWindow: boolean;
  readonly isInsideScrollableChild: boolean;
  readonly isInsideOverlayOrHud: boolean;
}

export type InteractiveViewportWheelDecision =
  | {
      readonly action: 'zoom';
      readonly shouldPreventDefault: true;
      readonly zoomFactor: number;
    }
  | {
      readonly action: 'pan';
      readonly shouldPreventDefault: true;
      readonly deltaPanX: number;
      readonly deltaPanY: number;
    }
  | {
      readonly action: 'allow-native-scroll';
      readonly shouldPreventDefault: false;
      readonly reason:
        | 'inside-modeless-window'
        | 'inside-overlay-or-hud'
        | 'inside-scrollable-child'
        | 'scroll-mode-without-modifier'
        | 'zero-delta';
    };

export interface CanvasWheelRoutingInput {
  readonly perspective: CanvasPerspectiveMode;
  readonly deltaY: number;
  readonly isInsideModelessWindow: boolean;
  readonly isInsideScrollableChild: boolean;
  readonly isInsideOverlayOrHud: boolean;
}

export type CanvasWheelRoutingDecision =
  | {
      readonly action: 'zoom-canvas';
      readonly shouldPreventDefault: true;
      readonly zoomFactor: number;
    }
  | {
      readonly action: 'allow-native-scroll';
      readonly shouldPreventDefault: false;
      readonly reason:
        | 'non-relation-perspective'
        | 'inside-modeless-window'
        | 'inside-scrollable-child'
        | 'inside-overlay-or-hud'
        | 'zero-delta';
    };

export type TimelineDisplayMode = 'swimlane-gantt' | 'vertical-split' | 'compact-list';

export type TimelineSwimlaneGroupBy = 'actor' | 'kind';

export type ActorGraphicalDisplayMode =
  | 'org-chart-svg'
  | 'sociogram-svg'
  | 'ego-network-svg'
  | 'heatmap-matrix';

export type ToolbarButtonGroupRole =
  | 'nav-segment'
  | 'primary-create'
  | 'workbench-launch'
  | 'panel-toggle'
  | 'filter-toggle'
  | 'export-utility'
  | 'quiet-utility'
  | 'privacy-toggle'
  | 'danger-action';

export type ButtonGroupContainerStyle =
  | 'underline-tab-bar'
  | 'inline-filter-strip'
  | 'switch-or-link'
  | 'standalone'
  | 'utility-divider'
  | 'ghost-link';

export type ButtonGroupVisualTone =
  | 'underline-navy'
  | 'inline-filter'
  | 'switch-slate'
  | 'switch-amber'
  | 'ghost-quiet'
  | 'navy-solid'
  | 'indigo-tint'
  | 'dashed-quiet'
  | 'rose-danger';

export type ToolbarControlPresentation =
  | 'underline-tab'
  | 'inline-filter'
  | 'toggle-switch'
  | 'ghost-link'
  | 'action-button';

export interface ToolbarButtonGroupSpec {
  readonly role: ToolbarButtonGroupRole;
  readonly label: string;
  readonly purposeSummary: string;
  readonly presentation: ToolbarControlPresentation;
  readonly isButtonShape: boolean;
  readonly containerStyle: ButtonGroupContainerStyle;
  readonly visualTone: ButtonGroupVisualTone;
  readonly maxPrimaryPerBar: number | null;
}

export type ActionPreconditionInput =
  | {
      readonly action: 'ai-consultant';
      readonly isVaultUnlocked: boolean;
      readonly hasActiveCase: boolean;
      readonly hasRegisteredLlmProfile: boolean;
    }
  | {
      readonly action: 'byo-ai-ocr';
      readonly hasRegisteredLlmProfile: boolean;
      readonly sourceKind: 'text-only' | 'image-only' | 'image-and-text';
      readonly draftTextLength: number;
      readonly isImageOrPdfEvidence: boolean;
    }
  | {
      readonly action: 'canvas-ai-diff';
      readonly hasRegisteredLlmProfile: boolean;
      readonly hasDocumentSelected: boolean;
      readonly instructionLength: number;
    }
  | {
      readonly action: 'law-ai-insight';
      readonly hasRegisteredLlmProfile: boolean;
      readonly usesLocalRuleFallback: boolean;
      readonly sourceTextLength: number;
    }
  | {
      readonly action: 'scoped-share-create';
      readonly deliveryMode: 'firestore-link' | 'offline-html';
      readonly operationMode: OperationMode;
      readonly isFirebaseAuthenticated: boolean;
      readonly attachmentSelectionKind: 'none' | 'all' | 'selected';
      readonly selectedAttachmentCount: number;
      readonly totalAttachmentBytes: number;
      readonly maxAttachmentBytes: number;
    }
  | {
      readonly action: 'mints-zip-export';
      readonly passwordProtectedEvidenceIds: readonly string[];
      readonly targetEvidenceCount: number;
    }
  | {
      readonly action: 'r2-backup-upload';
      readonly endpoint: string;
      readonly bucket: string;
      readonly accessKeyId: string;
      readonly secretAccessKey: string;
    }
  | {
      readonly action: 'cloud-migration';
      readonly connectedProviders: readonly string[];
      readonly sourceProvider: string;
      readonly targetProvider: string;
    }
  | {
      readonly action: 'orphan-blob-dry-run';
      readonly connectedProviders: readonly string[];
      readonly targetProvider: string;
    }
  | {
      readonly action: 'node-connect-form';
      readonly availableNodeCount: number;
      readonly fromNodeId: string;
      readonly toNodeId: string;
    };

export interface ActionRemediationTarget {
  readonly label: string;
  readonly targetTab?: WorkspaceTabKey;
  readonly targetSubTab?: string;
}

export type ActionPreconditionResult =
  | {
      readonly allowed: true;
      readonly notice?: string;
      readonly remediation?: ActionRemediationTarget;
    }
  | {
      readonly allowed: false;
      readonly reason: string;
      readonly missingFields?: readonly string[];
      readonly blockedOptionIds?: readonly string[];
      readonly remediation?: ActionRemediationTarget;
    };

export type CanvasFloatingMenuId = 'toolbar' | 'filter';

export type CanvasMenuDockMode = 'docked' | 'floating';

export interface CanvasHudDockState {
  readonly toolbar: CanvasMenuDockMode;
  readonly filter: CanvasMenuDockMode;
}

export const DEFAULT_CANVAS_HUD_DOCK_STATE: CanvasHudDockState = {
  toolbar: 'docked',
  filter: 'docked',
} as const;

export const MAX_CONCURRENT_MODELESS_WINDOWS = 6 as const;
export const MODELESS_VIEWPORT_MARGIN_PX = 12 as const;
export const MODELESS_TOP_SAFE_PX = 64 as const;
export const CANVAS_HUD_TOP_SAFE_PX = 164 as const;
export const CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX = 104 as const;
export const CANVAS_HUD_TOP_SAFE_ONE_FLOATING_PX = 146 as const;
export const CANVAS_HUD_TOP_SAFE_BOTH_FLOATING_PX = 196 as const;
export const MODELESS_MIN_VISIBLE_HEADER_PX = 56 as const;
export const DEFAULT_MODELESS_WIDTH_PX = 420 as const;
export const DEFAULT_MODELESS_HEIGHT_PX = 480 as const;
export const COMPACT_NODE_WINDOW_WIDTH_PX = 360 as const;
export const COMPACT_NODE_WINDOW_HEIGHT_PX = 400 as const;
export const COMPACT_WORKBENCH_WIDTH_PX = 540 as const;
export const COMPACT_WORKBENCH_HEIGHT_PX = 520 as const;
export const DOCK_WINDOW_DEFAULT_SIZE_PX = 380 as const;
export const DOCK_WINDOW_MIN_SIZE_PX = 280 as const;
export const DOCK_WINDOW_MAX_SIZE_PX = 680 as const;
export const MODELESS_MIN_WIDTH_PX = 340 as const;
export const MODELESS_MIN_HEIGHT_PX = 260 as const;
export const MODELESS_MAX_WIDTH_PX = 1400 as const;
export const MODELESS_MAX_HEIGHT_PX = 1100 as const;
export const MODELESS_TILE_GAP_PX = 16 as const;
export const MODELESS_CASCADE_STEP_PX = 28 as const;
/** REQ-182: 中間レイヤー（canvasMiddlePanel: 25）に収容し、最前面 3 要素（35/38/40）を覆わない */
export const MODELESS_BASE_Z_INDEX = 25 as const;
export const CANVAS_NODE_MIN_MARGIN_PX = 16 as const;
export const CANVAS_DRAG_MOVE_THRESHOLD_PX = 3 as const;
export const CANVAS_MIN_ZOOM = 0.2 as const;
export const CANVAS_MAX_ZOOM = 3.0 as const;
export const CANVAS_DEFAULT_ZOOM = 1.0 as const;
export const CANVAS_ZOOM_STEP = 0.15 as const;
export const CANVAS_FIT_DEFAULT_PADDING_PX = 24 as const;
export const CANVAS_FIT_DEFAULT_MAX_SCALE = 1.0 as const;
export const CANVAS_KEYBOARD_PAN_STEP_PX = 64 as const;
export const CANVAS_SHIFT_WHEEL_PAN_FACTOR = 1.0 as const;
/** REQ-195: ポータルポップオーバー（U-18）のビューポート安全余白・トリガー間隔・最小高・最大高比率定数 */
export const POPOVER_VIEWPORT_MARGIN_PX = 8 as const;
export const POPOVER_TRIGGER_GAP_PX = 4 as const;
export const POPOVER_MIN_HEIGHT_PX = 96 as const;
export const POPOVER_MAX_VIEWPORT_HEIGHT_RATIO = 0.7 as const;

export type UnifiedSidebarScopeId = 'workspace' | 'cross-scope' | 'global' | 'guide';

export type UnifiedShellViewId =
  | 'graph'
  | 'evidence'
  | 'timeline'
  | 'payments'
  | 'law-ai'
  | 'output'
  | 'workspace-settings'
  | 'workspace-trash'
  | 'cross-pseudonyms'
  | 'cross-actors'
  | 'cross-laws'
  | 'cross-assets'
  | 'cross-templates'
  | 'global-ai'
  | 'global-sync'
  | 'global-vault'
  | 'help-guide'
  | 'help-security'
  | 'help-modes'
  | 'help-faq'
  | 'overview'
  | 'guest-share';

export type ShellPresentationMode =
  | 'standalone-landing'
  | 'standalone-help'
  | 'standalone-vault-gate'
  | 'standalone-guest-share'
  | 'unified-workspace-shell';

export interface ShellPresentationModeInput {
  readonly requestedPage: AppTopPage;
  readonly hasExistingVault: boolean;
  readonly isUnlocked: boolean;
  readonly explicitStayOnLanding?: boolean;
  readonly requestedGuestShare?: boolean;
}

export interface ShellPresentationModeResolution {
  readonly presentation: ShellPresentationMode;
  readonly showWorkspaceSidebar: boolean;
  readonly showWorkspaceHeader: boolean;
  readonly defaultViewId: UnifiedShellViewId;
  readonly gateMode: AppGateScreenMode | null;
}

export type OverviewPresentationMode = 'standalone-landing-page' | 'embedded-guide-document';

export interface OverviewPresentationSpec {
  readonly mode: OverviewPresentationMode;
  readonly showMarketingHero: boolean;
  readonly showPrimaryLandingCta: boolean;
  readonly showStandaloneFooter: boolean;
  readonly useCompactDocumentContainer: boolean;
  readonly maxWidthClass: 'max-w-6xl' | 'max-w-5xl';
}

export type GlobalHeaderLeftMenuId =
  | 'lock'
  | 'name-display'
  | 'reauth'
  | 'auto-lock'
  | 'workspace'
  | 'current-menu';

export interface GlobalHeaderLeftMenuSpec {
  readonly id: GlobalHeaderLeftMenuId;
  readonly order: 1 | 2 | 3 | 4 | 5 | 6;
  readonly iconOnly: boolean;
  readonly ariaLabel: string;
  readonly title: string;
  readonly description: string;
  readonly triggersImmediateAction: false;
  readonly opensExplanatoryMenu: true;
}

export interface MobileBottomTabSpec {
  readonly id: string;
  readonly label: string;
  readonly targetViewId: UnifiedShellViewId | null;
  readonly isQuickAddAction: boolean;
  readonly minTouchTargetPx: 44;
}

export interface UnifiedSidebarNavItem {
  readonly viewId: UnifiedShellViewId;
  readonly scope: UnifiedSidebarScopeId;
  readonly scopeLabel: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly requiresUnlockedVault: boolean;
  readonly urlPath: '/' | '/app' | '/help';
  readonly legacyTab: WorkspaceTabKey | null;
  readonly legacySubTab: string | null;
}

export interface UnifiedBreadcrumbInput {
  readonly viewId: UnifiedShellViewId;
  readonly activeCaseTitle?: string | null;
  readonly isVaultUnlocked: boolean;
  readonly subViewLabel?: string | null;
}

export interface UnifiedBreadcrumbSegment {
  readonly label: string;
  readonly targetViewId?: UnifiedShellViewId;
  readonly isCurrent: boolean;
}

export interface UnifiedBreadcrumbTrail {
  readonly scopeLabel: string;
  readonly segments: readonly UnifiedBreadcrumbSegment[];
  readonly fullText: string;
}

export interface UnifiedShellInitialViewInput {
  readonly requestedPage: AppTopPage;
  readonly hasExistingVault: boolean;
  readonly isUnlocked: boolean;
  readonly explicitStayOnLanding?: boolean;
  readonly lastUnlockedViewId?: UnifiedShellViewId | null;
}

export interface UnifiedShellInitialViewResolution {
  readonly activeViewId: UnifiedShellViewId;
  readonly activeUrlPath: '/' | '/app' | '/help';
  readonly redirected: boolean;
  readonly gateMode: AppGateScreenMode | null;
}

export const UNIFIED_SHELL_LAYOUT = {
  headerHeightPx: 52,
  sidebarExpandedWidthPx: 256,
  sidebarCollapsedWidthPx: 56,
  sheetTabBarHeightPx: 44,
  messageDockMaxHeightPx: 108,
  canvasStageTopSafePx: 16,
  mobileBottomBarHeightPx: 64,
  mobileStickyMaxViewportRatio: 0.15,
  minTouchTargetPx: 44,
} as const;

/**
 * REQ-154 / REQ-155 / REQ-182: 厳密 3 層空間シェル 9 段階単調増加 z-index 体系（単一正本）。
 * [最背面]   canvasBackLayer(10)
 * [中間層]   canvasMiddleHud(20) < canvasMiddlePanel(25) < canvasMiddlePopover(28)
 * [最前面]   foregroundSidebar(35) < foregroundMessageDock(38) < foregroundGlobalNav(40)
 *            < foregroundGlobalPopover(45) < foregroundModal(50)
 * 互換エイリアスもすべて上記 9 段階へ厳密写像し、中間レイヤーが最前面 3 要素を覆わないことを保証する。
 */
export const WORKSPACE_LAYER_Z_INDEX = {
  // 新 3 層空間シェル正規キー（9 段階厳密単調増加）
  canvasBackLayer: 10,
  canvasMiddleHud: 20,
  canvasMiddlePanel: 25,
  canvasMiddlePopover: 28,
  foregroundSidebar: 35,
  foregroundMessageDock: 38,
  foregroundGlobalNav: 40,
  foregroundGlobalPopover: 45,
  foregroundModal: 50,
  // 既存参照互換エイリアス（すべて上記 9 段階の値へ統一）
  canvasWorld: 10,
  canvas: 10,
  canvasAuxHud: 20,
  canvasInlineHud: 20,
  floatingHudSecondary: 20,
  floatingHud: 20,
  modelessWindow: 25,
  viewportWindows: 25,
  floatingPopover: 28,
  commandPopover: 28,
  sidebar: 35,
  globalNav: 40,
  mobileDrawer: 45,
  headerPopover: 45,
  globalNavPopover: 45,
  modal: 50,
} as const;

export interface CanvasSvgThemeTokens {
  readonly isDarkMode: boolean;
  readonly edgeDefaultStroke: string;
  readonly edgeSelectedStroke: string;
  readonly edgeDimmedOpacity: number;
  readonly edgeLabelBackground: string;
  readonly edgeLabelBorder: string;
  readonly edgeLabelText: string;
  readonly edgeLabelSelectedBackground: string;
  readonly edgeLabelSelectedText: string;
  readonly edgeStrokeByKind: Readonly<Record<GraphEdgeKind, string>>;
}

export interface PerspectiveSvgThemeTokens {
  readonly isDarkMode: boolean;
  readonly surfaceBg: string;
  readonly surfaceBorder: string;
  readonly gridLine: string;
  readonly axisLine: string;
  readonly axisText: string;
  readonly mutedText: string;
  readonly primaryText: string;
  readonly gapBreakFill: string;
  readonly gapBreakStroke: string;
  readonly gapBreakText: string;
  readonly todayLineStroke: string;
  readonly deadlineLineStroke: string;
  readonly deadlineOverdueStroke: string;
  readonly deadlineUrgentStroke: string;
  readonly ganttBarFill: string;
  readonly ganttBarStroke: string;
  readonly ganttBarText: string;
  readonly swimlaneStripeEven: string;
  readonly swimlaneStripeOdd: string;
  readonly swimlaneHeaderBg: string;
  readonly nodeCardBg: string;
  readonly nodeCardBorder: string;
  readonly nodeCardSelectedBg: string;
  readonly nodeCardSelectedBorder: string;
  readonly nodeKindAccent: Readonly<Record<GraphNodeKind, string>>;
  readonly orgContainerBg: string;
  readonly orgContainerBorder: string;
  readonly orgContainerTitleText: string;
  readonly elbowConnectorStroke: string;
  readonly informalConnectorStroke: string;
  readonly factionSelfBg: string;
  readonly factionSelfBorder: string;
  readonly factionOpponentBg: string;
  readonly factionOpponentBorder: string;
  readonly factionThirdBg: string;
  readonly factionThirdBorder: string;
  readonly egoRingStroke: string;
  readonly egoCenterBg: string;
  readonly egoCenterBorder: string;
  readonly egoAlterArcStroke: string;
  readonly heatmapScale: readonly [string, string, string, string, string];
  readonly crosshairHighlightBg: string;
  readonly edgeStrokeByKind: Readonly<Record<GraphEdgeKind, string>>;
  /** REQ-172: 存在可能範囲バー（AとBの間等）・矛盾警告・縦ブラケット用セマンティックトークン（resolvePerspectiveSvgThemeTokens は常時 6 項目すべてを返却する） */
  readonly uncertaintyBandFill?: string;
  readonly uncertaintyBandStroke?: string;
  readonly uncertaintyBandText?: string;
  readonly uncertaintyConflictFill?: string;
  readonly uncertaintyConflictStroke?: string;
  readonly uncertaintyBracketStroke?: string;
}

export type ResolvedPerspectiveSvgThemeTokens = Required<PerspectiveSvgThemeTokens>;

export interface CatalogOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly shortLabel?: string;
  readonly description?: string;
}

export const GRAPH_NODE_KIND_CATALOG: readonly CatalogOption<GraphNodeKind>[] = [
  { value: 'fact', label: '出来事', shortLabel: '出来事' },
  { value: 'context', label: '前提・背景・状態', shortLabel: '背景' },
  { value: 'claim', label: '主張・争点', shortLabel: '主張' },
  { value: 'evidence', label: '原本証跡', shortLabel: '証跡' },
  { value: 'document', label: '作成文書', shortLabel: '文書' },
  { value: 'message', label: 'メッセージ', shortLabel: '連絡' },
  { value: 'agreement', label: '契約・合意', shortLabel: '契約' },
  { value: 'transaction', label: '金銭取引', shortLabel: '取引' },
  { value: 'deadline', label: '法的期限', shortLabel: '期限' },
  { value: 'law', label: '法令・条文', shortLabel: '法令' },
  { value: 'actor', label: '人物・組織', shortLabel: '人物' },
] as const;

export const GRAPH_EDGE_KIND_CATALOG: readonly CatalogOption<GraphEdgeKind>[] = [
  { value: 'unset', label: '未設定' },
  { value: 'supports', label: '裏付け・立証' },
  { value: 'contradicts', label: '矛盾・反論' },
  { value: 'causes', label: '因果・起因' },
  { value: 'timeline-next', label: '時系列の連続' },
  { value: 'legal-basis', label: '法的根拠' },
  { value: 'money-flow', label: '金銭の流れ' },
  { value: 'communication', label: '連絡・やり取り' },
  { value: 'hierarchy', label: '上位・下位（組織）' },
  { value: 'affiliated', label: '所属・提携' },
  { value: 'involves', label: '関与・当事者' },
  { value: 'relation', label: '一般関係' },
] as const;

export const GRAPH_EDGE_DIRECTION_CATALOG: readonly CatalogOption<GraphEdgeDirection>[] = [
  { value: 'directed', label: '片方向矢印（A → B）' },
  { value: 'bidirectional', label: '双方向矢印（A ↔ B）' },
  { value: 'undirected', label: '無方向線（A — B）' },
] as const;

export const GRAPH_EDGE_ANCHOR_MODE_CATALOG: readonly CatalogOption<GraphEdgeAnchorMode>[] = [
  { value: 'auto', label: '自動（1本目は中央・複数時は枠線整列）' },
  { value: 'border-port', label: '枠線ポート整列（平行表示向け）' },
  { value: 'center-clipped', label: 'ノード中央起点（放射表示向け）' },
] as const;

export const CONTEXT_CATEGORY_CATALOG: readonly CatalogOption<ContextCategory>[] = [
  { value: 'unset', label: '未設定' },
  { value: 'property-condition', label: '物件・現場の状況' },
  { value: 'contract-premise', label: '契約の前提条件' },
  { value: 'ongoing-state', label: '継続状態・管理状況' },
  { value: 'relationship-background', label: '当事者間の関係背景' },
  { value: 'other', label: 'その他' },
] as const;

export const CLAIM_SIDE_CATALOG: readonly CatalogOption<
  'self-claim' | 'opponent-allegation' | 'neutral'
>[] = [
  { value: 'self-claim', label: '当方の主張' },
  { value: 'opponent-allegation', label: '相手方の主張' },
  { value: 'neutral', label: '中立整理・共通争点' },
] as const;

export const CLAIM_ADMISSION_STATUS_CATALOG: readonly CatalogOption<
  'pending' | 'admitted' | 'denied' | 'unknown'
>[] = [
  { value: 'pending', label: '未認否' },
  { value: 'admitted', label: '認める' },
  { value: 'denied', label: '否認する' },
  { value: 'unknown', label: '不知' },
] as const;

export const TIME_PRECISION_CATALOG: readonly CatalogOption<
  'second' | 'minute' | 'date' | 'month' | 'year' | 'unknown'
>[] = [
  { value: 'date', label: '日単位（YYYY-MM-DD）' },
  { value: 'minute', label: '分単位（日時）' },
  { value: 'second', label: '秒単位（厳密日時）' },
  { value: 'month', label: '月単位（YYYY-MM）' },
  { value: 'year', label: '年単位（YYYY）' },
  { value: 'unknown', label: '時期不明（日付未確定）' },
] as const;

export const MODELESS_PLACEMENT_CATALOG: readonly CatalogOption<ModelessWindowPlacement>[] = [
  { value: 'canvas', label: 'キャンバス上に配置（ズーム連動）', shortLabel: 'キャンバス' },
  { value: 'viewport', label: '画面上に固定浮動', shortLabel: '画面固定' },
  { value: 'dock-left', label: '左端へドッキング', shortLabel: '左ドック' },
  { value: 'dock-right', label: '右端へドッキング', shortLabel: '右ドック' },
  { value: 'dock-bottom', label: '下端へドッキング', shortLabel: '下ドック' },
] as const;

export const EGOV_CACHE_KIND_CATALOG: readonly CatalogOption<
  'title-search' | 'keyword-search' | 'law-data' | 'law-revisions'
>[] = [
  { value: 'law-data', label: '法令本文・条文' },
  { value: 'title-search', label: '法令名検索' },
  { value: 'keyword-search', label: '条文キーワード検索' },
  { value: 'law-revisions', label: '改正履歴' },
] as const;

export const TIMELINE_DISPLAY_MODE_CATALOG: readonly CatalogOption<TimelineDisplayMode>[] = [
  {
    value: 'swimlane-gantt',
    label: 'スイムレーン＋期間バー図',
    shortLabel: 'スイムレーン図',
    description: '時間比例の横軸・期間バー・当事者別レーン・概要ミニマップ',
  },
  {
    value: 'vertical-split',
    label: '中央軸・左右対比タイムライン',
    shortLabel: '左右対比年表',
    description: '中央時間軸の左に当方・中立事実、右に相手方行為を対比表示',
  },
  {
    value: 'compact-list',
    label: 'コンパクト一覧',
    shortLabel: '一覧',
    description: 'テキスト中心の縦スクロール年表リスト',
  },
] as const;

export const TIMELINE_SWIMLANE_GROUP_BY_CATALOG: readonly CatalogOption<TimelineSwimlaneGroupBy>[] =
  [
    { value: 'actor', label: '当事者・人物別レーン', shortLabel: '人物別' },
    { value: 'kind', label: '記録種別レーン', shortLabel: '種別ごと' },
  ] as const;

export const ACTOR_DISPLAY_MODE_CATALOG: readonly CatalogOption<ActorGraphicalDisplayMode>[] = [
  {
    value: 'org-chart-svg',
    label: '組織図（直交・包含）',
    shortLabel: '組織図',
    description: '法人・部署の包含枠と直交線で指揮命令・所属階層を描画',
  },
  {
    value: 'sociogram-svg',
    label: '陣営ソシオグラム',
    shortLabel: '相関図',
    description: '当方・相手方・第三者陣営ごとの人物関係と接触頻度を曲線描画',
  },
  {
    value: 'ego-network-svg',
    label: '中心人物放射図',
    shortLabel: '中心放射図',
    description: '選択人物を中心に1次・2次関係者を同心円配置',
  },
  {
    value: 'heatmap-matrix',
    label: '相関ヒートマップ行列',
    shortLabel: 'ヒートマップ',
    description: '多人数でも一望できる関係強度濃淡マトリクス',
  },
] as const;

export const INTERACTIVE_CANVAS_WHEEL_BEHAVIOR_CATALOG: readonly CatalogOption<InteractiveCanvasWheelBehavior>[] =
  [
    {
      value: 'zoom',
      label: 'ホイールで拡大縮小（既定）',
      shortLabel: 'ホイール: 拡大縮小',
      description: 'カーソル直下を基準に拡大縮小（Shift+ホイールで横移動）',
    },
    {
      value: 'scroll-unless-modifier',
      label: 'ホイールでページスクロール優先',
      shortLabel: 'ホイール: スクロール',
      description: '通常ホイールはページ移動、Ctrl/Cmd+ホイールで拡大縮小',
    },
  ] as const;

export const TEMPORAL_EXPRESSION_KIND_CATALOG: readonly CatalogOption<TemporalExpressionKind>[] = [
  { value: 'day', label: '日単位（YYYY-MM-DD）', shortLabel: '日単位' },
  { value: 'minute', label: '分単位（日時）', shortLabel: '分単位' },
  { value: 'second', label: '秒単位（厳密日時）', shortLabel: '秒単位' },
  { value: 'month', label: '月単位（YYYY-MM）', shortLabel: '月単位' },
  { value: 'year', label: '年単位（YYYY）', shortLabel: '年単位' },
  {
    value: 'between',
    label: 'AとBの間（範囲指定）',
    shortLabel: 'AとBの間',
    description: '2つの記録または日時の間にあった出来事として範囲指定',
  },
  {
    value: 'after',
    label: 'Aより後（以降）',
    shortLabel: 'Aより後',
    description: '基準となる記録または日時より後',
  },
  {
    value: 'before',
    label: 'Bより前（以前）',
    shortLabel: 'Bより前',
    description: '基準となる記録または日時より前',
  },
  {
    value: 'around',
    label: 'Aと同時期（頃）',
    shortLabel: '同時期',
    description: '基準となる記録または日時とほぼ同時期',
  },
  { value: 'unknown', label: '時期・順序未指定', shortLabel: '未指定' },
] as const;

export const RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG: readonly CatalogOption<RelativeTemporalExpressionKind>[] =
  [
    { value: 'between', label: 'AとBの間（範囲指定）', shortLabel: 'AとBの間' },
    { value: 'after', label: 'Aより後（以降）', shortLabel: 'Aより後' },
    { value: 'before', label: 'Bより前（以前）', shortLabel: 'Bより前' },
    { value: 'around', label: 'Aと同時期（頃）', shortLabel: '同時期' },
  ] as const;

export const TEMPORAL_BOUND_KIND_CATALOG: readonly CatalogOption<TemporalBoundKind>[] = [
  { value: 'entity', label: '事案内の記録から選ぶ', shortLabel: '記録' },
  { value: 'date', label: '日時・暦日で指定', shortLabel: '日時' },
] as const;

export interface HumanFirstEntityLabelInput {
  readonly title: string;
  readonly kindLabel?: string | null;
  readonly fallbackLabel?: string;
}

export const WORKSPACE_PREF_STORAGE_KEYS = {
  SHOW_ACTOR_NODES_ON_MAP: 'shokoban.canvas.showActorNodesOnMap',
  DEFAULT_EDGE_ANCHOR_MODE: 'shokoban.canvas.defaultEdgeAnchorMode',
  HUD_DOCK_STATE: 'shokoban.canvas.hudDockState',
  TIMELINE_DISPLAY_MODE: 'shokoban.timeline.displayMode',
  TIMELINE_SWIMLANE_GROUP_BY: 'shokoban.timeline.swimlaneGroupBy',
  ACTOR_DISPLAY_MODE: 'shokoban.actor.displayMode',
  AI_COMPOSER_HEIGHT_PX: 'shokoban.ai.composerHeightPx',
} as const;

export interface WorkspaceFlowAndWindowPolicy {
  resolveEntryPageRoute(input: EntryPageRouteInput): Result<EntryPageRouteResolution>;
  resolveShellPresentationMode(
    input: ShellPresentationModeInput,
  ): Result<ShellPresentationModeResolution>;
  resolveOverviewPresentationMode(
    embeddedInUnifiedShell: boolean,
  ): Result<OverviewPresentationSpec>;
  listGlobalHeaderLeftMenus(): readonly GlobalHeaderLeftMenuSpec[];
  listMobileBottomTabs(): readonly MobileBottomTabSpec[];
  listNavigationDescriptors(): readonly WorkspaceNavDescriptor[];
  listUnifiedSidebarItems(): readonly UnifiedSidebarNavItem[];
  resolveUnifiedViewFromLegacyTarget(
    targetTab: WorkspaceTabKey,
    targetSubTab?: string | null,
  ): Result<UnifiedShellViewId>;
  buildUnifiedBreadcrumb(input: UnifiedBreadcrumbInput): Result<UnifiedBreadcrumbTrail>;
  resolveUnifiedShellInitialView(
    input: UnifiedShellInitialViewInput,
  ): Result<UnifiedShellInitialViewResolution>;
  listScreenWorkflowSpecs(): readonly ScreenWorkflowSpec[];
  getScreenWorkflowSpec(surface: AppSurfaceId): Result<ScreenWorkflowSpec>;
  resolveScreenFormDisclosure(input: ScreenFormDisclosureInput): Result<ScreenFormDisclosure>;
  resolveModeSettingsVisibility(input: ModeSettingsVisibilityInput): Result<ModeSettingsVisibility>;
  listUserScenarios(): readonly UserScenarioDescriptor[];
  recommendScenarios(metrics: CaseWorkflowMetrics): Result<readonly ScenarioRecommendation[]>;
  listNodeContextActions(
    context: GraphNodeKind | 'canvas-empty',
  ): Result<readonly NodeContextAction[]>;
  openModelessWindow(
    current: readonly ModelessWindowInstance[],
    request: OpenModelessWindowRequest,
    viewport: ViewportRect,
  ): Result<readonly ModelessWindowInstance[]>;
  openCanvasModelessWindow(
    current: readonly ModelessWindowInstance[],
    request: OpenModelessWindowRequest,
    viewport: ViewportRect,
    camera: CanvasCameraOffset,
    topSafePx?: number,
  ): Result<readonly ModelessWindowInstance[]>;
  focusModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
  ): Result<readonly ModelessWindowInstance[]>;
  moveModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
    nextX: number,
    nextY: number,
    viewport: ViewportRect,
  ): Result<readonly ModelessWindowInstance[]>;
  moveCanvasModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
    nextX: number,
    nextY: number,
  ): Result<readonly ModelessWindowInstance[]>;
  resizeModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
    nextWidth: number,
    nextHeight: number,
    viewport: ViewportRect,
  ): Result<readonly ModelessWindowInstance[]>;
  resizeCanvasModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
    nextWidth: number,
    nextHeight: number,
  ): Result<readonly ModelessWindowInstance[]>;
  toggleMinimizeModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
  ): Result<readonly ModelessWindowInstance[]>;
  toggleMaximizeModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
    viewport: ViewportRect,
  ): Result<readonly ModelessWindowInstance[]>;
  toggleMaximizeCanvasModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
  ): Result<readonly ModelessWindowInstance[]>;
  setModelessWindowPlacement(
    current: readonly ModelessWindowInstance[],
    windowId: string,
    nextPlacement: ModelessWindowPlacement,
    viewport: ViewportRect,
    camera?: CanvasCameraOffset,
  ): Result<readonly ModelessWindowInstance[]>;
  resizeDockedModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
    nextDockSizePx: number,
    viewport: ViewportRect,
  ): Result<readonly ModelessWindowInstance[]>;
  closeModelessWindow(
    current: readonly ModelessWindowInstance[],
    windowId: string,
  ): Result<readonly ModelessWindowInstance[]>;
  resolveCanvasSurfaceVisibility(input: {
    readonly selectedNodeId: string | null;
    readonly activeDrawer: CanvasDrawerMode;
  }): Result<CanvasSurfaceVisibility>;
  resolveCanvasInteractionPolicy(
    perspective: CanvasPerspectiveMode,
  ): Result<CanvasInteractionPolicy>;
  computeDraggedNodePosition(input: NodeDragDeltaInput): Result<NodeDragPositionResult>;
  zoomCanvasCamera(input: CanvasZoomInput): Result<CanvasCameraState>;
  computeFitBoundsCamera(input: CanvasFitBoundsInput): Result<CanvasCameraState>;
  evaluateCanvasWheelRouting(input: CanvasWheelRoutingInput): Result<CanvasWheelRoutingDecision>;
  evaluateInteractiveViewportWheel(
    input: InteractiveViewportWheelInput,
  ): Result<InteractiveViewportWheelDecision>;
  computeMaximizedModelessBounds(
    viewport: ViewportRect,
    insets?: MaximizedViewportInsets,
  ): Result<ModelessWindowBounds>;
  resolveCanvasSvgThemeTokens(isDarkMode: boolean): CanvasSvgThemeTokens;
  resolvePerspectiveSvgThemeTokens(isDarkMode: boolean): ResolvedPerspectiveSvgThemeTokens;
  /** REQ-174: 人間向け「タイトル最優先・ID 控えめ」表示ラベルを統一整形する（先頭 ID 付加禁止） */
  formatHumanFirstEntityLabel?(input: HumanFirstEntityLabelInput): string;
  listToolbarButtonGroups(): readonly ToolbarButtonGroupSpec[];
  resolveInitialCanvasHudDockState(): CanvasHudDockState;
  setCanvasHudMenuDock(
    current: CanvasHudDockState,
    menuId: CanvasFloatingMenuId,
    mode: CanvasMenuDockMode,
  ): Result<CanvasHudDockState>;
  toggleCanvasHudMenuDock(
    current: CanvasHudDockState,
    menuId: CanvasFloatingMenuId,
  ): Result<CanvasHudDockState>;
  computeCanvasHudTopSafePx(dockState: CanvasHudDockState): Result<number>;
  evaluateActionPreconditions(input: ActionPreconditionInput): Result<ActionPreconditionResult>;
  /** REQ-185: 誤画面モーダレス表示根治のための配置＆生成元シート決定論解決（不正入力は INVALID_INPUT） */
  resolveModelessWindowLaunchPlacement(
    input: ModelessLaunchPlacementInput,
  ): Result<ModelessLaunchPlacementResolution>;
  /** REQ-195: ポータルポップオーバーの画面内 4 辺収容・上下自動反転・左右クランプ・最大高算出（不正入力は INVALID_INPUT） */
  computeAnchoredPopoverLayout(input: AnchoredPopoverLayoutInput): Result<AnchoredPopoverLayout>;
}
