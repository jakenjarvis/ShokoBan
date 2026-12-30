/**
 * U-14 UnifiedInteractiveCanvasViewport 純粋 UI 部品単体テスト（Phase 5 Red / v2.1）
 * 対象ケース: U14-C01〜C07, U14-F01〜F05（REQ-163, REQ-164, REQ-165）
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WORKSPACE_LAYER_Z_INDEX } from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import {
  advanceTouchPinchOnPointerEnd,
  computeViewportWheelInteraction,
  evaluateCanvasKeyboardAction,
  hasScrollableAncestor,
  isEditableKeyboardTarget,
  resolveCanvasPointerDownAction,
  resolveEventTargetElement,
  UnifiedInteractiveCanvasViewport,
} from '../UnifiedInteractiveCanvasViewport';
import {
  INTERACTIVE_CANVAS_DOT_GRID_BASE_STEP_PX,
  INTERACTIVE_CANVAS_DOT_GRID_MIN_STEP_PX,
  INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_HEIGHT_PX,
  INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_WIDTH_PX,
} from '../unifiedInteractiveCanvasViewport.contract';

const VIEWPORT_SRC_PATH = path.join(
  process.cwd(),
  'src/components/pure/UnifiedInteractiveCanvasViewport.tsx',
);

const readViewportSrc = (): string => fs.readFileSync(VIEWPORT_SRC_PATH, 'utf8');

const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

interface MockElementOptions {
  readonly tagName: string;
  readonly matchedSelectors?: readonly string[];
  readonly parentElement?: Element | null;
  readonly className?: string | { readonly baseVal: string };
  readonly scrollHeight?: number;
  readonly clientHeight?: number;
  readonly scrollWidth?: number;
  readonly clientWidth?: number;
  readonly isContentEditable?: boolean;
  readonly styleOverflowY?: string;
  readonly styleOverflowX?: string;
  readonly interactiveScrollableAttr?: string | null;
}

function createMockElement(opts: MockElementOptions): Element {
  const matched = new Set(opts.matchedSelectors ?? []);
  const el = {
    tagName: opts.tagName,
    parentElement: opts.parentElement ?? null,
    className: opts.className ?? '',
    scrollHeight: opts.scrollHeight ?? 100,
    clientHeight: opts.clientHeight ?? 100,
    scrollWidth: opts.scrollWidth ?? 100,
    clientWidth: opts.clientWidth ?? 100,
    isContentEditable: opts.isContentEditable ?? false,
    style: {
      overflowY: opts.styleOverflowY ?? '',
      overflowX: opts.styleOverflowX ?? '',
    },
    getAttribute: (name: string) =>
      name === 'data-interactive-scrollable' ? (opts.interactiveScrollableAttr ?? null) : null,
    closest: (selector: string) => {
      const parts = selector
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const part of parts) {
        if (matched.has(part)) return el as unknown as Element;
      }
      return null;
    },
  };
  return el as unknown as Element;
}

describe('U-14 UnifiedInteractiveCanvasViewport (REQ-163, REQ-164, REQ-165)', () => {
  it('U14-C01: 非制御/制御カメラでワールド変換とドットグリッド追従が反映され、showDotGrid=false で非描画になる', () => {
    expect(INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_WIDTH_PX).toBe(960);
    expect(INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_HEIGHT_PX).toBe(520);
    expect(INTERACTIVE_CANVAS_DOT_GRID_BASE_STEP_PX).toBe(24);
    expect(INTERACTIVE_CANVAS_DOT_GRID_MIN_STEP_PX).toBe(12);

    const uncontrolledHtml = renderToStaticMarkup(
      <UnifiedInteractiveCanvasViewport
        ariaLabel="時系列タイムライン図"
        viewportTestId="test-vp"
        defaultCamera={{ panX: 40, panY: -20, scale: 1.5 }}
      >
        <div>テスト図形</div>
      </UnifiedInteractiveCanvasViewport>,
    );

    expect(uncontrolledHtml).toContain('translate3d(40px, -20px, 0) scale(1.5)');
    expect(uncontrolledHtml).toContain('transform-origin:0 0');
    expect(uncontrolledHtml).toContain('radial-gradient');
    expect(uncontrolledHtml).toContain('36px');
    expect(uncontrolledHtml).toContain('40px -20px');
    expect(uncontrolledHtml).toContain('テスト図形');
    expect(uncontrolledHtml).toContain('data-interactive-canvas-viewport="true"');
    expect(uncontrolledHtml).toContain('data-viewport-test-id="test-vp"');

    const controlledHtml = renderToStaticMarkup(
      <UnifiedInteractiveCanvasViewport
        ariaLabel="関係マップキャンバス"
        camera={{ panX: -120, panY: 85, scale: 0.4 }}
        onCameraChange={vi.fn()}
        showDotGrid={false}
      >
        <div>ノード層</div>
      </UnifiedInteractiveCanvasViewport>,
    );

    expect(controlledHtml).toContain('translate3d(-120px, 85px, 0) scale(0.4)');
    expect(controlledHtml).not.toContain('radial-gradient');
    expect(controlledHtml).toContain('ノード層');
  });

  it('U14-C02: 左ドラッグパン＆クリック分離（anywhere vs background-only・SVGElement ノードアイコン保護）を実行検証する', () => {
    const viewportEl = createMockElement({ tagName: 'DIV' });
    const bgSvgTarget = createMockElement({
      tagName: 'svg',
      className: { baseVal: 'timeline-svg' },
      parentElement: viewportEl,
    });
    const nodeIconSvg = createMockElement({
      tagName: 'path',
      matchedSelectors: ['[data-canvas-node="true"]'],
      className: { baseVal: 'lucide-icon' },
      parentElement: viewportEl,
    });

    expect(resolveEventTargetElement(bgSvgTarget)).toBe(bgSvgTarget);
    expect(resolveEventTargetElement(nodeIconSvg)).toBe(nodeIconSvg);

    // anywhere モードでは SVG 図形上の左ドラッグで遅延パン開始（4px 未満はクリック扱い）
    const anywhereDecision = resolveCanvasPointerDownAction({
      phase: 'bubble',
      target: bgSvgTarget,
      currentTarget: viewportEl,
      pointerType: 'mouse',
      button: 0,
      panSurfaceMode: 'anywhere',
      handMode: false,
      spacePressed: false,
    });
    expect(anywhereDecision).toEqual({
      action: 'start-pan',
      allowImmediatePan: false,
      captureAndStopPropagation: false,
      startedOnBackground: true,
    });

    // background-only モードではノードカード内の SVG アイコン押下でも背景扱いにならずパンを無視する（NG-1 回帰）
    const nodeIconDecision = resolveCanvasPointerDownAction({
      phase: 'bubble',
      target: nodeIconSvg,
      currentTarget: viewportEl,
      pointerType: 'mouse',
      button: 0,
      panSurfaceMode: 'background-only',
      handMode: false,
      spacePressed: false,
    });
    expect(nodeIconDecision).toEqual({ action: 'ignore' });

    const src = readViewportSrc();
    expect(src).toContain('CANVAS_DRAG_MOVE_THRESHOLD_PX');
    expect(src).toContain('onClickCapture');
    expect(src).toContain('onBackgroundClick');
  });

  it('U14-C03: 手のひらモード・Space+左ドラッグは capture フェーズでノードより先にパン捕捉し、中/右ドラッグ互換も維持する', () => {
    const viewportEl = createMockElement({ tagName: 'DIV' });
    const nodeCardEl = createMockElement({
      tagName: 'DIV',
      matchedSelectors: ['[data-canvas-node="true"]'],
      parentElement: viewportEl,
    });

    // NG-2 回帰: 手のひらモード ON でノード上から左ドラッグすると capture フェーズで先行捕捉し伝播停止する
    const handCapture = resolveCanvasPointerDownAction({
      phase: 'capture',
      target: nodeCardEl,
      currentTarget: viewportEl,
      pointerType: 'mouse',
      button: 0,
      panSurfaceMode: 'background-only',
      handMode: true,
      spacePressed: false,
    });
    expect(handCapture).toEqual({
      action: 'start-pan',
      allowImmediatePan: true,
      captureAndStopPropagation: true,
      startedOnBackground: false,
    });

    // NG-2 回帰: Space 押下中も同様に capture フェーズでノード誤移動を防止してパンする
    const spaceCapture = resolveCanvasPointerDownAction({
      phase: 'capture',
      target: nodeCardEl,
      currentTarget: viewportEl,
      pointerType: 'mouse',
      button: 0,
      panSurfaceMode: 'background-only',
      handMode: false,
      spacePressed: true,
    });
    expect(spaceCapture).toEqual({
      action: 'start-pan',
      allowImmediatePan: true,
      captureAndStopPropagation: true,
      startedOnBackground: false,
    });

    // 通常モード（handMode=false, spacePressed=false）の capture はノードへ委譲する
    const normalCapture = resolveCanvasPointerDownAction({
      phase: 'capture',
      target: nodeCardEl,
      currentTarget: viewportEl,
      pointerType: 'mouse',
      button: 0,
      panSurfaceMode: 'background-only',
      handMode: false,
      spacePressed: false,
    });
    expect(normalCapture).toEqual({ action: 'delegate' });

    // 中ボタン・右ボタンはノード上からでも即時パン開始する
    for (const button of [1, 2]) {
      const secondaryPan = resolveCanvasPointerDownAction({
        phase: 'bubble',
        target: nodeCardEl,
        currentTarget: viewportEl,
        pointerType: 'mouse',
        button,
        panSurfaceMode: 'background-only',
        handMode: false,
        spacePressed: false,
      });
      expect(secondaryPan).toEqual({
        action: 'start-pan',
        allowImmediatePan: true,
        captureAndStopPropagation: false,
        startedOnBackground: false,
      });
    }

    const src = readViewportSrc();
    expect(src).toContain('onPointerDownCapture');
    expect(src).toContain('onContextMenu');

    const html = renderToStaticMarkup(
      <UnifiedInteractiveCanvasViewport
        ariaLabel="関係マップキャンバス"
        panSurfaceMode="background-only"
      >
        <div data-canvas-node="true">ノードA</div>
      </UnifiedInteractiveCanvasViewport>,
    );
    expect(html).toContain('手のひら');
    expect(html).toContain('aria-pressed="false"');
  });

  it('U14-C04: タッチ 2 本指ピンチ終了時に 1 本目→2 本目離脱で確実に isPanning が解除され pointerCapture も解放される', () => {
    const html = renderToStaticMarkup(
      <UnifiedInteractiveCanvasViewport ariaLabel="相関図キャンバス">
        <div>図形</div>
      </UnifiedInteractiveCanvasViewport>,
    );
    expect(html).toContain('touch-none');

    // NG-3 回帰: 2 本指ピンチ状態から 1 本目→2 本目の順に離脱
    const activeTouches = new Map<number, { readonly x: number; readonly y: number }>([
      [11, { x: 100, y: 100 }],
      [12, { x: 220, y: 100 }],
    ]);

    const afterFirstLift = advanceTouchPinchOnPointerEnd({
      touchPoints: activeTouches,
      endedPointerId: 11,
      hasActivePinch: true,
      hasActivePanSession: false,
    });
    expect(activeTouches.size).toBe(1);
    expect(afterFirstLift.shouldClearPinch).toBe(true);
    expect(afterFirstLift.shouldReleaseCapture).toBe(true);
    expect(afterFirstLift.shouldClearPanning).toBe(false);

    // 2 本目離脱時点で hasActivePinch は既に false だが、残指 0・パンなしのため必ず isPanning=false に戻る
    const afterSecondLift = advanceTouchPinchOnPointerEnd({
      touchPoints: activeTouches,
      endedPointerId: 12,
      hasActivePinch: false,
      hasActivePanSession: false,
    });
    expect(activeTouches.size).toBe(0);
    expect(afterSecondLift.shouldReleaseCapture).toBe(true);
    expect(afterSecondLift.shouldClearPanning).toBe(true);
  });

  it('U14-C05: オフセット配置（left=256, top=88）で要素ローカル座標基準ズームが 0px ズレを維持し Shift+ホイール水平パンも動作する', () => {
    const viewportEl = createMockElement({ tagName: 'DIV' });
    const stageChild = createMockElement({ tagName: 'svg', parentElement: viewportEl });
    const rect = { left: 256, top: 88, width: 960, height: 520 };
    const startCamera = { panX: 40, panY: -20, scale: 1.0 };
    const clientX = 556; // localX = 300
    const clientY = 288; // localY = 200

    const zoomRes = computeViewportWheelInteraction({
      wheelBehavior: 'zoom',
      deltaX: 0,
      deltaY: -100,
      deltaMode: 0,
      ctrlOrMetaKey: false,
      shiftKey: false,
      clientX,
      clientY,
      viewportRect: rect,
      camera: startCamera,
      target: stageChild,
      viewportEl,
    });
    expect(zoomRes.kind).toBe('camera');
    if (zoomRes.kind === 'camera') {
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const worldXBefore = (localX - startCamera.panX) / startCamera.scale;
      const worldYBefore = (localY - startCamera.panY) / startCamera.scale;
      const screenXAfter = worldXBefore * zoomRes.nextCamera.scale + zoomRes.nextCamera.panX;
      const screenYAfter = worldYBefore * zoomRes.nextCamera.scale + zoomRes.nextCamera.panY;
      expect(Math.abs(screenXAfter - localX)).toBeLessThanOrEqual(1);
      expect(Math.abs(screenYAfter - localY)).toBeLessThanOrEqual(1);
    }

    // Shift+ホイールで水平パン
    const shiftPanRes = computeViewportWheelInteraction({
      wheelBehavior: 'zoom',
      deltaX: 0,
      deltaY: 120,
      deltaMode: 0,
      ctrlOrMetaKey: false,
      shiftKey: true,
      clientX,
      clientY,
      viewportRect: rect,
      camera: startCamera,
      target: stageChild,
      viewportEl,
    });
    expect(shiftPanRes).toEqual({
      kind: 'camera',
      nextCamera: { panX: -80, panY: -20, scale: 1.0 },
    });

    // scroll-unless-modifier は修飾キーなしでネイティブスクロール許可
    const scrollPassRes = computeViewportWheelInteraction({
      wheelBehavior: 'scroll-unless-modifier',
      deltaX: 0,
      deltaY: 100,
      deltaMode: 0,
      ctrlOrMetaKey: false,
      shiftKey: false,
      clientX,
      clientY,
      viewportRect: rect,
      camera: startCamera,
      target: stageChild,
      viewportEl,
    });
    expect(scrollPassRes).toEqual({ kind: 'allow-native-scroll' });

    const html = renderToStaticMarkup(
      <UnifiedInteractiveCanvasViewport
        ariaLabel="時系列タイムライン図"
        defaultWheelBehavior="zoom"
      >
        <div>図形</div>
      </UnifiedInteractiveCanvasViewport>,
    );
    // Rev.2 (REQ-186): ホイール切替 <select> は UI 上に一切描画しない
    expect(html).not.toContain('<select');
    expect(html).not.toContain('ホイール: 拡大縮小');
    expect(html).not.toContain('ホイール: スクロール');
  });

  it('[Confirmation / UXL1-18] U14-C06 (v2.5 Rev.2 REQ-181, REQ-182, REQ-186): 右下フローティングミニ操作群＋UiHelpPopover(?) へ一元化し top-bar/ホイールselect/生タグを廃止する', () => {
    const floatingHtml = renderToStaticMarkup(
      <UnifiedInteractiveCanvasViewport
        ariaLabel="関係マップキャンバス"
        controlsPlacement="floating-bottom-right"
        fullBleed={true}
        showResetOriginButton={true}
        helpItems={[{ shortcutOrGesture: 'ホイール', description: 'ホイールで倍率を変更します' }]}
        contentBounds={{ minX: 0, minY: 0, width: 1200, height: 600 }}
      >
        <div>ノード群</div>
      </UnifiedInteractiveCanvasViewport>,
    );
    expect(floatingHtml).toContain('data-canvas-overlay="true"');
    expect(floatingHtml).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud}`);
    expect(floatingHtml).toContain('全体表示');
    expect(floatingHtml).toContain('初期位置');
    expect(floatingHtml).toContain('手のひら');
    expect(floatingHtml).toContain('100%');
    expect(floatingHtml).toContain('data-ui-help-popover="true"');
    // 初期状態では操作ヒント本文が常設表示されない
    expect(floatingHtml).not.toContain('ホイールで倍率を変更します');
    expect(floatingHtml).toContain('min-h-[44px]');
    expect(floatingHtml).toContain('min-w-[44px]');
    expect(floatingHtml).not.toContain('<select');
    expect(floatingHtml).not.toContain('rounded-full');

    const src = readViewportSrc();
    expect(src).toContain('UiButton');
    expect(src).toContain('UiIconButton');
    expect(src).toContain('UiHelpPopover');
    expect(src).not.toContain('top-bar');
    expect(src).not.toMatch(/<button\b|<select\b/);
    // Alt+ホイール ページスクロール制限分岐が存在しないこと（U14-F01 / REQ-182）
    expect(src).not.toMatch(/\baltKey\b/);
  });

  it('U14-C07: キーボード操作（Space/+/-/0/F/矢印）と autoFitKey フォーカスステージ契約を実行検証する', () => {
    const stageEl = createMockElement({ tagName: 'DIV' });
    expect(evaluateCanvasKeyboardAction(' ', stageEl)).toEqual({ type: 'space-down' });
    expect(evaluateCanvasKeyboardAction('+', stageEl)).toEqual({ type: 'zoom-delta', delta: 0.15 });
    expect(evaluateCanvasKeyboardAction('-', stageEl)).toEqual({
      type: 'zoom-delta',
      delta: -0.15,
    });
    expect(evaluateCanvasKeyboardAction('0', stageEl)).toEqual({ type: 'zoom-reset' });
    expect(evaluateCanvasKeyboardAction('f', stageEl)).toEqual({ type: 'fit' });
    expect(evaluateCanvasKeyboardAction('ArrowLeft', stageEl)).toEqual({
      type: 'pan-delta',
      dx: 64,
      dy: 0,
    });
    expect(evaluateCanvasKeyboardAction('ArrowDown', stageEl)).toEqual({
      type: 'pan-delta',
      dx: 0,
      dy: -64,
    });

    const html = renderToStaticMarkup(
      <UnifiedInteractiveCanvasViewport
        ariaLabel="相関図キャンバス"
        autoFitKey="mode-a"
        contentBounds={{ minX: 0, minY: 0, width: 1600, height: 800 }}
      >
        <div>図形</div>
      </UnifiedInteractiveCanvasViewport>,
    );
    expect(html).toContain('tabindex="0"');
  });

  it('U14-F01: モーダレス窓・オーバーレイ内 SVG アイコン上でもポインター＆ホイールが保護され、スクロール可能子要素も保護される', () => {
    const viewportEl = createMockElement({ tagName: 'DIV' });
    const overlaySvgIcon = createMockElement({
      tagName: 'svg',
      matchedSelectors: ['[data-canvas-overlay="true"]'],
      className: { baseVal: 'lucide' },
      parentElement: viewportEl,
    });
    const modelessSvgIcon = createMockElement({
      tagName: 'path',
      matchedSelectors: ['[data-modeless-window="true"]'],
      className: { baseVal: 'lucide-path' },
      parentElement: viewportEl,
    });
    const scrollablePanel = createMockElement({
      tagName: 'DIV',
      scrollHeight: 400,
      clientHeight: 160,
      styleOverflowY: 'auto',
      parentElement: viewportEl,
    });
    const insideScrollableSvg = createMockElement({
      tagName: 'svg',
      parentElement: scrollablePanel,
    });

    // NG-1 回帰: 手のひらモード中でもオーバーレイ内 SVG アイコン押下はパンを開始しない
    expect(
      resolveCanvasPointerDownAction({
        phase: 'capture',
        target: overlaySvgIcon,
        currentTarget: viewportEl,
        pointerType: 'mouse',
        button: 0,
        panSurfaceMode: 'background-only',
        handMode: true,
        spacePressed: false,
      }),
    ).toEqual({ action: 'ignore' });

    // NG-1 回帰: モーダレス窓内 SVG アイコン上のホイールはネイティブスクロール許可
    expect(
      computeViewportWheelInteraction({
        wheelBehavior: 'zoom',
        deltaX: 0,
        deltaY: 100,
        deltaMode: 0,
        ctrlOrMetaKey: false,
        shiftKey: false,
        clientX: 400,
        clientY: 300,
        viewportRect: { left: 0, top: 0, width: 960, height: 520 },
        camera: { panX: 0, panY: 0, scale: 1 },
        target: modelessSvgIcon,
        viewportEl,
      }),
    ).toEqual({ kind: 'allow-native-scroll' });

    // スクロール可能子要素内の SVG ターゲットも祖先スクロール判定で保護される
    expect(hasScrollableAncestor(insideScrollableSvg, viewportEl)).toBe(true);

    const floatingHtml = renderToStaticMarkup(
      <UnifiedInteractiveCanvasViewport
        ariaLabel="関係マップキャンバス"
        controlsPlacement="floating-bottom-right"
        overlay={<div data-testid="hud">上部HUD</div>}
      >
        <div>ノード</div>
      </UnifiedInteractiveCanvasViewport>,
    );
    expect(floatingHtml).toContain('data-canvas-overlay="true"');
    expect(floatingHtml).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasAuxHud}`);
    expect(floatingHtml).toContain('上部HUD');
  });

  it('U14-F02: contentBounds=null でも例外ゼロで安全描画し、自動フィットが再描画で手動カメラを上書きしない', () => {
    const nullBoundsHtml = renderToStaticMarkup(
      <UnifiedInteractiveCanvasViewport
        ariaLabel="空の図"
        contentBounds={null}
        autoFitKey="empty-mode"
      >
        <div>空</div>
      </UnifiedInteractiveCanvasViewport>,
    );
    expect(nullBoundsHtml).not.toContain('NaN');
    expect(nullBoundsHtml).toContain('translate3d(0px, 0px, 0) scale(1)');

    const src = readViewportSrc();
    expect(src).toContain('lastAppliedAutoFitKeyRef');
    expect(src).toContain('if (autoFitKey === undefined || autoFitKey === null)');
  });

  it('U14-F03: 入力欄・contentEditable でのキーボード操作を確実に無視し、Space blur 解放を備える', () => {
    const inputEl = createMockElement({ tagName: 'INPUT' });
    const textareaEl = createMockElement({ tagName: 'TEXTAREA' });
    const selectEl = createMockElement({ tagName: 'SELECT' });
    const editableDiv = createMockElement({ tagName: 'DIV', isContentEditable: true });

    for (const el of [inputEl, textareaEl, selectEl, editableDiv]) {
      expect(isEditableKeyboardTarget(el)).toBe(true);
      expect(evaluateCanvasKeyboardAction(' ', el)).toEqual({ type: 'none' });
      expect(evaluateCanvasKeyboardAction('f', el)).toEqual({ type: 'none' });
      expect(evaluateCanvasKeyboardAction('ArrowLeft', el)).toEqual({ type: 'none' });
    }

    const src = readViewportSrc();
    expect(src).toContain('onBlur');
    expect(src).toContain('button,input,select,textarea,a');
  });

  it('U14-F04: ゼロ寸法ビューポート安全フォールバック定数と倍率クランプ（zoomCanvasCamera）を使用する', () => {
    const src = readViewportSrc();
    expect(src).toContain('INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_WIDTH_PX');
    expect(src).toContain('INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_HEIGHT_PX');
    expect(src).toContain('getBoundingClientRect');
    expect(src).toContain('CANVAS_MIN_ZOOM');
    expect(src).toContain('CANVAS_MAX_ZOOM');
  });

  it('U14-F05: 純粋 UI 部品規約（禁止 API・外部層参照・色/Z-Index 直書き・内部 ID 露出 0 件）を遵守する', () => {
    const code = stripComments(readViewportSrc());
    expect(code).not.toMatch(
      /from\s+['"][^'"]*(?:\/store\/|\/adapters\/|\/orchestrators\/|\/hooks\/)/,
    );
    expect(code).not.toMatch(
      /\b(?:window\.|document\.|localStorage|sessionStorage|Date\.now\s*\(|Math\.random\s*\(|fetch\s*\()/,
    );
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(code).not.toMatch(/\brgba?\(\s*\d+/);
    expect(code).not.toMatch(/(?<![A-Za-z0-9_-])z-(?:\[[^\]]+\]|10|20|30|40|50|60|70|80|90|100)\b/);
    expect(code).not.toMatch(/\bWORKSPACE_LAYER_Z_INDEX\.[A-Za-z0-9_]+\s*[+-]\s*\d+/);
    expect(code).not.toMatch(/\b(?:rounded-full|border-l-4)\b/);
    expect(code).not.toMatch(/\b(?:REQ-\d+|[DOBAU]-\d{2}|Phase\s*\d+|SSOT|Rev\.\d+)\b|本体/);
  });
});
