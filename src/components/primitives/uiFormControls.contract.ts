/**
 * IF契約 U-21: UiFormControls (Rev.1)
 * 参照IF定義書: docs/interfaces/U21-ui-form-controls.md
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 * 要件: REQ-181
 *
 * `src/components/primitives/` 外での生 `<input>` / `<textarea>` / `<select>` 直書きを禁止するための
 * 基礎フォーム入力群（`UiTextField` / `UiTextArea` / `UiSelect` / `UiToggle`）契約。
 * - `UiSelect` は `CatalogOption<T>[]`（正本カタログ）を受け取り、手書き `<option>` および無検証 `as` キャストを型レベルで排除する。
 * - すべての入力部品は 44px タッチ領域・`aria-invalid`・エラー文言・テーマトークン・ゼロピル規律を統一保証する。
 */
import type { KeyboardEvent, ReactNode } from 'react';
import type { CatalogOption } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';

export interface UiTextFieldProps {
  readonly value: string;
  readonly onChange: (nextValue: string) => void;
  readonly label?: string;
  readonly ariaLabel: string;
  readonly type?:
    | 'text'
    | 'search'
    | 'date'
    | 'datetime-local'
    | 'month'
    | 'number'
    | 'password'
    | 'url';
  readonly placeholder?: string;
  readonly error?: string | null;
  readonly helperText?: string;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly min?: number | string;
  readonly max?: number | string;
  readonly step?: number | string;
  readonly autoComplete?: string;
  readonly autoFocus?: boolean;
  readonly leadingIcon?: ReactNode;
  readonly trailingSlot?: ReactNode;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  readonly onBlur?: () => void;
  readonly testId?: string;
  readonly inputId?: string;
  readonly className?: string;
}

export interface UiTextAreaProps {
  readonly value: string;
  readonly onChange: (nextValue: string) => void;
  readonly label?: string;
  readonly ariaLabel: string;
  readonly placeholder?: string;
  readonly rows?: number;
  readonly error?: string | null;
  readonly helperText?: string;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly testId?: string;
  readonly inputId?: string;
  readonly className?: string;
}

export interface UiSelectOptionGroup<T extends string = string> {
  readonly groupLabel: string;
  readonly options: readonly CatalogOption<T>[];
}

export interface UiSelectProps<T extends string = string> {
  readonly value: T;
  readonly onChange: (nextValue: T) => void;
  readonly options: readonly CatalogOption<T>[];
  readonly optionGroups?: readonly UiSelectOptionGroup<T>[];
  readonly label?: string;
  readonly ariaLabel: string;
  readonly error?: string | null;
  readonly helperText?: string;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly testId?: string;
  readonly selectId?: string;
  readonly className?: string;
}

export interface UiToggleProps {
  readonly checked: boolean;
  readonly onChange: (nextChecked: boolean) => void;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
  readonly variant?: 'checkbox' | 'switch';
  readonly testId?: string;
  readonly className?: string;
}
