/**
 * IF契約 D-13: StatutoryClaimCalculator
 * 参照IF定義書: docs/interfaces/D13-statutory-claim-calculator.md
 * 所属抽象層: pure-logic-boundary (domain-finance)
 */
import type { Result } from '../common/contracts';

export type LeapYearDayCountMode = 'fixed-365' | 'actual-year-days';

export interface DelayDamagesInput {
  readonly principalYen: number;
  readonly annualRateBps: number;
  readonly dueDateYmd: string;
  readonly asOfDateYmd: string;
  readonly leapYearMode: LeapYearDayCountMode;
}

export interface DelayDamagesResult {
  readonly overdueDays: number;
  readonly delayDamagesYen: number;
  readonly totalClaimYen: number;
}

export interface SmallClaimsCapEvaluation {
  readonly totalAmountYen: number;
  readonly capYen: 600000;
  readonly exceedsCap: boolean;
  readonly excessYen: number;
  readonly guidanceNote: string;
}

export interface StatutoryClaimCalculator {
  calculateDelayDamages(input: DelayDamagesInput): Result<DelayDamagesResult>;
  evaluateSmallClaimsCap(principalClaimYen: number): Result<SmallClaimsCapEvaluation>;
  calculateCourtStampFee(
    claimAmountYen: number,
  ): Result<{ readonly claimAmountYen: number; readonly stampFeeYen: number }>;
}
