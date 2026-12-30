/**
 * UI共通安全クリップボード補助ヘルパー
 * 所属抽象層: orchestrator (components/ui)
 * 責務: 権限拒否（DOMException）・非対応環境を含め例外送出せず型安全な結果でクリップボードコピーを行う。
 */

export type SafeClipboardResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly errorMessage: string };

export interface SafeClipboardDeps {
  readonly clipboard?: {
    writeText(text: string): Promise<void>;
  };
}

export async function safeCopyToClipboard(
  text: string,
  deps?: SafeClipboardDeps,
): Promise<SafeClipboardResult> {
  const clipboard =
    deps !== undefined
      ? deps.clipboard
      : typeof navigator !== 'undefined'
        ? navigator.clipboard
        : undefined;

  if (!clipboard || typeof clipboard.writeText !== 'function') {
    return {
      ok: false,
      errorMessage:
        'この環境ではクリップボードへの自動コピーに対応していません。テキストを手動で選択してコピーしてください。',
    };
  }

  try {
    await clipboard.writeText(text);
    return { ok: true };
  } catch (error) {
    const detail = error instanceof Error && error.message.trim() ? `（${error.message}）` : '';
    return {
      ok: false,
      errorMessage: `クリップボードへのコピーに失敗しました${detail}。ブラウザ権限を確認するか手動でコピーしてください。`,
    };
  }
}
