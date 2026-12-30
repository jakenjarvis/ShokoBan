/**
 * Phase 4 (Red) テスト: D-16 LegalDeadlineEngine
 * SSOT: docs/interfaces/D16-legal-deadline-engine.md
 * テスト設計: docs/test-designs/batch3-finance-timeline-graph-privacy.md (D16-C01..C02, D16-F01)
 */
import { describe, expect, it } from 'vitest';
import { legalDeadlineEngine } from '../legalDeadlineEngine';
import {
  CANONICAL_LEGAL_DEADLINE_CATEGORIES,
  type DeadlineUrgency,
  type LegalDeadlineRecord,
} from '../legalDeadlineEngine.contract';

describe('D-16: LegalDeadlineEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it.each<[string, number, DeadlineUrgency]>([
      ['2026-03-31', -1, 'overdue'],
      ['2026-04-01', 0, 'critical-7d'],
      ['2026-04-08', 7, 'critical-7d'],
      ['2026-04-09', 8, 'warning-30d'],
      ['2026-05-01', 30, 'warning-30d'],
      ['2026-05-02', 31, 'upcoming-90d'],
      ['2026-06-30', 90, 'upcoming-90d'],
      ['2026-07-01', 91, 'normal'],
    ])(
      '[Confirmation] D16-C01: evaluateDeadlines は満了日 %s (残%i日) を %s へ正確に分類し免責注記を付与する',
      (dueDateYmd, expectedDays, expectedUrgency) => {
        // Arrange
        const record: LegalDeadlineRecord = {
          deadlineId: 'DDL-20260401-001',
          title: '消滅時効確認期限',
          category: 'statute-of-limitations',
          dueDateYmd,
          completed: false,
        };

        // Act
        const result = legalDeadlineEngine.evaluateDeadlines([record], '2026-04-01');

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toHaveLength(1);
          expect(result.value[0]?.remainingDays).toBe(expectedDays);
          expect(result.value[0]?.urgency).toBe(expectedUrgency);
          expect(result.value[0]?.disclaimerNote.length).toBeGreaterThan(0);
        }
      },
    );

    it('[Confirmation] D16-C02: computeDueDateByYears は 2024-02-29 起算×5年を 2029-02-28 へ正確にクランプ算出する', () => {
      // Act
      const result = legalDeadlineEngine.computeDueDateByYears('2024-02-29', 5);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toBe('2029-02-28');
      }
    });
  });

  describe('[Falsification] 破壊的テスト・不正暦日・非整数年数', () => {
    it.each<[string, number]>([
      ['2026-02-30', 5],
      ['2026-04-01', 0],
      ['2026-04-01', -1],
      ['2026-04-01', 1.5],
    ])(
      '[Falsification #2/#3] D16-F01: 不正入力 (date=%s, years=%s) は INVALID_INPUT を返す',
      (dateYmd, years) => {
        // Act
        const result = legalDeadlineEngine.computeDueDateByYears(dateYmd, years);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );
  });

  describe('[v1.6] 拡充13種 LegalDeadlineCategory（unset/court-hearing/cooling-off等含む）契約', () => {
    const allCategories: readonly LegalDeadlineRecord['category'][] = [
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
    ];

    it.each(allCategories)(
      '[Confirmation] D16-C04: evaluateDeadlines は期限カテゴリ %s を受理し残日数と免責注記を算出する',
      (category) => {
        // Arrange
        const record: LegalDeadlineRecord = {
          deadlineId: 'DDL-20260401-001',
          title: `期限テスト(${category})`,
          category,
          dueDateYmd: '2026-04-10',
          completed: false,
        };

        // Act
        const result = legalDeadlineEngine.evaluateDeadlines([record], '2026-04-01');

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value[0]?.remainingDays).toBe(9);
          expect(result.value[0]?.urgency).toBe('warning-30d');
          expect(result.value[0]?.disclaimerNote.length).toBeGreaterThan(0);
        }
      },
    );

    it('[Falsification #3] D16-F04: 規定外の期限カテゴリ文字列は INVALID_INPUT で拒否する', () => {
      // Arrange
      const record: LegalDeadlineRecord = {
        deadlineId: 'DDL-20260401-001',
        title: '不正カテゴリ期限',
        category: 'invalid-category' as unknown as LegalDeadlineRecord['category'],
        dueDateYmd: '2026-04-10',
        completed: false,
      };

      // Act
      const result = legalDeadlineEngine.evaluateDeadlines([record], '2026-04-01');

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_INPUT');
      }
    });
  });

  describe('[v1.9] REQ-144 期限分類正規11種＆旧互換2エイリアス', () => {
    it('[Confirmation] D16-C05: 正規11分類が重複なく揃い旧互換2エイリアスを正規化する', () => {
      expect(CANONICAL_LEGAL_DEADLINE_CATEGORIES).toHaveLength(11);
      const values = CANONICAL_LEGAL_DEADLINE_CATEGORIES.map((c) => c.value);
      expect(new Set(values).size).toBe(11);
      expect(values).toContain('unset');
      expect(values).toContain('other');

      expect(legalDeadlineEngine.normalizeCategory('submission-due')).toBe('submission');
      expect(legalDeadlineEngine.normalizeCategory('court-hearing')).toBe('court-date');
      expect(legalDeadlineEngine.isCanonicalCategory('submission')).toBe(true);
      expect(legalDeadlineEngine.isCanonicalCategory('submission-due')).toBe(false);
    });

    it('[Falsification] D16-F05: 空文字・未知値は例外を投げず安全に other へ正規化される', () => {
      expect(legalDeadlineEngine.normalizeCategory('')).toBe('other');
      expect(legalDeadlineEngine.normalizeCategory('unknown-deadline-kind')).toBe('other');
    });
  });
});
