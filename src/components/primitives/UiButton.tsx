/**
 * 純粋基礎 UI 部品: UiButton & UiIconButton
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import type { JSX } from 'react';
import type {
  UiButtonProps,
  UiButtonSize,
  UiButtonVariant,
  UiIconButtonProps,
} from './uiButton.contract';

const VARIANT_CLASS_MAP: Readonly<Record<UiButtonVariant, string>> = {
  primary:
    'border border-brand bg-brand text-white hover:bg-brand-hover dark:border-indigo-500 dark:bg-indigo-600 dark:hover:bg-indigo-500',
  secondary:
    'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800',
  ghost:
    'border border-transparent bg-transparent text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
  danger:
    'border border-rose-600 bg-rose-600 text-white hover:bg-rose-700 dark:border-rose-500 dark:bg-rose-600 dark:hover:bg-rose-500',
  accent:
    'border border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200 dark:hover:bg-indigo-900/60',
};

const ACTIVE_CLASS =
  'ring-2 ring-brand/40 dark:ring-indigo-400/50 border-brand dark:border-indigo-400';

const BUTTON_SIZE_CLASS_MAP: Readonly<Record<UiButtonSize, string>> = {
  sm: 'min-h-[44px] px-2.5 py-1.5 text-xs gap-1.5',
  md: 'min-h-[44px] px-3.5 py-2 text-sm gap-2',
  lg: 'min-h-[44px] px-5 py-2.5 text-base gap-2',
};

const ICON_SIZE_CLASS_MAP: Readonly<Record<UiButtonSize, string>> = {
  sm: 'min-h-[44px] min-w-[44px] p-2 text-xs',
  md: 'min-h-[44px] min-w-[44px] p-2.5 text-sm',
  lg: 'min-h-[44px] min-w-[44px] p-3 text-base',
};

export function UiButton({
  variant,
  size,
  children,
  onClick,
  type = 'button',
  disabled = false,
  loading = false,
  active,
  fullWidth = false,
  leadingIcon,
  trailingIcon,
  ariaLabel,
  ariaExpanded,
  ariaHaspopup,
  ariaControls,
  title,
  testId,
  className,
}: UiButtonProps): JSX.Element {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      onClick={isDisabled ? undefined : onClick}
      disabled={isDisabled}
      aria-label={ariaLabel}
      aria-busy={loading ? true : undefined}
      aria-pressed={typeof active === 'boolean' ? active : undefined}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      aria-controls={ariaControls}
      title={title}
      data-testid={testId}
      className={[
        'inline-flex items-center justify-center rounded-md font-medium whitespace-nowrap transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:focus-visible:ring-indigo-400',
        'disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT_CLASS_MAP[variant],
        BUTTON_SIZE_CLASS_MAP[size],
        active ? ACTIVE_CLASS : '',
        fullWidth ? 'w-full' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {leadingIcon ? (
        <span className="inline-flex shrink-0 items-center">{leadingIcon}</span>
      ) : null}
      <span className="min-w-0 truncate">{children}</span>
      {trailingIcon ? (
        <span className="inline-flex shrink-0 items-center">{trailingIcon}</span>
      ) : null}
    </button>
  );
}

export function UiIconButton({
  variant,
  size,
  icon,
  ariaLabel,
  onClick,
  type = 'button',
  disabled = false,
  loading = false,
  active,
  badgeCount,
  ariaExpanded,
  ariaHaspopup,
  ariaControls,
  title,
  testId,
  className,
}: UiIconButtonProps): JSX.Element {
  const isDisabled = disabled || loading;
  const showBadge = typeof badgeCount === 'number' && Number.isFinite(badgeCount) && badgeCount > 0;
  const resolvedAriaLabel = showBadge ? `${ariaLabel} ${badgeCount}` : ariaLabel;

  return (
    <button
      type={type}
      onClick={isDisabled ? undefined : onClick}
      disabled={isDisabled}
      aria-label={resolvedAriaLabel}
      aria-busy={loading ? true : undefined}
      aria-pressed={typeof active === 'boolean' ? active : undefined}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      aria-controls={ariaControls}
      title={title ?? ariaLabel}
      data-testid={testId}
      className={[
        'relative inline-flex shrink-0 items-center justify-center rounded-md font-medium transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:focus-visible:ring-indigo-400',
        'disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT_CLASS_MAP[variant],
        ICON_SIZE_CLASS_MAP[size],
        active ? ACTIVE_CLASS : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="inline-flex items-center justify-center">{icon}</span>
      {showBadge ? (
        <span
          data-ui-badge-count="true"
          aria-hidden="true"
          className="absolute right-0.5 top-0.5 inline-flex min-w-[18px] items-center justify-center rounded bg-brand px-1 py-0.5 text-[10px] font-semibold leading-none text-white dark:bg-indigo-500"
        >
          {badgeCount}
        </span>
      ) : null}
    </button>
  );
}
