/**
 * S-03: ProgressMaskingPolicy（正規 D-20 LiveLeakGuardPolicy 直結版）
 * 参照IF定義書: docs/interfaces/S03-progress-masking-policy.md
 * 所属抽象層: pure-logic-boundary (Domain Service)
 */
import type { PseudonymRule } from '../../domain/contracts';
import { liveLeakGuardPolicy } from '../../domain/privacy/liveLeakGuardPolicy';
import type { PseudonymRule as CanonicalPseudonymRule } from '../../domain/privacy/pseudonymMappingEngine.contract';
import type { BackgroundTaskProgress } from '../contracts';
import type { ProgressMaskingPolicyContract } from './progressMaskingPolicy.contract';

function toCanonicalRules(rules: readonly PseudonymRule[]): readonly CanonicalPseudonymRule[] {
  return rules.map((r) => ({
    id: r.id,
    sourceText: r.realValue,
    replacementText: r.aliasValue,
    category: r.category === 'bank' ? 'bank-account' : 'other',
    scope: r.scope,
  }));
}

const PROTECTED_FILENAME_TOKEN_RE =
  /[^\s/\\]+\.(pdf|png|jpe?g|webp|gif|bmp|tiff?|heic|docx?|xlsx?|pptx?|csv|txt|zip|mp3|wav|m4a|mp4|mov)/gi;

export const progressMaskingPolicy: ProgressMaskingPolicyContract = {
  sanitizeTaskLabel(
    task: BackgroundTaskProgress,
    pseudonymMode: boolean,
    mergedRules: readonly PseudonymRule[],
  ): string {
    if (!pseudonymMode) {
      return task.rawLabel;
    }
    const filenameMasked = task.rawLabel.replace(
      PROTECTED_FILENAME_TOKEN_RE,
      (_match, ext: string) => `保護対象ファイル.${ext}`,
    );
    const sanitized = liveLeakGuardPolicy.sanitizeOperationalText(
      filenameMasked,
      toCanonicalRules(mergedRules),
    );
    return sanitized.ok ? sanitized.value : filenameMasked;
  },
};
