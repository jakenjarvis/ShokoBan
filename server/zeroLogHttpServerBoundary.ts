/**
 * 実装 A-02: ZeroLogHttpServerBoundary
 * 参照IF定義書: docs/interfaces/A02-zero-log-http-server-boundary.md
 * 所属抽象層: survival-arbiter (http-server-boundary)
 */
import type { DomainErrorCode, Result } from '../src/domain/common/contracts';
import { relayUrlSecurityPolicy } from '../src/domain/security/relayUrlSecurityPolicy';
import {
  type AiRelayHttpResponse,
  type AiRelayRequestPayload,
  RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS,
  RELAY_MAX_UPSTREAM_TIMEOUT_MS,
  RELAY_MIN_UPSTREAM_TIMEOUT_MS,
  type RelayOriginDecision,
  type RelayOriginPolicyInput,
  type UpstreamFetchPort,
  type ZeroLogHttpServerBoundary,
  type ZeroLogRelayOptions,
} from './zeroLogHttpServer.contract';

const ALLOWED_FORWARD_HEADERS = new Set([
  'authorization',
  'x-api-key',
  'anthropic-version',
  'content-type',
  'accept',
  'x-goog-api-key',
  'openai-organization',
  'openai-project',
]);

const CRLF_RE = /[\r\n]/;

function sanitizeForwardHeaders(
  rawHeaders: Readonly<Record<string, string>>,
): Record<string, string> {
  const sanitized: Record<string, string> = {};
  if (!rawHeaders || typeof rawHeaders !== 'object') {
    sanitized['content-type'] = 'application/json';
    return sanitized;
  }

  for (const [key, value] of Object.entries(rawHeaders)) {
    const lowerKey = key.trim().toLowerCase();
    if (!ALLOWED_FORWARD_HEADERS.has(lowerKey)) {
      continue;
    }
    if (typeof value !== 'string' || CRLF_RE.test(value)) {
      continue;
    }
    sanitized[lowerKey] = value;
  }

  if (!sanitized['content-type']) {
    sanitized['content-type'] = 'application/json';
  }
  return sanitized;
}

function parseHttpOrigin(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface ZeroLogHttpServerBoundaryDeps {
  readonly upstreamFetch?: UpstreamFetchPort;
}

export function createZeroLogHttpServerBoundary(
  deps: ZeroLogHttpServerBoundaryDeps = {},
): ZeroLogHttpServerBoundary {
  const upstreamFetch: UpstreamFetchPort = deps.upstreamFetch ?? ((url, init) => fetch(url, init));

  const resolveRelayTimeoutMs = (
    requestedTimeoutMs: unknown,
    fallbackTimeoutMs?: number,
  ): Result<number> => {
    if (
      fallbackTimeoutMs !== undefined &&
      (typeof fallbackTimeoutMs !== 'number' ||
        !Number.isInteger(fallbackTimeoutMs) ||
        fallbackTimeoutMs <= 0)
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'fallbackTimeoutMs',
          message: '既定の上流タイムアウト値が不正です。',
        },
      };
    }

    if (requestedTimeoutMs === undefined || requestedTimeoutMs === null) {
      const base = fallbackTimeoutMs ?? RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS;
      const clamped = Math.min(
        RELAY_MAX_UPSTREAM_TIMEOUT_MS,
        Math.max(RELAY_MIN_UPSTREAM_TIMEOUT_MS, base),
      );
      return { ok: true, value: clamped };
    }

    if (
      typeof requestedTimeoutMs !== 'number' ||
      !Number.isInteger(requestedTimeoutMs) ||
      requestedTimeoutMs <= 0
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'timeoutMs',
          message: '中継タイムアウト値 timeoutMs は正の整数（ミリ秒）で指定してください。',
        },
      };
    }

    const clamped = Math.min(
      RELAY_MAX_UPSTREAM_TIMEOUT_MS,
      Math.max(RELAY_MIN_UPSTREAM_TIMEOUT_MS, requestedTimeoutMs),
    );
    return { ok: true, value: clamped };
  };

  return {
    parseAllowedOrigins(rawEnvValue: string | undefined): readonly string[] {
      if (!rawEnvValue || rawEnvValue.trim().length === 0) {
        return [];
      }
      const uniqueOrigins = new Set<string>();
      for (const token of rawEnvValue.split(',')) {
        const trimmed = token.trim();
        if (trimmed.length === 0) {
          continue;
        }
        const parsed = parseHttpOrigin(trimmed);
        if (parsed) {
          uniqueOrigins.add(parsed.origin);
        }
      }
      return Array.from(uniqueOrigins);
    },

    evaluateRelayOrigin(input: RelayOriginPolicyInput): RelayOriginDecision {
      if (!input.originHeader || input.originHeader.trim().length === 0) {
        return { allowed: true, allowOriginHeader: null };
      }

      const parsedOrigin = parseHttpOrigin(input.originHeader.trim());
      if (!parsedOrigin) {
        return {
          allowed: false,
          error: {
            code: 'AUTHORIZATION_DENIED',
            message: '許可されていないオリジン形式からのリクエストです。',
          },
        };
      }

      const normalizedHost = input.hostHeader?.trim().toLowerCase();
      if (normalizedHost && parsedOrigin.host.toLowerCase() === normalizedHost) {
        return { allowed: true, allowOriginHeader: parsedOrigin.origin };
      }

      if (input.allowedOrigins.includes(parsedOrigin.origin)) {
        return { allowed: true, allowOriginHeader: parsedOrigin.origin };
      }

      return {
        allowed: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: '許可されていないオリジンからのリクエストです。',
        },
      };
    },

    resolveRelayTimeoutMs,

    mapErrorCodeToHttpStatus(code: DomainErrorCode): number {
      switch (code) {
        case 'INVALID_INPUT':
          return 400;
        case 'AUTHORIZATION_DENIED':
        case 'SSRF_BLOCKED':
          return 403;
        case 'NOT_FOUND':
          return 404;
        case 'CONFLICT':
          return 409;
        case 'SIZE_LIMIT_EXCEEDED':
          return 413;
        case 'ABORTED':
          return 499;
        case 'TIMEOUT':
          return 504;
        default:
          return 502;
      }
    },

    async handleAiRelay(
      payload: AiRelayRequestPayload,
      options: ZeroLogRelayOptions,
    ): Promise<Result<AiRelayHttpResponse>> {
      if (
        !options ||
        !Number.isInteger(options.maxBodyBytes) ||
        options.maxBodyBytes <= 0 ||
        !Number.isInteger(options.upstreamTimeoutMs) ||
        options.upstreamTimeoutMs <= 0
      ) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '中継オプション設定が不正です。' },
        };
      }

      if (
        !payload ||
        typeof payload !== 'object' ||
        payload.method !== 'POST' ||
        typeof payload.targetUrl !== 'string' ||
        payload.targetUrl.trim().length === 0
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'AI中継リクエストのメソッドまたは転送先URLが不正です。',
          },
        };
      }

      let effectiveTimeoutMs = options.upstreamTimeoutMs;
      if (payload.timeoutMs !== undefined) {
        const resolvedTimeout = resolveRelayTimeoutMs(payload.timeoutMs, options.upstreamTimeoutMs);
        if (!resolvedTimeout.ok) {
          return resolvedTimeout;
        }
        effectiveTimeoutMs = resolvedTimeout.value;
      }

      const urlValidation = relayUrlSecurityPolicy.validateRelayTargetUrl(payload.targetUrl);
      if (!urlValidation.ok) {
        return urlValidation;
      }

      let serializedBody: string;
      try {
        const json = JSON.stringify(payload.body);
        if (typeof json !== 'string') {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: 'リクエスト本文がJSONシリアライズできません。',
            },
          };
        }
        serializedBody = json;
      } catch {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'リクエスト本文のJSON形式が不正です。' },
        };
      }

      const requestByteLength = new TextEncoder().encode(serializedBody).byteLength;
      if (requestByteLength > options.maxBodyBytes) {
        return {
          ok: false,
          error: {
            code: 'SIZE_LIMIT_EXCEEDED',
            message: 'リクエスト本文が許可サイズ上限を超過しています。',
          },
        };
      }

      const headers = sanitizeForwardHeaders(payload.headers);
      const controller = new AbortController();
      let didTimeout = false;
      const timeoutHandle = setTimeout(() => {
        didTimeout = true;
        controller.abort();
      }, effectiveTimeoutMs);

      try {
        const response = await upstreamFetch(urlValidation.value.normalizedUrl, {
          method: 'POST',
          headers,
          body: serializedBody,
          redirect: 'manual',
          signal: controller.signal,
        });

        const declaredLength = response.headers.get('content-length');
        if (declaredLength !== null) {
          const parsedLength = Number(declaredLength);
          if (Number.isFinite(parsedLength) && parsedLength > options.maxBodyBytes) {
            return {
              ok: false,
              error: {
                code: 'SIZE_LIMIT_EXCEEDED',
                message: '上流応答のサイズが許可上限を超過しています。',
              },
            };
          }
        }

        const responseBuffer = await response.arrayBuffer();
        if (responseBuffer.byteLength > options.maxBodyBytes) {
          return {
            ok: false,
            error: {
              code: 'SIZE_LIMIT_EXCEEDED',
              message: '上流応答本文が許可サイズ上限を超過しています。',
            },
          };
        }

        const bodyText = new TextDecoder().decode(responseBuffer);
        return {
          ok: true,
          value: {
            status: response.status,
            contentType: response.headers.get('content-type') ?? 'application/octet-stream',
            bodyText,
          },
        };
      } catch (err) {
        const isAbort =
          didTimeout ||
          (typeof err === 'object' &&
            err !== null &&
            'name' in err &&
            (err as { readonly name?: unknown }).name === 'AbortError');
        if (isAbort) {
          return {
            ok: false,
            error: {
              code: 'TIMEOUT',
              message: '上流AIサーバーからの応答がタイムアウトしました。',
              retryable: true,
            },
          };
        }
        return {
          ok: false,
          error: {
            code: 'EXTERNAL_IO_ERROR',
            message: '上流AIサーバーとの通信に失敗しました。',
            retryable: true,
          },
        };
      } finally {
        clearTimeout(timeoutHandle);
      }
    },
  };
}
