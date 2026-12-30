import type React from 'react';
import {
  MODELESS_PLACEMENT_CATALOG,
  type ModelessWindowBounds,
  type ModelessWindowInstance,
  UNIFIED_SHELL_LAYOUT,
  WORKSPACE_LAYER_Z_INDEX,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UnifiedModelessWindowFrame } from '../pure/UnifiedModelessWindowFrame';

export interface ModelessWindowFrameProps {
  readonly instance: ModelessWindowInstance;
  readonly mode?: 'canvas' | 'viewport';
  readonly canvasScale?: number;
  readonly originLabel?: string;
  readonly isTopmostMobile?: boolean;
  readonly renderDesktop?: boolean;
  readonly renderMobile?: boolean;
  readonly onFocus: () => void;
  readonly onMove: (nextX: number, nextY: number) => void;
  readonly onResize?: (nextWidth: number, nextHeight: number) => void;
  readonly onToggleMinimize: () => void;
  readonly onToggleMaximize: () => void;
  readonly onClose: () => void;
  readonly children: React.ReactNode;
}

const DEFAULT_MAXIMIZED_BOUNDS: ModelessWindowBounds = {
  x: 16,
  y: UNIFIED_SHELL_LAYOUT.headerHeightPx + 8,
  width: 960,
  height: 640,
};

export const ModelessWindowFrame: React.FC<ModelessWindowFrameProps> = ({
  instance,
  mode = 'viewport',
  canvasScale = 1,
  originLabel,
  onFocus,
  onMove,
  onResize,
  onToggleMinimize,
  onToggleMaximize,
  onClose,
  children,
}) => {
  const effectiveZIndex = WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel + (instance.zIndex % 3);

  return (
    <UnifiedModelessWindowFrame
      instance={{
        ...instance,
        placement: instance.placement ?? (mode === 'canvas' ? 'canvas' : 'viewport'),
      }}
      canvasScale={canvasScale}
      maximizedBounds={DEFAULT_MAXIMIZED_BOUNDS}
      effectiveZIndex={effectiveZIndex}
      placementOptions={MODELESS_PLACEMENT_CATALOG}
      canPlaceOnCanvas={mode === 'canvas'}
      subtitle={originLabel ?? null}
      onFocus={() => onFocus()}
      onMove={(_id, nextX, nextY) => onMove(nextX, nextY)}
      onResize={(_id, nextWidth, nextHeight) => onResize?.(nextWidth, nextHeight)}
      onChangePlacement={() => undefined}
      onResizeDock={() => undefined}
      onToggleMinimize={() => onToggleMinimize()}
      onToggleMaximize={() => onToggleMaximize()}
      onClose={() => onClose()}
    >
      {children}
    </UnifiedModelessWindowFrame>
  );
};
