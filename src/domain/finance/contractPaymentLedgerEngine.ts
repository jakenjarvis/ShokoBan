/**
 * 実装 D-12: ContractPaymentLedgerEngine
 * 参照IF定義書: docs/interfaces/D12-contract-payment-ledger-engine.md
 * 所属抽象層: pure-logic-boundary (domain-finance)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import type {
  ActualTransaction,
  ContractPaymentLedgerEngine,
  PassbookImportDirection,
  PassbookRow,
  PassbookStatementRow,
  PassbookTransactionCandidate,
  PaymentScheduleType,
  ReconciledScheduleRow,
  ScheduledTransaction,
} from './contractPaymentLedgerEngine.contract';

const YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_INSTALLMENTS = 600;
const BASIS_REF_PATTERN = /^(?:E-\d{3,}|MSG-\d{8}-\d{4}|DOC-\d{3,})(?:#[A-Za-z0-9_-]+)?$/;
const TERMINATION_CLAUSE_PATTERN = /^(?:(?:E-\d{3,}|DOC-\d{3,}|MSG-\d{8}-\d{4}))?#clause[1-9]\d*$/;
const AGREEMENT_ID_PATTERN = /^AGR-\d{3,}$/;
const ACTOR_ID_PATTERN = /^ACT-\d{3,}$/;
const EVIDENCE_ID_PATTERN = /^E-\d{3,}$/;

const VALID_SCHEDULE_TYPES: ReadonlySet<PaymentScheduleType> = new Set([
  'unset',
  'installment',
  'lump-sum',
  'monthly-recurring',
  'milestone',
  'on-demand',
  'other',
]);
const VALID_IMPORT_DIRECTIONS: ReadonlySet<PassbookImportDirection> = new Set([
  'deposits-only',
  'withdrawals-only',
  'both',
]);
const VALID_ACTUAL_KINDS: ReadonlySet<ActualTransaction['kind']> = new Set([
  'actual-payment',
  'partial-payment',
  'advance-or-refund',
]);

const WITHDRAWAL_HINT_PATTERN = /出金|引落|支払|払戻|振替/;
const HEADER_HINT_PATTERN = /日付|摘要|残高|入金|出金|date|balance/i;
const GREGORIAN_DATE_TOKEN = /(\d{4})[./-](\d{1,2})[./-](\d{1,2})|(\d{4})年(\d{1,2})月(\d{1,2})日/;
const ERA_DATE_TOKEN =
  /(?:R|令和)(\d+|元)(?:[./-](\d{1,2})[./-](\d{1,2})|年(\d{1,2})月(\d{1,2})日)|(?:H|平成)(\d+|元)(?:[./-](\d{1,2})[./-](\d{1,2})|年(\d{1,2})月(\d{1,2})日)/i;
const AMOUNT_TOKEN_PATTERN = /[+-]?(?:¥)?\d[\d,]*(?:\.\d+)?(?:円)?/g;
const FIRST_AMOUNT_TOKEN_PATTERN = /[+-]?(?:¥)?\d[\d,]*(?:\.\d+)?(?:円)?/;
const STRICT_NON_NEGATIVE_YEN_PATTERN = /^(?:¥)?\d[\d,]*(?:円)?$/;

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

function isNonNegativeSafeInt(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInt(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1;
}

function parseStrictYmd(
  ymd: string,
): { readonly year: number; readonly month: number; readonly day: number } | null {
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
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function formatYmd(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function validateOptionalActorPair(payerActorId?: string, payeeActorId?: string): Result<void> {
  if (payerActorId !== undefined && !ACTOR_ID_PATTERN.test(payerActorId)) {
    return err('INVALID_INPUT', '支払者 ID (payerActorId) は ACT-NNN 形式である必要があります。');
  }
  if (payeeActorId !== undefined && !ACTOR_ID_PATTERN.test(payeeActorId)) {
    return err('INVALID_INPUT', '受取者 ID (payeeActorId) は ACT-NNN 形式である必要があります。');
  }
  if (payerActorId !== undefined && payeeActorId !== undefined && payerActorId === payeeActorId) {
    return err(
      'INVALID_INPUT',
      '支払者 (payerActorId) と受取者 (payeeActorId) は同一人物にできません。',
    );
  }
  return ok(undefined);
}

function normalizePassbookLine(rawLine: string): string {
  return rawLine
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/，/g, ',')
    .replace(/．/g, '.')
    .replace(/／/g, '/')
    .replace(/[－−]/g, '-')
    .replace(/￥/g, '¥')
    .replace(/\u3000/g, ' ')
    .trim();
}

function unquoteTsvCell(rawCell: string): string {
  const trimmed = rawCell.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/""/g, '"').trim();
  }
  return trimmed;
}

function parseRfc4180CsvCells(rawLine: string): readonly string[] | null {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < rawLine.length; i += 1) {
    const ch = rawLine[i];
    if (inQuotes) {
      if (ch === '"') {
        if (rawLine[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"' && current.trim().length === 0) {
      inQuotes = true;
      current = '';
      continue;
    }
    if (ch === ',' || ch === '，') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }

  if (inQuotes) {
    return null;
  }
  cells.push(current.trim());
  return cells;
}

function extractNormalizedDate(
  line: string,
): { readonly ymd: string; readonly endIndex: number } | { readonly invalidDate: true } | null {
  const greg = GREGORIAN_DATE_TOKEN.exec(line);
  if (greg) {
    const year = Number(greg[1] ?? greg[4]);
    const month = Number(greg[2] ?? greg[5]);
    const day = Number(greg[3] ?? greg[6]);
    const candidate = formatYmd(year, month, day);
    if (!parseStrictYmd(candidate)) {
      return { invalidDate: true };
    }
    return { ymd: candidate, endIndex: greg.index + greg[0].length };
  }

  const era = ERA_DATE_TOKEN.exec(line);
  if (era) {
    const isReiwa = era[1] !== undefined;
    const rawEraYear = isReiwa ? era[1] : era[6];
    const eraYearNum = rawEraYear === '元' ? 1 : Number(rawEraYear);
    const year = (isReiwa ? 2018 : 1988) + eraYearNum;
    const month = Number(isReiwa ? (era[2] ?? era[4]) : (era[7] ?? era[9]));
    const day = Number(isReiwa ? (era[3] ?? era[5]) : (era[8] ?? era[10]));
    const candidate = formatYmd(year, month, day);
    if (!parseStrictYmd(candidate)) {
      return { invalidDate: true };
    }
    return { ymd: candidate, endIndex: era.index + era[0].length };
  }

  return null;
}

function parseStrictYenCell(rawCell: string, lineNumber: number): Result<number> {
  const cleaned = normalizePassbookLine(rawCell);
  if (cleaned === '' || cleaned === '-') {
    return ok(0);
  }
  if (!STRICT_NON_NEGATIVE_YEN_PATTERN.test(cleaned)) {
    return err(
      'INVALID_INPUT',
      `${lineNumber}行目の金額 "${cleaned}" は非負の整数円である必要があります。`,
    );
  }
  const value = Number(cleaned.replace(/[¥,円]/g, ''));
  if (!isNonNegativeSafeInt(value)) {
    return err('INVALID_INPUT', `${lineNumber}行目の金額が安全な整数範囲を超えています。`);
  }
  return ok(value);
}

function parseDelimitedStatementRow(
  rawLine: string,
  lineNumber: number,
  rowIndex: number,
): Result<PassbookStatementRow> | null {
  const trimmed = rawLine.trim();
  const hasTab = trimmed.includes('\t');
  if (!hasTab && !trimmed.includes(',') && !trimmed.includes('，')) {
    return null;
  }

  const rawCells = hasTab ? trimmed.split('\t').map(unquoteTsvCell) : parseRfc4180CsvCells(trimmed);
  if (!rawCells || rawCells.length < 4) {
    return null;
  }

  const dateRes = extractNormalizedDate(normalizePassbookLine(rawCells[0] ?? ''));
  if (dateRes === null) {
    return null;
  }
  if ('invalidDate' in dateRes) {
    return err('INVALID_INPUT', `${lineNumber}行目の日付が実在する暦日ではありません。`);
  }

  const hasMemoCol = rawCells.length >= 5;
  const memo = hasMemoCol ? (rawCells[1] ?? '').trim() : '';
  const depCell = hasMemoCol ? (rawCells[2] ?? '') : (rawCells[1] ?? '');
  const wdCell = hasMemoCol ? (rawCells[3] ?? '') : (rawCells[2] ?? '');
  const balCell = hasMemoCol ? (rawCells[4] ?? '') : (rawCells[3] ?? '');

  const depositRes = parseStrictYenCell(depCell, lineNumber);
  if (!depositRes.ok) return depositRes;
  const withdrawalRes = parseStrictYenCell(wdCell, lineNumber);
  if (!withdrawalRes.ok) return withdrawalRes;
  const balanceRes = parseStrictYenCell(balCell, lineNumber);
  if (!balanceRes.ok) return balanceRes;

  return ok({
    rowIndex,
    dateYmd: dateRes.ymd,
    depositYen: depositRes.value,
    withdrawalYen: withdrawalRes.value,
    statedBalanceYen: balanceRes.value,
    memo,
  });
}

function extractFreeformMemo(remainder: string): string {
  const firstAmountMatch = FIRST_AMOUNT_TOKEN_PATTERN.exec(remainder);
  if (!firstAmountMatch) {
    return remainder.trim();
  }
  return remainder.slice(0, firstAmountMatch.index).replace(/\s+/g, ' ').trim();
}

function parseFreeformStatementRow(
  normalizedLine: string,
  lineNumber: number,
  rowIndex: number,
): Result<PassbookStatementRow> | null {
  const dateRes = extractNormalizedDate(normalizedLine);
  if (dateRes === null) {
    return null;
  }
  if ('invalidDate' in dateRes) {
    return err('INVALID_INPUT', `${lineNumber}行目の日付が実在する暦日ではありません。`);
  }

  const remainder = normalizedLine.slice(dateRes.endIndex);
  const rawTokens = remainder.match(AMOUNT_TOKEN_PATTERN) ?? [];
  if (rawTokens.length < 2) {
    return err('INVALID_INPUT', `${lineNumber}行目に金額・残高の数値が不足しています。`);
  }

  const parsedAmounts: number[] = [];
  for (const token of rawTokens) {
    const parsed = parseStrictYenCell(token, lineNumber);
    if (!parsed.ok) {
      return parsed;
    }
    parsedAmounts.push(parsed.value);
  }

  const memo = extractFreeformMemo(remainder);

  if (parsedAmounts.length >= 3) {
    const tail = parsedAmounts.slice(-3);
    return ok({
      rowIndex,
      dateYmd: dateRes.ymd,
      depositYen: tail[0] ?? 0,
      withdrawalYen: tail[1] ?? 0,
      statedBalanceYen: tail[2] ?? 0,
      memo,
    });
  }

  const amount = parsedAmounts[0] ?? 0;
  const statedBalanceYen = parsedAmounts[1] ?? 0;
  const isWithdrawal = WITHDRAWAL_HINT_PATTERN.test(remainder);
  return ok({
    rowIndex,
    dateYmd: dateRes.ymd,
    depositYen: isWithdrawal ? 0 : amount,
    withdrawalYen: isWithdrawal ? amount : 0,
    statedBalanceYen,
    memo,
  });
}

function parseStatementRowsInternal(rawText: string): Result<readonly PassbookStatementRow[]> {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return err('INVALID_INPUT', '通帳 OCR / CSV テキストが空です。');
  }

  const withoutBom = rawText.startsWith('\uFEFF') ? rawText.slice(1) : rawText;
  const lines = withoutBom.split(/\r?\n/);
  const rows: PassbookStatementRow[] = [];

  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = (lines[idx] ?? '').trim();
    if (rawLine.length === 0) {
      continue;
    }

    const lineNumber = idx + 1;
    const nextRowIndex = rows.length + 1;

    const delimited = parseDelimitedStatementRow(rawLine, lineNumber, nextRowIndex);
    if (delimited !== null) {
      if (!delimited.ok) return delimited;
      rows.push(delimited.value);
      continue;
    }

    const normalized = normalizePassbookLine(rawLine);
    const freeform = parseFreeformStatementRow(normalized, lineNumber, nextRowIndex);
    if (freeform !== null) {
      if (!freeform.ok) return freeform;
      rows.push(freeform.value);
      continue;
    }

    if (!HEADER_HINT_PATTERN.test(normalized)) {
      return err(
        'INVALID_INPUT',
        `${lineNumber}行目から有効な日付・金額の通帳明細を解析できませんでした。`,
      );
    }
  }

  if (rows.length === 0) {
    return err('INVALID_INPUT', '解析可能な通帳明細行が 1 件も見つかりませんでした。');
  }

  return ok(rows);
}

export const contractPaymentLedgerEngine: ContractPaymentLedgerEngine = {
  expandPaymentSchedule(spec): Result<readonly ScheduledTransaction[]> {
    if (spec.agreementId.trim().length === 0) {
      return err('INVALID_INPUT', '契約 ID (agreementId) は空にできません。');
    }
    const start = parseStrictYmd(spec.startDateYmd);
    if (!start) {
      return err(
        'INVALID_INPUT',
        '開始日 (startDateYmd) が実在する YYYY-MM-DD 形式ではありません。',
      );
    }

    const scheduleType: PaymentScheduleType = spec.scheduleType ?? 'installment';
    if (!VALID_SCHEDULE_TYPES.has(scheduleType)) {
      return err(
        'INVALID_INPUT',
        '支払形態 (scheduleType) は定義された 7 種別のいずれかである必要があります。',
      );
    }
    if (
      !Number.isSafeInteger(spec.installmentCount) ||
      spec.installmentCount < 1 ||
      spec.installmentCount > MAX_INSTALLMENTS
    ) {
      return err('INVALID_INPUT', `分割回数は 1〜${MAX_INSTALLMENTS} の整数である必要があります。`);
    }
    if (scheduleType === 'lump-sum' && spec.installmentCount !== 1) {
      return err('INVALID_INPUT', '一括払い (lump-sum) の分割回数は 1 固定である必要があります。');
    }
    if (
      !Number.isSafeInteger(spec.monthlyDueDay) ||
      spec.monthlyDueDay < 1 ||
      spec.monthlyDueDay > 31
    ) {
      return err(
        'INVALID_INPUT',
        '毎月の約定日 (monthlyDueDay) は 1〜31 の整数である必要があります。',
      );
    }
    if (!isPositiveSafeInt(spec.amountYenPerInstallment)) {
      return err('INVALID_INPUT', '1回あたり金額は 1 円以上の安全な整数である必要があります。');
    }

    if (spec.maturityDateYmd !== undefined && spec.maturityDateYmd !== null) {
      if (!parseStrictYmd(spec.maturityDateYmd)) {
        return err(
          'INVALID_INPUT',
          '満期日 (maturityDateYmd) が実在する YYYY-MM-DD 形式ではありません。',
        );
      }
      if (spec.maturityDateYmd < spec.startDateYmd) {
        return err(
          'INVALID_INPUT',
          '満期日 (maturityDateYmd) は開始日 (startDateYmd) 以降である必要があります。',
        );
      }
    }

    if (spec.basisRef !== undefined && !BASIS_REF_PATTERN.test(spec.basisRef)) {
      return err(
        'INVALID_INPUT',
        '根拠証跡 ID (basisRef) は E-NNN / MSG-YYYYMMDD-NNNN / DOC-NNN（任意サブアンカー付）形式である必要があります。',
      );
    }
    if (
      spec.terminationClauseRef !== undefined &&
      !TERMINATION_CLAUSE_PATTERN.test(spec.terminationClauseRef)
    ) {
      return err(
        'INVALID_INPUT',
        '解除条項アンカー (terminationClauseRef) は #clause1 以上の形式（例: E-001#clause5 / #clause5）である必要があります。',
      );
    }

    const actorCheck = validateOptionalActorPair(spec.payerActorId, spec.payeeActorId);
    if (!actorCheck.ok) {
      return actorCheck;
    }

    const baseMonthSerial = start.year * 12 + (start.month - 1);
    const schedules: ScheduledTransaction[] = [];

    for (let offset = 0; offset < spec.installmentCount; offset += 1) {
      const monthSerial = baseMonthSerial + offset;
      const targetYear = Math.floor(monthSerial / 12);
      const targetMonth = (monthSerial % 12) + 1;
      const clampedDay = Math.min(spec.monthlyDueDay, daysInCalendarMonth(targetYear, targetMonth));
      const dueDateYmd = formatYmd(targetYear, targetMonth, clampedDay);

      if (
        spec.maturityDateYmd !== undefined &&
        spec.maturityDateYmd !== null &&
        dueDateYmd > spec.maturityDateYmd
      ) {
        return err(
          'INVALID_INPUT',
          `展開された支払予定日 (${dueDateYmd}) が満期日 (${spec.maturityDateYmd}) を超過しています。`,
        );
      }

      const ymdCompact = dueDateYmd.replace(/-/g, '');
      const seq = String(offset + 1).padStart(4, '0');

      schedules.push({
        txId: `TX-${ymdCompact}-${seq}`,
        agreementId: spec.agreementId,
        installmentIndex: offset + 1,
        dueDateYmd,
        expectedAmountYen: spec.amountYenPerInstallment,
      });
    }

    return ok(schedules);
  },

  parsePassbookStatement(rawText: string): Result<readonly PassbookStatementRow[]> {
    return parseStatementRowsInternal(rawText);
  },

  parsePassbookOcrText(rawText: string): Result<readonly PassbookRow[]> {
    const parsed = parseStatementRowsInternal(rawText);
    if (!parsed.ok) {
      return parsed;
    }
    return ok(
      parsed.value.map(({ rowIndex, dateYmd, depositYen, withdrawalYen, statedBalanceYen }) => ({
        rowIndex,
        dateYmd,
        depositYen,
        withdrawalYen,
        statedBalanceYen,
      })),
    );
  },

  auditPassbookBalances(openingBalanceYen, rows) {
    if (!Number.isSafeInteger(openingBalanceYen)) {
      return err('INVALID_INPUT', '期首残高は安全な整数円である必要があります。');
    }

    const discrepancyRowIndexes: number[] = [];
    let runningBalance = openingBalanceYen;

    for (const row of rows) {
      if (!parseStrictYmd(row.dateYmd)) {
        return err('INVALID_INPUT', `行 ${row.rowIndex} の日付が不正です。`);
      }
      if (
        !isNonNegativeSafeInt(row.depositYen) ||
        !isNonNegativeSafeInt(row.withdrawalYen) ||
        !Number.isSafeInteger(row.statedBalanceYen)
      ) {
        return err(
          'INVALID_INPUT',
          `行 ${row.rowIndex} の金額または残高が安全な整数ではありません。`,
        );
      }

      const expectedBalance = runningBalance + row.depositYen - row.withdrawalYen;
      if (expectedBalance !== row.statedBalanceYen) {
        discrepancyRowIndexes.push(row.rowIndex);
      }
      runningBalance = row.statedBalanceYen;
    }

    return ok({
      balanced: discrepancyRowIndexes.length === 0,
      discrepancyRowIndexes,
    });
  },

  buildTransactionsFromPassbookRows(
    rows,
    options,
  ): Result<readonly PassbookTransactionCandidate[]> {
    if (!Array.isArray(rows) || rows.length === 0) {
      return err('INVALID_INPUT', '変換対象の通帳明細行が空です。');
    }
    if (!VALID_IMPORT_DIRECTIONS.has(options.direction)) {
      return err(
        'INVALID_INPUT',
        '取込方向 (direction) は deposits-only / withdrawals-only / both のいずれかである必要があります。',
      );
    }
    if (
      options.sourceEvidenceId !== undefined &&
      !EVIDENCE_ID_PATTERN.test(options.sourceEvidenceId)
    ) {
      return err(
        'INVALID_INPUT',
        '根拠証跡 ID (sourceEvidenceId) は E-NNN 形式である必要があります。',
      );
    }
    if (options.agreementId !== undefined && !AGREEMENT_ID_PATTERN.test(options.agreementId)) {
      return err('INVALID_INPUT', '契約 ID (agreementId) は AGR-NNN 形式である必要があります。');
    }

    const actorCheck = validateOptionalActorPair(options.payerActorId, options.payeeActorId);
    if (!actorCheck.ok) {
      return actorCheck;
    }

    const depositKind: ActualTransaction['kind'] = options.depositKind ?? 'actual-payment';
    const withdrawalKind: ActualTransaction['kind'] = options.withdrawalKind ?? 'advance-or-refund';
    if (!VALID_ACTUAL_KINDS.has(depositKind) || !VALID_ACTUAL_KINDS.has(withdrawalKind)) {
      return err('INVALID_INPUT', '取引種別 (depositKind / withdrawalKind) が不正です。');
    }

    const includeDeposits = options.direction === 'deposits-only' || options.direction === 'both';
    const includeWithdrawals =
      options.direction === 'withdrawals-only' || options.direction === 'both';

    const candidates: PassbookTransactionCandidate[] = [];

    for (const row of rows) {
      if (!isPositiveSafeInt(row.rowIndex)) {
        return err(
          'INVALID_INPUT',
          '通帳明細の行番号 (rowIndex) は 1 以上の整数である必要があります。',
        );
      }
      if (!parseStrictYmd(row.dateYmd)) {
        return err('INVALID_INPUT', `行 ${row.rowIndex} の日付が実在する暦日ではありません。`);
      }
      if (
        !isNonNegativeSafeInt(row.depositYen) ||
        !isNonNegativeSafeInt(row.withdrawalYen) ||
        !Number.isSafeInteger(row.statedBalanceYen)
      ) {
        return err('INVALID_INPUT', `行 ${row.rowIndex} の金額または残高が不正な数値です。`);
      }

      const evidenceSubAnchor = options.sourceEvidenceId
        ? `${options.sourceEvidenceId}#row${row.rowIndex}`
        : undefined;
      const memo = typeof row.memo === 'string' ? row.memo.trim() : '';

      const sharedFields = {
        rowIndex: row.rowIndex,
        actualDateYmd: row.dateYmd,
        ...(options.agreementId !== undefined ? { agreementId: options.agreementId } : {}),
        ...(options.payerActorId !== undefined ? { payerActorId: options.payerActorId } : {}),
        ...(options.payeeActorId !== undefined ? { payeeActorId: options.payeeActorId } : {}),
        ...(evidenceSubAnchor !== undefined ? { evidenceSubAnchor } : {}),
        memo,
      };

      if (includeDeposits && row.depositYen > 0) {
        candidates.push({
          ...sharedFields,
          amountYen: row.depositYen,
          flow: 'deposit',
          kind: depositKind,
        });
      }

      if (includeWithdrawals && row.withdrawalYen > 0) {
        candidates.push({
          ...sharedFields,
          amountYen: row.withdrawalYen,
          flow: 'withdrawal',
          kind: withdrawalKind,
        });
      }
    }

    if (candidates.length === 0) {
      return err(
        'INVALID_INPUT',
        '指定された取込方向で登録対象となる正整数円の入出金明細が 0 件でした。',
      );
    }

    return ok(candidates);
  },

  reconcileMn(schedules, actuals, allocations) {
    const scheduleById = new Map<string, ScheduledTransaction>();
    for (const schedule of schedules) {
      if (!isNonNegativeSafeInt(schedule.expectedAmountYen)) {
        return err('INVALID_INPUT', `予定取引 ${schedule.txId} の金額が不正です。`);
      }
      if (!parseStrictYmd(schedule.dueDateYmd)) {
        return err('INVALID_INPUT', `予定取引 ${schedule.txId} の期日が不正です。`);
      }
      scheduleById.set(schedule.txId, schedule);
    }

    const actualById = new Map<string, (typeof actuals)[number]>();
    for (const actual of actuals) {
      if (!isNonNegativeSafeInt(actual.amountYen)) {
        return err('INVALID_INPUT', `実績取引 ${actual.txId} の金額が不正です。`);
      }
      if (!parseStrictYmd(actual.actualDateYmd)) {
        return err('INVALID_INPUT', `実績取引 ${actual.txId} の日付が不正です。`);
      }
      if (actual.agreementId !== undefined && !AGREEMENT_ID_PATTERN.test(actual.agreementId)) {
        return err(
          'INVALID_INPUT',
          `実績取引 ${actual.txId} の契約 ID (${actual.agreementId}) は AGR-NNN 形式である必要があります。`,
        );
      }
      const actorCheck = validateOptionalActorPair(actual.payerActorId, actual.payeeActorId);
      if (!actorCheck.ok) {
        return actorCheck;
      }
      actualById.set(actual.txId, actual);
    }

    const paidBySchedule = new Map<string, number>();
    const latestActualDateBySchedule = new Map<string, string>();
    const allocatedByActual = new Map<string, number>();

    for (const allocation of allocations) {
      if (!isNonNegativeSafeInt(allocation.allocatedYen)) {
        return err('INVALID_INPUT', '充当金額は 0 以上の安全な整数円である必要があります。');
      }

      const schedule = scheduleById.get(allocation.scheduledTxId);
      if (!schedule) {
        return err(
          'INVARIANT_VIOLATION',
          `存在しない予定取引 ID (${allocation.scheduledTxId}) への充当はできません。`,
        );
      }

      const actual = actualById.get(allocation.actualTxId);
      if (!actual) {
        return err(
          'INVARIANT_VIOLATION',
          `存在しない実績取引 ID (${allocation.actualTxId}) からの充当はできません。`,
        );
      }

      const nextSchedulePaid = (paidBySchedule.get(schedule.txId) ?? 0) + allocation.allocatedYen;
      if (nextSchedulePaid > schedule.expectedAmountYen) {
        return err(
          'INVARIANT_VIOLATION',
          `予定取引 ${schedule.txId} の予定金額を超過する充当が指定されました。`,
        );
      }

      const nextActualUsed = (allocatedByActual.get(actual.txId) ?? 0) + allocation.allocatedYen;
      if (nextActualUsed > actual.amountYen) {
        return err(
          'INVARIANT_VIOLATION',
          `実績取引 ${actual.txId} の実績金額を超過する充当が指定されました。`,
        );
      }

      paidBySchedule.set(schedule.txId, nextSchedulePaid);
      allocatedByActual.set(actual.txId, nextActualUsed);

      const prevLatest = latestActualDateBySchedule.get(schedule.txId);
      if (!prevLatest || actual.actualDateYmd > prevLatest) {
        latestActualDateBySchedule.set(schedule.txId, actual.actualDateYmd);
      }
    }

    let totalExpectedYen = 0;
    let totalPaidYen = 0;
    const rows: ReconciledScheduleRow[] = [];

    for (const schedule of schedules) {
      const paidAmountYen = paidBySchedule.get(schedule.txId) ?? 0;
      const unpaidAmountYen = schedule.expectedAmountYen - paidAmountYen;
      const status: ReconciledScheduleRow['status'] =
        unpaidAmountYen === 0 ? 'paid' : paidAmountYen > 0 ? 'partial' : 'unpaid';

      totalExpectedYen += schedule.expectedAmountYen;
      totalPaidYen += paidAmountYen;

      rows.push({
        scheduledTxId: schedule.txId,
        dueDateYmd: schedule.dueDateYmd,
        expectedAmountYen: schedule.expectedAmountYen,
        paidAmountYen,
        unpaidAmountYen,
        status,
        latestActualDateYmd: latestActualDateBySchedule.get(schedule.txId) ?? null,
      });
    }

    const unallocatedActualYenByTx: Record<string, number> = {};
    for (const actual of actuals) {
      const used = allocatedByActual.get(actual.txId) ?? 0;
      unallocatedActualYenByTx[actual.txId] = actual.amountYen - used;
    }

    return ok({
      rows,
      totalExpectedYen,
      totalPaidYen,
      totalUnpaidYen: totalExpectedYen - totalPaidYen,
      unallocatedActualYenByTx,
    });
  },
};
