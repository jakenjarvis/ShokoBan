import type React from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createWorkspaceFlowAndWindowPolicy } from '../../domain/config/workspaceFlowAndWindowPolicy';
import {
  type AutoConnectEdgeSpec,
  CANVAS_DEFAULT_ZOOM,
  CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX,
  type CanvasCameraState,
  type CanvasFloatingMenuId,
  type CanvasHudDockState,
  type CanvasMenuDockMode,
  type GraphEdgeKind,
  type GraphNodeKind,
  type ModelessWindowBounds,
  type ModelessWindowInstance,
  type ModelessWindowKind,
  type ModelessWindowPlacement,
  UNIFIED_SHELL_LAYOUT,
  type ViewportRect,
  type WorkspaceFlowAndWindowPolicy,
  type WorkspaceTabKey,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { WorkspaceSheetKind } from '../../domain/graph/workspaceSheetEngine.contract';
import type { ActorOrgChartExportFormat } from '../pure/actorRelationPerspectiveView.contract';

export interface ModelessWindowPayload {
  readonly editingActorId?: string;
  readonly editingClaimId?: string;
  readonly editingEdgeId?: string;
  readonly editingEntityKind?: GraphNodeKind;
  readonly editingEntityRefId?: string;
  readonly editingNodeId?: string;
  readonly prefillClaimSide?: 'self-claim' | 'opponent-allegation' | 'neutral';
  readonly prefillFromActorId?: string;
  readonly autoConnectEdge?: AutoConnectEdgeSpec;
  readonly originNodeLabel?: string;
  readonly originNodePosition?: { readonly x: number; readonly y: number };
  readonly prefillEdgeSourceId?: string;
  readonly prefillEdgeTargetId?: string;
  readonly prefillEdgeType?: GraphEdgeKind;
  readonly mermaidCode?: string;
  readonly focusedEntityId?: string;
  readonly initialSubTab?: string;
  readonly requestedFormat?: ActorOrgChartExportFormat;
  readonly onFocusPeerNode?: (nodeId: string) => void;
  readonly onSendNodeToAi?: (nodeId: string) => void;
  readonly onToggleAiFlagResolved?: (nodeId: string, flagId: string) => Promise<void>;
}

export interface OpenModelessParams {
  readonly dedupeKey: string;
  readonly kind: ModelessWindowKind;
  readonly title: string;
  readonly originNodeId?: string | null;
  readonly originRefId?: string | null;
  readonly preferredWidth?: number;
  readonly preferredHeight?: number;
  readonly preferredPlacement?: ModelessWindowPlacement;
  readonly launchedFromWorkbenchWindow?: boolean;
  readonly payload?: ModelessWindowPayload;
}

export interface ModelessWindowContextValue {
  readonly policy: WorkspaceFlowAndWindowPolicy;
  readonly isCanvasHosted: boolean;
  readonly activeSheetId: string | null;
  readonly activeSheetKind: WorkspaceSheetKind | null;
  readonly canvasHudDockState: CanvasHudDockState;
  readonly canvasHudTopSafePx: number;
  readonly setCanvasHudMenuDock: (menuId: CanvasFloatingMenuId, mode: CanvasMenuDockMode) => void;
  readonly toggleCanvasHudMenuDock: (menuId: CanvasFloatingMenuId) => void;
  readonly windows: readonly ModelessWindowInstance[];
  readonly payloads: Readonly<Record<string, ModelessWindowPayload>>;
  readonly maximizedBounds: ModelessWindowBounds;
  readonly setMaximizedRightInsetPx: (rightInsetPx: number) => void;
  readonly registerCanvasCameraGetter: (getter: (() => CanvasCameraState) | null) => void;
  readonly openWindow: (params: OpenModelessParams) => void;
  readonly focusWindow: (windowId: string) => void;
  readonly moveWindow: (windowId: string, nextX: number, nextY: number) => void;
  readonly resizeWindow: (windowId: string, nextWidth: number, nextHeight: number) => void;
  readonly setWindowPlacement: (windowId: string, nextPlacement: ModelessWindowPlacement) => void;
  readonly resizeDockWindow: (windowId: string, nextDockSizePx: number) => void;
  readonly minimizeWindow: (windowId: string) => void;
  readonly toggleMinimizeWindow: (windowId: string) => void;
  readonly toggleMaximizeWindow: (windowId: string) => void;
  readonly closeWindow: (windowId: string) => void;
  readonly closeAllWindows: () => void;
  readonly navigateToTab: (tab: WorkspaceTabKey, subTab?: string | null) => void;
  readonly jumpToGraph: (refId: string) => void;
  readonly sendToAiConsultant: (promptText: string) => void;
  readonly openAiSettings: () => void;
}

const ModelessWindowContext = createContext<ModelessWindowContextValue | null>(null);

const DEFAULT_CAMERA: CanvasCameraState = { panX: 0, panY: 0, scale: CANVAS_DEFAULT_ZOOM };
const CANVAS_HUD_DOCK_STORAGE_KEY = 'shokoban:canvas-hud-dock-v1';

function loadInitialCanvasHudDockState(policy: WorkspaceFlowAndWindowPolicy): CanvasHudDockState {
  const fallback = policy.resolveInitialCanvasHudDockState();
  if (typeof window === 'undefined') {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(CANVAS_HUD_DOCK_STORAGE_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = policy.computeCanvasHudTopSafePx(parsed as CanvasHudDockState);
    if (!validated.ok) {
      return fallback;
    }
    const candidate = parsed as CanvasHudDockState;
    return { toolbar: candidate.toolbar, filter: candidate.filter };
  } catch {
    return fallback;
  }
}

function readViewportRect(): ViewportRect {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 800 };
  }
  return {
    width: Math.max(320, window.innerWidth),
    height: Math.max(480, window.innerHeight),
  };
}

export const ModelessWindowProvider: React.FC<{
  readonly activeTab: WorkspaceTabKey;
  readonly activeSheetId?: string | null;
  readonly activeSheetKind?: WorkspaceSheetKind | null;
  readonly isPageTabActive?: boolean;
  readonly sidebarInsetPx?: number;
  readonly onNavigateTab: (tab: WorkspaceTabKey, subTab?: string | null) => void;
  readonly onJumpToGraph?: (refId: string) => void;
  readonly onSendToAiConsultant?: (promptText: string) => void;
  readonly onOpenAiSettings?: () => void;
  readonly children: React.ReactNode;
}> = ({
  activeTab,
  activeSheetId = null,
  activeSheetKind,
  isPageTabActive,
  sidebarInsetPx = 0,
  onNavigateTab,
  onJumpToGraph,
  onSendToAiConsultant,
  onOpenAiSettings,
  children,
}) => {
  const policy = useMemo(() => createWorkspaceFlowAndWindowPolicy(), []);
  const effectiveIsPageTabActive = isPageTabActive ?? activeTab !== 'graph';
  const effectiveActiveSheetKind: WorkspaceSheetKind | null =
    activeSheetKind !== undefined
      ? activeSheetKind
      : effectiveIsPageTabActive
        ? null
        : 'relation-map';
  const effectiveActiveSheetId: string | null = effectiveIsPageTabActive ? null : activeSheetId;
  const isCanvasHosted =
    !effectiveIsPageTabActive &&
    activeTab === 'graph' &&
    effectiveActiveSheetKind === 'relation-map';

  const isCanvasHostedRef = useRef(isCanvasHosted);
  isCanvasHostedRef.current = isCanvasHosted;
  const isPageTabActiveRef = useRef(effectiveIsPageTabActive);
  isPageTabActiveRef.current = effectiveIsPageTabActive;
  const activeSheetKindRef = useRef<WorkspaceSheetKind | null>(effectiveActiveSheetKind);
  activeSheetKindRef.current = effectiveActiveSheetKind;
  const activeSheetIdRef = useRef<string | null>(effectiveActiveSheetId);
  activeSheetIdRef.current = effectiveActiveSheetId;

  const [viewportRect, setViewportRect] = useState<ViewportRect>(() => readViewportRect());
  const [rightInsetPx, setMaximizedRightInsetPx] = useState<number>(0);

  const [canvasHudDockState, setCanvasHudDockState] = useState<CanvasHudDockState>(() =>
    loadInitialCanvasHudDockState(policy),
  );
  const canvasHudTopSafePx = useMemo(() => {
    const res = policy.computeCanvasHudTopSafePx(canvasHudDockState);
    return res.ok ? res.value : CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX;
  }, [policy, canvasHudDockState]);
  const canvasHudTopSafePxRef = useRef(canvasHudTopSafePx);
  canvasHudTopSafePxRef.current = canvasHudTopSafePx;

  const maximizedBounds = useMemo<ModelessWindowBounds>(() => {
    const usableHeight = Math.max(
      240,
      viewportRect.height - UNIFIED_SHELL_LAYOUT.sheetTabBarHeightPx,
    );
    const effectiveViewport: ViewportRect = {
      width: viewportRect.width,
      height: usableHeight,
    };
    const res = policy.computeMaximizedModelessBounds(effectiveViewport, {
      topInsetPx: UNIFIED_SHELL_LAYOUT.headerHeightPx,
      leftInsetPx: sidebarInsetPx,
      rightInsetPx,
    });
    if (res.ok) return res.value;
    return {
      x: sidebarInsetPx,
      y: UNIFIED_SHELL_LAYOUT.headerHeightPx,
      width: Math.max(320, viewportRect.width - sidebarInsetPx - rightInsetPx),
      height: Math.max(240, usableHeight - UNIFIED_SHELL_LAYOUT.headerHeightPx),
    };
  }, [policy, viewportRect, sidebarInsetPx, rightInsetPx]);

  useEffect(() => {
    let storageSkipped = false;
    try {
      window.localStorage.setItem(CANVAS_HUD_DOCK_STORAGE_KEY, JSON.stringify(canvasHudDockState));
    } catch {
      storageSkipped = true;
    }
    void storageSkipped;
  }, [canvasHudDockState]);

  const setCanvasHudMenuDock = useCallback(
    (menuId: CanvasFloatingMenuId, mode: CanvasMenuDockMode) => {
      setCanvasHudDockState((prev) => {
        const next = policy.setCanvasHudMenuDock(prev, menuId, mode);
        return next.ok ? next.value : prev;
      });
    },
    [policy],
  );

  const toggleCanvasHudMenuDock = useCallback(
    (menuId: CanvasFloatingMenuId) => {
      setCanvasHudDockState((prev) => {
        const next = policy.toggleCanvasHudMenuDock(prev, menuId);
        return next.ok ? next.value : prev;
      });
    },
    [policy],
  );

  const [windows, setWindows] = useState<readonly ModelessWindowInstance[]>([]);
  const [payloads, setPayloads] = useState<Readonly<Record<string, ModelessWindowPayload>>>({});
  const seqRef = useRef(1);
  const canvasCameraGetterRef = useRef<(() => CanvasCameraState) | null>(null);
  const lastCameraRef = useRef<CanvasCameraState>(DEFAULT_CAMERA);

  const registerCanvasCameraGetter = useCallback((getter: (() => CanvasCameraState) | null) => {
    if (!getter && canvasCameraGetterRef.current) {
      lastCameraRef.current = canvasCameraGetterRef.current();
    } else if (getter) {
      lastCameraRef.current = getter();
    }
    canvasCameraGetterRef.current = getter;
  }, []);

  useEffect(() => {
    const handleResize = () => {
      const vp = readViewportRect();
      setViewportRect(vp);
      setWindows((prev) => {
        let next = prev;
        for (const win of prev) {
          if (win.maximized) continue;
          const placement = win.placement ?? (isCanvasHostedRef.current ? 'canvas' : 'viewport');
          if (placement === 'canvas') continue;
          const moved = policy.moveModelessWindow(next, win.id, win.bounds.x, win.bounds.y, vp);
          if (moved.ok) {
            next = moved.value;
          }
        }
        return next;
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [policy]);

  const openWindow = useCallback(
    (params: OpenModelessParams) => {
      const vp = readViewportRect();
      const candidateId = `mwin_${seqRef.current}`;
      seqRef.current += 1;

      const resolvedPlacement = policy.resolveModelessWindowLaunchPlacement({
        requestedPlacement: params.preferredPlacement,
        isPageTabActive: isPageTabActiveRef.current,
        activeSheetKind: activeSheetKindRef.current,
        activeSheetId: activeSheetIdRef.current,
        launchedFromWorkbenchWindow: params.launchedFromWorkbenchWindow ?? false,
      });

      const targetPlacement: ModelessWindowPlacement = resolvedPlacement.ok
        ? resolvedPlacement.value.placement
        : 'viewport';
      const resolvedOriginSheetId: string | null = resolvedPlacement.ok
        ? resolvedPlacement.value.originSheetId
        : null;
      const useCanvasOpen = isCanvasHostedRef.current && targetPlacement === 'canvas';

      const request = {
        id: candidateId,
        dedupeKey: params.dedupeKey,
        kind: params.kind,
        title: params.title,
        originNodeId: params.originNodeId ?? null,
        originRefId: params.originRefId ?? null,
        originSheetId: resolvedOriginSheetId,
        preferredWidth: params.preferredWidth,
        preferredHeight: params.preferredHeight,
        placement: useCanvasOpen ? 'canvas' : targetPlacement,
      };
      setWindows((prev) => {
        const res = useCanvasOpen
          ? policy.openCanvasModelessWindow(
              prev,
              request,
              vp,
              canvasCameraGetterRef.current?.() ?? DEFAULT_CAMERA,
              canvasHudTopSafePxRef.current,
            )
          : policy.openModelessWindow(prev, request, vp);
        if (!res.ok) {
          return prev;
        }
        let nextList = res.value;
        const target = nextList.find((w) => w.dedupeKey === params.dedupeKey);
        if (target && !useCanvasOpen && targetPlacement !== (target.placement ?? 'viewport')) {
          const placed = policy.setModelessWindowPlacement(
            nextList,
            target.id,
            targetPlacement,
            vp,
            canvasCameraGetterRef.current?.() ?? DEFAULT_CAMERA,
          );
          if (placed.ok) {
            nextList = placed.value;
          }
        }
        if (target && params.payload) {
          setPayloads((prevPayloads) => ({
            ...prevPayloads,
            [target.id]: params.payload as ModelessWindowPayload,
          }));
        }
        return nextList;
      });
    },
    [policy],
  );

  const focusWindow = useCallback(
    (windowId: string) => {
      setWindows((prev) => {
        const res = policy.focusModelessWindow(prev, windowId);
        return res.ok ? res.value : prev;
      });
    },
    [policy],
  );

  const moveWindow = useCallback(
    (windowId: string, nextX: number, nextY: number) => {
      const vp = readViewportRect();
      setWindows((prev) => {
        const target = prev.find((w) => w.id === windowId);
        const placement = target?.placement ?? (isCanvasHostedRef.current ? 'canvas' : 'viewport');
        const res =
          placement === 'canvas' && isCanvasHostedRef.current
            ? policy.moveCanvasModelessWindow(prev, windowId, nextX, nextY)
            : policy.moveModelessWindow(prev, windowId, nextX, nextY, vp);
        return res.ok ? res.value : prev;
      });
    },
    [policy],
  );

  const resizeWindow = useCallback(
    (windowId: string, nextWidth: number, nextHeight: number) => {
      const vp = readViewportRect();
      setWindows((prev) => {
        const target = prev.find((w) => w.id === windowId);
        const placement = target?.placement ?? (isCanvasHostedRef.current ? 'canvas' : 'viewport');
        const res =
          placement === 'canvas' && isCanvasHostedRef.current
            ? policy.resizeCanvasModelessWindow(prev, windowId, nextWidth, nextHeight)
            : policy.resizeModelessWindow(prev, windowId, nextWidth, nextHeight, vp);
        return res.ok ? res.value : prev;
      });
    },
    [policy],
  );

  const setWindowPlacement = useCallback(
    (windowId: string, nextPlacement: ModelessWindowPlacement) => {
      const vp = readViewportRect();
      const camera = canvasCameraGetterRef.current?.() ?? lastCameraRef.current;
      const effectivePlacement: ModelessWindowPlacement =
        nextPlacement === 'canvas' && !isCanvasHostedRef.current ? 'viewport' : nextPlacement;
      setWindows((prev) => {
        const res = policy.setModelessWindowPlacement(
          prev,
          windowId,
          effectivePlacement,
          vp,
          camera,
        );
        if (!res.ok) {
          return prev;
        }
        return res.value.map((w) =>
          w.id === windowId
            ? {
                ...w,
                originSheetId: effectivePlacement === 'canvas' ? activeSheetIdRef.current : null,
              }
            : w,
        );
      });
    },
    [policy],
  );

  const resizeDockWindow = useCallback(
    (windowId: string, nextDockSizePx: number) => {
      const vp = readViewportRect();
      setWindows((prev) => {
        const res = policy.resizeDockedModelessWindow(prev, windowId, nextDockSizePx, vp);
        return res.ok ? res.value : prev;
      });
    },
    [policy],
  );

  const minimizeWindow = useCallback(
    (windowId: string) => {
      setWindows((prev) => {
        const target = prev.find((w) => w.id === windowId);
        if (!target || target.minimized) return prev;
        const res = policy.toggleMinimizeModelessWindow(prev, windowId);
        return res.ok ? res.value : prev;
      });
    },
    [policy],
  );

  const toggleMinimizeWindow = useCallback(
    (windowId: string) => {
      setWindows((prev) => {
        const res = policy.toggleMinimizeModelessWindow(prev, windowId);
        return res.ok ? res.value : prev;
      });
    },
    [policy],
  );

  const toggleMaximizeWindow = useCallback(
    (windowId: string) => {
      const vp = readViewportRect();
      setWindows((prev) => {
        const target = prev.find((w) => w.id === windowId);
        const placement = target?.placement ?? (isCanvasHostedRef.current ? 'canvas' : 'viewport');
        const res =
          placement === 'canvas' && isCanvasHostedRef.current
            ? policy.toggleMaximizeCanvasModelessWindow(prev, windowId)
            : policy.toggleMaximizeModelessWindow(prev, windowId, vp);
        return res.ok ? res.value : prev;
      });
    },
    [policy],
  );

  const closeWindow = useCallback(
    (windowId: string) => {
      setWindows((prev) => {
        const res = policy.closeModelessWindow(prev, windowId);
        return res.ok ? res.value : prev;
      });
      setPayloads((prev) => {
        if (!(windowId in prev)) return prev;
        const copy = { ...prev };
        delete copy[windowId];
        return copy;
      });
    },
    [policy],
  );

  const closeAllWindows = useCallback(() => {
    setWindows([]);
    setPayloads({});
  }, []);

  const jumpToGraph = useCallback(
    (refId: string) => {
      onJumpToGraph?.(refId);
    },
    [onJumpToGraph],
  );

  const sendToAiConsultant = useCallback(
    (promptText: string) => {
      onSendToAiConsultant?.(promptText);
    },
    [onSendToAiConsultant],
  );

  const openAiSettings = useCallback(() => {
    if (onOpenAiSettings) {
      onOpenAiSettings();
      return;
    }
    onNavigateTab('settings', 'cross-pseudonyms');
  }, [onOpenAiSettings, onNavigateTab]);

  const value = useMemo<ModelessWindowContextValue>(
    () => ({
      policy,
      isCanvasHosted,
      activeSheetId: effectiveActiveSheetId,
      activeSheetKind: effectiveActiveSheetKind,
      canvasHudDockState,
      canvasHudTopSafePx,
      setCanvasHudMenuDock,
      toggleCanvasHudMenuDock,
      windows,
      payloads,
      maximizedBounds,
      setMaximizedRightInsetPx,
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
      closeAllWindows,
      navigateToTab: onNavigateTab,
      jumpToGraph,
      sendToAiConsultant,
      openAiSettings,
    }),
    [
      policy,
      isCanvasHosted,
      effectiveActiveSheetId,
      effectiveActiveSheetKind,
      canvasHudDockState,
      canvasHudTopSafePx,
      setCanvasHudMenuDock,
      toggleCanvasHudMenuDock,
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
      closeAllWindows,
      onNavigateTab,
      jumpToGraph,
      sendToAiConsultant,
      openAiSettings,
    ],
  );

  return <ModelessWindowContext.Provider value={value}>{children}</ModelessWindowContext.Provider>;
};

export function useModelessWindows(): ModelessWindowContextValue {
  const ctx = useContext(ModelessWindowContext);
  if (!ctx) {
    throw new Error('useModelessWindows must be used inside ModelessWindowProvider');
  }
  return ctx;
}
