/**
 * 実装: A-01 ClientBootstrapAndErrorBoundary
 * 参照IF定義書: docs/interfaces/A01-client-bootstrap-error-boundary.md
 * 所属抽象層: survival-arbiter (client-bootstrap)
 */

import React from 'react';
import type {
  ClientBootstrapBoundary,
  ClientBootstrapConfig,
  ClientBootstrapDomPort,
  ClientErrorBoundaryProps,
  FatalRecoveryAction,
} from './clientBootstrap.contract';

interface ClientErrorBoundaryState {
  readonly hasError: boolean;
  readonly sanitizedErrorCode: string;
}

const KNOWN_ERROR_CLASS_TO_CODE: Readonly<Record<string, string>> = {
  TypeError: 'FATAL_TYPE_ERROR',
  RangeError: 'FATAL_RANGE_ERROR',
  SyntaxError: 'FATAL_SYNTAX_ERROR',
  ReferenceError: 'FATAL_REFERENCE_ERROR',
  URIError: 'FATAL_URI_ERROR',
  DOMException: 'FATAL_DOM_EXCEPTION',
};

/**
 * 致命例外から生メッセージ・実名・パスフレーズ・URLフラグメント(#key=)を完全に除去し、
 * 安全な固定形式のエラーコードのみを返す。
 */
export function sanitizeFatalErrorCode(error: unknown): string {
  if (error instanceof Error) {
    const mapped = KNOWN_ERROR_CLASS_TO_CODE[error.name];
    if (mapped) {
      return mapped;
    }
    return 'FATAL_UI_RENDER_ERROR';
  }
  return 'FATAL_UNKNOWN_ERROR';
}

export class ClientErrorBoundary extends React.Component<
  ClientErrorBoundaryProps,
  ClientErrorBoundaryState
> {
  constructor(props: ClientErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      sanitizedErrorCode: 'FATAL_NONE',
    };
  }

  static getDerivedStateFromError(error: unknown): ClientErrorBoundaryState {
    return {
      hasError: true,
      sanitizedErrorCode: sanitizeFatalErrorCode(error),
    };
  }

  override componentDidCatch(error: unknown): void {
    const code = sanitizeFatalErrorCode(error);
    this.props.onFatalCaptured?.(code);
  }

  public triggerRecoveryAction(action: FatalRecoveryAction): void {
    this.props.onRecoveryAction(action);
  }

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children ?? null;
    }

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h1 className="text-base font-bold text-red-700 dark:text-red-400">
            画面の表示中に予期しないエラーが発生しました
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            個人情報保護のため詳細な例外内容は非表示にしています。以下の復旧操作を選択してください。
          </p>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
            診断コード: {this.state.sanitizedErrorCode}
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => this.triggerRecoveryAction({ kind: 'reload-safe' })}
              className="min-h-[44px] px-4 rounded-lg bg-[#1E3A5F] text-white text-xs font-semibold"
            >
              安全に再読み込みする
            </button>
            <button
              type="button"
              onClick={() => this.triggerRecoveryAction({ kind: 'lock-and-clear-ram' })}
              className="min-h-[44px] px-4 rounded-lg border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 text-xs font-semibold"
            >
              金庫をロックしてメモリを消去する
            </button>
            <button
              type="button"
              onClick={() => this.triggerRecoveryAction({ kind: 'export-diagnostics-redacted' })}
              className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
            >
              機密除外済みの診断情報を出力する
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export function createClientBootstrapBoundary(
  domPort: ClientBootstrapDomPort,
): ClientBootstrapBoundary {
  return {
    mount(config: ClientBootstrapConfig): void {
      const target = domPort.getElementById(config.rootElementId);
      if (!target) {
        domPort.renderMissingRootFallback(
          'アプリケーションの起動先要素が見つかりませんでした。ページを再読み込みしてください。',
        );
        return;
      }
      domPort.mountReactTree(target, config);
    },
  };
}
