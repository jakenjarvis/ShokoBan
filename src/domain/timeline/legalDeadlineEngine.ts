/**
 * 実装 D-16: LegalDeadlineEngine
 * 参照IF定義書: docs/interfaces/D16-legal-deadline-engine.md
 * 所属抽象層: pure-logic-boundary (domain-timeline)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import {
  CANONICAL_LEGAL_DEADLINE_CATEGORIES,
  type CanonicalLegalDeadlineCategory,
  type DeadlineUrgency,
  type EvaluatedDeadline,
  type LegalDeadlineCategory,
  type LegalDeadlineEngine,
  type LegalDeadlineRecord,
} from './legalDeadlineEngine.contract';

const YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
const MAX_STATUTE_YEARS = 100;

const VALID_DEADLINE_CATEGORIES: ReadonlySet<LegalDeadlineCategory> = new Set([
  'unset',
  'statute-of-limitations',
  'exclusion-period',
  'appeal',
  'submission',
  'submission-due',
  'court-date',
  'court-hearing',
  'notice-response',
  'cooling-off',
  'contract-cancellation',
  'payment-due',
  'other',
]);

const CANONICAL_DEADLINE_SET: ReadonlySet<string> = new Set(
  CANONICAL_LEGAL_DEADLINE_CATEGORIES.map((entry) => entry.value),
);

const LEGACY_DEADLINE_ALIAS_MAP: Readonly<Record<string, CanonicalLegalDeadlineCategory>> = {
  'submission-due': 'submission',
  'court-hearing': 'court-date',
};

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

interface ParsedYmd {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly utcMs: number;
}

function parseStrictYmd(ymd: string): ParsedYmd | null {
  const match = YMD_PATTERN.exec(ymd);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const utcMs = Date.UTC(year, month - 1, day);
  const probe = new Date(utcMs);
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, utcMs };
}

function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function classifyUrgency(remainingDays: number): DeadlineUrgency {
  if (remainingDays < 0) return 'overdue';
  if (remainingDays <= 7) return 'critical-7d';
  if (remainingDays <= 30) return 'warning-30d';
  if (remainingDays <= 90) return 'upcoming-90d';
  return 'normal';
}

function buildDisclaimerNote(category: LegalDeadlineRecord['category']): string {
  if (category === 'statute-of-limitations') {
    return '消滅時効の起算点・完成猶予・更新事由および正確な満了日の最終判断は、必ず弁護士または裁判所へご確認ください。';
  }
  return '本カウントダウンは一般的な目安表示です。休庁日補正や手続上の厳密な期限は裁判所または弁護士へご確認ください。';
}

export const legalDeadlineEngine: LegalDeadlineEngine = {
  evaluateDeadlines(deadlines, asOfDateYmd): Result<readonly EvaluatedDeadline[]> {
    const asOf = parseStrictYmd(asOfDateYmd);
    if (!asOf) {
      return err(
        'INVALID_INPUT',
        '評価基準日 (asOfDateYmd) が実在する YYYY-MM-DD 形式ではありません。',
      );
    }

    const evaluated: EvaluatedDeadline[] = [];
    for (const record of deadlines) {
      if (!VALID_DEADLINE_CATEGORIES.has(record.category)) {
        return err(
          'INVALID_INPUT',
          `期限 ${record.deadlineId} の種別 (${String(record.category)}) が不正です。`,
        );
      }
      const due = parseStrictYmd(record.dueDateYmd);
      if (!due) {
        return err(
          'INVALID_INPUT',
          `期限 ${record.deadlineId} の満了日 (${record.dueDateYmd}) が実在する暦日ではありません。`,
        );
      }

      const remainingDays = Math.round((due.utcMs - asOf.utcMs) / MS_PER_DAY);
      evaluated.push({
        deadlineId: record.deadlineId,
        dueDateYmd: record.dueDateYmd,
        remainingDays,
        urgency: classifyUrgency(remainingDays),
        disclaimerNote: buildDisclaimerNote(record.category),
      });
    }

    evaluated.sort((left, right) => {
      if (left.remainingDays !== right.remainingDays) {
        return left.remainingDays - right.remainingDays;
      }
      return left.deadlineId.localeCompare(right.deadlineId);
    });

    return ok(evaluated);
  },

  computeDueDateByYears(triggerDateYmd, years): Result<string> {
    const trigger = parseStrictYmd(triggerDateYmd);
    if (!trigger) {
      return err(
        'INVALID_INPUT',
        '起算日 (triggerDateYmd) が実在する YYYY-MM-DD 形式ではありません。',
      );
    }
    if (!Number.isInteger(years) || years < 1 || years > MAX_STATUTE_YEARS) {
      return err(
        'INVALID_INPUT',
        `加算年数は 1〜${MAX_STATUTE_YEARS} の整数である必要があります。`,
      );
    }

    const targetYear = trigger.year + years;
    const clampedDay = Math.min(trigger.day, daysInCalendarMonth(targetYear, trigger.month));
    const y = String(targetYear).padStart(4, '0');
    const m = String(trigger.month).padStart(2, '0');
    const d = String(clampedDay).padStart(2, '0');
    return ok(`${y}-${m}-${d}`);
  },

  normalizeCategory(raw: string): CanonicalLegalDeadlineCategory {
    if (typeof raw !== 'string') return 'other';
    const trimmed = raw.trim();
    if (CANONICAL_DEADLINE_SET.has(trimmed)) {
      return trimmed as CanonicalLegalDeadlineCategory;
    }
    if (Object.hasOwn(LEGACY_DEADLINE_ALIAS_MAP, trimmed)) {
      return LEGACY_DEADLINE_ALIAS_MAP[trimmed];
    }
    return 'other';
  },

  isCanonicalCategory(raw: string): raw is CanonicalLegalDeadlineCategory {
    return typeof raw === 'string' && CANONICAL_DEADLINE_SET.has(raw);
  },
};
