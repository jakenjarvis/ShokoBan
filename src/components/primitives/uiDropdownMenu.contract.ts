/**
 * IF契約 U-18: UiDropdownMenu & UiPopoverPanel (Rev.1)
 * 参照IF定義書: docs/interfaces/U18-ui-dropdown-menu.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181, REQ-186
 *
 * 上部ボタン羅列や手書き `top-full` ドロップダウンを根絶するための統一メニュー・構造化ポップオーバー契約。
 * - `UiDropdownMenu`: 説明文・アイコン・チェック状態・危険トーン・区切り見出しを備えた構造化メニュー。
 * - `UiPopoverPanel`: 絞り込みパネルやシート表示範囲ピッカー等を収容する構造化ポップオーバー。
 * - `WORKSPACE_LAYER_Z_INDEX` のレイヤー種別（中間層 `canvasMiddlePopover` vs 最前面 `foregroundGlobalPopover`）を必須指定し、
 *   Esc キーおよび純粋バックドロップクリックで確実に閉じられる（`window.`/`document.` 直接参照ゼロ）。
 */
import type { ReactNode } from 'react';
import type { UiButtonSize, UiButtonVariant } from './uiButton.contract';

export type UiPopoverPlacement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

export type UiPopoverLayer = 'middle' | 'foreground';

export interface UiDropdownMenuItem {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly icon?: ReactNode;
  readonly checked?: boolean;
  readonly disabled?: boolean;
  readonly danger?: boolean;
  readonly groupLabel?: string;
  readonly onSelect: () => void;
}

export interface UiDropdownMenuProps {
  readonly triggerLabel: string;
  readonly triggerAriaLabel: string;
  readonly triggerVariant: UiButtonVariant;
  readonly triggerSize: UiButtonSize;
  readonly triggerIcon?: ReactNode;
  readonly badgeCount?: number;
  readonly items: readonly UiDropdownMenuItem[];
  readonly placement: UiPopoverPlacement;
  readonly layer: UiPopoverLayer;
  readonly open?: boolean;
  readonly onOpenChange?: (nextOpen: boolean) => void;
  readonly closeOnSelect?: boolean;
  readonly disabled?: boolean;
  readonly menuWidthClassName?: string;
  readonly triggerTestId?: string;
  readonly menuTestId?: string;
}

export interface UiPopoverPanelProps {
  readonly open: boolean;
  readonly onOpenChange: (nextOpen: boolean) => void;
  readonly trigger: ReactNode;
  readonly panelTitle: string;
  readonly placement: UiPopoverPlacement;
  readonly layer: UiPopoverLayer;
  readonly children: ReactNode;
  readonly headerActions?: ReactNode;
  readonly panelWidthClassName?: string;
  readonly panelTestId?: string;
}
