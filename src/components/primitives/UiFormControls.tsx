/**
 * 純粋基礎 UI 部品: UiFormControls (UiTextField / UiTextArea / UiSelect / UiToggle)
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import { type JSX, useEffect, useId, useRef } from 'react';
import type { CatalogOption } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  UiSelectOptionGroup,
  UiSelectProps,
  UiTextAreaProps,
  UiTextFieldProps,
  UiToggleProps,
} from './uiFormControls.contract';

export function resolveCatalogSelectValue<T extends string>(
  rawValue: string,
  options: readonly CatalogOption<T>[],
  optionGroups?: readonly UiSelectOptionGroup<T>[],
): T | null {
  for (const opt of options) {
    if (opt.value === rawValue) {
      return opt.value;
    }
  }
  if (optionGroups) {
    for (const group of optionGroups) {
      for (const opt of group.options) {
        if (opt.value === rawValue) {
          return opt.value;
        }
      }
    }
  }
  return null;
}

export function UiTextField({
  value,
  onChange,
  label,
  ariaLabel,
  type = 'text',
  placeholder,
  error,
  helperText,
  disabled = false,
  readOnly = false,
  required = false,
  maxLength,
  min,
  max,
  step,
  autoComplete,
  autoFocus,
  leadingIcon,
  trailingSlot,
  onKeyDown,
  onBlur,
  testId,
  inputId,
  className,
}: UiTextFieldProps): JSX.Element {
  const autoId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldId = inputId ?? autoId;
  const trimmedError = typeof error === 'string' ? error.trim() : '';
  const hasError = trimmedError.length > 0;

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  return (
    <div className={['flex min-w-0 flex-col gap-1', className ?? ''].filter(Boolean).join(' ')}>
      {label ? (
        <label htmlFor={fieldId} className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {label}
          {required ? <span className="ml-1 text-rose-600 dark:text-rose-400">*</span> : null}
        </label>
      ) : null}
      <div className="relative flex min-w-0 items-center">
        {leadingIcon ? (
          <span className="pointer-events-none absolute left-2.5 inline-flex items-center text-slate-400 dark:text-slate-500">
            {leadingIcon}
          </span>
        ) : null}
        <input
          ref={inputRef}
          id={fieldId}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          aria-label={ariaLabel}
          aria-invalid={hasError ? true : undefined}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          maxLength={maxLength}
          min={min}
          max={max}
          step={step}
          autoComplete={autoComplete}
          data-testid={testId}
          className={[
            'min-h-[44px] w-full min-w-0 rounded-md border bg-white py-2 text-sm text-slate-900 transition-colors',
            'placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
            'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-60',
            'dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800',
            leadingIcon ? 'pl-9' : 'pl-3',
            trailingSlot ? 'pr-10' : 'pr-3',
            hasError
              ? 'border-rose-500 dark:border-rose-400'
              : 'border-slate-300 dark:border-slate-700',
          ].join(' ')}
        />
        {trailingSlot ? (
          <span className="absolute right-1.5 inline-flex items-center">{trailingSlot}</span>
        ) : null}
      </div>
      {hasError ? (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {trimmedError}
        </p>
      ) : helperText ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{helperText}</p>
      ) : null}
    </div>
  );
}

export function UiTextArea({
  value,
  onChange,
  label,
  ariaLabel,
  placeholder,
  rows = 3,
  error,
  helperText,
  disabled = false,
  readOnly = false,
  required = false,
  maxLength,
  onKeyDown,
  testId,
  inputId,
  className,
}: UiTextAreaProps): JSX.Element {
  const autoId = useId();
  const fieldId = inputId ?? autoId;
  const trimmedError = typeof error === 'string' ? error.trim() : '';
  const hasError = trimmedError.length > 0;

  return (
    <div className={['flex min-w-0 flex-col gap-1', className ?? ''].filter(Boolean).join(' ')}>
      {label ? (
        <label htmlFor={fieldId} className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {label}
          {required ? <span className="ml-1 text-rose-600 dark:text-rose-400">*</span> : null}
        </label>
      ) : null}
      <textarea
        id={fieldId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        aria-label={ariaLabel}
        aria-invalid={hasError ? true : undefined}
        placeholder={placeholder}
        rows={rows}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        maxLength={maxLength}
        data-testid={testId}
        className={[
          'min-h-[44px] w-full min-w-0 rounded-md border bg-white px-3 py-2 text-sm text-slate-900 transition-colors',
          'placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
          'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-60',
          'dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800',
          hasError
            ? 'border-rose-500 dark:border-rose-400'
            : 'border-slate-300 dark:border-slate-700',
        ].join(' ')}
      />
      {hasError ? (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {trimmedError}
        </p>
      ) : helperText ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{helperText}</p>
      ) : null}
    </div>
  );
}

export function UiSelect<T extends string = string>({
  value,
  onChange,
  options,
  optionGroups,
  label,
  ariaLabel,
  error,
  helperText,
  disabled = false,
  required = false,
  testId,
  selectId,
  className,
}: UiSelectProps<T>): JSX.Element {
  const autoId = useId();
  const fieldId = selectId ?? autoId;
  const trimmedError = typeof error === 'string' ? error.trim() : '';
  const hasError = trimmedError.length > 0;

  return (
    <div className={['flex min-w-0 flex-col gap-1', className ?? ''].filter(Boolean).join(' ')}>
      {label ? (
        <label htmlFor={fieldId} className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {label}
          {required ? <span className="ml-1 text-rose-600 dark:text-rose-400">*</span> : null}
        </label>
      ) : null}
      <select
        id={fieldId}
        value={value}
        onChange={(e) => {
          const resolved = resolveCatalogSelectValue(e.target.value, options, optionGroups);
          if (resolved !== null) {
            onChange(resolved);
          }
        }}
        aria-label={ariaLabel}
        aria-invalid={hasError ? true : undefined}
        disabled={disabled}
        required={required}
        data-testid={testId}
        className={[
          'min-h-[44px] w-full min-w-0 rounded-md border bg-white px-3 py-2 text-sm text-slate-900 transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
          'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-60',
          'dark:bg-slate-900 dark:text-slate-100 dark:disabled:bg-slate-800',
          hasError
            ? 'border-rose-500 dark:border-rose-400'
            : 'border-slate-300 dark:border-slate-700',
        ].join(' ')}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
        {optionGroups?.map((group) => (
          <optgroup key={group.groupLabel} label={group.groupLabel}>
            {group.options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {hasError ? (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {trimmedError}
        </p>
      ) : helperText ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{helperText}</p>
      ) : null}
    </div>
  );
}

export function UiToggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  variant = 'checkbox',
  testId,
  className,
}: UiToggleProps): JSX.Element {
  const autoId = useId();

  if (variant === 'switch') {
    return (
      <div
        className={[
          'inline-flex min-h-[44px] items-center gap-2.5',
          disabled ? 'opacity-60' : '',
          className ?? '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <button
          id={autoId}
          type="button"
          role="switch"
          aria-checked={checked}
          disabled={disabled}
          data-testid={testId}
          onClick={() => {
            if (!disabled) {
              onChange(!checked);
            }
          }}
          className={[
            'relative inline-flex h-6 w-11 shrink-0 items-center rounded border transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60',
            'disabled:cursor-not-allowed',
            checked
              ? 'border-brand bg-brand dark:border-indigo-500 dark:bg-indigo-600'
              : 'border-slate-300 bg-slate-200 dark:border-slate-600 dark:bg-slate-700',
          ].join(' ')}
        >
          <span
            aria-hidden="true"
            className={[
              'inline-block h-4 w-4 rounded-sm bg-white shadow transition-transform',
              checked ? 'translate-x-5' : 'translate-x-1',
            ].join(' ')}
          />
        </button>
        <label htmlFor={autoId} className="min-w-0 cursor-pointer select-none">
          <span className="block text-xs font-medium text-slate-800 dark:text-slate-100">
            {label}
          </span>
          {description ? (
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              {description}
            </span>
          ) : null}
        </label>
      </div>
    );
  }

  return (
    <label
      htmlFor={autoId}
      className={[
        'inline-flex min-h-[44px] cursor-pointer items-center gap-2 select-none',
        disabled ? 'cursor-not-allowed opacity-60' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <input
        id={autoId}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        data-testid={testId}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 shrink-0 rounded border-slate-300 text-brand focus:ring-brand dark:border-slate-600 dark:bg-slate-800"
      />
      <span className="min-w-0">
        <span className="block text-xs font-medium text-slate-800 dark:text-slate-100">
          {label}
        </span>
        {description ? (
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}
