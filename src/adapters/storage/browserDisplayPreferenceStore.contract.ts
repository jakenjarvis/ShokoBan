/**
 * IF契約 B-17: BrowserDisplayPreferenceStore (Rev.1)
 * 参照IF定義書: docs/interfaces/B17-browser-display-preference-store.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 * 要件: REQ-189
 *
 * 未解錠時および起動直後の表示整合のため、非機密 2 項目（darkMode / fontSize）のみを
 * ブラウザローカル記憶（localStorage 相当）へ安全読み書き・消去する同期境界アダプタ契約。
 */
import type { Result } from '../../domain/common/contracts';
import type { LocalDisplayPreferences } from '../../domain/config/vaultConfigPolicy.contract';

export interface KeyValueStoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface BrowserDisplayPreferenceStoreDeps {
  /** 未指定時は利用可能なブラウザ localStorage を参照（非対応/例外時は安全フォールバック） */
  readonly storage?: KeyValueStoragePort | null;
  /** 未指定時は D-30 正本定数 DISPLAY_PREFERENCE_STORAGE_KEY を使用 */
  readonly storageKey?: string;
}

export interface BrowserDisplayPreferenceStore {
  /** 保存済みの非機密表示プリファレンスを読み込む（未保存時は ok(null)、破損時は INVALID_INPUT、I/O 障害時は EXTERNAL_IO_ERROR） */
  load(): Result<LocalDisplayPreferences | null>;
  /** 起動時初期化向けの例外ゼロ読込（未保存・破損・I/O 障害のいずれも D-30 既定値を返却） */
  loadOrDefault(): LocalDisplayPreferences;
  /** 非機密 2 項目のみを D-30 経由で厳密シリアライズして保存する（余剰/PII フィールドは保存前に完全遮断） */
  save(prefs: LocalDisplayPreferences): Result<void>;
  /** 専用ストレージキーのみを削除する */
  clear(): Result<void>;
}
