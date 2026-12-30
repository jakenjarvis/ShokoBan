/**
 * IF契約 D-16: LegalDeadlineEngine (Rev.3)
 * 参照IF定義書: docs/interfaces/D16-legal-deadline-engine.md
 * 所属抽象層: pure-logic-boundary (domain-timeline)
 * Rev.3 (REQ-144, REQ-155): 正規11種カテゴリカタログ・旧互換エイリアス正規化関数を単一正本として公開。
 */
import type { Result } from '../common/contracts';

export type DeadlineUrgency = 'overdue' | 'critical-7d' | 'warning-30d' | 'upcoming-90d' | 'normal';

export type CanonicalLegalDeadlineCategory =
  | 'unset'
  | 'statute-of-limitations'
  | 'exclusion-period'
  | 'appeal'
  | 'submission'
  | 'court-date'
  | 'notice-response'
  | 'cooling-off'
  | 'contract-cancellation'
  | 'payment-due'
  | 'other';

export type LegacyLegalDeadlineCategoryAlias = 'submission-due' | 'court-hearing';

export type LegalDeadlineCategory =
  | CanonicalLegalDeadlineCategory
  | LegacyLegalDeadlineCategoryAlias;

export interface LegalDeadlineCategoryCatalogEntry {
  readonly value: CanonicalLegalDeadlineCategory;
  readonly label: string;
}

export const CANONICAL_LEGAL_DEADLINE_CATEGORIES: readonly LegalDeadlineCategoryCatalogEntry[] = [
  { value: 'unset', label: '未設定' },
  { value: 'statute-of-limitations', label: '消滅時効' },
  { value: 'exclusion-period', label: '除斥期間' },
  { value: 'appeal', label: '不服申立・控訴・異議期限' },
  { value: 'submission', label: '書面・証拠提出期限' },
  { value: 'court-date', label: '口頭弁論・調停期日' },
  { value: 'notice-response', label: '回答・催告期限' },
  { value: 'cooling-off', label: 'クーリングオフ期限' },
  { value: 'contract-cancellation', label: '契約解除・更新拒絶通知期限' },
  { value: 'payment-due', label: '支払・履行期限' },
  { value: 'other', label: 'その他' },
] as const;

export interface LegalDeadlineRecord {
  readonly deadlineId: string;
  readonly title: string;
  readonly description?: string;
  readonly category: LegalDeadlineCategory;
  readonly dueDateYmd: string;
  readonly triggerEntityId?: string;
  readonly basisLawId?: string;
  readonly involvedActorIds?: readonly string[];
  readonly completed: boolean;
}

export interface EvaluatedDeadline {
  readonly deadlineId: string;
  readonly dueDateYmd: string;
  readonly remainingDays: number;
  readonly urgency: DeadlineUrgency;
  readonly disclaimerNote: string;
}

export interface LegalDeadlineEngine {
  evaluateDeadlines(
    deadlines: readonly LegalDeadlineRecord[],
    asOfDateYmd: string,
  ): Result<readonly EvaluatedDeadline[]>;
  computeDueDateByYears(triggerDateYmd: string, years: number): Result<string>;
  normalizeCategory(raw: string): CanonicalLegalDeadlineCategory;
  isCanonicalCategory(raw: string): raw is CanonicalLegalDeadlineCategory;
}
