/**
 * IF契約 D-20: LiveLeakGuardPolicy
 * 参照IF定義書: docs/interfaces/D20-live-leak-guard-policy.md
 * 所属抽象層: pure-logic-boundary (domain-privacy)
 */
import type { Result } from '../common/contracts';
import type { PseudonymRule } from './pseudonymMappingEngine.contract';

export interface ThumbnailShieldDecision {
  readonly mustBlur: boolean;
  readonly reason: string | null;
}

export interface UrlLeakAuditResult {
  readonly safe: boolean;
  readonly leakedTerms: readonly string[];
}

export interface LiveLeakGuardPolicy {
  resolveNeutralDocumentTitle(): string;
  sanitizeOperationalText(rawText: string, mergedRules: readonly PseudonymRule[]): Result<string>;
  evaluateThumbnailShield(input: {
    readonly mimeType: string;
    readonly hasBurnedInRedactionPreview: boolean;
  }): ThumbnailShieldDecision;
  auditUrlForLeak(urlOrPath: string, sensitiveTerms: readonly string[]): UrlLeakAuditResult;
}
