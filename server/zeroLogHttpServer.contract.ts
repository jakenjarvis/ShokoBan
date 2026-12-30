/**
 * IF契約 A-02: ZeroLogHttpServerBoundary
 * 参照IF定義書: docs/interfaces/A02-zero-log-http-server-boundary.md
 * 所属抽象層: survival-arbiter (http-server-boundary)
 */
import type { DomainError, DomainErrorCode, Result } from '../src/domain/common/contracts';

export const RELAY_DEFAULT_UPSTREAM_TIMEOUT_MS = 120_000 as const;
export const RELAY_MIN_UPSTREAM_TIMEOUT_MS = 15_000 as const;
export const RELAY_MAX_UPSTREAM_TIMEOUT_MS = 300_000 as const;

export interface AiRelayRequestPayload {
  readonly targetUrl: string;
  readonly method: 'POST';
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
  readonly timeoutMs?: number;
}

export interface AiRelayHttpResponse {
  readonly status: number;
  readonly contentType: string;
  readonly bodyText: string;
}

export interface ZeroLogRelayOptions {
  readonly maxBodyBytes: number;
  readonly upstreamTimeoutMs: number;
}

export interface RelayOriginPolicyInput {
  readonly originHeader: string | undefined;
  readonly hostHeader: string | undefined;
  readonly allowedOrigins: readonly string[];
}

export type RelayOriginDecision =
  | { readonly allowed: true; readonly allowOriginHeader: string | null }
  | { readonly allowed: false; readonly error: DomainError };

export type UpstreamFetchPort = (url: string, init: RequestInit) => Promise<Response>;

export interface ZeroLogHttpServerBoundary {
  parseAllowedOrigins(rawEnvValue: string | undefined): readonly string[];
  evaluateRelayOrigin(input: RelayOriginPolicyInput): RelayOriginDecision;
  resolveRelayTimeoutMs(requestedTimeoutMs: unknown, fallbackTimeoutMs?: number): Result<number>;
  mapErrorCodeToHttpStatus(code: DomainErrorCode): number;
  handleAiRelay(
    payload: AiRelayRequestPayload,
    options: ZeroLogRelayOptions,
  ): Promise<Result<AiRelayHttpResponse>>;
}
