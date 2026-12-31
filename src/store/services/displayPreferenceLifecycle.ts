/**
 * 純粋ストアサービス: 未解錠・解錠・ロック横断の非機密表示プリファレンス同期ライフサイクル
 * 所属抽象層: pure-logic-boundary (store-services)
 * 要件: REQ-189
 *
 * NOTE: `adapters/` を直接参照せず構造的ポート（DisplayPreferenceSyncPort）経由で同期し、
 * アーキテクチャ純粋層境界（src/store/services -> adapters 禁止）を厳守する。
 */
import type { Result } from '../../domain/common/contracts';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import type { LocalDisplayPreferences } from '../../domain/config/vaultConfigPolicy.contract';
import { createInitialGlobalPayload, type GlobalVaultPayload } from '../contracts';

export interface DisplayPreferenceSyncPort {
  loadOrDefault(): LocalDisplayPreferences;
  save(prefs: LocalDisplayPreferences): Result<void>;
}

/**
 * 起動時または新規金庫作成時の初期 GlobalVaultPayload を構築する。
 * `overridePrefs` が指定された場合はそれを優先し、未指定時は `prefStore.loadOrDefault()` を適用する。
 */
export function buildInitialGlobalPayloadWithDisplayPrefs(
  prefStore: DisplayPreferenceSyncPort,
  overridePrefs?: Partial<LocalDisplayPreferences>,
): GlobalVaultPayload {
  const base = createInitialGlobalPayload();
  const persisted = prefStore.loadOrDefault();
  const darkMode =
    typeof overridePrefs?.darkMode === 'boolean' ? overridePrefs.darkMode : persisted.darkMode;
  const validatedFontSize =
    overridePrefs?.fontSize !== undefined
      ? vaultConfigPolicy.validateDisplayFontSizeKey(overridePrefs.fontSize)
      : null;
  const fontSize = validatedFontSize?.ok ? validatedFontSize.value : persisted.fontSize;

  return {
    ...base,
    darkMode,
    fontSize,
  };
}

/**
 * 未解錠時・解錠時共通で GlobalVaultPayload に表示設定パッチを適用し、
 * 非機密 2 項目（darkMode / fontSize）のみを `prefStore` へ即時同期する。
 * ストレージ保存に失敗してもメモリ上の表示状態は破壊せず継続する。
 */
export function applyDisplayPreferencePatch(
  current: GlobalVaultPayload,
  patch: Partial<GlobalVaultPayload>,
  prefStore: DisplayPreferenceSyncPort,
): GlobalVaultPayload {
  const nextDarkMode = typeof patch.darkMode === 'boolean' ? patch.darkMode : current.darkMode;
  const fontCheck =
    patch.fontSize !== undefined
      ? vaultConfigPolicy.validateDisplayFontSizeKey(patch.fontSize)
      : null;
  const nextFontSize = fontCheck?.ok ? fontCheck.value : current.fontSize;

  const nextPayload: GlobalVaultPayload = {
    ...current,
    ...patch,
    darkMode: nextDarkMode,
    fontSize: nextFontSize,
  };

  if (patch.darkMode !== undefined || patch.fontSize !== undefined) {
    prefStore.save({
      darkMode: nextDarkMode,
      fontSize: nextFontSize,
    });
  }

  return nextPayload;
}

/**
 * 既存金庫の解錠完了時に、暗号化金庫内の表示設定を優先適用し、
 * 同一の非機密 2 項目を `prefStore` へ同期して次回起動・ロック後の表示一貫性を保つ。
 */
export function mergeUnlockedGlobalPayloadAndSyncDisplayPrefs(
  decryptedGlobal: GlobalVaultPayload,
  prefStore: DisplayPreferenceSyncPort,
): GlobalVaultPayload {
  const validatedFontSize = vaultConfigPolicy.validateDisplayFontSizeKey(decryptedGlobal.fontSize);
  const safeDarkMode =
    typeof decryptedGlobal.darkMode === 'boolean' ? decryptedGlobal.darkMode : false;
  const safeFontSize = validatedFontSize.ok ? validatedFontSize.value : 'md';

  prefStore.save({
    darkMode: safeDarkMode,
    fontSize: safeFontSize,
  });

  return {
    ...decryptedGlobal,
    darkMode: safeDarkMode,
    fontSize: safeFontSize,
  };
}

/**
 * 金庫ロック・ローカル金庫削除時に全機密ペイロードを初期空状態へリセットしつつ、
 * 非機密 2 項目（darkMode / fontSize）のみを保持・同期して画面の明暗・文字サイズ急変を防ぐ。
 */
export function resetGlobalPayloadPreservingDisplayPrefs(
  current: GlobalVaultPayload,
  prefStore: DisplayPreferenceSyncPort,
): GlobalVaultPayload {
  const validatedFontSize = vaultConfigPolicy.validateDisplayFontSizeKey(current.fontSize);
  const preservedPrefs: LocalDisplayPreferences = {
    darkMode: typeof current.darkMode === 'boolean' ? current.darkMode : false,
    fontSize: validatedFontSize.ok ? validatedFontSize.value : 'md',
  };

  prefStore.save(preservedPrefs);

  return {
    ...createInitialGlobalPayload(),
    darkMode: preservedPrefs.darkMode,
    fontSize: preservedPrefs.fontSize,
  };
}
