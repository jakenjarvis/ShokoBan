/**
 * Phase 4 (Red) テスト: D-14 MultiScaleTimelineEngine
 * SSOT: docs/interfaces/D14-multi-scale-timeline-engine.md
 * テスト設計: docs/test-designs/batch3-finance-timeline-graph-privacy.md (D14-C01..C04, D14-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import type { TemporalExpression } from '../../common/contracts';
import { multiScaleTimelineEngine } from '../multiScaleTimelineEngine';
import {
  TEMPORAL_SYNC_EDGE_KINDS,
  type TimelineProjectionItem,
} from '../multiScaleTimelineEngine.contract';

describe('D-14: MultiScaleTimelineEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D14-C01: projectUnifiedTimeline は 6 段階精度混在と時期不明アイテムを決定論的に時系列投影する', () => {
      // Arrange
      const items: readonly TimelineProjectionItem[] = [
        {
          id: 'EVT-20260401-0001',
          entityKind: 'event',
          occurredAt: '2026-04-01T10:30:05Z',
          precision: 'second',
          recordedAtIso: '2026-04-02T00:00:00Z',
          lexoRank: 'n',
          title: '口頭合意',
        },
        {
          id: 'EVT-20240101-0001',
          entityKind: 'event',
          occurredAt: '2024',
          precision: 'year',
          recordedAtIso: '2026-04-02T00:00:00Z',
          lexoRank: 'b',
          title: '2024年の契約検討',
        },
        {
          id: 'EVT-20260401-0002',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2026-04-02T00:00:00Z',
          lexoRank: 'h',
          title: '時期不明のメモ',
        },
        {
          id: 'EVT-20250601-0001',
          entityKind: 'event',
          occurredAt: '2025-06',
          precision: 'month',
          recordedAtIso: '2026-04-02T00:00:00Z',
          lexoRank: 'f',
          title: '2025年6月の打合せ',
        },
      ];

      // Act
      const result = multiScaleTimelineEngine.projectUnifiedTimeline(items);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(4);
        expect(result.value.map((item: TimelineProjectionItem) => item.id)).toEqual([
          'EVT-20240101-0001',
          'EVT-20250601-0001',
          'EVT-20260401-0002',
          'EVT-20260401-0001',
        ]);
        expect(result.value[0]?.recordedAtIso).toBe('2026-04-02T00:00:00Z');
      }
    });

    it('[Confirmation] D14-C02: generateMidpointLexoRank は 20 回連続挿入でも厳密に prev < mid < next を満たす', () => {
      // Act
      const initial = multiScaleTimelineEngine.generateMidpointLexoRank(null, null);
      const afterA = multiScaleTimelineEngine.generateMidpointLexoRank('a', null);
      const beforeM = multiScaleTimelineEngine.generateMidpointLexoRank(null, 'm');

      expect(initial.ok && afterA.ok && beforeM.ok).toBe(true);
      if (afterA.ok && beforeM.ok) {
        expect('a' < afterA.value).toBe(true);
        expect(beforeM.value < 'm').toBe(true);
      }

      let left = 'a';
      const right = 'b';
      for (let step = 0; step < 20; step += 1) {
        const midRes = multiScaleTimelineEngine.generateMidpointLexoRank(left, right);
        expect(midRes.ok).toBe(true);
        if (!midRes.ok) return;
        expect(left < midRes.value).toBe(true);
        expect(midRes.value < right).toBe(true);
        left = midRes.value;
      }
    });

    it('[Confirmation] D14-C03: computeEstimatedRangeForUnknown は前後あり・片側のみ・両側なしの推定レンジを算出する', () => {
      // Arrange
      const prevItem: TimelineProjectionItem = {
        id: 'EVT-20250101-0001',
        entityKind: 'event',
        occurredAt: '2025-01-10',
        precision: 'day',
        recordedAtIso: '2026-01-01T00:00:00Z',
        lexoRank: 'a',
        title: '前イベント',
      };
      const nextItem: TimelineProjectionItem = {
        id: 'EVT-20250301-0001',
        entityKind: 'event',
        occurredAt: '2025-03-10',
        precision: 'day',
        recordedAtIso: '2026-01-01T00:00:00Z',
        lexoRank: 'z',
        title: '後イベント',
      };

      // Act
      const both = multiScaleTimelineEngine.computeEstimatedRangeForUnknown(prevItem, nextItem);
      const leftOnly = multiScaleTimelineEngine.computeEstimatedRangeForUnknown(prevItem, null);
      const neither = multiScaleTimelineEngine.computeEstimatedRangeForUnknown(null, null);

      // Assert
      expect(both.ok && leftOnly.ok && neither.ok).toBe(true);
      if (both.ok && leftOnly.ok && neither.ok) {
        expect(both.value.earliestBound).toBe('2025-01-10');
        expect(both.value.latestBound).toBe('2025-03-10');
        expect(leftOnly.value.earliestBound).toBe('2025-01-10');
        expect(leftOnly.value.latestBound).toBeNull();
        expect(neither.value.earliestBound).toBeNull();
        expect(neither.value.latestBound).toBeNull();
      }
    });

    it.each([
      [
        '30秒差',
        { occurredAt: '2026-04-01T10:00:00Z', precision: 'second' as const },
        { occurredAt: '2026-04-01T10:00:30Z', precision: 'second' as const },
        false,
      ],
      [
        '2時間差',
        { occurredAt: '2026-04-01T10:00Z', precision: 'minute' as const },
        { occurredAt: '2026-04-01T12:00Z', precision: 'minute' as const },
        false,
      ],
      [
        '10日差',
        { occurredAt: '2026-04-01', precision: 'day' as const },
        { occurredAt: '2026-04-11', precision: 'day' as const },
        false,
      ],
      [
        '12年差',
        { occurredAt: '2014-01-01', precision: 'day' as const },
        { occurredAt: '2026-01-01', precision: 'day' as const },
        false,
      ],
      [
        '異粒度(year→day)',
        { occurredAt: '2024', precision: 'year' as const },
        { occurredAt: '2025-06-15', precision: 'day' as const },
        true,
      ],
    ])(
      '[Confirmation] D14-C04: formatAdaptiveElapsedDuration は %s を適応単位・異粒度レンジ(isRange=%s)で表記する',
      (_label, earlier, later, expectedIsRange) => {
        // Act
        const result = multiScaleTimelineEngine.formatAdaptiveElapsedDuration(earlier, later);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.isRange).toBe(expectedIsRange);
          expect(result.value.maxSeconds).toBeGreaterThanOrEqual(result.value.minSeconds);
          expect(result.value.text.length).toBeGreaterThan(0);
        }
      },
    );

    it('[Confirmation] D14-C05: projectUnifiedTimelineWithRanges は relation (REL) を含む全 6 種を受理し MSG の秒精度を丸めず既知項目に estimatedRange=null を付与する', () => {
      // Arrange
      const items: readonly TimelineProjectionItem[] = [
        {
          id: 'MSG-20260401-0002',
          entityKind: 'message',
          occurredAt: '2026-04-01T10:00:45Z',
          precision: 'second',
          recordedAtIso: '2026-04-01T10:00:45Z',
          lexoRank: 'b',
          title: '秒精度メッセージ2',
        },
        {
          id: 'MSG-20260401-0001',
          entityKind: 'message',
          occurredAt: '2026-04-01T10:00:05Z',
          precision: 'second',
          recordedAtIso: '2026-04-01T10:00:05Z',
          lexoRank: 'a',
          title: '秒精度メッセージ1',
        },
        {
          id: 'REL-001',
          entityKind: 'relation',
          occurredAt: '2026-03-01',
          precision: 'day',
          recordedAtIso: '2026-03-01T00:00:00Z',
          lexoRank: 'c',
          title: '代表取締役就任 (2026-03-01〜2026-06-01)',
        },
        {
          id: 'AGR-001',
          entityKind: 'agreement',
          occurredAt: '2026-03-15',
          precision: 'day',
          recordedAtIso: '2026-03-15T00:00:00Z',
          lexoRank: 'd',
          title: '分割支払合意',
        },
        {
          id: 'TX-20260410-0001',
          entityKind: 'transaction',
          occurredAt: '2026-04-10',
          precision: 'day',
          recordedAtIso: '2026-04-10T00:00:00Z',
          lexoRank: 'e',
          title: '予定支払第1回',
        },
        {
          id: 'DDL-20260501-001',
          entityKind: 'deadline',
          occurredAt: '2026-05-01',
          precision: 'day',
          recordedAtIso: '2026-05-01T00:00:00Z',
          lexoRank: 'f',
          title: '催告期限',
        },
      ];

      // Act
      const result = multiScaleTimelineEngine.projectUnifiedTimelineWithRanges(items);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.map((entry) => entry.item.id)).toEqual([
          'REL-001',
          'AGR-001',
          'MSG-20260401-0001',
          'MSG-20260401-0002',
          'TX-20260410-0001',
          'DDL-20260501-001',
        ]);
        expect(result.value[2]?.item.occurredAt).toBe('2026-04-01T10:00:05Z');
        expect(result.value.every((entry) => entry.estimatedRange === null)).toBe(true);
      }
    });

    it('[Confirmation] D14-C06: 過去日付イベントが後発追加（非単調 lexoRank）されても前後アンカー拘束の unknown 項目は A〜B 間に留まり推定レンジが算出される', () => {
      // Arrange
      const items: readonly TimelineProjectionItem[] = [
        {
          id: 'EVT-A',
          entityKind: 'event',
          occurredAt: '2026-04-01',
          precision: 'day',
          recordedAtIso: '2026-04-01T00:00:00Z',
          lexoRank: 'm',
          title: '出来事A',
        },
        {
          id: 'EVT-B',
          entityKind: 'event',
          occurredAt: '2026-04-10',
          precision: 'day',
          recordedAtIso: '2026-04-10T00:00:00Z',
          lexoRank: 's',
          title: '出来事B',
        },
        {
          id: 'EVT-U2',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2026-04-11T00:00:00Z',
          lexoRank: 'q',
          title: '時期不明2',
          anchorPrevId: 'EVT-A',
          anchorNextId: 'EVT-B',
        },
        {
          id: 'EVT-U1',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2026-04-11T00:00:00Z',
          lexoRank: 'p',
          title: '時期不明1',
          anchorPrevId: 'EVT-A',
          anchorNextId: 'EVT-B',
        },
        {
          id: 'EVT-C-LATE-ADDED',
          entityKind: 'event',
          occurredAt: '2026-03-01',
          precision: 'day',
          recordedAtIso: '2026-04-12T00:00:00Z',
          lexoRank: 'v',
          title: '後から追加された過去出来事C',
        },
      ];

      // Act
      const result = multiScaleTimelineEngine.projectUnifiedTimelineWithRanges(items);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.map((entry) => entry.item.id)).toEqual([
          'EVT-C-LATE-ADDED',
          'EVT-A',
          'EVT-U1',
          'EVT-U2',
          'EVT-B',
        ]);
        expect(result.value[2]?.estimatedRange).toEqual({
          earliestBound: '2026-04-01',
          latestBound: '2026-04-10',
          displayLabel: '2026-04-01 〜 2026-04-10 の間',
        });
        expect(result.value[3]?.estimatedRange?.earliestBound).toBe('2026-04-01');
        expect(result.value[3]?.estimatedRange?.latestBound).toBe('2026-04-10');
      }
    });

    it('[Confirmation] D14-C07: 片側アンカー（anchorPrevId のみ / anchorNextId のみ）の unknown 項目は対応アンカーの直後・直前へ配置され片側推定レンジを返す', () => {
      // Arrange
      const items: readonly TimelineProjectionItem[] = [
        {
          id: 'EVT-A',
          entityKind: 'event',
          occurredAt: '2026-04-01',
          precision: 'day',
          recordedAtIso: '2026-04-01T00:00:00Z',
          lexoRank: 'm',
          title: '基準出来事',
        },
        {
          id: 'EVT-BEFORE',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2026-04-02T00:00:00Z',
          lexoRank: 'z',
          title: '基準より前',
          anchorPrevId: null,
          anchorNextId: 'EVT-A',
        },
        {
          id: 'EVT-AFTER',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2026-04-02T00:00:00Z',
          lexoRank: 'a',
          title: '基準より後',
          anchorPrevId: 'EVT-A',
          anchorNextId: null,
        },
      ];

      // Act
      const result = multiScaleTimelineEngine.projectUnifiedTimelineWithRanges(items);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.map((entry) => entry.item.id)).toEqual([
          'EVT-BEFORE',
          'EVT-A',
          'EVT-AFTER',
        ]);
        expect(result.value[0]?.estimatedRange?.earliestBound).toBeNull();
        expect(result.value[0]?.estimatedRange?.latestBound).toBe('2026-04-01');
        expect(result.value[2]?.estimatedRange?.earliestBound).toBe('2026-04-01');
        expect(result.value[2]?.estimatedRange?.latestBound).toBeNull();
      }
    });
  });

  describe('[Falsification] 破壊的テスト・精度欠落・LexoRank逆転・未知粒度経過', () => {
    it('[Falsification #1/#3] D14-F01: precision!=unknown で occurredAt=null・空 recordedAtIso は INVALID_INPUT を返す', () => {
      // Act
      const missingDate = multiScaleTimelineEngine.projectUnifiedTimeline([
        {
          id: 'EVT-20260401-0001',
          entityKind: 'event',
          occurredAt: null,
          precision: 'day',
          recordedAtIso: '2026-04-01T00:00:00Z',
          lexoRank: 'm',
          title: '欠落日時',
        },
      ]);
      const emptyRecorded = multiScaleTimelineEngine.projectUnifiedTimeline([
        {
          id: 'EVT-20260401-0002',
          entityKind: 'event',
          occurredAt: '2026-04-01',
          precision: 'day',
          recordedAtIso: '  ',
          lexoRank: 'm',
          title: '空登録日時',
        },
      ]);

      // Assert
      for (const failure of [missingDate, emptyRecorded]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #2] D14-F02: prevRank >= nextRank の generateMidpointLexoRank は INVALID_INPUT を返す', () => {
      // Act
      const reversed = multiScaleTimelineEngine.generateMidpointLexoRank('m', 'a');
      const equal = multiScaleTimelineEngine.generateMidpointLexoRank('a', 'a');

      // Assert
      for (const failure of [reversed, equal]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #2] D14-F03: precision=unknown または逆転日時を formatAdaptiveElapsedDuration に渡しても例外送出せず安全処理する', () => {
      // Act
      const unknownElapsed = multiScaleTimelineEngine.formatAdaptiveElapsedDuration(
        { occurredAt: null, precision: 'unknown' },
        { occurredAt: '2026-04-01', precision: 'day' },
      );
      const reversedElapsed = multiScaleTimelineEngine.formatAdaptiveElapsedDuration(
        { occurredAt: '2026-05-01', precision: 'day' },
        { occurredAt: '2026-04-01', precision: 'day' },
      );

      // Assert
      expect(unknownElapsed.ok).toBe(false);
      if (!unknownElapsed.ok) {
        expect(unknownElapsed.error.code).toBe('INVALID_INPUT');
      }
      expect(reversedElapsed.ok).toBe(false);
      if (!reversedElapsed.ok) {
        expect(reversedElapsed.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #1/#4/#7] D14-F04: 自己アンカー指定（anchorPrevId===id または anchorNextId===id）および空白 lexoRank は INVALID_INPUT を返す', () => {
      // Arrange
      const selfPrev = multiScaleTimelineEngine.projectUnifiedTimelineWithRanges([
        {
          id: 'EVT-SELF',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2026-04-01T00:00:00Z',
          lexoRank: 'm',
          title: '自己参照前アンカー',
          anchorPrevId: 'EVT-SELF',
        },
      ]);
      const selfNext = multiScaleTimelineEngine.projectUnifiedTimeline([
        {
          id: 'EVT-SELF',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2026-04-01T00:00:00Z',
          lexoRank: 'm',
          title: '自己参照後アンカー',
          anchorNextId: 'EVT-SELF',
        },
      ]);
      const blankRank = multiScaleTimelineEngine.projectUnifiedTimelineWithRanges([
        {
          id: 'EVT-BLANK',
          entityKind: 'event',
          occurredAt: '2026-04-01',
          precision: 'day',
          recordedAtIso: '2026-04-01T00:00:00Z',
          lexoRank: '   ',
          title: '空白ランク',
        },
      ]);

      // Assert
      for (const failure of [selfPrev, selfNext, blankRank]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #2/#7] D14-F05: 日時編集等で前後アンカー位置が逆転 (prevIdx >= nextIdx) してもエラー送出せず純粋 lexoRank フォールバックと妥当な推定レンジを返す', () => {
      // Arrange
      const items: readonly TimelineProjectionItem[] = [
        {
          id: 'EVT-A-MOVED-LATER',
          entityKind: 'event',
          occurredAt: '2026-05-01',
          precision: 'day',
          recordedAtIso: '2026-04-01T00:00:00Z',
          lexoRank: 'a',
          title: '後から日付が未来へ修正されたA',
        },
        {
          id: 'EVT-B-EARLIER',
          entityKind: 'event',
          occurredAt: '2026-04-01',
          precision: 'day',
          recordedAtIso: '2026-04-01T00:00:00Z',
          lexoRank: 'z',
          title: 'B',
        },
        {
          id: 'EVT-U',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2026-04-02T00:00:00Z',
          lexoRank: 'm',
          title: '逆転アンカー付不明イベント',
          anchorPrevId: 'EVT-A-MOVED-LATER',
          anchorNextId: 'EVT-B-EARLIER',
        },
      ];

      // Act
      const result = multiScaleTimelineEngine.projectUnifiedTimelineWithRanges(items);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(3);
        const uEntry = result.value.find((entry) => entry.item.id === 'EVT-U');
        expect(uEntry?.estimatedRange).not.toBeNull();
      }
    });

    it('[Falsification #1/#9] D14-F06: 存在しないアンカーID（削除済等）を指定しても失敗せず lexoRank フォールバック配置する', () => {
      // Arrange
      const items: readonly TimelineProjectionItem[] = [
        {
          id: 'EVT-A',
          entityKind: 'event',
          occurredAt: '2026-04-01',
          precision: 'day',
          recordedAtIso: '2026-04-01T00:00:00Z',
          lexoRank: 'd',
          title: '出来事A',
        },
        {
          id: 'EVT-U',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2026-04-02T00:00:00Z',
          lexoRank: 'm',
          title: '削除済アンカー参照イベント',
          anchorPrevId: 'EVT-DELETED-1',
          anchorNextId: 'EVT-DELETED-2',
        },
      ];

      // Act
      const result = multiScaleTimelineEngine.projectUnifiedTimelineWithRanges(items);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.map((entry) => entry.item.id)).toEqual(['EVT-A', 'EVT-U']);
        expect(result.value[1]?.estimatedRange?.earliestBound).toBe('2026-04-01');
        expect(result.value[1]?.estimatedRange?.latestBound).toBeNull();
      }
    });
  });

  describe('[v2.3] D-14 Rev.2: 統一日時表現（10種）・タイトル最優先ラベル・双方向エッジ同期計画 (REQ-170, REQ-171, REQ-173, REQ-174)', () => {
    it('[Confirmation] D14-C01 (v2.3): validateTemporalExpression は全10種および between の4境界組み合わせを受理する', () => {
      expect(typeof multiScaleTimelineEngine.validateTemporalExpression).toBe('function');
      expect(TEMPORAL_SYNC_EDGE_KINDS).toEqual(['timeline-next', 'causes']);

      const validCases: readonly TemporalExpression[] = [
        { kind: 'second', dateText: '2025-10-15T14:30:45Z' },
        { kind: 'minute', dateText: '2025-10-15T14:30' },
        { kind: 'day', dateText: '2025-10-15' },
        { kind: 'month', dateText: '2025-10' },
        { kind: 'year', dateText: '2025' },
        {
          kind: 'between',
          lower: { kind: 'entity', refId: 'AGR-001' },
          upper: { kind: 'entity', refId: 'MSG-20251020-0001' },
        },
        {
          kind: 'between',
          lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
          upper: { kind: 'entity', refId: 'MSG-20251020-0001' },
        },
        {
          kind: 'between',
          lower: { kind: 'entity', refId: 'AGR-001' },
          upper: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
        },
        {
          kind: 'between',
          lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
          upper: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
        },
        { kind: 'after', lower: { kind: 'entity', refId: 'EVT-001' } },
        { kind: 'before', upper: { kind: 'date', dateText: '2025-11', precision: 'month' } },
        { kind: 'around', anchor: { kind: 'entity', refId: 'DOC-001' } },
        { kind: 'unknown' },
      ];

      for (const expr of validCases) {
        const res = multiScaleTimelineEngine.validateTemporalExpression?.(expr, 'EVT-SELF');
        expect(res?.ok, JSON.stringify(expr)).toBe(true);
      }
    });

    it('[Confirmation] D14-C02 (v2.3): validateTemporalExpression は実在うるう日 2024-02-29 と同日範囲 between(2025-10-15, 2025-10-15) を受理する', () => {
      const leapRes = multiScaleTimelineEngine.validateTemporalExpression?.({
        kind: 'day',
        dateText: '2024-02-29',
      });
      expect(leapRes?.ok).toBe(true);

      const sameDayBetween = multiScaleTimelineEngine.validateTemporalExpression?.({
        kind: 'between',
        lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
        upper: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
      });
      expect(sameDayBetween?.ok).toBe(true);
    });

    it('[Confirmation] D14-C03 (v2.3): resolveEffectiveTemporalExpression は優先順位・legacy precision date→day 写像・旧アンカー自動解釈を保証する', () => {
      const resolve = multiScaleTimelineEngine.resolveEffectiveTemporalExpression;
      expect(typeof resolve).toBe('function');
      if (!resolve) return;

      const explicit: TemporalExpression = {
        kind: 'after',
        lower: { kind: 'entity', refId: 'AGR-001' },
      };
      expect(
        resolve({
          temporalExpression: explicit,
          legacyDateText: '2025-10-01',
          legacyPrecision: 'day',
        }),
      ).toEqual(explicit);

      expect(
        resolve({
          legacyDateText: '2025-04',
          legacyPrecision: 'month',
        }),
      ).toEqual({ kind: 'month', dateText: '2025-04' });

      expect(
        resolve({
          legacyDateText: '2025-10-15',
          legacyPrecision: 'date',
        }),
      ).toEqual({ kind: 'day', dateText: '2025-10-15' });

      expect(
        resolve({
          legacyAnchorPrevId: 'EVT-1',
          legacyAnchorNextId: 'EVT-2',
        }),
      ).toEqual({
        kind: 'between',
        lower: { kind: 'entity', refId: 'EVT-1' },
        upper: { kind: 'entity', refId: 'EVT-2' },
      });

      expect(resolve({ legacyAnchorPrevId: 'EVT-1' })).toEqual({
        kind: 'after',
        lower: { kind: 'entity', refId: 'EVT-1' },
      });

      expect(resolve({ legacyAnchorNextId: 'EVT-2' })).toEqual({
        kind: 'before',
        upper: { kind: 'entity', refId: 'EVT-2' },
      });

      expect(resolve({})).toEqual({ kind: 'unknown' });
    });

    it('[Confirmation] D14-C04 (v2.3): formatTemporalExpressionLabel は全10種をタイトル最優先・ID先頭連結ゼロで整形する', () => {
      const fmt = multiScaleTimelineEngine.formatTemporalExpressionLabel;
      expect(typeof fmt).toBe('function');
      if (!fmt) return;

      const titles = {
        'AGR-001': '賃貸借契約',
        'MSG-20251020-0001': '督促メール',
      } as const;

      expect(
        fmt(
          {
            kind: 'between',
            lower: { kind: 'entity', refId: 'AGR-001' },
            upper: { kind: 'entity', refId: 'MSG-20251020-0001' },
          },
          titles,
        ),
      ).toBe('賃貸借契約 〜 督促メール の間');

      expect(
        fmt(
          {
            kind: 'between',
            lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
            upper: { kind: 'entity', refId: 'MSG-20251020-0001' },
          },
          titles,
        ),
      ).toBe('2025-10-15 〜 督促メール の間');

      expect(fmt({ kind: 'after', lower: { kind: 'entity', refId: 'AGR-001' } }, titles)).toBe(
        '賃貸借契約 より後',
      );
      expect(
        fmt({ kind: 'before', upper: { kind: 'entity', refId: 'MSG-20251020-0001' } }, titles),
      ).toBe('督促メール より前');
      expect(fmt({ kind: 'around', anchor: { kind: 'entity', refId: 'AGR-001' } }, titles)).toBe(
        '賃貸借契約 と同時期',
      );
      expect(fmt({ kind: 'unknown' }, titles)).toBe('時期・順序未指定');
      expect(fmt({ kind: 'month', dateText: '2025-04', displayLabel: '2025年4月' }, titles)).toBe(
        '2025年4月',
      );
      expect(fmt({ kind: 'day', dateText: '2025-10-15' }, titles)).toBe('2025-10-15');
    });

    it('[Confirmation] D14-C05 (v2.3): planTemporalToEdgeSync は配置済 between(EVT-1, MSG-1) で timeline-next 2本と legacyEventAnchors を計画する', () => {
      const plan = multiScaleTimelineEngine.planTemporalToEdgeSync?.({
        targetRefId: 'EVT-T',
        previousExpression: { kind: 'unknown' },
        nextExpression: {
          kind: 'between',
          lower: { kind: 'entity', refId: 'EVT-1' },
          upper: { kind: 'entity', refId: 'MSG-1' },
        },
        placedRefIds: new Set(['EVT-T', 'EVT-1', 'MSG-1']),
        existingEdges: [],
      });
      expect(plan?.ok).toBe(true);
      if (!plan?.ok) return;
      expect(plan.value.edgesToCreate).toEqual([
        { fromRefId: 'EVT-1', toRefId: 'EVT-T', kind: 'timeline-next' },
        { fromRefId: 'EVT-T', toRefId: 'MSG-1', kind: 'timeline-next' },
      ]);
      expect(plan.value.edgeIdsToRemove).toEqual([]);
      expect(plan.value.legacyEventAnchors).toEqual({
        anchorPrevEventId: 'EVT-1',
        anchorNextEventId: null,
      });
    });

    it('[Confirmation] D14-C06 (v2.3): planTemporalToEdgeSync は旧 between 解除時に timeline-next のみ削除し causes と supports を完全保護する', () => {
      const plan = multiScaleTimelineEngine.planTemporalToEdgeSync?.({
        targetRefId: 'EVT-T',
        previousExpression: {
          kind: 'between',
          lower: { kind: 'entity', refId: 'EVT-1' },
          upper: { kind: 'entity', refId: 'EVT-2' },
        },
        nextExpression: { kind: 'day', dateText: '2025-10-20' },
        placedRefIds: new Set(['EVT-T', 'EVT-1', 'EVT-2']),
        existingEdges: [
          { edgeId: 'edge-tn', fromRefId: 'EVT-1', toRefId: 'EVT-T', kind: 'timeline-next' },
          { edgeId: 'edge-causes', fromRefId: 'EVT-T', toRefId: 'EVT-2', kind: 'causes' },
          { edgeId: 'edge-supports', fromRefId: 'EVT-1', toRefId: 'EVT-T', kind: 'supports' },
        ],
      });
      expect(plan?.ok).toBe(true);
      if (!plan?.ok) return;
      expect(plan.value.edgesToCreate).toEqual([]);
      expect(plan.value.edgeIdsToRemove).toEqual(['edge-tn']);
      expect(plan.value.edgeIdsToRemove).not.toContain('edge-causes');
      expect(plan.value.edgeIdsToRemove).not.toContain('edge-supports');
    });

    it('[Confirmation] D14-C07 (v2.3): planTemporalToEdgeSync は既存同方向 causes 重複生成せず未配置ノード向けエッジも作らない（案A厳守）', () => {
      const withCauses = multiScaleTimelineEngine.planTemporalToEdgeSync?.({
        targetRefId: 'EVT-T',
        previousExpression: { kind: 'unknown' },
        nextExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-A' } },
        placedRefIds: new Set(['EVT-T', 'EVT-A']),
        existingEdges: [{ edgeId: 'edge-c', fromRefId: 'EVT-A', toRefId: 'EVT-T', kind: 'causes' }],
      });
      expect(withCauses?.ok).toBe(true);
      if (withCauses?.ok) {
        expect(withCauses.value.edgesToCreate).toEqual([]);
      }

      const withUnplaced = multiScaleTimelineEngine.planTemporalToEdgeSync?.({
        targetRefId: 'EVT-T',
        previousExpression: { kind: 'unknown' },
        nextExpression: {
          kind: 'between',
          lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
          upper: { kind: 'entity', refId: 'MSG-UNPLACED' },
        },
        placedRefIds: new Set(['EVT-T']),
        existingEdges: [],
      });
      expect(withUnplaced?.ok).toBe(true);
      if (withUnplaced?.ok) {
        expect(withUnplaced.value.edgesToCreate).toEqual([]);
      }
    });

    it('[Confirmation] D14-C08 (v2.3): planEdgeToTemporalSync は add の timeline-next および causes で unknown 終点を after(A) へ同期する', () => {
      for (const kind of ['timeline-next', 'causes'] as const) {
        const res = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
          changeKind: 'add',
          edge: { edgeId: `e-${kind}`, fromRefId: 'EVT-A', toRefId: 'CLM-X', kind },
          entityStatesByRefId: {
            'EVT-A': {
              refId: 'EVT-A',
              effectiveExpression: { kind: 'day', dateText: '2025-10-01' },
            },
            'CLM-X': { refId: 'CLM-X', effectiveExpression: { kind: 'unknown' } },
          },
        });
        expect(res?.ok, kind).toBe(true);
        if (res?.ok) {
          expect(res.value).toHaveLength(1);
          expect(res.value[0]?.targetRefId).toBe('CLM-X');
          expect(res.value[0]?.nextExpression).toEqual({
            kind: 'after',
            lower: { kind: 'entity', refId: 'EVT-A' },
          });
        }
      }
    });

    it('[Confirmation] D14-C09 (v2.3): planEdgeToTemporalSync は datedA→X 後に X→datedB 追加で確定暦日 B を保護しつつ X を between(datedA, datedB) へ合成する', () => {
      const res = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
        changeKind: 'add',
        edge: { edgeId: 'e-2', fromRefId: 'EVT-X', toRefId: 'EVT-B', kind: 'timeline-next' },
        entityStatesByRefId: {
          'EVT-X': {
            refId: 'EVT-X',
            effectiveExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-A' } },
          },
          'EVT-B': {
            refId: 'EVT-B',
            effectiveExpression: { kind: 'day', dateText: '2025-10-30' },
          },
        },
      });
      expect(res?.ok).toBe(true);
      if (!res?.ok) return;
      expect(res.value).toHaveLength(1);
      expect(res.value[0]?.targetRefId).toBe('EVT-X');
      expect(res.value[0]?.nextExpression).toEqual({
        kind: 'between',
        lower: { kind: 'entity', refId: 'EVT-A' },
        upper: { kind: 'entity', refId: 'EVT-B' },
      });
      expect(res.value[0]?.legacyEventAnchors).toEqual({
        anchorPrevEventId: 'EVT-A',
        anchorNextEventId: 'EVT-B',
      });
    });

    it('[Confirmation] D14-C10 (v2.3): planEdgeToTemporalSync は remove および非時系列への update で between(entity:A, date) の暦日上限を保全し before(date) へ降格する', () => {
      const removed = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
        changeKind: 'remove',
        edge: { edgeId: 'e-1', fromRefId: 'EVT-A', toRefId: 'EVT-X', kind: 'timeline-next' },
        entityStatesByRefId: {
          'EVT-A': { refId: 'EVT-A', effectiveExpression: { kind: 'unknown' } },
          'EVT-X': {
            refId: 'EVT-X',
            effectiveExpression: {
              kind: 'between',
              lower: { kind: 'entity', refId: 'EVT-A' },
              upper: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
            },
          },
        },
      });
      expect(removed?.ok).toBe(true);
      if (removed?.ok) {
        expect(removed.value).toHaveLength(1);
        expect(removed.value[0]?.nextExpression).toEqual({
          kind: 'before',
          upper: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
        });
      }

      const demoted = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
        changeKind: 'update',
        previousEdge: {
          edgeId: 'e-1',
          fromRefId: 'EVT-A',
          toRefId: 'EVT-X',
          kind: 'timeline-next',
        },
        edge: { edgeId: 'e-1', fromRefId: 'EVT-A', toRefId: 'EVT-X', kind: 'supports' },
        entityStatesByRefId: {
          'EVT-A': { refId: 'EVT-A', effectiveExpression: { kind: 'unknown' } },
          'EVT-X': {
            refId: 'EVT-X',
            effectiveExpression: {
              kind: 'between',
              lower: { kind: 'entity', refId: 'EVT-A' },
              upper: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
            },
          },
        },
      });
      expect(demoted?.ok).toBe(true);
      if (demoted?.ok) {
        expect(demoted.value).toHaveLength(1);
        expect(demoted.value[0]?.nextExpression).toEqual({
          kind: 'before',
          upper: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
        });
      }
    });

    it('[Confirmation] D14-C11 (v2.3): planEdgeToTemporalSync は update の方向反転で旧解除→新適用を直列合成し targetRefId あたり最大1パッチへ集約する', () => {
      const flipped = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
        changeKind: 'update',
        previousEdge: {
          edgeId: 'e-1',
          fromRefId: 'EVT-A',
          toRefId: 'EVT-B',
          kind: 'timeline-next',
        },
        edge: { edgeId: 'e-1', fromRefId: 'EVT-B', toRefId: 'EVT-A', kind: 'timeline-next' },
        entityStatesByRefId: {
          'EVT-A': { refId: 'EVT-A', effectiveExpression: { kind: 'unknown' } },
          'EVT-B': {
            refId: 'EVT-B',
            effectiveExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-A' } },
          },
        },
      });
      expect(flipped?.ok).toBe(true);
      if (!flipped?.ok) return;
      const targetIds = flipped.value.map((p) => p.targetRefId);
      expect(new Set(targetIds).size).toBe(targetIds.length);
      expect(flipped.value.find((p) => p.targetRefId === 'EVT-B')?.nextExpression).toEqual({
        kind: 'unknown',
      });
      expect(flipped.value.find((p) => p.targetRefId === 'EVT-A')?.nextExpression).toEqual({
        kind: 'after',
        lower: { kind: 'entity', refId: 'EVT-B' },
      });
    });

    it('[Confirmation] D14-C12 (v2.3): projectUnifiedTimelineWithRanges は temporalExpression のタイトル最優先ラベルを estimatedRange.displayLabel へ反映する', () => {
      const res = multiScaleTimelineEngine.projectUnifiedTimelineWithRanges([
        {
          id: 'EVT-1',
          entityKind: 'event',
          occurredAt: '2025-10-01',
          precision: 'day',
          recordedAtIso: '2025-10-01T00:00:00Z',
          lexoRank: 'a',
          title: '契約締結',
        },
        {
          id: 'EVT-RANGE',
          entityKind: 'event',
          occurredAt: null,
          precision: 'unknown',
          recordedAtIso: '2025-10-02T00:00:00Z',
          lexoRank: 'm',
          title: '口頭確認',
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'entity', refId: 'EVT-1' },
            upper: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
          },
        },
      ]);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const entry = res.value.find((e) => e.item.id === 'EVT-RANGE');
      expect(entry?.estimatedRange?.displayLabel).toBe('契約締結 〜 2025-10-30 の間');
    });

    it('[Falsification #1] D14-F01 (v2.3): validateTemporalExpression は null・非オブジェクト・未知 kind・境界欠落・空白 refId を INVALID_INPUT で拒否する', () => {
      const badInputs: readonly unknown[] = [
        null,
        undefined,
        '2025-10-15',
        { kind: 'circa', anchor: { kind: 'entity', refId: 'EVT-1' } },
        { kind: 'between', lower: { kind: 'entity', refId: 'EVT-1' } },
        { kind: 'after', lower: { kind: 'entity', refId: '   ' } },
        { kind: 'around', anchor: { kind: 'entity', refId: '' } },
      ];
      for (const bad of badInputs) {
        const res = multiScaleTimelineEngine.validateTemporalExpression?.(
          bad as TemporalExpression,
        );
        expect(res?.ok, JSON.stringify(bad)).toBe(false);
        if (res && !res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #2/#3] D14-F02 (v2.3): validateTemporalExpression は非実在暦日（2025-02-29, 2025-04-31, 2025-13-01, 2025-00-10）を暦日5種および date 境界の双方で拒否する', () => {
      const badDates = ['2025-02-29', '2025-04-31', '2025-13-01', '2025-00-10', 'invalid-date'];
      for (const d of badDates) {
        const r1 = multiScaleTimelineEngine.validateTemporalExpression?.({
          kind: 'day',
          dateText: d,
        });
        expect(r1?.ok, `day:${d}`).toBe(false);
        if (r1 && !r1.ok) expect(r1.error.code).toBe('INVALID_INPUT');

        const r2 = multiScaleTimelineEngine.validateTemporalExpression?.({
          kind: 'after',
          lower: { kind: 'date', dateText: d, precision: 'day' },
        });
        expect(r2?.ok, `bound:${d}`).toBe(false);
        if (r2 && !r2.ok) expect(r2.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #2] D14-F03 (v2.3): validateTemporalExpression は自己参照・同一エンティティ挟み込み・暦日境界逆転を INVALID_INPUT で拒否する', () => {
      const selfCases: readonly TemporalExpression[] = [
        { kind: 'after', lower: { kind: 'entity', refId: ' EVT-1 ' } },
        { kind: 'before', upper: { kind: 'entity', refId: 'EVT-1' } },
        { kind: 'around', anchor: { kind: 'entity', refId: 'EVT-1' } },
        {
          kind: 'between',
          lower: { kind: 'entity', refId: 'EVT-1' },
          upper: { kind: 'entity', refId: 'EVT-2' },
        },
        {
          kind: 'between',
          lower: { kind: 'entity', refId: 'EVT-2' },
          upper: { kind: 'entity', refId: 'EVT-2' },
        },
        {
          kind: 'between',
          lower: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
          upper: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
        },
        {
          kind: 'between',
          lower: { kind: 'date', dateText: '2025-11', precision: 'month' },
          upper: { kind: 'date', dateText: '2025-10', precision: 'month' },
        },
      ];

      for (const expr of selfCases) {
        const res = multiScaleTimelineEngine.validateTemporalExpression?.(expr, 'EVT-1');
        expect(res?.ok, JSON.stringify(expr)).toBe(false);
        if (res && !res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #4/#9] D14-F04 (v2.3): planTemporalToEdgeSync は不正入力拒否・causesおよび非時系列10種の非削除・重複エッジ非生成を保証する', () => {
      const badTarget = multiScaleTimelineEngine.planTemporalToEdgeSync?.({
        targetRefId: '   ',
        previousExpression: { kind: 'unknown' },
        nextExpression: { kind: 'unknown' },
        placedRefIds: new Set(),
        existingEdges: [],
      });
      expect(badTarget?.ok).toBe(false);
      if (badTarget && !badTarget.ok) expect(badTarget.error.code).toBe('INVALID_INPUT');

      const nonTemporalKinds = [
        'supports',
        'contradicts',
        'money-flow',
        'legal-basis',
        'hierarchy',
        'communication',
        'affiliated',
        'involves',
        'relation',
        'unset',
      ] as const;
      const existingEdges = [
        { edgeId: 'edge-causes', fromRefId: 'EVT-A', toRefId: 'EVT-T', kind: 'causes' },
        ...nonTemporalKinds.map((kind, i) => ({
          edgeId: `edge-nt-${i}`,
          fromRefId: 'EVT-A',
          toRefId: 'EVT-T',
          kind,
        })),
      ];
      const clearPlan = multiScaleTimelineEngine.planTemporalToEdgeSync?.({
        targetRefId: 'EVT-T',
        previousExpression: {
          kind: 'between',
          lower: { kind: 'entity', refId: 'EVT-A' },
          upper: { kind: 'entity', refId: 'EVT-B' },
        },
        nextExpression: { kind: 'unknown' },
        placedRefIds: new Set(['EVT-A', 'EVT-B', 'EVT-T']),
        existingEdges,
      });
      expect(clearPlan?.ok).toBe(true);
      if (clearPlan?.ok) {
        expect(clearPlan.value.edgeIdsToRemove).toEqual([]);
      }
    });

    it('[Falsification #8/#9] D14-F05 (v2.3): planEdgeToTemporalSync は非時系列10種×3操作すべて空配列・自己ループ拒否・確定暦日5種保護を保証する', () => {
      const nonTemporalKinds = [
        'supports',
        'contradicts',
        'money-flow',
        'legal-basis',
        'hierarchy',
        'communication',
        'affiliated',
        'involves',
        'relation',
        'unset',
      ] as const;

      for (const kind of nonTemporalKinds) {
        for (const changeKind of ['add', 'update', 'remove'] as const) {
          const res = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
            changeKind,
            previousEdge:
              changeKind === 'update'
                ? { edgeId: 'e1', fromRefId: 'EVT-A', toRefId: 'EVT-B', kind }
                : null,
            edge: { edgeId: 'e1', fromRefId: 'EVT-A', toRefId: 'EVT-B', kind },
            entityStatesByRefId: {
              'EVT-A': { refId: 'EVT-A', effectiveExpression: { kind: 'unknown' } },
              'EVT-B': { refId: 'EVT-B', effectiveExpression: { kind: 'unknown' } },
            },
          });
          expect(res?.ok, `${kind}:${changeKind}`).toBe(true);
          if (res?.ok) expect(res.value).toEqual([]);
        }
      }

      const selfLoop = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
        changeKind: 'add',
        edge: { edgeId: 'e-self', fromRefId: 'EVT-A', toRefId: 'EVT-A', kind: 'timeline-next' },
        entityStatesByRefId: {},
      });
      expect(selfLoop?.ok).toBe(false);
      if (selfLoop && !selfLoop.ok) expect(selfLoop.error.code).toBe('INVALID_INPUT');

      const fixedCalendarExprs: readonly TemporalExpression[] = [
        { kind: 'second', dateText: '2025-10-01T10:00:00Z' },
        { kind: 'minute', dateText: '2025-10-01T10:00' },
        { kind: 'day', dateText: '2025-10-01' },
        { kind: 'month', dateText: '2025-10' },
        { kind: 'year', dateText: '2025' },
      ];
      for (const expr of fixedCalendarExprs) {
        const res = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
          changeKind: 'add',
          edge: { edgeId: 'e-fixed', fromRefId: 'EVT-A', toRefId: 'EVT-B', kind: 'timeline-next' },
          entityStatesByRefId: {
            'EVT-A': { refId: 'EVT-A', effectiveExpression: expr },
            'EVT-B': { refId: 'EVT-B', effectiveExpression: expr },
          },
        });
        expect(res?.ok, expr.kind).toBe(true);
        if (res?.ok) expect(res.value).toEqual([]);
      }
    });

    it('[Falsification #5] D14-F06 / D14-F07 (v2.3): update 端点変更/両端変更の最大1パッチ集約および同一表現再投入の冪等性（ピンポン防止）を保証する', () => {
      const retarget = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
        changeKind: 'update',
        previousEdge: {
          edgeId: 'e-1',
          fromRefId: 'EVT-A',
          toRefId: 'EVT-B',
          kind: 'timeline-next',
        },
        edge: { edgeId: 'e-1', fromRefId: 'EVT-C', toRefId: 'EVT-D', kind: 'timeline-next' },
        entityStatesByRefId: {
          'EVT-A': { refId: 'EVT-A', effectiveExpression: { kind: 'unknown' } },
          'EVT-B': {
            refId: 'EVT-B',
            effectiveExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-A' } },
          },
          'EVT-C': { refId: 'EVT-C', effectiveExpression: { kind: 'unknown' } },
          'EVT-D': { refId: 'EVT-D', effectiveExpression: { kind: 'unknown' } },
        },
      });
      expect(retarget?.ok).toBe(true);
      if (retarget?.ok) {
        const ids = retarget.value.map((p) => p.targetRefId);
        expect(new Set(ids).size).toBe(ids.length);
        expect(retarget.value.find((p) => p.targetRefId === 'EVT-B')?.nextExpression).toEqual({
          kind: 'unknown',
        });
        expect(retarget.value.find((p) => p.targetRefId === 'EVT-D')?.nextExpression).toEqual({
          kind: 'after',
          lower: { kind: 'entity', refId: 'EVT-C' },
        });
      }

      const expr: TemporalExpression = {
        kind: 'after',
        lower: { kind: 'entity', refId: 'EVT-A' },
      };
      const idempotent = multiScaleTimelineEngine.planTemporalToEdgeSync?.({
        targetRefId: 'EVT-B',
        previousExpression: expr,
        nextExpression: expr,
        placedRefIds: new Set(['EVT-A', 'EVT-B']),
        existingEdges: [
          { edgeId: 'e-1', fromRefId: 'EVT-A', toRefId: 'EVT-B', kind: 'timeline-next' },
        ],
      });
      expect(idempotent?.ok).toBe(true);
      if (idempotent?.ok) {
        expect(idempotent.value.edgesToCreate).toEqual([]);
        expect(idempotent.value.edgeIdsToRemove).toEqual([]);
      }
    });

    it('[Falsification #3/#6] D14-F08 (v2.3): formatTemporalExpressionLabel は不在アンカーでクラッシュせずフォールバックし部分精度を捏造しない', () => {
      const fmt = multiScaleTimelineEngine.formatTemporalExpressionLabel;
      expect(typeof fmt).toBe('function');
      if (!fmt) return;

      expect(
        fmt(
          {
            kind: 'between',
            lower: { kind: 'entity', refId: 'MISSING-1' },
            upper: { kind: 'entity', refId: 'MISSING-2' },
          },
          {},
        ),
      ).toContain('（基準記録なし）');

      expect(fmt({ kind: 'month', dateText: '2025-04' })).toBe('2025-04');
      expect(fmt({ kind: 'year', dateText: '2025' })).toBe('2025');
    });

    it('[White-Box Falsification] D14-WF01 (v2.3): between(entity:A, entity:B) → between(entity:A, date) の片側変更時、A→X と causes を完全保護し X→B の timeline-next のみ削除する', () => {
      const plan = multiScaleTimelineEngine.planTemporalToEdgeSync?.({
        targetRefId: 'EVT-X',
        previousExpression: {
          kind: 'between',
          lower: { kind: 'entity', refId: 'EVT-A' },
          upper: { kind: 'entity', refId: 'EVT-B' },
        },
        nextExpression: {
          kind: 'between',
          lower: { kind: 'entity', refId: 'EVT-A' },
          upper: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
        },
        placedRefIds: new Set(['EVT-A', 'EVT-B', 'EVT-X']),
        existingEdges: [
          { edgeId: 'edge-ax', fromRefId: 'EVT-A', toRefId: 'EVT-X', kind: 'timeline-next' },
          { edgeId: 'edge-xb-tn', fromRefId: 'EVT-X', toRefId: 'EVT-B', kind: 'timeline-next' },
          { edgeId: 'edge-xb-causes', fromRefId: 'EVT-X', toRefId: 'EVT-B', kind: 'causes' },
        ],
      });
      expect(plan?.ok).toBe(true);
      if (!plan?.ok) return;
      expect(plan.value.edgesToCreate).toEqual([]);
      expect(plan.value.edgeIdsToRemove).toEqual(['edge-xb-tn']);
      expect(plan.value.edgeIdsToRemove).not.toContain('edge-ax');
      expect(plan.value.edgeIdsToRemove).not.toContain('edge-xb-causes');
    });

    it('[White-Box Falsification] D14-WF02 (v2.3): planEdgeToTemporalSync は上限除去時に下限 date 境界を after(date) へ保全し、終点が確定暦日でも始点 unknown を before(to) へ安全同期する', () => {
      const demotedUpper = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
        changeKind: 'remove',
        edge: { edgeId: 'e-xb', fromRefId: 'EVT-X', toRefId: 'EVT-B', kind: 'timeline-next' },
        entityStatesByRefId: {
          'EVT-X': {
            refId: 'EVT-X',
            effectiveExpression: {
              kind: 'between',
              lower: { kind: 'date', dateText: '2025-10-01', precision: 'day' },
              upper: { kind: 'entity', refId: 'EVT-B' },
            },
          },
          'EVT-B': {
            refId: 'EVT-B',
            effectiveExpression: { kind: 'day', dateText: '2025-10-30' },
          },
        },
      });
      expect(demotedUpper?.ok).toBe(true);
      if (demotedUpper?.ok) {
        expect(demotedUpper.value).toHaveLength(1);
        expect(demotedUpper.value[0]?.targetRefId).toBe('EVT-X');
        expect(demotedUpper.value[0]?.nextExpression).toEqual({
          kind: 'after',
          lower: { kind: 'date', dateText: '2025-10-01', precision: 'day' },
        });
      }

      const fixedTo = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
        changeKind: 'add',
        edge: { edgeId: 'e-ft', fromRefId: 'CLM-FROM', toRefId: 'EVT-FIXED', kind: 'causes' },
        entityStatesByRefId: {
          'CLM-FROM': { refId: 'CLM-FROM', effectiveExpression: { kind: 'unknown' } },
          'EVT-FIXED': {
            refId: 'EVT-FIXED',
            effectiveExpression: { kind: 'day', dateText: '2025-10-30' },
          },
        },
      });
      expect(fixedTo?.ok).toBe(true);
      if (fixedTo?.ok) {
        expect(fixedTo.value).toHaveLength(1);
        expect(fixedTo.value[0]?.targetRefId).toBe('CLM-FROM');
        expect(fixedTo.value[0]?.nextExpression).toEqual({
          kind: 'before',
          upper: { kind: 'entity', refId: 'EVT-FIXED' },
        });
      }
    });
  });
});
