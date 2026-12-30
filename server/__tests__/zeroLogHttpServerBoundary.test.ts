/**
 * Phase 4 (Red) テスト: A-02 ZeroLogHttpServerBoundary
 * SSOT: docs/interfaces/A02-zero-log-http-server-boundary.md
 * テスト設計: docs/test-designs/batch1-crypto-config-security.md (A02-C01, A02-F01..F05)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AiRelayRequestPayload,
  UpstreamFetchPort,
  ZeroLogRelayOptions,
} from '../zeroLogHttpServer.contract';
import { createZeroLogHttpServerBoundary } from '../zeroLogHttpServerBoundary';

const DEFAULT_OPTIONS: ZeroLogRelayOptions = {
  maxBodyBytes: 1024,
  upstreamTimeoutMs: 500,
};

describe('A-02: ZeroLogHttpServerBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] A02-C01: 公開 HTTPS POST を上流へ転送し、Authorization・本文を一切ログ出力せず危険ヘッダを除去する', async () => {
      // Arrange
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      let capturedInit: RequestInit | undefined;
      const upstreamFetch = vi.fn<UpstreamFetchPort>(async (_url, init) => {
        capturedInit = init;
        return new Response(JSON.stringify({ reply: '要約結果テキスト' }), {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      });

      const boundary = createZeroLogHttpServerBoundary({ upstreamFetch });
      const secretBearer = 'Bearer sk-live-secret-token-xyz987';
      const secretPrompt = '仮名化済みプロンプト本文_SECRET_PROMPT_456';
      const payload: AiRelayRequestPayload = {
        targetUrl: 'https://api.openai.com/v1/chat/completions',
        method: 'POST',
        headers: {
          Authorization: secretBearer,
          'Content-Type': 'application/json',
          Host: 'evil-override.internal',
          Cookie: 'session=should-be-stripped',
          Forwarded: 'for=127.0.0.1',
        },
        body: { model: 'gpt-4o-mini', messages: [{ role: 'user', content: secretPrompt }] },
      };

      // Act
      const result = await boundary.handleAiRelay(payload, DEFAULT_OPTIONS);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.status).toBe(200);
        expect(result.value.contentType).toContain('application/json');
        expect(result.value.bodyText).toContain('要約結果テキスト');
      }
      expect(upstreamFetch).toHaveBeenCalledTimes(1);
      expect(capturedInit?.redirect).toBe('manual');

      const sentHeaders = new Headers(capturedInit?.headers);
      expect(sentHeaders.get('authorization')).toBe(secretBearer);
      expect(sentHeaders.get('host')).toBeNull();
      expect(sentHeaders.get('cookie')).toBeNull();
      expect(sentHeaders.get('forwarded')).toBeNull();

      const allLogOutput = [
        ...logSpy.mock.calls,
        ...infoSpy.mock.calls,
        ...warnSpy.mock.calls,
        ...errorSpy.mock.calls,
      ]
        .flat()
        .map((arg) => String(arg))
        .join(' ');
      expect(allLogOutput).not.toContain(secretBearer);
      expect(allLogOutput).not.toContain('sk-live-secret-token-xyz987');
      expect(allLogOutput).not.toContain(secretPrompt);
    });
  });

  describe('[Falsification] 破壊的テスト・SSRF遮断・容量上限・タイムアウト・無ログ保護', () => {
    it.each([
      'http://169.254.169.254/latest/meta-data/',
      'https://127.0.0.1/v1/chat',
      'https://10.0.0.1/v1/chat',
      'https://[::1]/v1/chat',
      'http://api.openai.com/v1/chat',
    ])(
      '[Falsification #11] A02-F01: 禁止転送先 URL (%s) は上流 fetch を 1 回も呼ばず SSRF_BLOCKED を返す',
      async (blockedUrl) => {
        // Arrange
        const upstreamFetch = vi.fn<UpstreamFetchPort>();
        const boundary = createZeroLogHttpServerBoundary({ upstreamFetch });

        // Act
        const result = await boundary.handleAiRelay(
          {
            targetUrl: blockedUrl,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: { ping: true },
          },
          DEFAULT_OPTIONS,
        );

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('SSRF_BLOCKED');
        }
        expect(upstreamFetch).not.toHaveBeenCalled();
      },
    );

    it('[Falsification #10] A02-F02: リクエストボディが maxBodyBytes を 1 バイト超過すると SIZE_LIMIT_EXCEEDED を返し上流を呼ばない', async () => {
      // Arrange
      const upstreamFetch = vi.fn<UpstreamFetchPort>();
      const boundary = createZeroLogHttpServerBoundary({ upstreamFetch });
      const oversizedPayload: AiRelayRequestPayload = {
        targetUrl: 'https://api.openai.com/v1/chat/completions',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { data: 'x'.repeat(200) },
      };

      // Act
      const result = await boundary.handleAiRelay(oversizedPayload, {
        maxBodyBytes: 128,
        upstreamTimeoutMs: 500,
      });

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('SIZE_LIMIT_EXCEEDED');
      }
      expect(upstreamFetch).not.toHaveBeenCalled();
    });

    it('[Falsification #10] A02-F02: 上流レスポンスが maxBodyBytes を 1 バイト超過すると SIZE_LIMIT_EXCEEDED を返す', async () => {
      // Arrange
      const upstreamFetch = vi.fn<UpstreamFetchPort>(async () => {
        return new Response('a'.repeat(129), {
          status: 200,
          headers: { 'content-type': 'text/plain' },
        });
      });
      const boundary = createZeroLogHttpServerBoundary({ upstreamFetch });

      // Act
      const result = await boundary.handleAiRelay(
        {
          targetUrl: 'https://api.openai.com/v1/chat/completions',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: { ok: true },
        },
        { maxBodyBytes: 128, upstreamTimeoutMs: 500 },
      );

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('SIZE_LIMIT_EXCEEDED');
      }
    });

    it('[Falsification #6] A02-F03: 上流応答が upstreamTimeoutMs を超過すると AbortController で中断し TIMEOUT を返す', async () => {
      // Arrange
      let signalAborted = false;
      const secretKey = 'sk-timeout-secret-777';
      const upstreamFetch = vi.fn<UpstreamFetchPort>(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => {
              signalAborted = true;
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            });
          }),
      );
      const boundary = createZeroLogHttpServerBoundary({ upstreamFetch });

      // Act
      const result = await boundary.handleAiRelay(
        {
          targetUrl: 'https://api.openai.com/v1/chat/completions',
          method: 'POST',
          headers: { Authorization: `Bearer ${secretKey}` },
          body: { test: true },
        },
        { maxBodyBytes: 1024, upstreamTimeoutMs: 25 },
      );

      // Assert
      expect(signalAborted).toBe(true);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('TIMEOUT');
        expect(result.error.message).not.toContain(secretKey);
      }
    });

    it('[Falsification #1/#3] A02-F04: method !== POST や空 targetUrl や不正シリアライズボディは INVALID_INPUT を返す', async () => {
      // Arrange
      const upstreamFetch = vi.fn<UpstreamFetchPort>();
      const boundary = createZeroLogHttpServerBoundary({ upstreamFetch });
      const circular: Record<string, unknown> = {};
      circular.self = circular;

      // Act
      const getMethodRes = await boundary.handleAiRelay(
        {
          targetUrl: 'https://api.openai.com/v1/chat',
          method: 'GET' as unknown as 'POST',
          headers: {},
          body: {},
        },
        DEFAULT_OPTIONS,
      );
      const emptyUrlRes = await boundary.handleAiRelay(
        {
          targetUrl: '',
          method: 'POST',
          headers: {},
          body: {},
        },
        DEFAULT_OPTIONS,
      );
      const circularBodyRes = await boundary.handleAiRelay(
        {
          targetUrl: 'https://api.openai.com/v1/chat',
          method: 'POST',
          headers: {},
          body: circular,
        },
        DEFAULT_OPTIONS,
      );

      // Assert
      for (const invalid of [getMethodRes, emptyUrlRes, circularBodyRes]) {
        expect(invalid.ok).toBe(false);
        if (!invalid.ok) {
          expect(invalid.error.code).toBe('INVALID_INPUT');
        }
      }
      expect(upstreamFetch).not.toHaveBeenCalled();
    });

    it('[Falsification #8/#11] A02-F05: 上流ネットワーク例外発生時も EXTERNAL_IO_ERROR を返しログ・エラー文に API キーを露出しない', async () => {
      // Arrange
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const secretKey = 'sk-secret-999';
      const upstreamFetch = vi.fn<UpstreamFetchPort>(async () => {
        throw new Error(`ECONNREFUSED with Bearer ${secretKey}`);
      });
      const boundary = createZeroLogHttpServerBoundary({ upstreamFetch });

      // Act
      const result = await boundary.handleAiRelay(
        {
          targetUrl: 'https://api.openai.com/v1/chat/completions',
          method: 'POST',
          headers: { Authorization: `Bearer ${secretKey}` },
          body: { msg: 'hello' },
        },
        DEFAULT_OPTIONS,
      );

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('EXTERNAL_IO_ERROR');
        expect(result.error.message).not.toContain(secretKey);
      }
      const allLogs = [...logSpy.mock.calls, ...warnSpy.mock.calls, ...errorSpy.mock.calls]
        .flat()
        .map((v) => String(v))
        .join(' ');
      expect(allLogs).not.toContain(secretKey);
    });
  });

  describe('[Confirmation] オリジン許可・正規HTTPステータス変換（差し戻し改定契約）', () => {
    it('[Confirmation] A02-C02: parseAllowedOrigins は有効な http/https URL を .origin へ正規化・重複除去し不正要素を無視する', () => {
      // Arrange
      const boundary = createZeroLogHttpServerBoundary();

      // Act
      const parsed = boundary.parseAllowedOrigins(
        ' https://app.example.com/path , https://app.example.com/other , http://localhost:3000 , not-a-url , javascript:alert(1) , ',
      );

      // Assert
      expect(parsed).toEqual(['https://app.example.com', 'http://localhost:3000']);
      expect(boundary.parseAllowedOrigins(undefined)).toEqual([]);
    });

    it('[Confirmation] A02-C03: evaluateRelayOrigin は未指定Origin・同一Host・許可リスト一致の3経路を許可する', () => {
      // Arrange
      const boundary = createZeroLogHttpServerBoundary();
      const allowedOrigins = ['https://partner.example.com'];

      // Act
      const noOrigin = boundary.evaluateRelayOrigin({
        originHeader: undefined,
        hostHeader: 'shokoban.example.com',
        allowedOrigins,
      });
      const sameHost = boundary.evaluateRelayOrigin({
        originHeader: 'https://shokoban.example.com',
        hostHeader: 'SHOKOBAN.EXAMPLE.COM',
        allowedOrigins: [],
      });
      const allowlisted = boundary.evaluateRelayOrigin({
        originHeader: 'https://partner.example.com',
        hostHeader: 'shokoban.example.com',
        allowedOrigins,
      });

      // Assert
      expect(noOrigin).toEqual({ allowed: true, allowOriginHeader: null });
      expect(sameHost).toEqual({
        allowed: true,
        allowOriginHeader: 'https://shokoban.example.com',
      });
      expect(allowlisted).toEqual({
        allowed: true,
        allowOriginHeader: 'https://partner.example.com',
      });
    });

    it.each([
      ['INVALID_INPUT', 400],
      ['AUTHORIZATION_DENIED', 403],
      ['SSRF_BLOCKED', 403],
      ['NOT_FOUND', 404],
      ['CONFLICT', 409],
      ['SIZE_LIMIT_EXCEEDED', 413],
      ['TIMEOUT', 504],
      ['EXTERNAL_IO_ERROR', 502],
    ] as const)(
      '[Confirmation] A02-C04: mapErrorCodeToHttpStatus(%s) は正規 HTTP ステータス %i を返す',
      (code, expectedStatus) => {
        // Arrange
        const boundary = createZeroLogHttpServerBoundary();

        // Act & Assert
        expect(boundary.mapErrorCodeToHttpStatus(code)).toBe(expectedStatus);
      },
    );
  });

  describe('[Falsification] 不正・未許可 Origin の拒否', () => {
    it.each([
      'https://evil.example.com',
      'http://shokoban.example.com.evil.com',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'not a valid url',
    ])(
      '[Falsification #11] A02-F06: 未許可または不正な Origin (%s) は AUTHORIZATION_DENIED で拒否する',
      (originHeader) => {
        // Arrange
        const boundary = createZeroLogHttpServerBoundary();

        // Act
        const decision = boundary.evaluateRelayOrigin({
          originHeader,
          hostHeader: 'shokoban.example.com',
          allowedOrigins: ['https://trusted.example.com'],
        });

        // Assert
        expect(decision.allowed).toBe(false);
        if (!decision.allowed) {
          expect(decision.error.code).toBe('AUTHORIZATION_DENIED');
        }
      },
    );
  });

  describe('[v1.5 Rev.2] リレー既定120s・resolveRelayTimeoutMsクランプ・ABORTED->499', () => {
    it('[Confirmation] A02-C04: 定数 120_000/15_000/300_000・resolveRelayTimeoutMsクランプ・payload.timeoutMs適用・ABORTED->499 を検証する', async () => {
      const contract = await import('../zeroLogHttpServer.contract');
      expect(contract.RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS).toBe(120_000);
      expect(contract.RELAY_MIN_UPSTREAM_TIMEOUT_MS).toBe(15_000);
      expect(contract.RELAY_MAX_UPSTREAM_TIMEOUT_MS).toBe(300_000);

      const boundary = createZeroLogHttpServerBoundary();
      expect(boundary.resolveRelayTimeoutMs(undefined)).toEqual({ ok: true, value: 120_000 });
      expect(boundary.resolveRelayTimeoutMs(null)).toEqual({ ok: true, value: 120_000 });
      expect(boundary.resolveRelayTimeoutMs(10_000)).toEqual({ ok: true, value: 15_000 });
      expect(boundary.resolveRelayTimeoutMs(180_000)).toEqual({ ok: true, value: 180_000 });
      expect(boundary.resolveRelayTimeoutMs(900_000)).toEqual({ ok: true, value: 300_000 });
      expect(boundary.resolveRelayTimeoutMs(undefined, 200_000)).toEqual({
        ok: true,
        value: 200_000,
      });
      expect(boundary.mapErrorCodeToHttpStatus('ABORTED')).toBe(499);

      // handleAiRelay uses clamped payload.timeoutMs when provided
      vi.useFakeTimers();
      try {
        const hangingFetch = vi.fn<UpstreamFetchPort>(
          (_url, init) =>
            new Promise<Response>((_resolve, reject) => {
              init.signal?.addEventListener('abort', () => {
                reject(new DOMException('aborted', 'AbortError'));
              });
            }),
        );
        const timerBoundary = createZeroLogHttpServerBoundary({ upstreamFetch: hangingFetch });
        const pending = timerBoundary.handleAiRelay(
          {
            targetUrl: 'https://api.openai.com/v1/chat/completions',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: { ok: true },
            timeoutMs: 10_000, // clamped up to 15_000ms
          },
          { maxBodyBytes: 1024, upstreamTimeoutMs: 120_000 },
        );

        let settledBeforeMin = false;
        void pending.then(() => {
          settledBeforeMin = true;
        });
        await vi.advanceTimersByTimeAsync(10_000);
        expect(settledBeforeMin).toBe(false);

        await vi.advanceTimersByTimeAsync(5_000);
        const res = await pending;
        expect(res).toMatchObject({ ok: false, error: { code: 'TIMEOUT' } });
      } finally {
        vi.useRealTimers();
      }
    });

    it('[Falsification #2/#3/#11] A02-F04: 不正 timeoutMs / fallbackTimeoutMs は INVALID_INPUT で上流 fetch 0回拒否する', async () => {
      const upstreamFetch = vi.fn<UpstreamFetchPort>();
      const boundary = createZeroLogHttpServerBoundary({ upstreamFetch });

      for (const bad of ['120000', 0, -1, 15000.5, Number.NaN, Number.POSITIVE_INFINITY, {}]) {
        const res = boundary.resolveRelayTimeoutMs(bad);
        expect(res).toMatchObject({
          ok: false,
          error: { code: 'INVALID_INPUT', field: 'timeoutMs' },
        });
      }
      for (const badFallback of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
        const res = boundary.resolveRelayTimeoutMs(undefined, badFallback);
        expect(res).toMatchObject({
          ok: false,
          error: { code: 'INVALID_INPUT', field: 'fallbackTimeoutMs' },
        });
      }

      const relayBad = await boundary.handleAiRelay(
        {
          targetUrl: 'https://api.openai.com/v1/chat/completions',
          method: 'POST',
          headers: { Authorization: 'Bearer sk-never-log' },
          body: { msg: 'test' },
          timeoutMs: -500,
        },
        DEFAULT_OPTIONS,
      );
      expect(relayBad).toMatchObject({
        ok: false,
        error: { code: 'INVALID_INPUT', field: 'timeoutMs' },
      });
      expect(upstreamFetch).not.toHaveBeenCalled();
    });
  });
});
