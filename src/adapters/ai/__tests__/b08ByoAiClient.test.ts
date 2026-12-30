/**
 * Phase 4 (Red) テスト: B-08 ByoAiClient
 * SSOT: docs/interfaces/B08-byo-ai-client.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-08)
 */
import { describe, expect, it, vi } from 'vitest';
import type { HttpFetchPort } from '../../storage/googleDriveClient.contract';
import { createB08ByoAiClient } from '../b08ByoAiClient';

describe('B-08: ByoAiClient', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B08-C01: LocalLlmProfile (localhost直接) および CloudByoAiProfile (直接 / zero-log-relay) の complete を正常正規化する', async () => {
      // Arrange
      const calledUrls: string[] = [];
      const mockFetch: HttpFetchPort = async (input) => {
        const url = String(input);
        calledUrls.push(url);
        if (url.includes('/api/chat')) {
          return new Response(
            JSON.stringify({
              message: { content: 'ローカルLLM応答テキスト' },
              done_reason: 'stop',
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: 'クラウドBYO応答テキスト' }, finish_reason: 'stop' }],
          }),
          { status: 200 },
        );
      };
      const client = createB08ByoAiClient({ fetchFn: mockFetch });

      // Act
      const localRes = await client.complete({
        profile: {
          profileId: 'local_ollama',
          transport: 'browser-direct-local',
          provider: 'ollama-local',
          endpointUrl: 'http://localhost:11434/api/chat',
          model: 'qwen2.5:14b',
        },
        systemInstruction: '中立的に事実整理してください',
        maskedUserPrompt: '当事者Aと当事者Bの契約日を確認',
      });
      const relayRes = await client.complete({
        profile: {
          profileId: 'cloud_openai',
          transport: 'zero-log-relay',
          provider: 'openai-compatible',
          endpointUrl: 'https://api.openai.com/v1/chat/completions',
          model: 'gpt-4o-mini',
          apiKey: 'sk-user-byo-secret-key',
        },
        systemInstruction: '中立的に事実整理してください',
        maskedUserPrompt: '当事者Aと当事者Bの契約日を確認',
      });

      // Assert
      expect(localRes.ok && relayRes.ok).toBe(true);
      if (localRes.ok && relayRes.ok) {
        expect(localRes.value.text).toBe('ローカルLLM応答テキスト');
        expect(relayRes.value.text).toBe('クラウドBYO応答テキスト');
      }
      expect(calledUrls[0]).toBe('http://localhost:11434/api/chat');
      expect(calledUrls[1]).toBe('/api/ai/relay');
    });
  });

  describe('[Falsification] 破壊的テスト・空入力・SSRF遮断・401/429・APIキー非露出', () => {
    it('[Falsification #1/#11] B08-F01: 空プロンプト/空モデル/空apiKeyはINVALID_INPUT、内部メタデータIPはD-31経由でSSRF_BLOCKEDを返す', async () => {
      // Arrange
      const fetchSpy = vi.fn<HttpFetchPort>();
      const client = createB08ByoAiClient({ fetchFn: fetchSpy });

      // Act
      const emptyPrompt = await client.complete({
        profile: {
          profileId: 'p1',
          transport: 'browser-direct-local',
          provider: 'ollama-local',
          endpointUrl: 'http://localhost:11434/api/chat',
          model: 'llama3',
        },
        systemInstruction: 'sys',
        maskedUserPrompt: '   ',
      });
      const emptyApiKey = await client.complete({
        profile: {
          profileId: 'p2',
          transport: 'cloud-direct',
          provider: 'openai-compatible',
          endpointUrl: 'https://api.openai.com/v1/chat/completions',
          model: 'gpt-4o-mini',
          apiKey: '   ',
        },
        systemInstruction: 'sys',
        maskedUserPrompt: 'hello',
      });
      const ssrfBlocked = await client.complete({
        profile: {
          profileId: 'p3',
          transport: 'zero-log-relay',
          provider: 'openai-compatible',
          endpointUrl: 'https://169.254.169.254/latest/meta-data',
          model: 'gpt-4o-mini',
          apiKey: 'sk-user-1234',
        },
        systemInstruction: 'sys',
        maskedUserPrompt: 'hello',
      });

      // Assert
      expect(emptyPrompt.ok).toBe(false);
      if (!emptyPrompt.ok) expect(emptyPrompt.error.code).toBe('INVALID_INPUT');
      expect(emptyApiKey.ok).toBe(false);
      if (!emptyApiKey.ok) expect(emptyApiKey.error.code).toBe('INVALID_INPUT');
      expect(ssrfBlocked.ok).toBe(false);
      if (!ssrfBlocked.ok) expect(ssrfBlocked.error.code).toBe('SSRF_BLOCKED');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('[Falsification #10/#11] B08-F02: HTTP 401はAUTHENTICATION_FAILED・429はQUOTA_EXCEEDEDを返し、apiKeyをエラー文へ露出しない', async () => {
      // Arrange
      const secretKey = 'sk-byo-ultra-secret-99999';
      const authFailClient = createB08ByoAiClient({
        fetchFn: async () => new Response(`Invalid key ${secretKey}`, { status: 401 }),
      });
      const rateLimitClient = createB08ByoAiClient({
        fetchFn: async () => new Response('Rate limit exceeded', { status: 429 }),
      });
      const request = {
        profile: {
          profileId: 'cloud_1',
          transport: 'cloud-direct' as const,
          provider: 'openai-compatible' as const,
          endpointUrl: 'https://api.openai.com/v1/chat/completions',
          model: 'gpt-4o-mini',
          apiKey: secretKey,
        },
        systemInstruction: 'sys',
        maskedUserPrompt: '当事者Aの主張整理',
      };

      // Act
      const authRes = await authFailClient.complete(request);
      const quotaRes = await rateLimitClient.complete(request);

      // Assert
      expect(authRes.ok).toBe(false);
      if (!authRes.ok) {
        expect(authRes.error.code).toBe('AUTHENTICATION_FAILED');
        expect(authRes.error.message).not.toContain(secretKey);
      }
      expect(quotaRes.ok).toBe(false);
      if (!quotaRes.ok) {
        expect(quotaRes.error.code).toBe('QUOTA_EXCEEDED');
        expect(quotaRes.error.message).not.toContain(secretKey);
      }
    });
  });

  describe('[Wave 6] マルチモーダル inlineImage（BYO-AI OCR）契約 ＆ 上限/SSRF検証', () => {
    it('[Confirmation] B08-C02: inlineImage を OpenAI互換 / Gemini / Anthropic / Ollama 4プロバイダのネイティブ形式へ変換して送信する', async () => {
      // Arrange
      const capturedBodies: Record<string, unknown> = {};
      const sampleBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString(
        'base64',
      );
      const mockFetch: HttpFetchPort = async (input, init) => {
        const url = String(input);
        const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        if (url.includes('openai.com')) {
          capturedBodies.openai = parsed;
          return new Response(
            JSON.stringify({ choices: [{ message: { content: 'OpenAI OCR結果' } }] }),
            { status: 200 },
          );
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          capturedBodies.gemini = parsed;
          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Gemini OCR結果' }] } }],
            }),
            { status: 200 },
          );
        }
        if (url.includes('anthropic.com')) {
          capturedBodies.anthropic = parsed;
          return new Response(JSON.stringify({ content: [{ text: 'Anthropic OCR結果' }] }), {
            status: 200,
          });
        }
        capturedBodies.ollama = parsed;
        return new Response(JSON.stringify({ message: { content: 'Ollama OCR結果' } }), {
          status: 200,
        });
      };
      const client = createB08ByoAiClient({ fetchFn: mockFetch });
      const inlineImage = { mimeType: 'image/png' as const, base64Data: sampleBase64 };

      // Act
      const openaiRes = await client.complete({
        profile: {
          profileId: 'p-openai',
          transport: 'cloud-direct',
          provider: 'openai-compatible',
          endpointUrl: 'https://api.openai.com/v1/chat/completions',
          model: 'gpt-4o-mini',
          apiKey: 'sk-openai-test',
        },
        systemInstruction: 'OCR抽出してください',
        maskedUserPrompt: '文字起こし',
        inlineImage,
      });
      const geminiRes = await client.complete({
        profile: {
          profileId: 'p-gemini',
          transport: 'cloud-direct',
          provider: 'gemini',
          endpointUrl:
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
          model: 'gemini-2.5-flash',
          apiKey: 'gm-test-key',
        },
        systemInstruction: 'OCR抽出してください',
        maskedUserPrompt: '文字起こし',
        inlineImage,
      });
      const anthropicRes = await client.complete({
        profile: {
          profileId: 'p-anthropic',
          transport: 'cloud-direct',
          provider: 'anthropic',
          endpointUrl: 'https://api.anthropic.com/v1/messages',
          model: 'claude-3-5-sonnet-latest',
          apiKey: 'sk-ant-test',
        },
        systemInstruction: 'OCR抽出してください',
        maskedUserPrompt: '文字起こし',
        inlineImage,
      });
      const ollamaRes = await client.complete({
        profile: {
          profileId: 'p-ollama',
          transport: 'browser-direct-local',
          provider: 'ollama-local',
          endpointUrl: 'http://localhost:11434/api/chat',
          model: 'qwen2.5vl:7b',
        },
        systemInstruction: 'OCR抽出してください',
        maskedUserPrompt: '文字起こし',
        inlineImage,
      });

      // Assert
      expect(openaiRes.ok && geminiRes.ok && anthropicRes.ok && ollamaRes.ok).toBe(true);
      expect(JSON.stringify(capturedBodies.openai)).toContain(
        `data:image/png;base64,${sampleBase64}`,
      );
      expect(JSON.stringify(capturedBodies.gemini)).toContain('"inlineData"');
      expect(JSON.stringify(capturedBodies.gemini)).toContain(sampleBase64);
      expect(JSON.stringify(capturedBodies.anthropic)).toContain('"media_type":"image/png"');
      expect(JSON.stringify(capturedBodies.anthropic)).toContain(sampleBase64);
      expect(JSON.stringify(capturedBodies.ollama)).toContain(`"images":["${sampleBase64}"]`);
    });

    it('[Confirmation] B08-C03: MAX_BYO_AI_INLINE_IMAGE_BYTES (2,621,440バイト) ちょうどの inlineImage を許可する', async () => {
      // Arrange
      const exactBytes = new Uint8Array(2_621_440);
      const exactBase64 = Buffer.from(exactBytes).toString('base64');
      const fetchSpy = vi.fn<HttpFetchPort>(
        async () =>
          new Response(JSON.stringify({ message: { content: '境界OK' } }), { status: 200 }),
      );
      const client = createB08ByoAiClient({ fetchFn: fetchSpy });

      // Act
      const res = await client.complete({
        profile: {
          profileId: 'p-local',
          transport: 'browser-direct-local',
          provider: 'ollama-local',
          endpointUrl: 'http://localhost:11434/api/chat',
          model: 'llava',
        },
        systemInstruction: 'OCR',
        maskedUserPrompt: '画像OCR',
        inlineImage: { mimeType: 'image/jpeg', base64Data: exactBase64 },
      });

      // Assert
      expect(res.ok).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('[Falsification #1/#2/#3/#10] B08-F03: 不正 inlineImage (非対応MIME/data URI/空白/0バイト/不正長) は INVALID_INPUT、2.5MiB超過は SIZE_LIMIT_EXCEEDED で通信0回拒否する', async () => {
      // Arrange
      const fetchSpy = vi.fn<HttpFetchPort>();
      const client = createB08ByoAiClient({ fetchFn: fetchSpy });
      const baseReq = {
        profile: {
          profileId: 'p-local',
          transport: 'browser-direct-local' as const,
          provider: 'ollama-local' as const,
          endpointUrl: 'http://localhost:11434/api/chat',
          model: 'llava',
        },
        systemInstruction: 'OCR',
        maskedUserPrompt: '画像OCR',
      };
      const overLimitBase64 = Buffer.from(new Uint8Array(2_621_441)).toString('base64');

      // Act
      const badMime = await client.complete({
        ...baseReq,
        inlineImage: {
          mimeType: 'image/gif' as unknown as 'image/png',
          base64Data: 'AAAA',
        },
      });
      const withDataUri = await client.complete({
        ...baseReq,
        inlineImage: {
          mimeType: 'image/png',
          base64Data: 'data:image/png;base64,AAAA',
        },
      });
      const withSpace = await client.complete({
        ...baseReq,
        inlineImage: { mimeType: 'image/png', base64Data: 'AA AA' },
      });
      const emptyB64 = await client.complete({
        ...baseReq,
        inlineImage: { mimeType: 'image/png', base64Data: '' },
      });
      const badLenB64 = await client.complete({
        ...baseReq,
        inlineImage: { mimeType: 'image/png', base64Data: 'AAA' },
      });
      const overLimit = await client.complete({
        ...baseReq,
        inlineImage: { mimeType: 'image/webp', base64Data: overLimitBase64 },
      });

      // Assert
      for (const failure of [badMime, withDataUri, withSpace, emptyB64, badLenB64]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
      expect(overLimit.ok).toBe(false);
      if (!overLimit.ok) expect(overLimit.error.code).toBe('SIZE_LIMIT_EXCEEDED');
      expect(fetchSpy).toHaveBeenCalledTimes(0);
    });

    it('[Falsification #11] B08-F04: cloud-direct の内部IP宛先は SSRF_BLOCKED、HTTP 500 時のエラー文に apiKey と inlineImage.base64Data を一切露出しない', async () => {
      // Arrange
      const secretApiKey = 'sk-ultra-secret-wave6-key';
      const secretImageB64 = Buffer.from('CONFIDENTIAL_OCR_IMAGE_PAYLOAD').toString('base64');
      const fetchSpy = vi.fn<HttpFetchPort>(
        async () =>
          new Response(`Server error echoing ${secretApiKey} and ${secretImageB64}`, {
            status: 500,
          }),
      );
      const client = createB08ByoAiClient({ fetchFn: fetchSpy });

      // Act
      const ssrfRes = await client.complete({
        profile: {
          profileId: 'p-ssrf',
          transport: 'cloud-direct',
          provider: 'openai-compatible',
          endpointUrl: 'https://127.0.0.1/v1/chat/completions',
          model: 'gpt-4o-mini',
          apiKey: secretApiKey,
        },
        systemInstruction: 'OCR',
        maskedUserPrompt: '文字起こし',
      });
      const errorRes = await client.complete({
        profile: {
          profileId: 'p-err',
          transport: 'cloud-direct',
          provider: 'openai-compatible',
          endpointUrl: 'https://api.openai.com/v1/chat/completions',
          model: 'gpt-4o-mini',
          apiKey: secretApiKey,
        },
        systemInstruction: 'OCR',
        maskedUserPrompt: '文字起こし',
        inlineImage: { mimeType: 'image/png', base64Data: secretImageB64 },
      });

      // Assert
      expect(ssrfRes.ok).toBe(false);
      if (!ssrfRes.ok) expect(ssrfRes.error.code).toBe('SSRF_BLOCKED');
      expect(errorRes.ok).toBe(false);
      if (!errorRes.ok) {
        expect(errorRes.error.message).not.toContain(secretApiKey);
        expect(errorRes.error.message).not.toContain(secretImageB64);
      }
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('[v1.2 Rev.2] マルチターン completeChat ＆ 4段階接続診断 testConnection', () => {
    it('[Confirmation] [v1.2] B08-C04: completeChat は OpenAI互換(tools付)・ollama-local・Anthropic/Gemini を正規化する', async () => {
      // Arrange
      const capturedBodies: Record<string, string> = {};
      const mockFetch: HttpFetchPort = async (input, init) => {
        const url = String(input);
        const bodyStr = String(init?.body ?? '{}');
        if (url.includes('/api/chat')) {
          capturedBodies.ollama = bodyStr;
          return new Response(JSON.stringify({ message: { content: 'ollama応答' } }), {
            status: 200,
          });
        }
        if (url.includes('anthropic.com')) {
          capturedBodies.anthropic = bodyStr;
          return new Response(JSON.stringify({ content: [{ text: 'anthropic応答' }] }), {
            status: 200,
          });
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          capturedBodies.gemini = bodyStr;
          return new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: 'gemini応答' }] } }] }),
            { status: 200 },
          );
        }
        capturedBodies.openai = bodyStr;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '確認します',
                  tool_calls: [
                    {
                      id: 'call-1',
                      type: 'function',
                      function: { name: 'case_get_summary', arguments: '{}' },
                    },
                  ],
                },
                finish_reason: 'tool_calls',
              },
            ],
          }),
          { status: 200 },
        );
      };
      const client = createB08ByoAiClient({ fetchFn: mockFetch });

      // Act
      const openaiRes = await client.completeChat?.({
        profile: {
          profileId: 'p-oa',
          transport: 'browser-direct-local',
          provider: 'openai-compatible',
          endpointUrl: 'http://localhost:1234',
          model: 'qwen2.5',
        },
        messages: [
          { role: 'system', content: 'sys' },
          { role: 'user', content: '要約して' },
        ],
        tools: [
          { name: 'case_get_summary', description: 'summary', parameters: { type: 'object' } },
        ],
      });
      const ollamaRes = await client.completeChat?.({
        profile: {
          profileId: 'p-ol',
          transport: 'browser-direct-local',
          provider: 'ollama-local',
          endpointUrl: 'http://localhost:11434/api/chat',
          model: 'llama3',
        },
        messages: [{ role: 'user', content: 'こんにちは' }],
      });
      const anthropicRes = await client.completeChat?.({
        profile: {
          profileId: 'p-an',
          transport: 'cloud-direct',
          provider: 'anthropic',
          endpointUrl: 'https://api.anthropic.com/v1/messages',
          model: 'claude-3-5-sonnet-latest',
          apiKey: 'sk-ant',
        },
        messages: [{ role: 'user', content: '整理して' }],
      });
      const geminiRes = await client.completeChat?.({
        profile: {
          profileId: 'p-gm',
          transport: 'cloud-direct',
          provider: 'gemini',
          endpointUrl:
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
          model: 'gemini-2.5-flash',
          apiKey: 'gm-key',
        },
        messages: [{ role: 'user', content: '整理して' }],
      });

      // Assert
      expect(openaiRes?.ok).toBe(true);
      if (openaiRes?.ok) {
        expect(openaiRes.value.nativeToolsSupported).toBe(true);
        expect(openaiRes.value.toolCalls[0]?.name).toBe('case_get_summary');
      }
      expect(capturedBodies.openai).toContain('"tools"');
      expect(ollamaRes?.ok && ollamaRes.value.nativeToolsSupported === false).toBe(true);
      expect(capturedBodies.ollama).toContain('"stream":false');
      expect(anthropicRes?.ok && anthropicRes.value.nativeToolsSupported === false).toBe(true);
      expect(geminiRes?.ok && geminiRes.value.nativeToolsSupported === false).toBe(true);
    });

    it('[Confirmation] [v1.2] B08-C05: completeChat は tools 送信時の HTTP 400/422 に対して tools 除外再送を1回だけ自動実行する', async () => {
      // Arrange
      let callCount = 0;
      const bodies: string[] = [];
      const mockFetch: HttpFetchPort = async (_input, init) => {
        callCount += 1;
        bodies.push(String(init?.body ?? '{}'));
        if (callCount === 1) {
          return new Response(JSON.stringify({ error: 'tools not supported' }), { status: 400 });
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'fallback ok' } }] }),
          { status: 200 },
        );
      };
      const client = createB08ByoAiClient({ fetchFn: mockFetch });

      // Act
      const res = await client.completeChat?.({
        profile: {
          profileId: 'p-local',
          transport: 'browser-direct-local',
          provider: 'openai-compatible',
          endpointUrl: 'http://localhost:1234/v1',
          model: 'local-model',
        },
        messages: [{ role: 'user', content: 'hello' }],
        tools: [{ name: 'case_get_summary', description: 'd', parameters: { type: 'object' } }],
      });

      // Assert
      expect(callCount).toBe(2);
      expect(bodies[0]).toContain('"tools"');
      expect(bodies[1]).not.toContain('"tools"');
      expect(res?.ok).toBe(true);
      if (res?.ok) {
        expect(res.value.text).toBe('fallback ok');
        expect(res.value.nativeToolsSupported).toBe(false);
      }
    });

    it('[Confirmation] [v1.2] B08-C06: testConnection はローカル4段階診断・zero-log-relay時のGET /modelsスキップ・モデル不一致を正確に判定する', async () => {
      // Arrange
      let tick = 1000;
      const clock = {
        nowEpochMs: () => {
          tick += 42;
          return tick;
        },
        nowIso: () => '2026-04-01T12:00:00.000Z',
      };
      const localMethods: string[] = [];
      const localClient = createB08ByoAiClient({
        clock,
        fetchFn: async (input, init) => {
          const url = String(input);
          const method = init?.method ?? 'GET';
          localMethods.push(`${method} ${url}`);
          if (method === 'GET' && url.endsWith('/models')) {
            return new Response(JSON.stringify({ data: [{ id: 'qwen2.5:14b' }] }), {
              status: 200,
            });
          }
          return new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), {
            status: 200,
          });
        },
      });

      const relayCalls: string[] = [];
      const relayClient = createB08ByoAiClient({
        clock,
        fetchFn: async (input, init) => {
          relayCalls.push(`${init?.method ?? 'GET'} ${String(input)}`);
          return new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), {
            status: 200,
          });
        },
      });

      const mismatchClient = createB08ByoAiClient({
        clock,
        fetchFn: async (_input, init) => {
          if ((init?.method ?? 'GET') === 'GET') {
            return new Response(JSON.stringify({ data: [{ id: 'other-model' }] }), {
              status: 200,
            });
          }
          return new Response(JSON.stringify({ error: 'model not found' }), { status: 404 });
        },
      });

      // Act
      const localRes = await localClient.testConnection?.({
        profile: {
          profileId: 'local-1',
          transport: 'browser-direct-local',
          provider: 'openai-compatible',
          endpointUrl: 'http://localhost:1234/v1',
          model: 'qwen2.5:14b',
        },
        probeTools: true,
      });
      const relayRes = await relayClient.testConnection?.({
        profile: {
          profileId: 'relay-1',
          transport: 'zero-log-relay',
          provider: 'openai-compatible',
          endpointUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o-mini',
          apiKey: 'sk-relay-secret',
        },
        probeTools: true,
      });
      const mismatchRes = await mismatchClient.testConnection?.({
        profile: {
          profileId: 'local-2',
          transport: 'browser-direct-local',
          provider: 'openai-compatible',
          endpointUrl: 'http://localhost:1234/v1',
          model: 'missing-model',
        },
      });

      // Assert
      expect(localRes?.ok).toBe(true);
      if (localRes?.ok) {
        expect(localRes.value.overallStatus).toBe('ok');
        expect(localRes.value.configuredModelFound).toBe(true);
        expect(localRes.value.availableModels).toEqual(['qwen2.5:14b']);
        expect(localRes.value.latencyMs).toBeGreaterThan(0);
        expect(localRes.value.toolsSupport).toBe('native-supported');
      }
      expect(localMethods[0]).toBe('GET http://localhost:1234/v1/models');

      expect(relayRes?.ok).toBe(true);
      if (relayRes?.ok) {
        expect(relayRes.value.overallStatus).toBe('ok');
        expect(relayRes.value.configuredModelFound).toBeNull();
        expect(relayRes.value.stages.modelsProbe.ok).toBe(true);
      }
      expect(relayCalls.some((c) => c.startsWith('GET '))).toBe(false);

      expect(mismatchRes?.ok).toBe(true);
      if (mismatchRes?.ok) {
        expect(mismatchRes.value.configuredModelFound).toBe(false);
        expect(mismatchRes.value.availableModels).toEqual(['other-model']);
        expect(mismatchRes.value.diagnostic?.cause).toBe('model-not-found');
      }
    });

    it('[Falsification #1/#6/#8/#11] [v1.2] B08-F04: completeChat は空入力/SSRF/401/429/Abort/空応答を正規化し apiKey を一切露出しない', async () => {
      // Arrange
      const secretKey = 'sk-super-secret-b08-chat';
      const fetchSpy = vi.fn<HttpFetchPort>();
      const guardClient = createB08ByoAiClient({ fetchFn: fetchSpy });

      const authClient = createB08ByoAiClient({
        fetchFn: async () => new Response(`bad ${secretKey}`, { status: 401 }),
      });
      const quotaClient = createB08ByoAiClient({
        fetchFn: async () => new Response(`quota ${secretKey}`, { status: 429 }),
      });
      const abortClient = createB08ByoAiClient({
        fetchFn: async () => {
          const e = new Error('aborted');
          e.name = 'AbortError';
          throw e;
        },
      });
      const emptyRespClient = createB08ByoAiClient({
        fetchFn: async () =>
          new Response(JSON.stringify({ choices: [{ message: { content: '' } }] }), {
            status: 200,
          }),
      });

      const baseProfile = {
        profileId: 'p-cloud',
        transport: 'cloud-direct' as const,
        provider: 'openai-compatible' as const,
        endpointUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: secretKey,
      };

      // Act
      const emptyMsgs = await guardClient.completeChat?.({ profile: baseProfile, messages: [] });
      const emptyModel = await guardClient.completeChat?.({
        profile: { ...baseProfile, model: '   ' },
        messages: [{ role: 'user', content: 'hi' }],
      });
      const emptyKey = await guardClient.completeChat?.({
        profile: { ...baseProfile, apiKey: ' ' },
        messages: [{ role: 'user', content: 'hi' }],
      });
      const ssrf = await guardClient.completeChat?.({
        profile: { ...baseProfile, endpointUrl: 'http://169.254.169.254/v1' },
        messages: [{ role: 'user', content: 'hi' }],
      });
      const auth = await authClient.completeChat?.({
        profile: baseProfile,
        messages: [{ role: 'user', content: 'hi' }],
      });
      const quota = await quotaClient.completeChat?.({
        profile: baseProfile,
        messages: [{ role: 'user', content: 'hi' }],
      });
      const timeout = await abortClient.completeChat?.({
        profile: baseProfile,
        messages: [{ role: 'user', content: 'hi' }],
      });
      const emptyResp = await emptyRespClient.completeChat?.({
        profile: baseProfile,
        messages: [{ role: 'user', content: 'hi' }],
      });

      // Assert
      expect(fetchSpy).not.toHaveBeenCalled();
      for (const bad of [emptyMsgs, emptyModel, emptyKey]) {
        expect(bad && !bad.ok && bad.error.code).toBe('INVALID_INPUT');
      }
      expect(ssrf && !ssrf.ok && ssrf.error.code).toBe('SSRF_BLOCKED');
      expect(auth && !auth.ok && auth.error.code).toBe('AUTHENTICATION_FAILED');
      expect(quota && !quota.ok && quota.error.code).toBe('QUOTA_EXCEEDED');
      expect(timeout && !timeout.ok && timeout.error.code).toBe('TIMEOUT');
      expect(emptyResp && !emptyResp.ok && emptyResp.error.code).toBe('UNSUPPORTED_FORMAT');
      for (const res of [auth, quota, timeout, emptyResp]) {
        if (res && !res.ok) expect(res.error.message).not.toContain(secretKey);
      }
    });

    it('[Falsification #6/#8/#11] [v1.2] B08-F05: testConnection は SSRF/入力不正を err で返し、CORS/MixedContent/401/404(/v1漏れ)/timeout を診断レポートで返す', async () => {
      // Arrange
      const secretKey = 'sk-secret-diag-999';
      const guardClient = createB08ByoAiClient({ fetchFn: vi.fn<HttpFetchPort>() });
      const netFailClient = createB08ByoAiClient({
        fetchFn: async () => {
          throw new TypeError('Failed to fetch');
        },
      });
      const authClient = createB08ByoAiClient({
        fetchFn: async () => new Response(`denied ${secretKey}`, { status: 401 }),
      });
      const missingV1Client = createB08ByoAiClient({
        fetchFn: async () => new Response('Not Found', { status: 404 }),
      });
      const timeoutClient = createB08ByoAiClient({
        fetchFn: async () => {
          const e = new Error('aborted');
          e.name = 'AbortError';
          throw e;
        },
      });

      // Act
      const ssrf = await guardClient.testConnection?.({
        profile: {
          profileId: 'p1',
          transport: 'cloud-direct',
          provider: 'openai-compatible',
          endpointUrl: 'http://169.254.169.254/v1',
          model: 'm',
          apiKey: secretKey,
        },
      });
      const cors = await netFailClient.testConnection?.({
        profile: {
          profileId: 'p2',
          transport: 'browser-direct-local',
          provider: 'openai-compatible',
          endpointUrl: 'http://localhost:11434/v1',
          model: 'llama3',
        },
        currentPageProtocol: 'https:',
      });
      const mixed = await netFailClient.testConnection?.({
        profile: {
          profileId: 'p3',
          transport: 'browser-direct-local',
          provider: 'openai-compatible',
          endpointUrl: 'http://192.168.1.50:11434/v1',
          model: 'llama3',
        },
        currentPageProtocol: 'https:',
      });
      const auth = await authClient.testConnection?.({
        profile: {
          profileId: 'p4',
          transport: 'cloud-direct',
          provider: 'openai-compatible',
          endpointUrl: 'https://api.openai.com/v1',
          model: 'gpt-4o-mini',
          apiKey: secretKey,
        },
      });
      const missingV1 = await missingV1Client.testConnection?.({
        profile: {
          profileId: 'p5',
          transport: 'browser-direct-local',
          provider: 'openai-compatible',
          endpointUrl: 'http://localhost:11434',
          model: 'llama3',
        },
      });
      const timedOut = await timeoutClient.testConnection?.({
        profile: {
          profileId: 'p6',
          transport: 'browser-direct-local',
          provider: 'openai-compatible',
          endpointUrl: 'http://localhost:11434/v1',
          model: 'llama3',
        },
      });

      // Assert
      expect(ssrf && !ssrf.ok && ssrf.error.code).toBe('SSRF_BLOCKED');
      expect(cors?.ok && cors.value.diagnostic?.cause).toBe('cors-blocked');
      expect(mixed?.ok && mixed.value.diagnostic?.cause).toBe('mixed-content-blocked');
      expect(auth?.ok && auth.value.diagnostic?.cause).toBe('auth-failed');
      if (auth?.ok) expect(JSON.stringify(auth.value)).not.toContain(secretKey);
      expect(missingV1?.ok && missingV1.value.diagnostic?.cause).toBe('missing-v1-path');
      if (missingV1?.ok)
        expect(missingV1.value.suggestedV1BaseUrl).toBe('http://localhost:11434/v1');
      expect(timedOut?.ok && timedOut.value.diagnostic?.cause).toBe('timeout');
    });
  });

  describe('[v1.5 Rev.3] ローカル300s/クラウド120s既定・relay timeoutMs転送・maxTokens 4プロバイダ・AbortSignal中断(ABORTED)', () => {
    it('[Confirmation] B08-C05: relay送信へ実効timeoutMs(<=300_000クランプ)を含め、4プロバイダへmaxTokensを反映し、既定タイムアウト優先順位を守る', async () => {
      const capturedBodies: Record<string, Record<string, unknown>> = {};
      const mockFetch: HttpFetchPort = async (input, init) => {
        const url = String(input);
        const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        if (url === '/api/ai/relay') {
          capturedBodies.relay = parsed;
          return new Response(JSON.stringify({ choices: [{ message: { content: 'relay ok' } }] }), {
            status: 200,
          });
        }
        if (url.includes('anthropic.com')) {
          capturedBodies.anthropic = parsed;
          return new Response(JSON.stringify({ content: [{ text: 'ant ok' }] }), { status: 200 });
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          capturedBodies.gemini = parsed;
          return new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: 'gem ok' }] } }] }),
            { status: 200 },
          );
        }
        if (url.includes('/api/chat')) {
          capturedBodies.ollama = parsed;
          return new Response(JSON.stringify({ message: { content: 'ol ok' } }), { status: 200 });
        }
        capturedBodies.openai = parsed;
        return new Response(JSON.stringify({ choices: [{ message: { content: 'oa ok' } }] }), {
          status: 200,
        });
      };
      const client = createB08ByoAiClient({ fetchFn: mockFetch });

      // 1. Relay forwards clamped timeoutMs (600_000 -> 300_000) & max_tokens
      const relayRes = await client.complete({
        profile: {
          profileId: 'p-relay',
          transport: 'zero-log-relay',
          provider: 'openai-compatible',
          endpointUrl: 'https://api.openai.com/v1/chat/completions',
          model: 'gpt-4o-mini',
          apiKey: 'sk-relay',
          timeoutSeconds: 600,
          maxTokens: 1024,
        },
        systemInstruction: 'sys',
        maskedUserPrompt: 'hello',
      });
      expect(relayRes.ok).toBe(true);
      expect(capturedBodies.relay?.timeoutMs).toBe(300_000);
      expect((capturedBodies.relay?.body as Record<string, unknown>)?.max_tokens).toBe(1024);

      // 2. Anthropic / Gemini / Ollama maxTokens mapping
      await client.complete({
        profile: {
          profileId: 'p-ant',
          transport: 'cloud-direct',
          provider: 'anthropic',
          endpointUrl: 'https://api.anthropic.com/v1/messages',
          model: 'claude-3-5-sonnet-latest',
          apiKey: 'sk-ant',
        },
        systemInstruction: 'sys',
        maskedUserPrompt: 'hello',
        maxTokens: 2048,
      });
      expect(capturedBodies.anthropic?.max_tokens).toBe(2048);

      await client.complete({
        profile: {
          profileId: 'p-gem',
          transport: 'cloud-direct',
          provider: 'gemini',
          endpointUrl:
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
          model: 'gemini-2.5-flash',
          apiKey: 'gm-key',
        },
        systemInstruction: 'sys',
        maskedUserPrompt: 'hello',
        maxTokens: 1500,
      });
      expect(
        (capturedBodies.gemini?.generationConfig as Record<string, unknown>)?.maxOutputTokens,
      ).toBe(1500);

      await client.complete({
        profile: {
          profileId: 'p-ol',
          transport: 'browser-direct-local',
          provider: 'ollama-local',
          endpointUrl: 'http://localhost:11434/api/chat',
          model: 'qwen2.5:14b',
          maxTokens: 4096,
        },
        systemInstruction: 'sys',
        maskedUserPrompt: 'hello',
      });
      expect((capturedBodies.ollama?.options as Record<string, unknown>)?.num_predict).toBe(4096);

      // 3. Default timeout differentiation: local 300_000ms vs cloud 120_000ms
      vi.useFakeTimers();
      try {
        const hangingFetch: HttpFetchPort = (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const e = new Error('aborted');
              e.name = 'AbortError';
              reject(e);
            });
          });
        const slowClient = createB08ByoAiClient({ fetchFn: hangingFetch });

        const cloudPromise = slowClient.complete({
          profile: {
            profileId: 'p-c-default',
            transport: 'cloud-direct',
            provider: 'openai-compatible',
            endpointUrl: 'https://api.openai.com/v1/chat/completions',
            model: 'gpt-4o',
            apiKey: 'sk-c',
          },
          systemInstruction: 'sys',
          maskedUserPrompt: 'hi',
        });
        const localPromise = slowClient.complete({
          profile: {
            profileId: 'p-l-default',
            transport: 'browser-direct-local',
            provider: 'ollama-local',
            endpointUrl: 'http://localhost:11434/api/chat',
            model: 'qwen',
          },
          systemInstruction: 'sys',
          maskedUserPrompt: 'hi',
        });

        await vi.advanceTimersByTimeAsync(120_000);
        const cloudRes = await cloudPromise;
        expect(cloudRes.ok).toBe(false);
        if (!cloudRes.ok) expect(cloudRes.error.code).toBe('TIMEOUT');

        let localSettledAt120s = false;
        void localPromise.then(() => {
          localSettledAt120s = true;
        });
        await Promise.resolve();
        expect(localSettledAt120s).toBe(false);

        await vi.advanceTimersByTimeAsync(180_000);
        const localRes = await localPromise;
        expect(localRes.ok).toBe(false);
        if (!localRes.ok) expect(localRes.error.code).toBe('TIMEOUT');
      } finally {
        vi.useRealTimers();
      }
    });

    it('[Falsification #2/#3/#6] B08-F05: 事前/途中 AbortSignal 中断は TIMEOUT でなく ABORTED を返し、不正 timeoutMs/maxTokens は fetch 0回で INVALID_INPUT を返す', async () => {
      const fetchSpy = vi.fn<HttpFetchPort>();
      const guardClient = createB08ByoAiClient({ fetchFn: fetchSpy });
      const localProfile = {
        profileId: 'p-local',
        transport: 'browser-direct-local' as const,
        provider: 'openai-compatible' as const,
        endpointUrl: 'http://localhost:1234/v1',
        model: 'qwen2.5',
      };

      // Pre-aborted signal -> 0 fetch calls & ABORTED
      const preAborted = new AbortController();
      preAborted.abort();
      const preComplete = await guardClient.complete({
        profile: localProfile,
        systemInstruction: 'sys',
        maskedUserPrompt: 'hi',
        signal: preAborted.signal,
      });
      const preChat = await guardClient.completeChat?.({
        profile: localProfile,
        messages: [{ role: 'user', content: 'hi' }],
        signal: preAborted.signal,
      });
      const preTest = await guardClient.testConnection?.({
        profile: localProfile,
        signal: preAborted.signal,
      });
      expect(preComplete).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
      expect(preChat).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
      expect(preTest).toMatchObject({ ok: false, error: { code: 'ABORTED' } });

      // Invalid timeoutMs / maxTokens -> 0 fetch calls & INVALID_INPUT with field
      for (const badTimeout of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
        const res = await guardClient.complete({
          profile: localProfile,
          systemInstruction: 'sys',
          maskedUserPrompt: 'hi',
          timeoutMs: badTimeout,
        });
        expect(res).toMatchObject({
          ok: false,
          error: { code: 'INVALID_INPUT', field: 'timeoutMs' },
        });
      }
      for (const badMaxTokens of [0, -1, 128.5, Number.NaN]) {
        const res = await guardClient.completeChat?.({
          profile: localProfile,
          messages: [{ role: 'user', content: 'hi' }],
          maxTokens: badMaxTokens,
        });
        expect(res).toMatchObject({
          ok: false,
          error: { code: 'INVALID_INPUT', field: 'maxTokens' },
        });
      }
      expect(fetchSpy).not.toHaveBeenCalled();

      // Mid-flight external abort -> ABORTED (never TIMEOUT)
      const midController = new AbortController();
      const hangingClient = createB08ByoAiClient({
        fetchFn: (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const e = new Error('aborted');
              e.name = 'AbortError';
              reject(e);
            });
          }),
      });
      const midPromise = hangingClient.completeChat?.({
        profile: localProfile,
        messages: [{ role: 'user', content: 'hi' }],
        signal: midController.signal,
      });
      midController.abort();
      const midRes = await midPromise;
      expect(midRes).toMatchObject({ ok: false, error: { code: 'ABORTED' } });
    });
  });

  describe('[v1.9] REQ-153 OpenAI 互換耐性（content:null / multipart / reasoning_content / length）', () => {
    const localProfile = {
      profileId: 'local-1',
      transport: 'browser-direct-local' as const,
      provider: 'openai-compatible' as const,
      endpointUrl: 'http://127.0.0.1:11434/v1',
      model: 'qwen-test',
    };

    it('[Confirmation] B08-C09: content:null+tool_calls・マルチパート配列・reasoning_content・finish_reason=length を安全抽出する', async () => {
      const clientNull = createB08ByoAiClient({
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  finish_reason: 'tool_calls',
                  message: {
                    content: null,
                    tool_calls: [
                      {
                        id: 'tc-1',
                        type: 'function',
                        function: { name: 'case_list_edges', arguments: '{"limit":10}' },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200 },
          ),
      });
      const r1 = await clientNull.completeChat?.({
        profile: localProfile,
        messages: [{ role: 'user', content: '調べて' }],
      });
      expect(r1?.ok).toBe(true);
      if (r1?.ok) {
        expect(r1.value.text).toBe('');
        expect(r1.value.toolCalls).toHaveLength(1);
      }

      const clientParts = createB08ByoAiClient({
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  finish_reason: 'stop',
                  message: {
                    content: [
                      { type: 'text', text: '前半' },
                      { type: 'output_text', text: '後半' },
                    ],
                  },
                },
              ],
            }),
            { status: 200 },
          ),
      });
      const r2 = await clientParts.completeChat?.({
        profile: localProfile,
        messages: [{ role: 'user', content: 'テスト' }],
      });
      expect(r2?.ok).toBe(true);
      if (r2?.ok) expect(r2.value.text).toBe('前半後半');

      const clientReasoning = createB08ByoAiClient({
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              choices: [
                {
                  finish_reason: 'length',
                  message: { content: '', reasoning_content: '思考途中テキスト' },
                },
              ],
            }),
            { status: 200 },
          ),
      });
      const r3 = await clientReasoning.completeChat?.({
        profile: localProfile,
        messages: [{ role: 'user', content: '推論' }],
      });
      expect(r3?.ok).toBe(true);
      if (r3?.ok) {
        expect(r3.value.reasoningText).toBe('思考途中テキスト');
        expect(r3.value.truncatedByTokenLimit).toBe(true);
      }
    });

    it('[Falsification] B08-F09: text/toolCalls/reasoningText すべて空の応答は UNSUPPORTED_FORMAT で拒否しAPIキーを漏洩しない', async () => {
      const secretKey = 'sk-super-secret-do-not-leak';
      const client = createB08ByoAiClient({
        fetchFn: async () =>
          new Response(
            JSON.stringify({
              choices: [{ finish_reason: 'stop', message: { content: '' } }],
            }),
            { status: 200 },
          ),
      });
      const res = await client.completeChat?.({
        profile: {
          profileId: 'cloud-1',
          transport: 'cloud-direct',
          provider: 'openai-compatible',
          endpointUrl: 'https://api.example.com/v1',
          model: 'gpt-test',
          apiKey: secretKey,
        },
        messages: [{ role: 'user', content: 'テスト' }],
      });
      expect(res?.ok).toBe(false);
      if (res && !res.ok) {
        expect(res.error.code).toBe('UNSUPPORTED_FORMAT');
        expect(res.error.message).not.toContain(secretKey);
      }
    });

    it('[Confirmation] B08-C10: supportsNativeToolCalling は openai-compatible のみ true を返し他 3 プロバイダで false を返す', async () => {
      const client = createB08ByoAiClient({
        fetchFn: async () =>
          new Response(JSON.stringify({ content: [{ text: 'ok' }] }), { status: 200 }),
      });

      expect(client.supportsNativeToolCalling?.('openai-compatible')).toBe(true);
      expect(client.supportsNativeToolCalling?.('ollama-local')).toBe(false);
      expect(client.supportsNativeToolCalling?.('anthropic')).toBe(false);
      expect(client.supportsNativeToolCalling?.('gemini')).toBe(false);

      const anthropicRes = await client.completeChat?.({
        profile: {
          profileId: 'cloud-ant',
          transport: 'cloud-direct',
          provider: 'anthropic',
          endpointUrl: 'https://api.anthropic.com/v1/messages',
          model: 'claude-test',
          apiKey: 'sk-ant-test',
        },
        messages: [{ role: 'user', content: 'hello' }],
      });
      expect(anthropicRes?.ok).toBe(true);
      if (anthropicRes?.ok) {
        expect(anthropicRes.value.nativeToolsSupported).toBe(false);
      }
    });

    it('[Falsification] B08-F10: 未知プロバイダ名や空文字で例外を投げず false を返す', () => {
      const client = createB08ByoAiClient();
      expect(client.supportsNativeToolCalling?.('unknown' as 'gemini')).toBe(false);
      expect(client.supportsNativeToolCalling?.('' as 'gemini')).toBe(false);
    });
  });
});
