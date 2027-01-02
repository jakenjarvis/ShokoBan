/**
 * 純粋基礎 UI 部品: UiModalDialog & UiDrawerPanel
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import { X } from 'lucide-react';
import { type JSX, type KeyboardEvent, type RefObject, useEffect, useId, useRef } from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiIconButton } from './UiButton';
import type {
  UiDrawerPanelProps,
  UiDrawerSide,
  UiModalDialogProps,
  UiModalSize,
} from './uiOverlayContainers.contract';

const MODAL_SIZE_CLASS_MAP: Readonly<Record<UiModalSize, string>> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
};

const DRAWER_POSITION_CLASS_MAP: Readonly<Record<UiDrawerSide, string>> = {
  left: 'inset-y-0 left-0 border-r',
  right: 'inset-y-0 right-0 border-l',
  bottom: 'inset-x-0 bottom-0 border-t max-h-[65dvh]',
};

const FOREGROUND_DRAWER_POSITION_CLASS_MAP: Readonly<Record<UiDrawerSide, string>> = {
  left: 'inset-y-0 left-0 border-r',
  right: 'inset-y-0 right-0 border-l',
  bottom: 'inset-x-0 bottom-0 border-t max-h-[80dvh]',
};

function useOwnerDocumentEscape(
  active: boolean,
  containerRef: RefObject<HTMLDivElement | null>,
  onClose: () => void,
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) {
      return;
    }
    const ownerDoc = containerRef.current?.ownerDocument ?? null;
    if (!ownerDoc) {
      return;
    }
    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    ownerDoc.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      ownerDoc.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [active, containerRef]);
}

export function UiModalDialog({
  open,
  title,
  subtitle,
  size,
  onClose,
  closeOnBackdropClick = true,
  children,
  footer,
  testId,
}: UiModalDialogProps): JSX.Element | null {
  const titleId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  useOwnerDocumentEscape(open, containerRef, onClose);

  if (!open) {
    return null;
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: modal backdrop handles Escape bubbling and outside-click dismissal
    <div
      ref={containerRef}
      style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundModal }}
      onKeyDown={handleKeyDown}
      onClick={(event) => {
        if (closeOnBackdropClick && event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testId}
        className={[
          'flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl',
          'dark:border-slate-700 dark:bg-slate-900',
          MODAL_SIZE_CLASS_MAP[size],
        ].join(' ')}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-base font-semibold text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100"
            >
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-0.5 text-xs text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">
                {subtitle}
              </p>
            ) : null}
          </div>
          <UiIconButton
            variant="ghost"
            size="sm"
            icon={<X className="h-4 w-4" aria-hidden="true" />}
            ariaLabel={`${title}を閉じる`}
            onClick={onClose}
          />
        </div>

        <div
          data-overlay-scroll-container="true"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
        >
          {children}
        </div>

        {footer ? (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function UiDrawerPanel({
  open,
  side,
  layer,
  title,
  subtitle,
  onClose,
  closeOnBackdropClick = true,
  headerActions,
  widthPx = 420,
  children,
  footer,
  testId,
  className,
}: UiDrawerPanelProps): JSX.Element | null {
  const titleId = useId();
  const foregroundRef = useRef<HTMLDivElement | null>(null);
  useOwnerDocumentEscape(open && layer === 'foreground', foregroundRef, onClose);

  if (!open) {
    return null;
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  const safeWidthPx = Math.max(260, Math.min(720, Math.round(widthPx)));

  const drawerInner = (
    <>
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          <h2
            id={titleId}
            className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100"
          >
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">
              {subtitle}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {headerActions}
          <UiIconButton
            variant="ghost"
            size="sm"
            icon={<X className="h-4 w-4" aria-hidden="true" />}
            ariaLabel={`${title}を閉じる`}
            onClick={onClose}
          />
        </div>
      </div>

      <div
        data-overlay-scroll-container="true"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3.5"
      >
        {children}
      </div>

      {footer ? (
        <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
          {footer}
        </div>
      ) : null}
    </>
  );

  if (layer === 'foreground') {
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: foreground drawer wrapper handles Escape bubbling and outside-click dismissal
      <div
        ref={foregroundRef}
        style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover }}
        onKeyDown={handleKeyDown}
        className={['fixed inset-0', className ?? ''].filter(Boolean).join(' ')}
      >
        <div
          aria-hidden="true"
          data-drawer-backdrop="true"
          className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
          onClick={() => {
            if (closeOnBackdropClick) {
              onClose();
            }
          }}
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          data-drawer-layer="foreground"
          data-testid={testId}
          style={side !== 'bottom' ? { width: `min(100vw, ${safeWidthPx}px)` } : undefined}
          className={[
            'fixed flex flex-col overflow-hidden border-slate-200 bg-white shadow-2xl',
            'dark:border-slate-700 dark:bg-slate-900',
            FOREGROUND_DRAWER_POSITION_CLASS_MAP[side],
          ].join(' ')}
        >
          {drawerInner}
        </aside>
      </div>
    );
  }

  return (
    <aside
      aria-labelledby={titleId}
      data-drawer-layer="middle"
      data-testid={testId}
      onKeyDown={handleKeyDown}
      style={{
        zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel,
        ...(side !== 'bottom' ? { width: `min(100vw, ${safeWidthPx}px)` } : {}),
      }}
      className={[
        'absolute flex flex-col overflow-hidden border-slate-200 bg-white shadow-xl',
        'dark:border-slate-700 dark:bg-slate-900',
        DRAWER_POSITION_CLASS_MAP[side],
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {drawerInner}
    </aside>
  );
}
