/**
 * 実装 B-17: BrowserDisplayPreferenceStore (Rev.1)
 * 参照IF定義書: docs/interfaces/B17-browser-display-preference-store.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 * 要件: REQ-189
 */
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import {
  DEFAULT_LOCAL_DISPLAY_PREFERENCES,
  DISPLAY_PREFERENCE_STORAGE_KEY,
  type LocalDisplayPreferences,
} from '../../domain/config/vaultConfigPolicy.contract';
import type {
  BrowserDisplayPreferenceStore,
  BrowserDisplayPreferenceStoreDeps,
  KeyValueStoragePort,
} from './browserDisplayPreferenceStore.contract';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string, field?: string): Result<T> {
  return {
    ok: false,
    error: field ? { code, message, field } : { code, message },
  };
}

function resolveDefaultBrowserStorage(): KeyValueStoragePort | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    const candidate = globalThis.localStorage;
    if (
      !candidate ||
      typeof candidate.getItem !== 'function' ||
      typeof candidate.setItem !== 'function' ||
      typeof candidate.removeItem !== 'function'
    ) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

function isQuotaExceededError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const maybeDomError = error as { name?: unknown; code?: unknown };
  if (
    maybeDomError.name === 'QuotaExceededError' ||
    maybeDomError.name === 'NS_ERROR_DOM_QUOTA_REACHED'
  ) {
    return true;
  }
  return maybeDomError.code === 22 || maybeDomError.code === 1014;
}

function resolveValidatedStorageKey(deps?: BrowserDisplayPreferenceStoreDeps): Result<string> {
  if (deps?.storageKey === undefined) {
    return ok(DISPLAY_PREFERENCE_STORAGE_KEY);
  }
  if (typeof deps.storageKey !== 'string' || deps.storageKey.trim().length === 0) {
    return err('INVALID_INPUT', 'storageKey は空文字・空白のみにできません。', 'storageKey');
  }
  return ok(deps.storageKey.trim());
}

export function createBrowserDisplayPreferenceStore(
  deps?: BrowserDisplayPreferenceStoreDeps,
): BrowserDisplayPreferenceStore {
  const hasExplicitStorage = deps !== undefined && 'storage' in deps;

  const getStorage = (): KeyValueStoragePort | null => {
    if (hasExplicitStorage) {
      return deps?.storage ?? null;
    }
    return resolveDefaultBrowserStorage();
  };

  const load = (): Result<LocalDisplayPreferences | null> => {
    const keyRes = resolveValidatedStorageKey(deps);
    if (!keyRes.ok) {
      return keyRes;
    }
    const storage = getStorage();
    if (!storage) {
      return err(
        'EXTERNAL_IO_ERROR',
        'ブラウザのローカルストレージが利用できないため表示設定を読み込めませんでした。',
      );
    }

    let raw: string | null;
    try {
      raw = storage.getItem(keyRes.value);
    } catch {
      return err(
        'EXTERNAL_IO_ERROR',
        'ローカルストレージからの表示設定読み込み中に例外が発生しました。',
      );
    }

    if (raw === null) {
      return ok(null);
    }
    return vaultConfigPolicy.parseLocalDisplayPreferencesJson(raw);
  };

  return {
    load,

    loadOrDefault(): LocalDisplayPreferences {
      const loaded = load();
      if (loaded.ok && loaded.value !== null) {
        return { ...loaded.value };
      }
      return { ...DEFAULT_LOCAL_DISPLAY_PREFERENCES };
    },

    save(prefs: LocalDisplayPreferences): Result<void> {
      const keyRes = resolveValidatedStorageKey(deps);
      if (!keyRes.ok) {
        return keyRes;
      }
      const serialized = vaultConfigPolicy.serializeLocalDisplayPreferences(prefs);
      if (!serialized.ok) {
        return serialized;
      }
      const storage = getStorage();
      if (!storage) {
        return err(
          'EXTERNAL_IO_ERROR',
          'ブラウザのローカルストレージが利用できないため表示設定を保存できませんでした。',
        );
      }

      try {
        storage.setItem(keyRes.value, serialized.value);
        return ok(undefined);
      } catch (caught) {
        if (isQuotaExceededError(caught)) {
          return err(
            'QUOTA_EXCEEDED',
            'ブラウザの保存容量上限に達したため表示設定を保存できませんでした。',
          );
        }
        return err(
          'EXTERNAL_IO_ERROR',
          'ローカルストレージへの表示設定書き込み中に例外が発生しました。',
        );
      }
    },

    clear(): Result<void> {
      const keyRes = resolveValidatedStorageKey(deps);
      if (!keyRes.ok) {
        return keyRes;
      }
      const storage = getStorage();
      if (!storage) {
        return err(
          'EXTERNAL_IO_ERROR',
          'ブラウザのローカルストレージが利用できないため表示設定を消去できませんでした。',
        );
      }
      try {
        storage.removeItem(keyRes.value);
        return ok(undefined);
      } catch {
        return err('EXTERNAL_IO_ERROR', 'ローカルストレージの表示設定消去中に例外が発生しました。');
      }
    },
  };
}

export const browserDisplayPreferenceStore: BrowserDisplayPreferenceStore =
  createBrowserDisplayPreferenceStore();
