/**
 * 純粋基礎 UI 部品: UiDropdownMenu & UiPopoverPanel
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import { Check, ChevronDown, X } from 'lucide-react';
import {
  type CSSProperties,
  type JSX,
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { createWorkspaceFlowAndWindowPolicy } from '../../domain/config/workspaceFlowAndWindowPolicy';
import {
  type AnchoredPopoverLayout,
  WORKSPACE_LAYER_Z_INDEX,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiButton, UiIconButton } from './UiButton';
import type {
  UiDropdownMenuItem,
  UiDropdownMenuProps,
  UiPopoverLayer,
  UiPopoverPanelProps,
  UiPopoverPlacement,
} from './uiDropdownMenu.contract';

const popoverLayoutPolicy = createWorkspaceFlowAndWindowPolicy();

const useIsomorphicLayoutEffect = typeof HTMLElement !== 'undefined' ? useLayoutEffect : useEffect;

const DEFAULT_FALLBACK_MENU_WIDTH_PX = 256;
const DEFAULT_FALLBACK_MENU_HEIGHT_PX = 260;
const DEFAULT_FALLBACK_PANEL_WIDTH_PX = 320;
const DEFAULT_FALLBACK_PANEL_HEIGHT_PX = 320;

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

function focusTriggerInside(wrapper: HTMLElement | null): void {
  if (!wrapper) return;
  const focusable = wrapper.querySelector<HTMLElement>(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  if (focusable) {
    focusable.focus();
    return;
  }
  wrapper.focus();
}

interface UseAnchoredPopoverPortalResult {
  readonly portalBody: HTMLElement | null;
  readonly layout: AnchoredPopoverLayout | null;
  readonly restoreTriggerFocus: () => void;
}

function useAnchoredPopoverPortal(params: {
  readonly isOpen: boolean;
  readonly preferredPlacement: UiPopoverPlacement;
  readonly triggerWrapRef: RefObject<HTMLDivElement | null>;
  readonly panelRef: RefObject<HTMLElement | null>;
  readonly fallbackWidthPx: number;
  readonly fallbackHeightPx: number;
  readonly onRequestClose: () => void;
}): UseAnchoredPopoverPortalResult {
  const {
    isOpen,
    preferredPlacement,
    triggerWrapRef,
    panelRef,
    fallbackWidthPx,
    fallbackHeightPx,
    onRequestClose,
  } = params;

  const [portalBody, setPortalBody] = useState<HTMLElement | null>(null);
  const [layout, setLayout] = useState<AnchoredPopoverLayout | null>(null);

  const onCloseRef = useRef(onRequestClose);
  onCloseRef.current = onRequestClose;

  const restoreTriggerFocus = useCallback((): void => {
    focusTriggerInside(triggerWrapRef.current);
  }, [triggerWrapRef]);

  const computeLayoutNow = useCallback((): void => {
    const triggerEl = triggerWrapRef.current;
    if (!triggerEl) return;
    const ownerDoc = triggerEl.ownerDocument;
    const ownerWin = ownerDoc?.defaultView;
    if (!ownerDoc || !ownerWin) return;

    if (ownerDoc.body) {
      setPortalBody((prev) => (prev === ownerDoc.body ? prev : ownerDoc.body));
    }

    const viewportWidth = ownerWin.innerWidth;
    const viewportHeight = ownerWin.innerHeight;
    if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return;
    if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const panelEl = panelRef.current;
    const measuredRect = panelEl?.getBoundingClientRect();
    const measuredWidth =
      measuredRect && Number.isFinite(measuredRect.width) && measuredRect.width > 0
        ? measuredRect.width
        : fallbackWidthPx;
    const measuredHeight =
      panelEl && Number.isFinite(panelEl.scrollHeight) && panelEl.scrollHeight > 0
        ? Math.max(measuredRect?.height ?? 0, panelEl.scrollHeight)
        : measuredRect && Number.isFinite(measuredRect.height) && measuredRect.height > 0
          ? measuredRect.height
          : fallbackHeightPx;

    const result = popoverLayoutPolicy.computeAnchoredPopoverLayout({
      triggerRect: {
        left: triggerRect.left,
        top: triggerRect.top,
        width: Math.max(0, triggerRect.width),
        height: Math.max(0, triggerRect.height),
      },
      popoverSize: {
        width: Math.max(1, measuredWidth),
        height: Math.max(1, measuredHeight),
      },
      viewport: {
        width: viewportWidth,
        height: viewportHeight,
      },
      preferredPlacement,
    });
    if (!result.ok) return;

    const next = result.value;
    setLayout((prev) => {
      if (
        prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.maxWidth === next.maxWidth &&
        prev.maxHeight === next.maxHeight &&
        prev.resolvedPlacement === next.resolvedPlacement &&
        prev.flippedVertically === next.flippedVertically
      ) {
        return prev;
      }
      return next;
    });
  }, [fallbackHeightPx, fallbackWidthPx, panelRef, preferredPlacement, triggerWrapRef]);

  useIsomorphicLayoutEffect(() => {
    if (!isOpen) {
      setLayout(null);
      return;
    }

    const triggerEl = triggerWrapRef.current;
    const ownerDoc = triggerEl?.ownerDocument ?? null;
    const ownerWin = ownerDoc?.defaultView ?? null;
    if (!ownerDoc || !ownerWin) {
      return;
    }

    computeLayoutNow();

    const rafId =
      typeof ownerWin.requestAnimationFrame === 'function'
        ? ownerWin.requestAnimationFrame(() => {
            computeLayoutNow();
          })
        : null;

    const handleViewportChange = (): void => {
      computeLayoutNow();
    };

    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
      focusTriggerInside(triggerWrapRef.current);
    };

    ownerWin.addEventListener('resize', handleViewportChange);
    ownerWin.addEventListener('scroll', handleViewportChange, true);
    ownerDoc.addEventListener('keydown', handleDocumentKeyDown, true);

    return () => {
      if (rafId !== null && typeof ownerWin.cancelAnimationFrame === 'function') {
        ownerWin.cancelAnimationFrame(rafId);
      }
      ownerWin.removeEventListener('resize', handleViewportChange);
      ownerWin.removeEventListener('scroll', handleViewportChange, true);
      ownerDoc.removeEventListener('keydown', handleDocumentKeyDown, true);
    };
  }, [computeLayoutNow, isOpen, triggerWrapRef]);

  const livePortalBody = triggerWrapRef.current?.ownerDocument?.body ?? portalBody;

  return {
    portalBody: livePortalBody,
    layout,
    restoreTriggerFocus,
  };
}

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
  const triggerWrapRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const isControlled = typeof open === 'boolean';
  const isOpen = !disabled && (isControlled ? open : internalOpen);

  const setOpenState = useCallback(
    (next: boolean): void => {
      if (!isControlled) {
        setInternalOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const closeMenu = useCallback((): void => {
    setOpenState(false);
  }, [setOpenState]);

  const { portalBody, layout, restoreTriggerFocus } = useAnchoredPopoverPortal({
    isOpen,
    preferredPlacement: placement,
    triggerWrapRef,
    panelRef,
    fallbackWidthPx: DEFAULT_FALLBACK_MENU_WIDTH_PX,
    fallbackHeightPx: DEFAULT_FALLBACK_MENU_HEIGHT_PX,
    onRequestClose: closeMenu,
  });

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      restoreTriggerFocus();
    }
  };

  const zIndex = resolveLayerZIndex(layer);
  const resolvedPlacement = layout?.resolvedPlacement ?? placement;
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

  const isPortaled = isOpen && portalBody !== null;
  const panelStyle: CSSProperties = isPortaled
    ? {
        position: 'fixed',
        left: layout ? `${layout.left}px` : '8px',
        top: layout ? `${layout.top}px` : '8px',
        maxWidth: layout ? `${layout.maxWidth}px` : 'calc(100vw - 16px)',
        maxHeight: layout ? `${layout.maxHeight}px` : '70dvh',
        zIndex,
      }
    : { zIndex };

  const menuItemsContent =
    items.length === 0 ? (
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
                  closeMenu();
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
                <span className="block font-medium [overflow-wrap:anywhere]">{item.label}</span>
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
    );

  const renderOverlay = (portalActive: boolean): JSX.Element => {
    const menuPanelClassName = [
      portalActive ? 'fixed' : 'absolute',
      'max-h-[70dvh] overflow-y-auto overscroll-contain rounded-md border border-slate-200 bg-white p-1 shadow-lg',
      'dark:border-slate-700 dark:bg-slate-900',
      portalActive ? '' : PLACEMENT_CLASS_MAP[resolvedPlacement],
      menuWidthClassName,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <>
        <div
          aria-hidden="true"
          data-popover-backdrop="true"
          data-popover-layer={layer}
          className="fixed inset-0"
          style={{ zIndex }}
          onClick={(event) => {
            event.stopPropagation();
            closeMenu();
          }}
        />
        {portalActive ? (
          <div
            ref={panelRef}
            role="menu"
            aria-label={triggerAriaLabel}
            data-testid={menuTestId}
            data-popover-portal="true"
            data-popover-layer={layer}
            data-popover-placement={resolvedPlacement}
            data-overlay-scroll-container="true"
            onKeyDown={handleKeyDown}
            style={panelStyle}
            className={menuPanelClassName}
          >
            {menuItemsContent}
          </div>
        ) : (
          <div
            ref={panelRef}
            role="menu"
            aria-label={triggerAriaLabel}
            data-testid={menuTestId}
            data-popover-portal="false"
            data-popover-layer={layer}
            data-popover-placement={resolvedPlacement}
            data-overlay-scroll-container="true"
            onKeyDown={handleKeyDown}
            style={panelStyle}
            className={menuPanelClassName}
          >
            {menuItemsContent}
          </div>
        )}
      </>
    );
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: container captures Escape key bubbling from interactive trigger/menu children
    <div ref={triggerWrapRef} className="relative inline-flex" onKeyDown={handleKeyDown}>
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

      {isOpen
        ? isPortaled && portalBody
          ? createPortal(
              // biome-ignore lint/a11y/noStaticElementInteractions: portal wrapper captures Escape key bubbling from interactive menu items
              <div data-popover-portal-root="true" onKeyDown={handleKeyDown}>
                {renderOverlay(true)}
              </div>,
              portalBody,
            )
          : renderOverlay(false)
        : null}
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
  const triggerWrapRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);

  const closePanel = useCallback((): void => {
    onOpenChange(false);
  }, [onOpenChange]);

  const { portalBody, layout, restoreTriggerFocus } = useAnchoredPopoverPortal({
    isOpen: open,
    preferredPlacement: placement,
    triggerWrapRef,
    panelRef,
    fallbackWidthPx: DEFAULT_FALLBACK_PANEL_WIDTH_PX,
    fallbackHeightPx: DEFAULT_FALLBACK_PANEL_HEIGHT_PX,
    onRequestClose: closePanel,
  });

  const zIndex = resolveLayerZIndex(layer);
  const resolvedPlacement = layout?.resolvedPlacement ?? placement;

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closePanel();
      restoreTriggerFocus();
    }
  };

  const isPortaled = open && portalBody !== null;
  const panelStyle: CSSProperties = isPortaled
    ? {
        position: 'fixed',
        left: layout ? `${layout.left}px` : '8px',
        top: layout ? `${layout.top}px` : '8px',
        maxWidth: layout ? `${layout.maxWidth}px` : 'calc(100vw - 16px)',
        maxHeight: layout ? `${layout.maxHeight}px` : '70dvh',
        zIndex,
      }
    : { zIndex };

  const popoverSectionInner = (
    <>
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
            onClick={closePanel}
          />
        </div>
      </div>
      <div
        data-overlay-scroll-container="true"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3"
      >
        {children}
      </div>
    </>
  );

  const renderOverlay = (portalActive: boolean): JSX.Element => {
    const sectionClassName = [
      portalActive ? 'fixed' : 'absolute',
      'flex max-h-[70dvh] flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-xl',
      'dark:border-slate-700 dark:bg-slate-900',
      portalActive ? '' : PLACEMENT_CLASS_MAP[resolvedPlacement],
      panelWidthClassName,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <>
        <div
          aria-hidden="true"
          data-popover-backdrop="true"
          data-popover-layer={layer}
          className="fixed inset-0"
          style={{ zIndex }}
          onClick={(event) => {
            event.stopPropagation();
            closePanel();
          }}
        />
        {portalActive ? (
          <section
            ref={panelRef}
            aria-label={panelTitle}
            data-testid={panelTestId}
            data-popover-portal="true"
            data-popover-layer={layer}
            data-popover-placement={resolvedPlacement}
            onKeyDown={handleKeyDown}
            style={panelStyle}
            className={sectionClassName}
          >
            {popoverSectionInner}
          </section>
        ) : (
          <section
            ref={panelRef}
            aria-label={panelTitle}
            data-testid={panelTestId}
            data-popover-portal="false"
            data-popover-layer={layer}
            data-popover-placement={resolvedPlacement}
            onKeyDown={handleKeyDown}
            style={panelStyle}
            className={sectionClassName}
          >
            {popoverSectionInner}
          </section>
        )}
      </>
    );
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: container captures Escape key bubbling from interactive popover children
    <div ref={triggerWrapRef} className="relative inline-flex max-w-full" onKeyDown={handleKeyDown}>
      {trigger}
      {open
        ? isPortaled && portalBody
          ? createPortal(
              // biome-ignore lint/a11y/noStaticElementInteractions: portal wrapper captures Escape key bubbling from interactive popover children
              <div data-popover-portal-root="true" onKeyDown={handleKeyDown}>
                {renderOverlay(true)}
              </div>,
              portalBody,
            )
          : renderOverlay(false)
        : null}
    </div>
  );
}
