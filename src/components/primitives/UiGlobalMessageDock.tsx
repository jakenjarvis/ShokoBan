/**
 * 純粋基礎 UI 部品: UiGlobalMessageDock
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Info,
  X,
} from 'lucide-react';
import type { JSX, ReactNode } from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiButton, UiIconButton } from './UiButton';
import type {
  UiGlobalMessageDockProps,
  UiGlobalMessageItem,
  UiGlobalMessageTone,
} from './uiGlobalMessageDock.contract';

const TONE_ROW_CLASS_MAP: Readonly<Record<UiGlobalMessageTone, string>> = {
  info: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-100',
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-100',
  warn: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-100',
  error:
    'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/70 dark:text-rose-100',
};

function renderToneIcon(tone: UiGlobalMessageTone): ReactNode {
  switch (tone) {
    case 'success':
      return (
        <CheckCircle2
          className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
      );
    case 'warn':
      return (
        <AlertTriangle
          className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden="true"
        />
      );
    case 'error':
      return (
        <AlertCircle
          className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
          aria-hidden="true"
        />
      );
    default:
      return (
        <Info className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
      );
  }
}

export function UiGlobalMessageDock({
  messages,
  mode,
  onChangeMode,
  onDismissMessage,
  onDismissAll,
  sidebarInsetPx,
  testId,
}: UiGlobalMessageDockProps): JSX.Element | null {
  const latest: UiGlobalMessageItem | undefined = messages[0];
  if (mode === 'hidden' || !latest) {
    return null;
  }

  const safeInsetPx = Number.isFinite(sidebarInsetPx) ? Math.max(0, Math.round(sidebarInsetPx)) : 0;
  const hasDismissible = messages.some((item) => item.dismissible);

  if (mode === 'collapsed') {
    return (
      <section
        aria-label="お知らせメッセージ（折りたたみ中）"
        aria-live="polite"
        data-testid={testId}
        style={{
          zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock,
          left: `${safeInsetPx}px`,
          right: '0px',
        }}
        className="fixed top-[52px] flex min-h-[44px] items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-1 shadow-sm backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {renderToneIcon(latest.tone)}
          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            全 {messages.length} 件
          </span>
          <span
            className="min-w-0 flex-1 truncate text-xs text-slate-800 dark:text-slate-100"
            title={latest.text}
          >
            {latest.text}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <UiButton
            variant="ghost"
            size="sm"
            leadingIcon={<ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onChangeMode('expanded')}
          >
            展開
          </UiButton>
          <UiIconButton
            variant="ghost"
            size="sm"
            icon={<EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
            ariaLabel="メッセージ表示エリアを一時非表示にする"
            onClick={() => onChangeMode('hidden')}
          />
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="お知らせメッセージ"
      aria-live="polite"
      data-testid={testId}
      style={{
        zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock,
        left: `${safeInsetPx}px`,
        right: '0px',
      }}
      className="fixed top-[52px] border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95"
    >
      <div className="flex items-start gap-2 px-3 py-1">
        <div className="max-h-[108px] min-w-0 flex-1 space-y-1 overflow-y-auto overscroll-contain py-0.5">
          {messages.map((item) => (
            <div
              key={item.id}
              className={[
                'flex min-h-[44px] flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs',
                TONE_ROW_CLASS_MAP[item.tone],
              ].join(' ')}
            >
              <div className="flex min-w-[160px] flex-1 items-start gap-2">
                {renderToneIcon(item.tone)}
                <p className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">{item.text}</p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1">
                {item.actionLabel && item.onAction ? (
                  <UiButton variant="secondary" size="sm" onClick={item.onAction}>
                    {item.actionLabel}
                  </UiButton>
                ) : null}
                {item.dismissible ? (
                  <button
                    type="button"
                    data-dismiss-message-id={item.id}
                    aria-label="このメッセージを閉じる"
                    onClick={() => onDismissMessage(item.id)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-slate-600 transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:text-slate-300 dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1 pt-0.5">
          <UiIconButton
            variant="ghost"
            size="sm"
            icon={<ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />}
            ariaLabel="メッセージを1行へ折りたたむ"
            onClick={() => onChangeMode('collapsed')}
          />
          <UiIconButton
            variant="ghost"
            size="sm"
            icon={<EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
            ariaLabel="メッセージ表示エリアを隠す"
            onClick={() => onChangeMode('hidden')}
          />
          {hasDismissible && messages.length > 1 ? (
            <UiButton variant="ghost" size="sm" onClick={onDismissAll}>
              すべて閉じる
            </UiButton>
          ) : null}
        </div>
      </div>
    </section>
  );
}
