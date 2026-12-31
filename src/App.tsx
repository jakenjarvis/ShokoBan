import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FatalRecoveryAction } from './app/clientBootstrap.contract';
import { ClientErrorBoundary } from './app/clientBootstrapAndErrorBoundary';
import { AiAndLawView } from './components/AiAndLawView';
import { AppShell } from './components/AppShell';
import {
  CrossScopeManagementHub,
  type CrossScopeViewId,
} from './components/CrossScopeManagementHub';
import { EvidenceWorkspaceView } from './components/EvidenceWorkspaceView';
import { type CanonicalHelpSectionId, HelpPage, type HelpSectionId } from './components/HelpPage';
import { LandingPage } from './components/LandingPage';
import {
  LibrarySettingsGuideView,
  type SettingsViewId,
} from './components/LibrarySettingsGuideView';
import { ModelessWindowProvider } from './components/modeless/ModelessWindowContext';
import { ModelessWindowHost } from './components/modeless/ModelessWindowHost';
import { NodeGraphView } from './components/NodeGraphView';
import { OutputAndShareView, type OutputSubTabId } from './components/OutputAndShareView';
import { PaymentsLedgerView, type PaymentsSubTabId } from './components/PaymentsLedgerView';
import type {
  UiGlobalMessageDockMode,
  UiGlobalMessageItem,
  UiGlobalMessageTone,
  UiSheetTabBarProps,
} from './components/primitives';
import { ShareGuestViewer } from './components/ShareGuestViewer';
import { TimelinePersonOrgView } from './components/TimelinePersonOrgView';
import { VaultGateScreen } from './components/VaultGateScreen';
import { WorkspaceSkeleton } from './components/WorkspaceSkeleton';
import type { DisplayFontSizeKey } from './domain/config/vaultConfigPolicy.contract';
import { createWorkspaceFlowAndWindowPolicy } from './domain/config/workspaceFlowAndWindowPolicy';
import {
  type AppTopPage,
  UNIFIED_SHELL_LAYOUT,
  type UnifiedShellViewId,
  type WorkspaceTabKey,
} from './domain/config/workspaceFlowAndWindowPolicy.contract';
import type { NodePerspectiveMode } from './domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import { createWorkspaceSheetEngine } from './domain/graph/workspaceSheetEngine';
import {
  type OpenPageTabCollectionState,
  WORKSPACE_SHEET_KIND_CATALOG,
  type WorkspaceSheetKind,
  type WorkspaceSheetViewConfig,
} from './domain/graph/workspaceSheetEngine.contract';
import type { SearchFocusRoute } from './domain/search/vaultSearchIndexEngine.contract';
import { useVault, VaultProvider } from './store/vaultStore';

const entryFlowPolicy = createWorkspaceFlowAndWindowPolicy();
const workspaceSheetEngine = createWorkspaceSheetEngine();
const MAX_GLOBAL_MESSAGES = 20;

function handleFatalRecovery(action: FatalRecoveryAction): void {
  if (action.kind === 'lock-and-clear-ram') {
    window.history.replaceState({}, '', '/app');
    window.location.reload();
    return;
  }
  if (action.kind === 'reload-safe') {
    window.location.reload();
  }
}

function parseInitialTopPage(pathname: string): AppTopPage {
  if (pathname === '/help' || pathname.startsWith('/help/')) {
    return 'help';
  }
  if (pathname === '/app' || pathname.startsWith('/app/')) {
    return 'app';
  }
  return 'landing';
}

function toLegacyWorkspaceTab(view: UnifiedShellViewId): WorkspaceTabKey {
  if (view === 'graph' || view === 'payments' || view === 'output') {
    return view;
  }
  return 'settings';
}

function isSettingsUnifiedView(
  view: UnifiedShellViewId,
): view is Exclude<SettingsViewId, 'global-library'> {
  return (
    view === 'workspace-settings' ||
    view === 'workspace-trash' ||
    view === 'global-ai' ||
    view === 'global-sync' ||
    view === 'global-vault'
  );
}

function isCrossScopeView(view: UnifiedShellViewId): view is CrossScopeViewId {
  return (
    view === 'cross-pseudonyms' ||
    view === 'cross-actors' ||
    view === 'cross-laws' ||
    view === 'cross-assets' ||
    view === 'cross-templates'
  );
}

function resolveHelpSectionFromView(view: UnifiedShellViewId): CanonicalHelpSectionId | null {
  switch (view) {
    case 'help-guide':
      return 'guide';
    case 'help-security':
      return 'security';
    case 'help-modes':
      return 'modes';
    case 'help-faq':
      return 'faq';
    default:
      return null;
  }
}

function resolveViewFromHelpSection(section?: HelpSectionId): UnifiedShellViewId {
  switch (section) {
    case 'security':
    case 'tech-spec':
      return 'help-security';
    case 'modes':
    case 'self-host':
      return 'help-modes';
    case 'faq':
    case 'disclaimer':
      return 'help-faq';
    default:
      return 'help-guide';
  }
}

function resolvePerspectiveForSearchRoute(route: SearchFocusRoute): NodePerspectiveMode {
  if (route.entityKind === 'event' || route.entityKind === 'deadline') {
    return 'timeline';
  }
  if (route.entityKind === 'actor') {
    return 'actor';
  }
  if (route.entityKind === 'claim') {
    return 'claims';
  }
  return 'relation';
}

function defaultSheetKindForPerspective(perspective: NodePerspectiveMode): WorkspaceSheetKind {
  switch (perspective) {
    case 'timeline':
      return 'timeline-swimlane';
    case 'actor':
      return 'actor-org-chart';
    case 'claims':
      return 'claims-matrix';
    default:
      return 'relation-map';
  }
}

function sheetMatchesPerspective(
  sheetKind: WorkspaceSheetKind,
  perspective: NodePerspectiveMode,
): boolean {
  if (perspective === 'relation') return sheetKind === 'relation-map';
  if (perspective === 'timeline') return sheetKind.startsWith('timeline-');
  if (perspective === 'actor') return sheetKind.startsWith('actor-');
  return sheetKind === 'claims-matrix';
}

const ShokoBanAppRouter: React.FC = () => {
  const {
    isBooting,
    hasExistingVault,
    isUnlocked,
    activeCase,
    activeCaseId,
    globalData,
    maskText,
    getCurrentIso,
    updateGlobalSettings,
    updateCaseWorkspaceSheets,
  } = useVault();

  const handleToggleDarkMode = useCallback(() => {
    void updateGlobalSettings({ darkMode: !globalData.darkMode });
  }, [globalData.darkMode, updateGlobalSettings]);

  const handleChangeFontSize = useCallback(
    (nextFontSize: DisplayFontSizeKey) => {
      void updateGlobalSettings({ fontSize: nextFontSize });
    },
    [updateGlobalSettings],
  );

  const initialShareId = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  }, []);

  const [guestShareId, setGuestShareId] = useState<string | null>(initialShareId);
  const [requestedPage, setRequestedPage] = useState<AppTopPage>(() =>
    parseInitialTopPage(window.location.pathname),
  );
  const [explicitStayOnLanding, setExplicitStayOnLanding] = useState(false);
  const [requestedGuestShare, setRequestedGuestShare] = useState<boolean>(Boolean(initialShareId));
  const [activeView, setActiveView] = useState<UnifiedShellViewId>(() => {
    if (initialShareId) return 'guest-share';
    const top = parseInitialTopPage(window.location.pathname);
    if (top === 'help') return 'help-guide';
    if (top === 'app') return 'graph';
    return 'overview';
  });
  const [helpSection, setHelpSection] = useState<CanonicalHelpSectionId>('guide');
  const [gateInitialSubView, setGateInitialSubView] = useState<'primary' | 'recover' | 'restore'>(
    'primary',
  );

  const [openPageTabState, setOpenPageTabState] = useState<OpenPageTabCollectionState>({
    tabs: [],
    activePageViewId: null,
  });
  const [globalMessages, setGlobalMessages] = useState<readonly UiGlobalMessageItem[]>([]);
  const [messageDockMode, setMessageDockMode] = useState<UiGlobalMessageDockMode>('expanded');
  const [sidebarInsetPx, setSidebarInsetPx] = useState<number>(
    UNIFIED_SHELL_LAYOUT.sidebarExpandedWidthPx,
  );

  const [focusedEntityId, setFocusedEntityId] = useState<string | null>(null);
  const [focusedPerspective, setFocusedPerspective] = useState<NodePerspectiveMode | null>(null);
  const [focusedPaymentsSubTab, setFocusedPaymentsSubTab] = useState<PaymentsSubTabId | null>(null);
  const [focusedOutputSubTab, setFocusedOutputSubTab] = useState<OutputSubTabId | null>(null);
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState<string | null>(null);
  const [focusSeq, setFocusSeq] = useState(0);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<{
    readonly seq: number;
    readonly text: string;
  } | null>(null);
  const [aiConsultantOpenToken, setAiConsultantOpenToken] = useState(0);
  const [restoreFocusToken, setRestoreFocusToken] = useState(0);

  const initializedAfterBootRef = useRef(false);
  const lastUnlockedViewRef = useRef<UnifiedShellViewId>('graph');
  const prevActiveCaseIdRef = useRef(activeCaseId);
  const messageSeqRef = useRef(0);
  const sheetIdSeqRef = useRef(0);

  const sidebarLabelByViewId = useMemo(() => {
    const map = new Map<UnifiedShellViewId, string>();
    for (const item of entryFlowPolicy.listUnifiedSidebarItems()) {
      map.set(item.viewId, item.label);
    }
    return map;
  }, []);

  const handleNotifyMessage = useCallback((tone: UiGlobalMessageTone, message: string) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    messageSeqRef.current += 1;
    const id = `msg-${messageSeqRef.current}`;
    setGlobalMessages((prev) => {
      const next: UiGlobalMessageItem[] = [
        { id, tone, text: trimmed, dismissible: true },
        ...prev.filter((m) => m.text !== trimmed),
      ];
      return next.slice(0, MAX_GLOBAL_MESSAGES);
    });
    if (tone === 'error' || tone === 'warn') {
      setMessageDockMode((prev) => (prev === 'hidden' ? 'expanded' : prev));
    }
  }, []);

  const handleDismissGlobalMessage = useCallback((messageId: string) => {
    setGlobalMessages((prev) => prev.filter((m) => m.id !== messageId));
  }, []);

  const handleDismissAllGlobalMessages = useCallback(() => {
    setGlobalMessages([]);
  }, []);

  const workspaceSheetState = useMemo(() => {
    const fallbackNow = getCurrentIso();
    const normalized = workspaceSheetEngine.normalizeSheetState(
      activeCase?.workspaceSheets,
      activeCase?.activeWorkspaceSheetId,
      fallbackNow,
    );
    if (normalized.ok) {
      return normalized.value;
    }
    const def = workspaceSheetEngine.createDefaultSheetState(fallbackNow);
    return def.ok ? def.value : { sheets: [], activeSheetId: '' };
  }, [activeCase?.workspaceSheets, activeCase?.activeWorkspaceSheetId, getCurrentIso]);

  const workspaceSheets = workspaceSheetState.sheets;
  const activeWorkspaceSheet = useMemo(
    () =>
      workspaceSheets.find((s) => s.id === workspaceSheetState.activeSheetId) ?? workspaceSheets[0],
    [workspaceSheets, workspaceSheetState.activeSheetId],
  );
  const openPageTabs = openPageTabState.tabs;

  const persistSheetState = useCallback(
    (nextSheets: typeof workspaceSheetState.sheets, nextActiveSheetId: string) => {
      void updateCaseWorkspaceSheets(nextSheets, nextActiveSheetId).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'シート状態の保存に失敗しました。';
        handleNotifyMessage('error', msg);
      });
    },
    [updateCaseWorkspaceSheets, handleNotifyMessage],
  );

  const ensurePerspectiveSheetActive = useCallback(
    (perspective: NodePerspectiveMode) => {
      const existing = workspaceSheets.find((s) =>
        sheetMatchesPerspective(s.sheetKind, perspective),
      );
      if (existing) {
        const selected = workspaceSheetEngine.selectSheet(workspaceSheetState, existing.id);
        if (selected.ok) {
          persistSheetState(selected.value.sheets, selected.value.activeSheetId);
        }
      } else {
        sheetIdSeqRef.current += 1;
        const newId = `sheet-${perspective}-${Date.now()}-${sheetIdSeqRef.current}`;
        const added = workspaceSheetEngine.addSheet(workspaceSheetState, {
          id: newId,
          sheetKind: defaultSheetKindForPerspective(perspective),
          nowIso: getCurrentIso(),
        });
        if (added.ok) {
          persistSheetState(added.value.sheets, added.value.activeSheetId);
        } else {
          handleNotifyMessage('error', added.error.message);
        }
      }
      setOpenPageTabState((prev) => workspaceSheetEngine.clearActivePageTab(prev));
      setRequestedPage('app');
      setExplicitStayOnLanding(false);
      setActiveView('graph');
    },
    [workspaceSheets, workspaceSheetState, persistSheetState, getCurrentIso, handleNotifyMessage],
  );

  const shellPresentation = useMemo(() => {
    const res = entryFlowPolicy.resolveShellPresentationMode({
      requestedPage,
      hasExistingVault,
      isUnlocked,
      explicitStayOnLanding,
      requestedGuestShare,
    });
    return res.ok
      ? res.value
      : {
          presentation: isUnlocked
            ? ('unified-workspace-shell' as const)
            : ('standalone-landing' as const),
          showWorkspaceSidebar: isUnlocked,
          showWorkspaceHeader: isUnlocked,
          defaultViewId: isUnlocked ? ('graph' as const) : ('overview' as const),
          gateMode: isUnlocked ? ('workspace' as const) : null,
        };
  }, [requestedPage, hasExistingVault, isUnlocked, explicitStayOnLanding, requestedGuestShare]);

  useEffect(() => {
    if (isBooting || initializedAfterBootRef.current) return;
    initializedAfterBootRef.current = true;
    if (initialShareId) {
      setRequestedGuestShare(true);
      setActiveView('guest-share');
      return;
    }
    const resolved = entryFlowPolicy.resolveUnifiedShellInitialView({
      requestedPage,
      hasExistingVault,
      isUnlocked,
      explicitStayOnLanding,
      lastUnlockedViewId: lastUnlockedViewRef.current,
    });
    if (resolved.ok) {
      setActiveView(resolved.value.activeViewId);
    }
  }, [
    isBooting,
    hasExistingVault,
    isUnlocked,
    initialShareId,
    requestedPage,
    explicitStayOnLanding,
  ]);

  useEffect(() => {
    if (
      activeView !== 'overview' &&
      activeView !== 'help-guide' &&
      activeView !== 'help-security' &&
      activeView !== 'help-modes' &&
      activeView !== 'help-faq' &&
      activeView !== 'guest-share'
    ) {
      lastUnlockedViewRef.current = activeView;
    }
  }, [activeView]);

  useEffect(() => {
    if (prevActiveCaseIdRef.current !== activeCaseId) {
      prevActiveCaseIdRef.current = activeCaseId;
      setSelectedGraphNodeId(null);
    }
  }, [activeCaseId]);

  useEffect(() => {
    if (isBooting) return;
    if (requestedGuestShare && guestShareId) return;
    let targetPath: '/' | '/app' | '/help' = '/app';
    if (shellPresentation.presentation === 'standalone-landing') {
      targetPath = '/';
    } else if (shellPresentation.presentation === 'standalone-help') {
      targetPath = '/help';
    } else if (shellPresentation.presentation === 'standalone-vault-gate') {
      targetPath = '/app';
    } else {
      const item = entryFlowPolicy
        .listUnifiedSidebarItems()
        .find((entry) => entry.viewId === activeView);
      targetPath = item?.urlPath ?? '/app';
    }
    if (window.location.pathname !== targetPath || window.location.search !== '') {
      window.history.replaceState({}, '', targetPath);
    }
  }, [isBooting, activeView, guestShareId, requestedGuestShare, shellPresentation.presentation]);

  useEffect(() => {
    const onPopState = () => {
      const next = parseInitialTopPage(window.location.pathname);
      setRequestedGuestShare(false);
      setRequestedPage(next);
      if (next === 'help') {
        setActiveView('help-guide');
      } else if (next === 'landing') {
        setExplicitStayOnLanding(true);
        setActiveView('overview');
      } else {
        setExplicitStayOnLanding(false);
        setActiveView(lastUnlockedViewRef.current);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleSelectView = useCallback(
    (view: UnifiedShellViewId) => {
      if (isUnlocked && view === 'timeline') {
        ensurePerspectiveSheetActive('timeline');
        return;
      }

      if (isUnlocked && view === 'graph') {
        setOpenPageTabState((prev) => workspaceSheetEngine.clearActivePageTab(prev));
      } else if (isUnlocked && workspaceSheetEngine.isSpecializedPageTabView(view)) {
        const label = sidebarLabelByViewId.get(view) ?? view;
        setOpenPageTabState((prev) => {
          const opened = workspaceSheetEngine.openOrFocusPageTab(
            prev,
            view,
            label,
            getCurrentIso(),
          );
          return opened.ok ? opened.value : prev;
        });
      }

      setRequestedGuestShare(view === 'guest-share');
      if (view !== 'guest-share') {
        setGuestShareId(null);
      }
      const sec = resolveHelpSectionFromView(view);
      if (sec) {
        setHelpSection(sec);
        setRequestedPage('help');
      } else if (view === 'overview') {
        setRequestedPage('landing');
        setExplicitStayOnLanding(true);
      } else {
        setRequestedPage('app');
        setExplicitStayOnLanding(false);
      }
      setActiveView(view);
    },
    [isUnlocked, ensurePerspectiveSheetActive, sidebarLabelByViewId, getCurrentIso],
  );

  const handleSelectSheet = useCallback(
    (sheetId: string) => {
      const res = workspaceSheetEngine.selectSheet(workspaceSheetState, sheetId);
      if (!res.ok) {
        handleNotifyMessage('error', res.error.message);
        return;
      }
      persistSheetState(res.value.sheets, res.value.activeSheetId);
      setOpenPageTabState((prev) => workspaceSheetEngine.clearActivePageTab(prev));
      setRequestedPage('app');
      setExplicitStayOnLanding(false);
      setActiveView('graph');
    },
    [workspaceSheetState, persistSheetState, handleNotifyMessage],
  );

  const handleAddSheet = useCallback(
    (sheetKind: WorkspaceSheetKind) => {
      sheetIdSeqRef.current += 1;
      const newId = `sheet-${sheetKind}-${Date.now()}-${sheetIdSeqRef.current}`;
      const res = workspaceSheetEngine.addSheet(workspaceSheetState, {
        id: newId,
        sheetKind,
        nowIso: getCurrentIso(),
      });
      if (!res.ok) {
        handleNotifyMessage('error', res.error.message);
        return;
      }
      persistSheetState(res.value.sheets, res.value.activeSheetId);
      setOpenPageTabState((prev) => workspaceSheetEngine.clearActivePageTab(prev));
      setRequestedPage('app');
      setExplicitStayOnLanding(false);
      setActiveView('graph');
    },
    [workspaceSheetState, getCurrentIso, persistSheetState, handleNotifyMessage],
  );

  const handleRenameSheet = useCallback(
    (sheetId: string, nextTitle: string) => {
      const res = workspaceSheetEngine.renameSheet(
        workspaceSheetState,
        sheetId,
        nextTitle,
        getCurrentIso(),
      );
      if (!res.ok) {
        handleNotifyMessage('error', res.error.message);
        return;
      }
      persistSheetState(res.value.sheets, res.value.activeSheetId);
    },
    [workspaceSheetState, getCurrentIso, persistSheetState, handleNotifyMessage],
  );

  const handleDuplicateSheet = useCallback(
    (sheetId: string) => {
      sheetIdSeqRef.current += 1;
      const newSheetId = `sheet-copy-${Date.now()}-${sheetIdSeqRef.current}`;
      const res = workspaceSheetEngine.duplicateSheet(workspaceSheetState, {
        sourceSheetId: sheetId,
        newSheetId,
        nowIso: getCurrentIso(),
      });
      if (!res.ok) {
        handleNotifyMessage('error', res.error.message);
        return;
      }
      persistSheetState(res.value.sheets, res.value.activeSheetId);
      setOpenPageTabState((prev) => workspaceSheetEngine.clearActivePageTab(prev));
      setActiveView('graph');
    },
    [workspaceSheetState, getCurrentIso, persistSheetState, handleNotifyMessage],
  );

  const handleDeleteSheet = useCallback(
    (sheetId: string) => {
      const res = workspaceSheetEngine.deleteSheet(workspaceSheetState, sheetId);
      if (!res.ok) {
        handleNotifyMessage('warn', res.error.message);
        return;
      }
      persistSheetState(res.value.sheets, res.value.activeSheetId);
    },
    [workspaceSheetState, persistSheetState, handleNotifyMessage],
  );

  const handleReorderSheets = useCallback(
    (fromIndex: number, toIndex: number) => {
      const res = workspaceSheetEngine.reorderSheets(
        workspaceSheetState,
        fromIndex,
        toIndex,
        getCurrentIso(),
      );
      if (!res.ok) {
        handleNotifyMessage('error', res.error.message);
        return;
      }
      persistSheetState(res.value.sheets, res.value.activeSheetId);
    },
    [workspaceSheetState, getCurrentIso, persistSheetState, handleNotifyMessage],
  );

  const handleUpdateSheetViewConfig = useCallback(
    (patch: Partial<WorkspaceSheetViewConfig>) => {
      if (!activeWorkspaceSheet) return;
      const res = workspaceSheetEngine.updateSheetViewConfig(
        workspaceSheetState,
        activeWorkspaceSheet.id,
        patch,
        getCurrentIso(),
      );
      if (!res.ok) {
        handleNotifyMessage('error', res.error.message);
        return;
      }
      persistSheetState(res.value.sheets, res.value.activeSheetId);
    },
    [
      activeWorkspaceSheet,
      workspaceSheetState,
      getCurrentIso,
      persistSheetState,
      handleNotifyMessage,
    ],
  );

  const handleSetSheetNodePosition = useCallback(
    (nodeId: string, x: number, y: number) => {
      if (!activeWorkspaceSheet) return;
      const res = workspaceSheetEngine.setSheetNodePosition(
        workspaceSheetState,
        activeWorkspaceSheet.id,
        nodeId,
        { x, y },
        getCurrentIso(),
      );
      if (!res.ok) {
        handleNotifyMessage('error', res.error.message);
        return;
      }
      persistSheetState(res.value.sheets, res.value.activeSheetId);
    },
    [
      activeWorkspaceSheet,
      workspaceSheetState,
      getCurrentIso,
      persistSheetState,
      handleNotifyMessage,
    ],
  );

  const handleSelectPageTab = useCallback(
    (viewId: UnifiedShellViewId) => {
      handleSelectView(viewId);
    },
    [handleSelectView],
  );

  const handleClosePageTab = useCallback(
    (viewId: UnifiedShellViewId) => {
      const closed = workspaceSheetEngine.closePageTab(openPageTabState, viewId);
      if (!closed.ok) {
        handleNotifyMessage('error', closed.error.message);
        return;
      }
      setOpenPageTabState(closed.value);
      if (closed.value.activePageViewId === null) {
        setRequestedPage('app');
        setExplicitStayOnLanding(false);
        setActiveView('graph');
      } else {
        const nextView = closed.value.activePageViewId;
        const sec = resolveHelpSectionFromView(nextView);
        if (sec) {
          setHelpSection(sec);
          setRequestedPage('help');
        } else if (nextView === 'overview') {
          setRequestedPage('landing');
        } else {
          setRequestedPage('app');
        }
        setActiveView(nextView);
      }
    },
    [openPageTabState, handleNotifyMessage],
  );

  const handleReorderPageTabs = useCallback((fromIndex: number, toIndex: number) => {
    setOpenPageTabState((prev) => {
      const res = workspaceSheetEngine.reorderPageTabs(prev, fromIndex, toIndex);
      return res.ok ? res.value : prev;
    });
  }, []);

  const navigateToApp = useCallback(
    (initialSubView: 'primary' | 'recover' | 'restore' = 'primary') => {
      setGateInitialSubView(initialSubView);
      setGuestShareId(null);
      setRequestedGuestShare(false);
      setExplicitStayOnLanding(false);
      setRequestedPage('app');
      setOpenPageTabState((prev) => workspaceSheetEngine.clearActivePageTab(prev));
      setActiveView('graph');
    },
    [],
  );

  const navigateToLanding = useCallback(() => {
    setGuestShareId(null);
    setRequestedGuestShare(false);
    setExplicitStayOnLanding(true);
    setRequestedPage('landing');
    setActiveView('overview');
  }, []);

  const navigateToHelp = useCallback((section: HelpSectionId = 'guide') => {
    const nextView = resolveViewFromHelpSection(section);
    const canonical = resolveHelpSectionFromView(nextView) ?? 'guide';
    setHelpSection(canonical);
    setGuestShareId(null);
    setRequestedGuestShare(false);
    setRequestedPage('help');
    setActiveView(nextView);
  }, []);

  const handleOpenGuestShare = useCallback(() => {
    setGuestShareId(null);
    setRequestedGuestShare(true);
    setActiveView('guest-share');
  }, []);

  const handleJumpToPayments = useCallback(
    (refId: string) => {
      setFocusedEntityId(refId);
      setFocusedPaymentsSubTab(refId.toUpperCase().startsWith('AGR-') ? 'contracts' : 'ledger');
      setFocusSeq((s) => s + 1);
      handleSelectView('payments');
    },
    [handleSelectView],
  );

  const handleJumpToGraph = useCallback(
    (refId: string) => {
      setFocusedEntityId(refId);
      setFocusedPerspective('relation');
      setFocusSeq((s) => s + 1);
      ensurePerspectiveSheetActive('relation');
    },
    [ensurePerspectiveSheetActive],
  );

  const handleSendToAiConsultant = useCallback((promptText: string) => {
    if (!promptText.trim()) return;
    setPendingAiPrompt((prev) => ({ seq: (prev?.seq ?? 0) + 1, text: promptText }));
    setAiConsultantOpenToken((n) => n + 1);
  }, []);

  const handleOpenAiConsultant = useCallback(() => {
    setAiConsultantOpenToken((n) => n + 1);
  }, []);

  const handleOpenAiSettings = useCallback(() => {
    handleSelectView('global-ai');
  }, [handleSelectView]);

  const handleRestoreBackupFromUnlocked = useCallback(() => {
    handleSelectView('global-sync');
    setRestoreFocusToken((n) => n + 1);
  }, [handleSelectView]);

  const handleFocusSearchRoute = useCallback(
    (route: SearchFocusRoute) => {
      setFocusedEntityId(route.entityId || null);
      setFocusSeq((s) => s + 1);
      if (route.entityKind === 'agreement' || route.entityKind === 'transaction') {
        setFocusedPaymentsSubTab(route.entityKind === 'agreement' ? 'contracts' : 'ledger');
        handleSelectView('payments');
        return;
      }
      if (
        route.entityKind === 'evidence' ||
        route.entityKind === 'document' ||
        route.entityKind === 'message'
      ) {
        handleSelectView('evidence');
        return;
      }
      if (route.entityKind === 'law') {
        handleSelectView('law-ai');
        return;
      }
      const perspective = resolvePerspectiveForSearchRoute(route);
      setFocusedPerspective(perspective);
      ensurePerspectiveSheetActive(perspective);
    },
    [handleSelectView, ensurePerspectiveSheetActive],
  );

  const handleNavigateTabFromModeless = useCallback(
    (tab: WorkspaceTabKey, subTab?: string | null) => {
      setFocusSeq((s) => s + 1);
      if (tab === 'graph') {
        const nextPerspective: NodePerspectiveMode =
          subTab === 'relation' ||
          subTab === 'timeline' ||
          subTab === 'actor' ||
          subTab === 'claims'
            ? subTab
            : 'relation';
        setFocusedPerspective(nextPerspective);
        ensurePerspectiveSheetActive(nextPerspective);
        return;
      }
      if (tab === 'payments') {
        if (subTab === 'ledger' || subTab === 'contracts' || subTab === 'bank-import') {
          setFocusedPaymentsSubTab(subTab);
        }
        handleSelectView('payments');
        return;
      }
      if (tab === 'output') {
        if (
          subTab === 'certified' ||
          subTab === 'package' ||
          subTab === 'share' ||
          subTab === 'hearing'
        ) {
          setFocusedOutputSubTab(subTab);
        }
        handleSelectView('output');
        return;
      }
      const mapped = entryFlowPolicy.resolveUnifiedViewFromLegacyTarget('settings', subTab);
      handleSelectView(mapped.ok ? mapped.value : 'global-sync');
    },
    [ensurePerspectiveSheetActive, handleSelectView],
  );

  const sheetTabBarProps = useMemo<Omit<UiSheetTabBarProps, 'testId'>>(
    () => ({
      sheets: workspaceSheets,
      activeSheetId: activeWorkspaceSheet?.id ?? '',
      openPageTabs,
      activePageViewId: activeView === 'graph' ? null : openPageTabState.activePageViewId,
      sheetKindCatalog: WORKSPACE_SHEET_KIND_CATALOG,
      formatSheetTitle: maskText,
      onSelectSheet: handleSelectSheet,
      onAddSheet: handleAddSheet,
      onRenameSheet: handleRenameSheet,
      onDuplicateSheet: handleDuplicateSheet,
      onDeleteSheet: handleDeleteSheet,
      onReorderSheets: handleReorderSheets,
      onSelectPageTab: handleSelectPageTab,
      onClosePageTab: handleClosePageTab,
      onReorderPageTabs: handleReorderPageTabs,
    }),
    [
      workspaceSheets,
      activeWorkspaceSheet?.id,
      openPageTabs,
      activeView,
      openPageTabState.activePageViewId,
      maskText,
      handleSelectSheet,
      handleAddSheet,
      handleRenameSheet,
      handleDuplicateSheet,
      handleDeleteSheet,
      handleReorderSheets,
      handleSelectPageTab,
      handleClosePageTab,
      handleReorderPageTabs,
    ],
  );

  if (isBooting) {
    return <WorkspaceSkeleton label="暗号化金庫ヘッダーおよびローカル状態を検証中..." />;
  }

  if (shellPresentation.presentation === 'standalone-guest-share') {
    return (
      <ShareGuestViewer
        embeddedInUnifiedShell={false}
        shareId={guestShareId}
        darkMode={globalData.darkMode}
        fontSize={globalData.fontSize}
        onToggleDarkMode={handleToggleDarkMode}
        onChangeFontSize={handleChangeFontSize}
        onExit={() => {
          setGuestShareId(null);
          setRequestedGuestShare(false);
          if (hasExistingVault) {
            navigateToApp('primary');
          } else {
            navigateToLanding();
          }
        }}
      />
    );
  }

  if (shellPresentation.presentation === 'standalone-landing') {
    return (
      <LandingPage
        embeddedInUnifiedShell={false}
        hasExistingVault={hasExistingVault}
        isUnlocked={isUnlocked}
        darkMode={globalData.darkMode}
        fontSize={globalData.fontSize}
        onToggleDarkMode={handleToggleDarkMode}
        onChangeFontSize={handleChangeFontSize}
        onStartApp={() => navigateToApp('primary')}
        onRestoreBackup={() => navigateToApp('restore')}
        onOpenHelp={navigateToHelp}
        onOpenGuestShare={handleOpenGuestShare}
      />
    );
  }

  if (shellPresentation.presentation === 'standalone-help') {
    return (
      <HelpPage
        embeddedInUnifiedShell={false}
        activeSection={helpSection}
        returnToPage={hasExistingVault ? 'app' : 'landing'}
        isUnlocked={isUnlocked}
        hasExistingVault={hasExistingVault}
        darkMode={globalData.darkMode}
        fontSize={globalData.fontSize}
        onToggleDarkMode={handleToggleDarkMode}
        onChangeFontSize={handleChangeFontSize}
        onReturn={() => {
          if (hasExistingVault) {
            navigateToApp('primary');
          } else {
            navigateToLanding();
          }
        }}
        onOpenApp={() => navigateToApp('primary')}
        onOpenLanding={navigateToLanding}
      />
    );
  }

  if (shellPresentation.presentation === 'standalone-vault-gate') {
    return (
      <VaultGateScreen
        embeddedInUnifiedShell={false}
        gateMode={hasExistingVault ? 'unlock-only' : 'create-only'}
        initialSubView={gateInitialSubView}
        darkMode={globalData.darkMode}
        fontSize={globalData.fontSize}
        onToggleDarkMode={handleToggleDarkMode}
        onChangeFontSize={handleChangeFontSize}
        onOpenHelp={navigateToHelp}
        onOpenLanding={navigateToLanding}
        onOpenGuestShare={handleOpenGuestShare}
      />
    );
  }

  const activeLegacyTab = toLegacyWorkspaceTab(activeView);
  const embeddedHelpSection = resolveHelpSectionFromView(activeView);
  const isPageTabActive = activeView !== 'graph';

  return (
    <ModelessWindowProvider
      activeTab={activeLegacyTab}
      activeSheetId={isPageTabActive ? null : (activeWorkspaceSheet?.id ?? null)}
      activeSheetKind={isPageTabActive ? null : (activeWorkspaceSheet?.sheetKind ?? null)}
      isPageTabActive={isPageTabActive}
      sidebarInsetPx={sidebarInsetPx}
      onNavigateTab={handleNavigateTabFromModeless}
      onJumpToGraph={handleJumpToGraph}
      onSendToAiConsultant={handleSendToAiConsultant}
      onOpenAiSettings={handleOpenAiSettings}
    >
      <AppShell
        activeView={activeView}
        onSelectView={handleSelectView}
        onFocusSearchRoute={handleFocusSearchRoute}
        selectedNodeId={selectedGraphNodeId}
        pendingExternalPrompt={pendingAiPrompt}
        openAiConsultantToken={aiConsultantOpenToken}
        onSendToAiConsultant={handleSendToAiConsultant}
        onOpenAiConsultant={handleOpenAiConsultant}
        sheetTabBarProps={sheetTabBarProps}
        globalMessages={globalMessages}
        messageDockMode={messageDockMode}
        onChangeMessageDockMode={setMessageDockMode}
        onDismissGlobalMessage={handleDismissGlobalMessage}
        onDismissAllGlobalMessages={handleDismissAllGlobalMessages}
        onSidebarInsetChange={setSidebarInsetPx}
      >
        {activeView === 'overview' ? (
          <LandingPage
            embeddedInUnifiedShell
            hasExistingVault={hasExistingVault}
            isUnlocked={isUnlocked}
            darkMode={globalData.darkMode}
            fontSize={globalData.fontSize}
            onToggleDarkMode={handleToggleDarkMode}
            onChangeFontSize={handleChangeFontSize}
            onStartApp={() => navigateToApp('primary')}
            onRestoreBackup={handleRestoreBackupFromUnlocked}
            onOpenHelp={navigateToHelp}
            onOpenGuestShare={handleOpenGuestShare}
          />
        ) : embeddedHelpSection !== null ? (
          <HelpPage
            embeddedInUnifiedShell
            activeSection={embeddedHelpSection}
            returnToPage="app"
            isUnlocked={isUnlocked}
            hasExistingVault={hasExistingVault}
            darkMode={globalData.darkMode}
            fontSize={globalData.fontSize}
            onToggleDarkMode={handleToggleDarkMode}
            onChangeFontSize={handleChangeFontSize}
            onReturn={() => navigateToApp('primary')}
            onOpenApp={() => navigateToApp('primary')}
            onOpenLanding={() => handleSelectView('overview')}
          />
        ) : activeView === 'guest-share' ? (
          <ShareGuestViewer
            embeddedInUnifiedShell={true}
            shareId={guestShareId}
            darkMode={globalData.darkMode}
            fontSize={globalData.fontSize}
            onToggleDarkMode={handleToggleDarkMode}
            onChangeFontSize={handleChangeFontSize}
            onExit={() => {
              setGuestShareId(null);
              handleSelectView('graph');
            }}
          />
        ) : activeView === 'graph' ? (
          <NodeGraphView
            activeSheet={activeWorkspaceSheet}
            onUpdateSheetViewConfig={handleUpdateSheetViewConfig}
            onSetSheetNodePosition={handleSetSheetNodePosition}
            onNotifyMessage={handleNotifyMessage}
            focusedEntityId={focusedEntityId}
            focusedPerspective={focusedPerspective}
            focusSeq={focusSeq}
            onJumpToPayments={handleJumpToPayments}
            selectedNodeId={selectedGraphNodeId}
            onSelectedNodeIdChange={setSelectedGraphNodeId}
            onSendToAiConsultant={handleSendToAiConsultant}
            onOpenAiSettings={handleOpenAiSettings}
          />
        ) : activeView === 'evidence' ? (
          <EvidenceWorkspaceView
            focusedEntityId={focusedEntityId}
            focusSeq={focusSeq}
            onJumpToGraph={handleJumpToGraph}
          />
        ) : activeView === 'timeline' ? (
          <TimelinePersonOrgView
            focusedEntityId={focusedEntityId}
            focusSeq={focusSeq}
            onJumpToGraph={handleJumpToGraph}
            onNotifyMessage={handleNotifyMessage}
          />
        ) : activeView === 'payments' ? (
          <PaymentsLedgerView
            focusedEntityId={focusedEntityId}
            focusedSubTab={focusedPaymentsSubTab}
            focusSeq={focusSeq}
            onJumpToGraph={handleJumpToGraph}
          />
        ) : activeView === 'law-ai' ? (
          <AiAndLawView
            focusedEntityId={focusedEntityId}
            focusSeq={focusSeq}
            onJumpToGraph={handleJumpToGraph}
            onOpenAiSettings={handleOpenAiSettings}
          />
        ) : activeView === 'output' ? (
          <OutputAndShareView
            focusedSubTab={focusedOutputSubTab}
            focusSeq={focusSeq}
            onOpenGuestShare={handleOpenGuestShare}
          />
        ) : isCrossScopeView(activeView) ? (
          <CrossScopeManagementHub activeView={activeView} />
        ) : isSettingsUnifiedView(activeView) ? (
          <LibrarySettingsGuideView
            activeView={activeView}
            onOpenHelp={navigateToHelp}
            onOpenAiConsultant={handleOpenAiConsultant}
            restoreFocusToken={restoreFocusToken}
          />
        ) : null}
      </AppShell>
      {isUnlocked && <ModelessWindowHost />}
    </ModelessWindowProvider>
  );
};

export function App() {
  return (
    <ClientErrorBoundary onRecoveryAction={handleFatalRecovery}>
      <VaultProvider>
        <ShokoBanAppRouter />
      </VaultProvider>
    </ClientErrorBoundary>
  );
}

export default App;
