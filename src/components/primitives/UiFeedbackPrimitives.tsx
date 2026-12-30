/**
 * 純粋基礎 UI 部品: UiFeedbackPrimitives (UiNoticeBanner / UiEmptyState / UiHelpPopover)
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import { AlertCircle, AlertTriangle, CheckCircle2, HelpCircle, Info, X } from 'lucide-react';
import { type JSX, type ReactNode, useState } from 'react';
import { UiButton, UiIconButton } from './UiButton';
import { UiPopoverPanel } from './UiDropdownMenu';
import type {
  UiEmptyStateProps,
  UiHelpPopoverProps,
  UiNoticeBannerProps,
} from './uiFeedbackPrimitives.contract';
import type { UiGlobalMessageTone } from './uiGlobalMessageDock.contract';

const BANNER_TONE_CLASS_MAP: Readonly<Record<UiGlobalMessageTone, string>> = {
  info: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100',
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100',
  warn: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100',
  error:
    'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-100',
};

function renderToneIcon(tone: UiGlobalMessageTone): ReactNode {
  switch (tone) {
    case 'success':
      return (
        <CheckCircle2
          className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
      );
    case 'warn':
      return (
        <AlertTriangle
          className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden="true"
        />
      );
    case 'error':
      return (
        <AlertCircle
          className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
          aria-hidden="true"
        />
      );
    default:
      return (
        <Info className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
      );
  }
}

export function UiNoticeBanner({
  tone,
  title,
  message,
  actionLabel,
  onAction,
  onDismiss,
  testId,
  className,
}: UiNoticeBannerProps): JSX.Element {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid={testId}
      className={[
        'flex min-h-[44px] items-start justify-between gap-2.5 rounded-md border px-3 py-2 text-xs',
        BANNER_TONE_CLASS_MAP[tone],
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2 pt-1">
        {renderToneIcon(tone)}
        <div className="min-w-0 flex-1">
          {title ? <p className="font-semibold [overflow-wrap:anywhere]">{title}</p> : null}
          <p className="leading-relaxed [overflow-wrap:anywhere]">{message}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {actionLabel && onAction ? (
          <UiButton variant="secondary" size="sm" onClick={onAction}>
            {actionLabel}
          </UiButton>
        ) : null}
        {onDismiss ? (
          <UiIconButton
            variant="ghost"
            size="sm"
            icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
            ariaLabel="通知を閉じる"
            onClick={onDismiss}
          />
        ) : null}
      </div>
    </div>
  );
}

export function UiEmptyState({
  title,
  description,
  icon,
  actions,
  testId,
  className,
}: UiEmptyStateProps): JSX.Element {
  return (
    <div
      data-testid={testId}
      className={[
        'flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center',
        'dark:border-slate-700 dark:bg-slate-900/50',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {icon ? (
        <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-md bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {icon}
        </div>
      ) : null}
      <h3 className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100">
        {title}
      </h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600 [overflow-wrap:anywhere] dark:text-slate-400">
        {description}
      </p>
      {actions.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {actions.map((action) => (
            <UiButton
              key={action.label}
              variant={action.primary ? 'primary' : 'secondary'}
              size="sm"
              onClick={action.onClick}
            >
              {action.label}
            </UiButton>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function UiHelpPopover({
  ariaLabel,
  title,
  items,
  placement,
  layer,
  testId,
}: UiHelpPopoverProps): JSX.Element {
  const [open, setOpen] = useState(false);

  return (
    <div data-ui-help-popover="true" className="inline-flex">
      <UiPopoverPanel
        open={open}
        onOpenChange={setOpen}
        panelTitle={title}
        placement={placement}
        layer={layer}
        panelWidthClassName="w-72"
        panelTestId={testId ? `${testId}-panel` : undefined}
        trigger={
          <UiIconButton
            variant="ghost"
            size="sm"
            icon={<HelpCircle className="h-4 w-4" aria-hidden="true" />}
            ariaLabel={ariaLabel}
            ariaExpanded={open}
            ariaHaspopup="dialog"
            active={open}
            testId={testId}
            onClick={() => setOpen((prev) => !prev)}
          />
        }
      >
        <dl className="space-y-2 text-xs">
          {items.map((item) => (
            <div
              key={`${item.shortcutOrGesture}-${item.description}`}
              className="flex items-start justify-between gap-2 border-b border-slate-100 pb-1.5 last:border-b-0 last:pb-0 dark:border-slate-800"
            >
              <dt className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                {item.shortcutOrGesture}
              </dt>
              <dd className="min-w-0 flex-1 text-right text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">
                {item.description}
              </dd>
            </div>
          ))}
        </dl>
      </UiPopoverPanel>
    </div>
  );
}
