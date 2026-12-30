/**
 * Phase 4 (Red) テスト: D-13 StatutoryClaimCalculator
 * SSOT: docs/interfaces/D13-statutory-claim-calculator.md
 * テスト設計: docs/test-designs/batch3-finance-timeline-graph-privacy.md (D13-C01..C03, D13-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import { statutoryClaimCalculator } from '../statutoryClaimCalculator';

describe('D-13: StatutoryClaimCalculator', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D13-C01: calculateDelayDamages は fixed-365 と actual-year-days(うるう年) で厳密整数円(1円未満切捨て)を算出する', () => {
      // Act
      const fixed365 = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: 300000,
        annualRateBps: 300,
        dueDateYmd: '2025-04-01',
        asOfDateYmd: '2026-04-01',
        leapYearMode: 'fixed-365',
      });
      const leapActual = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: 300000,
        annualRateBps: 300,
        dueDateYmd: '2023-12-31',
        asOfDateYmd: '2024-12-31',
        leapYearMode: 'actual-year-days',
      });
      const leapFixed = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: 300000,
        annualRateBps: 300,
        dueDateYmd: '2023-12-31',
        asOfDateYmd: '2024-12-31',
        leapYearMode: 'fixed-365',
      });

      // Assert
      expect(fixed365.ok).toBe(true);
      expect(leapActual.ok).toBe(true);
      expect(leapFixed.ok).toBe(true);
      if (fixed365.ok && leapActual.ok && leapFixed.ok) {
        expect(fixed365.value.overdueDays).toBe(365);
        expect(fixed365.value.delayDamagesYen).toBe(9000);
        expect(fixed365.value.totalClaimYen).toBe(309000);

        expect(leapActual.value.overdueDays).toBe(366);
        expect(leapActual.value.delayDamagesYen).toBe(9000);
        expect(leapFixed.value.delayDamagesYen).toBe(9024);
      }
    });

    it.each([
      [599999, false, 0],
      [600000, false, 0],
      [600001, true, 1],
      [1400000, true, 800000],
      [1400001, true, 800001],
    ])(
      '[Confirmation] D13-C02: evaluateSmallClaimsCap は訴額 %i 円で上限60万円超過(%s)と超過額(%i円)を正確に判定する',
      (amountYen, expectedExceeds, expectedExcess) => {
        // Act
        const result = statutoryClaimCalculator.evaluateSmallClaimsCap(amountYen);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.capYen).toBe(600000);
          expect(result.value.exceedsCap).toBe(expectedExceeds);
          expect(result.value.excessYen).toBe(expectedExcess);
          expect(result.value.guidanceNote.length).toBeGreaterThan(0);
        }
      },
    );

    it.each([
      [100000, 1000],
      [500000, 5000],
      [600000, 6000],
      [1000000, 10000],
      [1400000, 12000],
    ])(
      '[Confirmation] D13-C03: calculateCourtStampFee は訴額 %i 円で民訴費用法別表の印紙代 %i 円を返す',
      (claimAmountYen, expectedFee) => {
        // Act
        const result = statutoryClaimCalculator.calculateCourtStampFee(claimAmountYen);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.stampFeeYen).toBe(expectedFee);
        }
      },
    );
  });

  describe('[Falsification] 破壊的テスト・負数/非整数・日付逆転・大金額精度', () => {
    it('[Falsification #2] D13-F01: 負数・非整数・異常利率・0円以下の訴額は INVALID_INPUT を返す', () => {
      // Act
      const negPrincipal = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: -1,
        annualRateBps: 300,
        dueDateYmd: '2026-01-01',
        asOfDateYmd: '2026-02-01',
        leapYearMode: 'fixed-365',
      });
      const floatPrincipal = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: 0.5,
        annualRateBps: 300,
        dueDateYmd: '2026-01-01',
        asOfDateYmd: '2026-02-01',
        leapYearMode: 'fixed-365',
      });
      const negRate = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: 100000,
        annualRateBps: -1,
        dueDateYmd: '2026-01-01',
        asOfDateYmd: '2026-02-01',
        leapYearMode: 'fixed-365',
      });
      const zeroStamp = statutoryClaimCalculator.calculateCourtStampFee(0);
      const negStamp = statutoryClaimCalculator.calculateCourtStampFee(-100);

      // Assert
      for (const failure of [negPrincipal, floatPrincipal, negRate, zeroStamp, negStamp]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #2/#3] D13-F02: 起算日>基準日は遅延日数0・遅延損害金0円とし、不正暦日 2025-02-29 は INVALID_INPUT を返す', () => {
      // Act
      const notYetDue = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: 300000,
        annualRateBps: 300,
        dueDateYmd: '2026-06-01',
        asOfDateYmd: '2026-05-01',
        leapYearMode: 'fixed-365',
      });
      const badDate = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: 300000,
        annualRateBps: 300,
        dueDateYmd: '2025-02-29',
        asOfDateYmd: '2026-05-01',
        leapYearMode: 'fixed-365',
      });

      // Assert
      expect(notYetDue.ok).toBe(true);
      if (notYetDue.ok) {
        expect(notYetDue.value.overdueDays).toBe(0);
        expect(notYetDue.value.delayDamagesYen).toBe(0);
        expect(notYetDue.value.totalClaimYen).toBe(300000);
      }
      expect(badDate.ok).toBe(false);
      if (!badDate.ok) {
        expect(badDate.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #10] D13-F03: 1億円規模の遅延損害金計算で浮動小数誤差ゼロの厳密整数結果を返す', () => {
      // Act
      const result = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: 100_000_000,
        annualRateBps: 300,
        dueDateYmd: '2025-01-01',
        asOfDateYmd: '2025-04-11',
        leapYearMode: 'fixed-365',
      });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.overdueDays).toBe(100);
        // floor(100_000_000 * 300 * 100 / (10_000 * 365)) = 821,917
        expect(result.value.delayDamagesYen).toBe(821917);
        expect(result.value.totalClaimYen).toBe(100821917);
      }
    });
  });
});
