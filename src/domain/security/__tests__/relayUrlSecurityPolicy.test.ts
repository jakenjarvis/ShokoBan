/**
 * Phase 4 (Red) テスト: D-31 RelayUrlSecurityPolicy
 * SSOT: docs/interfaces/D31-relay-url-security-policy.md
 * テスト設計: docs/test-designs/batch1-crypto-config-security.md (D31-C01..C02, D31-F01..F05)
 */
import { describe, expect, it } from 'vitest';
import { relayUrlSecurityPolicy } from '../relayUrlSecurityPolicy';

describe('D-31: RelayUrlSecurityPolicy', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it.each([
      ['https://api.openai.com/v1/chat/completions', 'api.openai.com'],
      [
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
        'generativelanguage.googleapis.com',
      ],
      ['https://api.anthropic.com/v1/messages', 'api.anthropic.com'],
    ])(
      '[Confirmation] D31-C01: validateRelayTargetUrl は公開 HTTPS エンドポイント (%s) を許可する',
      (rawUrl, expectedHostname) => {
        // Act
        const result = relayUrlSecurityPolicy.validateRelayTargetUrl(rawUrl);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.hostname).toBe(expectedHostname);
          expect(result.value.isLocalLoopback).toBe(false);
          expect(result.value.normalizedUrl.startsWith('https://')).toBe(true);
        }
      },
    );

    it.each([
      ['http://localhost:11434/v1/chat/completions', true],
      ['http://127.0.0.1:1234/v1/chat/completions', true],
      ['http://[::1]:11434/api/generate', true],
      ['https://api.openai.com/v1/chat/completions', false],
    ])(
      '[Confirmation] D31-C02: validateBrowserDirectLocalLlmUrl はローカルループバックと公開 HTTPS (%s) を許可する',
      (rawUrl, expectedLoopback) => {
        // Act
        const result = relayUrlSecurityPolicy.validateBrowserDirectLocalLlmUrl(rawUrl);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.isLocalLoopback).toBe(expectedLoopback);
        }
      },
    );
  });

  describe('[Falsification] 破壊的テスト・SSRF / 難読化 IP / 不正入力遮断', () => {
    it.each([
      'http://api.openai.com/v1/chat/completions',
      'file:///etc/passwd',
      'ftp://api.openai.com/data',
      'javascript:alert(1)',
      'https://user:pass@api.openai.com/v1/chat/completions',
      'https://onlyuser@api.openai.com/v1/chat/completions',
    ])(
      '[Falsification #11] D31-F01: validateRelayTargetUrl は非 HTTPS および認証情報付き URL (%s) を SSRF_BLOCKED で遮断する',
      (blockedUrl) => {
        // Act
        const result = relayUrlSecurityPolicy.validateRelayTargetUrl(blockedUrl);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('SSRF_BLOCKED');
        }
      },
    );

    it.each([
      'https://localhost/v1/chat',
      'https://sub.localhost/v1/chat',
      'https://127.0.0.1/v1/chat',
      'https://127.255.255.254/v1/chat',
      'https://0.0.0.0/v1/chat',
      'https://10.0.0.1/v1/chat',
      'https://172.16.0.1/v1/chat',
      'https://172.31.255.254/v1/chat',
      'https://192.168.1.1/v1/chat',
      'https://169.254.169.254/latest/meta-data/',
      'https://100.64.0.1/v1/chat',
      'https://foo.local/v1/chat',
      'https://db.internal/v1/chat',
      'https://metadata.google.internal/computeMetadata/v1/',
    ])(
      '[Falsification #11] D31-F02: validateRelayTargetUrl は IPv4 プライベート/メタデータ/内部ドメイン (%s) を SSRF_BLOCKED で遮断する',
      (blockedUrl) => {
        // Act
        const result = relayUrlSecurityPolicy.validateRelayTargetUrl(blockedUrl);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('SSRF_BLOCKED');
        }
      },
    );

    it.each([
      'https://[::1]/v1/chat',
      'https://[::]/v1/chat',
      'https://[fc00::1]/v1/chat',
      'https://[fd12:3456::1]/v1/chat',
      'https://[fe80::1]/v1/chat',
      'https://[::ffff:127.0.0.1]/v1/chat',
      'https://[::ffff:169.254.169.254]/latest/meta-data/',
      'https://2130706433/v1/chat',
      'https://0x7f000001/v1/chat',
      'https://0177.0.0.1/v1/chat',
    ])(
      '[Falsification #11] D31-F03: validateRelayTargetUrl は IPv6 内部アドレス・難読化 IP (%s) を SSRF_BLOCKED で遮断する',
      (blockedUrl) => {
        // Act
        const result = relayUrlSecurityPolicy.validateRelayTargetUrl(blockedUrl);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('SSRF_BLOCKED');
        }
      },
    );

    it.each([
      'http://192.168.1.10:11434/v1/chat',
      'http://10.0.0.5:11434/v1/chat',
      'http://169.254.169.254/latest/meta-data/',
      'http://example.com/v1/chat',
      'https://192.168.1.10:11434/v1/chat',
      'https://user:pass@localhost:11434/v1/chat',
    ])(
      '[Falsification #11] D31-F04: validateBrowserDirectLocalLlmUrl は LAN IP・メタデータ・非 HTTPS 外部 URL (%s) を SSRF_BLOCKED で遮断する',
      (blockedUrl) => {
        // Act
        const result = relayUrlSecurityPolicy.validateBrowserDirectLocalLlmUrl(blockedUrl);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('SSRF_BLOCKED');
        }
      },
    );

    it.each([
      ['空文字', ''],
      ['空白のみ', '   '],
      ['不正 URL 構文', 'not a url at all'],
      ['2049文字超 URL', `https://api.openai.com/${'a'.repeat(2040)}`],
    ])(
      '[Falsification #1/#2] D31-F05: 不正形式 URL (%s) は INVALID_INPUT を返す',
      (_label, invalidUrl) => {
        // Act
        const relayResult = relayUrlSecurityPolicy.validateRelayTargetUrl(invalidUrl);
        const localResult = relayUrlSecurityPolicy.validateBrowserDirectLocalLlmUrl(invalidUrl);

        // Assert
        expect(relayResult.ok).toBe(false);
        expect(localResult.ok).toBe(false);
        if (!relayResult.ok) {
          expect(relayResult.error.code).toBe('INVALID_INPUT');
        }
        if (!localResult.ok) {
          expect(localResult.error.code).toBe('INVALID_INPUT');
        }
      },
    );
  });
});
