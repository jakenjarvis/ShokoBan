/**
 * 純粋 UI 部品 U-11: UnifiedModelessWindowFrame (Rev.4)
 * 参照IF定義書: docs/interfaces/U11-unified-modeless-window-frame.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import { LayoutPanelLeft, Maximize2, Minimize2, Minus, Square, X } from 'lucide-react';
import type React from 'react';
import { useRef } from 'react';
import { UiDropdownMenu, UiIconButton } from '../primitives';
import type { UnifiedModelessWindowFrameProps } from './unifiedModelessWindowFrame.contract';

export function UnifiedModelessWindowFrame({
  instance,
  maximizedBounds,
  effectiveZIndex,
  placementOptions,
  canPlaceOnCanvas,
  canvasScale = 1,
  subtitle,
  children,
  onFocus,
  onMove,
  onResize,
  onChangePlacement,
  onResizeDock,
  onToggleMinimize,
  onToggleMaximize,
  onClose,
}: UnifiedModelessWindowFrameProps): React.ReactElement {
  const dragOriginRef = useRef<{
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const resizeOriginRef = useRef<{
    startClientX: number;
    startClientY: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);

  const placement = instance.placement ?? 'viewport';
  const isCanvas = placement === 'canvas' && !instance.maximized;
  const isDocked =
    !instance.maximized &&
    (placement === 'dock-left' || placement === 'dock-right' || placement === 'dock-bottom');

  const safeScale = canvasScale > 0 ? canvasScale : 1;

  const frameStyle: React.CSSProperties = instance.maximized
    ? {
        position: 'fixed',
        left: maximizedBounds.x,
        top: maximizedBounds.y,
        width: maximizedBounds.width,
        height: instance.minimized ? 'auto' : maximizedBounds.height,
        zIndex: effectiveZIndex,
      }
    : isCanvas
      ? {
          position: 'absolute',
          left: instance.bounds.x,
          top: instance.bounds.y,
          width: instance.bounds.width,
          height: instance.minimized ? 'auto' : instance.bounds.height,
          zIndex: effectiveZIndex,
        }
      : placement === 'dock-left'
        ? {
            position: 'fixed',
            left: maximizedBounds.x,
            top: maximizedBounds.y,
            width: instance.dockSizePx ?? 360,
            height: instance.minimized ? 'auto' : maximizedBounds.height,
            zIndex: effectiveZIndex,
          }
        : placement === 'dock-right'
          ? {
              position: 'fixed',
              left: maximizedBounds.x + maximizedBounds.width - (instance.dockSizePx ?? 360),
              top: maximizedBounds.y,
              width: instance.dockSizePx ?? 360,
              height: instance.minimized ? 'auto' : maximizedBounds.height,
              zIndex: effectiveZIndex,
            }
          : placement === 'dock-bottom'
            ? {
                position: 'fixed',
                left: maximizedBounds.x,
                top: maximizedBounds.y + maximizedBounds.height - (instance.dockSizePx ?? 280),
                width: maximizedBounds.width,
                height: instance.minimized ? 'auto' : (instance.dockSizePx ?? 280),
                zIndex: effectiveZIndex,
              }
            : {
                position: 'fixed',
                left: instance.bounds.x,
                top: instance.bounds.y,
                width: instance.bounds.width,
                height: instance.minimized ? 'auto' : instance.bounds.height,
                zIndex: effectiveZIndex,
              };

  const handleHeaderPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (instance.maximized || isDocked) return;
    if ((event.target as HTMLElement).closest('button,select,[role="menu"]')) return;
    onFocus(instance.id);
    dragOriginRef.current = {
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: instance.bounds.x,
      startY: instance.bounds.y,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleHeaderPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const origin = dragOriginRef.current;
    if (!origin) return;
    const dx = (event.clientX - origin.startClientX) / (isCanvas ? safeScale : 1);
    const dy = (event.clientY - origin.startClientY) / (isCanvas ? safeScale : 1);
    onMove(instance.id, Math.round(origin.startX + dx), Math.round(origin.startY + dy));
  };

  const handleHeaderPointerUp = (): void => {
    dragOriginRef.current = null;
  };

  const handleResizePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.stopPropagation();
    onFocus(instance.id);
    resizeOriginRef.current = {
      startClientX: event.clientX,
      startClientY: event.clientY,
      startWidth: instance.bounds.width,
      startHeight: instance.bounds.height,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleResizePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const origin = resizeOriginRef.current;
    if (!origin) return;
    const dx = (event.clientX - origin.startClientX) / (isCanvas ? safeScale : 1);
    const dy = (event.clientY - origin.startClientY) / (isCanvas ? safeScale : 1);
    if (isDocked && onResizeDock) {
      const nextDock =
        placement === 'dock-bottom'
          ? Math.max(180, Math.round((instance.dockSizePx ?? 280) - dy))
          : Math.max(
              260,
              Math.round((instance.dockSizePx ?? 360) + (placement === 'dock-left' ? dx : -dx)),
            );
      onResizeDock(instance.id, nextDock);
      return;
    }
    onResize(
      instance.id,
      Math.max(280, Math.round(origin.startWidth + dx)),
      Math.max(180, Math.round(origin.startHeight + dy)),
    );
  };

  const handleResizePointerUp = (): void => {
    resizeOriginRef.current = null;
  };

  const currentPlacementLabel =
    placementOptions.find((opt) => opt.value === placement)?.shortLabel ??
    placementOptions.find((opt) => opt.value === placement)?.label ??
    '配置';

  const placementMenuItems = placementOptions.map((option) => ({
    id: option.value,
    label: option.label,
    description: option.description,
    checked: option.value === placement,
    disabled: option.value === 'canvas' && !canPlaceOnCanvas,
    onSelect: () => onChangePlacement(instance.id, option.value),
  }));

  const handleFrameKeyDown = (event: React.KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.stopPropagation();
      onClose(instance.id);
    }
  };

  return (
    <section
      aria-label={instance.title}
      data-modeless-window="true"
      tabIndex={-1}
      style={frameStyle}
      onMouseDown={() => onFocus(instance.id)}
      onKeyDown={handleFrameKeyDown}
      className="flex flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xl outline-none dark:border-slate-600 dark:bg-slate-900"
    >
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        className="flex cursor-move items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
      >
        <div className="min-w-0 flex-1 overflow-hidden">
          <h3
            title={instance.title}
            className="truncate text-xs font-bold text-slate-900 dark:text-slate-100"
          >
            {instance.title}
          </h3>
          {subtitle ? (
            <p title={subtitle} className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <UiDropdownMenu
            triggerLabel={currentPlacementLabel}
            triggerAriaLabel="ウィンドウ配置"
            triggerVariant="secondary"
            triggerSize="sm"
            triggerIcon={<LayoutPanelLeft className="h-3.5 w-3.5" aria-hidden="true" />}
            items={placementMenuItems}
            placement="bottom-end"
            layer="foreground"
            menuWidthClassName="w-56"
          />

          <UiIconButton
            variant="ghost"
            size="sm"
            icon={
              instance.minimized ? (
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
            ariaLabel={instance.minimized ? '展開する' : '最小化'}
            onClick={() => onToggleMinimize(instance.id)}
          />

          <UiIconButton
            variant="ghost"
            size="sm"
            icon={
              instance.maximized ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
            ariaLabel={instance.maximized ? '元のサイズに戻す' : '最大化'}
            onClick={() => onToggleMaximize(instance.id)}
          />

          <UiIconButton
            variant="ghost"
            size="sm"
            icon={<X className="h-4 w-4" aria-hidden="true" />}
            ariaLabel="閉じる"
            onClick={() => onClose(instance.id)}
          />
        </div>
      </div>

      <div
        aria-hidden={instance.minimized}
        className={
          instance.minimized
            ? 'hidden'
            : '@container min-h-0 flex-1 overflow-y-auto overscroll-contain p-3'
        }
      >
        {children}
      </div>

      {!(instance.minimized || instance.maximized) ? (
        <div
          aria-hidden="true"
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className="h-2 w-full cursor-nwse-resize bg-transparent"
        />
      ) : null}
    </section>
  );
}
