/**
 * 純粋 UI 部品 U-15: HumanFirstEntityTitle
 * 参照IF定義書: docs/interfaces/U15-human-first-entity-title.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import type React from 'react';
import { UiBadge } from '../primitives';
import {
  HUMAN_FIRST_EMPTY_TITLE_FALLBACK,
  type HumanFirstEntityTitleProps,
} from './humanFirstEntityTitle.contract';

export function HumanFirstEntityTitle({
  title,
  entityId,
  kindLabel,
  displayMode,
  showSubtleId,
}: HumanFirstEntityTitleProps): React.ReactElement {
  const resolvedTitle = title.trim().length > 0 ? title.trim() : HUMAN_FIRST_EMPTY_TITLE_FALLBACK;
  const trimmedKind = kindLabel?.trim() ?? '';
  const trimmedId = entityId.trim();
  const shouldRenderId = showSubtleId && trimmedId.length > 0;

  if (displayMode === 'stacked') {
    return (
      <div
        data-human-first-entity-title="true"
        data-display-mode="stacked"
        className="flex min-w-0 max-w-full flex-col gap-0.5 overflow-hidden"
      >
        <span
          title={resolvedTitle}
          className="min-w-0 max-w-full overflow-hidden font-semibold text-ink-strong [overflow-wrap:anywhere]"
        >
          {resolvedTitle}
        </span>
        {(trimmedKind.length > 0 || shouldRenderId) && (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 overflow-hidden">
            {trimmedKind.length > 0 && <UiBadge label={trimmedKind} tone="neutral" />}
            {shouldRenderId && (
              <span
                data-human-first-subtle-id="true"
                className="shrink-0 font-mono text-[10px] font-normal text-ink-faint"
              >
                {trimmedId}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  if (displayMode === 'compact') {
    return (
      <span
        data-human-first-entity-title="true"
        data-display-mode="compact"
        className="inline-flex min-w-0 max-w-full items-baseline gap-1.5 overflow-hidden"
      >
        <span
          title={resolvedTitle}
          className="min-w-0 max-w-full flex-1 truncate font-semibold text-ink-strong [overflow-wrap:anywhere]"
        >
          {resolvedTitle}
        </span>
        {trimmedKind.length > 0 && <UiBadge label={trimmedKind} tone="neutral" />}
        {shouldRenderId && (
          <span
            data-human-first-subtle-id="true"
            className="shrink-0 font-mono text-[10px] font-normal text-ink-faint"
          >
            {trimmedId}
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      data-human-first-entity-title="true"
      data-display-mode="inline"
      className="inline-flex min-w-0 max-w-full flex-wrap items-baseline gap-1.5 overflow-hidden"
    >
      <span
        title={resolvedTitle}
        className="min-w-0 max-w-full overflow-hidden font-semibold text-ink-strong [overflow-wrap:anywhere]"
      >
        {resolvedTitle}
      </span>
      {trimmedKind.length > 0 && <UiBadge label={trimmedKind} tone="neutral" />}
      {shouldRenderId && (
        <span
          data-human-first-subtle-id="true"
          className="shrink-0 font-mono text-[10px] font-normal text-ink-faint"
        >
          {trimmedId}
        </span>
      )}
    </span>
  );
}
