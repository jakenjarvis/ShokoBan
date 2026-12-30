/**
 * 純粋基礎 UI 部品: UiCommandBar
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import type { JSX } from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { UiCommandBarProps } from './uiCommandBar.contract';

export function UiCommandBar({
  ariaLabel,
  leadingSlot,
  trailingSlot,
  centerSlot,
  sticky = true,
  testId,
  className,
}: UiCommandBarProps): JSX.Element {
  return (
    <div
      role="toolbar"
      aria-label={ariaLabel}
      data-testid={testId}
      style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud }}
      className={[
        'flex min-h-[48px] w-full flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-1 backdrop-blur-sm',
        'dark:border-slate-800 dark:bg-slate-900/95',
        sticky ? 'sticky top-0' : 'relative',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex min-w-0 items-center gap-2">{leadingSlot}</div>
      {centerSlot ? <div className="flex min-w-0 items-center gap-2">{centerSlot}</div> : null}
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">{trailingSlot}</div>
    </div>
  );
}
