/**
 * IF契約 S-03: ProgressMaskingPolicy
 * 参照IF定義書: docs/interfaces/S03-progress-masking-policy.md
 * 所属抽象層: pure-logic-boundary (Domain Service)
 */
import type { PseudonymRule } from '../../domain/contracts';
import type { BackgroundTaskProgress } from '../contracts';

export interface ProgressMaskingPolicyContract {
  sanitizeTaskLabel(
    task: BackgroundTaskProgress,
    pseudonymMode: boolean,
    mergedRules: readonly PseudonymRule[],
  ): string;
}
