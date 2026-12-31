/**
 * Phase 4 (Red) テスト: D-30 VaultConfigPolicy
 * SSOT: docs/interfaces/D30-vault-config-policy.md
 * テスト設計: docs/test-designs/batch1-crypto-config-security.md (D30-C01..C03, D30-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import type { ThemeMode } from '../../common/contracts';
import { vaultConfigPolicy } from '../vaultConfigPolicy';
import {
  ARGON2_ITERATIONS_BOUNDS,
  ARGON2_MEMORY_KIB_BOUNDS,
  ARGON2_PARALLELISM_BOUNDS,
  type Argon2Params,
  AUTO_LOCK_MINUTES_BOUNDS,
  BACKGROUND_LOCK_POLICY_MS,
  type BackgroundLockPolicy,
  type ByoFirebasePublicConfig,
  DEFAULT_BACKGROUND_LOCK_POLICY,
  DEFAULT_LOCAL_DISPLAY_PREFERENCES,
  DISPLAY_FONT_SIZE_CATALOG,
  DISPLAY_PREFERENCE_STORAGE_KEY,
  type DisplayFontSizeKey,
  FONT_SIZE_PRESET_PX,
  type FontSizePreset,
  LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH,
  type LocalDisplayPreferences,
  REAUTH_TIMEOUT_PRESET_MS,
  type ReauthTimeoutPreset,
  type VaultRuntimeConfig,
} from '../vaultConfigPolicy.contract';

const VALID_BYO_FIREBASE: ByoFirebasePublicConfig = {
  apiKey: 'AIzaSyD-ExamplePublicKey1234567890',
  authDomain: 'my-shokoban-vault.firebaseapp.com',
  projectId: 'my-shokoban-vault',
  appId: '1:123456789012:web:abcdef1234567890',
  firestoreDatabaseId: '(default)',
};

function createBaseConfig(overrides?: Partial<VaultRuntimeConfig>): VaultRuntimeConfig {
  return {
    operationMode: 'mode-a-local',
    autoLockMinutes: 15,
    fontSize: 'medium-16',
    theme: 'system',
    argon2: {
      memoryKiB: 65536,
      iterations: 3,
      parallelism: 1,
    },
    ...overrides,
  } as VaultRuntimeConfig;
}

describe('D-30: VaultConfigPolicy', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    const validModes: ReadonlyArray<
      readonly [VaultRuntimeConfig['operationMode'], FontSizePreset, ThemeMode]
    > = [
      ['mode-a-local', 'small-14', 'light'],
      ['mode-b-byo-cloud', 'medium-16', 'dark'],
      ['mode-c2-owner-firebase', 'large-19', 'system'],
    ];

    it.each(validModes)(
      '[Confirmation] D30-C01: validateRuntimeConfig は %s × %s × %s を正規化して ok: true を返す',
      (operationMode, fontSize, theme) => {
        // Arrange
        const config = createBaseConfig({ operationMode, fontSize, theme });

        // Act
        const result = vaultConfigPolicy.validateRuntimeConfig(config);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.operationMode).toBe(operationMode);
          expect(result.value.fontSize).toBe(fontSize);
          expect(result.value.theme).toBe(theme);
        }
      },
    );

    it('[Confirmation] D30-C01: validateRuntimeConfig は有効な byoFirebase 付き mode-c1-byo-firebase を受け入れる', () => {
      // Arrange
      const config: VaultRuntimeConfig = {
        operationMode: 'mode-c1-byo-firebase',
        autoLockMinutes: 30,
        fontSize: 'large-19',
        theme: 'dark',
        argon2: { memoryKiB: 65536, iterations: 4, parallelism: 2 },
        byoFirebase: VALID_BYO_FIREBASE,
      };

      // Act
      const result = vaultConfigPolicy.validateRuntimeConfig(config);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok && result.value.operationMode === 'mode-c1-byo-firebase') {
        expect(result.value.byoFirebase.projectId).toBe('my-shokoban-vault');
      }
    });

    it.each([
      [16, 65536, 131072],
      [4, 32768, 65536],
      [2, 32768, 65536],
      [null, 32768, 65536],
    ] as const)(
      '[Confirmation] D30-C02: resolveSafeArgon2Params は deviceMemoryGiB=%s に対して安全下限(>=32768 KiB)を満たすパラメータを返す',
      (deviceMemoryGiB, minExpectedKiB, maxExpectedKiB) => {
        // Act
        const result = vaultConfigPolicy.resolveSafeArgon2Params(deviceMemoryGiB);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.memoryKiB).toBeGreaterThanOrEqual(minExpectedKiB);
          expect(result.value.memoryKiB).toBeLessThanOrEqual(maxExpectedKiB);
          expect(result.value.iterations).toBeGreaterThanOrEqual(3);
          expect(result.value.parallelism).toBeGreaterThanOrEqual(1);
          expect(result.value.parallelism).toBeLessThanOrEqual(4);
        }
      },
    );

    it('[Confirmation] D30-C03: validateByoFirebaseConfig は必須キー完備の公開設定オブジェクトを受け入れる', () => {
      // Act
      const result = vaultConfigPolicy.validateByoFirebaseConfig(VALID_BYO_FIREBASE);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.apiKey).toBe(VALID_BYO_FIREBASE.apiKey);
        expect(result.value.authDomain).toBe(VALID_BYO_FIREBASE.authDomain);
        expect(result.value.projectId).toBe(VALID_BYO_FIREBASE.projectId);
        expect(result.value.appId).toBe(VALID_BYO_FIREBASE.appId);
      }
    });

    it('[Confirmation] D30-C04: listArgon2Presets は決定論3プリセットを返し uiStepKiB=8192 かつ任意整数(40000)も許容する', () => {
      // Act
      const presets = vaultConfigPolicy.listArgon2Presets();
      const nonStepResult = vaultConfigPolicy.resolveSafeArgon2Params(null, {
        memoryKiB: 40000,
        iterations: 3,
        parallelism: 1,
      });

      // Assert
      expect(ARGON2_MEMORY_KIB_BOUNDS).toEqual({ min: 32768, max: 262144, uiStepKiB: 8192 });
      expect(ARGON2_ITERATIONS_BOUNDS).toEqual({ min: 3, max: 16 });
      expect(ARGON2_PARALLELISM_BOUNDS).toEqual({ min: 1, max: 4 });
      expect(presets.map((preset) => [preset.id, preset.params])).toEqual([
        ['mobile-safe-32mib', { memoryKiB: 32768, iterations: 4, parallelism: 1 }],
        ['standard-64mib', { memoryKiB: 65536, iterations: 3, parallelism: 1 }],
        ['desktop-high-128mib', { memoryKiB: 131072, iterations: 4, parallelism: 1 }],
      ]);
      for (const preset of presets) {
        expect(preset.label.trim().length).toBeGreaterThan(0);
        expect(preset.description.trim().length).toBeGreaterThan(0);
        const validated = vaultConfigPolicy.resolveSafeArgon2Params(null, preset.params);
        expect(validated).toEqual({ ok: true, value: preset.params });
      }
      expect(nonStepResult).toEqual({
        ok: true,
        value: { memoryKiB: 40000, iterations: 3, parallelism: 1 },
      });
    });

    it.each([
      [null, 'mobile-safe-32mib', { memoryKiB: 32768, iterations: 4, parallelism: 1 }],
      [2, 'mobile-safe-32mib', { memoryKiB: 32768, iterations: 4, parallelism: 1 }],
      [4, 'standard-64mib', { memoryKiB: 65536, iterations: 3, parallelism: 1 }],
      [7.9, 'standard-64mib', { memoryKiB: 65536, iterations: 3, parallelism: 1 }],
      [8, 'desktop-high-128mib', { memoryKiB: 131072, iterations: 4, parallelism: 1 }],
      [16, 'desktop-high-128mib', { memoryKiB: 131072, iterations: 4, parallelism: 1 }],
    ] as const)(
      '[Confirmation] D30-C05: resolveSafeArgon2Params(%s) はプリセット %s と1対1一致し classifyArgon2Preset が同IDを返す',
      (deviceMemoryGiB, expectedPresetId, expectedParams) => {
        // Act
        const resolved = vaultConfigPolicy.resolveSafeArgon2Params(deviceMemoryGiB);

        // Assert
        expect(resolved).toEqual({ ok: true, value: expectedParams });
        if (resolved.ok) {
          expect(vaultConfigPolicy.classifyArgon2Preset(resolved.value)).toEqual({
            ok: true,
            value: expectedPresetId,
          });
        }
      },
    );

    it.each([
      { memoryKiB: 49152, iterations: 5, parallelism: 2 },
      { memoryKiB: 32768, iterations: 3, parallelism: 1 },
      { memoryKiB: 262144, iterations: 16, parallelism: 4 },
    ] as const)(
      '[Confirmation] D30-C05: classifyArgon2Preset は境界内の任意設定 %j を custom と分類する',
      (customParams) => {
        // Act & Assert
        expect(vaultConfigPolicy.classifyArgon2Preset(customParams)).toEqual({
          ok: true,
          value: 'custom',
        });
      },
    );

    it('[Confirmation] D30-C06: validateAutoLockMinutes と validateFontSizePreset が全正規境界を受理する', () => {
      // Assert auto-lock minutes
      expect(AUTO_LOCK_MINUTES_BOUNDS).toEqual({ min: 1, max: 120, defaultMinutes: 15 });
      for (const minutes of [1, 15, 60, 120]) {
        expect(vaultConfigPolicy.validateAutoLockMinutes(minutes)).toEqual({
          ok: true,
          value: minutes,
        });
      }

      // Assert 3-step font size presets
      expect(FONT_SIZE_PRESET_PX).toEqual({
        'small-14': 14,
        'medium-16': 16,
        'large-19': 19,
      });
      for (const [preset, expectedPx] of Object.entries(FONT_SIZE_PRESET_PX) as Array<
        [FontSizePreset, 14 | 16 | 19]
      >) {
        expect(vaultConfigPolicy.validateFontSizePreset(preset)).toEqual({
          ok: true,
          value: { preset, rootFontPx: expectedPx },
        });
      }
    });
  });

  describe('[Falsification] 破壊的テスト・安全下限・秘密鍵誤貼付検知', () => {
    const boundaryFailures: ReadonlyArray<readonly [string, Partial<VaultRuntimeConfig>]> = [
      [
        'memoryKiB = 32767 (下限割れ)',
        { argon2: { memoryKiB: 32767, iterations: 3, parallelism: 1 } },
      ],
      [
        'iterations = 2 (下限割れ)',
        { argon2: { memoryKiB: 65536, iterations: 2, parallelism: 1 } },
      ],
      [
        'parallelism = 0 (下限割れ)',
        { argon2: { memoryKiB: 65536, iterations: 3, parallelism: 0 } },
      ],
      [
        'parallelism = 5 (上限超過)',
        { argon2: { memoryKiB: 65536, iterations: 3, parallelism: 5 } },
      ],
      ['autoLockMinutes = 0 (無効化禁止)', { autoLockMinutes: 0 }],
      ['autoLockMinutes = -1 (負数)', { autoLockMinutes: -1 }],
      ['autoLockMinutes = 121 (上限120超過)', { autoLockMinutes: 121 }],
      ['autoLockMinutes = 1441 (大幅超過)', { autoLockMinutes: 1441 }],
    ];

    it.each(boundaryFailures)(
      '[Falsification #2] D30-F01: 境界違反 (%s) は validateRuntimeConfig で INVALID_INPUT を返す',
      (_label, overrides) => {
        // Arrange
        const config = createBaseConfig(overrides);

        // Act
        const result = vaultConfigPolicy.validateRuntimeConfig(config);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #2] D30-F01: resolveSafeArgon2Params に安全下限未満の requested を渡しても INVALID_INPUT で拒否する', () => {
      // Act
      const weakMemory = vaultConfigPolicy.resolveSafeArgon2Params(8, { memoryKiB: 16384 });
      const weakIterations = vaultConfigPolicy.resolveSafeArgon2Params(8, { iterations: 1 });

      // Assert
      expect(weakMemory.ok).toBe(false);
      expect(weakIterations.ok).toBe(false);
      if (!weakMemory.ok) {
        expect(weakMemory.error.code).toBe('INVALID_INPUT');
      }
      if (!weakIterations.ok) {
        expect(weakIterations.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #1/#3] D30-F02: Mode C-1 で byoFirebase 欠落・不正 authDomain・非規定フォントサイズは INVALID_INPUT を返す', () => {
      // Arrange
      const missingByo = {
        ...createBaseConfig(),
        operationMode: 'mode-c1-byo-firebase',
      } as unknown as VaultRuntimeConfig;
      const badDomain: VaultRuntimeConfig = {
        operationMode: 'mode-c1-byo-firebase',
        autoLockMinutes: 15,
        fontSize: 'medium-16',
        theme: 'light',
        argon2: { memoryKiB: 65536, iterations: 3, parallelism: 1 },
        byoFirebase: {
          ...VALID_BYO_FIREBASE,
          authDomain: 'https://invalid domain with spaces',
        },
      };
      const badFont = {
        ...createBaseConfig(),
        fontSize: 'giant-32',
      } as unknown as VaultRuntimeConfig;

      // Act & Assert
      for (const invalidConfig of [missingByo, badDomain, badFont]) {
        const result = vaultConfigPolicy.validateRuntimeConfig(invalidConfig);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it.each([
      ['null', null],
      ['配列', ['invalid']],
      ['文字列', 'not-an-object'],
      [
        'Service Account private_key 誤貼付',
        {
          ...VALID_BYO_FIREBASE,
          private_key:
            '-----BEGIN PRIVATE KEY-----\nMIIEvAIBADANBgkqhkiG9w0\n-----END PRIVATE KEY-----',
          client_email: 'admin@project.iam.gserviceaccount.com',
        },
      ],
      [
        'service_account 型混入',
        {
          ...VALID_BYO_FIREBASE,
          type: 'service_account',
        },
      ],
    ])(
      '[Falsification #11] D30-F03: validateByoFirebaseConfig は異常・秘密鍵混入 (%s) を INVALID_INPUT で拒否する',
      (_label, raw) => {
        // Act
        const result = vaultConfigPolicy.validateByoFirebaseConfig(raw);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it.each<readonly [string, Argon2Params]>([
      ['memoryKiB=32767 (下限割れ)', { memoryKiB: 32767, iterations: 3, parallelism: 1 }],
      ['memoryKiB=262145 (上限超過)', { memoryKiB: 262145, iterations: 3, parallelism: 1 }],
      ['memoryKiB=65536.5 (小数)', { memoryKiB: 65536.5, iterations: 3, parallelism: 1 }],
      ['iterations=2 (下限割れ)', { memoryKiB: 65536, iterations: 2, parallelism: 1 }],
      ['iterations=17 (上限超過)', { memoryKiB: 65536, iterations: 17, parallelism: 1 }],
      ['iterations=3.5 (小数)', { memoryKiB: 65536, iterations: 3.5, parallelism: 1 }],
      ['parallelism=0 (下限割れ)', { memoryKiB: 65536, iterations: 3, parallelism: 0 }],
      ['parallelism=5 (上限超過)', { memoryKiB: 65536, iterations: 3, parallelism: 5 }],
      ['parallelism=NaN', { memoryKiB: 65536, iterations: 3, parallelism: Number.NaN }],
      [
        'memoryKiB=Infinity',
        { memoryKiB: Number.POSITIVE_INFINITY, iterations: 3, parallelism: 1 },
      ],
    ])(
      '[Falsification #2/#3/#10] D30-F04: classifyArgon2Preset は境界外・非整数 (%s) を INVALID_INPUT で拒否する',
      (_label, params) => {
        // Act
        const result = vaultConfigPolicy.classifyArgon2Preset(params);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it.each([0, -1, 121, 15.5, Number.NaN, Number.POSITIVE_INFINITY])(
      '[Falsification #2/#3] D30-F05: validateAutoLockMinutes(%s) は INVALID_INPUT (field=autoLockMinutes) を返す',
      (invalidMinutes) => {
        // Act
        const result = vaultConfigPolicy.validateAutoLockMinutes(invalidMinutes);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
          expect(result.error.field).toBe('autoLockMinutes');
        }
      },
    );

    it.each<unknown>([null, undefined, '', '   ', 'medium-16 ', 'huge-32', 16])(
      '[Falsification #1/#3] D30-F06: validateFontSizePreset(%j) は INVALID_INPUT (field=fontSize) を返す',
      (invalidPreset) => {
        // Act
        const result = vaultConfigPolicy.validateFontSizePreset(invalidPreset);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
          expect(result.error.field).toBe('fontSize');
        }
      },
    );
  });

  describe('v1.5 Rev.2 (REQ-110): 再認証タイムアウトポリシー (D30-C05..C07, D30-F05)', () => {
    it('[Confirmation] D30-C05(v1.5): listReauthTimeoutPresets は厳密順5プリセットを返し、validateReauthTimeoutPreset / validateRuntimeConfig が全5値を受理する', () => {
      // Act
      const presets = vaultConfigPolicy.listReauthTimeoutPresets();

      // Assert
      expect(presets).toHaveLength(5);
      expect(presets.map((p) => [p.preset, p.strictnessRank, p.ttlMs])).toEqual([
        ['always', 0, 0],
        ['5m', 1, 300_000],
        ['15m', 2, 900_000],
        ['30m', 3, 1_800_000],
        ['until-lock', 4, null],
      ]);
      expect(REAUTH_TIMEOUT_PRESET_MS).toEqual({
        always: 0,
        '5m': 300_000,
        '15m': 900_000,
        '30m': 1_800_000,
        'until-lock': null,
      });
      for (const item of presets) {
        expect(item.label.trim().length).toBeGreaterThan(0);
        expect(item.shortLabel.trim().length).toBeGreaterThan(0);
        expect(item.description.trim().length).toBeGreaterThan(0);
        expect(vaultConfigPolicy.validateReauthTimeoutPreset(item.preset)).toEqual({
          ok: true,
          value: item.preset,
        });
        const runtimeRes = vaultConfigPolicy.validateRuntimeConfig(
          createBaseConfig({ reauthTimeoutPreset: item.preset }),
        );
        expect(runtimeRes.ok).toBe(true);
        if (runtimeRes.ok) {
          expect(runtimeRes.value.reauthTimeoutPreset).toBe(item.preset);
        }
      }

      // Unspecified reauthTimeoutPreset stays valid for backward compatibility
      const omittedRes = vaultConfigPolicy.validateRuntimeConfig(createBaseConfig());
      expect(omittedRes.ok).toBe(true);
    });

    it('[Confirmation] D30-C06(v1.5): evaluateReauthSessionValid が全プリセットの有効/失効境界を時刻注入で正確に判定する', () => {
      const now = 1_700_000_000_000;

      // always is never cached even at elapsed = 0
      expect(
        vaultConfigPolicy.evaluateReauthSessionValid({
          preset: 'always',
          lastVerifiedAtMs: now,
          nowEpochMs: now,
        }),
      ).toEqual({
        ok: true,
        value: { valid: false, remainingMs: 0, requiresPassphraseNow: true },
      });

      // lastVerifiedAtMs === null requires passphrase across all presets including until-lock
      for (const preset of ['always', '5m', '15m', '30m', 'until-lock'] as const) {
        const res = vaultConfigPolicy.evaluateReauthSessionValid({
          preset,
          lastVerifiedAtMs: null,
          nowEpochMs: now,
        });
        expect(res).toEqual({
          ok: true,
          value: {
            valid: false,
            remainingMs: preset === 'always' ? 0 : null,
            requiresPassphraseNow: true,
          },
        });
      }

      // until-lock stays valid even 24 hours later once verified
      expect(
        vaultConfigPolicy.evaluateReauthSessionValid({
          preset: 'until-lock',
          lastVerifiedAtMs: now - 24 * 60 * 60 * 1000,
          nowEpochMs: now,
        }),
      ).toEqual({
        ok: true,
        value: { valid: true, remainingMs: null, requiresPassphraseNow: false },
      });

      // 5m / 15m / 30m exact boundaries (ttl - 1 valid, ttl expired, ttl + 1 expired)
      const timedCases: readonly [Exclude<ReauthTimeoutPreset, 'always' | 'until-lock'>, number][] =
        [
          ['5m', 300_000],
          ['15m', 900_000],
          ['30m', 1_800_000],
        ];
      for (const [preset, ttl] of timedCases) {
        expect(
          vaultConfigPolicy.evaluateReauthSessionValid({
            preset,
            lastVerifiedAtMs: now - (ttl - 1),
            nowEpochMs: now,
          }),
        ).toEqual({
          ok: true,
          value: { valid: true, remainingMs: 1, requiresPassphraseNow: false },
        });
        expect(
          vaultConfigPolicy.evaluateReauthSessionValid({
            preset,
            lastVerifiedAtMs: now - ttl,
            nowEpochMs: now,
          }),
        ).toEqual({
          ok: true,
          value: { valid: false, remainingMs: 0, requiresPassphraseNow: true },
        });
        expect(
          vaultConfigPolicy.evaluateReauthSessionValid({
            preset,
            lastVerifiedAtMs: now - (ttl + 1),
            nowEpochMs: now,
          }),
        ).toEqual({
          ok: true,
          value: { valid: false, remainingMs: 0, requiresPassphraseNow: true },
        });
      }
    });

    const orderedPresets: readonly ReauthTimeoutPreset[] = [
      'always',
      '5m',
      '15m',
      '30m',
      'until-lock',
    ];
    const transitionPairs: Array<
      readonly [ReauthTimeoutPreset, ReauthTimeoutPreset, number, number]
    > = [];
    orderedPresets.forEach((current, curRank) => {
      orderedPresets.forEach((next, nextRank) => {
        transitionPairs.push([current, next, curRank, nextRank]);
      });
    });

    it.each(transitionPairs)(
      '[Confirmation] D30-C07(v1.5): evaluateReauthPolicyTransition(%s -> %s) が全25組で方向・パスフレーズ要否・キャッシュ破棄を正確に返す',
      (current, next, curRank, nextRank) => {
        const res = vaultConfigPolicy.evaluateReauthPolicyTransition(current, next);
        expect(res.ok).toBe(true);
        if (!res.ok) return;

        if (nextRank === curRank) {
          expect(res.value).toEqual({
            direction: 'unchanged',
            requiresPassphraseConfirmation: false,
            shouldClearExistingReauthSession: false,
          });
        } else if (nextRank < curRank) {
          expect(res.value).toEqual({
            direction: 'tightening',
            requiresPassphraseConfirmation: false,
            shouldClearExistingReauthSession: true,
          });
        } else {
          expect(res.value).toEqual({
            direction: 'relaxing',
            requiresPassphraseConfirmation: false,
            shouldClearExistingReauthSession: false,
          });
        }
      },
    );

    it('[Falsification #1/#2/#3] D30-F05(v1.5): 再認証ポリシー不正値・未来時刻（時計逆転）を INVALID_INPUT で拒否する', () => {
      // Invalid presets
      for (const bad of ['1m', 'infinite', '', null, 300, {}]) {
        const pRes = vaultConfigPolicy.validateReauthTimeoutPreset(bad);
        expect(pRes.ok).toBe(false);
        if (!pRes.ok) {
          expect(pRes.error.code).toBe('INVALID_INPUT');
          expect(pRes.error.field).toBe('reauthTimeoutPreset');
        }

        const cRes = vaultConfigPolicy.validateRuntimeConfig(
          createBaseConfig({ reauthTimeoutPreset: bad as ReauthTimeoutPreset }),
        );
        expect(cRes.ok).toBe(false);
        if (!cRes.ok) {
          expect(cRes.error.code).toBe('INVALID_INPUT');
          expect(cRes.error.field).toBe('reauthTimeoutPreset');
        }
      }

      // Invalid evaluateReauthSessionValid inputs including clock rollback (future lastVerifiedAtMs)
      const invalidSessionInputs: Array<readonly [unknown, string]> = [
        [null, 'input'],
        [{ preset: '10m', lastVerifiedAtMs: null, nowEpochMs: 1000 }, 'preset'],
        [{ preset: '5m', lastVerifiedAtMs: null, nowEpochMs: -1 }, 'nowEpochMs'],
        [{ preset: '5m', lastVerifiedAtMs: null, nowEpochMs: Number.NaN }, 'nowEpochMs'],
        [
          { preset: '5m', lastVerifiedAtMs: null, nowEpochMs: Number.POSITIVE_INFINITY },
          'nowEpochMs',
        ],
        [{ preset: '5m', lastVerifiedAtMs: -5, nowEpochMs: 1000 }, 'lastVerifiedAtMs'],
        [{ preset: '5m', lastVerifiedAtMs: Number.NaN, nowEpochMs: 1000 }, 'lastVerifiedAtMs'],
        [{ preset: '5m', lastVerifiedAtMs: 1001, nowEpochMs: 1000 }, 'lastVerifiedAtMs'],
      ];
      for (const [badInput, expectedField] of invalidSessionInputs) {
        const res = vaultConfigPolicy.evaluateReauthSessionValid(badInput as never);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe(expectedField);
        }
      }

      // Invalid transition presets
      const badCur = vaultConfigPolicy.evaluateReauthPolicyTransition('bad' as never, '5m');
      expect(badCur.ok).toBe(false);
      if (!badCur.ok) {
        expect(badCur.error.code).toBe('INVALID_INPUT');
        expect(badCur.error.field).toBe('current');
      }
      const badNext = vaultConfigPolicy.evaluateReauthPolicyTransition('5m', 'bad' as never);
      expect(badNext.ok).toBe(false);
      if (!badNext.ok) {
        expect(badNext.error.code).toBe('INVALID_INPUT');
        expect(badNext.error.field).toBe('next');
      }
    });
  });

  describe('v1.6 Rev.3 (REQ-114 / REQ-116): 保護操作別認証・ロック2方式・約5秒緩やか配色フェード', () => {
    it('[Confirmation] D30-C08: evaluateProtectedActionReauth が4種保護操作の認証要否を正確に判定し、listLockModeDescriptors と resolveThemeTransitionTiming が規定値を返す', () => {
      const now = 1_700_000_000_000;

      // irreversible-delete ALWAYS requires passphrase even within valid until-lock window
      const irreversible = vaultConfigPolicy.evaluateProtectedActionReauth({
        action: 'irreversible-delete',
        preset: 'until-lock',
        lastVerifiedAtMs: now - 1000,
        nowEpochMs: now,
      });
      expect(irreversible).toEqual({
        ok: true,
        value: {
          action: 'irreversible-delete',
          requiresPassphraseNow: true,
          remainingMs: null,
          alwaysRequiresPassphrase: true,
        },
      });

      // reveal-real-names / dismiss-privacy-cover / approve-ai-soft-delete respect valid session
      for (const action of [
        'reveal-real-names',
        'dismiss-privacy-cover',
        'approve-ai-soft-delete',
      ] as const) {
        const withinWindow = vaultConfigPolicy.evaluateProtectedActionReauth({
          action,
          preset: '5m',
          lastVerifiedAtMs: now - 60_000,
          nowEpochMs: now,
        });
        expect(withinWindow).toEqual({
          ok: true,
          value: {
            action,
            requiresPassphraseNow: false,
            remainingMs: 240_000,
            alwaysRequiresPassphrase: false,
          },
        });

        const expired = vaultConfigPolicy.evaluateProtectedActionReauth({
          action,
          preset: '5m',
          lastVerifiedAtMs: now - 300_000,
          nowEpochMs: now,
        });
        expect(expired).toEqual({
          ok: true,
          value: {
            action,
            requiresPassphraseNow: true,
            remainingMs: 0,
            alwaysRequiresPassphrase: false,
          },
        });
      }

      // listLockModeDescriptors
      const lockModes = vaultConfigPolicy.listLockModeDescriptors();
      expect(lockModes).toHaveLength(2);
      expect(lockModes.map((m) => m.kind)).toEqual(['privacy-cover', 'full-lock']);
      expect(lockModes[0]?.zeroizesKeysInMemory).toBe(false);
      expect(lockModes[0]?.usesReauthWindowOnResume).toBe(true);
      expect(lockModes[1]?.zeroizesKeysInMemory).toBe(true);
      expect(lockModes[1]?.usesReauthWindowOnResume).toBe(false);

      // resolveThemeTransitionTiming
      expect(vaultConfigPolicy.resolveThemeTransitionTiming(false)).toEqual({
        durationMs: 4800,
        cleanupMs: 5100,
        reducedMotion: false,
      });
      expect(vaultConfigPolicy.resolveThemeTransitionTiming(true)).toEqual({
        durationMs: 300,
        cleanupMs: 400,
        reducedMotion: true,
      });
    });

    it('[Falsification #1/#2/#3] D30-F06: evaluateProtectedActionReauth の不正action・不正preset・未来時刻を INVALID_INPUT で拒否する', () => {
      const badAction = vaultConfigPolicy.evaluateProtectedActionReauth({
        action: 'unknown-action' as never,
        preset: '5m',
        lastVerifiedAtMs: 1000,
        nowEpochMs: 2000,
      });
      const badPreset = vaultConfigPolicy.evaluateProtectedActionReauth({
        action: 'reveal-real-names',
        preset: '99m' as never,
        lastVerifiedAtMs: 1000,
        nowEpochMs: 2000,
      });
      const futureVerified = vaultConfigPolicy.evaluateProtectedActionReauth({
        action: 'reveal-real-names',
        preset: '5m',
        lastVerifiedAtMs: 3000,
        nowEpochMs: 2000,
      });

      expect(badAction.ok).toBe(false);
      if (!badAction.ok) {
        expect(badAction.error.code).toBe('INVALID_INPUT');
        expect(badAction.error.field).toBe('action');
      }
      expect(badPreset.ok).toBe(false);
      if (!badPreset.ok) {
        expect(badPreset.error.code).toBe('INVALID_INPUT');
        expect(badPreset.error.field).toBe('preset');
      }
      expect(futureVerified.ok).toBe(false);
      if (!futureVerified.ok) {
        expect(futureVerified.error.code).toBe('INVALID_INPUT');
        expect(futureVerified.error.field).toBe('lastVerifiedAtMs');
      }
    });
  });

  describe('[v1.7 REQ-131] 自動ロック5プリセット＆セキュリティタイマー役割対比説明', () => {
    it('[Confirmation] D30-C09: listAutoLockPresets は 5/15/30/60/120 分を昇順で返し、describeSecurityTimerRoles は内部IDゼロで2種タイマーの違いを説明する', () => {
      const presets = vaultConfigPolicy.listAutoLockPresets();
      expect(presets.map((p) => p.minutes)).toEqual([5, 15, 30, 60, 120]);
      const forbiddenPattern = /REQ-\d+|\b[DOBA]-\d{2}\b|Phase\s*\d|\bSSOT\b|Rev\.\d+|本体/;
      for (const preset of presets) {
        expect(preset.label.trim().length).toBeGreaterThan(0);
        expect(preset.shortLabel.trim().length).toBeGreaterThan(0);
        expect(preset.description.trim().length).toBeGreaterThan(0);
        expect(`${preset.label}\n${preset.shortLabel}\n${preset.description}`).not.toMatch(
          forbiddenPattern,
        );
        expect(vaultConfigPolicy.validateAutoLockMinutes(preset.minutes)).toEqual({
          ok: true,
          value: preset.minutes,
        });
      }

      const roles = vaultConfigPolicy.describeSecurityTimerRoles();
      const texts = [
        roles.autoLockTitle,
        roles.autoLockSummary,
        roles.autoLockBehavior,
        roles.reauthTitle,
        roles.reauthSummary,
        roles.reauthDifferenceNote,
      ];
      for (const text of texts) {
        expect(text.trim().length).toBeGreaterThan(0);
        expect(text).not.toMatch(forbiddenPattern);
      }
      expect(roles.autoLockBehavior).toMatch(/Zeroize|破棄|消去/);
    });

    it('[Falsification #2/#5] D30-F07: listAutoLockPresets は防御コピーを返し外部改変の影響を受けない', () => {
      const first = vaultConfigPolicy.listAutoLockPresets();
      (first as unknown as Array<Record<string, unknown>>).push({ minutes: 999 });
      expect(vaultConfigPolicy.listAutoLockPresets().map((p) => p.minutes)).toEqual([
        5, 15, 30, 60, 120,
      ]);
    });
  });

  describe('[v1.8 Rev.5 REQ-140] バックグラウンド時自動ロックポリシー (D30-C10, D30-F08)', () => {
    it('[Confirmation] D30-C10: listBackgroundLockPolicies 4段階・validateBackgroundLockPolicy・evaluateBackgroundLock境界ミリ秒・validateRuntimeConfig を正確に検証する', () => {
      expect(DEFAULT_BACKGROUND_LOCK_POLICY).toBe('5m');
      expect(BACKGROUND_LOCK_POLICY_MS).toEqual({
        disabled: null,
        immediate: 0,
        '1m': 60_000,
        '5m': 300_000,
      });

      const list = vaultConfigPolicy.listBackgroundLockPolicies();
      expect(list.map((d) => [d.policy, d.delayMs])).toEqual([
        ['disabled', null],
        ['immediate', 0],
        ['1m', 60_000],
        ['5m', 300_000],
      ]);

      const forbiddenPattern = /REQ-\d+|\b[DOBA]-\d{2}\b|Phase\s*\d|\bSSOT\b|Rev\.\d+|本体/;
      for (const item of list) {
        expect(item.label.trim().length).toBeGreaterThan(0);
        expect(item.shortLabel.trim().length).toBeGreaterThan(0);
        expect(item.description.trim().length).toBeGreaterThan(0);
        expect(`${item.label}\n${item.shortLabel}\n${item.description}`).not.toMatch(
          forbiddenPattern,
        );
        expect(vaultConfigPolicy.validateBackgroundLockPolicy(item.policy)).toEqual({
          ok: true,
          value: item.policy,
        });
        const cfgRes = vaultConfigPolicy.validateRuntimeConfig(
          createBaseConfig({ backgroundLockPolicy: item.policy }),
        );
        expect(cfgRes.ok).toBe(true);
        if (cfgRes.ok) {
          expect(cfgRes.value.backgroundLockPolicy).toBe(item.policy);
        }
      }

      const baseNow = 1_700_000_500_000;
      // null hiddenSince -> never lock
      for (const policy of ['disabled', 'immediate', '1m', '5m'] as const) {
        expect(
          vaultConfigPolicy.evaluateBackgroundLock({
            policy,
            hiddenSinceEpochMs: null,
            nowEpochMs: baseNow,
          }),
        ).toEqual({ ok: true, value: { shouldLockNow: false, remainingMs: null } });
      }
      // disabled never locks even after 10 hours
      expect(
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: 'disabled',
          hiddenSinceEpochMs: baseNow - 36_000_000,
          nowEpochMs: baseNow,
        }),
      ).toEqual({ ok: true, value: { shouldLockNow: false, remainingMs: null } });
      // immediate locks at elapsed = 0
      expect(
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: 'immediate',
          hiddenSinceEpochMs: baseNow,
          nowEpochMs: baseNow,
        }),
      ).toEqual({ ok: true, value: { shouldLockNow: true, remainingMs: 0 } });
      // 1m exact boundaries
      expect(
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: '1m',
          hiddenSinceEpochMs: baseNow - 59_999,
          nowEpochMs: baseNow,
        }),
      ).toEqual({ ok: true, value: { shouldLockNow: false, remainingMs: 1 } });
      expect(
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: '1m',
          hiddenSinceEpochMs: baseNow - 60_000,
          nowEpochMs: baseNow,
        }),
      ).toEqual({ ok: true, value: { shouldLockNow: true, remainingMs: 0 } });
      // 5m exact boundaries
      expect(
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: '5m',
          hiddenSinceEpochMs: baseNow - 299_999,
          nowEpochMs: baseNow,
        }),
      ).toEqual({ ok: true, value: { shouldLockNow: false, remainingMs: 1 } });
      expect(
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: '5m',
          hiddenSinceEpochMs: baseNow - 300_000,
          nowEpochMs: baseNow,
        }),
      ).toEqual({ ok: true, value: { shouldLockNow: true, remainingMs: 0 } });
    });

    it('[Falsification #1/#2/#5] D30-F08: 不正ポリシー・負数/NaN/未来時刻(hiddenSince > now) を INVALID_INPUT で拒否し配列防御コピーを維持する', () => {
      for (const bad of [null, undefined, '', '10m', 60, {}]) {
        const res = vaultConfigPolicy.validateBackgroundLockPolicy(bad);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe('backgroundLockPolicy');
        }
      }

      const badCfg = vaultConfigPolicy.validateRuntimeConfig(
        createBaseConfig({ backgroundLockPolicy: '99m' as BackgroundLockPolicy }),
      );
      expect(badCfg.ok).toBe(false);
      if (!badCfg.ok) {
        expect(badCfg.error.code).toBe('INVALID_INPUT');
        expect(badCfg.error.field).toBe('backgroundLockPolicy');
      }

      const badEvals = [
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: 'bad' as BackgroundLockPolicy,
          hiddenSinceEpochMs: 1000,
          nowEpochMs: 2000,
        }),
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: '1m',
          hiddenSinceEpochMs: -1,
          nowEpochMs: 2000,
        }),
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: '1m',
          hiddenSinceEpochMs: 1000,
          nowEpochMs: Number.NaN,
        }),
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: '5m',
          hiddenSinceEpochMs: 3000,
          nowEpochMs: 2000,
        }),
        vaultConfigPolicy.evaluateBackgroundLock({
          policy: 'disabled',
          hiddenSinceEpochMs: 3000,
          nowEpochMs: 2000,
        }),
      ];
      for (const ev of badEvals) {
        expect(ev.ok).toBe(false);
        if (!ev.ok) expect(ev.error.code).toBe('INVALID_INPUT');
      }

      const copy = vaultConfigPolicy.listBackgroundLockPolicies();
      (copy as unknown as Array<Record<string, unknown>>).push({ policy: 'hacked' });
      expect(vaultConfigPolicy.listBackgroundLockPolicies()).toHaveLength(4);
    });
  });

  describe('[v2.6 Rev.6 REQ-189] 非機密表示プリファレンス・フォントカタログ (D30-V26-C01..C07, D30-V26-F01..F06)', () => {
    it('[Confirmation] D30-V26-C01: DISPLAY_FONT_SIZE_CATALOG と listDisplayFontSizeOptions が 3 段階を決定論昇順・内部管理IDゼロで返す', () => {
      // Act
      const options = vaultConfigPolicy.listDisplayFontSizeOptions();

      // Assert
      expect(DISPLAY_FONT_SIZE_CATALOG).toHaveLength(3);
      expect(options).toHaveLength(3);
      expect(options.map((item) => [item.key, item.preset, item.px])).toEqual([
        ['sm', 'small-14', 14],
        ['md', 'medium-16', 16],
        ['lg', 'large-19', 19],
      ]);
      const forbiddenPattern = /REQ-\d+|\b[DOBAU]-\d{2}\b|Phase\s*\d|\bSSOT\b|Rev\.\d+/;
      for (const option of options) {
        expect(option.label.trim().length).toBeGreaterThan(0);
        expect(option.shortLabel.trim().length).toBeGreaterThan(0);
        expect(`${option.label}\n${option.shortLabel}`).not.toMatch(forbiddenPattern);
      }

      // Defensive copy verification
      (options as unknown as Array<Record<string, unknown>>).push({ key: 'xl' });
      expect(vaultConfigPolicy.listDisplayFontSizeOptions()).toHaveLength(3);
    });

    it.each<readonly [DisplayFontSizeKey, 14 | 16 | 19]>([
      ['sm', 14],
      ['md', 16],
      ['lg', 19],
    ])(
      '[Confirmation] D30-V26-C02: validateDisplayFontSizeKey(%s) と resolveDisplayFontSizePx(%s) が正規値 %dpx を返す',
      (key, expectedPx) => {
        expect(vaultConfigPolicy.validateDisplayFontSizeKey(key)).toEqual({
          ok: true,
          value: key,
        });
        expect(vaultConfigPolicy.resolveDisplayFontSizePx(key)).toEqual({
          ok: true,
          value: expectedPx,
        });
      },
    );

    it.each<readonly [DisplayFontSizeKey, FontSizePreset, 14 | 16 | 19]>([
      ['sm', 'small-14', 14],
      ['md', 'medium-16', 16],
      ['lg', 'large-19', 19],
    ])(
      '[Confirmation] D30-V26-C03: toFontSizePreset / fromFontSizePreset が %s ⇄ %s を完全双方向変換する',
      (key, preset, px) => {
        const toRes = vaultConfigPolicy.toFontSizePreset(key);
        expect(toRes).toEqual({ ok: true, value: preset });
        if (!toRes.ok) return;

        const fromRes = vaultConfigPolicy.fromFontSizePreset(toRes.value);
        expect(fromRes).toEqual({ ok: true, value: key });
        expect(FONT_SIZE_PRESET_PX[toRes.value]).toBe(px);
      },
    );

    const validDisplayPairs: readonly LocalDisplayPreferences[] = [
      { darkMode: false, fontSize: 'sm' },
      { darkMode: false, fontSize: 'md' },
      { darkMode: false, fontSize: 'lg' },
      { darkMode: true, fontSize: 'sm' },
      { darkMode: true, fontSize: 'md' },
      { darkMode: true, fontSize: 'lg' },
    ];

    it.each(validDisplayPairs)(
      '[Confirmation] D30-V26-C04: validateLocalDisplayPreferences(%j) が厳密 2 キーのみを ok で返す',
      (prefs) => {
        const result = vaultConfigPolicy.validateLocalDisplayPreferences(prefs);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value).toEqual(prefs);
        expect(Object.keys(result.value).sort()).toEqual(['darkMode', 'fontSize']);
      },
    );

    it.each(validDisplayPairs)(
      '[Confirmation] D30-V26-C05: serializeLocalDisplayPreferences ⇄ parseLocalDisplayPreferencesJson が %j を最小 JSON 往復復元する',
      (prefs) => {
        const serialized = vaultConfigPolicy.serializeLocalDisplayPreferences(prefs);
        expect(serialized.ok).toBe(true);
        if (!serialized.ok) return;
        expect(serialized.value.length).toBeLessThanOrEqual(
          LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH,
        );
        const parsedRaw = JSON.parse(serialized.value) as Record<string, unknown>;
        expect(Object.keys(parsedRaw).sort()).toEqual(['darkMode', 'fontSize']);

        const restored = vaultConfigPolicy.parseLocalDisplayPreferencesJson(serialized.value);
        expect(restored).toEqual({ ok: true, value: prefs });
      },
    );

    it('[Confirmation] D30-V26-C06: resolveSafeLocalDisplayPreferences は有効 JSON を復元し null/undefined は既定値の新規コピーを返す', () => {
      const restored = vaultConfigPolicy.resolveSafeLocalDisplayPreferences(
        '{"darkMode":true,"fontSize":"lg"}',
      );
      expect(restored).toEqual({ darkMode: true, fontSize: 'lg' });

      const fromNull = vaultConfigPolicy.resolveSafeLocalDisplayPreferences(null);
      const fromUndef = vaultConfigPolicy.resolveSafeLocalDisplayPreferences(undefined);
      expect(fromNull).toEqual(DEFAULT_LOCAL_DISPLAY_PREFERENCES);
      expect(fromUndef).toEqual(DEFAULT_LOCAL_DISPLAY_PREFERENCES);
      expect(fromNull).not.toBe(DEFAULT_LOCAL_DISPLAY_PREFERENCES);
      expect(fromUndef).not.toBe(fromNull);
    });

    it('[Confirmation] D30-V26-C07: 非機密表示プリファレンス契約定数が SSOT 仕様値に一致する', () => {
      expect(DISPLAY_PREFERENCE_STORAGE_KEY).toBe('shokoban.display_prefs.v1');
      expect(DEFAULT_LOCAL_DISPLAY_PREFERENCES).toEqual({ darkMode: false, fontSize: 'md' });
      expect(LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH).toBe(1024);
    });

    it.each<unknown>([null, undefined, [], '{"darkMode":true}', 123, true])(
      '[Falsification #1] D30-V26-F01: validateLocalDisplayPreferences(%j) は非オブジェクトを INVALID_INPUT (field=preferences) で拒否する',
      (invalid) => {
        const res = vaultConfigPolicy.validateLocalDisplayPreferences(invalid);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe('preferences');
        }
      },
    );

    it.each<unknown>([
      { darkMode: 'true', fontSize: 'md' },
      { darkMode: 1, fontSize: 'md' },
      { fontSize: 'md' },
    ])(
      '[Falsification #3] D30-V26-F02: validateLocalDisplayPreferences(%j) は型偽装 darkMode を INVALID_INPUT (field=darkMode) で拒否する',
      (invalid) => {
        const res = vaultConfigPolicy.validateLocalDisplayPreferences(invalid);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe('darkMode');
        }
      },
    );

    it.each<unknown>(['', 'xs', 'xl', 'LG', 'medium-16', 16, null])(
      '[Falsification #3] D30-V26-F03: 規定外 fontSize (%j) を全フォント API が INVALID_INPUT (field=fontSize) で拒否する',
      (badKey) => {
        const checks = [
          vaultConfigPolicy.validateDisplayFontSizeKey(badKey),
          vaultConfigPolicy.resolveDisplayFontSizePx(badKey as DisplayFontSizeKey),
          vaultConfigPolicy.toFontSizePreset(badKey as DisplayFontSizeKey),
          vaultConfigPolicy.validateLocalDisplayPreferences({ darkMode: false, fontSize: badKey }),
        ];
        for (const res of checks) {
          expect(res.ok).toBe(false);
          if (!res.ok) {
            expect(res.error.code).toBe('INVALID_INPUT');
            expect(res.error.field).toBe('fontSize');
          }
        }
        const fromBad = vaultConfigPolicy.fromFontSizePreset(
          (badKey === 'medium-16' ? 'invalid-preset' : badKey) as FontSizePreset,
        );
        expect(fromBad.ok).toBe(false);
        if (!fromBad.ok) {
          expect(fromBad.error.code).toBe('INVALID_INPUT');
          expect(fromBad.error.field).toBe('fontSize');
        }
      },
    );

    it('[Falsification #11] D30-V26-F04: __proto__ / constructor / prototype 固有キー汚染入力を INVALID_INPUT (field=preferences) で拒否し Object.prototype を無傷に保つ', () => {
      const protoJson = '{"__proto__":{"polluted":true},"darkMode":true,"fontSize":"md"}';
      const ctorJson =
        '{"constructor":{"prototype":{"polluted":true}},"darkMode":true,"fontSize":"md"}';
      const prototypeJson = '{"prototype":{"polluted":true},"darkMode":true,"fontSize":"md"}';

      for (const payload of [protoJson, ctorJson, prototypeJson]) {
        const res = vaultConfigPolicy.parseLocalDisplayPreferencesJson(payload);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe('preferences');
        }
        expect(vaultConfigPolicy.resolveSafeLocalDisplayPreferences(payload)).toEqual(
          DEFAULT_LOCAL_DISPLAY_PREFERENCES,
        );
      }

      const ownProtoObj: Record<string, unknown> = { darkMode: true, fontSize: 'md' };
      Object.defineProperty(ownProtoObj, '__proto__', {
        enumerable: true,
        configurable: true,
        value: { polluted: true },
      });
      const objRes = vaultConfigPolicy.validateLocalDisplayPreferences(ownProtoObj);
      expect(objRes.ok).toBe(false);
      if (!objRes.ok) {
        expect(objRes.error.code).toBe('INVALID_INPUT');
        expect(objRes.error.field).toBe('preferences');
      }
      expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    });

    it('[Falsification #2/#3/#10] D30-V26-F05: parseLocalDisplayPreferencesJson が空・破損・1025文字超を INVALID_INPUT (field=rawJson) で拒否し、ちょうど 1024 文字は受理する', () => {
      const base = '{"darkMode":true,"fontSize":"lg"}';
      const exact1024 = `${base}${' '.repeat(LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH - base.length)}`;
      const over1025 = `${base}${' '.repeat(LOCAL_DISPLAY_PREFERENCES_MAX_JSON_LENGTH - base.length + 1)}`;

      expect(exact1024.length).toBe(1024);
      expect(over1025.length).toBe(1025);

      const okBoundary = vaultConfigPolicy.parseLocalDisplayPreferencesJson(exact1024);
      expect(okBoundary).toEqual({ ok: true, value: { darkMode: true, fontSize: 'lg' } });

      for (const badJson of ['', '   ', '{broken', over1025]) {
        const res = vaultConfigPolicy.parseLocalDisplayPreferencesJson(badJson);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe('rawJson');
        }
        expect(vaultConfigPolicy.resolveSafeLocalDisplayPreferences(badJson)).toEqual(
          DEFAULT_LOCAL_DISPLAY_PREFERENCES,
        );
      }
    });

    it('[Falsification #11] D30-V26-F06: 余剰 PII フィールド混入時に validate/serialize が非機密 2 キーのみ抽出し PII を 1 文字も出力しない', () => {
      const polluted = {
        darkMode: true,
        fontSize: 'lg',
        caseTitle: '秘密事案',
        passphrase: 'secret-passphrase',
        mvk: 'deadbeef',
        realName: '架空太郎',
      } as unknown as LocalDisplayPreferences;

      const validated = vaultConfigPolicy.validateLocalDisplayPreferences(polluted);
      expect(validated.ok).toBe(true);
      if (validated.ok) {
        expect(Object.keys(validated.value).sort()).toEqual(['darkMode', 'fontSize']);
        expect(validated.value).toEqual({ darkMode: true, fontSize: 'lg' });
      }

      const serialized = vaultConfigPolicy.serializeLocalDisplayPreferences(polluted);
      expect(serialized.ok).toBe(true);
      if (serialized.ok) {
        expect(serialized.value).toBe('{"darkMode":true,"fontSize":"lg"}');
        for (const forbidden of ['caseTitle', 'passphrase', 'mvk', '架空太郎', '秘密事案']) {
          expect(serialized.value).not.toContain(forbidden);
        }
      }
    });

    it('[White-Box Falsification] WB-V26-01: null プロトタイプ・非列挙 __proto__・ボックス化プリミティブ・UTF-8 BOM を厳格検証する', () => {
      // Null-prototype valid object succeeds
      const nullProtoValid = Object.assign(Object.create(null) as Record<string, unknown>, {
        darkMode: true,
        fontSize: 'sm',
      });
      expect(vaultConfigPolicy.validateLocalDisplayPreferences(nullProtoValid)).toEqual({
        ok: true,
        value: { darkMode: true, fontSize: 'sm' },
      });

      // Non-enumerable __proto__ own property is rejected
      const nonEnumProto = { darkMode: false, fontSize: 'md' };
      Object.defineProperty(nonEnumProto, '__proto__', {
        enumerable: false,
        configurable: true,
        value: { polluted: true },
      });
      const nonEnumRes = vaultConfigPolicy.validateLocalDisplayPreferences(nonEnumProto);
      expect(nonEnumRes.ok).toBe(false);
      if (!nonEnumRes.ok) {
        expect(nonEnumRes.error.code).toBe('INVALID_INPUT');
        expect(nonEnumRes.error.field).toBe('preferences');
      }

      // Boxed primitives (new Boolean / new String) are rejected
      const boxedBool = Object(true);
      const boxedStr = Object('md');
      const boxedBoolRes = vaultConfigPolicy.validateLocalDisplayPreferences({
        darkMode: boxedBool,
        fontSize: 'md',
      });
      expect(boxedBoolRes.ok).toBe(false);
      if (!boxedBoolRes.ok) {
        expect(boxedBoolRes.error.code).toBe('INVALID_INPUT');
        expect(boxedBoolRes.error.field).toBe('darkMode');
      }
      const boxedStrRes = vaultConfigPolicy.validateLocalDisplayPreferences({
        darkMode: false,
        fontSize: boxedStr,
      });
      expect(boxedStrRes.ok).toBe(false);
      if (!boxedStrRes.ok) {
        expect(boxedStrRes.error.code).toBe('INVALID_INPUT');
        expect(boxedStrRes.error.field).toBe('fontSize');
      }

      // UTF-8 BOM prefix JSON fails JSON.parse cleanly with INVALID_INPUT (field=rawJson)
      const bomRes = vaultConfigPolicy.parseLocalDisplayPreferencesJson(
        '\uFEFF{"darkMode":true,"fontSize":"md"}',
      );
      expect(bomRes.ok).toBe(false);
      if (!bomRes.ok) {
        expect(bomRes.error.code).toBe('INVALID_INPUT');
        expect(bomRes.error.field).toBe('rawJson');
      }
    });

    it('[White-Box Falsification] WB-V26-02: frozen 入力受理と返却オブジェクトのミューテーション隔離を保証する', () => {
      const frozenInput = Object.freeze({ darkMode: true, fontSize: 'lg' as const });
      const res = vaultConfigPolicy.validateLocalDisplayPreferences(frozenInput);
      expect(res.ok).toBe(true);
      if (res.ok) {
        const mutable = res.value as { darkMode: boolean; fontSize: string };
        mutable.darkMode = false;
        mutable.fontSize = 'sm';
      }

      // Mutating returned safe fallback never mutates DEFAULT_LOCAL_DISPLAY_PREFERENCES
      const fallback = vaultConfigPolicy.resolveSafeLocalDisplayPreferences('{corrupt}') as {
        darkMode: boolean;
        fontSize: string;
      };
      fallback.darkMode = true;
      fallback.fontSize = 'lg';
      expect(DEFAULT_LOCAL_DISPLAY_PREFERENCES).toEqual({ darkMode: false, fontSize: 'md' });
      expect(vaultConfigPolicy.resolveSafeLocalDisplayPreferences('{corrupt}')).toEqual({
        darkMode: false,
        fontSize: 'md',
      });
    });
  });
});
