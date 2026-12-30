/**
 * 純粋基礎 UI 部品: UiSegmentedTabs
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import type { JSX, KeyboardEvent } from 'react';
import type { UiSegmentedTabOption, UiSegmentedTabsProps } from './uiSegmentedTabs.contract';

export function resolveNextSegmentedTabValue<T extends string>(
  options: readonly UiSegmentedTabOption<T>[],
  currentValue: T,
  key: 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End',
): T | null {
  const enabled = options.filter((opt) => !opt.disabled);
  if (enabled.length === 0) {
    return null;
  }
  if (key === 'Home') {
    return enabled[0]!.value;
  }
  if (key === 'End') {
    return enabled[enabled.length - 1]!.value;
  }
  const currentIdx = enabled.findIndex((opt) => opt.value === currentValue);
  if (currentIdx === -1) {
    return enabled[0]!.value;
  }
  const delta = key === 'ArrowRight' ? 1 : -1;
  const nextIdx = (currentIdx + delta + enabled.length) % enabled.length;
  return enabled[nextIdx]!.value;
}

export function UiSegmentedTabs<T extends string = string>({
  ariaLabel,
  options,
  value,
  onChange,
  appearance,
  testId,
  className,
}: UiSegmentedTabsProps<T>): JSX.Element {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (
      event.key === 'ArrowRight' ||
      event.key === 'ArrowLeft' ||
      event.key === 'Home' ||
      event.key === 'End'
    ) {
      const next = resolveNextSegmentedTabValue(options, value, event.key);
      if (next !== null && next !== value) {
        event.preventDefault();
        onChange(next);
      }
    }
  };

  const containerClass =
    appearance === 'underline'
      ? 'inline-flex items-stretch border-b border-slate-200 dark:border-slate-700'
      : 'inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      data-testid={testId}
      onKeyDown={handleKeyDown}
      className={[containerClass, className ?? ''].filter(Boolean).join(' ')}
    >
      {options.map((opt) => {
        const isSelected = opt.value === value;
        const tabClass =
          appearance === 'underline'
            ? [
                'inline-flex min-h-[44px] items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
                'disabled:cursor-not-allowed disabled:opacity-45',
                isSelected
                  ? 'border-brand text-brand dark:border-indigo-400 dark:text-indigo-300'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
              ].join(' ')
            : [
                'inline-flex min-h-[44px] items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
                'disabled:cursor-not-allowed disabled:opacity-45',
                isSelected
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
              ].join(' ');

        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isSelected}
            disabled={opt.disabled}
            title={opt.title ?? opt.label}
            onClick={() => {
              if (!opt.disabled && opt.value !== value) {
                onChange(opt.value);
              }
            }}
            className={tabClass}
          >
            {opt.icon ? (
              <span className="inline-flex shrink-0 items-center">{opt.icon}</span>
            ) : null}
            <span>{opt.label}</span>
            {typeof opt.count === 'number' ? (
              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[11px] font-mono leading-none text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                {opt.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
