/**
 * Phase 5 (Red) テスト: B-17 BrowserDisplayPreferenceStore (Rev.1)
 * SSOT: docs/interfaces/B17-browser-display-preference-store.md
 * テスト設計: docs/test-designs/v26-visual-verify-and-defect-remediation.md (B17-C01..C05, B17-F01..F06)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LOCAL_DISPLAY_PREFERENCES,
  DISPLAY_PREFERENCE_STORAGE_KEY,
  LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH,
  type LocalDisplayPreferences,
} from '../../../domain/config/vaultConfigPolicy.contract';
import { createBrowserDisplayPreferenceStore } from '../browserDisplayPreferenceStore';
import type { KeyValueStoragePort } from '../browserDisplayPreferenceStore.contract';

function createMemoryStorage(initialEntries?: Record<string, string>): {
  readonly port: KeyValueStoragePort;
  readonly map: Map<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initialEntries ?? {}));
  const port: KeyValueStoragePort = {
    getItem: (key: string) => (map.has(key) ? (map.get(key) ?? null) : null),
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
  return { port, map };
}

describe('B-17: BrowserDisplayPreferenceStore (REQ-189)', () => {
  describe('[Confirmation] 仕様準拠の正規動作 (B17-C01..C05)', () => {
    it('[Confirmation] B17-C01: 未保存ストレージでは load() が ok(null) を返し書込を行わない', () => {
      // Arrange
      const { port, map } = createMemoryStorage();
      const setSpy = vi.spyOn(port, 'setItem');
      const store = createBrowserDisplayPreferenceStore({ storage: port });

      // Act
      const res = store.load();

      // Assert
      expect(res).toEqual({ ok: true, value: null });
      expect(setSpy).not.toHaveBeenCalled();
      expect(map.size).toBe(0);
    });

    it('[Confirmation] B17-C02: save() が規定キーへ厳密 2 キー JSON を保存し load() で完全復元できる', () => {
      // Arrange
      const { port, map } = createMemoryStorage();
      const store = createBrowserDisplayPreferenceStore({ storage: port });

      // Act
      const saveRes = store.save({ darkMode: true, fontSize: 'lg' });
      const loadRes = store.load();

      // Assert
      expect(saveRes).toEqual({ ok: true, value: undefined });
      expect(map.get(DISPLAY_PREFERENCE_STORAGE_KEY)).toBe('{"darkMode":true,"fontSize":"lg"}');
      expect(loadRes).toEqual({ ok: true, value: { darkMode: true, fontSize: 'lg' } });
    });

    it('[Confirmation] B17-C03: loadOrDefault() は未保存時に既定値新規コピー、保存後は保存値を例外なしで返す', () => {
      // Arrange
      const { port } = createMemoryStorage();
      const store = createBrowserDisplayPreferenceStore({ storage: port });

      // Act & Assert (unset)
      const initial = store.loadOrDefault();
      expect(initial).toEqual(DEFAULT_LOCAL_DISPLAY_PREFERENCES);
      expect(initial).not.toBe(DEFAULT_LOCAL_DISPLAY_PREFERENCES);

      // Act & Assert (saved)
      const saveRes = store.save({ darkMode: true, fontSize: 'sm' });
      expect(saveRes.ok).toBe(true);
      expect(store.loadOrDefault()).toEqual({ darkMode: true, fontSize: 'sm' });
    });

    it('[Confirmation] B17-C04: clear() は専用キーのみ削除し無関係キーを完全に保持する', () => {
      // Arrange
      const { port, map } = createMemoryStorage({ 'unrelated.key': 'keep' });
      const store = createBrowserDisplayPreferenceStore({ storage: port });
      store.save({ darkMode: true, fontSize: 'md' });

      // Act
      const clearRes = store.clear();
      const loadRes = store.load();

      // Assert
      expect(clearRes).toEqual({ ok: true, value: undefined });
      expect(loadRes).toEqual({ ok: true, value: null });
      expect(map.get('unrelated.key')).toBe('keep');
    });

    it('[Confirmation] B17-C05: カスタム storageKey 注入時は指定キーのみへ読み書き・削除し既定キーへ触れない', () => {
      // Arrange
      const { port, map } = createMemoryStorage();
      const store = createBrowserDisplayPreferenceStore({
        storage: port,
        storageKey: 'custom.prefs.test',
      });

      // Act
      store.save({ darkMode: false, fontSize: 'lg' });

      // Assert
      expect(map.has(DISPLAY_PREFERENCE_STORAGE_KEY)).toBe(false);
      expect(map.get('custom.prefs.test')).toBe('{"darkMode":false,"fontSize":"lg"}');
      expect(store.load()).toEqual({ ok: true, value: { darkMode: false, fontSize: 'lg' } });

      expect(store.clear()).toEqual({ ok: true, value: undefined });
      expect(map.has('custom.prefs.test')).toBe(false);
    });
  });

  describe('[Falsification] 破壊的テスト・障害・ゼロ PII 境界 (B17-F01..F06)', () => {
    it.each(['', '   '])(
      '[Falsification #1/#7] B17-F01: 空白 storageKey (%j) はストレージ無呼出で INVALID_INPUT (field=storageKey) を返し loadOrDefault は既定値コピーを返す',
      (blankKey) => {
        // Arrange
        const port: KeyValueStoragePort = {
          getItem: vi.fn(() => null),
          setItem: vi.fn(),
          removeItem: vi.fn(),
        };
        const store = createBrowserDisplayPreferenceStore({
          storage: port,
          storageKey: blankKey,
        });

        // Act
        const loadRes = store.load();
        const saveRes = store.save({ darkMode: true, fontSize: 'md' });
        const clearRes = store.clear();
        const safeFallback = store.loadOrDefault();

        // Assert
        for (const res of [loadRes, saveRes, clearRes]) {
          expect(res.ok).toBe(false);
          if (!res.ok) {
            expect(res.error.code).toBe('INVALID_INPUT');
            expect(res.error.field).toBe('storageKey');
          }
        }
        expect(port.getItem).not.toHaveBeenCalled();
        expect(port.setItem).not.toHaveBeenCalled();
        expect(port.removeItem).not.toHaveBeenCalled();
        expect(safeFallback).toEqual(DEFAULT_LOCAL_DISPLAY_PREFERENCES);
        expect(safeFallback).not.toBe(DEFAULT_LOCAL_DISPLAY_PREFERENCES);
      },
    );

    it.each<readonly [string, string]>([
      ['空文字', ''],
      ['空白のみ', '   '],
      ['破損 JSON', '{bad'],
      ['プロトタイプ汚染 JSON', '{"__proto__":{"polluted":true},"darkMode":true,"fontSize":"md"}'],
      ['上限超過文字列', 'a'.repeat(LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH + 1)],
    ])(
      '[Falsification #1/#3] B17-F02: getItem が不正値 (%s) を返すとき load() は INVALID_INPUT を返し ok(null) へ誤変換しない',
      (_label, rawValue) => {
        // Arrange
        const { port } = createMemoryStorage({ [DISPLAY_PREFERENCE_STORAGE_KEY]: rawValue });
        const store = createBrowserDisplayPreferenceStore({ storage: port });

        // Act
        const loadRes = store.load();
        const safeFallback = store.loadOrDefault();

        // Assert
        expect(loadRes.ok).toBe(false);
        if (!loadRes.ok) {
          expect(loadRes.error.code).toBe('INVALID_INPUT');
        }
        expect(safeFallback).toEqual(DEFAULT_LOCAL_DISPLAY_PREFERENCES);
      },
    );

    it('[Falsification #8] B17-F03: storage=null および SecurityError 例外環境で未捕捉例外ゼロ・EXTERNAL_IO_ERROR・loadOrDefault 既定値フォールバックを満たす', () => {
      // Case 1: storage: null
      const nullStore = createBrowserDisplayPreferenceStore({ storage: null });
      for (const res of [
        nullStore.load(),
        nullStore.save({ darkMode: true, fontSize: 'lg' }),
        nullStore.clear(),
      ]) {
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('EXTERNAL_IO_ERROR');
      }
      expect(nullStore.loadOrDefault()).toEqual(DEFAULT_LOCAL_DISPLAY_PREFERENCES);

      // Case 2: SecurityError throwing storage
      const secErr = new DOMException('blocked', 'SecurityError');
      const blockedPort: KeyValueStoragePort = {
        getItem: () => {
          throw secErr;
        },
        setItem: () => {
          throw secErr;
        },
        removeItem: () => {
          throw secErr;
        },
      };
      const blockedStore = createBrowserDisplayPreferenceStore({ storage: blockedPort });
      for (const res of [
        blockedStore.load(),
        blockedStore.save({ darkMode: true, fontSize: 'md' }),
        blockedStore.clear(),
      ]) {
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('EXTERNAL_IO_ERROR');
      }
      expect(blockedStore.loadOrDefault()).toEqual(DEFAULT_LOCAL_DISPLAY_PREFERENCES);
    });

    it('[Falsification #8] B17-F04: QuotaExceededError は EXTERNAL_IO_ERROR へ潰さず QUOTA_EXCEEDED を返す', () => {
      // Arrange
      const quotaPort: KeyValueStoragePort = {
        getItem: () => null,
        setItem: () => {
          throw new DOMException('quota exceeded', 'QuotaExceededError');
        },
        removeItem: vi.fn(),
      };
      const store = createBrowserDisplayPreferenceStore({ storage: quotaPort });

      // Act
      const res = store.save({ darkMode: true, fontSize: 'md' });

      // Assert
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('QUOTA_EXCEEDED');
      }
    });

    it('[Falsification #11] B17-F05: 余剰 PII 混入入力は非機密 2 キーのみ保存し、不正型は setItem 未呼出で INVALID_INPUT を返す', () => {
      // Arrange
      const { port } = createMemoryStorage();
      const setSpy = vi.spyOn(port, 'setItem');
      const store = createBrowserDisplayPreferenceStore({ storage: port });

      // Act 1: extra PII keys
      const pollutedSave = store.save({
        darkMode: false,
        fontSize: 'sm',
        passphrase: 'top-secret',
        caseTitle: '架空事案',
      } as unknown as LocalDisplayPreferences);

      // Assert 1
      expect(pollutedSave).toEqual({ ok: true, value: undefined });
      expect(setSpy).toHaveBeenCalledTimes(1);
      expect(setSpy).toHaveBeenLastCalledWith(
        DISPLAY_PREFERENCE_STORAGE_KEY,
        '{"darkMode":false,"fontSize":"sm"}',
      );

      // Act 2: invalid darkMode type
      setSpy.mockClear();
      const invalidSave = store.save({
        darkMode: 'yes',
        fontSize: 'sm',
      } as unknown as LocalDisplayPreferences);

      // Assert 2
      expect(invalidSave.ok).toBe(false);
      if (!invalidSave.ok) {
        expect(invalidSave.error.code).toBe('INVALID_INPUT');
        expect(invalidSave.error.field).toBe('darkMode');
      }
      expect(setSpy).not.toHaveBeenCalled();
    });

    it('[Falsification #4/#8] B17-F06: 単一キー隔離を維持し removeItem 一般例外は EXTERNAL_IO_ERROR で捕捉する', () => {
      // Arrange (isolation)
      const { port, map } = createMemoryStorage({ 'other.app.key': 'preserve' });
      const store = createBrowserDisplayPreferenceStore({ storage: port });

      // Act
      store.save({ darkMode: true, fontSize: 'lg' });
      store.clear();

      // Assert
      expect(map.get('other.app.key')).toBe('preserve');
      expect(map.has(DISPLAY_PREFERENCE_STORAGE_KEY)).toBe(false);

      // Arrange (removeItem general error)
      const failingClearPort: KeyValueStoragePort = {
        getItem: () => null,
        setItem: vi.fn(),
        removeItem: () => {
          throw new Error('storage unavailable');
        },
      };
      const failingStore = createBrowserDisplayPreferenceStore({ storage: failingClearPort });
      const clearRes = failingStore.clear();
      expect(clearRes.ok).toBe(false);
      if (!clearRes.ok) {
        expect(clearRes.error.code).toBe('EXTERNAL_IO_ERROR');
      }
    });

    it('[White-Box Falsification] WB-V26-03: storageKey 前後空白が save/load/clear 全メソッドで一貫トリムされ storage:undefined 注入時も例外を投げない', () => {
      const { port, map } = createMemoryStorage();
      const store = createBrowserDisplayPreferenceStore({
        storage: port,
        storageKey: '  trimmed.prefs.key  ',
      });

      expect(store.save({ darkMode: true, fontSize: 'sm' })).toEqual({
        ok: true,
        value: undefined,
      });
      expect(map.has('trimmed.prefs.key')).toBe(true);
      expect(map.has('  trimmed.prefs.key  ')).toBe(false);
      expect(store.load()).toEqual({ ok: true, value: { darkMode: true, fontSize: 'sm' } });
      expect(store.clear()).toEqual({ ok: true, value: undefined });
      expect(map.has('trimmed.prefs.key')).toBe(false);

      const defaultUndefinedStore = createBrowserDisplayPreferenceStore({ storage: undefined });
      expect(() => defaultUndefinedStore.loadOrDefault()).not.toThrow();
      expect(defaultUndefinedStore.loadOrDefault()).toEqual(DEFAULT_LOCAL_DISPLAY_PREFERENCES);
    });

    it('[White-Box Falsification] WB-V26-04: 旧ブラウザ互換 Quota 例外 (code=22/1014, NS_ERROR_DOM_QUOTA_REACHED) を QUOTA_EXCEEDED に正規化し、不正入力は setItem 前に INVALID_INPUT で拒否する', () => {
      const quotaErrors: readonly unknown[] = [
        { name: 'NS_ERROR_DOM_QUOTA_REACHED' },
        { code: 22 },
        { code: 1014 },
      ];
      for (const errObj of quotaErrors) {
        const setSpy = vi.fn(() => {
          throw errObj;
        });
        const store = createBrowserDisplayPreferenceStore({
          storage: {
            getItem: () => null,
            setItem: setSpy,
            removeItem: vi.fn(),
          },
        });

        // Invalid payload must fail with INVALID_INPUT BEFORE touching storage.setItem
        const invalidRes = store.save({
          darkMode: true,
          fontSize: 'xl',
        } as unknown as LocalDisplayPreferences);
        expect(invalidRes.ok).toBe(false);
        if (!invalidRes.ok) {
          expect(invalidRes.error.code).toBe('INVALID_INPUT');
          expect(invalidRes.error.field).toBe('fontSize');
        }
        expect(setSpy).not.toHaveBeenCalled();

        // Valid payload hits storage and maps legacy error to QUOTA_EXCEEDED
        const quotaRes = store.save({ darkMode: true, fontSize: 'md' });
        expect(quotaRes.ok).toBe(false);
        if (!quotaRes.ok) {
          expect(quotaRes.error.code).toBe('QUOTA_EXCEEDED');
        }
        expect(setSpy).toHaveBeenCalledTimes(1);
      }
    });
  });
});
