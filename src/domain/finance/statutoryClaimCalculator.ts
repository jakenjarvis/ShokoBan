/**
 * 実装 D-13: StatutoryClaimCalculator
 * 参照IF定義書: docs/interfaces/D13-statutory-claim-calculator.md
 * 所属抽象層: pure-logic-boundary (domain-finance)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import type {
  DelayDamagesResult,
  SmallClaimsCapEvaluation,
  StatutoryClaimCalculator,
} from './statutoryClaimCalculator.contract';

const YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
const SMALL_CLAIMS_CAP_YEN = 600_000 as const;
const MAX_ANNUAL_RATE_BPS = 20_000;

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

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function countNormalAndLeapOverdueDays(
  dueUtcMs: number,
  asOfUtcMs: number,
): { readonly normalDays: number; readonly leapDays: number } {
  const startMs = dueUtcMs + MS_PER_DAY;
  const startYear = new Date(startMs).getUTCFullYear();
  const endYear = new Date(asOfUtcMs).getUTCFullYear();

  let normalDays = 0;
  let leapDays = 0;

  for (let year = startYear; year <= endYear; year += 1) {
    const yearStartMs = Date.UTC(year, 0, 1);
    const yearEndMs = Date.UTC(year, 11, 31);
    const segStart = Math.max(startMs, yearStartMs);
    const segEnd = Math.min(asOfUtcMs, yearEndMs);
    if (segEnd < segStart) {
      continue;
    }
    const segDays = Math.floor((segEnd - segStart) / MS_PER_DAY) + 1;
    if (isLeapYear(year)) {
      leapDays += segDays;
    } else {
      normalDays += segDays;
    }
  }

  return { normalDays, leapDays };
}

export const statutoryClaimCalculator: StatutoryClaimCalculator = {
  calculateDelayDamages(input): Result<DelayDamagesResult> {
    if (!Number.isSafeInteger(input.principalYen) || input.principalYen < 0) {
      return err('INVALID_INPUT', '元本金額は 0 以上の安全な整数円である必要があります。');
    }
    if (
      !Number.isSafeInteger(input.annualRateBps) ||
      input.annualRateBps < 0 ||
      input.annualRateBps > MAX_ANNUAL_RATE_BPS
    ) {
      return err(
        'INVALID_INPUT',
        `年率 (annualRateBps) は 0〜${MAX_ANNUAL_RATE_BPS} bps の整数である必要があります。`,
      );
    }
    if (input.leapYearMode !== 'fixed-365' && input.leapYearMode !== 'actual-year-days') {
      return err('INVALID_INPUT', '未対応のうるう年計算モードです。');
    }

    const due = parseStrictYmd(input.dueDateYmd);
    const asOf = parseStrictYmd(input.asOfDateYmd);
    if (!due || !asOf) {
      return err(
        'INVALID_INPUT',
        '弁済期日または計算基準日が実在する YYYY-MM-DD 形式ではありません。',
      );
    }

    const overdueDays = Math.floor((asOf.utcMs - due.utcMs) / MS_PER_DAY);
    if (overdueDays <= 0) {
      return ok({
        overdueDays: 0,
        delayDamagesYen: 0,
        totalClaimYen: input.principalYen,
      });
    }

    const principalBig = BigInt(input.principalYen);
    const rateBig = BigInt(input.annualRateBps);
    let damagesBig: bigint;

    if (input.leapYearMode === 'fixed-365') {
      damagesBig = (principalBig * rateBig * BigInt(overdueDays)) / (10_000n * 365n);
    } else {
      const { normalDays, leapDays } = countNormalAndLeapOverdueDays(due.utcMs, asOf.utcMs);
      const numerator =
        principalBig * rateBig * (BigInt(normalDays) * 366n + BigInt(leapDays) * 365n);
      const denominator = 10_000n * 365n * 366n;
      damagesBig = numerator / denominator;
    }

    const delayDamagesYen = Number(damagesBig);
    return ok({
      overdueDays,
      delayDamagesYen,
      totalClaimYen: input.principalYen + delayDamagesYen,
    });
  },

  evaluateSmallClaimsCap(principalClaimYen): Result<SmallClaimsCapEvaluation> {
    if (!Number.isSafeInteger(principalClaimYen) || principalClaimYen < 0) {
      return err('INVALID_INPUT', '請求金額は 0 以上の安全な整数円である必要があります。');
    }

    const exceedsCap = principalClaimYen > SMALL_CLAIMS_CAP_YEN;
    const excessYen = exceedsCap ? principalClaimYen - SMALL_CLAIMS_CAP_YEN : 0;
    const guidanceNote = exceedsCap
      ? `請求額が少額訴訟の上限（60万円）を ${excessYen.toLocaleString('ja-JP')} 円超過しています。60万円の範囲内での一部請求または簡易裁判所（140万円以下）・地方裁判所での通常訴訟をご検討ください（最終判断は裁判所・弁護士へご確認ください）。`
      : '請求額は少額訴訟の上限（60万円以下）の範囲内です。利用要件の最終確認は簡易裁判所・弁護士へご確認ください。';

    return ok({
      totalAmountYen: principalClaimYen,
      capYen: SMALL_CLAIMS_CAP_YEN,
      exceedsCap,
      excessYen,
      guidanceNote,
    });
  },

  calculateCourtStampFee(claimAmountYen) {
    if (!Number.isSafeInteger(claimAmountYen) || claimAmountYen <= 0) {
      return err('INVALID_INPUT', '訴額は 1 円以上の安全な整数円である必要があります。');
    }

    let stampFeeYen: number;
    if (claimAmountYen <= 1_000_000) {
      stampFeeYen = Math.ceil(claimAmountYen / 100_000) * 1_000;
    } else if (claimAmountYen <= 5_000_000) {
      stampFeeYen = 10_000 + Math.ceil((claimAmountYen - 1_000_000) / 200_000) * 1_000;
    } else if (claimAmountYen <= 10_000_000) {
      stampFeeYen = 30_000 + Math.ceil((claimAmountYen - 5_000_000) / 500_000) * 2_000;
    } else if (claimAmountYen <= 1_000_000_000) {
      stampFeeYen = 50_000 + Math.ceil((claimAmountYen - 10_000_000) / 1_000_000) * 3_000;
    } else if (claimAmountYen <= 5_000_000_000) {
      stampFeeYen = 3_020_000 + Math.ceil((claimAmountYen - 1_000_000_000) / 5_000_000) * 10_000;
    } else {
      stampFeeYen = 11_020_000 + Math.ceil((claimAmountYen - 5_000_000_000) / 10_000_000) * 10_000;
    }

    return ok({ claimAmountYen, stampFeeYen });
  },
};
