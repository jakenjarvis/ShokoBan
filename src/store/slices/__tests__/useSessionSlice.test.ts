/**
 * Phase 5 (Red) テスト: useSessionSlice 再認証タイムアウト切替ポリシー (REQ-110 / SLICE-C08)
 * SSOT: docs/TEST_DESIGN.md §29.2 (SLICE-C08) / docs/interfaces/D30-vault-config-policy.md Rev.2
 */
import { describe, expect, it, vi } from 'vitest';
import { applyReauthTimeoutPolicyChange, resetReauthStateOnVaultLock } from '../useSessionSlice';

describe('useSessionSlice v1.5 (REQ-110): 再認証タイムアウト切替ポリシー (SLICE-C08)', () => {
  it('[Confirmation] SLICE-C08a: 厳格化（until-lock -> 5m / 5m -> always）はパスフレーズ不要で即時適用し lastReauthVerifiedAtMs を null へ破棄する', async () => {
    const verifyPassphrase = vi.fn(async () => ({ ok: true as const, value: undefined }));

    const res1 = await applyReauthTimeoutPolicyChange({
      currentPreset: 'until-lock',
      nextPreset: '5m',
      currentLastVerifiedAtMs: 1_700_000_000_000,
      nowEpochMs: 1_700_000_010_000,
      verifyPassphrase,
    });
    expect(res1).toEqual({
      ok: true,
      value: {
        nextPreset: '5m',
        nextLastVerifiedAtMs: null,
        direction: 'tightening',
      },
    });
    expect(verifyPassphrase).toHaveBeenCalledTimes(0);

    const res2 = await applyReauthTimeoutPolicyChange({
      currentPreset: '5m',
      nextPreset: 'always',
      currentLastVerifiedAtMs: 1_700_000_000_000,
      nowEpochMs: 1_700_000_010_000,
      verifyPassphrase,
    });
    expect(res2).toEqual({
      ok: true,
      value: {
        nextPreset: 'always',
        nextLastVerifiedAtMs: null,
        direction: 'tightening',
      },
    });
    expect(verifyPassphrase).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] SLICE-C08b (v1.6同期): 緩和（always -> 5m / 5m -> until-lock）もパスフレーズ入力不要で即時切替でき、確認セッション時刻を維持する (REQ-114)', async () => {
    const verifyOk = vi.fn(async () => ({ ok: true as const, value: undefined }));

    // Relaxing without passphrase succeeds immediately with 0 verifyPassphrase calls
    const relax1 = await applyReauthTimeoutPolicyChange({
      currentPreset: 'always',
      nextPreset: '5m',
      currentLastVerifiedAtMs: null,
      nowEpochMs: 1_700_000_010_000,
      verifyPassphrase: verifyOk,
    });
    expect(relax1).toEqual({
      ok: true,
      value: {
        nextPreset: '5m',
        nextLastVerifiedAtMs: null,
        direction: 'relaxing',
      },
    });
    expect(verifyOk).toHaveBeenCalledTimes(0);

    // Relaxing with existing verified timestamp preserves it
    const relax2 = await applyReauthTimeoutPolicyChange({
      currentPreset: '5m',
      nextPreset: 'until-lock',
      currentLastVerifiedAtMs: 1_700_000_000_000,
      nowEpochMs: 1_700_000_010_000,
      verifyPassphrase: verifyOk,
    });
    expect(relax2).toEqual({
      ok: true,
      value: {
        nextPreset: 'until-lock',
        nextLastVerifiedAtMs: 1_700_000_000_000,
        direction: 'relaxing',
      },
    });
    expect(verifyOk).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] SLICE-C08c: 金庫ロック時は lastReauthVerifiedAtMs を必ず null へ破棄する', () => {
    expect(resetReauthStateOnVaultLock()).toEqual({ lastReauthVerifiedAtMs: null });
  });

  it('[Confirmation] SLICE-C10: 仮名→実名切替は有効な再認証セッションまたはパスフレーズ認証を要求し、画面一時目隠し解除と金庫完全ロックを分離する (REQ-114 / REQ-116)', async () => {
    const { vaultConfigPolicy } = await import('../../../domain/config/vaultConfigPolicy');

    // 1. reveal-real-names without valid reauth session requires passphrase
    const needPass = vaultConfigPolicy.evaluateProtectedActionReauth({
      action: 'reveal-real-names',
      preset: '5m',
      lastVerifiedAtMs: null,
      nowEpochMs: 1_700_000_000_000,
    });
    expect(needPass.ok).toBe(true);
    if (needPass.ok) {
      expect(needPass.value.requiresPassphraseNow).toBe(true);
    }

    // 2. reveal-real-names within active 5m reauth session skips prompt
    const withinSession = vaultConfigPolicy.evaluateProtectedActionReauth({
      action: 'reveal-real-names',
      preset: '5m',
      lastVerifiedAtMs: 1_700_000_000_000,
      nowEpochMs: 1_700_000_120_000,
    });
    expect(withinSession.ok).toBe(true);
    if (withinSession.ok) {
      expect(withinSession.value.requiresPassphraseNow).toBe(false);
    }

    // 3. dismiss-privacy-cover respects reauth window (always requires passphrase, 5m within window skips)
    const coverAlways = vaultConfigPolicy.evaluateProtectedActionReauth({
      action: 'dismiss-privacy-cover',
      preset: 'always',
      lastVerifiedAtMs: 1_700_000_000_000,
      nowEpochMs: 1_700_000_001_000,
    });
    expect(coverAlways.ok).toBe(true);
    if (coverAlways.ok) {
      expect(coverAlways.value.requiresPassphraseNow).toBe(true);
    }

    const coverWithin5m = vaultConfigPolicy.evaluateProtectedActionReauth({
      action: 'dismiss-privacy-cover',
      preset: '5m',
      lastVerifiedAtMs: 1_700_000_000_000,
      nowEpochMs: 1_700_000_120_000,
    });
    expect(coverWithin5m.ok).toBe(true);
    if (coverWithin5m.ok) {
      expect(coverWithin5m.value.requiresPassphraseNow).toBe(false);
    }
  });
});
