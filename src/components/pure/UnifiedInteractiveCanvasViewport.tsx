/**
 * 純粋 UI 部品 U-14: UnifiedInteractiveCanvasViewport (Rev.2)
 * 全グラフィカルキャンバスシート共通の 2D パン・ズーム・フィット・マルチタッチ・キーボード操作ビューポート。
 * 参照IF定義書: docs/interfaces/U14-unified-interactive-canvas-viewport.md
 */
import { Hand, LocateFixed, Minus, MousePointer2, Plus, ScanSearch } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createWorkspaceFlowAndWindowPolicy } from '../../domain/config/workspaceFlowAndWindowPolicy';
import {
  CANVAS_DEFAULT_ZOOM,
  CANVAS_DRAG_MOVE_THRESHOLD_PX,
  CANVAS_FIT_DEFAULT_MAX_SCALE,
  CANVAS_FIT_DEFAULT_PADDING_PX,
  CANVAS_KEYBOARD_PAN_STEP_PX,
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  CANVAS_ZOOM_STEP,
  type CanvasCameraState,
  type InteractiveCanvasWheelBehavior,
  WORKSPACE_LAYER_Z_INDEX,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiButton, UiHelpPopover, UiIconButton } from '../primitives';
import type { UiHelpPopoverItem } from '../primitives/uiFeedbackPrimitives.contract';
import {
  INTERACTIVE_CANVAS_DOT_GRID_BASE_STEP_PX,
  INTERACTIVE_CANVAS_DOT_GRID_MIN_STEP_PX,
  INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_HEIGHT_PX,
  INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_WIDTH_PX,
  type UnifiedInteractiveCanvasViewportProps,
} from './unifiedInteractiveCanvasViewport.contract';

const ORIGIN_CAMERA: CanvasCameraState = {
  panX: 0,
  panY: 0,
  scale: CANVAS_DEFAULT_ZOOM,
};

const DEFAULT_CANVAS_HELP_ITEMS: readonly UiHelpPopoverItem[] = [
  {
    shortcutOrGesture: 'ドラッグ / Space+ドラッグ',
    description: 'キャンバスを自由移動（中ボタン・右ドラッグ対応）',
  },
  {
    shortcutOrGesture: 'ホイール / ピンチ',
    description: 'ポインタ位置基準で拡大・縮小',
  },
  {
    shortcutOrGesture: 'Shift + ホイール',
    description: 'キャンバスを横方向へ移動',
  },
  {
    shortcutOrGesture: '+ / - / 0 / F / 矢印',
    description: '拡大・縮小・100%復帰・全体表示・微移動',
  },
];

const BLOCKED_LEFT_DRAG_SELECTOR =
  '[data-canvas-node="true"],[data-canvas-interactive="true"],button,input,select,textarea,a';

const MODELESS_WINDOW_SELECTOR = '[data-modeless-window="true"]';
const CANVAS_OVERLAY_SELECTOR = '[data-canvas-overlay="true"]';

interface ActivePanSession {
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly startPanX: number;
  readonly startPanY: number;
  readonly startedOnBackground: boolean;
  readonly allowImmediatePan: boolean;
  moved: boolean;
  captured: boolean;
}

interface TouchPoint {
  readonly x: number;
  readonly y: number;
}

interface ActivePinchSession {
  readonly startDistance: number;
  readonly startMidX: number;
  readonly startMidY: number;
  readonly startCamera: CanvasCameraState;
}

const SHARED_VIEWPORT_POLICY = createWorkspaceFlowAndWindowPolicy();

export interface ViewportRectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface CanvasPointerDownDecisionInput {
  readonly phase: 'capture' | 'bubble';
  readonly target: EventTarget | null;
  readonly currentTarget: Element | null;
  readonly pointerType: string;
  readonly button: number;
  readonly panSurfaceMode: 'anywhere' | 'background-only';
  readonly handMode: boolean;
  readonly spacePressed: boolean;
}

export type CanvasPointerDownDecision =
  | { readonly action: 'ignore' }
  | { readonly action: 'delegate' }
  | {
      readonly action: 'start-pan';
      readonly allowImmediatePan: boolean;
      readonly captureAndStopPropagation: boolean;
      readonly startedOnBackground: boolean;
    };

export interface TouchPinchEndInput {
  readonly touchPoints: Map<number, TouchPoint>;
  readonly endedPointerId: number;
  readonly hasActivePinch: boolean;
  readonly hasActivePanSession: boolean;
}

export interface TouchPinchEndResult {
  readonly shouldClearPinch: boolean;
  readonly shouldReleaseCapture: boolean;
  readonly shouldClearPanning: boolean;
}

export interface ViewportWheelInteractionInput {
  readonly wheelBehavior: InteractiveCanvasWheelBehavior;
  readonly deltaX: number;
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly ctrlOrMetaKey: boolean;
  readonly shiftKey: boolean;
  readonly clientX: number;
  readonly clientY: number;
  readonly viewportRect: ViewportRectLike;
  readonly camera: CanvasCameraState;
  readonly target: EventTarget | null;
  readonly viewportEl: Element;
}

export type ViewportWheelInteractionResult =
  | { readonly kind: 'allow-native-scroll' }
  | { readonly kind: 'camera'; readonly nextCamera: CanvasCameraState };

export type CanvasKeyboardAction =
  | { readonly type: 'none' }
  | { readonly type: 'space-down' }
  | { readonly type: 'zoom-delta'; readonly delta: number }
  | { readonly type: 'zoom-reset' }
  | { readonly type: 'fit' }
  | { readonly type: 'pan-delta'; readonly dx: number; readonly dy: number };

export function resolveEventTargetElement(target: EventTarget | null): Element | null {
  if (!target || typeof target !== 'object') return null;
  if (typeof Element !== 'undefined' && target instanceof Element) {
    return target;
  }
  const candidate = target as { readonly closest?: unknown; readonly tagName?: unknown };
  if (typeof candidate.closest === 'function' && typeof candidate.tagName === 'string') {
    return target as Element;
  }
  return null;
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  const el = resolveEventTargetElement(target);
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (typeof HTMLElement !== 'undefined' && el instanceof HTMLElement) {
    return el.isContentEditable;
  }
  return Boolean((el as { readonly isContentEditable?: unknown }).isContentEditable);
}

export function hasScrollableAncestor(target: Element | null, boundary: Element): boolean {
  let cursor = target;
  while (cursor && cursor !== boundary) {
    const canScrollY = cursor.scrollHeight > cursor.clientHeight + 1;
    const canScrollX = cursor.scrollWidth > cursor.clientWidth + 1;
    const optedOut =
      typeof cursor.getAttribute === 'function' &&
      cursor.getAttribute('data-interactive-scrollable') === 'false';
    if ((canScrollY || canScrollX) && !optedOut) {
      const overflowClass = typeof cursor.className === 'string' ? cursor.className : '';
      const hasOverflowClass =
        overflowClass.includes('overflow-y-auto') ||
        overflowClass.includes('overflow-auto') ||
        overflowClass.includes('overflow-x-auto') ||
        overflowClass.includes('overflow-y-scroll') ||
        overflowClass.includes('overflow-x-scroll') ||
        overflowClass.includes('overflow-scroll');
      const inlineStyle = (cursor as { readonly style?: CSSStyleDeclaration }).style;
      const styleOverflowY = inlineStyle?.overflowY ?? '';
      const styleOverflowX = inlineStyle?.overflowX ?? '';
      const hasInlineOverflow =
        styleOverflowY === 'auto' ||
        styleOverflowY === 'scroll' ||
        styleOverflowX === 'auto' ||
        styleOverflowX === 'scroll';
      if (hasOverflowClass || hasInlineOverflow) {
        return true;
      }
    }
    cursor = cursor.parentElement;
  }
  return false;
}

export function resolveCanvasPointerDownAction(
  input: CanvasPointerDownDecisionInput,
): CanvasPointerDownDecision {
  const target = resolveEventTargetElement(input.target);
  if (target?.closest(MODELESS_WINDOW_SELECTOR) || target?.closest(CANVAS_OVERLAY_SELECTOR)) {
    return { action: 'ignore' };
  }

  const isPanToolActive = input.handMode || input.spacePressed;
  const startedOnBackground =
    !target || target === input.currentTarget || !target.closest(BLOCKED_LEFT_DRAG_SELECTOR);

  if (input.phase === 'capture') {
    if (input.pointerType !== 'touch' && input.button === 0 && isPanToolActive) {
      return {
        action: 'start-pan',
        allowImmediatePan: true,
        captureAndStopPropagation: true,
        startedOnBackground,
      };
    }
    return { action: 'delegate' };
  }

  if (input.button === 1 || input.button === 2) {
    return {
      action: 'start-pan',
      allowImmediatePan: true,
      captureAndStopPropagation: false,
      startedOnBackground,
    };
  }

  if (input.button !== 0) {
    return { action: 'ignore' };
  }

  if (input.panSurfaceMode === 'background-only' && !isPanToolActive && !startedOnBackground) {
    return { action: 'ignore' };
  }

  return {
    action: 'start-pan',
    allowImmediatePan: isPanToolActive,
    captureAndStopPropagation: false,
    startedOnBackground,
  };
}

export function advanceTouchPinchOnPointerEnd(input: TouchPinchEndInput): TouchPinchEndResult {
  const wasTracked = input.touchPoints.delete(input.endedPointerId);
  const shouldClearPinch = input.hasActivePinch && input.touchPoints.size < 2;
  const shouldClearPanning = input.touchPoints.size === 0 && !input.hasActivePanSession;
  return {
    shouldClearPinch,
    shouldReleaseCapture: wasTracked || input.hasActivePinch,
    shouldClearPanning,
  };
}

export function computeViewportWheelInteraction(
  input: ViewportWheelInteractionInput,
): ViewportWheelInteractionResult {
  const target = resolveEventTargetElement(input.target);
  const scaleFactor = input.deltaMode === 1 ? 16 : input.deltaMode === 2 ? 120 : 1;
  const deltaX = input.deltaX * scaleFactor;
  const deltaY = input.deltaY * scaleFactor;
  const decisionRes = SHARED_VIEWPORT_POLICY.evaluateInteractiveViewportWheel({
    wheelBehavior: input.wheelBehavior,
    deltaX,
    deltaY,
    ctrlOrMetaKey: input.ctrlOrMetaKey,
    shiftKey: input.shiftKey,
    isInsideModelessWindow: Boolean(target?.closest(MODELESS_WINDOW_SELECTOR)),
    isInsideScrollableChild: hasScrollableAncestor(target, input.viewportEl),
    isInsideOverlayOrHud: Boolean(
      target?.closest(`${CANVAS_OVERLAY_SELECTOR}, [role="dialog"], [role="menu"]`),
    ),
  });
  if (!decisionRes.ok || decisionRes.value.action === 'allow-native-scroll') {
    return { kind: 'allow-native-scroll' };
  }

  if (decisionRes.value.action === 'pan') {
    return {
      kind: 'camera',
      nextCamera: {
        ...input.camera,
        panX: Math.round(input.camera.panX + decisionRes.value.deltaPanX),
        panY: Math.round(input.camera.panY + decisionRes.value.deltaPanY),
      },
    };
  }

  const localX = input.clientX - input.viewportRect.left;
  const localY = input.clientY - input.viewportRect.top;
  const zoomed = SHARED_VIEWPORT_POLICY.zoomCanvasCamera({
    camera: input.camera,
    nextScale: input.camera.scale * decisionRes.value.zoomFactor,
    anchorClientX: localX,
    anchorClientY: localY,
  });
  if (!zoomed.ok) {
    return { kind: 'allow-native-scroll' };
  }
  return { kind: 'camera', nextCamera: zoomed.value };
}

export function evaluateCanvasKeyboardAction(
  key: string,
  target: EventTarget | null,
): CanvasKeyboardAction {
  if (isEditableKeyboardTarget(target)) {
    return { type: 'none' };
  }
  if (key === ' ') return { type: 'space-down' };
  if (key === '+' || key === '=') return { type: 'zoom-delta', delta: CANVAS_ZOOM_STEP };
  if (key === '-') return { type: 'zoom-delta', delta: -CANVAS_ZOOM_STEP };
  if (key === '0') return { type: 'zoom-reset' };
  if (key === 'f' || key === 'F') return { type: 'fit' };

  const step = CANVAS_KEYBOARD_PAN_STEP_PX;
  if (key === 'ArrowLeft') return { type: 'pan-delta', dx: step, dy: 0 };
  if (key === 'ArrowRight') return { type: 'pan-delta', dx: -step, dy: 0 };
  if (key === 'ArrowUp') return { type: 'pan-delta', dx: 0, dy: step };
  if (key === 'ArrowDown') return { type: 'pan-delta', dx: 0, dy: -step };
  return { type: 'none' };
}

function readViewportRect(el: HTMLDivElement | null): ViewportRectLike {
  if (!el) {
    return {
      left: 0,
      top: 0,
      width: INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_WIDTH_PX,
      height: INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_HEIGHT_PX,
    };
  }
  const rect = el.getBoundingClientRect();
  return {
    left: Number.isFinite(rect.left) ? rect.left : 0,
    top: Number.isFinite(rect.top) ? rect.top : 0,
    width:
      Number.isFinite(rect.width) && rect.width > 0
        ? rect.width
        : INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_WIDTH_PX,
    height:
      Number.isFinite(rect.height) && rect.height > 0
        ? rect.height
        : INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_HEIGHT_PX,
  };
}

export function UnifiedInteractiveCanvasViewport({
  children,
  overlay,
  ariaLabel,
  viewportTestId,
  panSurfaceMode = 'anywhere',
  camera: controlledCamera,
  defaultCamera = ORIGIN_CAMERA,
  onCameraChange,
  contentBounds = null,
  fitInsets,
  fitMinScale = CANVAS_MIN_ZOOM,
  fitMaxScale = CANVAS_FIT_DEFAULT_MAX_SCALE,
  fitPaddingPx = CANVAS_FIT_DEFAULT_PADDING_PX,
  autoFitKey = null,
  defaultWheelBehavior = 'zoom',
  wheelBehavior: controlledWheelBehavior,
  onWheelBehaviorChange: _onWheelBehaviorChange,
  showResetOriginButton = false,
  controlsPlacement: _controlsPlacement = 'floating-bottom-right',
  helpItems,
  fullBleed = false,
  showDotGrid = true,
  onBackgroundClick,
  className = '',
}: UnifiedInteractiveCanvasViewportProps): React.ReactElement {
  const [internalCamera, setInternalCamera] = useState<CanvasCameraState>(defaultCamera);
  const [handMode, setHandMode] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const camera = controlledCamera ?? internalCamera;
  const wheelBehavior = controlledWheelBehavior ?? defaultWheelBehavior;
  const resolvedHelpItems =
    helpItems && helpItems.length > 0 ? helpItems : DEFAULT_CANVAS_HELP_ITEMS;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<CanvasCameraState>(camera);
  cameraRef.current = camera;
  const wheelBehaviorRef = useRef<InteractiveCanvasWheelBehavior>(wheelBehavior);
  wheelBehaviorRef.current = wheelBehavior;
  const panSessionRef = useRef<ActivePanSession | null>(null);
  const suppressNextClickRef = useRef(false);
  const touchPointsRef = useRef<Map<number, TouchPoint>>(new Map());
  const pinchSessionRef = useRef<ActivePinchSession | null>(null);
  const lastAppliedAutoFitKeyRef = useRef<string | number | null>(null);

  const commitCamera = useCallback(
    (next: CanvasCameraState) => {
      if (controlledCamera === undefined) {
        setInternalCamera(next);
      }
      onCameraChange?.(next);
    },
    [controlledCamera, onCameraChange],
  );

  const updateCameraFromPrev = useCallback(
    (updater: (prev: CanvasCameraState) => CanvasCameraState) => {
      const next = updater(cameraRef.current);
      if (
        next.panX === cameraRef.current.panX &&
        next.panY === cameraRef.current.panY &&
        next.scale === cameraRef.current.scale
      ) {
        return;
      }
      commitCamera(next);
    },
    [commitCamera],
  );

  const zoomAtLocalPoint = useCallback(
    (nextScale: number, anchorLocalX: number, anchorLocalY: number) => {
      updateCameraFromPrev((prev) => {
        const res = SHARED_VIEWPORT_POLICY.zoomCanvasCamera({
          camera: prev,
          nextScale,
          anchorClientX: anchorLocalX,
          anchorClientY: anchorLocalY,
        });
        return res.ok ? res.value : prev;
      });
    },
    [updateCameraFromPrev],
  );

  const zoomAtViewportCenter = useCallback(
    (nextScale: number) => {
      const rect = readViewportRect(viewportRef.current);
      zoomAtLocalPoint(nextScale, Math.round(rect.width / 2), Math.round(rect.height / 2));
    },
    [zoomAtLocalPoint],
  );

  const fitToContentBounds = useCallback(() => {
    if (!contentBounds || contentBounds.width <= 0 || contentBounds.height <= 0) {
      commitCamera(ORIGIN_CAMERA);
      return;
    }
    const rect = readViewportRect(viewportRef.current);
    const res = SHARED_VIEWPORT_POLICY.computeFitBoundsCamera({
      contentBounds,
      viewport: { width: rect.width, height: rect.height },
      paddingPx: fitPaddingPx,
      insets: fitInsets,
      minScale: fitMinScale,
      maxScale: fitMaxScale,
    });
    if (res.ok) {
      commitCamera(res.value);
    } else {
      commitCamera(ORIGIN_CAMERA);
    }
  }, [commitCamera, contentBounds, fitInsets, fitMaxScale, fitMinScale, fitPaddingPx]);

  useEffect(() => {
    if (autoFitKey === undefined || autoFitKey === null) return;
    if (!contentBounds || contentBounds.width <= 0 || contentBounds.height <= 0) return;
    if (lastAppliedAutoFitKeyRef.current === autoFitKey) return;
    lastAppliedAutoFitKeyRef.current = autoFitKey;
    fitToContentBounds();
  }, [autoFitKey, contentBounds, fitToContentBounds]);

  useEffect(() => {
    const viewportEl = viewportRef.current;
    if (!viewportEl) return;

    const handleWheel = (e: WheelEvent) => {
      const result = computeViewportWheelInteraction({
        wheelBehavior: wheelBehaviorRef.current,
        deltaX: e.deltaX,
        deltaY: e.deltaY,
        deltaMode: e.deltaMode,
        ctrlOrMetaKey: e.ctrlKey || e.metaKey,
        shiftKey: e.shiftKey,
        clientX: e.clientX,
        clientY: e.clientY,
        viewportRect: readViewportRect(viewportEl),
        camera: cameraRef.current,
        target: e.target,
        viewportEl,
      });
      if (result.kind === 'allow-native-scroll') return;

      e.preventDefault();
      updateCameraFromPrev(() => result.nextCamera);
    };

    viewportEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewportEl.removeEventListener('wheel', handleWheel);
  }, [updateCameraFromPrev]);

  const releasePanCapture = useCallback((el: HTMLElement, pointerId: number) => {
    if (
      typeof el.hasPointerCapture === 'function' &&
      typeof el.releasePointerCapture === 'function' &&
      el.hasPointerCapture(pointerId)
    ) {
      el.releasePointerCapture(pointerId);
    }
  }, []);

  const beginPanSession = (
    e: React.PointerEvent<HTMLDivElement>,
    options: {
      readonly allowImmediatePan: boolean;
      readonly startedOnBackground: boolean;
      readonly stopPropagation: boolean;
    },
  ) => {
    if (options.stopPropagation) {
      e.stopPropagation();
    }
    panSessionRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: cameraRef.current.panX,
      startPanY: cameraRef.current.panY,
      startedOnBackground: options.startedOnBackground,
      allowImmediatePan: options.allowImmediatePan,
      moved: false,
      captured: false,
    };
    if (options.allowImmediatePan) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      panSessionRef.current.captured = true;
      setIsPanning(true);
    }
  };

  const handlePointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const decision = resolveCanvasPointerDownAction({
      phase: 'capture',
      target: e.target,
      currentTarget: e.currentTarget,
      pointerType: e.pointerType,
      button: e.button,
      panSurfaceMode,
      handMode,
      spacePressed,
    });
    if (decision.action !== 'start-pan') return;
    beginPanSession(e, {
      allowImmediatePan: decision.allowImmediatePan,
      startedOnBackground: decision.startedOnBackground,
      stopPropagation: decision.captureAndStopPropagation,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = resolveEventTargetElement(e.target);
    if (target?.closest(MODELESS_WINDOW_SELECTOR) || target?.closest(CANVAS_OVERLAY_SELECTOR)) {
      return;
    }

    if (e.pointerType === 'touch') {
      const rect = readViewportRect(viewportRef.current);
      touchPointsRef.current.set(e.pointerId, {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
      if (touchPointsRef.current.size === 2) {
        const pts = [...touchPointsRef.current.values()];
        const p1 = pts[0];
        const p2 = pts[1];
        if (p1 && p2) {
          pinchSessionRef.current = {
            startDistance: Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
            startMidX: (p1.x + p2.x) / 2,
            startMidY: (p1.y + p2.y) / 2,
            startCamera: cameraRef.current,
          };
          panSessionRef.current = null;
          setIsPanning(true);
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        return;
      }
    }

    if (panSessionRef.current?.pointerId === e.pointerId) {
      return;
    }

    const decision = resolveCanvasPointerDownAction({
      phase: 'bubble',
      target: e.target,
      currentTarget: e.currentTarget,
      pointerType: e.pointerType,
      button: e.button,
      panSurfaceMode,
      handMode,
      spacePressed,
    });
    if (decision.action !== 'start-pan') return;

    beginPanSession(e, {
      allowImmediatePan: decision.allowImmediatePan,
      startedOnBackground: decision.startedOnBackground,
      stopPropagation: false,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' && touchPointsRef.current.has(e.pointerId)) {
      const rect = readViewportRect(viewportRef.current);
      touchPointsRef.current.set(e.pointerId, {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
      const pinch = pinchSessionRef.current;
      if (pinch && touchPointsRef.current.size >= 2) {
        const pts = [...touchPointsRef.current.values()];
        const p1 = pts[0];
        const p2 = pts[1];
        if (p1 && p2) {
          const distance = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
          const midX = (p1.x + p2.x) / 2;
          const midY = (p1.y + p2.y) / 2;
          const ratio = distance / pinch.startDistance;
          const zoomed = SHARED_VIEWPORT_POLICY.zoomCanvasCamera({
            camera: pinch.startCamera,
            nextScale: pinch.startCamera.scale * ratio,
            anchorClientX: pinch.startMidX,
            anchorClientY: pinch.startMidY,
          });
          if (zoomed.ok) {
            commitCamera({
              panX: Math.round(zoomed.value.panX + (midX - pinch.startMidX)),
              panY: Math.round(zoomed.value.panY + (midY - pinch.startMidY)),
              scale: zoomed.value.scale,
            });
          }
        }
        return;
      }
    }

    const session = panSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;

    const dx = e.clientX - session.startClientX;
    const dy = e.clientY - session.startClientY;
    if (!session.moved && Math.hypot(dx, dy) > CANVAS_DRAG_MOVE_THRESHOLD_PX) {
      session.moved = true;
      if (!session.captured) {
        e.currentTarget.setPointerCapture(e.pointerId);
        session.captured = true;
      }
      setIsPanning(true);
    }

    if (!session.moved && !session.allowImmediatePan) return;

    commitCamera({
      panX: Math.round(session.startPanX + dx),
      panY: Math.round(session.startPanY + dy),
      scale: cameraRef.current.scale,
    });
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (e.pointerType === 'touch') {
      const hasOtherPan = Boolean(
        panSessionRef.current && panSessionRef.current.pointerId !== e.pointerId,
      );
      const touchEnd = advanceTouchPinchOnPointerEnd({
        touchPoints: touchPointsRef.current,
        endedPointerId: e.pointerId,
        hasActivePinch: Boolean(pinchSessionRef.current),
        hasActivePanSession: hasOtherPan,
      });
      if (touchEnd.shouldClearPinch) {
        pinchSessionRef.current = null;
      }
      if (touchEnd.shouldReleaseCapture) {
        releasePanCapture(e.currentTarget, e.pointerId);
      }
      if (touchEnd.shouldClearPanning) {
        setIsPanning(false);
      }
    }

    const session = panSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;

    panSessionRef.current = null;
    if (session.captured) {
      releasePanCapture(e.currentTarget, e.pointerId);
    }
    setIsPanning(false);

    if (cancelled) return;

    if (session.moved) {
      suppressNextClickRef.current = true;
      return;
    }

    if (
      panSurfaceMode === 'background-only' &&
      !handMode &&
      !spacePressed &&
      e.button === 0 &&
      session.startedOnBackground
    ) {
      onBackgroundClick?.();
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressNextClickRef.current) return;
    suppressNextClickRef.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = resolveEventTargetElement(e.target);
    if (target?.closest(MODELESS_WINDOW_SELECTOR) || target?.closest(CANVAS_OVERLAY_SELECTOR)) {
      return;
    }
    e.preventDefault();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const action = evaluateCanvasKeyboardAction(e.key, e.target);
    if (action.type === 'none') return;

    e.preventDefault();
    if (action.type === 'space-down') {
      if (!spacePressed) setSpacePressed(true);
      return;
    }
    if (action.type === 'zoom-delta') {
      zoomAtViewportCenter(cameraRef.current.scale + action.delta);
      return;
    }
    if (action.type === 'zoom-reset') {
      zoomAtViewportCenter(CANVAS_DEFAULT_ZOOM);
      return;
    }
    if (action.type === 'fit') {
      fitToContentBounds();
      return;
    }
    updateCameraFromPrev((prev) => ({
      ...prev,
      panX: Math.round(prev.panX + action.dx),
      panY: Math.round(prev.panY + action.dy),
    }));
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ') {
      setSpacePressed(false);
    }
  };

  const handleBlur = () => {
    setSpacePressed(false);
  };

  const zoomPercent = Math.round(camera.scale * 100);
  const gridStepPx = Math.max(
    INTERACTIVE_CANVAS_DOT_GRID_MIN_STEP_PX,
    Math.round(INTERACTIVE_CANVAS_DOT_GRID_BASE_STEP_PX * camera.scale),
  );
  const stageCursorClass = isPanning
    ? 'cursor-grabbing select-none'
    : handMode || spacePressed
      ? 'cursor-grab'
      : 'cursor-default';

  const dotGridLayer = showDotGrid ? (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 text-slate-400 opacity-35 dark:text-slate-600"
      style={{
        backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
        backgroundSize: `${gridStepPx}px ${gridStepPx}px`,
        backgroundPosition: `${Math.round(camera.panX)}px ${Math.round(camera.panY)}px`,
      }}
    />
  ) : null;

  const wrapperClassName = fullBleed
    ? `relative h-full w-full overflow-hidden ${className}`
    : `relative flex h-full min-h-[420px] w-full flex-col overflow-hidden rounded border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950 ${className}`;

  const stageClassName = fullBleed
    ? `relative h-full w-full touch-none overflow-hidden bg-slate-50 outline-none dark:bg-slate-950 ${stageCursorClass}`
    : `relative h-full min-h-[420px] w-full flex-1 touch-none overflow-hidden bg-slate-50 outline-none dark:bg-slate-950 ${stageCursorClass}`;

  return (
    <div className={wrapperClassName}>
      <div
        ref={viewportRef}
        role="application"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: interactive 2D pan/zoom role=application viewport requires keyboard focus for arrow/zoom/fit/Space controls
        tabIndex={0}
        aria-label={ariaLabel}
        data-interactive-canvas-viewport="true"
        data-viewport-test-id={viewportTestId}
        onPointerDownCapture={handlePointerDownCapture}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointer(e, false)}
        onPointerCancel={(e) => finishPointer(e, true)}
        onClickCapture={handleClickCapture}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onBlur={handleBlur}
        className={stageClassName}
      >
        {dotGridLayer}

        <div
          className="pointer-events-none absolute left-0 top-0 will-change-transform"
          style={{
            transformOrigin: '0 0',
            transform: `translate3d(${camera.panX}px, ${camera.panY}px, 0) scale(${camera.scale})`,
          }}
        >
          <div className="pointer-events-auto">{children}</div>
        </div>

        {overlay}

        <div
          data-canvas-overlay="true"
          data-canvas-floating-controls="true"
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud }}
          className="pointer-events-auto absolute bottom-3 right-3 flex flex-wrap items-center gap-1 rounded-md border border-slate-300 bg-white/95 p-1 shadow-md backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
        >
          <UiIconButton
            variant={handMode ? 'primary' : 'secondary'}
            size="sm"
            active={handMode}
            icon={
              handMode ? (
                <Hand className="h-4 w-4" aria-hidden="true" />
              ) : (
                <MousePointer2 className="h-4 w-4" aria-hidden="true" />
              )
            }
            ariaLabel="手のひら移動モード"
            title="手のひら移動モード（ONの間は左ドラッグでどこからでも移動）"
            onClick={() => setHandMode((v) => !v)}
          />

          <UiIconButton
            variant="secondary"
            size="sm"
            icon={<ScanSearch className="h-4 w-4" aria-hidden="true" />}
            ariaLabel="全体表示"
            title="図全体を画面内に収まるよう自動調整（Fキー）"
            onClick={fitToContentBounds}
          />

          {showResetOriginButton ? (
            <UiIconButton
              variant="secondary"
              size="sm"
              icon={<LocateFixed className="h-4 w-4" aria-hidden="true" />}
              ariaLabel="初期位置"
              title="表示位置と倍率を初期状態へ戻す"
              onClick={() => commitCamera(ORIGIN_CAMERA)}
            />
          ) : null}

          <fieldset
            aria-label="拡大縮小操作"
            className="m-0 inline-flex items-center gap-0.5 border-0 p-0"
          >
            <UiIconButton
              variant="secondary"
              size="sm"
              disabled={camera.scale <= CANVAS_MIN_ZOOM + 0.001}
              icon={<Minus className="h-4 w-4" aria-hidden="true" />}
              ariaLabel="縮小"
              title="縮小（-キー）"
              onClick={() => zoomAtViewportCenter(camera.scale - CANVAS_ZOOM_STEP)}
            />
            <UiButton
              variant="secondary"
              size="sm"
              ariaLabel={`${zoomPercent}% 倍率を100%へ戻す`}
              title="拡大率を100%に戻す（0キー）"
              onClick={() => zoomAtViewportCenter(CANVAS_DEFAULT_ZOOM)}
              className="min-w-[56px] font-mono tabular-nums"
            >
              {zoomPercent}%
            </UiButton>
            <UiIconButton
              variant="secondary"
              size="sm"
              disabled={camera.scale >= CANVAS_MAX_ZOOM - 0.001}
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              ariaLabel="拡大"
              title="拡大（+キー）"
              onClick={() => zoomAtViewportCenter(camera.scale + CANVAS_ZOOM_STEP)}
            />
          </fieldset>

          <UiHelpPopover
            ariaLabel="キャンバス操作ガイド"
            title="キャンバス操作ガイド"
            items={resolvedHelpItems}
            placement="top-end"
            layer="middle"
            testId={viewportTestId ? `${viewportTestId}-help` : undefined}
          />
        </div>
      </div>
    </div>
  );
}
