/**
 * 純粋基礎 UI 部品: UiModalDialog & UiDrawerPanel
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import { X } from 'lucide-react';
import { type JSX, type KeyboardEvent, useId } from 'react';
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

  if (!open) {
    return null;
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: modal backdrop handles Escape bubbling and outside-click dismissal
    <div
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

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>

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
  title,
  subtitle,
  onClose,
  headerActions,
  widthPx = 420,
  children,
  footer,
  testId,
  className,
}: UiDrawerPanelProps): JSX.Element | null {
  const titleId = useId();

  if (!open) {
    return null;
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
  };

  const safeWidthPx = Math.max(260, Math.min(720, Math.round(widthPx)));

  return (
    <aside
      aria-labelledby={titleId}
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

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3.5">{children}</div>

      {footer ? (
        <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
          {footer}
        </div>
      ) : null}
    </aside>
  );
}
