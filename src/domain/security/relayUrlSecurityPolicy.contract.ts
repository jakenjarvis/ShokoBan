/**
 * IF契約 D-31: RelayUrlSecurityPolicy
 * 参照IF定義書: docs/interfaces/D31-relay-url-security-policy.md
 * 所属抽象層: pure-logic-boundary (domain-security)
 */
import type { Result } from '../common/contracts';

export interface ValidatedEndpointUrl {
  readonly normalizedUrl: string;
  readonly hostname: string;
  readonly port: string;
  readonly isLocalLoopback: boolean;
}

export interface RelayUrlSecurityPolicy {
  validateRelayTargetUrl(rawUrl: string): Result<ValidatedEndpointUrl>;
  validateBrowserDirectLocalLlmUrl(rawUrl: string): Result<ValidatedEndpointUrl>;
}
