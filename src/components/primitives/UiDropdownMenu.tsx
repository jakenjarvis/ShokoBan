/**
 * 純粋基礎 UI 部品: UiDropdownMenu & UiPopoverPanel
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import { Check, ChevronDown, X } from 'lucide-react';
import { type JSX, type KeyboardEvent, useState } from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiButton, UiIconButton } from './UiButton';
import type {
  UiDropdownMenuItem,
  UiDropdownMenuProps,
  UiPopoverLayer,
  UiPopoverPanelProps,
  UiPopoverPlacement,
} from './uiDropdownMenu.contract';

function resolveLayerZIndex(layer: UiPopoverLayer): number {
  return layer === 'foreground'
    ? WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover
    : WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover;
}

const PLACEMENT_CLASS_MAP: Readonly<Record<UiPopoverPlacement, string>> = {
  'bottom-start': 'top-full left-0 mt-1',
  'bottom-end': 'top-full right-0 mt-1',
  'top-start': 'bottom-full left-0 mb-1',
  'top-end': 'bottom-full right-0 mb-1',
};

export function UiDropdownMenu({
  triggerLabel,
  triggerAriaLabel,
  triggerVariant,
  triggerSize,
  triggerIcon,
  badgeCount,
  items,
  placement,
  layer,
  open,
  onOpenChange,
  closeOnSelect = true,
  disabled = false,
  menuWidthClassName = 'w-64',
  triggerTestId,
  menuTestId,
}: UiDropdownMenuProps): JSX.Element {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = typeof open === 'boolean';
  const isOpen = !disabled && (isControlled ? open : internalOpen);

  const setOpenState = (next: boolean): void => {
    if (!isControlled) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && isOpen) {
      event.stopPropagation();
      setOpenState(false);
    }
  };

  const zIndex = resolveLayerZIndex(layer);
  const showBadge = typeof badgeCount === 'number' && Number.isFinite(badgeCount) && badgeCount > 0;
  const trimmedTriggerLabel = triggerLabel.trim();
  const resolvedTriggerAriaLabel = (() => {
    if (!trimmedTriggerLabel) {
      return showBadge ? `${triggerAriaLabel} ${badgeCount}` : triggerAriaLabel;
    }
    if (showBadge) {
      return `${trimmedTriggerLabel} ${badgeCount} ${triggerAriaLabel}`;
    }
    if (!triggerAriaLabel.includes(trimmedTriggerLabel)) {
      return `${trimmedTriggerLabel} ${triggerAriaLabel}`;
    }
    return triggerAriaLabel;
  })();

  let lastGroupLabel: string | undefined;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: container captures Escape key bubbling from interactive trigger/menu children
    <div className="relative inline-flex" onKeyDown={handleKeyDown}>
      <UiButton
        variant={triggerVariant}
        size={triggerSize}
        disabled={disabled}
        active={isOpen}
        leadingIcon={triggerIcon}
        trailingIcon={
          <span className="inline-flex items-center gap-1">
            {showBadge ? (
              <span
                aria-hidden="true"
                className="rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-indigo-800 dark:bg-indigo-900/70 dark:text-indigo-200"
              >
                {badgeCount}
              </span>
            ) : null}
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        }
        ariaLabel={resolvedTriggerAriaLabel}
        ariaExpanded={isOpen}
        ariaHaspopup="menu"
        testId={triggerTestId}
        onClick={() => setOpenState(!isOpen)}
      >
        {triggerLabel}
      </UiButton>

      {isOpen ? (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0"
            style={{ zIndex: zIndex - 1 }}
            onClick={() => setOpenState(false)}
          />
          <div
            role="menu"
            aria-label={triggerAriaLabel}
            data-testid={menuTestId}
            style={{ zIndex }}
            className={[
              'absolute max-h-[70dvh] overflow-y-auto overscroll-contain rounded-md border border-slate-200 bg-white p-1 shadow-lg',
              'dark:border-slate-700 dark:bg-slate-900',
              PLACEMENT_CLASS_MAP[placement],
              menuWidthClassName,
            ].join(' ')}
          >
            {items.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                選択できる項目がありません
              </div>
            ) : (
              items.map((item: UiDropdownMenuItem) => {
                const showGroupHeader =
                  typeof item.groupLabel === 'string' &&
                  item.groupLabel.trim().length > 0 &&
                  item.groupLabel !== lastGroupLabel;
                if (showGroupHeader) {
                  lastGroupLabel = item.groupLabel;
                }
                return (
                  <div key={item.id}>
                    {showGroupHeader ? (
                      <div className="mt-1 border-t border-slate-100 px-2.5 pb-1 pt-2 text-[11px] font-semibold tracking-wide text-slate-500 first:mt-0 first:border-t-0 first:pt-1 dark:border-slate-800 dark:text-slate-400">
                        {item.groupLabel}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      onClick={() => {
                        if (item.disabled) return;
                        item.onSelect();
                        if (closeOnSelect) {
                          setOpenState(false);
                        }
                      }}
                      className={[
                        'flex min-h-[44px] w-full items-start gap-2 rounded px-2.5 py-2 text-left text-xs transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
                        'disabled:cursor-not-allowed disabled:opacity-45',
                        item.danger
                          ? 'text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40'
                          : 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800',
                      ].join(' ')}
                    >
                      <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center">
                        {item.checked ? (
                          <Check
                            className="h-3.5 w-3.5 text-brand dark:text-indigo-400"
                            aria-hidden="true"
                          />
                        ) : (
                          (item.icon ?? null)
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium [overflow-wrap:anywhere]">
                          {item.label}
                        </span>
                        {item.description ? (
                          <span className="mt-0.5 block text-[11px] leading-snug text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">
                            {item.description}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function UiPopoverPanel({
  open,
  onOpenChange,
  trigger,
  panelTitle,
  placement,
  layer,
  children,
  headerActions,
  panelWidthClassName = 'w-80 max-w-[calc(100vw-2rem)]',
  panelTestId,
}: UiPopoverPanelProps): JSX.Element {
  const zIndex = resolveLayerZIndex(layer);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      onOpenChange(false);
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: container captures Escape key bubbling from interactive popover children
    <div className="relative inline-flex max-w-full" onKeyDown={handleKeyDown}>
      {trigger}
      {open ? (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0"
            style={{ zIndex: zIndex - 1 }}
            onClick={() => onOpenChange(false)}
          />
          <section
            aria-label={panelTitle}
            data-testid={panelTestId}
            style={{ zIndex }}
            className={[
              'absolute flex max-h-[70dvh] flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-xl',
              'dark:border-slate-700 dark:bg-slate-900',
              PLACEMENT_CLASS_MAP[placement],
              panelWidthClassName,
            ].join(' ')}
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 dark:border-slate-800">
              <h3 className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {panelTitle}
              </h3>
              <div className="flex shrink-0 items-center gap-1">
                {headerActions}
                <UiIconButton
                  variant="ghost"
                  size="sm"
                  icon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                  ariaLabel={`${panelTitle}を閉じる`}
                  onClick={() => onOpenChange(false)}
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">{children}</div>
          </section>
        </>
      ) : null}
    </div>
  );
}
