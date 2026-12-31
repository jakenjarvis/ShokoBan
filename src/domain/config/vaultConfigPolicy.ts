/**
 * 実装 D-30: VaultConfigPolicy
 * 参照IF定義書: docs/interfaces/D30-vault-config-policy.md
 * 所属抽象層: pure-logic-boundary (domain-config)
 */
import type { Result, ThemeMode } from '../common/contracts';
import {
  ARGON2_ITERATIONS_BOUNDS,
  ARGON2_MEMORY_KIB_BOUNDS,
  ARGON2_PARALLELISM_BOUNDS,
  type Argon2Params,
  type Argon2PresetDefinition,
  type Argon2PresetId,
  AUTO_LOCK_MINUTES_BOUNDS,
  type AutoLockPresetDescriptor,
  BACKGROUND_LOCK_POLICY_MS,
  type BackgroundLockEvaluation,
  type BackgroundLockEvaluationInput,
  type BackgroundLockPolicy,
  type BackgroundLockPolicyDescriptor,
  type ByoFirebasePublicConfig,
  DEFAULT_LOCAL_DISPLAY_PREFERENCES,
  DISPLAY_FONT_SIZE_CATALOG,
  DISPLAY_PREFERENCE_STORAGE_KEY,
  type DisplayFontSizeKey,
  type DisplayFontSizeOptionDescriptor,
  FONT_SIZE_PRESET_PX,
  type FontSizePreset,
  LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH,
  type LocalDisplayPreferences,
  type LockModeDescriptor,
  type ProtectedActionReauthDecision,
  type ProtectedActionReauthInput,
  type ProtectedSessionAction,
  REAUTH_TIMEOUT_PRESET_MS,
  type ReauthSessionEvaluation,
  type ReauthSessionEvaluationInput,
  type ReauthTimeoutPreset,
  type ReauthTimeoutPresetDescriptor,
  type ReauthTransitionRequirement,
  type ResolvedFontSizePreset,
  type ResolvedThemeTransitionTiming,
  type RootFontSizePx,
  type SecurityTimerRoleComparison,
  THEME_TRANSITION_TIMING_MS,
  type VaultConfigPolicy,
  type VaultRuntimeConfig,
} from './vaultConfigPolicy.contract';

export {
  DEFAULT_LOCAL_DISPLAY_PREFERENCES,
  DISPLAY_FONT_SIZE_CATALOG,
  DISPLAY_PREFERENCE_STORAGE_KEY,
  LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH,
};

const VALID_PROTECTED_ACTIONS = new Set<ProtectedSessionAction>([
  'reveal-real-names',
  'dismiss-privacy-cover',
  'approve-ai-soft-delete',
  'irreversible-delete',
]);

const LOCK_MODE_DESCRIPTORS: readonly LockModeDescriptor[] = [
  {
    kind: 'privacy-cover',
    label: '一時的に画面を隠す（離席カバー）',
    summary:
      '暗号鍵はメモリに保持したまま画面表示だけを即座に隠します。再認証の有効時間内であればパスフレーズ再入力なしで復帰でき、期限切れ後は再認証が必要です。',
    zeroizesKeysInMemory: false,
    usesReauthWindowOnResume: true,
  },
  {
    kind: 'full-lock',
    label: '金庫を完全にロック（鍵を破棄）',
    summary:
      'メモリ上の暗号鍵をすべて即時消去し、再認証キャッシュも破棄します。再開するには自動ロック後と同様に必ずマスターパスフレーズによる金庫解錠が必要です。',
    zeroizesKeysInMemory: true,
    usesReauthWindowOnResume: false,
  },
] as const;

const ARGON2_PRESETS: readonly Argon2PresetDefinition[] = [
  {
    id: 'mobile-safe-32mib',
    label: '省メモリ・モバイル推奨（32 MiB）',
    description: 'スマートフォンや省メモリ端末向けの安全下限構成（メモリ 32 MiB / 反復 4 回）。',
    params: { memoryKiB: 32768, iterations: 4, parallelism: 1 },
  },
  {
    id: 'standard-64mib',
    label: '標準バランス（64 MiB）',
    description: '一般的な PC・タブレット向けの推奨構成（メモリ 64 MiB / 反復 3 回）。',
    params: { memoryKiB: 65536, iterations: 3, parallelism: 1 },
  },
  {
    id: 'desktop-high-128mib',
    label: '高強度・デスクトップ推奨（128 MiB）',
    description: 'メモリ 8 GiB 以上のデスクトップ向け高強度構成（メモリ 128 MiB / 反復 4 回）。',
    params: { memoryKiB: 131072, iterations: 4, parallelism: 1 },
  },
] as const;

const VALID_FONT_SIZES = new Set<FontSizePreset>(['small-14', 'medium-16', 'large-19']);
const DISPLAY_FONT_OPTION_BY_KEY = new Map<DisplayFontSizeKey, DisplayFontSizeOptionDescriptor>(
  DISPLAY_FONT_SIZE_CATALOG.map((item) => [item.key, item]),
);
const DISPLAY_FONT_OPTION_BY_PRESET = new Map<FontSizePreset, DisplayFontSizeOptionDescriptor>(
  DISPLAY_FONT_SIZE_CATALOG.map((item) => [item.preset, item]),
);
const FORBIDDEN_PROTO_POLLUTION_KEYS = ['__proto__', 'constructor', 'prototype'] as const;
const VALID_THEMES = new Set<ThemeMode>(['light', 'dark', 'system']);
const VALID_OPERATION_MODES = new Set<VaultRuntimeConfig['operationMode']>([
  'mode-a-local',
  'mode-b-byo-cloud',
  'mode-c1-byo-firebase',
  'mode-c2-owner-firebase',
]);

const AUTO_LOCK_PRESETS: readonly AutoLockPresetDescriptor[] = [
  {
    minutes: 5,
    label: '5分で自動ロック（共有端末・外出先向け）',
    shortLabel: '5分',
    description:
      '5分間操作がないとメモリ上の暗号鍵を即時消去（Zeroize）し、金庫を完全ロックします。',
  },
  {
    minutes: 15,
    label: '15分で自動ロック（標準・既定）',
    shortLabel: '15分（標準）',
    description:
      '既定の推奨設定です。15分間の無操作でメモリ上の暗号鍵を消去（Zeroize）して安全にロックします。',
  },
  {
    minutes: 30,
    label: '30分で自動ロック（集中整理向け）',
    shortLabel: '30分',
    description:
      '資料を読み込みながら作業する場合向けです。30分間の無操作で暗号鍵を消去してロックします。',
  },
  {
    minutes: 60,
    label: '60分で自動ロック（長時間確認向け）',
    shortLabel: '60分',
    description:
      '自宅や専有端末で長時間作業する場合向けです。60分間の無操作で暗号鍵を消去してロックします。',
  },
  {
    minutes: 120,
    label: '120分で自動ロック（最長・専有PC向け）',
    shortLabel: '120分',
    description:
      '他者が一切触れない専用端末向けの最長設定です。2時間の無操作で暗号鍵を消去してロックします。',
  },
] as const;

const SECURITY_TIMER_ROLE_COMPARISON: SecurityTimerRoleComparison = {
  autoLockTitle: '自動ロック（暗号鍵の自動消去 / Zeroize）',
  autoLockSummary:
    '一定時間まったく操作がなかったときに、端末の作業メモリから暗号鍵を完全に破棄して金庫を閉じる機能です。',
  autoLockBehavior:
    'タイムアウトすると暗号鍵が Zeroize（ゼロ埋め消去）され、すべての画面が閉じて次回は必ずマスターパスフレーズによる金庫解錠が必要になります。',
  reauthTitle: '再認証タイマー（パスフレーズ確認の猶予時間）',
  reauthSummary:
    '金庫を開いている間に、実名表示への切替や離席カバー解除などでマスターパスフレーズ入力を省略できる時間です。',
  reauthDifferenceNote:
    '再認証タイマーが切れても金庫自体はロックされませんが、自動ロックタイマーが切れると暗号鍵ごと破棄され、再認証キャッシュも同時に失効します。',
} as const;

const REAUTH_TIMEOUT_PRESETS: readonly ReauthTimeoutPresetDescriptor[] = [
  {
    preset: 'always',
    label: '毎回確認（共有PC向け・最も厳格）',
    shortLabel: '毎回確認',
    description:
      '共有PCや外出先など他者が画面を見る可能性がある環境向けです。ゴミ箱からの完全消去や重要な操作のたびにマスターパスフレーズを再入力します。',
    ttlMs: REAUTH_TIMEOUT_PRESET_MS.always,
    strictnessRank: 0,
  },
  {
    preset: '5m',
    label: '5分間有効（既定・標準バランス）',
    shortLabel: '5分間有効',
    description:
      '既定の標準設定です。一度パスフレーズ確認を通過すると5分間は連続操作で再入力を省略でき、時間経過後に自動で再確認へ戻ります。',
    ttlMs: REAUTH_TIMEOUT_PRESET_MS['5m'],
    strictnessRank: 1,
  },
  {
    preset: '15m',
    label: '15分間有効（集中作業向け）',
    shortLabel: '15分間有効',
    description:
      '複数の整理作業やゴミ箱点検を続けて行うときに適しています。最終確認から15分間は再入力を省略します。',
    ttlMs: REAUTH_TIMEOUT_PRESET_MS['15m'],
    strictnessRank: 2,
  },
  {
    preset: '30m',
    label: '30分間有効（長時間整理向け）',
    shortLabel: '30分間有効',
    description:
      '落ち着いた環境でまとまった時間作業する場合向けです。最終確認から30分間は再入力を省略します。',
    ttlMs: REAUTH_TIMEOUT_PRESET_MS['30m'],
    strictnessRank: 3,
  },
  {
    preset: 'until-lock',
    label: '金庫ロックまで無期限（自宅PC向け）',
    shortLabel: '無期限（ロックまで）',
    description:
      '自宅の専用PCなど信頼できる環境向けです。一度確認すれば金庫をロック（または自動ロック）するまで再入力を求めません。ロック時は即座に失効します。',
    ttlMs: REAUTH_TIMEOUT_PRESET_MS['until-lock'],
    strictnessRank: 4,
  },
] as const;

const REAUTH_PRESET_BY_ID = new Map<ReauthTimeoutPreset, ReauthTimeoutPresetDescriptor>(
  REAUTH_TIMEOUT_PRESETS.map((item) => [item.preset, item]),
);

const BACKGROUND_LOCK_POLICIES: readonly BackgroundLockPolicyDescriptor[] = [
  {
    policy: 'disabled',
    label: '切替時はロックしない（無操作タイマーのみ）',
    shortLabel: 'しない',
    description:
      '別タブや他アプリへ移動してもすぐにはロックせず、通常の無操作自動ロックタイマーのみで保護します（タブを閉じると暗号鍵は即時消去されます）。',
    delayMs: BACKGROUND_LOCK_POLICY_MS.disabled,
  },
  {
    policy: 'immediate',
    label: 'タブ切替・非表示で即時ロック（最も厳格）',
    shortLabel: '即時ロック',
    description:
      '共有端末や外出先向けです。別タブへ切り替えたりアプリをバックグラウンドへ移した瞬間に暗号鍵を消去して金庫をロックします。',
    delayMs: BACKGROUND_LOCK_POLICY_MS.immediate,
  },
  {
    policy: '1m',
    label: 'バックグラウンド1分で自動ロック',
    shortLabel: '1分後',
    description:
      '別ウィンドウで資料を確認しつつ安全性を保ちたい場合向けです。画面を離れた状態が1分続くと暗号鍵を消去してロックします。',
    delayMs: BACKGROUND_LOCK_POLICY_MS['1m'],
  },
  {
    policy: '5m',
    label: 'バックグラウンド5分で自動ロック（標準・既定）',
    shortLabel: '5分後（標準）',
    description:
      '既定の標準設定です。他アプリで原本やPDFを確認する短時間の往復を妨げず、5分以上戻らない場合に暗号鍵を消去してロックします。',
    delayMs: BACKGROUND_LOCK_POLICY_MS['5m'],
  },
] as const;

const BACKGROUND_LOCK_POLICY_SET = new Set<BackgroundLockPolicy>(
  BACKGROUND_LOCK_POLICIES.map((item) => item.policy),
);

const FORBIDDEN_SECRET_KEYS = new Set([
  'private_key',
  'privateKey',
  'private_key_id',
  'privateKeyId',
  'client_email',
  'clientEmail',
  'service_account',
  'serviceAccount',
  'client_secret',
  'clientSecret',
]);

const HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const PROJECT_ID_RE = /^[a-z0-9-]+$/i;
const NO_WHITESPACE_RE = /^\S+$/;

function validateArgon2Bounds(params: Argon2Params): Result<Argon2Params> {
  if (
    !params ||
    !Number.isInteger(params.memoryKiB) ||
    params.memoryKiB < ARGON2_MEMORY_KIB_BOUNDS.min ||
    params.memoryKiB > ARGON2_MEMORY_KIB_BOUNDS.max
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: `Argon2idのmemoryKiBは${ARGON2_MEMORY_KIB_BOUNDS.min}〜${ARGON2_MEMORY_KIB_BOUNDS.max}の整数である必要があります。`,
        field: 'argon2.memoryKiB',
      },
    };
  }
  if (
    !Number.isInteger(params.iterations) ||
    params.iterations < ARGON2_ITERATIONS_BOUNDS.min ||
    params.iterations > ARGON2_ITERATIONS_BOUNDS.max
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: `Argon2idのiterationsは${ARGON2_ITERATIONS_BOUNDS.min}〜${ARGON2_ITERATIONS_BOUNDS.max}の整数である必要があります。`,
        field: 'argon2.iterations',
      },
    };
  }
  if (
    !Number.isInteger(params.parallelism) ||
    params.parallelism < ARGON2_PARALLELISM_BOUNDS.min ||
    params.parallelism > ARGON2_PARALLELISM_BOUNDS.max
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: `Argon2idのparallelismは${ARGON2_PARALLELISM_BOUNDS.min}〜${ARGON2_PARALLELISM_BOUNDS.max}の整数である必要があります。`,
        field: 'argon2.parallelism',
      },
    };
  }

  return {
    ok: true,
    value: {
      memoryKiB: params.memoryKiB,
      iterations: params.iterations,
      parallelism: params.parallelism,
    },
  };
}

function validateAutoLockMinutesInternal(minutes: number): Result<number> {
  if (
    typeof minutes !== 'number' ||
    !Number.isInteger(minutes) ||
    minutes < AUTO_LOCK_MINUTES_BOUNDS.min ||
    minutes > AUTO_LOCK_MINUTES_BOUNDS.max
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: `自動ロック時間は${AUTO_LOCK_MINUTES_BOUNDS.min}〜${AUTO_LOCK_MINUTES_BOUNDS.max}分の整数で指定してください。`,
        field: 'autoLockMinutes',
      },
    };
  }
  return { ok: true, value: minutes };
}

function validateFontSizePresetInternal(preset: unknown): Result<ResolvedFontSizePreset> {
  if (typeof preset !== 'string' || !VALID_FONT_SIZES.has(preset as FontSizePreset)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'フォントサイズは規定の3段階（small-14 / medium-16 / large-19）のみ指定できます。',
        field: 'fontSize',
      },
    };
  }
  const typedPreset = preset as FontSizePreset;
  return {
    ok: true,
    value: {
      preset: typedPreset,
      rootFontPx: FONT_SIZE_PRESET_PX[typedPreset],
    },
  };
}

function validateDisplayFontSizeKeyInternal(raw: unknown): Result<DisplayFontSizeKey> {
  if (typeof raw !== 'string' || !DISPLAY_FONT_OPTION_BY_KEY.has(raw as DisplayFontSizeKey)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: '文字サイズキーは sm / md / lg のいずれかを指定してください。',
        field: 'fontSize',
      },
    };
  }
  return { ok: true, value: raw as DisplayFontSizeKey };
}

function hasForbiddenPrototypeOwnKey(record: Record<string, unknown>): boolean {
  for (const key of FORBIDDEN_PROTO_POLLUTION_KEYS) {
    if (Object.hasOwn(record, key)) {
      return true;
    }
  }
  return false;
}

function validateLocalDisplayPreferencesInternal(raw: unknown): Result<LocalDisplayPreferences> {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: '表示設定はオブジェクト形式で指定してください。',
        field: 'preferences',
      },
    };
  }
  const record = raw as Record<string, unknown>;
  if (hasForbiddenPrototypeOwnKey(record)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: '不正なプロパティキーが含まれているため表示設定を受理できません。',
        field: 'preferences',
      },
    };
  }
  if (typeof record.darkMode !== 'boolean') {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'darkMode は真偽値（boolean）で指定してください。',
        field: 'darkMode',
      },
    };
  }
  const fontSizeRes = validateDisplayFontSizeKeyInternal(record.fontSize);
  if (!fontSizeRes.ok) {
    return fontSizeRes;
  }
  return {
    ok: true,
    value: {
      darkMode: record.darkMode,
      fontSize: fontSizeRes.value,
    },
  };
}

function parseLocalDisplayPreferencesJsonInternal(
  rawJson: string,
): Result<LocalDisplayPreferences> {
  if (
    typeof rawJson !== 'string' ||
    rawJson.trim().length === 0 ||
    rawJson.length > LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: `表示設定 JSON は 1〜${LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH} 文字の有効な文字列である必要があります。`,
        field: 'rawJson',
      },
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: '表示設定 JSON の構文が不正です。',
        field: 'rawJson',
      },
    };
  }
  return validateLocalDisplayPreferencesInternal(parsed);
}

function validateReauthTimeoutPresetInternal(
  raw: unknown,
  field = 'reauthTimeoutPreset',
): Result<ReauthTimeoutPreset> {
  if (typeof raw !== 'string' || !REAUTH_PRESET_BY_ID.has(raw as ReauthTimeoutPreset)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message:
          '再認証タイムアウト設定は always / 5m / 15m / 30m / until-lock のいずれかを指定してください。',
        field,
      },
    };
  }
  return { ok: true, value: raw as ReauthTimeoutPreset };
}

function validateBackgroundLockPolicyInternal(
  raw: unknown,
  field = 'backgroundLockPolicy',
): Result<BackgroundLockPolicy> {
  if (typeof raw !== 'string' || !BACKGROUND_LOCK_POLICY_SET.has(raw as BackgroundLockPolicy)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message:
          'バックグラウンド自動ロック設定は disabled / immediate / 1m / 5m のいずれかを指定してください。',
        field,
      },
    };
  }
  return { ok: true, value: raw as BackgroundLockPolicy };
}

function containsPrivateKeyMaterial(record: Record<string, unknown>): boolean {
  if (record.type === 'service_account') {
    return true;
  }
  for (const [key, value] of Object.entries(record)) {
    if (FORBIDDEN_SECRET_KEYS.has(key)) {
      return true;
    }
    if (
      typeof value === 'string' &&
      (value.includes('BEGIN PRIVATE KEY') || value.includes('BEGIN RSA PRIVATE KEY'))
    ) {
      return true;
    }
  }
  return false;
}

export const vaultConfigPolicy: VaultConfigPolicy = {
  validateByoFirebaseConfig(raw: unknown): Result<ByoFirebasePublicConfig> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'BYO Firebase設定はオブジェクト形式である必要があります。',
          field: 'byoFirebase',
        },
      };
    }

    const record = raw as Record<string, unknown>;
    if (containsPrivateKeyMaterial(record)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message:
            '秘密鍵やサービスアカウント認証情報は設定できません。公開設定のみ入力してください。',
          field: 'byoFirebase',
        },
      };
    }

    const apiKey = typeof record.apiKey === 'string' ? record.apiKey.trim() : '';
    const authDomain = typeof record.authDomain === 'string' ? record.authDomain.trim() : '';
    const projectId = typeof record.projectId === 'string' ? record.projectId.trim() : '';
    const appId = typeof record.appId === 'string' ? record.appId.trim() : '';

    if (
      !apiKey ||
      !NO_WHITESPACE_RE.test(apiKey) ||
      !authDomain ||
      !HOSTNAME_RE.test(authDomain) ||
      !projectId ||
      !PROJECT_ID_RE.test(projectId) ||
      !appId ||
      !NO_WHITESPACE_RE.test(appId)
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'BYO Firebase公開設定の必須項目が不足しているか形式が不正です。',
          field: 'byoFirebase',
        },
      };
    }

    let firestoreDatabaseId: string | undefined;
    if (record.firestoreDatabaseId !== undefined) {
      if (
        typeof record.firestoreDatabaseId !== 'string' ||
        record.firestoreDatabaseId.trim().length === 0 ||
        !NO_WHITESPACE_RE.test(record.firestoreDatabaseId.trim())
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'firestoreDatabaseIdの形式が不正です。',
            field: 'byoFirebase.firestoreDatabaseId',
          },
        };
      }
      firestoreDatabaseId = record.firestoreDatabaseId.trim();
    }

    return {
      ok: true,
      value: firestoreDatabaseId
        ? { apiKey, authDomain, projectId, appId, firestoreDatabaseId }
        : { apiKey, authDomain, projectId, appId },
    };
  },

  resolveSafeArgon2Params(
    deviceMemoryGiB: number | null,
    requested?: Partial<Argon2Params>,
  ): Result<Argon2Params> {
    if (
      deviceMemoryGiB !== null &&
      (typeof deviceMemoryGiB !== 'number' ||
        !Number.isFinite(deviceMemoryGiB) ||
        deviceMemoryGiB <= 0)
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '端末メモリ容量は正の数値またはnullで指定してください。',
          field: 'deviceMemoryGiB',
        },
      };
    }

    let baseline: Argon2Params;
    if (deviceMemoryGiB !== null && deviceMemoryGiB >= 8) {
      baseline = ARGON2_PRESETS[2].params;
    } else if (deviceMemoryGiB !== null && deviceMemoryGiB >= 4) {
      baseline = ARGON2_PRESETS[1].params;
    } else {
      baseline = ARGON2_PRESETS[0].params;
    }

    const merged: Argon2Params = {
      memoryKiB: requested?.memoryKiB ?? baseline.memoryKiB,
      iterations: requested?.iterations ?? baseline.iterations,
      parallelism: requested?.parallelism ?? baseline.parallelism,
    };

    return validateArgon2Bounds(merged);
  },

  listArgon2Presets(): readonly Argon2PresetDefinition[] {
    return ARGON2_PRESETS.map((preset) => ({
      ...preset,
      params: { ...preset.params },
    }));
  },

  classifyArgon2Preset(params: Argon2Params): Result<Argon2PresetId> {
    const validated = validateArgon2Bounds(params);
    if (!validated.ok) {
      return validated;
    }
    const matched = ARGON2_PRESETS.find(
      (preset) =>
        preset.params.memoryKiB === validated.value.memoryKiB &&
        preset.params.iterations === validated.value.iterations &&
        preset.params.parallelism === validated.value.parallelism,
    );
    return {
      ok: true,
      value: matched ? matched.id : 'custom',
    };
  },

  validateAutoLockMinutes(minutes: number): Result<number> {
    return validateAutoLockMinutesInternal(minutes);
  },

  validateFontSizePreset(preset: unknown): Result<ResolvedFontSizePreset> {
    return validateFontSizePresetInternal(preset);
  },

  listDisplayFontSizeOptions(): readonly DisplayFontSizeOptionDescriptor[] {
    return DISPLAY_FONT_SIZE_CATALOG.map((item) => ({ ...item }));
  },

  validateDisplayFontSizeKey(raw: unknown): Result<DisplayFontSizeKey> {
    return validateDisplayFontSizeKeyInternal(raw);
  },

  resolveDisplayFontSizePx(key: DisplayFontSizeKey): Result<RootFontSizePx> {
    const validated = validateDisplayFontSizeKeyInternal(key);
    if (!validated.ok) {
      return validated;
    }
    const descriptor = DISPLAY_FONT_OPTION_BY_KEY.get(validated.value);
    if (!descriptor) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '文字サイズキーは sm / md / lg のみ指定できます。',
          field: 'fontSize',
        },
      };
    }
    return { ok: true, value: descriptor.px };
  },

  toFontSizePreset(key: DisplayFontSizeKey): Result<FontSizePreset> {
    const validated = validateDisplayFontSizeKeyInternal(key);
    if (!validated.ok) {
      return validated;
    }
    const descriptor = DISPLAY_FONT_OPTION_BY_KEY.get(validated.value);
    if (!descriptor) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '文字サイズキーは sm / md / lg のみ指定できます。',
          field: 'fontSize',
        },
      };
    }
    return { ok: true, value: descriptor.preset };
  },

  fromFontSizePreset(preset: FontSizePreset): Result<DisplayFontSizeKey> {
    const descriptor =
      typeof preset === 'string' ? DISPLAY_FONT_OPTION_BY_PRESET.get(preset) : undefined;
    if (!descriptor) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'フォントサイズプリセットは small-14 / medium-16 / large-19 のみ指定できます。',
          field: 'fontSize',
        },
      };
    }
    return { ok: true, value: descriptor.key };
  },

  validateLocalDisplayPreferences(raw: unknown): Result<LocalDisplayPreferences> {
    return validateLocalDisplayPreferencesInternal(raw);
  },

  parseLocalDisplayPreferencesJson(rawJson: string): Result<LocalDisplayPreferences> {
    return parseLocalDisplayPreferencesJsonInternal(rawJson);
  },

  serializeLocalDisplayPreferences(prefs: LocalDisplayPreferences): Result<string> {
    const validated = validateLocalDisplayPreferencesInternal(prefs);
    if (!validated.ok) {
      return validated;
    }
    return {
      ok: true,
      value: JSON.stringify({
        darkMode: validated.value.darkMode,
        fontSize: validated.value.fontSize,
      }),
    };
  },

  resolveSafeLocalDisplayPreferences(rawJson: string | null | undefined): LocalDisplayPreferences {
    if (typeof rawJson !== 'string') {
      return { ...DEFAULT_LOCAL_DISPLAY_PREFERENCES };
    }
    const parsed = parseLocalDisplayPreferencesJsonInternal(rawJson);
    if (!parsed.ok) {
      return { ...DEFAULT_LOCAL_DISPLAY_PREFERENCES };
    }
    return { ...parsed.value };
  },

  listAutoLockPresets(): readonly AutoLockPresetDescriptor[] {
    return AUTO_LOCK_PRESETS.map((item) => ({ ...item }));
  },

  listBackgroundLockPolicies(): readonly BackgroundLockPolicyDescriptor[] {
    return BACKGROUND_LOCK_POLICIES.map((item) => ({ ...item }));
  },

  validateBackgroundLockPolicy(raw: unknown): Result<BackgroundLockPolicy> {
    return validateBackgroundLockPolicyInternal(raw, 'backgroundLockPolicy');
  },

  evaluateBackgroundLock(input: BackgroundLockEvaluationInput): Result<BackgroundLockEvaluation> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'バックグラウンド自動ロック評価入力はオブジェクトである必要があります。',
          field: 'input',
        },
      };
    }
    const policyRes = validateBackgroundLockPolicyInternal(input.policy, 'policy');
    if (!policyRes.ok) {
      return policyRes;
    }
    if (
      typeof input.nowEpochMs !== 'number' ||
      !Number.isFinite(input.nowEpochMs) ||
      input.nowEpochMs < 0
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'nowEpochMs は 0 以上の有限数値で指定してください。',
          field: 'nowEpochMs',
        },
      };
    }
    if (input.hiddenSinceEpochMs !== null) {
      if (
        typeof input.hiddenSinceEpochMs !== 'number' ||
        !Number.isFinite(input.hiddenSinceEpochMs) ||
        input.hiddenSinceEpochMs < 0
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'hiddenSinceEpochMs は null または 0 以上の有限数値で指定してください。',
            field: 'hiddenSinceEpochMs',
          },
        };
      }
      if (input.hiddenSinceEpochMs > input.nowEpochMs) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'hiddenSinceEpochMs に現在時刻より未来の値は指定できません。',
            field: 'hiddenSinceEpochMs',
          },
        };
      }
    }

    const policy = policyRes.value;
    if (input.hiddenSinceEpochMs === null || policy === 'disabled') {
      return {
        ok: true,
        value: { shouldLockNow: false, remainingMs: null },
      };
    }

    const delayMs = BACKGROUND_LOCK_POLICY_MS[policy] as number;
    const elapsedMs = input.nowEpochMs - input.hiddenSinceEpochMs;
    if (elapsedMs >= delayMs) {
      return {
        ok: true,
        value: { shouldLockNow: true, remainingMs: 0 },
      };
    }
    return {
      ok: true,
      value: { shouldLockNow: false, remainingMs: delayMs - elapsedMs },
    };
  },

  describeSecurityTimerRoles(): SecurityTimerRoleComparison {
    return { ...SECURITY_TIMER_ROLE_COMPARISON };
  },

  listReauthTimeoutPresets(): readonly ReauthTimeoutPresetDescriptor[] {
    return REAUTH_TIMEOUT_PRESETS.map((item) => ({ ...item }));
  },

  validateReauthTimeoutPreset(raw: unknown): Result<ReauthTimeoutPreset> {
    return validateReauthTimeoutPresetInternal(raw, 'reauthTimeoutPreset');
  },

  evaluateReauthSessionValid(input: ReauthSessionEvaluationInput): Result<ReauthSessionEvaluation> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '再認証セッション評価入力はオブジェクトである必要があります。',
          field: 'input',
        },
      };
    }
    const presetRes = validateReauthTimeoutPresetInternal(input.preset, 'preset');
    if (!presetRes.ok) {
      return presetRes;
    }
    if (
      typeof input.nowEpochMs !== 'number' ||
      !Number.isFinite(input.nowEpochMs) ||
      input.nowEpochMs < 0
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'nowEpochMs は 0 以上の有限数値で指定してください。',
          field: 'nowEpochMs',
        },
      };
    }
    if (input.lastVerifiedAtMs !== null) {
      if (
        typeof input.lastVerifiedAtMs !== 'number' ||
        !Number.isFinite(input.lastVerifiedAtMs) ||
        input.lastVerifiedAtMs < 0
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'lastVerifiedAtMs は null または 0 以上の有限数値で指定してください。',
            field: 'lastVerifiedAtMs',
          },
        };
      }
      if (input.lastVerifiedAtMs > input.nowEpochMs) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'lastVerifiedAtMs に現在時刻より未来の値は指定できません。',
            field: 'lastVerifiedAtMs',
          },
        };
      }
    }

    const preset = presetRes.value;
    if (preset === 'always') {
      return {
        ok: true,
        value: { valid: false, remainingMs: 0, requiresPassphraseNow: true },
      };
    }
    if (input.lastVerifiedAtMs === null) {
      return {
        ok: true,
        value: { valid: false, remainingMs: null, requiresPassphraseNow: true },
      };
    }
    if (preset === 'until-lock') {
      return {
        ok: true,
        value: { valid: true, remainingMs: null, requiresPassphraseNow: false },
      };
    }
    const ttlMs = REAUTH_TIMEOUT_PRESET_MS[preset] as number;
    const elapsedMs = input.nowEpochMs - input.lastVerifiedAtMs;
    if (elapsedMs < ttlMs) {
      return {
        ok: true,
        value: {
          valid: true,
          remainingMs: ttlMs - elapsedMs,
          requiresPassphraseNow: false,
        },
      };
    }
    return {
      ok: true,
      value: { valid: false, remainingMs: 0, requiresPassphraseNow: true },
    };
  },

  evaluateReauthPolicyTransition(
    current: ReauthTimeoutPreset,
    next: ReauthTimeoutPreset,
  ): Result<ReauthTransitionRequirement> {
    const currentRes = validateReauthTimeoutPresetInternal(current, 'current');
    if (!currentRes.ok) {
      return currentRes;
    }
    const nextRes = validateReauthTimeoutPresetInternal(next, 'next');
    if (!nextRes.ok) {
      return nextRes;
    }
    const currentRank = REAUTH_PRESET_BY_ID.get(currentRes.value)!.strictnessRank;
    const nextRank = REAUTH_PRESET_BY_ID.get(nextRes.value)!.strictnessRank;
    if (nextRank === currentRank) {
      return {
        ok: true,
        value: {
          direction: 'unchanged',
          requiresPassphraseConfirmation: false,
          shouldClearExistingReauthSession: false,
        },
      };
    }
    if (nextRank < currentRank || nextRes.value === 'always') {
      return {
        ok: true,
        value: {
          direction: nextRank < currentRank ? 'tightening' : 'unchanged',
          requiresPassphraseConfirmation: false,
          shouldClearExistingReauthSession: true,
        },
      };
    }
    return {
      ok: true,
      value: {
        direction: 'relaxing',
        requiresPassphraseConfirmation: false,
        shouldClearExistingReauthSession: false,
      },
    };
  },

  evaluateProtectedActionReauth(
    input: ProtectedActionReauthInput,
  ): Result<ProtectedActionReauthDecision> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '保護操作の再認証判定入力はオブジェクトである必要があります。',
          field: 'input',
        },
      };
    }
    if (
      typeof input.action !== 'string' ||
      !VALID_PROTECTED_ACTIONS.has(input.action as ProtectedSessionAction)
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '未定義の保護操作種別（action）が指定されました。',
          field: 'action',
        },
      };
    }

    const sessionEval = this.evaluateReauthSessionValid({
      preset: input.preset,
      lastVerifiedAtMs: input.lastVerifiedAtMs,
      nowEpochMs: input.nowEpochMs,
    });
    if (!sessionEval.ok) {
      return sessionEval;
    }

    if (input.action === 'irreversible-delete') {
      return {
        ok: true,
        value: {
          action: input.action,
          requiresPassphraseNow: true,
          remainingMs: null,
          alwaysRequiresPassphrase: true,
        },
      };
    }

    return {
      ok: true,
      value: {
        action: input.action,
        requiresPassphraseNow: sessionEval.value.requiresPassphraseNow,
        remainingMs: sessionEval.value.remainingMs,
        alwaysRequiresPassphrase: false,
      },
    };
  },

  listLockModeDescriptors(): readonly LockModeDescriptor[] {
    return LOCK_MODE_DESCRIPTORS.map((item) => ({ ...item }));
  },

  resolveThemeTransitionTiming(prefersReducedMotion: boolean): ResolvedThemeTransitionTiming {
    if (prefersReducedMotion) {
      return {
        durationMs: THEME_TRANSITION_TIMING_MS.reducedMotionDurationMs,
        cleanupMs: THEME_TRANSITION_TIMING_MS.reducedMotionCleanupMs,
        reducedMotion: true,
      };
    }
    return {
      durationMs: THEME_TRANSITION_TIMING_MS.durationMs,
      cleanupMs: THEME_TRANSITION_TIMING_MS.cleanupMs,
      reducedMotion: false,
    };
  },

  validateRuntimeConfig(config: VaultRuntimeConfig): Result<VaultRuntimeConfig> {
    if (!config || typeof config !== 'object') {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '金庫設定オブジェクトが不正です。' },
      };
    }
    if (!VALID_OPERATION_MODES.has(config.operationMode)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '未対応の運用モードです。',
          field: 'operationMode',
        },
      };
    }

    const autoLockRes = validateAutoLockMinutesInternal(config.autoLockMinutes);
    if (!autoLockRes.ok) {
      return autoLockRes;
    }

    let backgroundLockPolicy: BackgroundLockPolicy | undefined;
    if (config.backgroundLockPolicy !== undefined) {
      const bgRes = validateBackgroundLockPolicyInternal(
        config.backgroundLockPolicy,
        'backgroundLockPolicy',
      );
      if (!bgRes.ok) {
        return bgRes;
      }
      backgroundLockPolicy = bgRes.value;
    }

    let reauthTimeoutPreset: ReauthTimeoutPreset | undefined;
    if (config.reauthTimeoutPreset !== undefined) {
      const reauthRes = validateReauthTimeoutPresetInternal(
        config.reauthTimeoutPreset,
        'reauthTimeoutPreset',
      );
      if (!reauthRes.ok) {
        return reauthRes;
      }
      reauthTimeoutPreset = reauthRes.value;
    }

    const fontRes = validateFontSizePresetInternal(config.fontSize);
    if (!fontRes.ok) {
      return fontRes;
    }

    if (!VALID_THEMES.has(config.theme)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'テーマ設定が不正です。',
          field: 'theme',
        },
      };
    }

    const argon2Result = validateArgon2Bounds(config.argon2);
    if (!argon2Result.ok) {
      return argon2Result;
    }

    const optionalPatches = {
      ...(backgroundLockPolicy !== undefined ? { backgroundLockPolicy } : {}),
      ...(reauthTimeoutPreset !== undefined ? { reauthTimeoutPreset } : {}),
    };

    if (config.operationMode === 'mode-c1-byo-firebase') {
      const byoResult = this.validateByoFirebaseConfig(config.byoFirebase);
      if (!byoResult.ok) {
        return byoResult;
      }
      return {
        ok: true,
        value: {
          operationMode: 'mode-c1-byo-firebase',
          autoLockMinutes: autoLockRes.value,
          ...optionalPatches,
          fontSize: fontRes.value.preset,
          theme: config.theme,
          argon2: argon2Result.value,
          byoFirebase: byoResult.value,
        },
      };
    }

    return {
      ok: true,
      value: {
        operationMode: config.operationMode,
        autoLockMinutes: autoLockRes.value,
        ...optionalPatches,
        fontSize: fontRes.value.preset,
        theme: config.theme,
        argon2: argon2Result.value,
      },
    };
  },
};
