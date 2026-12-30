/**
 * Reusable masked secret input that suppresses browser password-manager save prompts (REQ-098).
 * Uses type="text" with CSS text-security disc masking and password-manager ignore hints.
 * NOTE: Do NOT use this for Vault Master Passphrase login/create forms.
 */
import { Eye, EyeOff } from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';

export interface MaskedSecretInputProps {
  readonly id?: string;
  readonly name?: string;
  readonly value: string;
  readonly onChange: (nextValue: string) => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly wrapperClassName?: string;
  readonly ariaLabel?: string;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}

export function MaskedSecretInput({
  id,
  name,
  value,
  onChange,
  placeholder,
  disabled = false,
  className = '',
  wrapperClassName = 'w-full',
  ariaLabel,
  onKeyDown,
}: MaskedSecretInputProps) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className={`relative flex items-center ${wrapperClassName}`}>
      <input
        id={id}
        name={name ?? 'shokoban-nonlogin-secret'}
        type="text"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        data-1p-ignore="true"
        data-lpignore="true"
        data-bwignore="true"
        className={`w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 pr-11 text-xs ${revealed ? '' : '[-webkit-text-security:disc]'} ${className}`}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => setRevealed((prev) => !prev)}
        aria-label={revealed ? '入力値を隠す' : '入力値を表示する'}
        title={revealed ? '入力値を隠す' : '入力値を表示する'}
        className="absolute right-0.5 inline-flex h-[40px] w-[40px] items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-100 disabled:opacity-40"
      >
        {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
