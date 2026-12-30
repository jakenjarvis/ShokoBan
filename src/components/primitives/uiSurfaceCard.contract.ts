/**
 * IF契約 U-26: UiSurfaceCard & UiListRow (Rev.1)
 * 参照IF定義書: docs/interfaces/U26-ui-surface-card.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181, REQ-187
 *
 * 長文ノードタイトル・無空白 URL の右側 はみ出しを構造的に封殺する統一カード＆一覧行の基礎 UI 部品契約。
 * - 外枠に `overflow-hidden min-w-0` を標準強制し、本文・タイトルは `[overflow-wrap:anywhere]` で安全折返し。
 * - ゼロピル規律（`rounded-full` / `border-l-4` 禁止）・ライト/ダークテーマトークン統一。
 */
import type { MouseEvent, ReactNode } from 'react';

export type UiSurfaceCardPadding = 'none' | 'sm' | 'md';

export interface UiSurfaceCardProps {
  readonly children: ReactNode;
  readonly padding: UiSurfaceCardPadding;
  readonly selected?: boolean;
  readonly highlighted?: boolean;
  readonly dimmed?: boolean;
  readonly interactive?: boolean;
  readonly onClick?: (event: MouseEvent<HTMLDivElement>) => void;
  readonly onDoubleClick?: (event: MouseEvent<HTMLDivElement>) => void;
  readonly testId?: string;
  readonly className?: string;
}

export interface UiListRowProps {
  readonly leadingSlot?: ReactNode;
  readonly contentSlot: ReactNode;
  readonly trailingSlot?: ReactNode;
  readonly selected?: boolean;
  readonly interactive?: boolean;
  readonly onClick?: () => void;
  readonly onDoubleClick?: () => void;
  readonly testId?: string;
  readonly className?: string;
}
