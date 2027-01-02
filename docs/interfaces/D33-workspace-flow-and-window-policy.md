# IF定義書: D-33 WorkspaceFlowAndWindowPolicy (Rev.19)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-33`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-config`
- **目標契約ファイル**: `src/domain/config/workspaceFlowAndWindowPolicy.contract.ts`
- **選択理由**: 証拠番（ShokoBan）のアプリ全体におけるトップ画面/ゲート/統合シェル判定、**厳密 3 層空間シェル 9 段階単調増加 z-index レイヤー体系（最背面 `canvasBackLayer: 10` < 中間層 `canvasMiddleHud: 20 < canvasMiddlePanel: 25 < canvasMiddlePopover: 28` < 最前面 `foregroundSidebar: 35 < foregroundMessageDock: 38 < foregroundGlobalNav: 40 < foregroundGlobalPopover: 45 < foregroundModal: 50`）**、ポータル描画ポップオーバー（`U-18`）の 4 辺ビューポート収容・上下自動反転（Flip）・左右クランプ（Clamp）・最大高/最大幅算出（`computeAnchoredPopoverLayout`・Rev.19）、全 **28 種**モーダレスウィンドウの **4 配置切替（`canvas` ⇄ `viewport` ⇄ `dock-left`/`dock-right`/`dock-bottom` ⇄ `maximized`）＆同時 6 窓上限**＆誤画面表示根治（`originSheetId`・`resolveModelessWindowLaunchPlacement`）＆最大化寸法算出、ノード上アイコン起動のキャンバス上コンパクト窓（右端常設インスペクタ廃止）、全グラフィカルキャンバスシート共通操作部品 `U-14` 向けのカメラ計算・全体表示フィット算出（`computeFitBoundsCamera`）・ズーム範囲統一（`0.2..3.0`）・マウスホイールルーティング（`evaluateCanvasWheelRouting` / `evaluateInteractiveViewportWheel`）、ライト/ダーク対応 SVG テーマトークン（`CanvasSvgThemeTokens` ＆ `PerspectiveSvgThemeTokens` / `ResolvedPerspectiveSvgThemeTokens`）、人間向け「タイトル最優先・ID 控えめ」表示ヘルパー（`formatHumanFirstEntityLabel`）、およびハードコーディング根絶のための単一正本 UI カタログ群（**17 カタログ**＋7 ストレージキー定数）を React/DOM から分離して純粋関数として検証するため。
- **責務の要約**:
  1. トップレベルページ遷移・シェル表示モード・製品概要表示形態・グローバルヘッダー左寄せ 6 項目・モバイル下部タブバー・4 スコープ 22 画面フラット左サイドバー IA・ブレッドクラム・段階的開示・運用モード別設定可視性を決定論的に解決する。
  2. 全 11 種 `GraphNodeKind`（`'context'` 追加）および空キャンバス起点のコンテキストアクション、ならびに全 **28 種** `ModelessWindowKind` のライフサイクル・**4 配置モード遷移（`setModelessWindowPlacement` / `resizeDockedModelessWindow`）**・**誤画面モーダレス防止の起動配置＋生成元シート解決（`resolveModelessWindowLaunchPlacement`・`originSheetId`・`REQ-185`）**・動的ビューポート最大化寸法（`computeMaximizedModelessBounds(viewport, insets)`）・**ポータルポップオーバー安全配置算出（`computeAnchoredPopoverLayout`・`REQ-195`）** を計算する。
  3. **厳密 3 層空間シェル 9 段階単調増加 z-index 体系（`WORKSPACE_LAYER_Z_INDEX`・`MODELESS_BASE_Z_INDEX = 25`・`UNIFIED_SHELL_LAYOUT`［`sheetTabBarHeightPx: 44`, `messageDockMaxHeightPx: 108`］・`REQ-154`, `REQ-182`）**、常設右端インスペクタ廃止（`showNodeInspector: false` 固定・`REQ-147`）、ライト/ダーク対応 SVG テーマトークン（`resolveCanvasSvgThemeTokens`・`resolvePerspectiveSvgThemeTokens`）、人間向け「タイトル最優先・ID 控えめ」表示ラベル整形（`formatHumanFirstEntityLabel`）、および正本カタログ群（全 **17** カタログ＋7 ストレージキー）を提供する。
  4. 全グラフィカルキャンバスシート共通のキャンバス操作ポリシー・ズーム/ドラッグ座標計算（`0.2..3.0`）・全体表示フィットカメラ算出（`computeFitBoundsCamera`）・マウスホイールルーティング（`evaluateCanvasWheelRouting` / `evaluateInteractiveViewportWheel`）・固定 HUD 収納状態・全 10 種実行前ガード判定を決定論的に返す。
- **非責務 (Non-Responsibilities)**:
  - React コンポーネントの描画・URL `window.history` 操作・ポインターイベント捕捉・DOM サイズ取得（`src/App.tsx`, `src/components/**` の責務）
  - ノード群の 4 視点座標レイアウト・複数エッジ平行経路ジオメトリ・3 目的特化ビューモデル投影（`D-34` の責務）
  - 暗号化・IndexedDB/Firestore 永続化・エンティティの CRUD 実行（`O-01〜O-07` および Store スライスの責務）
  - ライブ仮名 5 大漏洩ガード判定（`D-20` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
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
  | 'entity-full-editor'
  | 'edge-editor'
  | 'actor-editor'
  | 'node-connections'
  | 'node-detail'
  | 'deadline-quick-record'
  | 'actor-quick-register'
  | 'agreement-quick-register'
  | 'transaction-quick-record'
  | 'org-relation-record'
  | 'doc-quick-create'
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

export type OverviewPresentationMode =
  | 'standalone-landing-page'
  | 'embedded-guide-document';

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
  // 既存参照互換エイリアス（すべて上記 9 段階へ厳密写像）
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

// Rev.14〜Rev.17 追加型・カタログ定数（完全定義は workspaceFlowAndWindowPolicy.contract.ts が正本）:
//   - CanvasContentBounds / CanvasFitBoundsInsets / CanvasFitBoundsInput (Rev.16 / REQ-164, REQ-165)
//   - InteractiveCanvasWheelBehavior ('zoom' | 'scroll-unless-modifier') (Rev.16 / REQ-164)
//   - InteractiveViewportWheelInput / InteractiveViewportWheelDecision (Rev.16 / REQ-164)
//   - CanvasWheelRoutingInput / CanvasWheelRoutingDecision (Rev.15 / REQ-157)
//   - TimelineDisplayMode ('swimlane-gantt' | 'vertical-split' | 'compact-list') (Rev.15 / REQ-158)
//   - TimelineSwimlaneGroupBy ('actor' | 'kind') (Rev.15 / REQ-158)
//   - ActorGraphicalDisplayMode ('org-chart-svg' | 'sociogram-svg' | 'ego-network-svg' | 'heatmap-matrix') (Rev.15 / REQ-159)
//   - CanvasSvgThemeTokens / PerspectiveSvgThemeTokens (+6 任意 uncertainty* トークン) / ResolvedPerspectiveSvgThemeTokens (Rev.17 / REQ-172)
//   - HumanFirstEntityLabelInput (Rev.17 / REQ-174)
//   - CatalogOption<T>
//   - GRAPH_NODE_KIND_CATALOG (11種) / GRAPH_EDGE_KIND_CATALOG (12種)
//   - GRAPH_EDGE_DIRECTION_CATALOG (3種) / GRAPH_EDGE_ANCHOR_MODE_CATALOG (3種)
//   - CONTEXT_CATEGORY_CATALOG (6種) / CLAIM_SIDE_CATALOG (3種)
//   - CLAIM_ADMISSION_STATUS_CATALOG (4種) / TIME_PRECISION_CATALOG (6種)
//   - MODELESS_PLACEMENT_CATALOG (5種) / EGOV_CACHE_KIND_CATALOG (4種)
//   - TIMELINE_DISPLAY_MODE_CATALOG (3種) / TIMELINE_SWIMLANE_GROUP_BY_CATALOG (2種)
//   - ACTOR_DISPLAY_MODE_CATALOG (4種) / INTERACTIVE_CANVAS_WHEEL_BEHAVIOR_CATALOG (2種)
//   - TEMPORAL_EXPRESSION_KIND_CATALOG (10種) / RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG (4種) / TEMPORAL_BOUND_KIND_CATALOG (2種) (Rev.17 / REQ-170, REQ-173)
//   - WORKSPACE_PREF_STORAGE_KEYS (7キー: +TIMELINE_DISPLAY_MODE, +TIMELINE_SWIMLANE_GROUP_BY, +ACTOR_DISPLAY_MODE, +AI_COMPOSER_HEIGHT_PX)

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
```
- **入力 (Inputs)**: トップページ遷移入力、画面識別子（`AppSurfaceId`）、サブビュー識別子・既存件数・ユーザー開閉意図、運用モードおよび設定済クラウド数、事案メトリクス、ノード種別（全 11 種または `'canvas-empty'`）、現在のモーダレスウィンドウ配列、開閉/移動/リサイズ/配置切替/ドック幅変更/最小化/最大化リクエスト、ビューポート寸法・インセット（`MaximizedViewportInsets`）、ポータルポップオーバー配置入力（`AnchoredPopoverLayoutInput`）、無限キャンバスカメラ（`CanvasCameraOffset`・ズーム入力 `CanvasZoomInput`・全体表示フィット入力 `CanvasFitBoundsInput`・ホイールルーティング入力 `CanvasWheelRoutingInput` / `InteractiveViewportWheelInput`・任意 `topSafePx`）、選択ノード ID およびドロワー状態、キャンバス視点モード（`CanvasPerspectiveMode`）、ノードドラッグ差分入力（`NodeDragDeltaInput`）、ダークモードフラグ（`isDarkMode`）、キャンバス固定メニュー収納状態（`CanvasHudDockState`・`CanvasFloatingMenuId`・`CanvasMenuDockMode`）、実行前ガード入力（`ActionPreconditionInput`）。
- **出力 (Outputs)**: トップページ解決結果、シェル表示モード解決結果（`resolveShellPresentationMode`）、製品概要表示形態解決結果（`resolveOverviewPresentationMode`）、グローバルヘッダー左寄せ 6 項目定義（`listGlobalHeaderLeftMenus`）、モバイル下部 5 タブ定義（`listMobileBottomTabs`）、4 タブナビゲーション責務一覧、単一統合シェル左階層サイドバー 4 スコープ 22 項目定義（`listUnifiedSidebarItems`）、旧ターゲット→新 22 ビュー互換解決結果（`resolveUnifiedViewFromLegacyTarget`）、階層ブレッドクラム（`buildUnifiedBreadcrumb`）、単一統合シェル初回ビュー解決結果（`resolveUnifiedShellInitialView`）、全 7 サーフェスワークフローブループリント、画面別フォーム段階的開示状態、運用モード別設定可視状態、利用者シナリオ一覧、状況別推奨シナリオ、ノード起点コンテキストアクション一覧、更新後モーダレスウィンドウ配列（`canvas` / `viewport` / `dock-*` / `maximized` の 4 配置モード切替・リサイズ・ドック幅調整対応）、ポータルポップオーバー安全配置結果（`AnchoredPopoverLayout`：`left`/`top`/`maxWidth`/`maxHeight`/`resolvedPlacement`/`flippedVertically`）、ノードキャンバス可視状態、キャンバス操作ポリシー、ズーム・スクロール補正および負座標許可対応済みノードドラッグ座標、カーソル起点ズーム後カメラ状態および全体表示フィットカメラ状態（`CanvasCameraState`）、マウスホイールルーティング判定（`CanvasWheelRoutingDecision` / `InteractiveViewportWheelDecision`）、ライト/ダーク対応 SVG テーマトークン（`CanvasSvgThemeTokens` / `ResolvedPerspectiveSvgThemeTokens`：存在可能範囲 6 トークン含む全項目必須）、人間向けタイトル最優先ラベル文字列（`formatHumanFirstEntityLabel`）、全 17 種正本カタログ定数（日時表現 3 カタログ含む）、全 9 種コントロール視覚分類仕様一覧、キャンバス固定メニュー収納状態および動的キャンバス上部安全余白（px）、実行前ガード判定結果（`ActionPreconditionResult`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`:
    - `resolveEntryPageRoute`: 非オブジェクト（`field: 'input'`）、`requestedPage` が規定 3 値以外（`field: 'requestedPage'`）、`hasExistingVault` / `isUnlocked` が boolean 以外（該当 `field`）、`explicitStayOnLanding` が `undefined` でも boolean でもない（`field: 'explicitStayOnLanding'`）。
    - `resolveShellPresentationMode`: 非オブジェクト（`field: 'input'`）、`requestedPage` が規定 3 値以外（`field: 'requestedPage'`）、`hasExistingVault` / `isUnlocked` が boolean 以外（該当 `field`）、`explicitStayOnLanding` / `requestedGuestShare` が `undefined` でも boolean でもない（該当 `field`）。
    - `resolveOverviewPresentationMode`: `embeddedInUnifiedShell` が boolean 以外（`field: 'embeddedInUnifiedShell'`）。
    - `getScreenWorkflowSpec` / `resolveScreenFormDisclosure`: `surface` が規定 7 種 `AppSurfaceId` 以外（`field: 'surface'`）、非オブジェクト（`field: 'input'`）、`subViewId` が対象 `surface` の規定 `subViews` に存在しない（`field: 'subViewId'`）、`existingRecordCount` が負数または非整数（`field: 'existingRecordCount'`）、`userRequestedOpen` が boolean でない（`field: 'userRequestedOpen'`）。
    - `resolveModeSettingsVisibility`: 非オブジェクト（`field: 'input'`）、`operationMode` が規定 4 種 `OperationMode` 以外（`field: 'operationMode'`）、`configuredCloudProviderCount` が負数または非整数（`field: 'configuredCloudProviderCount'`）。
    - `recommendScenarios`: `metrics` が非オブジェクト、または負数・非整数・非有限数値を含む（該当 `field`）。
    - `listNodeContextActions`: `context` が規定 11 種 `GraphNodeKind` および `'canvas-empty'` 以外（`field: 'context'`）。
    - モーダレス操作群: `viewport` の `width <= 0` / `height <= 0` / 非有限数値（`field: 'viewport'`）、`camera` が非オブジェクトまたは `panX` / `panY` が非有限数値または `scale` 指定時に正の有限数値でない（`field: 'camera'`）、`openCanvasModelessWindow` の `topSafePx` が指定時に正の有限数値でない（`field: 'topSafePx'`）、`request.id` / `request.dedupeKey` / `request.title` が空または空白のみ（該当 `field`）、`request.kind` が規定 28 種 `ModelessWindowKind` 以外（`field: 'kind'`）、`request.placement` / `nextPlacement` が規定 5 値 `ModelessWindowPlacement` 以外（`field: 'placement'`）、`preferredWidth` / `preferredHeight` / `dockSizePx` / `nextDockSizePx` が指定時に正の有限数値でない（該当 `field`）、異 `dedupeKey` での `request.id` 衝突（`field: 'id'`）、空/空白のみ `windowId`（`field: 'windowId'`）、非有限 `nextX` / `nextY`（`field: 'position'`）、リサイズ時の `nextWidth` / `nextHeight` が正の有限数値でない（`field: 'size'`）、`insets` の各値が指定時に負数・非有限（`field: 'insets'`）。
    - `resolveCanvasSurfaceVisibility`: `selectedNodeId` が `null` でも文字列でもない（`field: 'selectedNodeId'`）、または `activeDrawer` が規定 4 値（`'none' | 'node-list' | 'audit' | 'checklist-ai'`）以外（`field: 'activeDrawer'`）。
    - `resolveCanvasInteractionPolicy`: `perspective` が規定 4 値（`'relation' | 'timeline' | 'actor' | 'claims'`）以外（`field: 'perspective'`）。
    - `computeDraggedNodePosition`: 非オブジェクト（`field: 'input'`）、各座標・スクロール値に非有限数値（`NaN` / `Infinity` / 数値以外）を含む場合（該当 `field`）、`minMarginPx` が指定時に負数・非有限数値の場合（`field: 'minMarginPx'`）、`allowNegativeCoords` が指定時に boolean でない場合（`field: 'allowNegativeCoords'`）、`canvasScale` が指定時に正の有限数値でない場合（`field: 'canvasScale'`）。
    - `zoomCanvasCamera`: 非オブジェクト（`field: 'input'`）、`camera` が非オブジェクトまたは `panX` / `panY` 非有限または `scale` 指定時に正の有限数値でない（`field: 'camera'`）、`nextScale` が正の有限数値でない（`field: 'nextScale'`）、`anchorClientX` / `anchorClientY` が非有限数値（`field: 'anchor'`）。
    - `computeFitBoundsCamera`: 非オブジェクト（`field: 'input'`）、`contentBounds` が非オブジェクトまたは `minX`/`minY` 非有限または `width`/`height` 非正/非有限（`field: 'contentBounds'`）、`viewport` が非オブジェクトまたは `width`/`height` 非正/非有限（`field: 'viewport'`）、`paddingPx` が指定時に負数・非有限（`field: 'paddingPx'`）、`insets` が指定時に非オブジェクトまたは各辺が負数・非有限（`field: 'insets'`）、`minScale`/`maxScale` が指定時に非正・非有限（該当 `field`）、`minScale > maxScale` またはクランプ後 `lowerBound > upperBound`（`field: 'scaleRange'`）。
    - `evaluateCanvasWheelRouting`: 非オブジェクト（`field: 'input'`）、`perspective` が規定 4 値（`'relation' | 'timeline' | 'actor' | 'claims'`）以外（`field: 'perspective'`）、`deltaY` が有限数値でない（`field: 'deltaY'`）、`isInsideModelessWindow` / `isInsideScrollableChild` / `isInsideOverlayOrHud` が boolean でない（該当 `field`）。
    - `evaluateInteractiveViewportWheel`: 非オブジェクト（`field: 'input'`）、`wheelBehavior` が規定 2 値（`'zoom' | 'scroll-unless-modifier'`）以外（`field: 'wheelBehavior'`）、`deltaX` / `deltaY` が有限数値でない（該当 `field`）、`ctrlOrMetaKey` / `shiftKey` / `isInsideModelessWindow` / `isInsideScrollableChild` / `isInsideOverlayOrHud` が boolean でない（該当 `field`）。
    - `setCanvasHudMenuDock` / `toggleCanvasHudMenuDock` / `computeCanvasHudTopSafePx`: `current` / `dockState` が非オブジェクトまたは `toolbar` / `filter` が `'docked' | 'floating'` 以外（`field: 'dockState'`）、`menuId` が `'toolbar' | 'filter'` 以外（`field: 'menuId'`）、`mode` が `'docked' | 'floating'` 以外（`field: 'mode'`）。
    - `evaluateActionPreconditions`: 非オブジェクトまたは未知の `action`（`field: 'action'`）、各バリアントの数値項目（`draftTextLength`, `instructionLength`, `sourceTextLength`, `selectedAttachmentCount`, `totalAttachmentBytes`, `targetEvidenceCount`, `availableNodeCount`）が負数または非整数（該当 `field`）、`maxAttachmentBytes` が正の整数でない（`field: 'maxAttachmentBytes'`）、列挙項目（`sourceKind`, `deliveryMode`, `operationMode`, `attachmentSelectionKind`）が規定外（該当 `field`）、`passwordProtectedEvidenceIds` / `connectedProviders` が配列でないまたは非文字列要素を含む（該当 `field`）、必須 boolean/string 項目が型不正（該当 `field`）。
    - `resolveUnifiedViewFromLegacyTarget`: `targetTab` が規定 4 タブ以外（`field: 'targetTab'`）、または `targetSubTab` が `undefined`/`null`/文字列以外（`field: 'targetSubTab'`）。
    - `buildUnifiedBreadcrumb`: 非オブジェクト（`field: 'input'`）、`viewId` が規定 22 種 `UnifiedShellViewId` 以外（`field: 'viewId'`）、`isVaultUnlocked` が boolean 以外（`field: 'isVaultUnlocked'`）、`activeCaseTitle` / `subViewLabel` が `undefined`/`null`/文字列以外。
    - `resolveUnifiedShellInitialView`: 非オブジェクト（`field: 'input'`）、`requestedPage` が規定 3 値以外、`hasExistingVault` / `isUnlocked` が boolean 以外、`explicitStayOnLanding` が `undefined`/boolean 以外、`lastUnlockedViewId` が指定時に規定 22 種以外（`field: 'lastUnlockedViewId'`）。
    - `resolveModelessWindowLaunchPlacement`: 非オブジェクト（`field: 'input'`）、`isPageTabActive` / `launchedFromWorkbenchWindow` が boolean 以外（該当 `field`）、`requestedPlacement` が指定時に規定 5 値 `ModelessWindowPlacement` 以外（`field: 'requestedPlacement'`）、`activeSheetKind` が `null` でも規定 12 種 `WorkspaceSheetKind` でもない（`field: 'activeSheetKind'`）、`activeSheetId` が `null` でも文字列でもない（`field: 'activeSheetId'`）。
    - `computeAnchoredPopoverLayout`: 非オブジェクト（`field: 'input'`）、`triggerRect` が非オブジェクトまたは `left`/`top` 非有限・`width`/`height` が負数または非有限（`field: 'triggerRect'`）、`popoverSize` が非オブジェクトまたは `width`/`height` が非正または非有限（`field: 'popoverSize'`）、`viewport` が非オブジェクトまたは `width`/`height` が非正または非有限（`field: 'viewport'`）、`preferredPlacement` が規定 4 値（`'bottom-start' | 'bottom-end' | 'top-start' | 'top-end'`）以外（`field: 'preferredPlacement'`）、`marginPx` / `gapPx` が指定時に負数または非有限（該当 `field`）、`maxHeightRatio` が指定時に非有限または `<= 0` または `> 1`（`field: 'maxHeightRatio'`）。
  - `NOT_FOUND`:
    - `focusModelessWindow` / `moveModelessWindow` / `moveCanvasModelessWindow` / `resizeModelessWindow` / `resizeCanvasModelessWindow` / `toggleMinimizeModelessWindow` / `toggleMaximizeModelessWindow` / `toggleMaximizeCanvasModelessWindow` / `setModelessWindowPlacement` / `resizeDockedModelessWindow` / `closeModelessWindow` に空でないが存在しない `windowId` を指定した場合（`field: 'windowId'`）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ルーター層（`src/App.tsx`）が URL パス（`/`・`/app`・`/help`）および IndexedDB 金庫ヘッダー存在・解錠セッションを検出し、`resolveEntryPageRoute` の結果に従って画面遷移および `window.history.replaceState` を行うこと（URL に事案名・PII を含めないこと）。
- UI 層が `window.innerWidth` / `window.innerHeight` を計測して `ViewportRect` を渡し、キャンバス上配置（`placement === 'canvas'`）時は `openCanvasModelessWindow` / `moveCanvasModelessWindow` / `resizeCanvasModelessWindow` を、ビューポート固定浮動またはドッキング（`placement === 'viewport' | 'dock-*'`）時は `openModelessWindow` / `moveModelessWindow` / `resizeModelessWindow` / `resizeDockedModelessWindow` を、配置モード切替時は `setModelessWindowPlacement` を呼び出すこと。
- UI 層は `WORKSPACE_LAYER_Z_INDEX` の **厳密 3 層空間シェル 9 段階単調増加階層順序（`canvasBackLayer(10) < canvasMiddleHud(20) < canvasMiddlePanel(25) < canvasMiddlePopover(28) < foregroundSidebar(35) < foregroundMessageDock(38) < foregroundGlobalNav(40) < foregroundGlobalPopover(45) < foregroundModal(50)`）** を厳守すること（`REQ-154`, `REQ-182`）：
  - **最背面レイヤー（`canvasBackLayer: 10`）**: フルビューポートキャンバスおよび生成元 `relation-map` シート限定 `placement === 'canvas'` のモーダレス窓を収容する。
  - **中間レイヤー（`20..28`）**: 上部 1 行 `UiCommandBar`・下部 `UiSheetTabBar`・右下ミニ操作群を `canvasMiddleHud(20)`、画面固定/ドッキング/最大化モーダレス窓・補助ドロワー・右 AI 相談ドロワーを `canvasMiddlePanel(25)`、コマンドバー/絞り込み/シート追加ポップオーバーを `canvasMiddlePopover(28)` に配置し、最前面 3 要素を一切覆わない。
  - **最前面レイヤー（`35..50`）**: 左サイドメニューを `foregroundSidebar(35)`、サイドバー開閉追従型 `UiGlobalMessageDock` を `foregroundMessageDock(38)`、上部 52px グローバルメニューを `foregroundGlobalNav(40)`、グローバルメニュー内ドロップダウンおよびモバイルドロワーを `foregroundGlobalPopover(45)`、最優先確認/完全消去/一時目隠しモーダルを `foregroundModal(50)` に配置する。
  - 重要 CSS スタッキング制約（`REQ-129`, `REQ-154`, `REQ-182`）：ヘッダー祖先要素へ `overflow-hidden` や不要な `isolation: isolate` / `transform` によるスタッキングトラップを作らないこと。また `placement === 'canvas'` の窓は生成元 `originSheetId` の `relation-map` 表示中のみキャンバスへ描画し、他シート・ページタブ・作業台窓内から起動した窓は `resolveModelessWindowLaunchPlacement` に従い `placement: 'viewport'`（`25`）として現在表示画面上へ即座に描画する。
- 固定メニュー収納・展開状態の永続化（`localStorage` 読み書き）および収納時の小型アイコン描画・展開時のフローティングバー描画は UI コンテキスト層（`ModelessWindowContext` / `AppShell` / `NodeGraphView`）が担い、純粋部品 `D-33` 内へブラウザ I/O を混入させないこと。
- モーダレスウィンドウ描画層（`ModelessWindowFrame` および内部の専門作業台ビュー群）は CSS コンテナクエリ（`@container`）により、ウィンドウ自体の実幅に応じた単一カラム／多カラム切替を行うこと（1440px ビューポート幅に反応する `md:` / `lg:` / `xl:` グリッドを狭いモーダレス窓内で誤発火させないこと）。
- ノードキャンバス UI 層（`NodeGraphView`）およびグラフィカル図 UI 層（`U-07`, `U-08`）は共通純粋操作部品 **`U-14`（`UnifiedInteractiveCanvasViewport`）** を通じて `transform-origin: 0 0` で `translate3d(panX, panY, 0) scale(scale)` を適用し、空き領域左ドラッグ（埋め込み図および手のひらモード時は全面左ドラッグ）・中ドラッグ・`Space + 左ドラッグ`・右ドラッグ互換（`button === 2`・`contextmenu` 抑止）・タッチ 1 本指パン＆2 本指ピンチズームで移動・拡大縮小し、ホイール・ボタンズーム時は要素ローカル座標基準で `zoomCanvasCamera`、全体表示時は `computeFitBoundsCamera` を呼び出すこと。関係マップ上のノード・ウィンドウ左ドラッグ移動は `computeDraggedNodePosition`（`canvasScale` 補正付き）で行うこと。
- モーダレスウィンドウ内で入力された実データの暗号化・永続化は、各ドメインスライス（`useVault()`）経由で実行すること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
1. **3 ページ遷移・自動リダイレクトの不変条件**:
   - `requestedPage === 'help'` の場合、未作成・解錠待ち・解錠済のいずれでも `activePage: 'help', redirected: false` を返し、`returnToPage` は `(hasExistingVault || isUnlocked) ? 'app' : 'landing'` とする。
   - `requestedPage === 'landing'` かつ `(hasExistingVault || isUnlocked)` かつ `!explicitStayOnLanding` の場合、`activePage: 'app', redirected: true` へリダイレクトし、`gateMode` は `isUnlocked ? 'workspace' : 'unlock-only'` とする。
   - `requestedPage === 'landing'` かつ未利用（`!hasExistingVault && !isUnlocked`）または `explicitStayOnLanding === true` の場合、`activePage: 'landing', redirected: false` を返す。
   - `requestedPage === 'app'` の場合、`activePage: 'app', redirected: false` を返し、`gateMode` は `isUnlocked ? 'workspace' : (hasExistingVault ? 'unlock-only' : 'create-only')` とする。
2. **4 タブナビゲーション責務の完全性・主操作エリア規定**:
   - `listNavigationDescriptors()` は全 4 タブ（`graph`, `payments`, `output`, `settings`）を重複なく返し、正確に 1 件のみ `isPrimaryWorkspace: true`（`tab: 'graph'`・`group: 'organize'`）とする。
3. **全 7 サーフェスワークフローブループリントの完全性・サブビュー分割規範**:
   - `listScreenWorkflowSpecs()` は全 7 サーフェス（`landing`, `vault-gate`, `help`, `graph`, `payments`, `output`, `settings`）を重複なく網羅し、各サーフェスは 1 件以上の `subViews`、1 件以上の `alwaysVisibleItems`、1 件以上の `onDemandItems` を必ず持つ。
   - 各サーフェスの `subViews`（`id` と `defaultExpandedCreationForm`）および `contextualModelessKinds` は以下の決定論テーブルに従う：
     - `landing`: `subViews = [overview(never)]` / `contextualModelessKinds = []`
     - `vault-gate`: `subViews = [unlock(never), create(when-empty), recover(when-empty)]` / `contextualModelessKinds = []`
     - `help`: `subViews = [guide(never), tech-spec(never), self-host(never), disclaimer(never)]` / `contextualModelessKinds = []`
     - `graph`: `subViews = [relation(never), timeline(never), actor(never), claims(never)]` / `contextualModelessKinds = [全28種]`
     - `payments`: `subViews = [ledger(never), contracts(never), bank-import(never)]` / `contextualModelessKinds = ['agreement-quick-register', 'transaction-quick-record']`
     - `output`: `subViews = [certified(never), e-certified(never), package(never), share(never), hearing(never)]` / `contextualModelessKinds = ['doc-quick-create']`
     - `settings`: `subViews = [sync(never), global-master(never), ai-pseudo(never), security-trash(never)]` / `contextualModelessKinds = []`
   - 全サーフェスの表示文言・説明文字列には不適切な「本体」表現を含めず、「ワークスペース」「記録データ」「証拠番」等の明確な表現を用いる。
4. **全画面段階的開示（Progressive Disclosure）の不変条件**:
   - `resolveScreenFormDisclosure(input)` は常に `showAdvancedDisclosure: false` を返す。
   - `surface === 'graph'` では常に `showInlineForm: false` および `preferModelessLaunch: true` を返す。
   - `subView.defaultExpandedCreationForm === 'never'` では `showInlineForm === userRequestedOpen`、`when-empty` では `showInlineForm === (userRequestedOpen || existingRecordCount === 0)`。
   - `showEmptyStateCta === (existingRecordCount === 0)`、`preferModelessLaunch === (contextualModelessKinds.length > 0)`。
5. **運用モード別設定可視性の不変条件**:
   - `showLocalBackup` は全 4 モードで常に `true`。
   - `mode-a-local`: `showByoCloudProviders: false`, `showByoFirebaseConfig: false`, `showOwnerFirebaseAuth: false`, `showCloudSyncActions: false`, `showCaseCloudOverride: false`。
   - `mode-b-byo-cloud`: `showByoCloudProviders: true`, `showByoFirebaseConfig: false`, `showOwnerFirebaseAuth: false`, `showCloudSyncActions: configuredCloudProviderCount > 0`, `showCaseCloudOverride: configuredCloudProviderCount >= 2`。
   - `mode-c1-byo-firebase`: `showByoCloudProviders: true`, `showByoFirebaseConfig: true`, `showOwnerFirebaseAuth: false`, `showCloudSyncActions: true`, `showCaseCloudOverride: configuredCloudProviderCount >= 2`。
   - `mode-c2-owner-firebase`: `showByoCloudProviders: false`, `showByoFirebaseConfig: false`, `showOwnerFirebaseAuth: true`, `showCloudSyncActions: true`, `showCaseCloudOverride: false`。
6. **シナリオ網羅と状況別推奨の決定論性**:
   - `listUserScenarios()` は全 8 シナリオを重複なく網羅し、以下の決定論マップに従う（すべて有効 4 タブ `graph | payments | output | settings` に属する）：
     - `intake-first-case` → `targetTab: 'graph'`, `targetSubTab: 'relation'`, `quickModelessKind: 'event-quick-record'`
     - `build-claims-and-proof` → `targetTab: 'graph'`, `targetSubTab: 'claims'`, `quickModelessKind: 'claim-editor'`
     - `collect-originals-and-chat` → `targetTab: 'graph'`, `targetSubTab: 'relation'`, `quickModelessKind: 'evidence-quick-ingest'`
     - `organize-timeline-and-actors` → `targetTab: 'graph'`, `targetSubTab: 'timeline'`, `quickModelessKind: 'event-quick-record'`
     - `reconcile-money-and-damages` → `targetTab: 'payments'`, `targetSubTab: 'ledger'`, `quickModelessKind: 'transaction-quick-record'`
     - `research-law-and-ai-audit` → `targetTab: 'graph'`, `targetSubTab: 'claims'`, `quickModelessKind: 'law-research'`
     - `prepare-submission-and-share` → `targetTab: 'output'`, `targetSubTab: 'package'`, `quickModelessKind: null`
     - `manage-vault-and-sync` → `targetTab: 'settings'`, `targetSubTab: 'sync'`, `quickModelessKind: null`
   - `recommendScenarios(metrics)` は Rev.2 と同一の優先順位（期限超過 → ノード 0 → 未裏付け主張 → 証跡 0 → 主張 0 → 通常補完）で重複排除しつつ 1〜4 件を返す。
7. **ノード起点アクションの完全性（ノード主軸ワークベンチ直結）**:
   - 11 種すべての `GraphNodeKind`（`'context'` 含む）および `'canvas-empty'` に対して 2 件以上のアクションを返し、必ず 1 件以上の `kind: 'modeless-window'` アクションを含む。
   - すべての `navigate-detail` アクションの `targetTab` は有効な 4 タブ（`graph | payments | output | settings`）のみを参照する（旧別タブ `evidence` / `timeline` / `law-ai` への遷移は禁止）。
   - 主要ノード種別の主軸モーダレス作業台対応：`evidence` → `'evidence-workbench'`、`document` → `'document-workbench'`、`message` → `'chat-workbench'`、`actor` → `'actor-editor'` / `'actor-dossier'` / `'org-chart-workbench'`、`law` → `'law-research'`、`claim` → `'claim-editor'` ＆ `'ai-checklist-workbench'`、`fact` → `'event-quick-record'` ＆ `'timeline-workbench'`、`context` → `'context-quick-record'` ＆ `'entity-full-editor'`、`deadline` → `'deadline-quick-record'`、`agreement` → `'agreement-quick-register'`（＋`'payments'` 精算台帳遷移）、`transaction` → `'transaction-quick-record'`（＋`'payments'` 精算台帳遷移）。
8. **モーダレスウィンドウ状態遷移の不変条件（全 28 種・4 配置切替・同時 6 窓・最大化対応）**:
   - **入力非破壊**: 引数配列 `current` および要素オブジェクトを破壊変更しない。
   - **新規作成時初期値**: `minimized: false`, `maximized: false`（`placement` は指定値または呼び出し元メソッド既定値）。
   - **重複キー統合（退避なし）**: 同一 `dedupeKey` 既存時は新規作成も退避も行わず、`minimized: false`・最前面 `zIndex`（現行最大値 + 1）・最新 `title`・現行 `viewport` 内へ再クランプ（`maximized` は維持）。
   - **同時表示上限（最大 6 件：`MAX_CONCURRENT_MODELESS_WINDOWS === 6`）＆カスケード配置＆クランプ**: 最古 1 件のみ退避し最大 6 件を維持する。
   - **ドラッグ移動 (`moveModelessWindow`)**: 移動対象ウィンドウが `maximized: true` であった場合は `maximized: false` へ解除したうえで `(nextX, nextY)` を現行 `viewport` 内にクランプする。
   - **最小化切替 (`toggleMinimizeModelessWindow`)**: `false → true` で `minimized: true, maximized: false`（`zIndex` 維持）。`true → false` で `minimized: false`・最前面 `zIndex`。
   - **最大化切替 (`toggleMaximizeModelessWindow`)**: `false → true` で `maximized: true, minimized: false`・最前面 `zIndex`（元の `bounds` を保持）。`true → false` で `maximized: false, minimized: false`・最前面 `zIndex` かつ `bounds` を現行 `viewport` 内へ再クランプ。
9. **ノードキャンバス段階的開示の不変条件**:
   - `resolveCanvasSurfaceVisibility` は常に `showNodeCanvas: true`、`showInlineCreationForms: false`、および `showNodeInspector: false`（右端常設インスペクタ完全廃止）を返す。
   - `showNodeActionBar` は `selectedNodeId !== null && selectedNodeId.trim().length > 0` のときのみ `true`。
   - `showNodeListDrawer` / `showAuditDrawer` / `showChecklistAiDrawer` は `activeDrawer` に対して排他的（同時に最大 1 つのみ `true`）。
10. **キャンバス操作ポリシー・ズーム/スクロール補正付きノードドラッグ・カメラ拡大縮小の不変条件**:
    - `resolveCanvasInteractionPolicy(perspective)`:
      - `perspective === 'relation'` のときのみ `allowFreeNodeDrag: true` を返し、`timeline` / `actor` / `claims` では非ノード専用ビューのため `allowFreeNodeDrag: false` を返す。
      - `allowBackgroundPan === true`・`allowPrimaryBackgroundPan === true`・`allowMiddleDragPan === true`・`allowSpaceDragPan === true`・`allowPinchZoom === true`・`panTriggerButton === 'primary-or-secondary'`（左ドラッグ背景パン＋右ドラッグ互換）・`allowCanvasZoom === true`・`minZoom === CANVAS_MIN_ZOOM (0.2)`・`maxZoom === CANVAS_MAX_ZOOM (3.0)`・`minNodeMarginPx === CANVAS_NODE_MIN_MARGIN_PX (16)`・`dragThresholdPx === CANVAS_DRAG_MOVE_THRESHOLD_PX (3)`、かつ右ドラッグ互換を含む移動操作と拡大縮小を明示した非空の `modeHint` を返す。
    - `computeDraggedNodePosition(input)`:
      - 純粋差分演算によりフレームリフローおよびキャンバス拡大縮小の影響を完全に吸収する：
        - `minMarginPx` が指定された場合は `allowNegativeCoords` の値にかかわらず非負有限数値であることを検証する。
        - `canvasScale` が指定された場合は正の有限数値であることを検証する（未指定時は `CANVAS_DEFAULT_ZOOM = 1`）。
        - `rawDeltaX = (currentClientX - startClientX) + (currentScrollLeft - startScrollLeft)`、`rawDeltaY = (currentClientY - startClientY) + (currentScrollTop - startScrollTop)`
        - `worldDeltaX = rawDeltaX / scale`、`worldDeltaY = rawDeltaY / scale`
        - `allowNegativeCoords === true` の場合：`x = Math.round(originX + worldDeltaX)`, `y = Math.round(originY + worldDeltaY)`（無限キャンバス 4 象限自由移動）。
        - `allowNegativeCoords !== true` の場合：`margin = input.minMarginPx ?? CANVAS_NODE_MIN_MARGIN_PX`、`x = Math.max(margin, Math.round(originX + worldDeltaX))`, `y = Math.max(margin, Math.round(originY + worldDeltaY))`。
        - `moved = Math.abs(rawDeltaX) > CANVAS_DRAG_MOVE_THRESHOLD_PX || Math.abs(rawDeltaY) > CANVAS_DRAG_MOVE_THRESHOLD_PX`（物理画面ピクセル基準でクリックとドラッグを安定判定）。
    - `zoomCanvasCamera(input)`:
      - `currentScale = clampZoom(input.camera.scale ?? CANVAS_DEFAULT_ZOOM)`、`clampedNext = clampZoom(input.nextScale)`（小数第 3 位丸め、範囲 `[CANVAS_MIN_ZOOM(0.2), CANVAS_MAX_ZOOM(3.0)]`）。
      - アンカー点 `(anchorClientX, anchorClientY)`（呼び出し元で要素ローカル座標へ変換済）上の世界座標 `worldX = (anchorClientX - panX) / currentScale`, `worldY = (anchorClientY - panY) / currentScale` がズーム後も同一画面位置へ留まるよう `nextPanX = Math.round(anchorClientX - worldX * clampedNext)`, `nextPanY = Math.round(anchorClientY - worldY * clampedNext)` を算出する。
11. **メニュー・フィルタ非ボタン化と用途別コントロール視覚分類の不変条件（Rev.9・`REQ-096`）**:
    - `listToolbarButtonGroups()` は全 9 種 `ToolbarButtonGroupRole` を重複なく返し、**実行操作（4 種）のみを `isButtonShape: true`（`presentation: 'action-button'`）に限定**し、ナビゲーション・フィルタ・トグル・補助リンク（5 種）は `isButtonShape: false` とする：
      - `nav-segment`: `presentation: 'underline-tab'`, `isButtonShape: false`, `containerStyle: 'underline-tab-bar'`, `visualTone: 'underline-navy'`, `maxPrimaryPerBar: null`（枠なし・塗りなし下線タブ。`navy-solid` 禁止）
      - `filter-toggle`: `presentation: 'inline-filter'`, `isButtonShape: false`, `containerStyle: 'inline-filter-strip'`, `visualTone: 'inline-filter'`, `maxPrimaryPerBar: null`（枠なしインライン条件ストリップ）
      - `panel-toggle`: `presentation: 'toggle-switch'`, `isButtonShape: false`, `containerStyle: 'switch-or-link'`, `visualTone: 'switch-slate'`, `maxPrimaryPerBar: null`（非ピル矩形スイッチまたは枠なしリンク）
      - `privacy-toggle`: `presentation: 'toggle-switch'`, `isButtonShape: false`, `containerStyle: 'switch-or-link'`, `visualTone: 'switch-amber'`, `maxPrimaryPerBar: null`
      - `quiet-utility`: `presentation: 'ghost-link'`, `isButtonShape: false`, `containerStyle: 'ghost-link'`, `visualTone: 'ghost-quiet'`, `maxPrimaryPerBar: null`
      - `primary-create`: `presentation: 'action-button'`, `isButtonShape: true`, `containerStyle: 'standalone'`, `visualTone: 'navy-solid'`, `maxPrimaryPerBar: 1`
      - `workbench-launch`: `presentation: 'action-button'`, `isButtonShape: true`, `containerStyle: 'standalone'`, `visualTone: 'indigo-tint'`, `maxPrimaryPerBar: null`
      - `export-utility`: `presentation: 'action-button'`, `isButtonShape: true`, `containerStyle: 'utility-divider'`, `visualTone: 'dashed-quiet'`, `maxPrimaryPerBar: null`
      - `danger-action`: `presentation: 'action-button'`, `isButtonShape: true`, `containerStyle: 'standalone'`, `visualTone: 'rose-danger'`, `maxPrimaryPerBar: null`
12. **コンテナクエリ対応寸法・リサイズ・無限キャンバス上モーダレス配置・レイヤー階層の不変条件**:
    - **内部UI破綻防止の既定寸法**: `DEFAULT_MODELESS_WIDTH_PX === 420`, `DEFAULT_MODELESS_HEIGHT_PX === 480`, `COMPACT_NODE_WINDOW_WIDTH_PX === 360`, `COMPACT_NODE_WINDOW_HEIGHT_PX === 400`, `COMPACT_WORKBENCH_WIDTH_PX === 540`, `COMPACT_WORKBENCH_HEIGHT_PX === 520`, `DOCK_WINDOW_DEFAULT_SIZE_PX === 380` とし、入力フォームおよび `@container` 対応作業台が横崩れせず、かつデスクトップ幅（1280px 以上）で複数ウィンドウを横並びに比較できる寸法を維持する。最小/最大リサイズ境界は `MODELESS_MIN_WIDTH_PX === 340`, `MODELESS_MIN_HEIGHT_PX === 260`, `MODELESS_MAX_WIDTH_PX === 1400`, `MODELESS_MAX_HEIGHT_PX === 1100`、`DOCK_WINDOW_MIN_SIZE_PX === 280`, `DOCK_WINDOW_MAX_SIZE_PX === 680` とする。
    - **レイヤー階層定数 (`WORKSPACE_LAYER_Z_INDEX`・Rev.14 創設 → Rev.18・`REQ-182` 改定)**: Rev.18（§3.2 #20）にて厳密 3 層空間シェル 9 段階単調増加関係（`canvasBackLayer(10) < canvasMiddleHud(20) < canvasMiddlePanel(25) < canvasMiddlePopover(28) < foregroundSidebar(35) < foregroundMessageDock(38) < foregroundGlobalNav(40) < foregroundGlobalPopover(45) < foregroundModal(50)`）へ昇格・統一し、既存互換エイリアスもすべて対応する 9 段階値へ写像する。
    - **無限キャンバス横並び配置 (`openCanvasModelessWindow`)**:
      - 入力検証（`viewport`・`camera`・`request`・`topSafePx`）は重複キー検索より先に実行する。`topSafePx` 未指定時は `CANVAS_HUD_TOP_SAFE_PX`（`164`）を使用し、指定時は正の有限数値であることを検証する（非正・非有限は `INVALID_INPUT`、`field: 'topSafePx'`）。
      - 同一 `dedupeKey` 既存時は新規作成・退避・強制再クランプを行わず、`minimized: false`・最前面 `zIndex`・最新 `title` のみ更新し既存のキャンバス世界座標 `bounds` と `maximized` 状態を維持する。
      - `scale = clampZoom(camera.scale ?? CANVAS_DEFAULT_ZOOM)`（指定時非正・非有限は `INVALID_INPUT`）。
      - `effectiveTopSafePx = topSafePx ?? CANVAS_HUD_TOP_SAFE_PX`。
      - 新規作成時は `width = Math.min(preferredWidth ?? DEFAULT_MODELESS_WIDTH_PX, Math.max(MODELESS_MIN_WIDTH_PX, viewport.width - MODELESS_VIEWPORT_MARGIN_PX * 2))`、`height = Math.min(preferredHeight ?? DEFAULT_MODELESS_HEIGHT_PX, Math.max(MODELESS_MIN_HEIGHT_PX, viewport.height - effectiveTopSafePx - MODELESS_VIEWPORT_MARGIN_PX))` を算出する。
      - ズーム倍率 `scale` 下での可視世界幅 `usableWorldWidth = Math.max(width, (viewport.width - MODELESS_VIEWPORT_MARGIN_PX * 2) / scale)` に収まる列数 `columnsPerRow = Math.max(1, Math.floor((usableWorldWidth + MODELESS_TILE_GAP_PX) / (width + MODELESS_TILE_GAP_PX)))` を算出し、`slotIndex = surviving.length % MAX_CONCURRENT_MODELESS_WINDOWS` から `col = slotIndex % columnsPerRow`、`row = Math.floor(slotIndex / columnsPerRow)` を決定する。
      - 画面上の基準原点 `(MODELESS_VIEWPORT_MARGIN_PX, effectiveTopSafePx)` を世界座標へ投影した `baseWorldX = (MODELESS_VIEWPORT_MARGIN_PX - camera.panX) / scale`、`baseWorldY = (effectiveTopSafePx - camera.panY) / scale` を起点に、世界座標上で重なりなく横並び配置する：`x = Math.round(baseWorldX + col * (width + MODELESS_TILE_GAP_PX))`、`y = Math.round(baseWorldY + row * (MODELESS_CASCADE_STEP_PX * 2))`。
    - **無限キャンバス自由移動 (`moveCanvasModelessWindow`)**:
      - 対象ウィンドウの `bounds` を `{ ...bounds, x: Math.round(nextX), y: Math.round(nextY) }` へ更新し、`maximized: false` とし、`width` / `height` / `zIndex` / `minimized` を維持する（ビューポート端での強制クランプを行わず、ノードと同じく負座標を含む無限平面上の任意有限座標へ配置可能）。
    - **リサイズ (`resizeModelessWindow` / `resizeCanvasModelessWindow`)**:
      - `resizeModelessWindow`: 正の有限数値 `nextWidth` / `nextHeight` を `width ∈ [Math.min(MODELESS_MIN_WIDTH_PX, maxW), maxW]`（`maxW = Math.min(MODELESS_MAX_WIDTH_PX, Math.max(240, viewport.width - MODELESS_VIEWPORT_MARGIN_PX * 2))`）、`height ∈ [Math.min(MODELESS_MIN_HEIGHT_PX, maxH), maxH]`（`maxH = Math.min(MODELESS_MAX_HEIGHT_PX, Math.max(200, viewport.height - MODELESS_TOP_SAFE_PX - MODELESS_VIEWPORT_MARGIN_PX))`）へ整数丸めクランプし、新寸法の `bounds` を `moveModelessWindow` と同一規則で現行 `viewport` 内へ再クランプして `maximized: false`、`zIndex` / `minimized` を維持する。
      - `resizeCanvasModelessWindow`: 正の有限数値 `nextWidth` / `nextHeight` を `width ∈ [MODELESS_MIN_WIDTH_PX, MODELESS_MAX_WIDTH_PX]`、`height ∈ [MODELESS_MIN_HEIGHT_PX, MODELESS_MAX_HEIGHT_PX]` へ整数丸めクランプし、`x` / `y` / `zIndex` / `minimized` を維持しつつ `maximized: false` とする。
    - **無限キャンバス最大化トグル (`toggleMaximizeCanvasModelessWindow`)**:
      - `maximized` を反転し、`minimized: false`・最前面 `zIndex` へ更新しつつ、元の無限キャンバス世界座標 `bounds` をビューポート端へ強制クランプせずそのまま保持する。
13. **キャンバス固定メニュー独立収納・展開および動的キャンバス上部安全余白の不変条件（Rev.8）**:
    - **初期状態 (`resolveInitialCanvasHudDockState`)**: キャンバス領域を広く確保するため、常に `{ toolbar: 'docked', filter: 'docked' }`（`DEFAULT_CANVAS_HUD_DOCK_STATE` と同値の新規オブジェクト）を返す。
    - **独立設定 (`setCanvasHudMenuDock`)**: 入力 `current` を破壊変更せず、`menuId`（`'toolbar'` または `'filter'`）のみを指定 `mode`（`'docked'` または `'floating'`）へ更新し、もう一方のメニューの収納状態を不変に保つ。
    - **独立トグル (`toggleCanvasHudMenuDock`)**: 入力 `current` を破壊変更せず、`menuId` のみ `'docked' ⇄ 'floating'` を反転し、もう一方のメニューの収納状態を不変に保つ。
    - **動的キャンバス上部安全余白 (`computeCanvasHudTopSafePx`)**:
      - 両方収納（`toolbar === 'docked' && filter === 'docked'`）: `CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX`（`104`）
      - 片方のみ展開（`toolbar !== filter`）: `CANVAS_HUD_TOP_SAFE_ONE_FLOATING_PX`（`146`）
      - 両方展開（`toolbar === 'floating' && filter === 'floating'`）: `CANVAS_HUD_TOP_SAFE_BOTH_FLOATING_PX`（`196`）
14. **実行前ガード（Pre-Execution Guard・Rev.9・`REQ-097`）の不変条件**:
    - `evaluateActionPreconditions(input)` は全 10 アクションに対し、実行すれば確実に失敗する前提未充足状態を事前に判定し、日本語の非空 `reason`（および必要に応じて `missingFields`・`blockedOptionIds`・`remediation`）を返す：
      1. `ai-consultant`: 金庫ロック → 事案未選択 → LLM プロファイル未登録（`remediation: { targetTab: 'settings', targetSubTab: 'ai-pseudo' }`）の順に `allowed: false`。
      2. `byo-ai-ocr`: LLM 未登録（設定導線付）→ `sourceKind !== 'text-only' && !isImageOrPdfEvidence` → `sourceKind !== 'image-only' && draftTextLength === 0` の順に `allowed: false`。
      3. `canvas-ai-diff`: 文書未選択 → LLM 未登録（設定導線付）→ 指示空（`instructionLength === 0`）の順に `allowed: false`。
      4. `law-ai-insight`: 対象テキスト空（`sourceTextLength === 0`）→ LLM 未登録かつ `!usesLocalRuleFallback` で `allowed: false`。LLM 未登録かつ `usesLocalRuleFallback === true` 時は `allowed: true` としつつローカル簡易ルール動作である旨の `notice` と設定導線 `remediation` を返す。
      5. `scoped-share-create`: `deliveryMode === 'firestore-link'` かつ `operationMode` が `mode-a-local` / `mode-b-byo-cloud` の場合は `allowed: false`（`blockedOptionIds: ['firestore-link']`＋オフライン暗号化 HTML 案内）、`deliveryMode === 'firestore-link'` かつ `!isFirebaseAuthenticated` は `allowed: false`（`blockedOptionIds: ['firestore-link']`＋`settings/sync` 導線）、`attachmentSelectionKind === 'selected' && selectedAttachmentCount === 0` は `allowed: false`、`attachmentSelectionKind !== 'none' && totalAttachmentBytes > maxAttachmentBytes` は `allowed: false`（`maxAttachmentBytes` は常に正の整数を検証）。
      6. `mints-zip-export`: `passwordProtectedEvidenceIds` の各文字列をトリムした非空要素が 1 件以上ある場合は対象 `E-` ID 一覧を `reason` に明記し `allowed: false`、次に `targetEvidenceCount === 0` で `allowed: false`。
      7. `r2-backup-upload`: `endpoint` / `bucket` / `accessKeyId` / `secretAccessKey` のうちトリム後空の項目を `missingFields` に列挙して `allowed: false`。
      8. `cloud-migration`: 接続済プロバイダ（トリム後非空の重複排除）が 2 未満、`sourceProvider`/`targetProvider` 未選択、同一指定、またはいずれかが未接続の場合に `allowed: false`。
      9. `orphan-blob-dry-run`: 接続済プロバイダ 0 件、`targetProvider` 未選択、または `targetProvider` が未接続の場合に `allowed: false`。
      10. `node-connect-form`: `availableNodeCount < 2`・接続元/先未選択・同一ノード接続を `allowed: false`。
15. **4 スコープ 22 画面フラット左サイドバー IA・独立未作成TOP・3 ゾーンヘッダー・モバイル下部バーの不変条件（Rev.12・`REQ-115`, `REQ-118`, `REQ-119`, `REQ-120`, `REQ-122`, `REQ-128`）**:
    - `UNIFIED_SHELL_LAYOUT`: `headerHeightPx === 52`, `sidebarExpandedWidthPx === 256`, `sidebarCollapsedWidthPx === 56`, `canvasStageTopSafePx === 16`, `mobileBottomBarHeightPx === 64`, `mobileStickyMaxViewportRatio === 0.15`, `minTouchTargetPx === 44`。
    - `listUnifiedSidebarItems()` は全 22 種 `UnifiedShellViewId` を重複なく以下の 4 スコープ順で返す（全項目が明確な単一目的ラベルを持ち、内部 ID・不適切な「本体」表現禁止）：
      - `workspace`（現在のワークスペース・8 項目・`requiresUnlockedVault: true`・`urlPath: '/app'`）: `graph`（ノードキャンバス）, `evidence`（証跡・文書・チャット）, `timeline`（時系列・相関図・期限）, `payments`（契約・金銭精算）, `law-ai`（法令・AI 検証）, `output`（提出・催告・共有）, `workspace-settings`（ワークスペース設定）, `workspace-trash`（ゴミ箱・削除）。
      - `cross-scope`（共通 ⇄ 事案（横断管理）・5 項目・`requiresUnlockedVault: true`・`urlPath: '/app'`）: `cross-pseudonyms`（仮名ルール横断管理）, `cross-actors`（人物・組織横断管理）, `cross-laws`（保存法令横断管理）, `cross-assets`（基礎証跡・文書横断管理）, `cross-templates`（テンプレート・AI 指示集）。
      - `global`（全体設定・金庫・3 項目・`requiresUnlockedVault: true`・`urlPath: '/app'`）: `global-ai`（AI 設定・相談履歴）, `global-sync`（同期・バックアップ）, `global-vault`（金庫・セキュリティ）。
      - `guide`（操作ガイド・概要・6 項目・`requiresUnlockedVault: false`）: `help-guide`（操作ガイド）, `help-security`（暗号・セキュリティ仕様）, `help-modes`（運用モード比較・セルフホスト）, `help-faq`（よくある質問・免責）, `overview`（製品概要・始め方・`urlPath: '/'`）, `guest-share`（共有パックを開く・`urlPath: '/app'`）。
    - `resolveShellPresentationMode(input)`（`REQ-119`）:
      - `requestedGuestShare === true`（未解錠時）→ `presentation: 'standalone-guest-share', showWorkspaceSidebar: false, showWorkspaceHeader: false, defaultViewId: 'guest-share', gateMode: null`。
      - `isUnlocked === true` → `requestedPage === 'landing' && explicitStayOnLanding` 時は `standalone-landing`（`showWorkspaceSidebar: false, showWorkspaceHeader: false, defaultViewId: 'overview'`）、`requestedPage === 'help'` 時は `unified-workspace-shell`（`defaultViewId: 'help-guide'`）、それ以外は `unified-workspace-shell`（`showWorkspaceSidebar: true, showWorkspaceHeader: true, defaultViewId: 'graph', gateMode: 'workspace'`）。
      - `isUnlocked === false`:
        - `requestedPage === 'help'` → `standalone-help`, `showWorkspaceSidebar: false, showWorkspaceHeader: false, defaultViewId: 'help-guide', gateMode: null`。
        - `requestedPage === 'landing'` かつ `(!hasExistingVault || explicitStayOnLanding)` → `standalone-landing`, `showWorkspaceSidebar: false, showWorkspaceHeader: false, defaultViewId: 'overview', gateMode: null`。
        - それ以外（`/app` 直接アクセス、または金庫既存在時の `/` 自動リダイレクト）→ `standalone-vault-gate`, `showWorkspaceSidebar: false, showWorkspaceHeader: false, defaultViewId: 'graph', gateMode: hasExistingVault ? 'unlock-only' : 'create-only'`。
    - `resolveOverviewPresentationMode(embeddedInUnifiedShell)`（Rev.13・`REQ-130`）:
      - `embeddedInUnifiedShell === false`（独立トップ画面）: `{ mode: 'standalone-landing-page', showMarketingHero: true, showPrimaryLandingCta: true, showStandaloneFooter: true, useCompactDocumentContainer: false, maxWidthClass: 'max-w-6xl' }` を返す。
      - `embeddedInUnifiedShell === true`（統合シェル左サイドメニューから選択した場合）: `{ mode: 'embedded-guide-document', showMarketingHero: false, showPrimaryLandingCta: false, showStandaloneFooter: false, useCompactDocumentContainer: true, maxWidthClass: 'max-w-5xl' }` を返す（他の操作ガイド画面と同一のページ内カード表示）。
    - `listGlobalHeaderLeftMenus()`（Rev.13・`REQ-115`, `REQ-131`）:
      - 必ず 6 件を厳密順序 `1..6` で返す：①`lock`（`iconOnly: true`）、②`name-display`（`iconOnly: true`）、③`reauth`（`iconOnly: true`）、④`auto-lock`（`iconOnly: true`・再認証タイマーのすぐ右隣に専用アイコンで配置）、⑤`workspace`（`iconOnly: false`）、⑥`current-menu`（`iconOnly: false`）。
      - 全 6 件で `triggersImmediateAction === false` かつ `opensExplanatoryMenu === true` を不変条件とする（クリック即時発動禁止・すべて説明付き選択メニュー展開、内部管理 ID 不含）。
    - `listMobileBottomTabs()`（`REQ-122`）:
      - モバイル画面用下部バー定義（`graph`・`evidence`・`quick-add`［`isQuickAddAction: true, targetViewId: null`］・`timeline`・`output` の 5 項目）を返し、全項目で `minTouchTargetPx === 44` を保証する。
    - `resolveUnifiedViewFromLegacyTarget(targetTab, targetSubTab?)`:
      - `'graph'` → `'graph'`、`'payments'` → `'payments'`、`'output'` → `'output'`。
      - `'settings'` の場合：`targetSubTab` が `'sync'` → `'global-sync'`、`'global-master'` → `'cross-actors'`、`'ai-pseudo'` → `'global-ai'`、`'security-trash'` → `'global-vault'`、`'workspace-settings'` → `'workspace-settings'`、`'workspace-trash'` → `'workspace-trash'`、未指定/その他 → `'global-sync'`。
    - `buildUnifiedBreadcrumb(input)`:
      - `workspace` スコープは先頭を `(input.isVaultUnlocked && trimmedCaseTitle.length > 0) ? trimmedCaseTitle : '現在のワークスペース'`（`targetViewId: 'graph'`）、`cross-scope` は `'共通 ⇄ 事案（横断管理）'`（`targetViewId: 'cross-pseudonyms'`）、`global` は `'全体設定・金庫'`（`targetViewId: 'global-ai'`）、`guide` は `'操作ガイド・概要'`（`targetViewId: 'help-guide'`）とし、続けて `item.label`、さらにトリム後非空の `subViewLabel` を追加する（最終セグメントのみ `isCurrent: true`、途中の `item.label` セグメントには `targetViewId: input.viewId` を付与し、`fullText` は全セグメントを `' / '` で結合する）。
    - `resolveUnifiedShellInitialView(input)`:
      - 内部で `resolveEntryPageRoute(input)` の結果に従い以下 4 分岐を決定論的に返す：
        1. `requestedPage === 'help'` → `activeViewId: 'help-guide', activeUrlPath: '/help', redirected: false, gateMode: null`。
        2. `activePage === 'landing'`（未利用または `explicitStayOnLanding === true`）→ `activeViewId: 'overview', activeUrlPath: '/', redirected: false, gateMode: null`。
        3. `activePage === 'app'` かつ `isUnlocked === false` → `activeViewId: 'graph', activeUrlPath: '/app', redirected: route.redirected, gateMode: hasExistingVault ? 'unlock-only' : 'create-only'`。
        4. `activePage === 'app'` かつ `isUnlocked === true` → `lastUnlockedViewId` が対応アイテムの `requiresUnlockedVault === true`（`workspace` 8 種・`cross-scope` 5 種・`global` 3 種の計 16 ビュー）のときのみ採用し、それ以外（`null`/`undefined`/ガイド系 6 ビュー）は `'graph'` へ正規化して `{ activeViewId, activeUrlPath: '/app', redirected: route.redirected, gateMode: 'workspace' }` を返す。

16. **v1.9 Rev.14 追加不変条件（`REQ-145`, `REQ-146`, `REQ-147`, `REQ-148`, `REQ-151`, `REQ-154`, `REQ-155`）**:
    - **z-index 体系 (`WORKSPACE_LAYER_Z_INDEX`・Rev.14 創設 → Rev.18・§3.2 #20 で 9 段階 3 層体系へ改定済)**: 現行正本は §3.2 #20 の 9 段階厳密単調増加関係（`canvasBackLayer(10) < canvasMiddleHud(20) < canvasMiddlePanel(25) < canvasMiddlePopover(28) < foregroundSidebar(35) < foregroundMessageDock(38) < foregroundGlobalNav(40) < foregroundGlobalPopover(45) < foregroundModal(50)`）とし、中間レイヤーのモーダレス窓・ドロワー（`25`）が最前面 3 要素（左サイドバー `35`・メッセージドック `38`・グローバルナビ `40`）を覆わない構造へ統一する（既存互換エイリアスもすべてこの 9 段階へ一致写像）。
    - **全モーダレスウィンドウ 4 配置モード切替 ＆ 同時 6 窓上限 (`setModelessWindowPlacement` / `resizeDockedModelessWindow`・`REQ-154`)**:
      - `MAX_CONCURRENT_MODELESS_WINDOWS === 6` とし、全 28 種のウィンドウが `placement` により `canvas`（無限キャンバス上ズーム連動・既存仕様維持）⇄ `viewport`（ビューポート固定浮動）⇄ `dock-left` / `dock-right` / `dock-bottom`（端ドッキング・ドラッグ幅/高さリサイズ可）⇄ `maximized` を自由に切替可能とする。
      - `setModelessWindowPlacement`: `nextPlacement` が規定 5 値以外なら `INVALID_INPUT`、存在しない `windowId` は `NOT_FOUND`。`dock-*` へ切替える際は現在の浮動座標を `restoreBounds` へ退避し `dockSizePx`（既定 `DOCK_WINDOW_DEFAULT_SIZE_PX = 380`、`[280, 680]` クランプ）を設定する。`viewport` / `canvas` へ戻す際は `restoreBounds` があれば復元し、`canvas` へ切替える際は任意 `camera` に基づき可視世界座標へ初期配置する。
      - `resizeDockedModelessWindow`: `nextDockSizePx` を `[DOCK_WINDOW_MIN_SIZE_PX (280), Math.min(DOCK_WINDOW_MAX_SIZE_PX (680), Math.floor(viewportDim * 0.6))]` へ整数丸めクランプする。
    - **右端常設インスペクタ完全廃止 ＆ ノード上アイコン起動コンパクト窓 (`resolveCanvasSurfaceVisibility`・`REQ-147`)**: `showNodeInspector` は常に `false`（単一クリック時の常駐右インスペクタ完全廃止）。ノードカード上の小型アクションアイコンからは `NodeUtilityWindowKind`（`'node-connections' | 'node-detail' | 'node-flag'`）をコンパクトサイズ（`COMPACT_NODE_WINDOW_WIDTH_PX = 360`, `COMPACT_NODE_WINDOW_HEIGHT_PX = 400`）かつ既定 `placement: 'canvas'` のモーダレス窓として起動する。
    - **全 11 種 `GraphNodeKind`・全 28 種 `ModelessWindowKind`・正本カタログ 10 種＋キー定数**: `listNodeContextActions('context')` を含む全 11 種ノードと `'canvas-empty'` を網羅し、ダブルクリック既定遷移先として `actor` は `'actor-editor'`、他エンティティは `'entity-full-editor'`、エッジは `'edge-editor'`、前提背景追加は `'context-quick-record'` を提供可能とする。10 種の正本カタログ定数（`GRAPH_NODE_KIND_CATALOG` 11 種・`GRAPH_EDGE_KIND_CATALOG` 12 種・`GRAPH_EDGE_DIRECTION_CATALOG` 3 種・`GRAPH_EDGE_ANCHOR_MODE_CATALOG` 3 種・`CONTEXT_CATEGORY_CATALOG` 6 種・`CLAIM_SIDE_CATALOG` 3 種・`CLAIM_ADMISSION_STATUS_CATALOG` 4 種・`TIME_PRECISION_CATALOG` 6 種・`MODELESS_PLACEMENT_CATALOG` 5 種・`EGOV_CACHE_KIND_CATALOG` 4 種）および `WORKSPACE_PREF_STORAGE_KEYS` は重複なし・全列挙網羅・内部管理 ID ゼロを保証する。
    - **動的最大化寸法 (`computeMaximizedModelessBounds`)**: `viewport`（正の有限幅・高さ）と任意 `insets?: MaximizedViewportInsets`（`topInsetPx` 既定 `UNIFIED_SHELL_LAYOUT.headerHeightPx = 52`、`leftInsetPx` 既定 `0`、`rightInsetPx` 既定 `0`；負数・非有限は `INVALID_INPUT`）から、ヘッダー・サイドバー・ドック領域と余白を除いた安全最大化領域 `{ x, y, width, height }` を決定論的に算出する。
    - **ライト/ダーク対応 SVG テーマトークン (`resolveCanvasSvgThemeTokens`)**: `isDarkMode === false`（ライト）および `true`（ダーク）で、線色（全 12 種 `edgeStrokeByKind`）・選択線色・ラベル背景/枠線/文字色（WCAG コントラスト確保）を完全に分離した `CanvasSvgThemeTokens` を返す（`#ffffff` 等の固定色ハードコード根絶）。

17. **v2.0 Rev.15 追加不変条件（`REQ-157`, `REQ-158`, `REQ-159`, `REQ-162`）**:
    - **マウスホイール競合回避ルーティング (`evaluateCanvasWheelRouting`・`REQ-157`)**:
      - 評価優先順位（厳密決定論）：
        1. `perspective !== 'relation'` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'non-relation-perspective' }`（時系列・人物相関・争点マトリクス視点ではネイティブスクロールを一切妨げない）。
        2. `isInsideModelessWindow === true` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'inside-modeless-window' }`（`data-modeless-window="true"` 内ではキャンバスズームへ奪わない）。
        3. `isInsideOverlayOrHud === true` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'inside-overlay-or-hud' }`（フローティングメニュー・ドロワー・ポップオーバー内）。
        4. `isInsideScrollableChild === true` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'inside-scrollable-child' }`（スクロール可能コンテナ内）。
        5. `deltaY === 0` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'zero-delta' }`。
        6. 上記すべてに該当しない `relation` キャンバス素地上かつ `deltaY !== 0` → `{ action: 'zoom-canvas', shouldPreventDefault: true, zoomFactor: deltaY < 0 ? 1.1 : 0.9 }`。
    - **グラフィカル時系列・人物/組織図 SVG テーマトークン (`resolvePerspectiveSvgThemeTokens`・`REQ-158`, `REQ-159`)**:
      - `isDarkMode === false`（ライト）および `true`（ダーク）で、キャンバス背景・軸線・ギャップ省略帯・今日/期限ライン・Gantt バー・スイムレーン交互帯・カード背景/選択色・全 11 種 `nodeKindAccent`・組織包含コンテナ・直交線/破線・3 陣営ソシオグラムゾーン・Ego 同心円/Alter 弧・5 段階ヒートマップ濃淡配列（`heatmapScale` 厳密 5 要素）・十字ハイライト・全 12 種 `edgeStrokeByKind` を WCAG コントラスト確保済みの値で返す（コンポーネント側ハードコード色コード完全禁止）。
    - **新規正本カタログ 3 種 ＆ ストレージキー 4 種（`REQ-158`, `REQ-159`, `REQ-162`）**:
      - `TIMELINE_DISPLAY_MODE_CATALOG`（3 種：`swimlane-gantt`・`vertical-split`・`compact-list`）、`TIMELINE_SWIMLANE_GROUP_BY_CATALOG`（2 種：`actor`・`kind`）、`ACTOR_DISPLAY_MODE_CATALOG`（4 種：`org-chart-svg`・`sociogram-svg`・`ego-network-svg`・`heatmap-matrix`）はすべて重複ゼロ・内部管理 ID ゼロ。
      - `WORKSPACE_PREF_STORAGE_KEYS` に `TIMELINE_DISPLAY_MODE`（`'shokoban.timeline.displayMode'`）・`TIMELINE_SWIMLANE_GROUP_BY`（`'shokoban.timeline.swimlaneGroupBy'`）・`ACTOR_DISPLAY_MODE`（`'shokoban.actor.displayMode'`）・`AI_COMPOSER_HEIGHT_PX`（`'shokoban.ai.composerHeightPx'`）の 4 キーを追加（計 7 キー）。

18. **v2.1 Rev.16 追加不変条件（`REQ-163`, `REQ-164`, `REQ-165`）**:
    - **全体表示フィットカメラ算出 (`computeFitBoundsCamera`)**:
      - `pad = paddingPx ?? CANVAS_FIT_DEFAULT_PADDING_PX (24)`、`top/right/bottom/left = insets?.{top,right,bottom,left}Px ?? 0`。
      - `usableWidth = Math.max(1, viewport.width - left - right - pad * 2)`、`usableHeight = Math.max(1, viewport.height - top - bottom - pad * 2)`。
      - `rawMin = minScale ?? CANVAS_MIN_ZOOM`、`rawMax = maxScale ?? CANVAS_FIT_DEFAULT_MAX_SCALE (1.0)`。`rawMin > rawMax` の場合は `INVALID_INPUT`（`field: 'scaleRange'`）。さらにクランプ後の `lowerBound = Math.max(CANVAS_MIN_ZOOM, rawMin)`、`upperBound = Math.min(CANVAS_MAX_ZOOM, rawMax)` について `lowerBound > upperBound`（例：`minScale > CANVAS_MAX_ZOOM` または `maxScale < CANVAS_MIN_ZOOM`）の場合も `INVALID_INPUT`（`field: 'scaleRange'`）。
      - `rawScale = Math.min(usableWidth / contentBounds.width, usableHeight / contentBounds.height)`、`scale = Math.round(Math.min(upperBound, Math.max(lowerBound, rawScale)) * 1000) / 1000`。
      - `usableCenterX = left + pad + usableWidth / 2`、`usableCenterY = top + pad + usableHeight / 2`、`contentCenterX = contentBounds.minX + contentBounds.width / 2`、`contentCenterY = contentBounds.minY + contentBounds.height / 2`。
      - `panX = Math.round(usableCenterX - contentCenterX * scale)`、`panY = Math.round(usableCenterY - contentCenterY * scale)` を返す（負座標を含む任意外接矩形へ完全対応）。
    - **3 画面共通ビューポートホイール判定 (`evaluateInteractiveViewportWheel`)**:
      - 評価優先順位（厳密決定論）：
        1. `isInsideModelessWindow === true` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'inside-modeless-window' }`。
        2. `isInsideOverlayOrHud === true` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'inside-overlay-or-hud' }`。
        3. `isInsideScrollableChild === true` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'inside-scrollable-child' }`。
        4. `shiftKey === true && !ctrlOrMetaKey` → `horizontalSource = deltaX !== 0 ? deltaX : deltaY` とし、`horizontalSource === 0` なら `zero-delta`、それ以外は `{ action: 'pan', shouldPreventDefault: true, deltaPanX: Math.round(-horizontalSource * CANVAS_SHIFT_WHEEL_PAN_FACTOR), deltaPanY: 0 }`（`Ctrl/Cmd+Shift+ホイール` 時はトラックパッドピンチ互換のためズーム優先）。
        5. `wheelBehavior === 'scroll-unless-modifier' && !ctrlOrMetaKey` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'scroll-mode-without-modifier' }`。
        6. `deltaY === 0` → `{ action: 'allow-native-scroll', shouldPreventDefault: false, reason: 'zero-delta' }`。
        7. 上記以外（`wheelBehavior === 'zoom'` または `ctrlOrMetaKey === true`、かつ `deltaY !== 0`）→ `{ action: 'zoom', shouldPreventDefault: true, zoomFactor: deltaY < 0 ? 1.1 : 0.9 }`。
    - **正本カタログ追加（全 14 種）**: `INTERACTIVE_CANVAS_WHEEL_BEHAVIOR_CATALOG`（2 種：`'zoom'` / `'scroll-unless-modifier'`）は重複ゼロ・内部管理 ID ゼロ。

19. **v2.3 Rev.17 追加不変条件（`REQ-170`, `REQ-172`, `REQ-173`, `REQ-174`）**:
    - **存在可能範囲バー用 SVG テーマトークン 6 種（`resolvePerspectiveSvgThemeTokens`）**: `PerspectiveSvgThemeTokens` へ後方互換任意フィールドとして追加された 6 種（`uncertaintyBandFill` / `uncertaintyBandStroke` / `uncertaintyBandText` / `uncertaintyConflictFill` / `uncertaintyConflictStroke` / `uncertaintyBracketStroke`）を、`resolvePerspectiveSvgThemeTokens(isDarkMode)` は戻り値型 `ResolvedPerspectiveSvgThemeTokens`（`Required<PerspectiveSvgThemeTokens>`）としてライト・ダーク双方で必ず非空の WCAG コントラスト適合値で返却する（既存ガントバー実線と明確に視覚識別可能な破線・半透明/淡色帯配色）。
    - **日時表現正本カタログ 3 種（全 17 カタログ）**:
      - `TEMPORAL_EXPRESSION_KIND_CATALOG`（厳密 10 種：`day` / `minute` / `second` / `month` / `year` / `between` / `after` / `before` / `around` / `unknown`）
      - `RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG`（厳密 4 種：`between` / `after` / `before` / `around`）
      - `TEMPORAL_BOUND_KIND_CATALOG`（厳密 2 種：`entity` / `date`）
      - いずれも重複ゼロ・空ラベルゼロ・内部管理 ID ゼロを保証する。
    - **人間向け「タイトル最優先・ID 控えめ」表示ラベル整形（`formatHumanFirstEntityLabel`・`REQ-174`）**:
      - 決定論式：`base = input.title.trim().length > 0 ? input.title.trim() : (input.fallbackLabel?.trim().length ? input.fallbackLabel.trim() : '無題の記録')`、`kind = input.kindLabel?.trim() ?? ''`。
      - `kind.length > 0` のときは `${base}（${kind}）`、`kind.length === 0` のときは `${base}` を一意に返却する（先頭へ `[EVT-001]`・`DDL-001:` 等の ID 接頭辞を絶対に付与しない）。

20. **v2.5 Rev.18 追加不変条件（`REQ-182`, `REQ-185`）**:
    - **厳密 3 層空間シェル 9 段階単調増加 z-index 体系 (`WORKSPACE_LAYER_Z_INDEX`・`REQ-182`)**:
      - `[最背面] canvasBackLayer(10)` < `[中間層] canvasMiddleHud(20) < canvasMiddlePanel(25) < canvasMiddlePopover(28)` < `[最前面] foregroundSidebar(35) < foregroundMessageDock(38) < foregroundGlobalNav(40) < foregroundGlobalPopover(45) < foregroundModal(50)` の 9 段階厳密単調増加を保証する。
      - `MODELESS_BASE_Z_INDEX === 25`（中間層 `canvasMiddlePanel` 帯）とし、モーダレス窓・ドロワー・中間層ポップオーバー（`20..28`）がいかなる操作状態でも最前面 3 要素（左サイドバー `35`・メッセージドック `38`・グローバルメニュー `40`・そのポップオーバー `45`・モーダル `50`）を一切覆わない構造を保証する。
      - `UNIFIED_SHELL_LAYOUT` へ `sheetTabBarHeightPx: 44` および `messageDockMaxHeightPx: 108`（1〜3 行上限）を追加する。
    - **誤画面モーダレス起動根治 (`resolveModelessWindowLaunchPlacement` ＆ `originSheetId`・`REQ-185`)**:
      - `placement: 'canvas'` は **`!input.isPageTabActive && input.activeSheetKind === 'relation-map' && !input.launchedFromWorkbenchWindow && input.activeSheetId != null && input.activeSheetId.trim().length > 0`** をすべて満たし、かつ `requestedPlacement` が未指定または `'canvas'` のときのみ許可し、`originSheetId: input.activeSheetId` を付与する。
      - 上記以外（時系列・人物相関・争点マトリクス等の非 `relation-map` シート、Web ページタブ表示中、またはモーダレス作業台窓からの二次起動）では、`requestedPlacement` が `'canvas'` または未指定であっても強制的に `placement: 'viewport'`・`originSheetId: null` へ正規化する（`'dock-left' | 'dock-right' | 'dock-bottom'` の明示指定はそのまま尊重する）。
      - `openModelessWindow` / `openCanvasModelessWindow` は `request.originSheetId ?? null` を `ModelessWindowInstance.originSheetId` へ保持する。

21. **v2.7 Rev.19 追加不変条件（`REQ-195`, `REQ-197`）**:
    - **ポータルポップオーバー安全配置算出 (`computeAnchoredPopoverLayout`)**:
      - 定数正本：`POPOVER_VIEWPORT_MARGIN_PX = 8`, `POPOVER_TRIGGER_GAP_PX = 4`, `POPOVER_MIN_HEIGHT_PX = 96`, `POPOVER_MAX_VIEWPORT_HEIGHT_RATIO = 0.7`。
      - 既定値：`margin = input.marginPx ?? POPOVER_VIEWPORT_MARGIN_PX`、`gap = input.gapPx ?? POPOVER_TRIGGER_GAP_PX`、`ratio = input.maxHeightRatio ?? POPOVER_MAX_VIEWPORT_HEIGHT_RATIO`。
      - 幅上限：`maxWidth = Math.max(1, Math.floor(viewport.width - margin * 2))`、`effectiveWidth = Math.min(popoverSize.width, maxWidth)`。
      - 全体高上限：`viewportMaxHeight = Math.max(1, Math.floor(viewport.height - margin * 2))`、`ratioCapHeight = Math.max(Math.min(POPOVER_MIN_HEIGHT_PX, viewportMaxHeight), Math.floor(viewport.height * ratio))`、`globalMaxHeight = Math.min(viewportMaxHeight, ratioCapHeight)`。
      - 上下自動反転（Flip）：`triggerBottom = triggerRect.top + triggerRect.height`、`spaceBelow = Math.max(0, Math.floor(viewport.height - margin - (triggerBottom + gap)))`、`spaceAbove = Math.max(0, Math.floor(triggerRect.top - gap - margin))`、`desiredHeight = Math.min(popoverSize.height, globalMaxHeight)`。希望方向が `bottom-*` のとき `spaceBelow >= desiredHeight || spaceBelow >= spaceAbove` なら `bottom`（`flippedVertically = false`）、そうでなければ `top` へ反転（`flippedVertically = true`）。希望方向が `top-*` のとき `spaceAbove >= desiredHeight || spaceAbove >= spaceBelow` なら `top`（`flippedVertically = false`）、そうでなければ `bottom` へ反転（`flippedVertically = true`）。
      - `maxHeight` 決定：解決側余白 `availableSideSpace` が `Math.min(POPOVER_MIN_HEIGHT_PX, globalMaxHeight)` 以上なら `maxHeight = Math.min(globalMaxHeight, availableSideSpace)`、そうでなければ `maxHeight = globalMaxHeight`。`effectiveHeight = Math.min(popoverSize.height, maxHeight)`。
      - 4 辺厳密クランプ：`rawTop = resolvedVertical === 'bottom' ? triggerBottom + gap : triggerRect.top - gap - effectiveHeight`、`minTop = Math.min(margin, Math.max(0, viewport.height - effectiveHeight))`、`maxTop = Math.max(minTop, viewport.height - margin - effectiveHeight)`、`top = Math.round(Math.min(maxTop, Math.max(minTop, rawTop)))`。水平は `rawLeft = horizontalAlign === 'start' ? triggerRect.left : triggerRect.left + triggerRect.width - effectiveWidth`、`minLeft = Math.min(margin, Math.max(0, viewport.width - effectiveWidth))`、`maxLeft = Math.max(minLeft, viewport.width - margin - effectiveWidth)`、`left = Math.round(Math.min(maxLeft, Math.max(minLeft, rawLeft)))`。
      - 収容不変条件：いかなる有効入力でも `0 <= left`、`left + effectiveWidth <= viewport.width`、`0 <= top`、`top + effectiveHeight <= viewport.height`、`1 <= maxWidth`、`1 <= maxHeight` を常に満たす。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: 共通型 `ContextCategory`, `GraphEdgeAnchorMode`, `GraphEdgeDirection`, `OperationMode`, `RelativeTemporalExpressionKind`, `Result`, `TemporalBoundKind`, `TemporalExpressionKind`、および `D-37`（`WorkspaceSheetKind` 型契約のみ）。
- **交換境界**: 新たな画面・モーダレス作業台・実行前ガード・SVG テーマ・ホイールルーティング/フィット規則・ポータル配置規則・カタログ項目・人間向け表示規約を追加する場合は本部品の単一正本定義と契約テストを拡張する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**:
  1〜15. Rev.1〜Rev.18 記載のとおり。
  16. ポップオーバー配置計算（Flip/Clamp）を `U-18`（`UiDropdownMenu.tsx`）の React コンポーネント内に直接埋め込む案、または外部配置ライブラリ（Floating UI 等）を新規導入する案。
- **棄却理由**:
  16. `D-33` へ純粋関数 `computeAnchoredPopoverLayout` として切り出すことで、ゼロ外部依存のまま全エッジケース（狭幅 375px・トリガー画面外・極小ビューポート・非有限値）を Vitest で決定論的に 100% 検証でき、`U-18` の純粋 UI 責務と配置幾何責務を明確分離できるため。
- **改定履歴**:
  - Rev.1〜Rev.18: 前版記録のとおり。
  - Rev.19（v2.7・`REQ-195`, `REQ-197`）: ポータル描画ポップオーバー（`U-18`）向け純粋配置算出契約 `computeAnchoredPopoverLayout` および 4 定数（`POPOVER_VIEWPORT_MARGIN_PX` / `POPOVER_TRIGGER_GAP_PX` / `POPOVER_MIN_HEIGHT_PX` / `POPOVER_MAX_VIEWPORT_HEIGHT_RATIO`）・4 型（`AnchoredPopoverPlacement` / `AnchorRect` / `AnchoredPopoverLayoutInput` / `AnchoredPopoverLayout`）を追加。

## 6. ステータス（v2.7 Rev.19）
- **現在フェーズ**: v2.7 Rev.19 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
