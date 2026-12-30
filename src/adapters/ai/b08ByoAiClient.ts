/**
 * 実装 B-08: ByoAiClient
 * 参照IF定義書: docs/interfaces/B08-byo-ai-client.md
 * 所属抽象層: pure-logic-boundary (adapters-ai)
 */
import { aiConsultantToolEngine } from '../../domain/ai/aiConsultantToolEngine';
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import { relayUrlSecurityPolicy } from '../../domain/security/relayUrlSecurityPolicy';
import type { HttpFetchPort } from '../storage/googleDriveClient.contract';
import type {
  B08ByoAiChatRequest,
  B08ByoAiChatResponse,
  B08ByoAiClientDeps,
  B08ByoAiCompletionRequest,
  ByoAiChatMessage,
  ByoAiClient,
  ByoAiConnectionStageResult,
  ByoAiConnectionTestReport,
  ByoAiConnectionTestRequest,
  ByoAiInlineImageInput,
  ByoAiProfile,
  ByoAiToolCall,
  ByoAiToolFunctionSpec,
} from './byoAiClient.contract';
import {
  BYO_AI_NATIVE_TOOL_PROVIDERS,
  MAX_BYO_AI_INLINE_IMAGE_BYTES,
} from './byoAiClient.contract';

const DEFAULT_RELAY_ENDPOINT = '/api/ai/relay';
const LOCAL_DEFAULT_TIMEOUT_MS = 300_000;
const CLOUD_DEFAULT_TIMEOUT_MS = 120_000;
const RELAY_MAX_TIMEOUT_MS = 300_000;
const ALLOWED_INLINE_IMAGE_MIMES = new Set<string>(['image/png', 'image/jpeg', 'image/webp']);
const RAW_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string, field?: string): Result<T> {
  return {
    ok: false,
    error: field !== undefined ? { code, message, field } : { code, message },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPrivateLanHttpUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.toLowerCase();
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  const m172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  if (m172) {
    const second = Number.parseInt(m172[1], 10);
    return second >= 16 && second <= 31;
  }
  return false;
}

function computeBase64DecodedByteLength(base64: string): number {
  let padding = 0;
  if (base64.endsWith('==')) {
    padding = 2;
  } else if (base64.endsWith('=')) {
    padding = 1;
  }
  return (base64.length / 4) * 3 - padding;
}

function validateInlineImage(inlineImage: ByoAiInlineImageInput): Result<ByoAiInlineImageInput> {
  if (!isRecord(inlineImage)) {
    return err('INVALID_INPUT', 'inlineImage の形式が不正です。');
  }
  if (!ALLOWED_INLINE_IMAGE_MIMES.has(inlineImage.mimeType)) {
    return err(
      'INVALID_INPUT',
      'inlineImage の MIME タイプは image/png, image/jpeg, image/webp のみ許可されています。',
    );
  }
  const raw = inlineImage.base64Data;
  if (
    typeof raw !== 'string' ||
    raw.length === 0 ||
    raw.length % 4 !== 0 ||
    !RAW_BASE64_RE.test(raw)
  ) {
    return err(
      'INVALID_INPUT',
      'inlineImage.base64Data は data URI や空白を含まない正規 Base64 文字列である必要があります。',
    );
  }
  const decodedBytes = computeBase64DecodedByteLength(raw);
  if (!Number.isInteger(decodedBytes) || decodedBytes < 1) {
    return err('INVALID_INPUT', 'inlineImage.base64Data のデコード長が 0 バイトです。');
  }
  if (decodedBytes > MAX_BYO_AI_INLINE_IMAGE_BYTES) {
    return err(
      'SIZE_LIMIT_EXCEEDED',
      `inlineImage のサイズ (${decodedBytes} バイト) が上限 (${MAX_BYO_AI_INLINE_IMAGE_BYTES} バイト) を超過しています。`,
    );
  }
  return ok(inlineImage);
}

function resolveEffectiveTimeoutMs(
  profile: ByoAiProfile,
  requestTimeoutMs: number | undefined,
  depsDefaultTimeoutMs: number | undefined,
): Result<number> {
  if (requestTimeoutMs !== undefined) {
    if (
      typeof requestTimeoutMs !== 'number' ||
      !Number.isFinite(requestTimeoutMs) ||
      requestTimeoutMs <= 0
    ) {
      return err(
        'INVALID_INPUT',
        'timeoutMs は 0 より大きい有限数値で指定してください。',
        'timeoutMs',
      );
    }
    return ok(Math.round(requestTimeoutMs));
  }
  if (profile.timeoutSeconds !== undefined) {
    if (
      typeof profile.timeoutSeconds !== 'number' ||
      !Number.isFinite(profile.timeoutSeconds) ||
      profile.timeoutSeconds <= 0
    ) {
      return err(
        'INVALID_INPUT',
        'profile.timeoutSeconds は 0 より大きい有限数値で指定してください。',
        'timeoutSeconds',
      );
    }
    return ok(Math.round(profile.timeoutSeconds * 1000));
  }
  if (depsDefaultTimeoutMs !== undefined) {
    return ok(depsDefaultTimeoutMs);
  }
  return ok(
    profile.transport === 'browser-direct-local'
      ? LOCAL_DEFAULT_TIMEOUT_MS
      : CLOUD_DEFAULT_TIMEOUT_MS,
  );
}

function resolveEffectiveMaxTokens(
  profile: ByoAiProfile,
  requestMaxTokens: number | null | undefined,
): Result<number | undefined> {
  const raw = requestMaxTokens !== undefined ? requestMaxTokens : profile.maxTokens;
  if (raw === undefined || raw === null) {
    return ok(undefined);
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
    return err('INVALID_INPUT', 'maxTokens は 1 以上の整数で指定してください。', 'maxTokens');
  }
  return ok(raw);
}

function buildProviderPayload(
  request: B08ByoAiCompletionRequest,
  maxTokens: number | undefined,
): {
  readonly headers: Record<string, string>;
  readonly body: Record<string, unknown>;
} {
  const { profile, systemInstruction, maskedUserPrompt, inlineImage, temperature } = request;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (profile.provider === 'ollama-local') {
    if (profile.apiKey && profile.apiKey.trim().length > 0) {
      headers.Authorization = `Bearer ${profile.apiKey}`;
    }
    const userMessage: Record<string, unknown> = {
      role: 'user',
      content: maskedUserPrompt,
      ...(inlineImage ? { images: [inlineImage.base64Data] } : {}),
    };
    const options: Record<string, unknown> = {
      ...(temperature !== undefined ? { temperature } : {}),
      ...(maxTokens !== undefined ? { num_predict: maxTokens } : {}),
    };
    return {
      headers,
      body: {
        model: profile.model,
        stream: false,
        messages: [{ role: 'system', content: systemInstruction }, userMessage],
        ...(Object.keys(options).length > 0 ? { options } : {}),
      },
    };
  }

  if (profile.provider === 'anthropic') {
    headers['x-api-key'] = profile.apiKey;
    headers['anthropic-version'] = '2023-06-01';
    const userContent = inlineImage
      ? [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: inlineImage.mimeType,
              data: inlineImage.base64Data,
            },
          },
          { type: 'text', text: maskedUserPrompt },
        ]
      : maskedUserPrompt;
    return {
      headers,
      body: {
        model: profile.model,
        max_tokens: maxTokens ?? 2048,
        system: systemInstruction,
        messages: [{ role: 'user', content: userContent }],
        ...(temperature !== undefined ? { temperature } : {}),
      },
    };
  }

  if (profile.provider === 'gemini') {
    headers['x-goog-api-key'] = profile.apiKey;
    const parts: Record<string, unknown>[] = [{ text: maskedUserPrompt }];
    if (inlineImage) {
      parts.push({
        inlineData: {
          mimeType: inlineImage.mimeType,
          data: inlineImage.base64Data,
        },
      });
    }
    const generationConfig: Record<string, unknown> = {
      ...(temperature !== undefined ? { temperature } : {}),
      ...(maxTokens !== undefined ? { maxOutputTokens: maxTokens } : {}),
    };
    return {
      headers,
      body: {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts }],
        ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
      },
    };
  }

  // openai-compatible (local or cloud)
  if (profile.apiKey && profile.apiKey.trim().length > 0) {
    headers.Authorization = `Bearer ${profile.apiKey}`;
  }
  const openaiUserContent = inlineImage
    ? [
        { type: 'text', text: maskedUserPrompt },
        {
          type: 'image_url',
          image_url: { url: `data:${inlineImage.mimeType};base64,${inlineImage.base64Data}` },
        },
      ]
    : maskedUserPrompt;
  return {
    headers,
    body: {
      model: profile.model,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: openaiUserContent },
      ],
      ...(temperature !== undefined ? { temperature } : {}),
      ...(maxTokens !== undefined ? { max_tokens: maxTokens } : {}),
    },
  };
}

function extractNormalizedText(
  provider: ByoAiProfile['provider'],
  rawJson: unknown,
): Result<{ readonly text: string; readonly finishReason?: string }> {
  if (!isRecord(rawJson)) {
    return err('UNSUPPORTED_FORMAT', 'AI プロバイダ応答が JSON オブジェクトではありません。');
  }

  if (provider === 'ollama-local') {
    const message = isRecord(rawJson.message) ? rawJson.message : null;
    const text = typeof message?.content === 'string' ? message.content : null;
    if (text !== null && text.length > 0) {
      const finishReason =
        typeof rawJson.done_reason === 'string' ? rawJson.done_reason : undefined;
      return ok(finishReason !== undefined ? { text, finishReason } : { text });
    }
    return err('UNSUPPORTED_FORMAT', 'Ollama 応答から本文テキストを抽出できませんでした。');
  }

  if (provider === 'anthropic') {
    const content = Array.isArray(rawJson.content) ? rawJson.content : [];
    const firstTextBlock = content.find(
      (item) =>
        isRecord(item) &&
        typeof item.text === 'string' &&
        (item.type === 'text' || item.type === undefined),
    ) as { text?: string } | undefined;
    if (firstTextBlock?.text) {
      const finishReason =
        typeof rawJson.stop_reason === 'string' ? rawJson.stop_reason : undefined;
      return ok(
        finishReason !== undefined
          ? { text: firstTextBlock.text, finishReason }
          : { text: firstTextBlock.text },
      );
    }
    return err('UNSUPPORTED_FORMAT', 'Anthropic 応答から本文テキストを抽出できませんでした。');
  }

  if (provider === 'gemini') {
    const candidates = Array.isArray(rawJson.candidates) ? rawJson.candidates : [];
    const first = isRecord(candidates[0]) ? candidates[0] : null;
    const content = first && isRecord(first.content) ? first.content : null;
    const parts = content && Array.isArray(content.parts) ? content.parts : [];
    const textPart = parts.find((p) => isRecord(p) && typeof p.text === 'string') as
      | { text?: string }
      | undefined;
    if (textPart?.text) {
      const finishReason = typeof first?.finishReason === 'string' ? first.finishReason : undefined;
      return ok(
        finishReason !== undefined
          ? { text: textPart.text, finishReason }
          : { text: textPart.text },
      );
    }
    return err('UNSUPPORTED_FORMAT', 'Gemini 応答から本文テキストを抽出できませんでした。');
  }

  // openai-compatible
  const choices = Array.isArray(rawJson.choices) ? rawJson.choices : [];
  const firstChoice = isRecord(choices[0]) ? choices[0] : null;
  const message = firstChoice && isRecord(firstChoice.message) ? firstChoice.message : null;
  const text = typeof message?.content === 'string' ? message.content : null;
  if (text !== null && text.length > 0) {
    const finishReason =
      typeof firstChoice?.finish_reason === 'string' ? firstChoice.finish_reason : undefined;
    return ok(finishReason !== undefined ? { text, finishReason } : { text });
  }
  return err('UNSUPPORTED_FORMAT', 'OpenAI 互換応答から本文テキストを抽出できませんでした。');
}

function mapAiStatusError<T>(status: number): Result<T> {
  if (status === 401 || status === 403) {
    return err(
      'AUTHENTICATION_FAILED',
      '登録された BYO-AI の認証情報（API キー等）が拒否されました。',
    );
  }
  if (status === 429) {
    return err('QUOTA_EXCEEDED', 'BYO-AI エンドポイントのレート制限または利用上限に到達しました。');
  }
  return err('EXTERNAL_IO_ERROR', `BYO-AI エンドポイントがステータス ${status} を返却しました。`);
}

export function createB08ByoAiClient(deps: B08ByoAiClientDeps = {}): ByoAiClient {
  const fetchFn: HttpFetchPort = deps.fetchFn ?? ((input, init) => fetch(input, init));
  const relayEndpointUrl = deps.relayEndpointUrl ?? DEFAULT_RELAY_ENDPOINT;
  const depsDefaultTimeoutMs = deps.defaultTimeoutMs;
  const clockNowMs = (): number => deps.clock?.nowEpochMs() ?? Date.now();

  const validateProfileBasicsAndUrl = (
    profile: ByoAiProfile,
  ): Result<{ readonly normalizedUrl: string }> => {
    if (typeof profile.model !== 'string' || profile.model.trim().length === 0) {
      return err('INVALID_INPUT', 'モデル名は空文字にできません。');
    }
    if (
      (profile.transport === 'cloud-direct' || profile.transport === 'zero-log-relay') &&
      (typeof profile.apiKey !== 'string' || profile.apiKey.trim().length === 0)
    ) {
      return err('INVALID_INPUT', 'クラウド BYO-AI 利用時は利用者自身の API キーが必須です。');
    }
    return profile.transport === 'browser-direct-local'
      ? relayUrlSecurityPolicy.validateBrowserDirectLocalLlmUrl(profile.endpointUrl)
      : relayUrlSecurityPolicy.validateRelayTargetUrl(profile.endpointUrl);
  };

  const buildChatRequestPayload = (
    profile: ByoAiProfile,
    messages: readonly ByoAiChatMessage[],
    tools: readonly ByoAiToolFunctionSpec[] | undefined,
    temperature: number | undefined,
    maxTokens: number | undefined,
  ): {
    readonly headers: Record<string, string>;
    readonly body: Record<string, unknown>;
  } => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };

    if (profile.provider === 'ollama-local') {
      if (profile.apiKey && profile.apiKey.trim().length > 0) {
        headers.Authorization = `Bearer ${profile.apiKey}`;
      }
      const options: Record<string, unknown> = {
        ...(temperature !== undefined ? { temperature } : {}),
        ...(maxTokens !== undefined ? { num_predict: maxTokens } : {}),
      };
      return {
        headers,
        body: {
          model: profile.model,
          stream: false,
          messages: messages.map((msg) => ({
            role: msg.role === 'tool' ? 'user' : msg.role,
            content:
              msg.role === 'tool' ? `[tool_result:${msg.toolName}] ${msg.content}` : msg.content,
          })),
          ...(Object.keys(options).length > 0 ? { options } : {}),
        },
      };
    }

    if (profile.provider === 'anthropic') {
      headers['x-api-key'] = profile.apiKey;
      headers['anthropic-version'] = '2023-06-01';
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n');
      const nonSystem = messages
        .filter((m) => m.role !== 'system')
        .map((msg) => ({
          role: msg.role === 'assistant' ? 'assistant' : 'user',
          content:
            msg.role === 'tool' ? `[tool_result:${msg.toolName}] ${msg.content}` : msg.content,
        }));
      return {
        headers,
        body: {
          model: profile.model,
          max_tokens: maxTokens ?? 2048,
          ...(system.length > 0 ? { system } : {}),
          messages: nonSystem,
          ...(temperature !== undefined ? { temperature } : {}),
        },
      };
    }

    if (profile.provider === 'gemini') {
      headers['x-goog-api-key'] = profile.apiKey;
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n');
      const contents = messages
        .filter((m) => m.role !== 'system')
        .map((msg) => ({
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts: [
            {
              text:
                msg.role === 'tool' ? `[tool_result:${msg.toolName}] ${msg.content}` : msg.content,
            },
          ],
        }));
      const generationConfig: Record<string, unknown> = {
        ...(temperature !== undefined ? { temperature } : {}),
        ...(maxTokens !== undefined ? { maxOutputTokens: maxTokens } : {}),
      };
      return {
        headers,
        body: {
          ...(system.length > 0 ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents,
          ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
        },
      };
    }

    if (profile.apiKey && profile.apiKey.trim().length > 0) {
      headers.Authorization = `Bearer ${profile.apiKey}`;
    }
    const openAiMessages = messages.map((msg) => {
      if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
        return {
          role: 'assistant',
          content: msg.content.length > 0 ? msg.content : null,
          tool_calls: msg.toolCalls.map((call) => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: call.rawArgumentsJson },
          })),
        };
      }
      if (msg.role === 'tool') {
        return {
          role: 'tool',
          tool_call_id: msg.toolCallId,
          content: msg.content,
        };
      }
      return { role: msg.role, content: msg.content };
    });

    return {
      headers,
      body: {
        model: profile.model,
        messages: openAiMessages,
        ...(tools && tools.length > 0
          ? {
              tools: tools.map((tool) => ({
                type: 'function',
                function: {
                  name: tool.name,
                  description: tool.description,
                  parameters: tool.parameters,
                },
              })),
            }
          : {}),
        ...(temperature !== undefined ? { temperature } : {}),
        ...(maxTokens !== undefined ? { max_tokens: maxTokens } : {}),
      },
    };
  };

  const extractChatResponse = (
    provider: ByoAiProfile['provider'],
    rawJson: unknown,
    nativeToolsSupported: boolean,
  ): Result<B08ByoAiChatResponse> => {
    if (provider !== 'openai-compatible') {
      const normalized = extractNormalizedText(provider, rawJson);
      if (!normalized.ok) return normalized;
      return ok({
        text: normalized.value.text,
        toolCalls: [],
        ...(normalized.value.finishReason !== undefined
          ? { finishReason: normalized.value.finishReason }
          : {}),
        nativeToolsSupported: false,
      });
    }

    if (!isRecord(rawJson)) {
      return err('UNSUPPORTED_FORMAT', 'OpenAI 互換応答が JSON オブジェクトではありません。');
    }
    const choices = Array.isArray(rawJson.choices) ? rawJson.choices : [];
    const firstChoice = isRecord(choices[0]) ? choices[0] : null;
    const message = firstChoice && isRecord(firstChoice.message) ? firstChoice.message : null;
    let text = '';
    if (typeof message?.content === 'string') {
      text = message.content;
    } else if (Array.isArray(message?.content)) {
      text = message.content
        .map((part) => {
          if (typeof part === 'string') return part;
          if (
            isRecord(part) &&
            (part.type === 'text' || part.type === 'output_text') &&
            typeof part.text === 'string'
          ) {
            return part.text;
          }
          return '';
        })
        .join('');
    }
    const reasoningRaw =
      typeof message?.reasoning_content === 'string'
        ? message.reasoning_content
        : typeof message?.reasoning === 'string'
          ? message.reasoning
          : '';
    const reasoningText = reasoningRaw.length > 0 ? reasoningRaw : undefined;
    const rawToolCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
    const toolCalls: ByoAiToolCall[] = [];
    for (const tc of rawToolCalls) {
      if (!isRecord(tc) || !isRecord(tc.function)) continue;
      const name = typeof tc.function.name === 'string' ? tc.function.name : '';
      if (!name) continue;
      const id =
        typeof tc.id === 'string' && tc.id.length > 0 ? tc.id : `call-${toolCalls.length + 1}`;
      const rawArgumentsJson =
        typeof tc.function.arguments === 'string'
          ? tc.function.arguments
          : JSON.stringify(tc.function.arguments ?? {});
      toolCalls.push({ id, name, rawArgumentsJson });
    }

    if (text.length === 0 && toolCalls.length === 0 && !reasoningText) {
      return err(
        'UNSUPPORTED_FORMAT',
        'OpenAI 互換応答から本文テキスト・ツール呼び出しのいずれも抽出できませんでした。',
      );
    }

    const finishReason =
      typeof firstChoice?.finish_reason === 'string' ? firstChoice.finish_reason : undefined;
    const truncatedByTokenLimit = finishReason === 'length';
    return ok({
      text,
      toolCalls,
      ...(finishReason !== undefined ? { finishReason } : {}),
      ...(reasoningText !== undefined ? { reasoningText } : {}),
      ...(truncatedByTokenLimit ? { truncatedByTokenLimit } : {}),
      nativeToolsSupported,
    });
  };

  type FetchOutcome =
    | { readonly ok: true; readonly response: Response }
    | { readonly ok: false; readonly kind: 'aborted' | 'timeout' | 'network' };

  const executeFetchWithSignal = async (
    url: string,
    init: Omit<RequestInit, 'signal'>,
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): Promise<FetchOutcome> => {
    if (externalSignal?.aborted) {
      return { ok: false, kind: 'aborted' };
    }
    const controller = new AbortController();
    let abortedByExternal = false;
    let timedOut = false;

    const onExternalAbort = (): void => {
      abortedByExternal = true;
      controller.abort();
    };
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchFn(url, { ...init, signal: controller.signal });
      return { ok: true, response };
    } catch (error) {
      if (abortedByExternal || externalSignal?.aborted) {
        return { ok: false, kind: 'aborted' };
      }
      if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
        return { ok: false, kind: 'timeout' };
      }
      return { ok: false, kind: 'network' };
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  };

  const postChat = async (
    profile: ByoAiProfile,
    targetUrl: string,
    headers: Record<string, string>,
    body: Record<string, unknown>,
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): Promise<FetchOutcome> => {
    if (profile.transport === 'zero-log-relay') {
      const relayTimeoutMs = Math.min(RELAY_MAX_TIMEOUT_MS, Math.round(timeoutMs));
      return executeFetchWithSignal(
        relayEndpointUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetUrl, headers, body, timeoutMs: relayTimeoutMs }),
        },
        timeoutMs,
        externalSignal,
      );
    }
    return executeFetchWithSignal(
      targetUrl,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      },
      timeoutMs,
      externalSignal,
    );
  };

  const mapFetchFailure = <T>(kind: 'aborted' | 'timeout' | 'network'): Result<T> => {
    if (kind === 'aborted') {
      return err('ABORTED', 'ユーザー操作により AI リクエストを中断しました。');
    }
    if (kind === 'timeout') {
      return err('TIMEOUT', 'BYO-AI との通信がタイムアウトしました。');
    }
    return err('EXTERNAL_IO_ERROR', 'BYO-AI エンドポイントとの通信に失敗しました。');
  };

  const supportsNativeToolCalling = (provider: ByoAiProfile['provider']): boolean =>
    (BYO_AI_NATIVE_TOOL_PROVIDERS as readonly string[]).includes(provider);

  return {
    supportsNativeToolCalling,

    async complete(request: B08ByoAiCompletionRequest) {
      if (request.signal?.aborted) {
        return err('ABORTED', 'ユーザー操作により AI リクエストを中断しました。');
      }
      const { profile } = request;
      if (
        typeof request.maskedUserPrompt !== 'string' ||
        request.maskedUserPrompt.trim().length === 0
      ) {
        return err('INVALID_INPUT', 'maskedUserPrompt は空文字にできません。');
      }
      if (request.inlineImage !== undefined) {
        const imgValidation = validateInlineImage(request.inlineImage);
        if (!imgValidation.ok) {
          return imgValidation;
        }
      }

      const timeoutRes = resolveEffectiveTimeoutMs(
        profile,
        request.timeoutMs,
        depsDefaultTimeoutMs,
      );
      if (!timeoutRes.ok) {
        return timeoutRes;
      }
      const maxTokensRes = resolveEffectiveMaxTokens(profile, request.maxTokens);
      if (!maxTokensRes.ok) {
        return maxTokensRes;
      }

      const urlValidation = validateProfileBasicsAndUrl(profile);
      if (!urlValidation.ok) {
        return urlValidation;
      }

      const { headers, body } = buildProviderPayload(request, maxTokensRes.value);
      const outcome = await postChat(
        profile,
        urlValidation.value.normalizedUrl,
        headers,
        body,
        timeoutRes.value,
        request.signal,
      );
      if (!outcome.ok) {
        return mapFetchFailure(outcome.kind);
      }

      if (!outcome.response.ok) {
        return mapAiStatusError(outcome.response.status);
      }
      try {
        const rawJson: unknown = await outcome.response.json();
        return extractNormalizedText(profile.provider, rawJson);
      } catch (error) {
        if (error instanceof SyntaxError) {
          return err('UNSUPPORTED_FORMAT', 'BYO-AI 応答の JSON 解析に失敗しました。');
        }
        return err('EXTERNAL_IO_ERROR', 'BYO-AI エンドポイント応答の読み取りに失敗しました。');
      }
    },

    async completeChat(request: B08ByoAiChatRequest): Promise<Result<B08ByoAiChatResponse>> {
      if (request.signal?.aborted) {
        return err('ABORTED', 'ユーザー操作により AI リクエストを中断しました。');
      }
      const { profile, messages, tools, temperature } = request;
      if (!Array.isArray(messages) || messages.length === 0) {
        return err('INVALID_INPUT', 'messages は 1 件以上指定してください。');
      }

      const timeoutRes = resolveEffectiveTimeoutMs(
        profile,
        request.timeoutMs,
        depsDefaultTimeoutMs,
      );
      if (!timeoutRes.ok) {
        return timeoutRes;
      }
      const maxTokensRes = resolveEffectiveMaxTokens(profile, request.maxTokens);
      if (!maxTokensRes.ok) {
        return maxTokensRes;
      }

      const urlValidation = validateProfileBasicsAndUrl(profile);
      if (!urlValidation.ok) {
        return urlValidation;
      }

      let targetUrl = urlValidation.value.normalizedUrl;
      if (profile.provider === 'openai-compatible') {
        const normRes = aiConsultantToolEngine.normalizeOpenAiEndpointUrl(targetUrl);
        if (!normRes.ok) return normRes;
        targetUrl = normRes.value.chatCompletionsUrl;
      }

      const timeoutMs = timeoutRes.value;
      const sendTools = supportsNativeToolCalling(profile.provider) && !!tools && tools.length > 0;
      const payload = buildChatRequestPayload(
        profile,
        messages,
        sendTools ? tools : undefined,
        temperature,
        maxTokensRes.value,
      );

      let outcome = await postChat(
        profile,
        targetUrl,
        payload.headers,
        payload.body,
        timeoutMs,
        request.signal,
      );
      if (!outcome.ok) {
        return mapFetchFailure(outcome.kind);
      }

      let res = outcome.response;
      let nativeToolsSupported = sendTools;

      if (!res.ok && sendTools && (res.status === 400 || res.status === 422)) {
        const fallbackPayload = buildChatRequestPayload(
          profile,
          messages,
          undefined,
          temperature,
          maxTokensRes.value,
        );
        outcome = await postChat(
          profile,
          targetUrl,
          fallbackPayload.headers,
          fallbackPayload.body,
          timeoutMs,
          request.signal,
        );
        if (!outcome.ok) {
          return mapFetchFailure(outcome.kind);
        }
        res = outcome.response;
        nativeToolsSupported = false;
      }

      if (!res.ok) {
        return mapAiStatusError(res.status);
      }

      try {
        const rawJson: unknown = await res.json();
        return extractChatResponse(profile.provider, rawJson, nativeToolsSupported);
      } catch (error) {
        if (error instanceof SyntaxError) {
          return err('UNSUPPORTED_FORMAT', 'BYO-AI 応答の JSON 解析に失敗しました。');
        }
        return err('EXTERNAL_IO_ERROR', 'BYO-AI エンドポイント応答の読み取りに失敗しました。');
      }
    },

    async testConnection(
      request: ByoAiConnectionTestRequest,
    ): Promise<Result<ByoAiConnectionTestReport>> {
      if (request.signal?.aborted) {
        return err('ABORTED', 'ユーザー操作により接続テストを中断しました。');
      }
      const { profile } = request;
      const timeoutRes = resolveEffectiveTimeoutMs(
        profile,
        request.timeoutMs,
        depsDefaultTimeoutMs,
      );
      if (!timeoutRes.ok) {
        return timeoutRes;
      }
      const timeoutMs = timeoutRes.value;
      const timeoutSeconds = Math.max(1, Math.round(timeoutMs / 1000));

      const isLocal = profile.transport === 'browser-direct-local';
      const isOpenAi = profile.provider === 'openai-compatible';
      const basicValidation = validateProfileBasicsAndUrl(profile);
      if (!basicValidation.ok) {
        if (
          isLocal &&
          request.currentPageProtocol === 'https:' &&
          basicValidation.error.code === 'SSRF_BLOCKED' &&
          isPrivateLanHttpUrl(profile.endpointUrl)
        ) {
          const normalized = isOpenAi
            ? aiConsultantToolEngine.normalizeOpenAiEndpointUrl(profile.endpointUrl)
            : null;
          const normalizedBaseUrl = normalized?.ok
            ? normalized.value.normalizedBaseUrl
            : profile.endpointUrl.trim().replace(/\/+$/, '');
          return ok({
            overallStatus: 'failed',
            normalizedBaseUrl,
            ...(normalized?.ok && normalized.value.suggestedV1BaseUrl
              ? { suggestedV1BaseUrl: normalized.value.suggestedV1BaseUrl }
              : {}),
            stages: {
              urlNormalization: {
                ok: true,
                detail: `URL 正規化済: ${normalizedBaseUrl}`,
              },
              modelsProbe: {
                ok: false,
                detail: 'Mixed Content 制約のため /models 確認を中断しました。',
              },
              chatCompletionProbe: {
                ok: false,
                detail: 'HTTPS ページから HTTP の LAN 宛先への直接通信はブラウザで遮断されます。',
              },
              toolsProbe: {
                ok: true,
                detail: '接続未成立のためツール確認をスキップしました。',
              },
            },
            availableModels: [],
            configuredModelFound: null,
            latencyMs: null,
            toolsSupport: 'skipped',
            diagnostic: aiConsultantToolEngine.diagnoseConnectionFailure({
              endpointUrl: normalizedBaseUrl,
              isLocalEndpoint: true,
              currentPageProtocol: 'https:',
              networkError: true,
              timeoutSeconds,
            }),
          });
        }
        return basicValidation;
      }

      let normalizedBaseUrl = basicValidation.value.normalizedUrl;
      let modelsUrl = '';
      let chatUrl = basicValidation.value.normalizedUrl;
      let missingV1Likely = false;
      let suggestedV1BaseUrl: string | undefined;

      if (isOpenAi) {
        const normRes = aiConsultantToolEngine.normalizeOpenAiEndpointUrl(
          basicValidation.value.normalizedUrl,
        );
        if (!normRes.ok) {
          return normRes;
        }
        normalizedBaseUrl = normRes.value.normalizedBaseUrl;
        modelsUrl = normRes.value.modelsUrl;
        chatUrl = normRes.value.chatCompletionsUrl;
        missingV1Likely = normRes.value.missingV1Likely;
        suggestedV1BaseUrl = normRes.value.suggestedV1BaseUrl;
      }

      const urlNormalization: ByoAiConnectionStageResult = {
        ok: true,
        detail:
          missingV1Likely && suggestedV1BaseUrl
            ? `URL 正規化済（/v1 不足の可能性: ${suggestedV1BaseUrl}）`
            : `URL 正規化済: ${normalizedBaseUrl}`,
      };

      const availableModels: string[] = [];
      let configuredModelFound: boolean | null = null;
      let modelsProbe: ByoAiConnectionStageResult = {
        ok: true,
        detail: 'POST 専用経路のため /models 一覧取得をスキップしました。',
      };

      let earlyDiagnosticFailure: AiConnectionDiagnosticFailure | undefined;

      if (isOpenAi && profile.transport !== 'zero-log-relay') {
        const headers: Record<string, string> = {};
        if (profile.apiKey && profile.apiKey.trim().length > 0) {
          headers.Authorization = `Bearer ${profile.apiKey}`;
        }
        const modelsOutcome = await executeFetchWithSignal(
          modelsUrl,
          { method: 'GET', headers },
          timeoutMs,
          request.signal,
        );
        if (!modelsOutcome.ok) {
          if (modelsOutcome.kind === 'aborted') {
            return err('ABORTED', 'ユーザー操作により接続テストを中断しました。');
          }
          if (modelsOutcome.kind === 'timeout') {
            modelsProbe = { ok: false, detail: '/models 確認がタイムアウトしました。' };
            earlyDiagnosticFailure = { timedOut: true };
          } else {
            modelsProbe = { ok: false, detail: '/models への接続に失敗しました。' };
            earlyDiagnosticFailure = { networkError: true };
          }
        } else {
          const modelsRes = modelsOutcome.response;
          if (modelsRes.ok) {
            try {
              const json: unknown = await modelsRes.json();
              const list = isRecord(json) && Array.isArray(json.data) ? json.data : [];
              for (const entry of list) {
                if (isRecord(entry) && typeof entry.id === 'string' && entry.id.trim().length > 0) {
                  availableModels.push(entry.id.trim());
                }
              }
              configuredModelFound =
                availableModels.length > 0 ? availableModels.includes(profile.model.trim()) : null;
              modelsProbe = {
                ok: configuredModelFound !== false,
                httpStatus: modelsRes.status,
                detail:
                  configuredModelFound === false
                    ? `取得モデル ${availableModels.length} 件の中に「${profile.model}」が見つかりませんでした。`
                    : `${availableModels.length} 件のモデルを確認しました。`,
              };
            } catch {
              modelsProbe = {
                ok: false,
                detail: '/models 応答が有効な JSON ではありませんでした。',
              };
              earlyDiagnosticFailure = { invalidJson: true };
            }
          } else {
            modelsProbe = {
              ok: false,
              httpStatus: modelsRes.status,
              detail: `/models がステータス ${modelsRes.status} を返却しました。`,
            };
            earlyDiagnosticFailure = { httpStatus: modelsRes.status };
          }
        }
      }

      let chatCompletionProbe: ByoAiConnectionStageResult = {
        ok: false,
        detail: '未実行',
      };
      let latencyMs: number | null = null;
      let replyPreview: string | undefined;
      let chatDiagnosticFailure: AiConnectionDiagnosticFailure | undefined;

      const pingPayload = buildChatRequestPayload(
        profile,
        [{ role: 'user', content: '接続確認です。OK とだけ返答してください。' }],
        undefined,
        0,
        undefined,
      );
      const startMs = clockNowMs();
      const chatOutcome = await postChat(
        profile,
        chatUrl,
        pingPayload.headers,
        pingPayload.body,
        timeoutMs,
        request.signal,
      );
      if (!chatOutcome.ok) {
        if (chatOutcome.kind === 'aborted') {
          return err('ABORTED', 'ユーザー操作により接続テストを中断しました。');
        }
        if (chatOutcome.kind === 'timeout') {
          chatCompletionProbe = { ok: false, detail: 'チャット疎通がタイムアウトしました。' };
          chatDiagnosticFailure = { timedOut: true };
        } else {
          chatCompletionProbe = { ok: false, detail: 'チャット疎通に失敗しました。' };
          chatDiagnosticFailure = { networkError: true };
        }
      } else {
        const chatRes = chatOutcome.response;
        const endMs = clockNowMs();
        latencyMs = Math.max(0, endMs - startMs);
        if (chatRes.ok) {
          try {
            const json: unknown = await chatRes.json();
            const parsed = extractChatResponse(profile.provider, json, false);
            if (parsed.ok) {
              replyPreview = parsed.value.text.slice(0, 80);
              chatCompletionProbe = {
                ok: true,
                httpStatus: chatRes.status,
                detail: `応答確認 OK（${latencyMs} ms）`,
              };
            } else {
              chatCompletionProbe = {
                ok: false,
                httpStatus: chatRes.status,
                detail: parsed.error.message,
              };
              chatDiagnosticFailure = { invalidJson: true };
            }
          } catch {
            chatCompletionProbe = { ok: false, detail: '応答が有効な JSON ではありませんでした。' };
            chatDiagnosticFailure = { invalidJson: true };
          }
        } else {
          chatCompletionProbe = {
            ok: false,
            httpStatus: chatRes.status,
            detail: `チャット疎通がステータス ${chatRes.status} を返却しました。`,
          };
          chatDiagnosticFailure = { httpStatus: chatRes.status };
        }
      }

      let toolsSupport: ByoAiConnectionTestReport['toolsSupport'] = 'skipped';
      let toolsProbe: ByoAiConnectionStageResult = {
        ok: true,
        detail: 'ツール対応プローブはスキップされました。',
      };

      if (request.probeTools && isOpenAi && chatCompletionProbe.ok) {
        const probeSpec: ByoAiToolFunctionSpec = {
          name: 'case_get_summary',
          description: '接続確認用のダミーツール定義',
          parameters: { type: 'object', properties: {} },
        };
        const toolPayload = buildChatRequestPayload(
          profile,
          [{ role: 'user', content: 'ツール機能確認' }],
          [probeSpec],
          0,
          undefined,
        );
        const toolOutcome = await postChat(
          profile,
          chatUrl,
          toolPayload.headers,
          toolPayload.body,
          timeoutMs,
          request.signal,
        );
        if (!toolOutcome.ok) {
          if (toolOutcome.kind === 'aborted') {
            return err('ABORTED', 'ユーザー操作により接続テストを中断しました。');
          }
          toolsSupport = 'json-fallback-recommended';
          toolsProbe = {
            ok: true,
            detail: 'ツール確認を完了できないため構造化 JSON フォールバックを推奨します。',
          };
        } else if (toolOutcome.response.ok) {
          toolsSupport = 'native-supported';
          toolsProbe = {
            ok: true,
            httpStatus: toolOutcome.response.status,
            detail: 'ネイティブ tools（Function Calling）対応を確認しました。',
          };
        } else {
          toolsSupport = 'json-fallback-recommended';
          toolsProbe = {
            ok: true,
            httpStatus: toolOutcome.response.status,
            detail: 'ネイティブ tools 非対応のため構造化 JSON フォールバックを推奨します。',
          };
        }
      }

      const overallStatus: ByoAiConnectionTestReport['overallStatus'] = chatCompletionProbe.ok
        ? modelsProbe.ok
          ? 'ok'
          : 'partial'
        : 'failed';

      const failure = chatDiagnosticFailure ?? earlyDiagnosticFailure;
      const shouldDiagnose = overallStatus !== 'ok' || configuredModelFound === false;
      const diagnostic = shouldDiagnose
        ? aiConsultantToolEngine.diagnoseConnectionFailure({
            endpointUrl: normalizedBaseUrl,
            isLocalEndpoint: isLocal,
            timeoutSeconds,
            ...(request.currentPageProtocol
              ? { currentPageProtocol: request.currentPageProtocol }
              : {}),
            ...(failure?.httpStatus !== undefined ? { httpStatus: failure.httpStatus } : {}),
            ...(failure?.timedOut ? { timedOut: true } : {}),
            ...(failure?.networkError ? { networkError: true } : {}),
            ...(failure?.invalidJson ? { invalidJson: true } : {}),
            ...(configuredModelFound === false ? { modelNotFoundInList: true } : {}),
            missingV1Likely,
            ...(suggestedV1BaseUrl ? { suggestedV1BaseUrl } : {}),
          })
        : undefined;

      return ok({
        overallStatus,
        normalizedBaseUrl,
        ...(suggestedV1BaseUrl ? { suggestedV1BaseUrl } : {}),
        stages: {
          urlNormalization,
          modelsProbe,
          chatCompletionProbe,
          toolsProbe,
        },
        availableModels,
        configuredModelFound,
        latencyMs,
        ...(replyPreview !== undefined ? { replyPreview } : {}),
        toolsSupport,
        ...(diagnostic ? { diagnostic } : {}),
      });
    },
  };
}

interface AiConnectionDiagnosticFailure {
  readonly httpStatus?: number;
  readonly timedOut?: boolean;
  readonly networkError?: boolean;
  readonly invalidJson?: boolean;
}
