# IF定義書: D-30 VaultConfigPolicy (Rev.6)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-30`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-config`
- **目標契約ファイル**: `src/domain/config/vaultConfigPolicy.contract.ts`
- **選択理由**: 4運用モード・Argon2id 安全下限・自動ロック時間（Zeroize プリセット・再認証タイマーとの役割対比説明）・バックグラウンド時自動ロックポリシー（`disabled`/`immediate`/`1m`/`5m`）・再認証有効時間・保護操作別パスフレーズ要否・ロック方式区別・テーマ緩速切替時間・3段階フォントサイズ（正本カタログ＋未解錠非機密表示プリファレンスの厳格 2 項目検証/正規化/シリアライズ）・BYO Firebase 公開設定の構造制約を、Firebase 初期化やブラウザ `localStorage` I/O・UI 状態から分離して厳密検証するため。
- **責務の要約**: 金庫運用設定（Mode A/B/C-1/C-2 遷移制約、Argon2id メモリ/反復安全下限、自動ロック時間範囲・5 段階プリセット定義・再認証タイマーとの役割比較説明、バックグラウンド時自動ロック 4 段階ポリシー `disabled`/`immediate`/`1m`/`5m`［既定 `5m`・旧データフォールバック `5m`］の定義・検証・経過時間ロック判定、マスターパスフレーズ再認証猶予プリセット `always`/`5m`/`15m`/`30m`/`until-lock` の有効性・全方向パスフレーズ不要の遷移判定・保護操作別パスフレーズ要否判定、画面隠しカバーと完全ロックの定義、配色テーマ約5秒緩速切替タイミング、3段階フォントサイズ正本カタログ・未解錠非機密表示プリファレンス 2 項目限定の検証/JSON 解析/シリアライズ、BYO Firebase 公開設定構造）を検証・正規化する。
- **非責務 (Non-Responsibilities)**:
  - Firebase SDK 初期化・認証・オーナーロック通信（`B-06` の責務）
  - 暗号化設定ファイルの永続化（`B-02` の責務）
  - ブラウザ `localStorage` I/O の直接読み書き（`B-17` の責務）
  - SSRF URL 検証（`D-31` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type FontSizePreset = 'small-14' | 'medium-16' | 'large-19';

export type RootFontSizePx = 14 | 16 | 19;

export type DisplayFontSizeKey = 'sm' | 'md' | 'lg';

export interface DisplayFontSizeOptionDescriptor {
  readonly key: DisplayFontSizeKey;
  readonly preset: FontSizePreset;
  readonly px: RootFontSizePx;
  readonly label: string;
  readonly shortLabel: string;
}

export const DISPLAY_FONT_SIZE_CATALOG: readonly DisplayFontSizeOptionDescriptor[] = [
  { key: 'sm', preset: 'small-14', px: 14, label: '小（14px）', shortLabel: '小 14px' },
  { key: 'md', preset: 'medium-16', px: 16, label: '標準（16px）', shortLabel: '標準 16px' },
  { key: 'lg', preset: 'large-19', px: 19, label: '大（19px）', shortLabel: '大 19px' },
] as const;

export const DISPLAY_PREFERENCE_STORAGE_KEY = 'shokoban.display_prefs.v1' as const;

export interface LocalDisplayPreferences {
  readonly darkMode: boolean;
  readonly fontSize: DisplayFontSizeKey;
}

export const DEFAULT_LOCAL_DISPLAY_PREFERENCES: LocalDisplayPreferences = {
  darkMode: false,
  fontSize: 'md',
} as const;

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
  readonly memoryKiB: number;   // 32768..262144 の整数（安全下限 32 MiB）
  readonly iterations: number;  // 3..16 の整数
  readonly parallelism: number; // 1..4 の整数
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
  readonly autoLockMinutes: number; // 1..120 (0=無効化はセキュリティ上禁止)
  readonly backgroundLockPolicy?: BackgroundLockPolicy; // 未指定時は '5m' 相当
  readonly reauthTimeoutPreset?: ReauthTimeoutPreset; // 未指定時は '5m' 相当
  readonly fontSize: FontSizePreset;
  readonly theme: ThemeMode;
  readonly argon2: Argon2Params;
}

export type VaultRuntimeConfig =
  | (VaultRuntimeConfigBase & { readonly operationMode: 'mode-a-local' | 'mode-b-byo-cloud' | 'mode-c2-owner-firebase' })
  | (VaultRuntimeConfigBase & { readonly operationMode: 'mode-c1-byo-firebase'; readonly byoFirebase: ByoFirebasePublicConfig });

export interface ResolvedFontSizePreset {
  readonly preset: FontSizePreset;
  readonly rootFontPx: RootFontSizePx;
}

export interface VaultConfigPolicy {
  validateRuntimeConfig(config: VaultRuntimeConfig): Result<VaultRuntimeConfig>;
  validateByoFirebaseConfig(raw: unknown): Result<ByoFirebasePublicConfig>;
  resolveSafeArgon2Params(deviceMemoryGiB: number | null, requested?: Partial<Argon2Params>): Result<Argon2Params>;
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
```
- **入力 (Inputs)**: 金庫設定オブジェクト、BYO Firebase 公開設定入力、端末メモリ目安（任意）、カスタム Argon2id パラメータ、自動ロック分数、バックグラウンド自動ロックポリシー値・非表示開始時刻・現在時刻、フォントサイズプリセット／表示キー（`DisplayFontSizeKey`）、未解錠ローカル表示プリファレンスオブジェクト／JSON 文字列、マスターパスフレーズ再認証プリセット、再認証有効判定入力、再認証ポリシー変更前後プリセット、保護操作別再認証判定入力（`ProtectedActionReauthInput`）、視覚効果軽減フラグ（`prefersReducedMotion`）。
- **出力 (Outputs)**: 検証・正規化済設定、安全下限保証 Argon2id パラメータ、Argon2id プリセット定義・分類、自動ロック分数、自動ロック 5 段階プリセット定義（`AutoLockPresetDescriptor[]`）、バックグラウンド自動ロック 4 段階ポリシー一覧（`BackgroundLockPolicyDescriptor[]`）・検証結果・ロック要否判定（`BackgroundLockEvaluation`）、自動ロックと再認証タイマーの役割比較説明（`SecurityTimerRoleComparison`）、フォントサイズ正本カタログ・ピクセル値・相互変換結果、非機密 2 項目限定の正規化済 `LocalDisplayPreferences` および最小 JSON 文字列、再認証プリセット一覧・検証結果・有効性、再認証遷移要件（全方向 `requiresPassphraseConfirmation: false`）、保護操作別再認証判定（`ProtectedActionReauthDecision`）、ロック方式 2 種記述子（`LockModeDescriptor[]`）、テーマ緩速切替タイミング（`ResolvedThemeTransitionTiming`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: Argon2id 安全下限割れ/上限超過、`autoLockMinutes` 範囲外、`backgroundLockPolicy` 規定外、`evaluateBackgroundLock` での規定外 `policy`・非有限/負数/非整数タイムスタンプ・未来の `hiddenSinceEpochMs > nowEpochMs`、`fontSize` / `DisplayFontSizeKey` 規定外、`validateLocalDisplayPreferences` / `parseLocalDisplayPreferencesJson` / `serializeLocalDisplayPreferences` での非オブジェクト・配列・`null`・プロトタイプ汚染キー（`__proto__`/`constructor`/`prototype`）・非 boolean `darkMode`・不正 `fontSize`・不正 JSON・`LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH`（1024 文字）超過、`reauthTimeoutPreset` 規定外、`evaluateReauthSessionValid` / `evaluateProtectedActionReauth` での不正 `action`・非有限/負数タイムスタンプ・未来時刻（`lastVerifiedAtMs > nowEpochMs`）、Mode C-1 の `byoFirebase` 欠落・不正形式・秘密鍵誤貼付。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ユーザーが設定画面（`金庫・セキュリティ`）・グローバルヘッダー左メニュー（ロック/実名表示/再認証/自動ロック）・初回ウェルカム画面（`VaultGateScreen`）で操作したこと。
- 現在時刻（`nowEpochMs`）は呼び出し元（`ClockPort` またはブラウザ時刻）から明示注入し、`D-30` 内部で暗黙の `Date.now()` を参照しないこと。
- 視覚効果軽減設定（`prefers-reduced-motion: reduce`）の読み取りは UI / ブラウザ層が行い、`boolean` として `resolveThemeTransitionTiming` へ渡すこと。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 低性能端末フォールバック時やユーザーカスタム指定時であっても Argon2id の安全下限（`32768 KiB = 32 MiB`, `iterations >= 3`, `parallelism >= 1`）を下回る弱化パラメータおよび上限超過を絶対に許容しない。
- `resolveSafeArgon2Params` の 3 階層自動ベースラインと `listArgon2Presets()` の 3 プリセットは 1 対 1 で完全一致する。
- `validateAutoLockMinutes(minutes)` は `1..120` の整数のみ許容し、`0` や小数を `INVALID_INPUT` で拒否する。
- **自動ロック（Zeroize）タイマー 5 段階プリセット ＆ 役割比較不変条件（Rev.4・`REQ-131`）**:
  - `listAutoLockPresets()` は `AUTO_LOCK_PRESET_MINUTES`（`5`, `15`, `30`, `60`, `120` 分）に完全一致する 5 件を決定論的昇順で返し、全件が `validateAutoLockMinutes(preset.minutes)` を通過し、非空の `label`・`shortLabel`・`description`（内部管理 ID 不含）を持つ。
  - `describeSecurityTimerRoles()` は「自動ロック（Zeroize）タイマー（無操作時にメモリ上の暗号鍵を消去して金庫を完全ロックする安全機能）」と「再認証タイマー（実名表示・画面隠し解除・AI ゴミ箱承認時のパスフレーズ再入力猶予）」の違いを平易な日本語（内部管理 ID 不含）で全 6 フィールド非空で返す。
- `validateFontSizePreset(preset)` は規定 3 段階（`14 | 16 | 19`）のみ許容する。
- **再認証ポリシー不変条件（Rev.3・`REQ-116`）**:
  - `evaluateReauthPolicyTransition(current, next)` は `current` / `next` 双方を検証したうえで、**全方向（`unchanged` / `tightening` / `relaxing`）において `requiresPassphraseConfirmation: false`** を返す（設定変更自体にパスフレーズを求めず、実際の保護操作時に再認証を要求する）。
  - `direction === 'tightening' || next === 'always'` の場合は `shouldClearExistingReauthSession: true`（既存再認証キャッシュを即時破棄）、それ以外は `false` を返す。
- **保護操作別再認証不変条件（Rev.3・`REQ-116`）**:
  - `evaluateProtectedActionReauth(input)` は `action`（4種）・`preset`・`nowEpochMs`・`lastVerifiedAtMs` を検証する（未知 `action` は `INVALID_INPUT`, `field: 'action'`）。
  - `action === 'irreversible-delete'`（ゴミ箱からの永久削除）は **`preset === 'until-lock'` や直近認証済みであっても常に `{ requiresPassphraseNow: true, remainingMs: 0, alwaysRequiresPassphrase: true }`** を返す（例外ゼロ）。
  - `action` が `'reveal-real-names'`（仮名→実名切替）・`'dismiss-privacy-cover'`（画面隠しカバー解除）・`'approve-ai-soft-delete'`（AI ゴミ箱移動提案承認）の場合は、`evaluateReauthSessionValid` に従って猶予時間内なら `{ requiresPassphraseNow: false, remainingMs, alwaysRequiresPassphrase: false }`、期限切れまたは未認証なら `{ requiresPassphraseNow: true, remainingMs, alwaysRequiresPassphrase: false }` を返す。
- **ロック方式区別不変条件（Rev.3・`REQ-116`）**:
  - `listLockModeDescriptors()` は必ず 2 件（① `privacy-cover`：`zeroizesKeysInMemory: false`, `usesReauthWindowOnResume: true`、② `full-lock`：`zeroizesKeysInMemory: true`, `usesReauthWindowOnResume: false`）を決定論的順で返し、自動ロック（無操作完全ロック）との違いを利用者が直感的に判別できる説明文（内部 ID 不含）を提供する。
- **バックグラウンド時自動ロック 4 段階ポリシー不変条件（Rev.5・`REQ-140`）**:
  - `listBackgroundLockPolicies()` は `disabled`（無効）・`immediate`（即時）・`1m`（1分）・`5m`（5分・既定）の 4 件を決定論的順で返し、全件が `validateBackgroundLockPolicy(item.policy)` を通過し、非空の `label`・`shortLabel`・`description`（内部管理 ID 不含）および `BACKGROUND_LOCK_POLICY_MS` と一致する `delayMs` を持つ。
  - `DEFAULT_BACKGROUND_LOCK_POLICY` は `'5m'` とする（既存金庫の未設定データ読込時フォールバック基準）。
  - `evaluateBackgroundLock(input)` は `policy`・`nowEpochMs`（0 以上の有限整数）・`hiddenSinceEpochMs`（`null` または `0 <= hiddenSinceEpochMs <= nowEpochMs` の有限整数）を検証し、以下を決定論的に返す：
    - `hiddenSinceEpochMs === null` または `policy === 'disabled'` → `{ shouldLockNow: false, remainingMs: null }`
    - `policy === 'immediate'` かつ `hiddenSinceEpochMs !== null` → `{ shouldLockNow: true, remainingMs: 0 }`
    - `policy === '1m'` / `'5m'` かつ `hiddenSinceEpochMs !== null` → `elapsed = nowEpochMs - hiddenSinceEpochMs`。`elapsed >= delayMs` なら `{ shouldLockNow: true, remainingMs: 0 }`、未満なら `{ shouldLockNow: false, remainingMs: delayMs - elapsed }`。
  - `validateRuntimeConfig(config)` は `config.backgroundLockPolicy !== undefined` の場合に `validateBackgroundLockPolicy` を必須検証する。
- **配色テーマ緩速切替不変条件（Rev.3・`REQ-114`）**:
  - `resolveThemeTransitionTiming(false)` は `{ durationMs: 4800, cleanupMs: 5100, reducedMotion: false }`（約 5 秒かけて緩やかに明暗切替）を返す。
  - `resolveThemeTransitionTiming(true)` は `{ durationMs: 300, cleanupMs: 400, reducedMotion: true }` を返す。
  - いずれの場合も常に `cleanupMs > durationMs` を満たす。
- **未解錠非機密表示プリファレンス ＆ 3 段階フォントサイズ正本カタログ不変条件（Rev.6・`REQ-189`）**:
  - `DisplayFontSizeKey`（`'sm' | 'md' | 'lg'`）は `src/domain/contracts.ts` の `FontSizeScale` と構造的に 100% 同一互換であり、ストア・UI 層で暗黙キャストなしに相互代入できる。
  - `listDisplayFontSizeOptions()` は `DISPLAY_FONT_SIZE_CATALOG`（`sm`: 14px / `md`: 16px / `lg`: 19px）の 3 件を決定論的昇順で返し、全項目は内部管理 ID を含まない平易な日本語ラベルを持ち、`toFontSizePreset` ⇄ `fromFontSizePreset` および `resolveDisplayFontSizePx` は全 3 件で可逆かつ `FONT_SIZE_PRESET_PX` と 100% 一致する。不正な `DisplayFontSizeKey` / `FontSizePreset` 入力時は `INVALID_INPUT`（`field: 'fontSize'`）を返す。
  - `validateLocalDisplayPreferences(raw)` はプレーンオブジェクト（`raw !== null && typeof raw === 'object' && !Array.isArray(raw)`）であることを検証（違反時 `INVALID_INPUT`, `field: 'preferences'`）したうえで、固有キー（`Object.keys(raw)` / `Object.prototype.hasOwnProperty.call`）に `'__proto__'` / `'constructor'` / `'prototype'` が含まれる場合は `INVALID_INPUT`（`field: 'preferences'`）で拒否する。続けて `typeof darkMode === 'boolean'`（違反時 `field: 'darkMode'`）および `fontSize` が `'sm' | 'md' | 'lg'`（違反時 `field: 'fontSize'`）を厳密検証し、返却値は **厳密に `{ darkMode, fontSize }` の 2 キーのみ** を持つ新規オブジェクトへ正規化して余剰・未知・PII フィールドを一切持ち越さない。
  - `parseLocalDisplayPreferencesJson(rawJson)` は非文字列・トリム後空文字・`LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH`（1024 文字）超過・不正 JSON を `INVALID_INPUT`（`field: 'rawJson'`）で拒否する。`JSON.parse` は `'{"__proto__":{},"darkMode":true,"fontSize":"md"}'` 等に対し固有プロパティ `'__proto__'` を生成するため、パース直後に `Object.prototype.hasOwnProperty.call(parsed, '__proto__' | 'constructor' | 'prototype')` を含む `validateLocalDisplayPreferences(parsed)` を必ず適用する。
  - `serializeLocalDisplayPreferences(prefs)` は `validateLocalDisplayPreferences(prefs)` を通過した非機密 2 項目のみを `JSON.stringify({ darkMode, fontSize })` として出力する（実行時 `as any` で事案名や秘密鍵プロパティが付与されていても 1 バイトも平文 JSON へ出力しない）。
  - `resolveSafeLocalDisplayPreferences(rawJson)` は例外を一切投げない全関数であり、有効な JSON 時は正規化済 2 項目を、未設定（`null`/`undefined`）または不正/破損/超過時は `DEFAULT_LOCAL_DISPLAY_PREFERENCES`（`{ darkMode: false, fontSize: 'md' }`）の新しいコピーを返す。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 将来的な暗号 KDF 基準引き上げや保護操作種別・再認証/自動ロック/バックグラウンド自動ロックポリシー・非機密表示プリファレンス項目拡張時に本部品のみ更新する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ①〜④ Rev.4 記載のとおり。⑤ バックグラウンド自動ロックの 4 段階選択肢・猶予時間判定を `useSessionSlice.ts` や `AppShell.tsx` へハードコード分散させる案（`REQ-140` 検討）。⑥ 未解錠表示設定の検証・正規化を新規ドメイン部品 `D-38` として独立切り出しする案、または `D-33` `WORKSPACE_PREF_STORAGE_KEYS` へ混在させる案（`REQ-189` 検討）。
- **棄却理由**: ⑤ `金庫・セキュリティ` 画面とグローバルヘッダーの自動ロックメニュー双方で同一 4 段階ポリシー（`disabled`/`immediate`/`1m`/`5m`）・説明文・時間境界判定を共有し、暗黙 `Date.now()` ゼロの純粋関数で境界値検証するため `D-30` Rev.5 へ統合した。⑥ テーマ・3 段階フォントサイズの定義責務はすでに `D-30` に帰属しており、薄いラッパ `D-38` を新設するより `D-30` Rev.6 へ統合する方が責務凝集度が高く、また `D-33` の 7 ストレージキーは解錠後ワークスペース局所レイアウト専用であるため、`DISPLAY_PREFERENCE_STORAGE_KEY` を `D-30` に正本配置し、ブラウザ `localStorage` I/O 境界のみ `B-17` へ分離した。
- **v2.6 Phase 3 リファクタリング記録（F-02 / F-03 解消）**: `DisplayFontSizeKey` と `src/domain/contracts.ts` `FontSizeScale` の構造同一互換を明記し、`validateLocalDisplayPreferences` / `parseLocalDisplayPreferencesJson` / `serializeLocalDisplayPreferences` のエラー `field` 名（`preferences`/`darkMode`/`fontSize`/`rawJson`）および `JSON.parse` 固有 `__proto__` キー検査規則を確定した。

## 6. ステータス（v2.6 Rev.6）
- **現在フェーズ**: v2.6 Rev.6 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
