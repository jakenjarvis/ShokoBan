/**
 * IF契約 U-17: UiButton & UiIconButton (Rev.1)
 * 参照IF定義書: docs/interfaces/U17-ui-button.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181
 *
 * 全画面で統一利用する基礎ボタン・アイコンボタン部品契約。
 * `src/components/primitives/` 外での生 `<button>` 直書きを機械禁止し、
 * 5 役割トーン・3 サイズ・44px タッチ領域保証・ゼロピル規律・読込/無効/選択状態を一元提供する。
 */
import type { MouseEvent, ReactNode } from 'react';

export type UiButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';

export type UiButtonSize = 'sm' | 'md' | 'lg';

export interface UiButtonProps {
  readonly variant: UiButtonVariant;
  readonly size: UiButtonSize;
  readonly children: ReactNode;
  readonly onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  readonly type?: 'button' | 'submit' | 'reset';
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly active?: boolean;
  readonly fullWidth?: boolean;
  readonly leadingIcon?: ReactNode;
  readonly trailingIcon?: ReactNode;
  readonly ariaLabel?: string;
  readonly ariaExpanded?: boolean;
  readonly ariaHaspopup?: 'menu' | 'listbox' | 'dialog' | 'true' | 'false';
  readonly ariaControls?: string;
  readonly title?: string;
  readonly testId?: string;
  readonly className?: string;
}

export interface UiIconButtonProps {
  readonly variant: UiButtonVariant;
  readonly size: UiButtonSize;
  readonly icon: ReactNode;
  /** アイコンボタンのアクセシビリティラベル（原則必須・非オプショナル） */
  readonly ariaLabel: string;
  readonly onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  readonly type?: 'button' | 'submit' | 'reset';
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly active?: boolean;
  readonly badgeCount?: number;
  readonly ariaExpanded?: boolean;
  readonly ariaHaspopup?: 'menu' | 'listbox' | 'dialog' | 'true' | 'false';
  readonly ariaControls?: string;
  readonly title?: string;
  readonly testId?: string;
  readonly className?: string;
}
