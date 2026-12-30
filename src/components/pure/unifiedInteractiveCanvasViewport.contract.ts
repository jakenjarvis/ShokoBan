/**
 * IF契約 U-14: UnifiedInteractiveCanvasViewport (Rev.2)
 * 参照IF定義書: docs/interfaces/U14-unified-interactive-canvas-viewport.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-163, REQ-164, REQ-165, REQ-181, REQ-182, REQ-186
 *
 * 全グラフィカルキャンバスシート（`relation-map`・`timeline-swimlane`・`timeline-vertical`・
 * `actor-org-chart`・`actor-sociogram`・`actor-ego-network`）で共通利用する純粋操作ビューポート契約。
 * - Rev.2 (CHANGE-v2.5):
 *   1. 外側ページ縦スクロールの完全廃止に伴い、`controlsPlacement="top-bar"` 常設説明帯および
 *      ホイールモード切替セレクトを廃止し、全キャンバスシートで **右下フローティングミニ操作群
 *      （ズーム −/100%/＋・全体表示・手のひら・`UiHelpPopover` `?`）** へ完全統一。
 *   2. 内部ボタンをすべて `UiIconButton` / `UiButton`（U-17）・`UiHelpPopover`（U-25）へ統一。
 *   3. `Alt+ホイール` によるページスクロール制限は採用しない（ホイールはキャンバス拡大縮小・Shift+ホイールは水平移動に専念）。
 */
import type { ReactNode } from 'react';
import type {
  CanvasCameraState,
  CanvasContentBounds,
  CanvasFitBoundsInsets,
  InteractiveCanvasWheelBehavior,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { UiHelpPopoverItem } from '../primitives/uiFeedbackPrimitives.contract';

export type InteractiveCanvasPanSurfaceMode = 'anywhere' | 'background-only';

/** REQ-186: 上部常設 top-bar を廃止し右下フローティングミニ操作群へ一元化 */
export type InteractiveCanvasControlsPlacement = 'floating-bottom-right';

export const INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_WIDTH_PX = 960 as const;
export const INTERACTIVE_CANVAS_FALLBACK_VIEWPORT_HEIGHT_PX = 520 as const;
export const INTERACTIVE_CANVAS_DOT_GRID_BASE_STEP_PX = 24 as const;
export const INTERACTIVE_CANVAS_DOT_GRID_MIN_STEP_PX = 12 as const;

export interface UnifiedInteractiveCanvasViewportProps {
  readonly children: ReactNode;
  readonly overlay?: ReactNode;
  readonly ariaLabel: string;
  readonly viewportTestId?: string;
  readonly panSurfaceMode?: InteractiveCanvasPanSurfaceMode;
  readonly camera?: CanvasCameraState;
  readonly defaultCamera?: CanvasCameraState;
  readonly onCameraChange?: (next: CanvasCameraState) => void;
  readonly contentBounds?: CanvasContentBounds | null;
  readonly fitInsets?: CanvasFitBoundsInsets;
  readonly fitMinScale?: number;
  readonly fitMaxScale?: number;
  readonly fitPaddingPx?: number;
  readonly autoFitKey?: string | number | null;
  /**
   * 既存呼出元・既存テスト互換のため任意 Props として受理維持（未指定時既定 `'zoom'`）。
   * Rev.2 では UI 上のホイール切替 `<select>` および `top-bar` 説明帯を一切描画しない。
   */
  readonly defaultWheelBehavior?: InteractiveCanvasWheelBehavior;
  readonly wheelBehavior?: InteractiveCanvasWheelBehavior;
  readonly onWheelBehaviorChange?: (next: InteractiveCanvasWheelBehavior) => void;
  readonly showResetOriginButton?: boolean;
  readonly controlsPlacement?: InteractiveCanvasControlsPlacement;
  /** 右下 `?` ヘルプポップオーバーへ表示する操作ヒント項目（未指定時は標準キャンバス操作ヒント） */
  readonly helpItems?: readonly UiHelpPopoverItem[];
  readonly fullBleed?: boolean;
  readonly showDotGrid?: boolean;
  readonly onBackgroundClick?: () => void;
  readonly className?: string;
}
