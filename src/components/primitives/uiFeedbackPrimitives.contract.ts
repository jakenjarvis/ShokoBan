/**
 * IF契約 U-25: UiFeedbackPrimitives (Rev.1)
 * 参照IF定義書: docs/interfaces/U25-ui-feedback-primitives.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181, REQ-186
 *
 * 画面上部への常設説明帯・個別警告帯乱立を廃止し、局所フィードバックを統一する基礎 UI 部品群契約。
 * - `UiNoticeBanner`: フォーム・モーダル内の局所バリデーション/注記専用（画面最上部常駐には使用禁止）。
 * - `UiEmptyState`: 0 件・フィルタ一致なし・選択ノード 0 件時の案内＋回復 CTA。
 * - `UiHelpPopover`: `?` アイコン押下時のみ開く操作ヒントポップオーバー（常設操作説明文の代替）。
 */
import type { ReactNode } from 'react';
import type { UiPopoverLayer, UiPopoverPlacement } from './uiDropdownMenu.contract';
import type { UiGlobalMessageTone } from './uiGlobalMessageDock.contract';

export interface UiNoticeBannerProps {
  readonly tone: UiGlobalMessageTone;
  readonly title?: string;
  readonly message: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly onDismiss?: () => void;
  readonly testId?: string;
  readonly className?: string;
}

export interface UiEmptyStateAction {
  readonly label: string;
  readonly onClick: () => void;
  readonly primary?: boolean;
}

export interface UiEmptyStateProps {
  readonly title: string;
  readonly description: string;
  readonly icon?: ReactNode;
  readonly actions: readonly UiEmptyStateAction[];
  readonly testId?: string;
  readonly className?: string;
}

export interface UiHelpPopoverItem {
  readonly shortcutOrGesture: string;
  readonly description: string;
}

export interface UiHelpPopoverProps {
  readonly ariaLabel: string;
  readonly title: string;
  readonly items: readonly UiHelpPopoverItem[];
  readonly placement: UiPopoverPlacement;
  readonly layer: UiPopoverLayer;
  readonly testId?: string;
}
