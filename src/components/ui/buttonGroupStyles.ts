/**
 * Shared Tailwind visual grammar aligned with D-33 Rev.9 ToolbarButtonGroupRole (REQ-096).
 * Separates navigation menus (underline tabs), filters (inline strips), toggles (non-pill switches),
 * quiet utilities (ghost links), and execution buttons (solid/tinted/dashed/danger boxes).
 * Zero-pill discipline (no rounded-full), no border-l-4, light/dark parity, >=44px touch targets.
 */
export const BUTTON_GROUP_TRACK = {
  /** Frameless underline tab bar for view / perspective / sub-tab navigation (nav-segment) */
  navSegment:
    'inline-flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800',
  /** Low-chrome inline filter strip (filter-toggle) */
  filterStrip: 'inline-flex flex-wrap items-center gap-2 py-0.5',
  /** Lightweight toggle group for auxiliary panels / drawers (panel-toggle) */
  panelToggle: 'inline-flex flex-wrap items-center gap-3',
  /** Hairline vertical separator between distinct functional groups */
  divider: 'hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-800 shrink-0',
} as const;

export const BUTTON_ROLE_CLASS = {
  /** Underline navigation tab (NOT a button box or solid navy fill) */
  navSegmentItem: (active: boolean) =>
    `min-h-[44px] inline-flex items-center gap-1.5 border-b-2 px-3 text-xs whitespace-nowrap transition-colors -mb-px ${
      active
        ? 'border-brand font-bold text-brand dark:border-sky-400 dark:text-sky-300'
        : 'border-transparent font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-100'
    }`,

  /** Primary creation / execute / commit action button (max 1 per toolbar) */
  primaryCreate:
    'min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed',

  /** Modeless specialized workbench / contextual tool launcher button (indigo-tinted) */
  workbenchLaunch:
    'min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-300/90 bg-indigo-50/90 px-3 py-2 text-xs font-semibold text-indigo-950 hover:bg-indigo-100 dark:border-indigo-700/80 dark:bg-indigo-950/60 dark:text-indigo-200 dark:hover:bg-indigo-900/60 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed',

  /** Non-button frameless panel / drawer toggle link (paired with visual check/dot state) */
  panelToggleItem: (active: boolean, attention = false) =>
    `min-h-[44px] inline-flex items-center gap-1.5 border-b-2 px-1.5 text-xs whitespace-nowrap transition-colors ${
      active
        ? attention
          ? 'border-amber-600 font-bold text-amber-900 dark:border-amber-400 dark:text-amber-300'
          : 'border-slate-700 font-bold text-slate-900 dark:border-slate-200 dark:text-white'
        : attention
          ? 'border-transparent font-semibold text-amber-800 hover:border-amber-400 dark:text-amber-300 dark:hover:border-amber-600'
          : 'border-transparent font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-100'
    }`,

  /** Inline low-chrome filter item (NOT a filled dark button box) */
  filterToggleItem: (active: boolean) =>
    `min-h-[44px] inline-flex items-center gap-1 border-b px-1.5 text-[11px] whitespace-nowrap transition-colors ${
      active
        ? 'border-brand bg-slate-100/70 font-bold text-brand dark:border-sky-400 dark:bg-sky-950/35 dark:text-sky-200'
        : 'border-transparent font-medium text-slate-600 hover:text-slate-900 hover:underline underline-offset-4 dark:text-slate-400 dark:hover:text-slate-100'
    }`,

  /** Quiet dashed export / secondary utility action button */
  exportUtility:
    'min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-transparent px-3 py-2 text-xs font-medium text-slate-700 hover:border-slate-400 hover:bg-slate-100/75 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-500 dark:hover:bg-slate-800/70 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed',

  /** Frameless ghost utility link (search, display settings, help shortcut) */
  quietUtility:
    'min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 text-xs font-medium text-slate-600 hover:text-brand hover:underline underline-offset-4 dark:text-slate-300 dark:hover:text-sky-300 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed',

  /** Non-pill privacy switch control (amber caution indicator) */
  privacyToggle: (active: boolean) =>
    `min-h-[44px] inline-flex items-center justify-center gap-1.5 border-b-2 px-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
      active
        ? 'border-amber-600 text-amber-900 dark:border-amber-400 dark:text-amber-300'
        : 'border-transparent text-slate-600 hover:border-amber-400 hover:text-amber-900 dark:text-slate-400 dark:hover:text-amber-300'
    }`,

  /** Security / destructive action button (rose tone) */
  dangerAction:
    'min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50/85 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-800/80 dark:bg-rose-950/45 dark:text-rose-200 dark:hover:bg-rose-950/75 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
} as const;
