/**
 * 実装 D-20: LiveLeakGuardPolicy
 * 参照IF定義書: docs/interfaces/D20-live-leak-guard-policy.md
 * 所属抽象層: pure-logic-boundary (domain-privacy)
 */
import type { Result } from '../common/contracts';
import type {
  LiveLeakGuardPolicy,
  ThumbnailShieldDecision,
  UrlLeakAuditResult,
} from './liveLeakGuardPolicy.contract';
import { pseudonymMappingEngine } from './pseudonymMappingEngine';

const NEUTRAL_DOCUMENT_TITLE = '証拠番（ShokoBan）— 仮名表示保護中';

const RESIDUAL_MASK_PATTERNS: readonly RegExp[] = [
  /(?<!\d)(?:0\d{1,4}-\d{1,4}-\d{3,4}|0[789]0\d{8})(?!\d)/g,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /(?:〒\s*)?\d{3}-\d{4}(?!\d)/g,
  /(?:普通|当座|貯蓄)\s*[0-9]{6,8}(?!\d)/g,
  /(?<!\d)(?:\d{4}-\d{4}-\d{4}|\d{12})(?!\d)/g,
];

function safeDecodePercentSequences(raw: string): string {
  return raw.replace(/(?:%[0-9A-Fa-f]{2})+/g, (segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
}

function collectDecodedVariants(urlOrPath: string): readonly string[] {
  const variants = new Set<string>([urlOrPath.normalize('NFKC').toLowerCase()]);
  let current = urlOrPath;

  for (let round = 0; round < 3; round += 1) {
    const decoded = safeDecodePercentSequences(current);
    if (decoded === current) {
      break;
    }
    variants.add(decoded.normalize('NFKC').toLowerCase());
    current = decoded;
  }

  return [...variants];
}

export const liveLeakGuardPolicy: LiveLeakGuardPolicy = {
  resolveNeutralDocumentTitle(): string {
    return NEUTRAL_DOCUMENT_TITLE;
  },

  sanitizeOperationalText(rawText, mergedRules): Result<string> {
    const applied = pseudonymMappingEngine.applyPseudonyms(rawText, mergedRules);
    if (!applied.ok) {
      return applied;
    }

    let sanitized = applied.value.outputText;
    for (const pattern of RESIDUAL_MASK_PATTERNS) {
      sanitized = sanitized.replace(pattern, '[伏字]');
    }

    return { ok: true, value: sanitized };
  },

  evaluateThumbnailShield(input): ThumbnailShieldDecision {
    const normalizedMime = input.mimeType.trim().toLowerCase();
    const isVisualEvidence =
      normalizedMime.startsWith('image/') || normalizedMime === 'application/pdf';

    if (isVisualEvidence && !input.hasBurnedInRedactionPreview) {
      return {
        mustBlur: true,
        reason: '未黒塗りの画像・PDFサムネイルのため、実名漏洩防止のぼかしを適用しています。',
      };
    }

    return {
      mustBlur: false,
      reason: null,
    };
  },

  auditUrlForLeak(urlOrPath, sensitiveTerms): UrlLeakAuditResult {
    const variants = collectDecodedVariants(urlOrPath);
    const leakedSet = new Set<string>();

    for (const rawTerm of sensitiveTerms) {
      const trimmed = rawTerm.trim();
      if (trimmed.length === 0) {
        continue;
      }
      const normalizedTerm = trimmed.normalize('NFKC').toLowerCase();
      if (variants.some((variant) => variant.includes(normalizedTerm))) {
        leakedSet.add(trimmed);
      }
    }

    const leakedTerms = [...leakedSet];
    return {
      safe: leakedTerms.length === 0,
      leakedTerms,
    };
  },
};
