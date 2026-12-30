/**
 * 純粋基礎 UI 部品: UiSurfaceCard & UiListRow
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import type { JSX } from 'react';
import type {
  UiListRowProps,
  UiSurfaceCardPadding,
  UiSurfaceCardProps,
} from './uiSurfaceCard.contract';

const PADDING_CLASS_MAP: Readonly<Record<UiSurfaceCardPadding, string>> = {
  none: 'p-0',
  sm: 'p-2.5',
  md: 'p-3.5',
};

export function UiSurfaceCard({
  children,
  padding,
  selected = false,
  highlighted = false,
  dimmed = false,
  interactive = false,
  onClick,
  onDoubleClick,
  testId,
  className,
}: UiSurfaceCardProps): JSX.Element {
  const isClickable = interactive || typeof onClick === 'function';
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: container card may hold nested interactive buttons while also supporting card-level selection
    <div
      data-testid={testId}
      tabIndex={isClickable ? 0 : undefined}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onKeyDown={
        isClickable && onClick
          ? (event) => {
              if (
                event.target === event.currentTarget &&
                (event.key === 'Enter' || event.key === ' ')
              ) {
                event.preventDefault();
                event.currentTarget.click();
              }
            }
          : undefined
      }
      className={[
        'min-w-0 overflow-hidden rounded-lg border bg-white transition-colors dark:bg-slate-900',
        PADDING_CLASS_MAP[padding],
        selected
          ? 'border-brand ring-2 ring-brand/25 dark:border-indigo-400 dark:ring-indigo-400/30'
          : highlighted
            ? 'border-indigo-400 bg-indigo-50/40 dark:border-indigo-500 dark:bg-indigo-950/30'
            : 'border-slate-200 dark:border-slate-700',
        dimmed ? 'opacity-45' : '',
        interactive ? 'cursor-pointer hover:border-slate-300 dark:hover:border-slate-600' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}

export function UiListRow({
  leadingSlot,
  contentSlot,
  trailingSlot,
  selected = false,
  interactive = false,
  onClick,
  onDoubleClick,
  testId,
  className,
}: UiListRowProps): JSX.Element {
  const isClickable = interactive || typeof onClick === 'function';
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: list row supports optional trailing action buttons alongside row-level selection
    <div
      data-testid={testId}
      tabIndex={isClickable ? 0 : undefined}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onKeyDown={
        isClickable && onClick
          ? (event) => {
              if (
                event.target === event.currentTarget &&
                (event.key === 'Enter' || event.key === ' ')
              ) {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={[
        'flex min-h-[44px] min-w-0 items-center gap-2.5 overflow-hidden rounded-md border px-2.5 py-2 transition-colors',
        selected
          ? 'border-brand bg-indigo-50/60 dark:border-indigo-400 dark:bg-indigo-950/40'
          : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900',
        interactive ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/80' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {leadingSlot ? <div className="shrink-0">{leadingSlot}</div> : null}
      <div className="min-w-0 flex-1 overflow-hidden [overflow-wrap:anywhere]">{contentSlot}</div>
      {trailingSlot ? <div className="shrink-0">{trailingSlot}</div> : null}
    </div>
  );
}
