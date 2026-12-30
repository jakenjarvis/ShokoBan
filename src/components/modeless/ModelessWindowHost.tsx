import { Maximize2, X } from 'lucide-react';
import type React from 'react';
import {
  MODELESS_PLACEMENT_CATALOG,
  WORKSPACE_LAYER_Z_INDEX,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiButton, UiIconButton } from '../primitives';
import { UnifiedModelessWindowFrame } from '../pure/UnifiedModelessWindowFrame';
import { useModelessWindows } from './ModelessWindowContext';
import { ModelessWindowBody } from './ModelessWindowForms';

export const ModelessWindowHost: React.FC = () => {
  const {
    isCanvasHosted,
    activeSheetId,
    windows,
    payloads,
    maximizedBounds,
    focusWindow,
    moveWindow,
    resizeWindow,
    setWindowPlacement,
    resizeDockWindow,
    toggleMinimizeWindow,
    toggleMaximizeWindow,
    closeWindow,
  } = useModelessWindows();

  if (windows.length === 0) {
    return null;
  }

  const viewportOrDockedWindows = windows.filter((win) => {
    if (win.minimized) return false;
    const effectivePlacement = win.placement ?? (isCanvasHosted ? 'canvas' : 'viewport');
    if (effectivePlacement === 'canvas' && !win.maximized) {
      // Canvas-placed windows are rendered inside NodeGraphView only when their originSheetId matches activeSheetId.
      // Never leak another sheet's canvas window into the viewport host.
      return false;
    }
    if (
      win.maximized &&
      win.originSheetId &&
      activeSheetId &&
      win.originSheetId !== activeSheetId
    ) {
      return false;
    }
    return true;
  });

  const minimizedWindows = windows.filter((w) => {
    if (!w.minimized) return false;
    if (w.placement === 'canvas' && w.originSheetId && w.originSheetId !== activeSheetId) {
      return false;
    }
    return true;
  });

  return (
    <>
      {viewportOrDockedWindows.length > 0 ? (
        <div
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel }}
          className="pointer-events-none fixed inset-0"
        >
          {viewportOrDockedWindows.map((win) => {
            const payload = payloads[win.id];
            const effectiveZIndex = WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel + (win.zIndex % 3);
            return (
              <div key={win.id} className="pointer-events-auto">
                <UnifiedModelessWindowFrame
                  instance={win}
                  maximizedBounds={maximizedBounds}
                  effectiveZIndex={effectiveZIndex}
                  placementOptions={MODELESS_PLACEMENT_CATALOG}
                  canPlaceOnCanvas={isCanvasHosted}
                  subtitle={payload?.originNodeLabel ?? null}
                  onFocus={focusWindow}
                  onMove={moveWindow}
                  onResize={resizeWindow}
                  onChangePlacement={setWindowPlacement}
                  onResizeDock={resizeDockWindow}
                  onToggleMinimize={toggleMinimizeWindow}
                  onToggleMaximize={toggleMaximizeWindow}
                  onClose={closeWindow}
                >
                  <ModelessWindowBody
                    instance={win}
                    payload={payload}
                    onClose={() => closeWindow(win.id)}
                  />
                </UnifiedModelessWindowFrame>
              </div>
            );
          })}
        </div>
      ) : null}

      {minimizedWindows.length > 0 ? (
        <div
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel }}
          className="pointer-events-auto fixed bottom-14 right-3 flex max-w-[calc(100vw-24px)] flex-wrap justify-end gap-2"
        >
          {minimizedWindows.map((win) => (
            <div
              key={win.id}
              className="flex items-center overflow-hidden rounded-md border border-slate-300 bg-white/95 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
            >
              <UiButton
                variant="ghost"
                size="sm"
                leadingIcon={<Maximize2 className="h-3.5 w-3.5 text-slate-500" />}
                onClick={() => toggleMinimizeWindow(win.id)}
                title={win.title}
                className="rounded-none"
              >
                <span className="max-w-[160px] truncate">{win.title}</span>
              </UiButton>
              <div className="border-l border-slate-200 dark:border-slate-800">
                <UiIconButton
                  variant="ghost"
                  size="sm"
                  icon={<X className="h-3.5 w-3.5" />}
                  ariaLabel={`${win.title}を閉じる`}
                  title={`${win.title}を閉じる`}
                  onClick={() => closeWindow(win.id)}
                  className="rounded-none"
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
};
