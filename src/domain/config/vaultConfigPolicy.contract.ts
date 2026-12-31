/**
 * IF契約 D-30: VaultConfigPolicy (Rev.6)
 * 参照IF定義書: docs/interfaces/D30-vault-config-policy.md
 * 所属抽象層: pure-logic-boundary (domain-config)
 */
import type { Result, ThemeMode } from '../common/contracts';

export type FontSizePreset = 'small-14' | 'medium-16' | 'large-19';

export type RootFontSizePx = 14 | 16 | 19;

/**
 * UI ストア・未解錠画面共通の 3 段階フォントサイズキー（REQ-189）。
 * `src/domain/contracts.ts` の `FontSizeScale`（`'sm' | 'md' | 'lg'`）と構造的に完全一致する正規型。
 */
export type DisplayFontSizeKey = 'sm' | 'md' | 'lg';

export interface DisplayFontSizeOptionDescriptor {
  readonly key: DisplayFontSizeKey;
  readonly preset: FontSizePreset;
  readonly px: RootFontSizePx;
  readonly label: string;
  readonly shortLabel: string;
}

/** 3 段階文字サイズ正本カタログ（手書き <option>/ボタン直書き禁止・REQ-189） */
export const DISPLAY_FONT_SIZE_CATALOG: readonly DisplayFontSizeOptionDescriptor[] = [
  { key: 'sm', preset: 'small-14', px: 14, label: '小（14px）', shortLabel: '小 14px' },
  { key: 'md', preset: 'medium-16', px: 16, label: '標準（16px）', shortLabel: '標準 16px' },
  { key: 'lg', preset: 'large-19', px: 19, label: '大（19px）', shortLabel: '大 19px' },
] as const;

/** 非機密表示プリファレンス専用のローカル保存キー正本定数（ハードコーディング禁止・REQ-189） */
export const DISPLAY_PREFERENCE_STORAGE_KEY = 'shokoban.display_prefs.v1' as const;

/** 未解錠ローカル保持を許可する非機密 2 項目のみ（事案名・PII・鍵情報は厳格禁止・REQ-189） */
export interface LocalDisplayPreferences {
  readonly darkMode: boolean;
  readonly fontSize: DisplayFontSizeKey;
}

export const DEFAULT_LOCAL_DISPLAY_PREFERENCES: LocalDisplayPreferences = {
  darkMode: false,
  fontSize: 'md',
} as const;

/** ローカル表示プリファレンス JSON の最大許容文字長（誤格納・肥大化防止） */
export const LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH = 1024 as const;

export const ARGON2_MEMORY_KIB_BOUNDS = {
  min: 32768,
  max: 262144,
  /** UIスライダー刻み幅専用定数（バリデーションでは32768..262144の任意整数を許容する） */
  uiStepKiB: 8192,
} as const;

export const ARGON2_ITERATIONS_BOUNDS = {
  min: 3,
  max: 16,
} as const;

export const ARGON2_PARALLELISM_BOUNDS = {
  min: 1,
  max: 4,
} as const;

export const AUTO_LOCK_MINUTES_BOUNDS = {
  min: 1,
  max: 120,
  defaultMinutes: 15,
} as const;

export const AUTO_LOCK_PRESET_MINUTES = [5, 15, 30, 60, 120] as const;

export type AutoLockPresetMinutes = (typeof AUTO_LOCK_PRESET_MINUTES)[number];

export interface AutoLockPresetDescriptor {
  readonly minutes: AutoLockPresetMinutes;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export interface SecurityTimerRoleComparison {
  readonly autoLockTitle: string;
  readonly autoLockSummary: string;
  readonly autoLockBehavior: string;
  readonly reauthTitle: string;
  readonly reauthSummary: string;
  readonly reauthDifferenceNote: string;
}

export const THEME_TRANSITION_TIMING_MS = {
  durationMs: 4800,
  cleanupMs: 5100,
  reducedMotionDurationMs: 300,
  reducedMotionCleanupMs: 400,
} as const;

export interface ResolvedThemeTransitionTiming {
  readonly durationMs: number;
  readonly cleanupMs: number;
  readonly reducedMotion: boolean;
}

export const FONT_SIZE_PRESET_PX: Readonly<Record<FontSizePreset, RootFontSizePx>> = {
  'small-14': 14,
  'medium-16': 16,
  'large-19': 19,
};

export interface Argon2Params {
  readonly memoryKiB: number;
  readonly iterations: number;
  readonly parallelism: number;
}

export type Argon2PresetId =
  | 'mobile-safe-32mib'
  | 'standard-64mib'
  | 'desktop-high-128mib'
  | 'custom';

export interface Argon2PresetDefinition {
  readonly id: Exclude<Argon2PresetId, 'custom'>;
  readonly label: string;
  readonly description: string;
  readonly params: Argon2Params;
}

export interface ByoFirebasePublicConfig {
  readonly apiKey: string;
  readonly authDomain: string;
  readonly projectId: string;
  readonly appId: string;
  readonly firestoreDatabaseId?: string;
}

export type ReauthTimeoutPreset = 'always' | '5m' | '15m' | '30m' | 'until-lock';

export const DEFAULT_REAUTH_TIMEOUT_PRESET: ReauthTimeoutPreset = '5m';

export const REAUTH_TIMEOUT_PRESET_MS: Readonly<Record<ReauthTimeoutPreset, number | null>> = {
  always: 0,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  'until-lock': null,
};

export interface ReauthTimeoutPresetDescriptor {
  readonly preset: ReauthTimeoutPreset;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly ttlMs: number | null;
  readonly strictnessRank: 0 | 1 | 2 | 3 | 4;
}

export interface ReauthSessionEvaluationInput {
  readonly preset: ReauthTimeoutPreset;
  readonly lastVerifiedAtMs: number | null;
  readonly nowEpochMs: number;
}

export interface ReauthSessionEvaluation {
  readonly valid: boolean;
  readonly remainingMs: number | null;
  readonly requiresPassphraseNow: boolean;
}

export interface ReauthTransitionRequirement {
  readonly direction: 'unchanged' | 'tightening' | 'relaxing';
  /** REQ-116: 再認証有効時間の切替自体は全方向パスフレーズ不要（false固定） */
  readonly requiresPassphraseConfirmation: false;
  readonly shouldClearExistingReauthSession: boolean;
}

export type ProtectedSessionAction =
  | 'reveal-real-names'
  | 'dismiss-privacy-cover'
  | 'approve-ai-soft-delete'
  | 'irreversible-delete';

export interface ProtectedActionReauthInput {
  readonly action: ProtectedSessionAction;
  readonly preset: ReauthTimeoutPreset;
  readonly lastVerifiedAtMs: number | null;
  readonly nowEpochMs: number;
}

export interface ProtectedActionReauthDecision {
  readonly action: ProtectedSessionAction;
  readonly requiresPassphraseNow: boolean;
  readonly remainingMs: number | null;
  readonly alwaysRequiresPassphrase: boolean;
}

export type LockOptionKind = 'privacy-cover' | 'full-lock';

export interface LockModeDescriptor {
  readonly kind: LockOptionKind;
  readonly label: string;
  readonly summary: string;
  readonly zeroizesKeysInMemory: boolean;
  readonly usesReauthWindowOnResume: boolean;
}

export type BackgroundLockPolicy = 'disabled' | 'immediate' | '1m' | '5m';

export const DEFAULT_BACKGROUND_LOCK_POLICY: BackgroundLockPolicy = '5m';

export const BACKGROUND_LOCK_POLICY_MS: Readonly<Record<BackgroundLockPolicy, number | null>> = {
  disabled: null,
  immediate: 0,
  '1m': 60_000,
  '5m': 300_000,
};

export interface BackgroundLockPolicyDescriptor {
  readonly policy: BackgroundLockPolicy;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly delayMs: number | null;
}

export interface BackgroundLockEvaluationInput {
  readonly policy: BackgroundLockPolicy;
  readonly hiddenSinceEpochMs: number | null;
  readonly nowEpochMs: number;
}

export interface BackgroundLockEvaluation {
  readonly shouldLockNow: boolean;
  readonly remainingMs: number | null;
}

export interface VaultRuntimeConfigBase {
  readonly autoLockMinutes: number;
  readonly backgroundLockPolicy?: BackgroundLockPolicy;
  readonly reauthTimeoutPreset?: ReauthTimeoutPreset;
  readonly fontSize: FontSizePreset;
  readonly theme: ThemeMode;
  readonly argon2: Argon2Params;
}

export type VaultRuntimeConfig =
  | (VaultRuntimeConfigBase & {
      readonly operationMode: 'mode-a-local' | 'mode-b-byo-cloud' | 'mode-c2-owner-firebase';
    })
  | (VaultRuntimeConfigBase & {
      readonly operationMode: 'mode-c1-byo-firebase';
      readonly byoFirebase: ByoFirebasePublicConfig;
    });

export interface ResolvedFontSizePreset {
  readonly preset: FontSizePreset;
  readonly rootFontPx: RootFontSizePx;
}

export interface VaultConfigPolicy {
  validateRuntimeConfig(config: VaultRuntimeConfig): Result<VaultRuntimeConfig>;
  validateByoFirebaseConfig(raw: unknown): Result<ByoFirebasePublicConfig>;
  resolveSafeArgon2Params(
    deviceMemoryGiB: number | null,
    requested?: Partial<Argon2Params>,
  ): Result<Argon2Params>;
  listArgon2Presets(): readonly Argon2PresetDefinition[];
  classifyArgon2Preset(params: Argon2Params): Result<Argon2PresetId>;
  validateAutoLockMinutes(minutes: number): Result<number>;
  validateFontSizePreset(preset: unknown): Result<ResolvedFontSizePreset>;
  listDisplayFontSizeOptions(): readonly DisplayFontSizeOptionDescriptor[];
  validateDisplayFontSizeKey(raw: unknown): Result<DisplayFontSizeKey>;
  resolveDisplayFontSizePx(key: DisplayFontSizeKey): Result<RootFontSizePx>;
  toFontSizePreset(key: DisplayFontSizeKey): Result<FontSizePreset>;
  fromFontSizePreset(preset: FontSizePreset): Result<DisplayFontSizeKey>;
  validateLocalDisplayPreferences(raw: unknown): Result<LocalDisplayPreferences>;
  parseLocalDisplayPreferencesJson(rawJson: string): Result<LocalDisplayPreferences>;
  serializeLocalDisplayPreferences(prefs: LocalDisplayPreferences): Result<string>;
  resolveSafeLocalDisplayPreferences(rawJson: string | null | undefined): LocalDisplayPreferences;
  listAutoLockPresets(): readonly AutoLockPresetDescriptor[];
  listBackgroundLockPolicies(): readonly BackgroundLockPolicyDescriptor[];
  validateBackgroundLockPolicy(raw: unknown): Result<BackgroundLockPolicy>;
  evaluateBackgroundLock(input: BackgroundLockEvaluationInput): Result<BackgroundLockEvaluation>;
  describeSecurityTimerRoles(): SecurityTimerRoleComparison;
  listReauthTimeoutPresets(): readonly ReauthTimeoutPresetDescriptor[];
  validateReauthTimeoutPreset(raw: unknown): Result<ReauthTimeoutPreset>;
  evaluateReauthSessionValid(input: ReauthSessionEvaluationInput): Result<ReauthSessionEvaluation>;
  evaluateReauthPolicyTransition(
    current: ReauthTimeoutPreset,
    next: ReauthTimeoutPreset,
  ): Result<ReauthTransitionRequirement>;
  evaluateProtectedActionReauth(
    input: ProtectedActionReauthInput,
  ): Result<ProtectedActionReauthDecision>;
  listLockModeDescriptors(): readonly LockModeDescriptor[];
  resolveThemeTransitionTiming(prefersReducedMotion: boolean): ResolvedThemeTransitionTiming;
}
