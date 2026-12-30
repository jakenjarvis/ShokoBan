/**
 * IF契約 U-19: UiSegmentedTabs (Rev.1)
 * 参照IF定義書: docs/interfaces/U19-ui-segmented-tabs.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181
 *
 * 手書き `role="tablist"` を廃止し、下線式／コンパクトセグメント式の統一タブバーを
 * 44px タッチ領域・左右矢印キー移動・ゼロピル規律で提供する純粋基礎 UI 部品契約。
 */
import type { ReactNode } from 'react';

export type UiSegmentedTabsAppearance = 'underline' | 'segmented';

export interface UiSegmentedTabOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly count?: number;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
  readonly title?: string;
}

export interface UiSegmentedTabsProps<T extends string = string> {
  readonly ariaLabel: string;
  readonly options: readonly UiSegmentedTabOption<T>[];
  readonly value: T;
  readonly onChange: (nextValue: T) => void;
  readonly appearance: UiSegmentedTabsAppearance;
  readonly testId?: string;
  readonly className?: string;
}
