/**
 * 部品 D-33: WorkspaceFlowAndWindowPolicy (Rev.8)
 * 参照IF定義書: docs/interfaces/D33-workspace-flow-and-window-policy.md
 * 所属抽象層: pure-logic-boundary (domain-config)
 */
import type { DomainErrorCode, OperationMode, Result } from '../common/contracts';
import {
  type ActionPreconditionInput,
  type ActionPreconditionResult,
  type AnchoredPopoverLayout,
  type AnchoredPopoverLayoutInput,
  type AnchoredPopoverPlacement,
  type AppSurfaceId,
  type AppTopPage,
  CANVAS_DEFAULT_ZOOM,
  CANVAS_DRAG_MOVE_THRESHOLD_PX,
  CANVAS_FIT_DEFAULT_MAX_SCALE,
  CANVAS_FIT_DEFAULT_PADDING_PX,
  CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX,
  CANVAS_HUD_TOP_SAFE_BOTH_FLOATING_PX,
  CANVAS_HUD_TOP_SAFE_ONE_FLOATING_PX,
  CANVAS_HUD_TOP_SAFE_PX,
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  CANVAS_NODE_MIN_MARGIN_PX,
  CANVAS_SHIFT_WHEEL_PAN_FACTOR,
  type CanvasCameraOffset,
  type CanvasCameraState,
  type CanvasDrawerMode,
  type CanvasFitBoundsInput,
  type CanvasFloatingMenuId,
  type CanvasHudDockState,
  type CanvasInteractionPolicy,
  type CanvasMenuDockMode,
  type CanvasPerspectiveMode,
  type CanvasSurfaceVisibility,
  type CanvasSvgThemeTokens,
  type CanvasWheelRoutingDecision,
  type CanvasWheelRoutingInput,
  type CanvasZoomInput,
  type CaseWorkflowMetrics,
  DEFAULT_CANVAS_HUD_DOCK_STATE,
  DEFAULT_MODELESS_HEIGHT_PX,
  DEFAULT_MODELESS_WIDTH_PX,
  DOCK_WINDOW_DEFAULT_SIZE_PX,
  DOCK_WINDOW_MAX_SIZE_PX,
  DOCK_WINDOW_MIN_SIZE_PX,
  type EntryPageRouteInput,
  type EntryPageRouteResolution,
  type GlobalHeaderLeftMenuSpec,
  type GraphNodeKind,
  type HumanFirstEntityLabelInput,
  type InteractiveCanvasWheelBehavior,
  type InteractiveViewportWheelDecision,
  type InteractiveViewportWheelInput,
  MAX_CONCURRENT_MODELESS_WINDOWS,
  type MaximizedViewportInsets,
  MODELESS_BASE_Z_INDEX,
  MODELESS_CASCADE_STEP_PX,
  MODELESS_MAX_HEIGHT_PX,
  MODELESS_MAX_WIDTH_PX,
  MODELESS_MIN_HEIGHT_PX,
  MODELESS_MIN_VISIBLE_HEADER_PX,
  MODELESS_MIN_WIDTH_PX,
  MODELESS_TILE_GAP_PX,
  MODELESS_TOP_SAFE_PX,
  MODELESS_VIEWPORT_MARGIN_PX,
  type MobileBottomTabSpec,
  type ModelessLaunchPlacementInput,
  type ModelessLaunchPlacementResolution,
  type ModelessWindowBounds,
  type ModelessWindowInstance,
  type ModelessWindowKind,
  type ModelessWindowPlacement,
  type ModeSettingsVisibility,
  type ModeSettingsVisibilityInput,
  type NodeContextAction,
  type NodeDragDeltaInput,
  type NodeDragPositionResult,
  type OpenModelessWindowRequest,
  type OverviewPresentationSpec,
  POPOVER_MAX_VIEWPORT_HEIGHT_RATIO,
  POPOVER_MIN_HEIGHT_PX,
  POPOVER_TRIGGER_GAP_PX,
  POPOVER_VIEWPORT_MARGIN_PX,
  type ResolvedPerspectiveSvgThemeTokens,
  type ScenarioRecommendation,
  type ScreenFormDisclosure,
  type ScreenFormDisclosureInput,
  type ScreenWorkflowSpec,
  type ShellPresentationModeInput,
  type ShellPresentationModeResolution,
  type ToolbarButtonGroupSpec,
  UNIFIED_SHELL_LAYOUT,
  type UnifiedBreadcrumbInput,
  type UnifiedBreadcrumbSegment,
  type UnifiedBreadcrumbTrail,
  type UnifiedShellInitialViewInput,
  type UnifiedShellInitialViewResolution,
  type UnifiedShellViewId,
  type UnifiedSidebarNavItem,
  type UserScenarioDescriptor,
  type ViewportRect,
  WORKSPACE_LAYER_Z_INDEX,
  type WorkspaceFlowAndWindowPolicy,
  type WorkspaceNavDescriptor,
  type WorkspaceTabKey,
} from './workspaceFlowAndWindowPolicy.contract';
import {
  WORKSPACE_SHEET_KIND_CATALOG,
  type WorkspaceSheetKind,
} from '../graph/workspaceSheetEngine.contract';

export { UNIFIED_SHELL_LAYOUT, WORKSPACE_LAYER_Z_INDEX };

const VALID_MODELESS_PLACEMENTS = new Set<ModelessWindowPlacement>([
  'canvas',
  'viewport',
  'dock-left',
  'dock-right',
  'dock-bottom',
]);

const VALID_WORKSPACE_SHEET_KINDS = new Set<WorkspaceSheetKind>(
  WORKSPACE_SHEET_KIND_CATALOG.map((item) => item.kind),
);

export function resolveModelessWindowLaunchPlacement(
  input: ModelessLaunchPlacementInput,
): Result<ModelessLaunchPlacementResolution> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return err('INVALID_INPUT', 'ModelessLaunchPlacementInput must be an object.', {
      field: 'input',
    });
  }
  if (typeof input.isPageTabActive !== 'boolean') {
    return err('INVALID_INPUT', 'isPageTabActive must be a boolean.', {
      field: 'isPageTabActive',
    });
  }
  if (typeof input.launchedFromWorkbenchWindow !== 'boolean') {
    return err('INVALID_INPUT', 'launchedFromWorkbenchWindow must be a boolean.', {
      field: 'launchedFromWorkbenchWindow',
    });
  }
  if (
    input.requestedPlacement !== undefined &&
    !VALID_MODELESS_PLACEMENTS.has(input.requestedPlacement)
  ) {
    return err('INVALID_INPUT', 'Unsupported ModelessWindowPlacement.', {
      field: 'requestedPlacement',
    });
  }
  if (input.activeSheetKind !== null && !VALID_WORKSPACE_SHEET_KINDS.has(input.activeSheetKind)) {
    return err('INVALID_INPUT', 'Unsupported activeSheetKind.', {
      field: 'activeSheetKind',
    });
  }

  const requested = input.requestedPlacement ?? 'viewport';
  if (requested !== 'canvas') {
    return ok({
      placement: requested,
      originSheetId: null,
    });
  }

  const trimmedSheetId = typeof input.activeSheetId === 'string' ? input.activeSheetId.trim() : '';
  if (
    !input.isPageTabActive &&
    !input.launchedFromWorkbenchWindow &&
    input.activeSheetKind === 'relation-map' &&
    trimmedSheetId.length > 0
  ) {
    return ok({
      placement: 'canvas',
      originSheetId: trimmedSheetId,
    });
  }

  return ok({
    placement: 'viewport',
    originSheetId: null,
  });
}

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(
  code: DomainErrorCode,
  message: string,
  extra?: { readonly field?: string },
): Result<never> {
  return {
    ok: false,
    error: extra?.field ? { code, message, field: extra.field } : { code, message },
  };
}

const VALID_TOP_PAGES = new Set<AppTopPage>(['landing', 'app', 'help']);

const VALID_LEGACY_TABS = new Set<WorkspaceTabKey>(['graph', 'payments', 'output', 'settings']);

const UNIFIED_SIDEBAR_ITEMS: readonly UnifiedSidebarNavItem[] = [
  // Scope 1: 現在のワークスペース (8項目)
  {
    viewId: 'graph',
    scope: 'workspace',
    scopeLabel: '現在のワークスペース',
    label: 'ノードキャンバス',
    shortLabel: 'キャンバス',
    description: '主張・出来事・原本証跡・人物・法令をノードと関連線で視覚的に整理します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'graph',
    legacySubTab: null,
  },
  {
    viewId: 'evidence',
    scope: 'workspace',
    scopeLabel: '現在のワークスペース',
    label: '証跡・文書・チャット',
    shortLabel: '証跡・文書',
    description: '原本証跡の登録・黒塗り・矢印注釈・OCR・作成文書・チャット比較を一元管理します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'graph',
    legacySubTab: 'evidence',
  },
  {
    viewId: 'timeline',
    scope: 'workspace',
    scopeLabel: '現在のワークスペース',
    label: '時系列・相関図・期限',
    shortLabel: '時系列・相関',
    description: '出来事年表の監査履歴、当事者・組織の相関図、消滅時効や提出期限を管理します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'graph',
    legacySubTab: 'timeline',
  },
  {
    viewId: 'payments',
    scope: 'workspace',
    scopeLabel: '現在のワークスペース',
    label: '契約・金銭精算',
    shortLabel: '契約・金銭',
    description: '請求元金・入金履歴・遅延損害金・印紙代や郵券を円単位の整数で試算します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'payments',
    legacySubTab: null,
  },
  {
    viewId: 'law-ai',
    scope: 'workspace',
    scopeLabel: '現在のワークスペース',
    label: '法令・AI 検証',
    shortLabel: '法令・AI',
    description: 'e-Gov 法令検索・条文クリップ・事件類型チェック・9種AI検証を実行します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'graph',
    legacySubTab: 'law-ai',
  },
  {
    viewId: 'output',
    scope: 'workspace',
    scopeLabel: '現在のワークスペース',
    label: '提出・催告・共有',
    shortLabel: '提出・共有',
    description:
      '内容証明・e内容証明（.docx）・答弁書たたき台・PDF/ZIP出力・限定共有を作成します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'output',
    legacySubTab: null,
  },
  {
    viewId: 'workspace-settings',
    scope: 'workspace',
    scopeLabel: '現在のワークスペース',
    label: 'ワークスペース設定',
    shortLabel: '事案設定',
    description:
      'このワークスペースの名称・類型・提出先裁判所・仮名辞書ルール・保存先例外を管理します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'workspace-settings',
  },
  {
    viewId: 'workspace-trash',
    scope: 'workspace',
    scopeLabel: '現在のワークスペース',
    label: 'ゴミ箱・削除',
    shortLabel: 'ゴミ箱',
    description:
      '削除保留中のノードや証跡を確認して復元、または現物目視＋パスフレーズ確認後に完全消去します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'workspace-trash',
  },
  // Scope 2: 共通 ⇄ 事案（横断管理） (5項目)
  {
    viewId: 'cross-pseudonyms',
    scope: 'cross-scope',
    scopeLabel: '共通 ⇄ 事案（横断管理）',
    label: '仮名ルール横断管理',
    shortLabel: '仮名横断',
    description:
      '全ワークスペース共通と各ワークスペース間で仮名ルールを一覧比較し、移動・独立コピーします。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'ai-pseudo',
  },
  {
    viewId: 'cross-actors',
    scope: 'cross-scope',
    scopeLabel: '共通 ⇄ 事案（横断管理）',
    label: '人物・組織横断管理',
    shortLabel: '人物横断',
    description:
      '共通マスタと各ワークスペース間で当事者・企業・銀行口座メモを横断管理・相互移設します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'global-master',
  },
  {
    viewId: 'cross-laws',
    scope: 'cross-scope',
    scopeLabel: '共通 ⇄ 事案（横断管理）',
    label: '保存法令横断管理',
    shortLabel: '法令横断',
    description: '全事案共通と各ワークスペース間で保存法令クリップを移動・独立コピーします。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'global-master',
  },
  {
    viewId: 'cross-assets',
    scope: 'cross-scope',
    scopeLabel: '共通 ⇄ 事案（横断管理）',
    label: '基礎証跡・文書横断管理',
    shortLabel: '基礎資料横断',
    description:
      '本人確認資料や基本契約書などの基礎証跡・作成文書を共通と各ワークスペース間で移設します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'global-master',
  },
  {
    viewId: 'cross-templates',
    scope: 'cross-scope',
    scopeLabel: '共通 ⇄ 事案（横断管理）',
    label: 'テンプレート・AI 指示集',
    shortLabel: '雛形・指示集',
    description: '書面テンプレートと再利用可能な AI 指示集を作成・適用し、事案横断で再利用します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'global-master',
  },
  // Scope 3: 全体設定・金庫 (3項目)
  {
    viewId: 'global-ai',
    scope: 'global',
    scopeLabel: '全体設定・金庫',
    label: 'AI 設定・相談履歴',
    shortLabel: 'AI設定',
    description: 'BYO-AI・ローカルLLMの接続診断・推論パラメータ・相談履歴を一元管理します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'ai-pseudo',
  },
  {
    viewId: 'global-sync',
    scope: 'global',
    scopeLabel: '全体設定・金庫',
    label: '同期・バックアップ',
    shortLabel: '同期・保管',
    description:
      '暗号化バックアップの書き出し/復元・クラウド保存先連携・事案別保存先一覧を管理します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'sync',
  },
  {
    viewId: 'global-vault',
    scope: 'global',
    scopeLabel: '全体設定・金庫',
    label: '金庫・セキュリティ',
    shortLabel: '金庫・安全',
    description:
      'マスターパスフレーズ再認証タイマー・自動ロック・Argon2id強度・復旧鍵を管理します。',
    requiresUnlockedVault: true,
    urlPath: '/app',
    legacyTab: 'settings',
    legacySubTab: 'security-trash',
  },
  // Scope 4: 操作ガイド・概要 (6項目)
  {
    viewId: 'help-guide',
    scope: 'guide',
    scopeLabel: '操作ガイド・概要',
    label: '操作ガイド',
    shortLabel: '操作ガイド',
    description: '初期導入から証跡保全・ノード整理・提出出力までの基本手順を確認します。',
    requiresUnlockedVault: false,
    urlPath: '/help',
    legacyTab: null,
    legacySubTab: null,
  },
  {
    viewId: 'help-security',
    scope: 'guide',
    scopeLabel: '操作ガイド・概要',
    label: '暗号・セキュリティ仕様',
    shortLabel: '暗号仕様',
    description: 'Argon2id・3層鍵階層・二重カスケード暗号・SHA二重ハッシュの保護仕様を確認します。',
    requiresUnlockedVault: false,
    urlPath: '/help',
    legacyTab: null,
    legacySubTab: null,
  },
  {
    viewId: 'help-modes',
    scope: 'guide',
    scopeLabel: '操作ガイド・概要',
    label: '運用モード比較・セルフホスト',
    shortLabel: '運用モード',
    description:
      'ローカル専用・BYOクラウド・BYO Firebase・オーナー専用モードの違いと導入手順を確認します。',
    requiresUnlockedVault: false,
    urlPath: '/help',
    legacyTab: null,
    legacySubTab: null,
  },
  {
    viewId: 'help-faq',
    scope: 'guide',
    scopeLabel: '操作ガイド・概要',
    label: 'よくある質問・免責',
    shortLabel: 'FAQ・免責',
    description:
      'トラブルシューティング、よくある質問、および弁護士法72条に関する免責事項を確認します。',
    requiresUnlockedVault: false,
    urlPath: '/help',
    legacyTab: null,
    legacySubTab: null,
  },
  {
    viewId: 'overview',
    scope: 'guide',
    scopeLabel: '操作ガイド・概要',
    label: '製品概要・始め方',
    shortLabel: '製品概要',
    description: '証拠番のゼロナレッジ暗号化設計・主な機能・導入手順を確認します。',
    requiresUnlockedVault: false,
    urlPath: '/',
    legacyTab: null,
    legacySubTab: null,
  },
  {
    viewId: 'guest-share',
    scope: 'guide',
    scopeLabel: '操作ガイド・概要',
    label: '共有パックを開く',
    shortLabel: '共有を開く',
    description: '受け取った限定共有リンクやオフライン共有HTMLを安全に復号して閲覧します。',
    requiresUnlockedVault: false,
    urlPath: '/app',
    legacyTab: null,
    legacySubTab: null,
  },
] as const;

const UNIFIED_ITEM_BY_VIEW_ID = new Map<UnifiedShellViewId, UnifiedSidebarNavItem>(
  UNIFIED_SIDEBAR_ITEMS.map((item) => [item.viewId, item]),
);

const GLOBAL_HEADER_LEFT_MENUS: readonly GlobalHeaderLeftMenuSpec[] = [
  {
    id: 'lock',
    order: 1,
    iconOnly: true,
    ariaLabel: 'ロックと画面保護メニューを開く',
    title: '画面保護・ロック',
    description: '離席時の簡易目隠し（プライバシーカバー）または完全金庫ロックを選択します。',
    triggersImmediateAction: false,
    opensExplanatoryMenu: true,
  },
  {
    id: 'name-display',
    order: 2,
    iconOnly: true,
    ariaLabel: '実名・仮名表示モードメニューを開く',
    title: '実名・仮名表示',
    description:
      '画面上の氏名・企業名を仮名マスク表示するか、本人確認後に実名表示するかを選びます。',
    triggersImmediateAction: false,
    opensExplanatoryMenu: true,
  },
  {
    id: 'reauth',
    order: 3,
    iconOnly: true,
    ariaLabel: '再認証タイマー設定メニューを開く',
    title: '再認証タイマー',
    description: '実名表示やプライバシー解除のパスフレーズ省略時間を状況に合わせて切り替えます。',
    triggersImmediateAction: false,
    opensExplanatoryMenu: true,
  },
  {
    id: 'auto-lock',
    order: 4,
    iconOnly: true,
    ariaLabel: '自動ロック（Zeroize）タイマー設定メニューを開く',
    title: '自動ロック（鍵消去）タイマー',
    description:
      '無操作が続いたときにメモリ上の暗号鍵を自動破棄（Zeroize）して金庫を完全ロックするまでの時間を設定します。',
    triggersImmediateAction: false,
    opensExplanatoryMenu: true,
  },
  {
    id: 'workspace',
    order: 5,
    iconOnly: false,
    ariaLabel: 'ワークスペース切替・新規作成メニューを開く',
    title: 'ワークスペース',
    description: '現在作業中の事案ワークスペースを切り替えるか、新しいワークスペースを作成します。',
    triggersImmediateAction: false,
    opensExplanatoryMenu: true,
  },
  {
    id: 'current-menu',
    order: 6,
    iconOnly: false,
    ariaLabel: '現在の画面メニューとクイック移動を開く',
    title: '選択メニュー',
    description: '現在開いている機能の説明を確認し、関連する画面へ素早く移動します。',
    triggersImmediateAction: false,
    opensExplanatoryMenu: true,
  },
] as const;

const MOBILE_BOTTOM_TABS: readonly MobileBottomTabSpec[] = [
  {
    id: 'mobile-tab-graph',
    label: 'キャンバス',
    targetViewId: 'graph',
    isQuickAddAction: false,
    minTouchTargetPx: 44,
  },
  {
    id: 'mobile-tab-evidence',
    label: '証跡',
    targetViewId: 'evidence',
    isQuickAddAction: false,
    minTouchTargetPx: 44,
  },
  {
    id: 'mobile-tab-quick-add',
    label: '追加',
    targetViewId: null,
    isQuickAddAction: true,
    minTouchTargetPx: 44,
  },
  {
    id: 'mobile-tab-timeline',
    label: '時系列',
    targetViewId: 'timeline',
    isQuickAddAction: false,
    minTouchTargetPx: 44,
  },
  {
    id: 'mobile-tab-output',
    label: '提出',
    targetViewId: 'output',
    isQuickAddAction: false,
    minTouchTargetPx: 44,
  },
] as const;

const VALID_CANVAS_PERSPECTIVES = new Set<CanvasPerspectiveMode>([
  'relation',
  'timeline',
  'actor',
  'claims',
]);

const VALID_INTERACTIVE_WHEEL_BEHAVIORS = new Set<InteractiveCanvasWheelBehavior>([
  'zoom',
  'scroll-unless-modifier',
]);

const CANVAS_INTERACTION_HINTS: Readonly<Record<CanvasPerspectiveMode, string>> = {
  relation:
    '空き領域の左ドラッグ・中/右ドラッグ・Space+左ドラッグで移動 · ホイールで拡大縮小（20〜300%） · ノード左ドラッグで配置',
  timeline:
    '左/中/右ドラッグ・Space+左ドラッグで移動 · ホイールで拡大縮小（20〜300%） · Shift+ホイールで横移動',
  actor:
    '左/中/右ドラッグ・Space+左ドラッグで移動 · ホイールで拡大縮小（20〜300%） · Shift+ホイールで横移動',
  claims:
    '左/中/右ドラッグ・Space+左ドラッグで移動 · ホイールで拡大縮小（20〜300%） · 争点レーン自動整列中',
};

const TOOLBAR_BUTTON_GROUPS: readonly ToolbarButtonGroupSpec[] = [
  {
    role: 'nav-segment',
    label: '視点・画面切替',
    purposeSummary: '現在の表示視点やサブビューを切り替える下線タブバー（ボタン表現不使用）',
    presentation: 'underline-tab',
    isButtonShape: false,
    containerStyle: 'underline-tab-bar',
    visualTone: 'underline-navy',
    maxPrimaryPerBar: null,
  },
  {
    role: 'primary-create',
    label: '新規登録・主実行',
    purposeSummary: 'その画面の主たる追加・登録・出力実行を担う主要アクション（1バー最大1件）',
    presentation: 'action-button',
    isButtonShape: true,
    containerStyle: 'standalone',
    visualTone: 'navy-solid',
    maxPrimaryPerBar: 1,
  },
  {
    role: 'workbench-launch',
    label: '専門作業台・補助起動',
    purposeSummary: 'モーダレス専門作業台や関連データ配置を開く起動ボタン群',
    presentation: 'action-button',
    isButtonShape: true,
    containerStyle: 'standalone',
    visualTone: 'indigo-tint',
    maxPrimaryPerBar: null,
  },
  {
    role: 'panel-toggle',
    label: 'パネル・ドロワー開閉',
    purposeSummary: '一覧・要確認・チェックなどの補助パネルを表示切替するトグルスイッチ群',
    presentation: 'toggle-switch',
    isButtonShape: false,
    containerStyle: 'switch-or-link',
    visualTone: 'switch-slate',
    maxPrimaryPerBar: null,
  },
  {
    role: 'filter-toggle',
    label: '種別絞り込み',
    purposeSummary: '表示対象を種別や条件で絞り込むインラインフィルタ（ボタン枠不使用）',
    presentation: 'inline-filter',
    isButtonShape: false,
    containerStyle: 'inline-filter-strip',
    visualTone: 'inline-filter',
    maxPrimaryPerBar: null,
  },
  {
    role: 'export-utility',
    label: '出力・補助ツール',
    purposeSummary: 'Mermaid・Markdown・外部出力などの補助ユーティリティ群',
    presentation: 'action-button',
    isButtonShape: true,
    containerStyle: 'utility-divider',
    visualTone: 'dashed-quiet',
    maxPrimaryPerBar: null,
  },
  {
    role: 'quiet-utility',
    label: '検索・表示・ヘルプ',
    purposeSummary: '検索・文字サイズ・ヘルプ等の静穏なゴーストリンク操作',
    presentation: 'ghost-link',
    isButtonShape: false,
    containerStyle: 'ghost-link',
    visualTone: 'ghost-quiet',
    maxPrimaryPerBar: null,
  },
  {
    role: 'privacy-toggle',
    label: 'プライバシー保護切替',
    purposeSummary: 'ライブ仮名表示など実名漏洩ガードの有効/無効切替スイッチ',
    presentation: 'toggle-switch',
    isButtonShape: false,
    containerStyle: 'switch-or-link',
    visualTone: 'switch-amber',
    maxPrimaryPerBar: null,
  },
  {
    role: 'danger-action',
    label: 'セキュリティ・破壊的操作',
    purposeSummary: '即時ロック・削除・初期化などの高注意セキュリティ操作',
    presentation: 'action-button',
    isButtonShape: true,
    containerStyle: 'standalone',
    visualTone: 'rose-danger',
    maxPrimaryPerBar: null,
  },
];

const VALID_OPERATION_MODES = new Set<OperationMode>([
  'mode-a-local',
  'mode-b-byo-cloud',
  'mode-c1-byo-firebase',
  'mode-c2-owner-firebase',
]);

const VALID_NODE_KINDS = new Set<GraphNodeKind | 'canvas-empty'>([
  'claim',
  'fact',
  'context',
  'evidence',
  'document',
  'message',
  'actor',
  'agreement',
  'transaction',
  'law',
  'deadline',
  'canvas-empty',
]);

const ALL_MODELESS_KINDS: readonly ModelessWindowKind[] = [
  'claim-editor',
  'evidence-quick-ingest',
  'event-quick-record',
  'context-quick-record',
  'deadline-quick-record',
  'actor-quick-register',
  'agreement-quick-register',
  'transaction-quick-record',
  'org-relation-record',
  'doc-quick-create',
  'entity-full-editor',
  'edge-editor',
  'actor-editor',
  'node-connections',
  'node-detail',
  'edge-connect',
  'node-flag',
  'existing-entity-place',
  'mermaid-export',
  'scenario-guide',
  'evidence-workbench',
  'document-workbench',
  'chat-workbench',
  'actor-dossier',
  'timeline-workbench',
  'org-chart-workbench',
  'law-research',
  'ai-checklist-workbench',
];

const VALID_MODELESS_KINDS = new Set<ModelessWindowKind>(ALL_MODELESS_KINDS);

const VALID_PLACEMENTS = new Set<ModelessWindowPlacement>([
  'canvas',
  'viewport',
  'dock-left',
  'dock-right',
  'dock-bottom',
]);

const VALID_DRAWER_MODES = new Set<CanvasDrawerMode>([
  'none',
  'node-list',
  'audit',
  'checklist-ai',
]);

const VALID_SURFACES = new Set<AppSurfaceId>([
  'landing',
  'vault-gate',
  'help',
  'graph',
  'payments',
  'output',
  'settings',
]);

const NAVIGATION_DESCRIPTORS: readonly WorkspaceNavDescriptor[] = [
  {
    tab: 'graph',
    group: 'organize',
    groupLabel: '主軸ワークスペース',
    label: 'ノード編集',
    shortLabel: 'ノード',
    responsibilitySummary:
      '関係マップ・時系列・人物相関・争点認否の4視点で全10種ノードを編集し、証跡・文書・法令・AIをモーダレス完結で扱う',
    isPrimaryWorkspace: true,
  },
  {
    tab: 'payments',
    group: 'finance',
    groupLabel: '計算・精算',
    label: '金銭・損害計算',
    shortLabel: '金銭',
    responsibilitySummary:
      '返済予定表の消込・遅延損害金・印紙代・60万円少額訴訟判定および銀行明細一括取込を行う',
    isPrimaryWorkspace: false,
  },
  {
    tab: 'output',
    group: 'output',
    groupLabel: '対外アクション',
    label: '提出・催告・共有',
    shortLabel: '提出',
    responsibilitySummary:
      '内容証明郵便・簡易裁判所提出パッケージ（mints/PDF）・弁護士E2EE共有・期日メモを手続順に作成する',
    isPrimaryWorkspace: false,
  },
  {
    tab: 'settings',
    group: 'manage',
    groupLabel: '管理・保護',
    label: '金庫・設定',
    shortLabel: '設定',
    responsibilitySummary:
      'モード別クラウド同期とバックアップ、共通ライブラリ(GLK)、BYO-AI・仮名辞書、セキュリティ・統合ゴミ箱を管理する',
    isPrimaryWorkspace: false,
  },
];

const SCREEN_WORKFLOW_SPECS: readonly ScreenWorkflowSpec[] = [
  {
    surface: 'landing',
    title: 'ランディングページ',
    primarySurfaceSummary: '証拠番でできること・安心設計・最短開始CTAを初回訪問者へ提示する',
    subViews: [
      {
        id: 'overview',
        label: '概要',
        responsibility: '価値提案・3つの約束・今すぐ始めるCTA・ヘルプ導線',
        defaultExpandedCreationForm: 'never',
      },
    ],
    alwaysVisibleItems: [
      '価値提案ヒーロー',
      'ノード主軸4視点の概要',
      '今すぐ始めるCTA',
      'ヘルプページリンク',
    ],
    onDemandItems: ['バックアップ復元への遷移', '共有パック復号への遷移'],
    contextualModelessKinds: [],
  },
  {
    surface: 'vault-gate',
    title: '暗号化金庫ゲート',
    primarySurfaceSummary: '利用状態に応じた単一ゲート（解錠のみ／新規開始のみ）で最短進入する',
    subViews: [
      {
        id: 'unlock',
        label: '金庫を解錠',
        responsibility: '既存ローカル金庫へのパスフレーズ解錠',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'create',
        label: '新しく始める',
        responsibility: 'パスフレーズ設定のみで標準ローカル金庫を即作成',
        defaultExpandedCreationForm: 'when-empty',
      },
      {
        id: 'recover',
        label: '復旧・復元',
        responsibility: '24語リカバリーキーによるパスフレーズ再設定と暗号化バックアップ復元',
        defaultExpandedCreationForm: 'when-empty',
      },
    ],
    alwaysVisibleItems: ['状態別単一パスフレーズフォーム', '安全上の最小注記'],
    onDemandItems: [
      '24語リカバリー復旧',
      'バックアップファイル復元',
      'この端末の金庫を完全削除して初期化',
      'ヘルプ・共有パックリンク',
    ],
    contextualModelessKinds: [],
  },
  {
    surface: 'help',
    title: 'ヘルプ・技術仕様',
    primarySurfaceSummary:
      '使い方・暗号技術仕様・運用モードとセルフホスト・弁護士法72条免責を提供する',
    subViews: [
      {
        id: 'guide',
        label: '使い方ガイド',
        responsibility: '4ステップの基本操作とノード多角視点の解説',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'tech-spec',
        label: 'セキュリティ・技術仕様',
        responsibility: 'Argon2id・3層鍵階層・二重カスケードAEAD・SHA-256/512原本保全の仕様',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'self-host',
        label: '同期モード・セルフホスト',
        responsibility: 'Mode A/B/C-1/C-2 の違いとクラウド設定・PWA導入手順',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'disclaimer',
        label: '免責事項',
        responsibility: '弁護士法72条に関する免責とデータ自己管理責任の明示',
        defaultExpandedCreationForm: 'never',
      },
    ],
    alwaysVisibleItems: ['セクション目次', 'ワークスペース/トップへの戻り導線', '本文ドキュメント'],
    onDemandItems: ['PWAインストール案内'],
    contextualModelessKinds: [],
  },
  {
    surface: 'graph',
    title: 'ノード編集ワークスペース（主軸）',
    primarySurfaceSummary:
      '全10種エンティティを関係マップ・時系列・人物相関・争点認否の4視点で俯瞰し、選択ノードから全作業をモーダレス完結する',
    subViews: [
      {
        id: 'relation',
        label: '関係マップ',
        responsibility:
          '自由配置キャンバス上でノード間の因果・裏付け・反論・金銭流・適用法令を接続',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'timeline',
        label: '時系列',
        responsibility:
          '日付付ノードを時間軸へ自動整列し、無日付関連ノード（人物・法令・主張）で強調絞り込み',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'actor',
        label: '人物・相関',
        responsibility: '人物・法人ノード中心に関係ノードと組織相関を展開し、人物カルテへ直結',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'claims',
        label: '争点・認否',
        responsibility: '主張ノードごとの裏付け証跡・法令・事実の充足状況と立証不足を一覧可視化',
        defaultExpandedCreationForm: 'never',
      },
    ],
    alwaysVisibleItems: ['4視点切替バー', 'ノードキャンバス', '選択ノードコンテキスト操作バー'],
    onDemandItems: [
      '全ノード一覧・絞り込みドロワー',
      '立証監査ドロワー',
      '準備チェック＆AI相談ドロワー',
      '全22種モーダレス作業台',
    ],
    contextualModelessKinds: ALL_MODELESS_KINDS,
  },
  {
    surface: 'payments',
    title: '金銭・損害計算',
    primarySurfaceSummary:
      '消込台帳と遅延損害金・60万円少額訴訟判定を主面とし、合意・取引・明細取込を連動させる',
    subViews: [
      {
        id: 'ledger',
        label: '消込台帳・損害計算',
        responsibility: '未回収元本・遅延損害金・印紙代・60万円判定とM:N充当',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'contracts',
        label: '合意・請求根拠',
        responsibility: '契約条件（分割・利息・遅延損害金率）と支払予定の管理',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'bank-import',
        label: '入出金実績・明細取込',
        responsibility: '取引ログ閲覧と銀行CSV/通帳OCR一括取込・残高連続性検算',
        defaultExpandedCreationForm: 'never',
      },
    ],
    alwaysVisibleItems: ['未回収元本・遅延損害金・60万円判定KPI', '消込台帳'],
    onDemandItems: [
      '合意登録モーダレス',
      '取引記録モーダレス',
      '60万円超過時の一部請求シミュレーター',
      'うるう年算定条件',
    ],
    contextualModelessKinds: ['agreement-quick-register', 'transaction-quick-record'],
  },
  {
    surface: 'output',
    title: '提出・催告・共有',
    primarySurfaceSummary:
      '訴訟前（内容証明・e内容証明）→ 裁判所提出（全国705庁＋号証＋mints）→ 弁護士共有・プレゼン → 期日メモを手続順に実行する',
    subViews: [
      {
        id: 'certified',
        label: '内容証明（書面）',
        responsibility: '20字×26行レイアウト整形・文字数検証・発送用出力',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'e-certified',
        label: 'e内容証明（電子）',
        responsibility:
          '日本郵便e内容証明の公式制約検査（5枚・余白1.5/7cm・10.5〜145pt・図表禁止）と .docx 直接書出',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'package',
        label: '裁判所提出パッケージ',
        responsibility:
          '提出先裁判所（全705庁）確認・立場/正本副本選択・号証採番・PDF/mints ZIP出力',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'share',
        label: '弁護士相談・限定共有',
        responsibility: '仮名化E2EE共有パック生成・対面プレゼンモード・受信共有パック復号',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'hearing',
        label: '期日・強制執行メモ',
        responsibility: '期日当日の主張要旨カンペと判決後の強制執行準備チェック',
        defaultExpandedCreationForm: 'never',
      },
    ],
    alwaysVisibleItems: ['手続段階別5タブ', '現在段階の主操作パネル'],
    onDemandItems: [
      '立場・正本副本設定（提出パッケージ内限定）',
      '対面プレゼン全画面',
      '受信共有パック復号画面',
    ],
    contextualModelessKinds: ['doc-quick-create'],
  },
  {
    surface: 'settings',
    title: '金庫・設定',
    primarySurfaceSummary:
      '現在の運用モードに必要な同期・保護・共通ライブラリ・統合ゴミ箱だけを表示する',
    subViews: [
      {
        id: 'sync',
        label: '同期・バックアップ',
        responsibility:
          '運用モード切替・ローカル完全暗号化バックアップ・該当モードのみのクラウド連携設定',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'global-master',
        label: '共通ライブラリ (GLK)',
        responsibility: '全事案共通の書面テンプレート・AI指示集・共通基礎証跡/文書管理',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'ai-pseudo',
        label: 'BYO-AI・仮名辞書',
        responsibility: '自分のAIプロファイル設定とライブ仮名置換ルール辞書管理',
        defaultExpandedCreationForm: 'never',
      },
      {
        id: 'security-trash',
        label: 'セキュリティ・ゴミ箱',
        responsibility:
          '自動ロック・パスフレーズ/Argon2id変更・原本SHA検証・全9種統合ゴミ箱・法令キャッシュ・シュレッディング',
        defaultExpandedCreationForm: 'never',
      },
    ],
    alwaysVisibleItems: ['管理カテゴリ4タブ', '運用モード連動パネル'],
    onDemandItems: [
      'クラウド間移行・事案別優先クラウド（複数プロバイダ有効時のみ）',
      '事案完全消去確認',
      'この端末の金庫を完全削除・初期化確認',
    ],
    contextualModelessKinds: [],
  },
];

const USER_SCENARIOS: readonly UserScenarioDescriptor[] = [
  {
    id: 'intake-first-case',
    group: 'organize',
    title: 'まず事件の出来事をノード化する',
    userGoal: '最初の出来事・人物・証跡をノード編集画面へ登録し、関係マップと時系列を立ち上げる',
    whenToUse: '新規事案を作成した直後・まだノードが0件のとき',
    targetTab: 'graph',
    targetSubTab: 'relation',
    quickModelessKind: 'event-quick-record',
  },
  {
    id: 'build-claims-and-proof',
    group: 'organize',
    title: '争点・主張と裏付け証拠を結ぶ',
    userGoal: '主張ノードを起票し、証跡・法令・出来事ノードと結線して立証不足を解消する',
    whenToUse: '主張が未作成、または裏付け未接続の主張があるとき',
    targetTab: 'graph',
    targetSubTab: 'claims',
    quickModelessKind: 'claim-editor',
  },
  {
    id: 'collect-originals-and-chat',
    group: 'organize',
    title: '原本証跡・チャットを取り込み保全する',
    userGoal:
      '原本を非改変二重ハッシュで登録し、ノード画面のモーダレス作業台で黒塗り・OCR・名寄せを行う',
    whenToUse: '契約書・振込明細・LINE履歴などの一次資料を追加するとき',
    targetTab: 'graph',
    targetSubTab: 'relation',
    quickModelessKind: 'evidence-quick-ingest',
  },
  {
    id: 'organize-timeline-and-actors',
    group: 'organize',
    title: '時系列視点と人物相関で経緯を確認する',
    userGoal:
      'ノード画面の時系列視点で出来事・法的期限の順序を確認し、人物ノードから関与履歴を辿る',
    whenToUse: '期限超過があるとき、または時系列と関係者の流れを整理したいとき',
    targetTab: 'graph',
    targetSubTab: 'timeline',
    quickModelessKind: 'event-quick-record',
  },
  {
    id: 'reconcile-money-and-damages',
    group: 'finance',
    title: '金銭の消込・遅延損害金・60万円判定を行う',
    userGoal: '契約条件と入出金実績を消込し、未回収元本・遅延損害金・印紙代を整数円で確定する',
    whenToUse: '未払金・分割返済・銀行明細CSV取込や少額訴訟上限を確認するとき',
    targetTab: 'payments',
    targetSubTab: 'ledger',
    quickModelessKind: 'transaction-quick-record',
  },
  {
    id: 'research-law-and-ai-audit',
    group: 'organize',
    title: 'e-Gov法令の紐付けとBYO-AI反論検証を行う',
    userGoal:
      'ノード画面から法令検索・証拠収集チェックリスト・BYO-AI相談を開き、主張の抜け漏れを点検する',
    whenToUse: '根拠条文を追加したいとき、または提出前の論理検証を行いたいとき',
    targetTab: 'graph',
    targetSubTab: 'claims',
    quickModelessKind: 'law-research',
  },
  {
    id: 'prepare-submission-and-share',
    group: 'output',
    title: '内容証明・裁判所提出・弁護士共有を出力する',
    userGoal:
      '手続段階に応じて内容証明・提出先簡裁パッケージ（mints/PDF）・E2EE弁護士共有を生成する',
    whenToUse: '相手方への催告、裁判所提出、弁護士初回相談の準備を行うとき',
    targetTab: 'output',
    targetSubTab: 'package',
    quickModelessKind: null,
  },
  {
    id: 'manage-vault-and-sync',
    group: 'manage',
    title: '暗号化バックアップ・同期・ゴミ箱を管理する',
    userGoal:
      '運用モードに応じた同期設定・バックアップ・仮名辞書・統合ゴミ箱・セキュリティ監査を行う',
    whenToUse: '端末移行・クラウド同期有効化・削除データの復元や完全消去を行うとき',
    targetTab: 'settings',
    targetSubTab: 'sync',
    quickModelessKind: null,
  },
];

const NODE_ACTIONS_BY_CONTEXT: Record<
  GraphNodeKind | 'canvas-empty',
  readonly NodeContextAction[]
> = {
  'canvas-empty': [
    {
      id: 'empty-add-event',
      label: '+ 出来事を記録',
      description: '事実の出来事をモーダレスで記録し、マップと時系列へ即配置する',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'event-quick-record' },
    },
    {
      id: 'empty-add-claim',
      label: '+ 主張を起票',
      description: '主張・争点ノードを作成して立証構造の軸を立てる',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'claim-editor' },
    },
    {
      id: 'empty-add-evidence',
      label: '+ 原本証跡を登録',
      description: 'ファイル・スクショを二重ハッシュ保全してノード化する',
      primary: false,
      launch: { kind: 'modeless-window', windowKind: 'evidence-quick-ingest' },
    },
    {
      id: 'empty-search-law',
      label: '+ 法令を検索して追加',
      description: 'e-Gov法令APIから条文を検索し、法令ノードとして追加する',
      primary: false,
      launch: { kind: 'modeless-window', windowKind: 'law-research' },
    },
    {
      id: 'empty-open-checklist',
      label: '準備チェック＆AI相談',
      description: '事件類型別の不足資料チェックとBYO-AI検証をモーダレスで開く',
      primary: false,
      launch: { kind: 'modeless-window', windowKind: 'ai-checklist-workbench' },
    },
  ],
  claim: [
    {
      id: 'claim-edit',
      label: '主張・認否を編集',
      description: '主張文・認否ステータス・基準日をモーダレスで編集する',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'claim-editor' },
    },
    {
      id: 'claim-add-evidence',
      label: '裏付け証跡を追加接続',
      description: '原本証跡を登録し、この主張へ裏付け線で自動接続する',
      primary: true,
      launch: {
        kind: 'modeless-window',
        windowKind: 'evidence-quick-ingest',
        autoConnectEdge: { edgeType: 'supports', direction: 'from-new-to-origin' },
      },
    },
    {
      id: 'claim-add-law',
      label: '根拠法令を検索接続',
      description: 'e-Gov法令検索を開き、条文を法令ノードとしてこの主張へ紐付ける',
      primary: false,
      launch: { kind: 'modeless-window', windowKind: 'law-research' },
    },
    {
      id: 'claim-ai-audit',
      label: 'BYO-AIで反論検証',
      description: 'この主張の抜け漏れ・想定反論をモーダレスで検証する',
      primary: false,
      launch: { kind: 'modeless-window', windowKind: 'ai-checklist-workbench' },
    },
    {
      id: 'claim-connect',
      label: '既存ノードへ接続',
      description: 'キャンバス上の別ノードへ裏付け・反論・法令線を結ぶ',
      primary: false,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'supports' },
    },
  ],
  fact: [
    {
      id: 'fact-edit',
      label: '出来事を編集・追加',
      description: '日時・内容・監査履歴をモーダレスで編集・記録する',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'event-quick-record' },
    },
    {
      id: 'fact-attach-evidence',
      label: '裏付け証跡を添付',
      description: '原本証跡を登録し、この出来事へ自動接続する',
      primary: true,
      launch: {
        kind: 'modeless-window',
        windowKind: 'evidence-quick-ingest',
        autoConnectEdge: { edgeType: 'supports', direction: 'from-new-to-origin' },
      },
    },
    {
      id: 'fact-open-timeline-workbench',
      label: '詳細年表・編集監査履歴を開く',
      description: '詳細年表作業台で編集差分履歴・無日付A–B間挿入・期限一覧を操作する',
      primary: false,
      launch: { kind: 'modeless-window', windowKind: 'timeline-workbench' },
    },
    {
      id: 'fact-connect',
      label: '主張・関連ノードへ接続',
      description: 'この出来事を主張や人物ノードと結線する',
      primary: false,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'supports' },
    },
  ],
  context: [
    {
      id: 'context-edit',
      label: '前提・背景を編集',
      description: '物件状況・契約前提・継続状態の内容と時期メモを編集する',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'entity-full-editor' },
    },
    {
      id: 'context-connect',
      label: '出来事・主張へ関連接続',
      description: 'この前提・背景を出来事や主張ノードと結線する',
      primary: false,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'relation' },
    },
  ],
  evidence: [
    {
      id: 'evidence-open-workbench',
      label: 'プレビュー・黒塗り・OCR',
      description: 'モーダレス作業台で原本確認・黒塗り・OCR・アンカー設定を行う',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'evidence-workbench' },
    },
    {
      id: 'evidence-connect',
      label: '主張・出来事へ裏付け接続',
      description: 'この証跡が裏付ける主張や出来事ノードへ結線する',
      primary: true,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'supports' },
    },
    {
      id: 'evidence-flag',
      label: '検証メモ・警告を付与',
      description: '要確認フラグや検証注記をノードへ付与する',
      primary: false,
      launch: { kind: 'modeless-window', windowKind: 'node-flag' },
    },
  ],
  document: [
    {
      id: 'doc-open-workbench',
      label: '文書を執筆・引用編集',
      description: 'モーダレス文書エディタでMarkdown編集・引用挿入・AI差分確認を行う',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'document-workbench' },
    },
    {
      id: 'doc-connect',
      label: '主張・証跡へ接続',
      description: 'この作成文書を関連ノードへ結線する',
      primary: false,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'relation' },
    },
  ],
  message: [
    {
      id: 'msg-open-workbench',
      label: '会話閲覧・名寄せ・切出し',
      description: 'モーダレスチャット作業台で発言者名寄せ・出来事ノード切出しを行う',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'chat-workbench' },
    },
    {
      id: 'msg-connect',
      label: '出来事・主張へ裏付け接続',
      description: 'このチャット記録を関連する出来事・主張へ結線する',
      primary: true,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'supports' },
    },
  ],
  actor: [
    {
      id: 'actor-open-dossier',
      label: '人物カルテを開く',
      description: '関与出来事・金銭・チャット・事案別仮名上書きをモーダレスで確認する',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'actor-dossier' },
    },
    {
      id: 'actor-add-org-relation',
      label: '組織・人物関係を結ぶ',
      description: '別人物との親子・代表・取引関係をモーダレスで登録する',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'org-relation-record' },
    },
    {
      id: 'actor-open-org-chart',
      label: '組織図・相関図を出力',
      description: '事実ベースの組織図・相関図を確認し、PDF/PNG/SVG/Mermaidで出力する',
      primary: false,
      launch: { kind: 'modeless-window', windowKind: 'org-chart-workbench' },
    },
    {
      id: 'actor-connect',
      label: 'ノードを接続',
      description: '出来事・合意・証跡ノードとこの人物を結線する',
      primary: false,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'relation' },
    },
  ],
  agreement: [
    {
      id: 'agr-edit-register',
      label: '合意条件を登録・追加',
      description: '返済条件・遅延損害金条件をモーダレスで登録する',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'agreement-quick-register' },
    },
    {
      id: 'agr-record-tx',
      label: 'この合意の入出金を記録',
      description: '実績取引を登録して合意ノードへ金銭流線で自動接続する',
      primary: true,
      launch: {
        kind: 'modeless-window',
        windowKind: 'transaction-quick-record',
        autoConnectEdge: { edgeType: 'money-flow', direction: 'from-new-to-origin' },
      },
    },
    {
      id: 'agr-open-payments',
      label: '精算台帳で計算を見る',
      description: '金銭・損害計算タブで消込予定表と60万円判定を開く',
      primary: false,
      launch: { kind: 'navigate-detail', targetTab: 'payments', targetSubTab: 'ledger' },
    },
  ],
  transaction: [
    {
      id: 'tx-record',
      label: '入出金を追加記録',
      description: '新しい振込・受領をモーダレスで記録する',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'transaction-quick-record' },
    },
    {
      id: 'tx-open-payments',
      label: '精算台帳・消込を開く',
      description: '金銭・損害計算タブでM:N充当と遅延損害金を確認する',
      primary: true,
      launch: { kind: 'navigate-detail', targetTab: 'payments', targetSubTab: 'ledger' },
    },
    {
      id: 'tx-connect',
      label: '合意・主張へ接続',
      description: 'この取引を合意ノードや主張ノードと結線する',
      primary: false,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'money-flow' },
    },
  ],
  law: [
    {
      id: 'law-open-research',
      label: '条文詳細・e-Gov検索',
      description: 'モーダレスで保存法令の条文確認や追加条文の検索・ノード化を行う',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'law-research' },
    },
    {
      id: 'law-connect',
      label: '主張へ法的根拠接続',
      description: 'この法令ノードを根拠とする主張ノードへ結線する',
      primary: true,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'legal-basis' },
    },
  ],
  deadline: [
    {
      id: 'ddl-record',
      label: '法的期限を編集・追加',
      description: '消滅時効・返済期日・書面提出期限をモーダレスで管理する',
      primary: true,
      launch: { kind: 'modeless-window', windowKind: 'deadline-quick-record' },
    },
    {
      id: 'ddl-connect',
      label: '関連ノードへ接続',
      description: 'この期限が関係する合意・主張・出来事へ結線する',
      primary: false,
      launch: { kind: 'canvas-connect-edge', defaultEdgeType: 'relation' },
    },
  ],
};

function isFinitePositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function validateViewport(viewport: ViewportRect): Result<ViewportRect> {
  if (
    !viewport ||
    typeof viewport !== 'object' ||
    !isFinitePositiveNumber(viewport.width) ||
    !isFinitePositiveNumber(viewport.height)
  ) {
    return err('INVALID_INPUT', 'Viewport width and height must be positive finite numbers.', {
      field: 'viewport',
    });
  }
  return ok(viewport);
}

function clampZoom(scale: number): number {
  const clamped = Math.min(CANVAS_MAX_ZOOM, Math.max(CANVAS_MIN_ZOOM, scale));
  return Math.round(clamped * 1000) / 1000;
}

function validateCamera(camera: CanvasCameraOffset): Result<CanvasCameraState> {
  if (
    !camera ||
    typeof camera !== 'object' ||
    typeof camera.panX !== 'number' ||
    typeof camera.panY !== 'number' ||
    !Number.isFinite(camera.panX) ||
    !Number.isFinite(camera.panY)
  ) {
    return err('INVALID_INPUT', 'Canvas camera panX and panY must be finite numbers.', {
      field: 'camera',
    });
  }
  if (camera.scale !== undefined && !isFinitePositiveNumber(camera.scale)) {
    return err('INVALID_INPUT', 'Canvas camera scale must be a positive finite number.', {
      field: 'camera',
    });
  }
  return ok({
    panX: camera.panX,
    panY: camera.panY,
    scale: clampZoom(camera.scale ?? CANVAS_DEFAULT_ZOOM),
  });
}

function validateOpenRequest(
  request: OpenModelessWindowRequest,
): Result<OpenModelessWindowRequest> {
  if (!request || typeof request !== 'object') {
    return err('INVALID_INPUT', 'OpenModelessWindowRequest must be an object.', {
      field: 'request',
    });
  }
  if (typeof request.id !== 'string' || request.id.trim().length === 0) {
    return err('INVALID_INPUT', 'request.id must be a non-empty string.', { field: 'id' });
  }
  if (typeof request.dedupeKey !== 'string' || request.dedupeKey.trim().length === 0) {
    return err('INVALID_INPUT', 'request.dedupeKey must be a non-empty string.', {
      field: 'dedupeKey',
    });
  }
  if (typeof request.title !== 'string' || request.title.trim().length === 0) {
    return err('INVALID_INPUT', 'request.title must be a non-empty string.', {
      field: 'title',
    });
  }
  if (!VALID_MODELESS_KINDS.has(request.kind)) {
    return err('INVALID_INPUT', 'Unsupported ModelessWindowKind.', { field: 'kind' });
  }
  if (request.preferredWidth !== undefined && !isFinitePositiveNumber(request.preferredWidth)) {
    return err('INVALID_INPUT', 'preferredWidth must be a positive finite number.', {
      field: 'preferredWidth',
    });
  }
  if (request.preferredHeight !== undefined && !isFinitePositiveNumber(request.preferredHeight)) {
    return err('INVALID_INPUT', 'preferredHeight must be a positive finite number.', {
      field: 'preferredHeight',
    });
  }
  return ok(request);
}

function evictWindowIfAtCapacity(
  current: readonly ModelessWindowInstance[],
): ModelessWindowInstance[] {
  const surviving = [...current];
  if (surviving.length < MAX_CONCURRENT_MODELESS_WINDOWS) {
    return surviving;
  }
  const minimizedList = surviving.filter((item) => item.minimized);
  const candidates = minimizedList.length > 0 ? minimizedList : surviving;
  const victim = candidates.reduce((lowest, item) => (item.zIndex < lowest.zIndex ? item : lowest));
  return surviving.filter((item) => item.id !== victim.id);
}

function clampBoundsToViewport(
  bounds: ModelessWindowBounds,
  viewport: ViewportRect,
): ModelessWindowBounds {
  const maxWidth = Math.max(280, viewport.width - MODELESS_VIEWPORT_MARGIN_PX * 2);
  const maxHeight = Math.max(
    240,
    viewport.height - MODELESS_TOP_SAFE_PX - MODELESS_VIEWPORT_MARGIN_PX,
  );
  const width = Math.min(bounds.width, maxWidth);
  const height = Math.min(bounds.height, maxHeight);
  const maxX = Math.max(
    MODELESS_VIEWPORT_MARGIN_PX,
    viewport.width - width - MODELESS_VIEWPORT_MARGIN_PX,
  );
  const maxY = Math.max(MODELESS_TOP_SAFE_PX, viewport.height - MODELESS_MIN_VISIBLE_HEADER_PX);
  const x = Math.min(Math.max(bounds.x, MODELESS_VIEWPORT_MARGIN_PX), maxX);
  const y = Math.min(Math.max(bounds.y, MODELESS_TOP_SAFE_PX), maxY);
  return { x, y, width, height };
}

function nextTopZIndex(windows: readonly ModelessWindowInstance[]): number {
  if (windows.length === 0) {
    return MODELESS_BASE_Z_INDEX;
  }
  return Math.max(...windows.map((item) => item.zIndex)) + 1;
}

function findWindowOrErr(
  current: readonly ModelessWindowInstance[],
  windowId: string,
): Result<ModelessWindowInstance> {
  if (typeof windowId !== 'string' || windowId.trim().length === 0) {
    return err('INVALID_INPUT', 'windowId must be a non-empty string.', { field: 'windowId' });
  }
  const found = current.find((item) => item.id === windowId);
  if (!found) {
    return err('NOT_FOUND', 'Target modeless window does not exist.', { field: 'windowId' });
  }
  return ok(found);
}

export function createWorkspaceFlowAndWindowPolicy(): WorkspaceFlowAndWindowPolicy {
  const scenarioById = new Map(USER_SCENARIOS.map((item) => [item.id, item]));
  const specBySurface = new Map(SCREEN_WORKFLOW_SPECS.map((item) => [item.surface, item]));

  return {
    resolveEntryPageRoute(input: EntryPageRouteInput): Result<EntryPageRouteResolution> {
      if (!input || typeof input !== 'object') {
        return err('INVALID_INPUT', 'Entry page route input must be an object.', {
          field: 'input',
        });
      }
      if (!VALID_TOP_PAGES.has(input.requestedPage)) {
        return err('INVALID_INPUT', 'requestedPage must be landing, app, or help.', {
          field: 'requestedPage',
        });
      }
      if (typeof input.hasExistingVault !== 'boolean') {
        return err('INVALID_INPUT', 'hasExistingVault must be a boolean.', {
          field: 'hasExistingVault',
        });
      }
      if (typeof input.isUnlocked !== 'boolean') {
        return err('INVALID_INPUT', 'isUnlocked must be a boolean.', {
          field: 'isUnlocked',
        });
      }
      if (
        input.explicitStayOnLanding !== undefined &&
        typeof input.explicitStayOnLanding !== 'boolean'
      ) {
        return err('INVALID_INPUT', 'explicitStayOnLanding must be a boolean when provided.', {
          field: 'explicitStayOnLanding',
        });
      }

      const hasPriorUsage = input.hasExistingVault || input.isUnlocked;
      if (input.requestedPage === 'help') {
        return ok({
          activePage: 'help',
          redirected: false,
          returnToPage: hasPriorUsage ? 'app' : 'landing',
        });
      }

      if (input.requestedPage === 'landing') {
        if (hasPriorUsage && !input.explicitStayOnLanding) {
          return ok({
            activePage: 'app',
            redirected: true,
            gateMode: input.isUnlocked ? 'workspace' : 'unlock-only',
          });
        }
        return ok({ activePage: 'landing', redirected: false });
      }

      const gateMode = input.isUnlocked
        ? 'workspace'
        : input.hasExistingVault
          ? 'unlock-only'
          : 'create-only';
      return ok({ activePage: 'app', redirected: false, gateMode });
    },

    resolveShellPresentationMode(
      input: ShellPresentationModeInput,
    ): Result<ShellPresentationModeResolution> {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return err('INVALID_INPUT', 'Shell presentation input must be an object.', {
          field: 'input',
        });
      }
      if (typeof input.requestedPage !== 'string' || !VALID_TOP_PAGES.has(input.requestedPage)) {
        return err('INVALID_INPUT', 'requestedPage must be landing, app, or help.', {
          field: 'requestedPage',
        });
      }
      if (typeof input.hasExistingVault !== 'boolean') {
        return err('INVALID_INPUT', 'hasExistingVault must be a boolean.', {
          field: 'hasExistingVault',
        });
      }
      if (typeof input.isUnlocked !== 'boolean') {
        return err('INVALID_INPUT', 'isUnlocked must be a boolean.', {
          field: 'isUnlocked',
        });
      }
      if (
        input.explicitStayOnLanding !== undefined &&
        typeof input.explicitStayOnLanding !== 'boolean'
      ) {
        return err('INVALID_INPUT', 'explicitStayOnLanding must be a boolean when provided.', {
          field: 'explicitStayOnLanding',
        });
      }
      if (
        input.requestedGuestShare !== undefined &&
        typeof input.requestedGuestShare !== 'boolean'
      ) {
        return err('INVALID_INPUT', 'requestedGuestShare must be a boolean when provided.', {
          field: 'requestedGuestShare',
        });
      }

      if (!input.isUnlocked && input.requestedGuestShare === true) {
        return ok({
          presentation: 'standalone-guest-share',
          showWorkspaceSidebar: false,
          showWorkspaceHeader: false,
          defaultViewId: 'guest-share',
          gateMode: null,
        });
      }

      if (input.isUnlocked) {
        if (input.requestedPage === 'landing' && input.explicitStayOnLanding) {
          return ok({
            presentation: 'standalone-landing',
            showWorkspaceSidebar: false,
            showWorkspaceHeader: false,
            defaultViewId: 'overview',
            gateMode: null,
          });
        }
        if (input.requestedPage === 'help') {
          return ok({
            presentation: 'unified-workspace-shell',
            showWorkspaceSidebar: true,
            showWorkspaceHeader: true,
            defaultViewId: 'help-guide',
            gateMode: 'workspace',
          });
        }
        return ok({
          presentation: 'unified-workspace-shell',
          showWorkspaceSidebar: true,
          showWorkspaceHeader: true,
          defaultViewId: 'graph',
          gateMode: 'workspace',
        });
      }

      if (input.requestedPage === 'help') {
        return ok({
          presentation: 'standalone-help',
          showWorkspaceSidebar: false,
          showWorkspaceHeader: false,
          defaultViewId: 'help-guide',
          gateMode: null,
        });
      }

      if (
        input.requestedPage === 'landing' &&
        (!input.hasExistingVault || input.explicitStayOnLanding)
      ) {
        return ok({
          presentation: 'standalone-landing',
          showWorkspaceSidebar: false,
          showWorkspaceHeader: false,
          defaultViewId: 'overview',
          gateMode: null,
        });
      }

      return ok({
        presentation: 'standalone-vault-gate',
        showWorkspaceSidebar: false,
        showWorkspaceHeader: false,
        defaultViewId: 'graph',
        gateMode: input.hasExistingVault ? 'unlock-only' : 'create-only',
      });
    },

    resolveOverviewPresentationMode(
      embeddedInUnifiedShell: boolean,
    ): Result<OverviewPresentationSpec> {
      if (typeof embeddedInUnifiedShell !== 'boolean') {
        return err('INVALID_INPUT', 'embeddedInUnifiedShell must be a boolean.', {
          field: 'embeddedInUnifiedShell',
        });
      }
      if (embeddedInUnifiedShell) {
        return ok({
          mode: 'embedded-guide-document',
          showMarketingHero: false,
          showPrimaryLandingCta: false,
          showStandaloneFooter: false,
          useCompactDocumentContainer: true,
          maxWidthClass: 'max-w-5xl',
        });
      }
      return ok({
        mode: 'standalone-landing-page',
        showMarketingHero: true,
        showPrimaryLandingCta: true,
        showStandaloneFooter: true,
        useCompactDocumentContainer: false,
        maxWidthClass: 'max-w-6xl',
      });
    },

    listGlobalHeaderLeftMenus(): readonly GlobalHeaderLeftMenuSpec[] {
      return GLOBAL_HEADER_LEFT_MENUS.map((item) => ({ ...item }));
    },

    listMobileBottomTabs(): readonly MobileBottomTabSpec[] {
      return MOBILE_BOTTOM_TABS.map((item) => ({ ...item }));
    },

    listNavigationDescriptors(): readonly WorkspaceNavDescriptor[] {
      return NAVIGATION_DESCRIPTORS.map((item) => ({ ...item }));
    },

    listUnifiedSidebarItems(): readonly UnifiedSidebarNavItem[] {
      return UNIFIED_SIDEBAR_ITEMS.map((item) => ({ ...item }));
    },

    resolveUnifiedViewFromLegacyTarget(
      targetTab: WorkspaceTabKey,
      targetSubTab?: string | null,
    ): Result<UnifiedShellViewId> {
      if (typeof targetTab !== 'string' || !VALID_LEGACY_TABS.has(targetTab)) {
        return err('INVALID_INPUT', 'targetTab must be a valid WorkspaceTabKey.', {
          field: 'targetTab',
        });
      }
      if (targetSubTab !== undefined && targetSubTab !== null && typeof targetSubTab !== 'string') {
        return err('INVALID_INPUT', 'targetSubTab must be a string, null, or undefined.', {
          field: 'targetSubTab',
        });
      }
      if (targetTab === 'graph') return ok('graph');
      if (targetTab === 'payments') return ok('payments');
      if (targetTab === 'output') return ok('output');

      const normalizedSub = (targetSubTab ?? '').trim();
      switch (normalizedSub) {
        case 'global-master':
          return ok('cross-actors');
        case 'ai-pseudo':
          return ok('global-ai');
        case 'security-trash':
          return ok('global-vault');
        case 'workspace-settings':
          return ok('workspace-settings');
        case 'workspace-trash':
          return ok('workspace-trash');
        case 'sync':
        default:
          return ok('global-sync');
      }
    },

    buildUnifiedBreadcrumb(input: UnifiedBreadcrumbInput): Result<UnifiedBreadcrumbTrail> {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return err('INVALID_INPUT', 'Breadcrumb input must be an object.', { field: 'input' });
      }
      const item =
        typeof input.viewId === 'string'
          ? UNIFIED_ITEM_BY_VIEW_ID.get(input.viewId as UnifiedShellViewId)
          : undefined;
      if (!item) {
        return err('INVALID_INPUT', 'viewId must be a valid UnifiedShellViewId.', {
          field: 'viewId',
        });
      }
      if (typeof input.isVaultUnlocked !== 'boolean') {
        return err('INVALID_INPUT', 'isVaultUnlocked must be a boolean.', {
          field: 'isVaultUnlocked',
        });
      }
      if (
        input.activeCaseTitle !== undefined &&
        input.activeCaseTitle !== null &&
        typeof input.activeCaseTitle !== 'string'
      ) {
        return err('INVALID_INPUT', 'activeCaseTitle must be a string, null, or undefined.', {
          field: 'activeCaseTitle',
        });
      }
      if (
        input.subViewLabel !== undefined &&
        input.subViewLabel !== null &&
        typeof input.subViewLabel !== 'string'
      ) {
        return err('INVALID_INPUT', 'subViewLabel must be a string, null, or undefined.', {
          field: 'subViewLabel',
        });
      }

      const trimmedCaseTitle =
        typeof input.activeCaseTitle === 'string' ? input.activeCaseTitle.trim() : '';
      const trimmedSubLabel =
        typeof input.subViewLabel === 'string' ? input.subViewLabel.trim() : '';

      const scopeTargetViewId: UnifiedShellViewId =
        item.scope === 'workspace'
          ? 'graph'
          : item.scope === 'cross-scope'
            ? 'cross-pseudonyms'
            : item.scope === 'global'
              ? 'global-ai'
              : 'help-guide';

      const segments: UnifiedBreadcrumbSegment[] = [];
      if (item.scope === 'workspace') {
        const rootLabel =
          input.isVaultUnlocked && trimmedCaseTitle.length > 0 ? trimmedCaseTitle : item.scopeLabel;
        segments.push({
          label: rootLabel,
          targetViewId: scopeTargetViewId,
          isCurrent: false,
        });
      } else {
        segments.push({
          label: item.scopeLabel,
          targetViewId: scopeTargetViewId,
          isCurrent: false,
        });
      }

      if (trimmedSubLabel.length > 0) {
        segments.push({
          label: item.label,
          targetViewId: item.viewId,
          isCurrent: false,
        });
        segments.push({
          label: trimmedSubLabel,
          isCurrent: true,
        });
      } else {
        segments.push({
          label: item.label,
          targetViewId: item.viewId,
          isCurrent: true,
        });
      }

      return ok({
        scopeLabel: item.scopeLabel,
        segments,
        fullText: segments.map((s) => s.label).join(' / '),
      });
    },

    resolveUnifiedShellInitialView(
      input: UnifiedShellInitialViewInput,
    ): Result<UnifiedShellInitialViewResolution> {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return err('INVALID_INPUT', 'Unified shell initial view input must be an object.', {
          field: 'input',
        });
      }
      if (typeof input.requestedPage !== 'string' || !VALID_TOP_PAGES.has(input.requestedPage)) {
        return err('INVALID_INPUT', 'requestedPage must be landing, app, or help.', {
          field: 'requestedPage',
        });
      }
      if (typeof input.hasExistingVault !== 'boolean') {
        return err('INVALID_INPUT', 'hasExistingVault must be a boolean.', {
          field: 'hasExistingVault',
        });
      }
      if (typeof input.isUnlocked !== 'boolean') {
        return err('INVALID_INPUT', 'isUnlocked must be a boolean.', {
          field: 'isUnlocked',
        });
      }
      if (
        input.explicitStayOnLanding !== undefined &&
        typeof input.explicitStayOnLanding !== 'boolean'
      ) {
        return err('INVALID_INPUT', 'explicitStayOnLanding must be a boolean when provided.', {
          field: 'explicitStayOnLanding',
        });
      }
      if (input.lastUnlockedViewId !== undefined && input.lastUnlockedViewId !== null) {
        if (
          typeof input.lastUnlockedViewId !== 'string' ||
          !UNIFIED_ITEM_BY_VIEW_ID.has(input.lastUnlockedViewId as UnifiedShellViewId)
        ) {
          return err(
            'INVALID_INPUT',
            'lastUnlockedViewId must be a valid UnifiedShellViewId, null, or undefined.',
            { field: 'lastUnlockedViewId' },
          );
        }
      }

      const routeRes = this.resolveEntryPageRoute({
        requestedPage: input.requestedPage,
        hasExistingVault: input.hasExistingVault,
        isUnlocked: input.isUnlocked,
        explicitStayOnLanding: input.explicitStayOnLanding,
      });
      if (!routeRes.ok) {
        return routeRes;
      }

      const route = routeRes.value;
      if (route.activePage === 'landing') {
        return ok({
          activeViewId: 'overview',
          activeUrlPath: '/',
          redirected: false,
          gateMode: null,
        });
      }
      if (route.activePage === 'help') {
        return ok({
          activeViewId: 'help-guide',
          activeUrlPath: '/help',
          redirected: false,
          gateMode: null,
        });
      }

      const lastItem = input.lastUnlockedViewId
        ? UNIFIED_ITEM_BY_VIEW_ID.get(input.lastUnlockedViewId)
        : undefined;
      const resolvedViewId: UnifiedShellViewId =
        route.gateMode === 'workspace' && lastItem && lastItem.requiresUnlockedVault
          ? lastItem.viewId
          : 'graph';

      return ok({
        activeViewId: resolvedViewId,
        activeUrlPath: '/app',
        redirected: route.redirected,
        gateMode: route.gateMode,
      });
    },

    listScreenWorkflowSpecs(): readonly ScreenWorkflowSpec[] {
      return SCREEN_WORKFLOW_SPECS.map((spec) => ({
        ...spec,
        subViews: spec.subViews.map((subView) => ({ ...subView })),
        alwaysVisibleItems: [...spec.alwaysVisibleItems],
        onDemandItems: [...spec.onDemandItems],
        contextualModelessKinds: [...spec.contextualModelessKinds],
      }));
    },

    getScreenWorkflowSpec(surface: AppSurfaceId): Result<ScreenWorkflowSpec> {
      if (typeof surface !== 'string' || !VALID_SURFACES.has(surface)) {
        return err('INVALID_INPUT', 'Unsupported AppSurfaceId.', { field: 'surface' });
      }
      const spec = specBySurface.get(surface);
      if (!spec) {
        return err('INVALID_INPUT', 'Unsupported AppSurfaceId.', { field: 'surface' });
      }
      return ok({
        ...spec,
        subViews: spec.subViews.map((subView) => ({ ...subView })),
        alwaysVisibleItems: [...spec.alwaysVisibleItems],
        onDemandItems: [...spec.onDemandItems],
        contextualModelessKinds: [...spec.contextualModelessKinds],
      });
    },

    resolveScreenFormDisclosure(input: ScreenFormDisclosureInput): Result<ScreenFormDisclosure> {
      if (!input || typeof input !== 'object') {
        return err('INVALID_INPUT', 'Disclosure input must be an object.', { field: 'input' });
      }
      if (typeof input.surface !== 'string' || !VALID_SURFACES.has(input.surface)) {
        return err('INVALID_INPUT', 'Unsupported AppSurfaceId.', { field: 'surface' });
      }
      const spec = specBySurface.get(input.surface);
      if (!spec) {
        return err('INVALID_INPUT', 'Unsupported AppSurfaceId.', { field: 'surface' });
      }
      const subView = spec.subViews.find((item) => item.id === input.subViewId);
      if (!subView) {
        return err('INVALID_INPUT', 'subViewId does not belong to target surface.', {
          field: 'subViewId',
        });
      }
      if (!isNonNegativeInteger(input.existingRecordCount)) {
        return err('INVALID_INPUT', 'existingRecordCount must be a non-negative integer.', {
          field: 'existingRecordCount',
        });
      }
      if (typeof input.userRequestedOpen !== 'boolean') {
        return err('INVALID_INPUT', 'userRequestedOpen must be a boolean.', {
          field: 'userRequestedOpen',
        });
      }

      const showEmptyStateCta = input.existingRecordCount === 0;
      const preferModelessLaunch = spec.contextualModelessKinds.length > 0;
      if (input.surface === 'graph') {
        return ok({
          showInlineForm: false,
          showEmptyStateCta,
          preferModelessLaunch: true,
          showAdvancedDisclosure: false,
        });
      }

      const showInlineForm =
        subView.defaultExpandedCreationForm === 'when-empty'
          ? input.userRequestedOpen || input.existingRecordCount === 0
          : input.userRequestedOpen;

      return ok({
        showInlineForm,
        showEmptyStateCta,
        preferModelessLaunch,
        showAdvancedDisclosure: false,
      });
    },

    resolveModeSettingsVisibility(
      input: ModeSettingsVisibilityInput,
    ): Result<ModeSettingsVisibility> {
      if (!input || typeof input !== 'object') {
        return err('INVALID_INPUT', 'Mode settings visibility input must be an object.', {
          field: 'input',
        });
      }
      if (!VALID_OPERATION_MODES.has(input.operationMode)) {
        return err('INVALID_INPUT', 'Unsupported OperationMode.', { field: 'operationMode' });
      }
      if (!isNonNegativeInteger(input.configuredCloudProviderCount)) {
        return err(
          'INVALID_INPUT',
          'configuredCloudProviderCount must be a non-negative integer.',
          { field: 'configuredCloudProviderCount' },
        );
      }

      if (input.operationMode === 'mode-a-local') {
        return ok({
          showLocalBackup: true,
          showByoCloudProviders: false,
          showByoFirebaseConfig: false,
          showOwnerFirebaseAuth: false,
          showCloudSyncActions: false,
          showCaseCloudOverride: false,
        });
      }

      if (input.operationMode === 'mode-b-byo-cloud') {
        return ok({
          showLocalBackup: true,
          showByoCloudProviders: true,
          showByoFirebaseConfig: false,
          showOwnerFirebaseAuth: false,
          showCloudSyncActions: input.configuredCloudProviderCount > 0,
          showCaseCloudOverride: input.configuredCloudProviderCount >= 2,
        });
      }

      if (input.operationMode === 'mode-c1-byo-firebase') {
        return ok({
          showLocalBackup: true,
          showByoCloudProviders: true,
          showByoFirebaseConfig: true,
          showOwnerFirebaseAuth: false,
          showCloudSyncActions: true,
          showCaseCloudOverride: input.configuredCloudProviderCount >= 2,
        });
      }

      return ok({
        showLocalBackup: true,
        showByoCloudProviders: false,
        showByoFirebaseConfig: false,
        showOwnerFirebaseAuth: true,
        showCloudSyncActions: true,
        showCaseCloudOverride: false,
      });
    },

    listUserScenarios(): readonly UserScenarioDescriptor[] {
      return USER_SCENARIOS.map((item) => ({ ...item }));
    },

    recommendScenarios(metrics: CaseWorkflowMetrics): Result<readonly ScenarioRecommendation[]> {
      if (!metrics || typeof metrics !== 'object') {
        return err('INVALID_INPUT', 'metrics must be an object.', { field: 'metrics' });
      }
      const numericEntries: ReadonlyArray<readonly [keyof CaseWorkflowMetrics, number]> = [
        ['nodeCount', metrics.nodeCount],
        ['claimCount', metrics.claimCount],
        ['unbackedClaimCount', metrics.unbackedClaimCount],
        ['evidenceCount', metrics.evidenceCount],
        ['eventCount', metrics.eventCount],
        ['transactionCount', metrics.transactionCount],
        ['overdueDeadlineCount', metrics.overdueDeadlineCount],
      ];
      for (const [field, value] of numericEntries) {
        if (!isNonNegativeInteger(value)) {
          return err('INVALID_INPUT', `${field} must be a non-negative integer.`, { field });
        }
      }

      const recommendations: ScenarioRecommendation[] = [];
      const seen = new Set<string>();
      const pushIfAbsent = (
        id: UserScenarioDescriptor['id'],
        priority: 'high' | 'normal',
        reason: string,
      ) => {
        if (recommendations.length >= 4 || seen.has(id)) {
          return;
        }
        const scenario = scenarioById.get(id);
        if (!scenario) {
          return;
        }
        seen.add(id);
        recommendations.push({ scenario: { ...scenario }, priority, reason });
      };

      if (metrics.overdueDeadlineCount > 0) {
        pushIfAbsent(
          'organize-timeline-and-actors',
          'high',
          `期限超過または要対応の法的期限が ${metrics.overdueDeadlineCount} 件あります`,
        );
      }
      if (metrics.nodeCount === 0) {
        pushIfAbsent(
          'intake-first-case',
          'high',
          'まだノードがありません。最初の出来事や主張をノード編集画面へ登録しましょう',
        );
      }
      if (metrics.unbackedClaimCount > 0) {
        pushIfAbsent(
          'build-claims-and-proof',
          'high',
          `客観証跡が未接続の主張が ${metrics.unbackedClaimCount} 件あります`,
        );
      }
      if (metrics.evidenceCount === 0) {
        pushIfAbsent(
          'collect-originals-and-chat',
          'high',
          '原本証跡が未登録です。手元の資料を二重ハッシュ保全で取り込みましょう',
        );
      }
      if (metrics.claimCount === 0) {
        pushIfAbsent(
          'build-claims-and-proof',
          'high',
          '主張・争点ノードが未作成です。請求の柱となる主張を起票しましょう',
        );
      }
      if (metrics.transactionCount === 0) {
        pushIfAbsent(
          'reconcile-money-and-damages',
          'normal',
          '金銭取引が未記録です。未払金や返済実績がある場合は精算台帳へ登録しましょう',
        );
      }
      pushIfAbsent(
        'research-law-and-ai-audit',
        'normal',
        'e-Gov法令の紐付けやBYO-AI検証で主張の抜け漏れを確認できます',
      );
      pushIfAbsent(
        'prepare-submission-and-share',
        'normal',
        '整理が進んだら内容証明・提出パッケージ・弁護士共有へ進めます',
      );

      return ok(recommendations);
    },

    listNodeContextActions(
      context: GraphNodeKind | 'canvas-empty',
    ): Result<readonly NodeContextAction[]> {
      if (typeof context !== 'string' || !VALID_NODE_KINDS.has(context)) {
        return err('INVALID_INPUT', 'Unsupported node action context.', { field: 'context' });
      }
      return ok(NODE_ACTIONS_BY_CONTEXT[context].map((action) => ({ ...action })));
    },

    openModelessWindow(
      current: readonly ModelessWindowInstance[],
      request: OpenModelessWindowRequest,
      viewport: ViewportRect,
    ): Result<readonly ModelessWindowInstance[]> {
      const vp = validateViewport(viewport);
      if (!vp.ok) {
        return vp;
      }
      const req = validateOpenRequest(request);
      if (!req.ok) {
        return req;
      }

      const existingByDedupe = current.find((item) => item.dedupeKey === req.value.dedupeKey);
      if (existingByDedupe) {
        const raisedZ = nextTopZIndex(current);
        return ok(
          current.map((item) =>
            item.dedupeKey === req.value.dedupeKey
              ? {
                  ...item,
                  title: req.value.title,
                  minimized: false,
                  zIndex: raisedZ,
                  bounds: clampBoundsToViewport(item.bounds, vp.value),
                }
              : item,
          ),
        );
      }

      if (current.some((item) => item.id === req.value.id)) {
        return err('INVALID_INPUT', 'Duplicate window id with different dedupeKey.', {
          field: 'id',
        });
      }

      const surviving = evictWindowIfAtCapacity(current);
      const targetWidth = req.value.preferredWidth ?? DEFAULT_MODELESS_WIDTH_PX;
      const targetHeight = req.value.preferredHeight ?? DEFAULT_MODELESS_HEIGHT_PX;
      const slotIndex = surviving.length % MAX_CONCURRENT_MODELESS_WINDOWS;
      const rawBounds: ModelessWindowBounds = {
        x: vp.value.width - targetWidth - 24 - slotIndex * MODELESS_CASCADE_STEP_PX,
        y: MODELESS_TOP_SAFE_PX + 16 + slotIndex * MODELESS_CASCADE_STEP_PX,
        width: targetWidth,
        height: targetHeight,
      };

      const nextWindow: ModelessWindowInstance = {
        id: req.value.id,
        dedupeKey: req.value.dedupeKey,
        kind: req.value.kind,
        title: req.value.title,
        originNodeId: req.value.originNodeId ?? null,
        originRefId: req.value.originRefId ?? null,
        originSheetId: req.value.originSheetId ?? null,
        bounds: clampBoundsToViewport(rawBounds, vp.value),
        placement: req.value.placement ?? 'viewport',
        dockSizePx: req.value.dockSizePx ?? DOCK_WINDOW_DEFAULT_SIZE_PX,
        zIndex: nextTopZIndex(current),
        minimized: false,
        maximized: false,
      };

      return ok([...surviving, nextWindow]);
    },

    openCanvasModelessWindow(
      current: readonly ModelessWindowInstance[],
      request: OpenModelessWindowRequest,
      viewport: ViewportRect,
      camera: CanvasCameraOffset,
      topSafePx?: number,
    ): Result<readonly ModelessWindowInstance[]> {
      const vp = validateViewport(viewport);
      if (!vp.ok) {
        return vp;
      }
      const cam = validateCamera(camera);
      if (!cam.ok) {
        return cam;
      }
      const req = validateOpenRequest(request);
      if (!req.ok) {
        return req;
      }
      if (topSafePx !== undefined && !isFinitePositiveNumber(topSafePx)) {
        return err('INVALID_INPUT', 'topSafePx must be a positive finite number.', {
          field: 'topSafePx',
        });
      }

      const existingByDedupe = current.find((item) => item.dedupeKey === req.value.dedupeKey);
      if (existingByDedupe) {
        const raisedZ = nextTopZIndex(current);
        return ok(
          current.map((item) =>
            item.dedupeKey === req.value.dedupeKey
              ? {
                  ...item,
                  title: req.value.title,
                  minimized: false,
                  zIndex: raisedZ,
                }
              : item,
          ),
        );
      }

      if (current.some((item) => item.id === req.value.id)) {
        return err('INVALID_INPUT', 'Duplicate window id with different dedupeKey.', {
          field: 'id',
        });
      }

      const surviving = evictWindowIfAtCapacity(current);
      const scale = cam.value.scale;
      const effectiveTopSafePx = topSafePx ?? CANVAS_HUD_TOP_SAFE_PX;
      const maxWidth = Math.max(
        MODELESS_MIN_WIDTH_PX,
        vp.value.width - MODELESS_VIEWPORT_MARGIN_PX * 2,
      );
      const maxHeight = Math.max(
        MODELESS_MIN_HEIGHT_PX,
        vp.value.height - effectiveTopSafePx - MODELESS_VIEWPORT_MARGIN_PX,
      );
      const width = Math.min(req.value.preferredWidth ?? DEFAULT_MODELESS_WIDTH_PX, maxWidth);
      const height = Math.min(req.value.preferredHeight ?? DEFAULT_MODELESS_HEIGHT_PX, maxHeight);
      const usableWorldWidth = Math.max(
        width,
        (vp.value.width - MODELESS_VIEWPORT_MARGIN_PX * 2) / scale,
      );
      const columnsPerRow = Math.max(
        1,
        Math.floor((usableWorldWidth + MODELESS_TILE_GAP_PX) / (width + MODELESS_TILE_GAP_PX)),
      );
      const slotIndex = surviving.length % MAX_CONCURRENT_MODELESS_WINDOWS;
      const col = slotIndex % columnsPerRow;
      const row = Math.floor(slotIndex / columnsPerRow);
      const baseWorldX = (MODELESS_VIEWPORT_MARGIN_PX - cam.value.panX) / scale;
      const baseWorldY = (effectiveTopSafePx - cam.value.panY) / scale;

      const nextWindow: ModelessWindowInstance = {
        id: req.value.id,
        dedupeKey: req.value.dedupeKey,
        kind: req.value.kind,
        title: req.value.title,
        originNodeId: req.value.originNodeId ?? null,
        originRefId: req.value.originRefId ?? null,
        originSheetId: req.value.originSheetId ?? null,
        bounds: {
          x: Math.round(baseWorldX + col * (width + MODELESS_TILE_GAP_PX)),
          y: Math.round(baseWorldY + row * (MODELESS_CASCADE_STEP_PX * 2)),
          width,
          height,
        },
        placement: req.value.placement ?? 'canvas',
        dockSizePx: req.value.dockSizePx ?? DOCK_WINDOW_DEFAULT_SIZE_PX,
        zIndex: nextTopZIndex(current),
        minimized: false,
        maximized: false,
      };

      return ok([...surviving, nextWindow]);
    },

    focusModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      const raisedZ = nextTopZIndex(current);
      return ok(
        current.map((item) =>
          item.id === windowId ? { ...item, minimized: false, zIndex: raisedZ } : item,
        ),
      );
    },

    moveModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
      nextX: number,
      nextY: number,
      viewport: ViewportRect,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      if (!Number.isFinite(nextX) || !Number.isFinite(nextY)) {
        return err('INVALID_INPUT', 'nextX and nextY must be finite numbers.', {
          field: 'position',
        });
      }
      const vp = validateViewport(viewport);
      if (!vp.ok) {
        return vp;
      }
      const clamped = clampBoundsToViewport(
        { ...target.value.bounds, x: nextX, y: nextY },
        vp.value,
      );
      return ok(
        current.map((item) =>
          item.id === windowId ? { ...item, maximized: false, bounds: clamped } : item,
        ),
      );
    },

    moveCanvasModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
      nextX: number,
      nextY: number,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      if (!Number.isFinite(nextX) || !Number.isFinite(nextY)) {
        return err('INVALID_INPUT', 'nextX and nextY must be finite numbers.', {
          field: 'position',
        });
      }
      return ok(
        current.map((item) =>
          item.id === windowId
            ? {
                ...item,
                maximized: false,
                bounds: {
                  ...item.bounds,
                  x: Math.round(nextX),
                  y: Math.round(nextY),
                },
              }
            : item,
        ),
      );
    },

    resizeModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
      nextWidth: number,
      nextHeight: number,
      viewport: ViewportRect,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      if (!isFinitePositiveNumber(nextWidth) || !isFinitePositiveNumber(nextHeight)) {
        return err('INVALID_INPUT', 'nextWidth and nextHeight must be positive finite numbers.', {
          field: 'size',
        });
      }
      const vp = validateViewport(viewport);
      if (!vp.ok) {
        return vp;
      }
      const maxWidth = Math.min(
        MODELESS_MAX_WIDTH_PX,
        Math.max(240, vp.value.width - MODELESS_VIEWPORT_MARGIN_PX * 2),
      );
      const maxHeight = Math.min(
        MODELESS_MAX_HEIGHT_PX,
        Math.max(200, vp.value.height - MODELESS_TOP_SAFE_PX - MODELESS_VIEWPORT_MARGIN_PX),
      );
      const minWidth = Math.min(MODELESS_MIN_WIDTH_PX, maxWidth);
      const minHeight = Math.min(MODELESS_MIN_HEIGHT_PX, maxHeight);
      const width = Math.round(Math.min(maxWidth, Math.max(minWidth, nextWidth)));
      const height = Math.round(Math.min(maxHeight, Math.max(minHeight, nextHeight)));
      const clamped = clampBoundsToViewport({ ...target.value.bounds, width, height }, vp.value);
      return ok(
        current.map((item) =>
          item.id === windowId ? { ...item, maximized: false, bounds: clamped } : item,
        ),
      );
    },

    resizeCanvasModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
      nextWidth: number,
      nextHeight: number,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      if (!isFinitePositiveNumber(nextWidth) || !isFinitePositiveNumber(nextHeight)) {
        return err('INVALID_INPUT', 'nextWidth and nextHeight must be positive finite numbers.', {
          field: 'size',
        });
      }
      const width = Math.round(
        Math.min(MODELESS_MAX_WIDTH_PX, Math.max(MODELESS_MIN_WIDTH_PX, nextWidth)),
      );
      const height = Math.round(
        Math.min(MODELESS_MAX_HEIGHT_PX, Math.max(MODELESS_MIN_HEIGHT_PX, nextHeight)),
      );
      return ok(
        current.map((item) =>
          item.id === windowId
            ? {
                ...item,
                maximized: false,
                bounds: {
                  ...item.bounds,
                  width,
                  height,
                },
              }
            : item,
        ),
      );
    },

    toggleMinimizeModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      const nextMinimized = !target.value.minimized;
      const nextZ = nextMinimized ? target.value.zIndex : nextTopZIndex(current);
      return ok(
        current.map((item) =>
          item.id === windowId
            ? {
                ...item,
                minimized: nextMinimized,
                maximized: nextMinimized ? false : item.maximized,
                zIndex: nextZ,
              }
            : item,
        ),
      );
    },

    toggleMaximizeModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
      viewport: ViewportRect,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      const vp = validateViewport(viewport);
      if (!vp.ok) {
        return vp;
      }
      const nextMaximized = !target.value.maximized;
      const raisedZ = nextTopZIndex(current);
      return ok(
        current.map((item) => {
          if (item.id !== windowId) {
            return item;
          }
          return {
            ...item,
            maximized: nextMaximized,
            minimized: false,
            zIndex: raisedZ,
            bounds: nextMaximized ? item.bounds : clampBoundsToViewport(item.bounds, vp.value),
          };
        }),
      );
    },

    toggleMaximizeCanvasModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      const nextMaximized = !target.value.maximized;
      const raisedZ = nextTopZIndex(current);
      return ok(
        current.map((item) =>
          item.id === windowId
            ? {
                ...item,
                maximized: nextMaximized,
                minimized: false,
                zIndex: raisedZ,
              }
            : item,
        ),
      );
    },

    setModelessWindowPlacement(
      current: readonly ModelessWindowInstance[],
      windowId: string,
      nextPlacement: ModelessWindowPlacement,
      viewport: ViewportRect,
      camera?: CanvasCameraOffset,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      if (typeof nextPlacement !== 'string' || !VALID_PLACEMENTS.has(nextPlacement)) {
        return err('INVALID_INPUT', 'Unsupported ModelessWindowPlacement.', {
          field: 'nextPlacement',
        });
      }
      const vp = validateViewport(viewport);
      if (!vp.ok) {
        return vp;
      }
      const prevPlacement = target.value.placement ?? 'viewport';
      const raisedZ = nextTopZIndex(current);
      const isDock =
        nextPlacement === 'dock-left' ||
        nextPlacement === 'dock-right' ||
        nextPlacement === 'dock-bottom';
      const maxDockSize =
        nextPlacement === 'dock-bottom'
          ? Math.min(
              DOCK_WINDOW_MAX_SIZE_PX,
              Math.max(DOCK_WINDOW_MIN_SIZE_PX, Math.round(vp.value.height * 0.55)),
            )
          : Math.min(
              DOCK_WINDOW_MAX_SIZE_PX,
              Math.max(DOCK_WINDOW_MIN_SIZE_PX, Math.round(vp.value.width * 0.5)),
            );
      const clampedDockSize = Math.round(
        Math.min(
          maxDockSize,
          Math.max(DOCK_WINDOW_MIN_SIZE_PX, target.value.dockSizePx ?? DOCK_WINDOW_DEFAULT_SIZE_PX),
        ),
      );

      let nextBounds = target.value.bounds;
      if (nextPlacement === 'canvas' && prevPlacement !== 'canvas') {
        const cam = camera
          ? validateCamera(camera)
          : ok({ panX: 0, panY: 0, scale: CANVAS_DEFAULT_ZOOM });
        if (!cam.ok) {
          return cam;
        }
        nextBounds = {
          ...target.value.bounds,
          x: Math.round((MODELESS_VIEWPORT_MARGIN_PX - cam.value.panX) / cam.value.scale),
          y: Math.round((CANVAS_HUD_TOP_SAFE_PX - cam.value.panY) / cam.value.scale),
        };
      } else if (nextPlacement === 'viewport' && prevPlacement !== 'viewport') {
        nextBounds = clampBoundsToViewport(
          target.value.restoreBounds ?? target.value.bounds,
          vp.value,
        );
      }

      const savedRestore =
        prevPlacement === 'viewport' || prevPlacement === 'canvas'
          ? target.value.bounds
          : target.value.restoreBounds;

      return ok(
        current.map((item) =>
          item.id === windowId
            ? {
                ...item,
                placement: nextPlacement,
                dockSizePx: isDock ? clampedDockSize : item.dockSizePx,
                restoreBounds: isDock ? savedRestore : item.restoreBounds,
                bounds: nextBounds,
                maximized: false,
                minimized: false,
                zIndex: raisedZ,
              }
            : item,
        ),
      );
    },

    resizeDockedModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
      nextDockSizePx: number,
      viewport: ViewportRect,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      if (!isFinitePositiveNumber(nextDockSizePx)) {
        return err('INVALID_INPUT', 'nextDockSizePx must be a positive finite number.', {
          field: 'nextDockSizePx',
        });
      }
      const vp = validateViewport(viewport);
      if (!vp.ok) {
        return vp;
      }
      const placement = target.value.placement ?? 'viewport';
      if (placement !== 'dock-left' && placement !== 'dock-right' && placement !== 'dock-bottom') {
        return err('INVALID_INPUT', 'Target window is not docked.', { field: 'placement' });
      }
      const dynamicMax =
        placement === 'dock-bottom'
          ? Math.min(
              DOCK_WINDOW_MAX_SIZE_PX,
              Math.max(DOCK_WINDOW_MIN_SIZE_PX, Math.round(vp.value.height * 0.6)),
            )
          : Math.min(
              DOCK_WINDOW_MAX_SIZE_PX,
              Math.max(DOCK_WINDOW_MIN_SIZE_PX, Math.round(vp.value.width * 0.55)),
            );
      const clamped = Math.round(
        Math.min(dynamicMax, Math.max(DOCK_WINDOW_MIN_SIZE_PX, nextDockSizePx)),
      );
      return ok(
        current.map((item) => (item.id === windowId ? { ...item, dockSizePx: clamped } : item)),
      );
    },

    closeModelessWindow(
      current: readonly ModelessWindowInstance[],
      windowId: string,
    ): Result<readonly ModelessWindowInstance[]> {
      const target = findWindowOrErr(current, windowId);
      if (!target.ok) {
        return target;
      }
      return ok(current.filter((item) => item.id !== windowId));
    },

    resolveCanvasSurfaceVisibility(input: {
      readonly selectedNodeId: string | null;
      readonly activeDrawer: CanvasDrawerMode;
    }): Result<CanvasSurfaceVisibility> {
      if (!input || typeof input !== 'object') {
        return err('INVALID_INPUT', 'Visibility input must be an object.', { field: 'input' });
      }
      if (input.selectedNodeId !== null && typeof input.selectedNodeId !== 'string') {
        return err('INVALID_INPUT', 'selectedNodeId must be string or null.', {
          field: 'selectedNodeId',
        });
      }
      if (!VALID_DRAWER_MODES.has(input.activeDrawer)) {
        return err('INVALID_INPUT', 'Unsupported CanvasDrawerMode.', { field: 'activeDrawer' });
      }
      const hasSelected = input.selectedNodeId !== null && input.selectedNodeId.trim().length > 0;
      return ok({
        showNodeCanvas: true,
        showInlineCreationForms: false,
        showNodeActionBar: hasSelected,
        showNodeInspector: false,
        showNodeListDrawer: input.activeDrawer === 'node-list',
        showAuditDrawer: input.activeDrawer === 'audit',
        showChecklistAiDrawer: input.activeDrawer === 'checklist-ai',
      });
    },

    resolveCanvasInteractionPolicy(
      perspective: CanvasPerspectiveMode,
    ): Result<CanvasInteractionPolicy> {
      if (typeof perspective !== 'string' || !VALID_CANVAS_PERSPECTIVES.has(perspective)) {
        return err('INVALID_INPUT', 'Unsupported CanvasPerspectiveMode.', {
          field: 'perspective',
        });
      }
      return ok({
        perspective,
        allowFreeNodeDrag: perspective === 'relation',
        allowBackgroundPan: true,
        allowPrimaryBackgroundPan: true,
        allowMiddleDragPan: true,
        allowSpaceDragPan: true,
        allowPinchZoom: true,
        panTriggerButton: 'primary-or-secondary',
        allowCanvasZoom: true,
        minZoom: CANVAS_MIN_ZOOM,
        maxZoom: CANVAS_MAX_ZOOM,
        minNodeMarginPx: CANVAS_NODE_MIN_MARGIN_PX,
        dragThresholdPx: CANVAS_DRAG_MOVE_THRESHOLD_PX,
        modeHint: CANVAS_INTERACTION_HINTS[perspective],
      });
    },

    computeDraggedNodePosition(input: NodeDragDeltaInput): Result<NodeDragPositionResult> {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return err('INVALID_INPUT', 'Drag delta input must be an object.', { field: 'input' });
      }
      const numericFields: readonly (keyof Omit<
        NodeDragDeltaInput,
        'minMarginPx' | 'allowNegativeCoords' | 'canvasScale'
      >)[] = [
        'originX',
        'originY',
        'startClientX',
        'startClientY',
        'currentClientX',
        'currentClientY',
        'startScrollLeft',
        'startScrollTop',
        'currentScrollLeft',
        'currentScrollTop',
      ];
      for (const field of numericFields) {
        const value = input[field];
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          return err('INVALID_INPUT', `${field} must be a finite number.`, { field });
        }
      }
      const margin = input.minMarginPx ?? CANVAS_NODE_MIN_MARGIN_PX;
      if (typeof margin !== 'number' || !Number.isFinite(margin) || margin < 0) {
        return err('INVALID_INPUT', 'minMarginPx must be a non-negative finite number.', {
          field: 'minMarginPx',
        });
      }
      if (
        input.allowNegativeCoords !== undefined &&
        typeof input.allowNegativeCoords !== 'boolean'
      ) {
        return err('INVALID_INPUT', 'allowNegativeCoords must be a boolean when provided.', {
          field: 'allowNegativeCoords',
        });
      }
      const scale = input.canvasScale ?? CANVAS_DEFAULT_ZOOM;
      if (!isFinitePositiveNumber(scale)) {
        return err('INVALID_INPUT', 'canvasScale must be a positive finite number when provided.', {
          field: 'canvasScale',
        });
      }

      const rawDeltaX =
        input.currentClientX -
        input.startClientX +
        (input.currentScrollLeft - input.startScrollLeft);
      const rawDeltaY =
        input.currentClientY - input.startClientY + (input.currentScrollTop - input.startScrollTop);
      const worldDeltaX = rawDeltaX / scale;
      const worldDeltaY = rawDeltaY / scale;
      const rawX = Math.round(input.originX + worldDeltaX);
      const rawY = Math.round(input.originY + worldDeltaY);
      const x = input.allowNegativeCoords ? rawX : Math.max(margin, rawX);
      const y = input.allowNegativeCoords ? rawY : Math.max(margin, rawY);
      const moved =
        Math.abs(rawDeltaX) > CANVAS_DRAG_MOVE_THRESHOLD_PX ||
        Math.abs(rawDeltaY) > CANVAS_DRAG_MOVE_THRESHOLD_PX;

      return ok({ x, y, moved });
    },

    zoomCanvasCamera(input: CanvasZoomInput): Result<CanvasCameraState> {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return err('INVALID_INPUT', 'Zoom input must be an object.', { field: 'input' });
      }
      const cam = validateCamera(input.camera);
      if (!cam.ok) {
        return cam;
      }
      if (!isFinitePositiveNumber(input.nextScale)) {
        return err('INVALID_INPUT', 'nextScale must be a positive finite number.', {
          field: 'nextScale',
        });
      }
      if (
        typeof input.anchorClientX !== 'number' ||
        typeof input.anchorClientY !== 'number' ||
        !Number.isFinite(input.anchorClientX) ||
        !Number.isFinite(input.anchorClientY)
      ) {
        return err('INVALID_INPUT', 'anchorClientX and anchorClientY must be finite numbers.', {
          field: 'anchor',
        });
      }

      const currentScale = cam.value.scale;
      const nextScale = clampZoom(input.nextScale);
      const worldX = (input.anchorClientX - cam.value.panX) / currentScale;
      const worldY = (input.anchorClientY - cam.value.panY) / currentScale;
      const panX = Math.round(input.anchorClientX - worldX * nextScale);
      const panY = Math.round(input.anchorClientY - worldY * nextScale);
      return ok({ panX, panY, scale: nextScale });
    },

    computeFitBoundsCamera(input: CanvasFitBoundsInput): Result<CanvasCameraState> {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return err('INVALID_INPUT', 'Fit bounds input must be an object.', { field: 'input' });
      }
      const bounds = input.contentBounds;
      if (
        !bounds ||
        typeof bounds !== 'object' ||
        Array.isArray(bounds) ||
        typeof bounds.minX !== 'number' ||
        !Number.isFinite(bounds.minX) ||
        typeof bounds.minY !== 'number' ||
        !Number.isFinite(bounds.minY) ||
        !isFinitePositiveNumber(bounds.width) ||
        !isFinitePositiveNumber(bounds.height)
      ) {
        return err('INVALID_INPUT', 'contentBounds must have finite origin and positive size.', {
          field: 'contentBounds',
        });
      }
      const vp = input.viewport;
      if (
        !vp ||
        typeof vp !== 'object' ||
        Array.isArray(vp) ||
        !isFinitePositiveNumber(vp.width) ||
        !isFinitePositiveNumber(vp.height)
      ) {
        return err('INVALID_INPUT', 'viewport must have positive finite width and height.', {
          field: 'viewport',
        });
      }
      const paddingPx = input.paddingPx ?? CANVAS_FIT_DEFAULT_PADDING_PX;
      if (typeof paddingPx !== 'number' || !Number.isFinite(paddingPx) || paddingPx < 0) {
        return err('INVALID_INPUT', 'paddingPx must be a non-negative finite number.', {
          field: 'paddingPx',
        });
      }
      let topPx = 0;
      let rightPx = 0;
      let bottomPx = 0;
      let leftPx = 0;
      if (input.insets !== undefined) {
        if (!input.insets || typeof input.insets !== 'object' || Array.isArray(input.insets)) {
          return err('INVALID_INPUT', 'insets must be an object when provided.', {
            field: 'insets',
          });
        }
        const insetValues = [
          input.insets.topPx ?? 0,
          input.insets.rightPx ?? 0,
          input.insets.bottomPx ?? 0,
          input.insets.leftPx ?? 0,
        ];
        if (insetValues.some((v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0)) {
          return err('INVALID_INPUT', 'insets values must be non-negative finite numbers.', {
            field: 'insets',
          });
        }
        [topPx, rightPx, bottomPx, leftPx] = insetValues as [number, number, number, number];
      }

      const rawMinScale = input.minScale ?? CANVAS_MIN_ZOOM;
      if (!isFinitePositiveNumber(rawMinScale)) {
        return err('INVALID_INPUT', 'minScale must be a positive finite number.', {
          field: 'minScale',
        });
      }
      const rawMaxScale = input.maxScale ?? CANVAS_FIT_DEFAULT_MAX_SCALE;
      if (!isFinitePositiveNumber(rawMaxScale)) {
        return err('INVALID_INPUT', 'maxScale must be a positive finite number.', {
          field: 'maxScale',
        });
      }
      if (rawMinScale > rawMaxScale) {
        return err('INVALID_INPUT', 'minScale must not exceed maxScale.', {
          field: 'scaleRange',
        });
      }
      const lowerBound = Math.max(CANVAS_MIN_ZOOM, rawMinScale);
      const upperBound = Math.min(CANVAS_MAX_ZOOM, rawMaxScale);
      if (lowerBound > upperBound) {
        return err('INVALID_INPUT', 'Clamped scale range is empty or out of bounds.', {
          field: 'scaleRange',
        });
      }

      const usableWidth = Math.max(1, vp.width - leftPx - rightPx - paddingPx * 2);
      const usableHeight = Math.max(1, vp.height - topPx - bottomPx - paddingPx * 2);
      const rawScale = Math.min(usableWidth / bounds.width, usableHeight / bounds.height);
      const clampedScale = Math.min(upperBound, Math.max(lowerBound, rawScale));
      const scale = Math.round(clampedScale * 1000) / 1000;
      const panX = Math.round(
        leftPx + paddingPx + usableWidth / 2 - (bounds.minX + bounds.width / 2) * scale,
      );
      const panY = Math.round(
        topPx + paddingPx + usableHeight / 2 - (bounds.minY + bounds.height / 2) * scale,
      );
      return ok({ panX, panY, scale });
    },

    computeMaximizedModelessBounds(
      viewport: ViewportRect,
      insets?: MaximizedViewportInsets,
    ): Result<ModelessWindowBounds> {
      const vp = validateViewport(viewport);
      if (!vp.ok) {
        return vp;
      }
      const topInset = Math.max(0, Math.round(insets?.topInsetPx ?? MODELESS_TOP_SAFE_PX));
      const leftInset = Math.max(0, Math.round(insets?.leftInsetPx ?? 0));
      const rightInset = Math.max(0, Math.round(insets?.rightInsetPx ?? 0));
      const x = leftInset;
      const y = topInset;
      const width = Math.max(120, Math.round(vp.value.width - leftInset - rightInset));
      const height = Math.max(120, Math.round(vp.value.height - topInset));
      return ok({ x, y, width, height });
    },

    resolveCanvasSvgThemeTokens(isDarkMode: boolean): CanvasSvgThemeTokens {
      if (isDarkMode) {
        return {
          isDarkMode: true,
          edgeDefaultStroke: '#64748b',
          edgeSelectedStroke: '#818cf8',
          edgeDimmedOpacity: 0.22,
          edgeLabelBackground: '#1e293b',
          edgeLabelBorder: '#475569',
          edgeLabelText: '#f1f5f9',
          edgeLabelSelectedBackground: '#312e81',
          edgeLabelSelectedText: '#e0e7ff',
          edgeStrokeByKind: {
            unset: '#64748b',
            supports: '#34d399',
            contradicts: '#f87171',
            'money-flow': '#fbbf24',
            'legal-basis': '#60a5fa',
            hierarchy: '#a78bfa',
            causes: '#fb923c',
            'timeline-next': '#38bdf8',
            communication: '#2dd4bf',
            affiliated: '#c084fc',
            involves: '#94a3b8',
            relation: '#94a3b8',
          },
        };
      }
      return {
        isDarkMode: false,
        edgeDefaultStroke: '#94a3b8',
        edgeSelectedStroke: '#4f46e5',
        edgeDimmedOpacity: 0.2,
        edgeLabelBackground: '#ffffff',
        edgeLabelBorder: '#cbd5e1',
        edgeLabelText: '#0f172a',
        edgeLabelSelectedBackground: '#eef2ff',
        edgeLabelSelectedText: '#312e81',
        edgeStrokeByKind: {
          unset: '#94a3b8',
          supports: '#059669',
          contradicts: '#dc2626',
          'money-flow': '#d97706',
          'legal-basis': '#2563eb',
          hierarchy: '#7c3aed',
          causes: '#ea580c',
          'timeline-next': '#0284c7',
          communication: '#0d9488',
          affiliated: '#9333ea',
          involves: '#64748b',
          relation: '#64748b',
        },
      };
    },

    listToolbarButtonGroups(): readonly ToolbarButtonGroupSpec[] {
      return TOOLBAR_BUTTON_GROUPS.map((item) => ({ ...item }));
    },

    resolveInitialCanvasHudDockState(): CanvasHudDockState {
      return {
        toolbar: DEFAULT_CANVAS_HUD_DOCK_STATE.toolbar,
        filter: DEFAULT_CANVAS_HUD_DOCK_STATE.filter,
      };
    },

    setCanvasHudMenuDock(
      current: CanvasHudDockState,
      menuId: CanvasFloatingMenuId,
      mode: CanvasMenuDockMode,
    ): Result<CanvasHudDockState> {
      const validated = validateCanvasHudDockState(current);
      if (!validated.ok) {
        return validated;
      }
      if (!isValidCanvasFloatingMenuId(menuId)) {
        return err('INVALID_INPUT', 'Unsupported CanvasFloatingMenuId.', { field: 'menuId' });
      }
      if (!isValidCanvasMenuDockMode(mode)) {
        return err('INVALID_INPUT', 'Unsupported CanvasMenuDockMode.', { field: 'mode' });
      }
      return ok({
        ...validated.value,
        [menuId]: mode,
      });
    },

    toggleCanvasHudMenuDock(
      current: CanvasHudDockState,
      menuId: CanvasFloatingMenuId,
    ): Result<CanvasHudDockState> {
      const validated = validateCanvasHudDockState(current);
      if (!validated.ok) {
        return validated;
      }
      if (!isValidCanvasFloatingMenuId(menuId)) {
        return err('INVALID_INPUT', 'Unsupported CanvasFloatingMenuId.', { field: 'menuId' });
      }
      const nextMode: CanvasMenuDockMode =
        validated.value[menuId] === 'docked' ? 'floating' : 'docked';
      return ok({
        ...validated.value,
        [menuId]: nextMode,
      });
    },

    computeCanvasHudTopSafePx(dockState: CanvasHudDockState): Result<number> {
      const validated = validateCanvasHudDockState(dockState);
      if (!validated.ok) {
        return validated;
      }
      const floatingCount =
        (validated.value.toolbar === 'floating' ? 1 : 0) +
        (validated.value.filter === 'floating' ? 1 : 0);
      if (floatingCount === 0) {
        return ok(CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX);
      }
      if (floatingCount === 1) {
        return ok(CANVAS_HUD_TOP_SAFE_ONE_FLOATING_PX);
      }
      return ok(CANVAS_HUD_TOP_SAFE_BOTH_FLOATING_PX);
    },

    evaluateActionPreconditions(input: ActionPreconditionInput): Result<ActionPreconditionResult> {
      return evaluatePreconditionInput(input);
    },

    evaluateCanvasWheelRouting(input: CanvasWheelRoutingInput): Result<CanvasWheelRoutingDecision> {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return err('INVALID_INPUT', 'wheel routing input must be an object.', { field: 'input' });
      }
      if (!VALID_CANVAS_PERSPECTIVE_MODES.has(input.perspective)) {
        return err('INVALID_INPUT', 'Unsupported CanvasPerspectiveMode.', { field: 'perspective' });
      }
      if (typeof input.deltaY !== 'number' || !Number.isFinite(input.deltaY)) {
        return err('INVALID_INPUT', 'deltaY must be a finite number.', { field: 'deltaY' });
      }
      if (typeof input.isInsideModelessWindow !== 'boolean') {
        return err('INVALID_INPUT', 'isInsideModelessWindow must be a boolean.', {
          field: 'isInsideModelessWindow',
        });
      }
      if (typeof input.isInsideScrollableChild !== 'boolean') {
        return err('INVALID_INPUT', 'isInsideScrollableChild must be a boolean.', {
          field: 'isInsideScrollableChild',
        });
      }
      if (typeof input.isInsideOverlayOrHud !== 'boolean') {
        return err('INVALID_INPUT', 'isInsideOverlayOrHud must be a boolean.', {
          field: 'isInsideOverlayOrHud',
        });
      }

      if (input.perspective !== 'relation') {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'non-relation-perspective',
        });
      }
      if (input.isInsideModelessWindow) {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'inside-modeless-window',
        });
      }
      if (input.isInsideOverlayOrHud) {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'inside-overlay-or-hud',
        });
      }
      if (input.isInsideScrollableChild) {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'inside-scrollable-child',
        });
      }
      if (input.deltaY === 0) {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'zero-delta',
        });
      }
      return ok({
        action: 'zoom-canvas',
        shouldPreventDefault: true,
        zoomFactor: input.deltaY < 0 ? 1.1 : 0.9,
      });
    },

    evaluateInteractiveViewportWheel(
      input: InteractiveViewportWheelInput,
    ): Result<InteractiveViewportWheelDecision> {
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return err('INVALID_INPUT', 'wheel routing input must be an object.', { field: 'input' });
      }
      if (
        typeof input.wheelBehavior !== 'string' ||
        !VALID_INTERACTIVE_WHEEL_BEHAVIORS.has(input.wheelBehavior)
      ) {
        return err('INVALID_INPUT', 'Unsupported InteractiveCanvasWheelBehavior.', {
          field: 'wheelBehavior',
        });
      }
      if (typeof input.deltaX !== 'number' || !Number.isFinite(input.deltaX)) {
        return err('INVALID_INPUT', 'deltaX must be a finite number.', { field: 'deltaX' });
      }
      if (typeof input.deltaY !== 'number' || !Number.isFinite(input.deltaY)) {
        return err('INVALID_INPUT', 'deltaY must be a finite number.', { field: 'deltaY' });
      }
      const booleanFields = [
        'ctrlOrMetaKey',
        'shiftKey',
        'isInsideModelessWindow',
        'isInsideScrollableChild',
        'isInsideOverlayOrHud',
      ] as const;
      for (const field of booleanFields) {
        if (typeof input[field] !== 'boolean') {
          return err('INVALID_INPUT', `${field} must be a boolean.`, { field });
        }
      }

      if (input.isInsideModelessWindow) {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'inside-modeless-window',
        });
      }
      if (input.isInsideOverlayOrHud) {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'inside-overlay-or-hud',
        });
      }
      if (input.isInsideScrollableChild) {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'inside-scrollable-child',
        });
      }
      if (input.shiftKey && !input.ctrlOrMetaKey) {
        const horizontalSource = input.deltaX !== 0 ? input.deltaX : input.deltaY;
        if (horizontalSource === 0) {
          return ok({
            action: 'allow-native-scroll',
            shouldPreventDefault: false,
            reason: 'zero-delta',
          });
        }
        return ok({
          action: 'pan',
          shouldPreventDefault: true,
          deltaPanX: Math.round(-horizontalSource * CANVAS_SHIFT_WHEEL_PAN_FACTOR),
          deltaPanY: 0,
        });
      }
      if (input.wheelBehavior === 'scroll-unless-modifier' && !input.ctrlOrMetaKey) {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'scroll-mode-without-modifier',
        });
      }
      if (input.deltaY === 0) {
        return ok({
          action: 'allow-native-scroll',
          shouldPreventDefault: false,
          reason: 'zero-delta',
        });
      }
      return ok({
        action: 'zoom',
        shouldPreventDefault: true,
        zoomFactor: input.deltaY < 0 ? 1.1 : 0.9,
      });
    },

    resolvePerspectiveSvgThemeTokens(isDarkMode: boolean): ResolvedPerspectiveSvgThemeTokens {
      const canvasTokens = this.resolveCanvasSvgThemeTokens(isDarkMode);
      if (isDarkMode) {
        return {
          isDarkMode: true,
          surfaceBg: '#0f172a',
          surfaceBorder: '#334155',
          gridLine: '#1e293b',
          axisLine: '#475569',
          axisText: '#cbd5e1',
          mutedText: '#94a3b8',
          primaryText: '#f1f5f9',
          gapBreakFill: '#1e293b',
          gapBreakStroke: '#64748b',
          gapBreakText: '#cbd5e1',
          todayLineStroke: '#38bdf8',
          deadlineLineStroke: '#f59e0b',
          deadlineOverdueStroke: '#f87171',
          deadlineUrgentStroke: '#fb923c',
          ganttBarFill: '#1e3a5f',
          ganttBarStroke: '#38bdf8',
          ganttBarText: '#e0f2fe',
          swimlaneStripeEven: '#0f172a',
          swimlaneStripeOdd: '#141f35',
          swimlaneHeaderBg: '#1e293b',
          nodeCardBg: '#1e293b',
          nodeCardBorder: '#475569',
          nodeCardSelectedBg: '#312e81',
          nodeCardSelectedBorder: '#818cf8',
          nodeKindAccent: {
            fact: '#38bdf8',
            context: '#94a3b8',
            claim: '#f472b6',
            evidence: '#34d399',
            document: '#a78bfa',
            message: '#2dd4bf',
            agreement: '#60a5fa',
            transaction: '#fbbf24',
            deadline: '#f87171',
            law: '#818cf8',
            actor: '#c084fc',
          },
          orgContainerBg: '#111827',
          orgContainerBorder: '#475569',
          orgContainerTitleText: '#e2e8f0',
          elbowConnectorStroke: '#64748b',
          informalConnectorStroke: '#94a3b8',
          factionSelfBg: '#0c2340',
          factionSelfBorder: '#3b82f6',
          factionOpponentBg: '#2b1218',
          factionOpponentBorder: '#f43f5e',
          factionThirdBg: '#172033',
          factionThirdBorder: '#64748b',
          egoRingStroke: '#334155',
          egoCenterBg: '#312e81',
          egoCenterBorder: '#818cf8',
          egoAlterArcStroke: '#64748b',
          heatmapScale: ['#1e293b', '#1e3a8a', '#1d4ed8', '#3b82f6', '#93c5fd'],
          crosshairHighlightBg: '#1e293b',
          edgeStrokeByKind: { ...canvasTokens.edgeStrokeByKind },
          uncertaintyBandFill: '#172554',
          uncertaintyBandStroke: '#38bdf8',
          uncertaintyBandText: '#e0f2fe',
          uncertaintyConflictFill: '#451a1a',
          uncertaintyConflictStroke: '#f87171',
          uncertaintyBracketStroke: '#38bdf8',
        };
      }
      return {
        isDarkMode: false,
        surfaceBg: '#ffffff',
        surfaceBorder: '#cbd5e1',
        gridLine: '#e2e8f0',
        axisLine: '#64748b',
        axisText: '#334155',
        mutedText: '#64748b',
        primaryText: '#0f172a',
        gapBreakFill: '#f1f5f9',
        gapBreakStroke: '#94a3b8',
        gapBreakText: '#475569',
        todayLineStroke: '#0284c7',
        deadlineLineStroke: '#d97706',
        deadlineOverdueStroke: '#dc2626',
        deadlineUrgentStroke: '#ea580c',
        ganttBarFill: '#e0f2fe',
        ganttBarStroke: '#0284c7',
        ganttBarText: '#0c4a6e',
        swimlaneStripeEven: '#ffffff',
        swimlaneStripeOdd: '#f8fafc',
        swimlaneHeaderBg: '#f1f5f9',
        nodeCardBg: '#ffffff',
        nodeCardBorder: '#cbd5e1',
        nodeCardSelectedBg: '#eef2ff',
        nodeCardSelectedBorder: '#4f46e5',
        nodeKindAccent: {
          fact: '#0284c7',
          context: '#64748b',
          claim: '#db2777',
          evidence: '#059669',
          document: '#7c3aed',
          message: '#0d9488',
          agreement: '#2563eb',
          transaction: '#d97706',
          deadline: '#dc2626',
          law: '#4f46e5',
          actor: '#9333ea',
        },
        orgContainerBg: '#f8fafc',
        orgContainerBorder: '#cbd5e1',
        orgContainerTitleText: '#1e293b',
        elbowConnectorStroke: '#64748b',
        informalConnectorStroke: '#94a3b8',
        factionSelfBg: '#eff6ff',
        factionSelfBorder: '#3b82f6',
        factionOpponentBg: '#fff1f2',
        factionOpponentBorder: '#f43f5e',
        factionThirdBg: '#f8fafc',
        factionThirdBorder: '#94a3b8',
        egoRingStroke: '#cbd5e1',
        egoCenterBg: '#eef2ff',
        egoCenterBorder: '#4f46e5',
        egoAlterArcStroke: '#94a3b8',
        heatmapScale: ['#f1f5f9', '#dbeafe', '#93c5fd', '#3b82f6', '#1d4ed8'],
        crosshairHighlightBg: '#f1f5f9',
        edgeStrokeByKind: { ...canvasTokens.edgeStrokeByKind },
        uncertaintyBandFill: '#f0f9ff',
        uncertaintyBandStroke: '#0284c7',
        uncertaintyBandText: '#0c4a6e',
        uncertaintyConflictFill: '#fef2f2',
        uncertaintyConflictStroke: '#dc2626',
        uncertaintyBracketStroke: '#0284c7',
      };
    },

    formatHumanFirstEntityLabel(input: HumanFirstEntityLabelInput): string {
      const rawTitle = typeof input?.title === 'string' ? input.title.trim() : '';
      const fallback =
        typeof input?.fallbackLabel === 'string' && input.fallbackLabel.trim().length > 0
          ? input.fallbackLabel.trim()
          : '無題の記録';
      const baseTitle = rawTitle.length > 0 ? rawTitle : fallback;
      const kindLabel = typeof input?.kindLabel === 'string' ? input.kindLabel.trim() : '';
      return kindLabel.length > 0 ? `${baseTitle}（${kindLabel}）` : baseTitle;
    },

    resolveModelessWindowLaunchPlacement,
    computeAnchoredPopoverLayout,
  };
}

const VALID_ANCHORED_POPOVER_PLACEMENTS = new Set<AnchoredPopoverPlacement>([
  'bottom-start',
  'bottom-end',
  'top-start',
  'top-end',
]);

function isFiniteNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function computeAnchoredPopoverLayout(
  input: AnchoredPopoverLayoutInput,
): Result<AnchoredPopoverLayout> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return err('INVALID_INPUT', 'Popover layout input must be an object.', { field: 'input' });
  }

  const triggerRect = input.triggerRect;
  if (
    !triggerRect ||
    typeof triggerRect !== 'object' ||
    Array.isArray(triggerRect) ||
    typeof triggerRect.left !== 'number' ||
    !Number.isFinite(triggerRect.left) ||
    typeof triggerRect.top !== 'number' ||
    !Number.isFinite(triggerRect.top) ||
    !isFiniteNonNegativeNumber(triggerRect.width) ||
    !isFiniteNonNegativeNumber(triggerRect.height)
  ) {
    return err(
      'INVALID_INPUT',
      'triggerRect must have finite left/top and non-negative finite width/height.',
      { field: 'triggerRect' },
    );
  }

  const popoverSize = input.popoverSize;
  if (
    !popoverSize ||
    typeof popoverSize !== 'object' ||
    Array.isArray(popoverSize) ||
    !isFinitePositiveNumber(popoverSize.width) ||
    !isFinitePositiveNumber(popoverSize.height)
  ) {
    return err('INVALID_INPUT', 'popoverSize must have positive finite width and height.', {
      field: 'popoverSize',
    });
  }

  const viewport = input.viewport;
  if (
    !viewport ||
    typeof viewport !== 'object' ||
    Array.isArray(viewport) ||
    !isFinitePositiveNumber(viewport.width) ||
    !isFinitePositiveNumber(viewport.height)
  ) {
    return err('INVALID_INPUT', 'viewport must have positive finite width and height.', {
      field: 'viewport',
    });
  }

  if (
    typeof input.preferredPlacement !== 'string' ||
    !VALID_ANCHORED_POPOVER_PLACEMENTS.has(input.preferredPlacement)
  ) {
    return err('INVALID_INPUT', 'Unsupported AnchoredPopoverPlacement.', {
      field: 'preferredPlacement',
    });
  }

  const margin = input.marginPx ?? POPOVER_VIEWPORT_MARGIN_PX;
  if (!isFiniteNonNegativeNumber(margin)) {
    return err('INVALID_INPUT', 'marginPx must be a non-negative finite number.', {
      field: 'marginPx',
    });
  }

  const gap = input.gapPx ?? POPOVER_TRIGGER_GAP_PX;
  if (!isFiniteNonNegativeNumber(gap)) {
    return err('INVALID_INPUT', 'gapPx must be a non-negative finite number.', {
      field: 'gapPx',
    });
  }

  const ratio = input.maxHeightRatio ?? POPOVER_MAX_VIEWPORT_HEIGHT_RATIO;
  if (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio <= 0 || ratio > 1) {
    return err('INVALID_INPUT', 'maxHeightRatio must be a finite number in (0, 1].', {
      field: 'maxHeightRatio',
    });
  }

  const maxWidth = Math.max(1, Math.floor(viewport.width - margin * 2));
  const effectiveWidth = Math.min(popoverSize.width, maxWidth);

  const viewportMaxHeight = Math.max(1, Math.floor(viewport.height - margin * 2));
  const ratioCapHeight = Math.max(
    Math.min(POPOVER_MIN_HEIGHT_PX, viewportMaxHeight),
    Math.floor(viewport.height * ratio),
  );
  const globalMaxHeight = Math.min(viewportMaxHeight, ratioCapHeight);

  const triggerBottom = triggerRect.top + triggerRect.height;
  const spaceBelow = Math.max(0, Math.floor(viewport.height - margin - (triggerBottom + gap)));
  const spaceAbove = Math.max(0, Math.floor(triggerRect.top - gap - margin));
  const desiredHeight = Math.min(popoverSize.height, globalMaxHeight);

  const prefersBottom = input.preferredPlacement.startsWith('bottom-');
  const horizontalAlign = input.preferredPlacement.endsWith('-end') ? 'end' : 'start';

  let resolvedVertical: 'bottom' | 'top';
  let flippedVertically: boolean;
  if (prefersBottom) {
    if (spaceBelow >= desiredHeight || spaceBelow >= spaceAbove) {
      resolvedVertical = 'bottom';
      flippedVertically = false;
    } else {
      resolvedVertical = 'top';
      flippedVertically = true;
    }
  } else {
    if (spaceAbove >= desiredHeight || spaceAbove >= spaceBelow) {
      resolvedVertical = 'top';
      flippedVertically = false;
    } else {
      resolvedVertical = 'bottom';
      flippedVertically = true;
    }
  }

  const resolvedPlacement: AnchoredPopoverPlacement = `${resolvedVertical}-${horizontalAlign}`;
  const availableSideSpace = resolvedVertical === 'bottom' ? spaceBelow : spaceAbove;
  const minUsableHeight = Math.min(POPOVER_MIN_HEIGHT_PX, globalMaxHeight);
  const maxHeight =
    availableSideSpace >= minUsableHeight
      ? Math.min(globalMaxHeight, availableSideSpace)
      : globalMaxHeight;
  const effectiveHeight = Math.min(popoverSize.height, maxHeight);

  const rawTop =
    resolvedVertical === 'bottom' ? triggerBottom + gap : triggerRect.top - gap - effectiveHeight;
  const hardMaxTop = Math.max(0, Math.floor(viewport.height - effectiveHeight));
  const minTop = Math.min(margin, hardMaxTop);
  const maxTop = Math.min(hardMaxTop, Math.max(minTop, viewport.height - margin - effectiveHeight));
  const top = Math.max(
    0,
    Math.min(hardMaxTop, Math.round(Math.min(maxTop, Math.max(minTop, rawTop)))),
  );

  const rawLeft =
    horizontalAlign === 'start'
      ? triggerRect.left
      : triggerRect.left + triggerRect.width - effectiveWidth;
  const hardMaxLeft = Math.max(0, Math.floor(viewport.width - effectiveWidth));
  const minLeft = Math.min(margin, hardMaxLeft);
  const maxLeft = Math.min(
    hardMaxLeft,
    Math.max(minLeft, viewport.width - margin - effectiveWidth),
  );
  const left = Math.max(
    0,
    Math.min(hardMaxLeft, Math.round(Math.min(maxLeft, Math.max(minLeft, rawLeft)))),
  );

  return ok({
    left,
    top,
    maxHeight,
    maxWidth,
    resolvedPlacement,
    flippedVertically,
  });
}

const VALID_CANVAS_PERSPECTIVE_MODES = new Set<string>(['relation', 'timeline', 'actor', 'claims']);

const VALID_OCR_SOURCE_KINDS = new Set(['text-only', 'image-only', 'image-and-text']);
const VALID_SHARE_DELIVERY_MODES = new Set(['firestore-link', 'offline-html']);
const VALID_ATTACHMENT_SELECTION_KINDS = new Set(['none', 'all', 'selected']);

const REMEDIATION_AI_SETTINGS = {
  label: 'BYO-AI・仮名辞書を開く',
  targetTab: 'settings' as const,
  targetSubTab: 'ai-pseudo',
};

const REMEDIATION_SYNC_SETTINGS = {
  label: '同期・クラウド設定を開く',
  targetTab: 'settings' as const,
  targetSubTab: 'sync',
};

function isFiniteNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function evaluatePreconditionInput(
  input: ActionPreconditionInput,
): Result<ActionPreconditionResult> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return err('INVALID_INPUT', 'Precondition input must be an object.', { field: 'input' });
  }
  const raw = input as Record<string, unknown>;
  switch (input.action) {
    case 'ai-consultant': {
      if (
        typeof input.isVaultUnlocked !== 'boolean' ||
        typeof input.hasActiveCase !== 'boolean' ||
        typeof input.hasRegisteredLlmProfile !== 'boolean'
      ) {
        return err('INVALID_INPUT', 'ai-consultant precondition booleans are required.');
      }
      if (!input.isVaultUnlocked) {
        return ok({
          allowed: false,
          reason: '金庫がロックされています。解錠してから対話型AI相談を利用してください。',
        });
      }
      if (!input.hasActiveCase) {
        return ok({
          allowed: false,
          reason: '対象事案が選択されていません。事案を作成または選択してください。',
        });
      }
      if (!input.hasRegisteredLlmProfile) {
        return ok({
          allowed: false,
          reason:
            '対話型AI相談を使うには、「金庫・設定 ＞ BYO-AI・仮名辞書」でローカルLLMまたはご自身のクラウドAIを登録してください。',
          remediation: REMEDIATION_AI_SETTINGS,
        });
      }
      return ok({ allowed: true });
    }

    case 'byo-ai-ocr': {
      if (
        typeof input.hasRegisteredLlmProfile !== 'boolean' ||
        !VALID_OCR_SOURCE_KINDS.has(input.sourceKind) ||
        !isFiniteNonNegativeInt(input.draftTextLength) ||
        typeof input.isImageOrPdfEvidence !== 'boolean'
      ) {
        return err('INVALID_INPUT', 'byo-ai-ocr precondition fields are invalid.');
      }
      if (!input.hasRegisteredLlmProfile) {
        return ok({
          allowed: false,
          reason:
            'BYO-AI OCR補正を使うには、「金庫・設定 ＞ BYO-AI・仮名辞書」でAIプロファイルを登録してください。',
          remediation: REMEDIATION_AI_SETTINGS,
        });
      }
      if (
        (input.sourceKind === 'image-only' || input.sourceKind === 'image-and-text') &&
        !input.isImageOrPdfEvidence
      ) {
        return ok({
          allowed: false,
          reason: '画像送信モードは画像またはPDF証跡でのみ利用できます。',
        });
      }
      if (
        (input.sourceKind === 'text-only' || input.sourceKind === 'image-and-text') &&
        input.draftTextLength === 0
      ) {
        return ok({
          allowed: false,
          reason: 'ローカルOCR下書きテキストを入力してください。',
          missingFields: ['draftText'],
        });
      }
      return ok({ allowed: true });
    }

    case 'canvas-ai-diff': {
      if (
        typeof input.hasRegisteredLlmProfile !== 'boolean' ||
        typeof input.hasDocumentSelected !== 'boolean' ||
        !isFiniteNonNegativeInt(input.instructionLength)
      ) {
        return err('INVALID_INPUT', 'canvas-ai-diff precondition fields are invalid.');
      }
      if (!input.hasRegisteredLlmProfile) {
        return ok({
          allowed: false,
          reason:
            'AI差分推敲を使うには、「金庫・設定 ＞ BYO-AI・仮名辞書」でAIプロファイルを登録してください。',
          remediation: REMEDIATION_AI_SETTINGS,
        });
      }
      if (!input.hasDocumentSelected) {
        return ok({
          allowed: false,
          reason: '推敲対象の文書を選択してください。',
        });
      }
      if (input.instructionLength === 0) {
        return ok({
          allowed: false,
          reason: 'AIへの修正指示を入力してください。',
          missingFields: ['instruction'],
        });
      }
      return ok({ allowed: true });
    }

    case 'law-ai-insight': {
      if (
        typeof input.hasRegisteredLlmProfile !== 'boolean' ||
        typeof input.usesLocalRuleFallback !== 'boolean' ||
        !isFiniteNonNegativeInt(input.sourceTextLength)
      ) {
        return err('INVALID_INPUT', 'law-ai-insight precondition fields are invalid.');
      }
      if (input.sourceTextLength === 0) {
        return ok({
          allowed: false,
          reason: '分析対象のテキストを入力してください。',
          missingFields: ['sourceText'],
        });
      }
      if (!input.hasRegisteredLlmProfile) {
        if (input.usesLocalRuleFallback) {
          return ok({
            allowed: true,
            notice:
              'BYO-AIが未登録のため、ローカル仮名化ルールに基づく簡易プロンプト生成で実行します。AIから直接回答を得るには設定でAIを登録してください。',
            remediation: REMEDIATION_AI_SETTINGS,
          });
        }
        return ok({
          allowed: false,
          reason: 'AIインサイトを実行するにはBYO-AIプロファイルを登録してください。',
          remediation: REMEDIATION_AI_SETTINGS,
        });
      }
      return ok({ allowed: true });
    }

    case 'scoped-share-create': {
      if (
        !VALID_SHARE_DELIVERY_MODES.has(input.deliveryMode) ||
        !VALID_OPERATION_MODES.has(input.operationMode) ||
        typeof input.isFirebaseAuthenticated !== 'boolean' ||
        !VALID_ATTACHMENT_SELECTION_KINDS.has(input.attachmentSelectionKind) ||
        !isFiniteNonNegativeInt(input.selectedAttachmentCount) ||
        !isFiniteNonNegativeInt(input.totalAttachmentBytes) ||
        !isFinitePositiveNumber(input.maxAttachmentBytes)
      ) {
        return err('INVALID_INPUT', 'scoped-share-create precondition fields are invalid.');
      }
      if (input.deliveryMode === 'firestore-link') {
        const supportsFirestore =
          input.operationMode === 'mode-c1-byo-firebase' ||
          input.operationMode === 'mode-c2-owner-firebase';
        if (!supportsFirestore) {
          return ok({
            allowed: false,
            reason:
              'Firestore共有リンクは Firebase 同期モード（C-1 / C-2）でのみ作成できます。オフラインHTML共有を選択してください。',
            blockedOptionIds: ['firestore-link'],
            remediation: REMEDIATION_SYNC_SETTINGS,
          });
        }
        if (!input.isFirebaseAuthenticated) {
          return ok({
            allowed: false,
            reason:
              'Firestore共有リンクを作成するには、Firebase へサインインしてから実行してください。',
            blockedOptionIds: ['firestore-link'],
            remediation: REMEDIATION_SYNC_SETTINGS,
          });
        }
      }
      if (input.attachmentSelectionKind === 'selected' && input.selectedAttachmentCount === 0) {
        return ok({
          allowed: false,
          reason: '添付する証跡を1件以上選択してください。',
          missingFields: ['selectedAttachments'],
        });
      }
      if (
        input.attachmentSelectionKind !== 'none' &&
        input.totalAttachmentBytes > input.maxAttachmentBytes
      ) {
        return ok({
          allowed: false,
          reason: `選択した添付ファイルの合計サイズが上限（${input.maxAttachmentBytes.toLocaleString('ja-JP')} bytes）を超えています。`,
        });
      }
      return ok({ allowed: true });
    }

    case 'mints-zip-export': {
      if (
        !isStringArray(input.passwordProtectedEvidenceIds) ||
        !isFiniteNonNegativeInt(input.targetEvidenceCount)
      ) {
        return err('INVALID_INPUT', 'mints-zip-export precondition fields are invalid.');
      }
      const blockedIds = input.passwordProtectedEvidenceIds
        .map((id) => id.trim())
        .filter((id) => id.length > 0);
      if (blockedIds.length > 0) {
        return ok({
          allowed: false,
          reason: `パスワード保護PDF（${blockedIds.join(', ')}）が含まれています。mints提出前に保護解除したファイルを登録し直すか、対象から除外してください。`,
          blockedOptionIds: blockedIds,
        });
      }
      if (input.targetEvidenceCount === 0) {
        return ok({
          allowed: false,
          reason: '出力対象の証跡が0件です。号証として出力する証跡を追加してください。',
        });
      }
      return ok({ allowed: true });
    }

    case 'r2-backup-upload': {
      if (
        typeof input.endpoint !== 'string' ||
        typeof input.bucket !== 'string' ||
        typeof input.accessKeyId !== 'string' ||
        typeof input.secretAccessKey !== 'string'
      ) {
        return err('INVALID_INPUT', 'r2-backup-upload precondition fields must be strings.');
      }
      const missingFields: string[] = [];
      if (input.endpoint.trim().length === 0) missingFields.push('endpoint');
      if (input.bucket.trim().length === 0) missingFields.push('bucket');
      if (input.accessKeyId.trim().length === 0) missingFields.push('accessKeyId');
      if (input.secretAccessKey.trim().length === 0) missingFields.push('secretAccessKey');
      if (missingFields.length > 0) {
        return ok({
          allowed: false,
          reason: `Cloudflare R2 の必須項目が未入力です（${missingFields.join(', ')}）。`,
          missingFields,
        });
      }
      return ok({ allowed: true });
    }

    case 'cloud-migration': {
      if (
        !isStringArray(input.connectedProviders) ||
        typeof input.sourceProvider !== 'string' ||
        typeof input.targetProvider !== 'string'
      ) {
        return err('INVALID_INPUT', 'cloud-migration precondition fields are invalid.');
      }
      const uniqueProviders = new Set(
        input.connectedProviders.map((p) => p.trim()).filter((p) => p.length > 0),
      );
      if (uniqueProviders.size < 2) {
        return ok({
          allowed: false,
          reason: 'クラウド間移行を実行するには、2つ以上のクラウド保存先を連携してください。',
          remediation: REMEDIATION_SYNC_SETTINGS,
        });
      }
      const src = input.sourceProvider.trim();
      const dst = input.targetProvider.trim();
      if (src.length === 0 || dst.length === 0 || src === dst) {
        return ok({
          allowed: false,
          reason: '移行元と移行先には異なるクラウド保存先を選択してください。',
        });
      }
      if (!uniqueProviders.has(src) || !uniqueProviders.has(dst)) {
        return ok({
          allowed: false,
          reason: '選択された移行元・移行先のクラウド保存先が未連携です。',
          remediation: REMEDIATION_SYNC_SETTINGS,
        });
      }
      return ok({ allowed: true });
    }

    case 'orphan-blob-dry-run': {
      if (!isStringArray(input.connectedProviders) || typeof input.targetProvider !== 'string') {
        return err('INVALID_INPUT', 'orphan-blob-dry-run precondition fields are invalid.');
      }
      const uniqueProviders = new Set(
        input.connectedProviders.map((p) => p.trim()).filter((p) => p.length > 0),
      );
      const target = input.targetProvider.trim();
      if (uniqueProviders.size === 0 || target.length === 0 || !uniqueProviders.has(target)) {
        return ok({
          allowed: false,
          reason: '孤立ファイル検査を実行するには、対象のクラウド保存先を先に連携してください。',
          remediation: REMEDIATION_SYNC_SETTINGS,
        });
      }
      return ok({ allowed: true });
    }

    case 'node-connect-form': {
      if (
        !isFiniteNonNegativeInt(input.availableNodeCount) ||
        typeof input.fromNodeId !== 'string' ||
        typeof input.toNodeId !== 'string'
      ) {
        return err('INVALID_INPUT', 'node-connect-form precondition fields are invalid.');
      }
      if (input.availableNodeCount < 2) {
        return ok({
          allowed: false,
          reason: 'ノード間を接続するには、2件以上のノードが必要です。',
        });
      }
      const fromId = input.fromNodeId.trim();
      const toId = input.toNodeId.trim();
      if (fromId.length === 0 || toId.length === 0) {
        return ok({
          allowed: false,
          reason: '接続元ノードと接続先ノードを選択してください。',
          missingFields: [
            ...(fromId.length === 0 ? ['fromNodeId'] : []),
            ...(toId.length === 0 ? ['toNodeId'] : []),
          ],
        });
      }
      if (fromId === toId) {
        return ok({
          allowed: false,
          reason: '同一ノード同士（自己ループ）は接続できません。別のノードを選択してください。',
        });
      }
      return ok({ allowed: true });
    }

    default:
      return err('INVALID_INPUT', `Unsupported precondition action: ${String(raw.action)}`, {
        field: 'action',
      });
  }
}

function isValidCanvasFloatingMenuId(value: unknown): value is CanvasFloatingMenuId {
  return value === 'toolbar' || value === 'filter';
}

function isValidCanvasMenuDockMode(value: unknown): value is CanvasMenuDockMode {
  return value === 'docked' || value === 'floating';
}

function validateCanvasHudDockState(value: unknown): Result<CanvasHudDockState> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return err('INVALID_INPUT', 'dockState must be an object.', { field: 'dockState' });
  }
  const candidate = value as Record<string, unknown>;
  if (
    !isValidCanvasMenuDockMode(candidate.toolbar) ||
    !isValidCanvasMenuDockMode(candidate.filter)
  ) {
    return err(
      'INVALID_INPUT',
      'dockState.toolbar and dockState.filter must be docked or floating.',
      {
        field: 'dockState',
      },
    );
  }
  return ok({
    toolbar: candidate.toolbar,
    filter: candidate.filter,
  });
}
