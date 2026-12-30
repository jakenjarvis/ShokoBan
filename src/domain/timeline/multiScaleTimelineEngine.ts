/**
 * 実装 D-14: MultiScaleTimelineEngine
 * 参照IF定義書: docs/interfaces/D14-multi-scale-timeline-engine.md
 * 所属抽象層: pure-logic-boundary (domain-timeline)
 */
import type {
  CalendarDatePrecision,
  DatePrecision,
  DomainErrorCode,
  Result,
  TemporalBound,
  TemporalExpression,
} from '../common/contracts';
import {
  type AdaptiveDurationLabel,
  type EdgeToTemporalSyncInput,
  type EdgeToTemporalSyncPatch,
  type EffectiveTemporalResolutionInput,
  type EstimatedDateRange,
  type MultiScaleTimelineEngine,
  type ProjectedTimelineEntry,
  TEMPORAL_SYNC_EDGE_KINDS,
  type TemporalSyncEdgeCreateSpec,
  type TemporalSyncEdgeSnapshot,
  type TemporalToEdgeSyncInput,
  type TemporalToEdgeSyncPlan,
  type TimelineProjectionItem,
} from './multiScaleTimelineEngine.contract';

const LEXO_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const LEXO_RADIX = LEXO_ALPHABET.length;
const CALENDAR_DATE_PRECISIONS = new Set<string>(['second', 'minute', 'day', 'month', 'year']);
const TEMPORAL_SYNC_EDGE_KIND_SET = new Set<string>(TEMPORAL_SYNC_EDGE_KINDS);

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string, field?: string): Result<never> {
  return { ok: false, error: field ? { code, message, field } : { code, message } };
}

function isCalendarDatePrecision(value: unknown): value is CalendarDatePrecision {
  return typeof value === 'string' && CALENDAR_DATE_PRECISIONS.has(value);
}

function isTemporalSyncEdgeKind(kind: string): boolean {
  return TEMPORAL_SYNC_EDGE_KIND_SET.has(kind);
}

function inferCalendarPrecisionFromText(text: string): CalendarDatePrecision | null {
  const trimmed = text.trim();
  if (/^\d{4}$/.test(trimmed)) return 'year';
  if (/^\d{4}-\d{2}$/.test(trimmed)) return 'month';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return 'day';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})?$/.test(trimmed)) return 'minute';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?$/.test(trimmed)) {
    return 'second';
  }
  return null;
}

function validateTemporalBoundInternal(
  rawBound: unknown,
  selfRefId: string | null,
): Result<TemporalBound> {
  if (!rawBound || typeof rawBound !== 'object' || Array.isArray(rawBound)) {
    return err('INVALID_INPUT', '日時境界（TemporalBound）はオブジェクトである必要があります。');
  }
  const bound = rawBound as Record<string, unknown>;
  if (bound.kind === 'date') {
    if (!isCalendarDatePrecision(bound.precision)) {
      return err('INVALID_INPUT', '日時境界の precision が不正です。');
    }
    if (typeof bound.dateText !== 'string' || bound.dateText.trim().length === 0) {
      return err('INVALID_INPUT', '日時境界の dateText が空です。');
    }
    const trimmedDate = bound.dateText.trim();
    if (!parsePrecisionBounds(trimmedDate, bound.precision)) {
      return err(
        'INVALID_INPUT',
        `日時境界の日付 (${trimmedDate}) が実在暦日または精度 (${bound.precision}) と整合しません。`,
      );
    }
    const displayLabel =
      typeof bound.displayLabel === 'string' && bound.displayLabel.trim().length > 0
        ? bound.displayLabel.trim()
        : undefined;
    return ok(
      displayLabel
        ? { kind: 'date', dateText: trimmedDate, precision: bound.precision, displayLabel }
        : { kind: 'date', dateText: trimmedDate, precision: bound.precision },
    );
  }
  if (bound.kind === 'entity') {
    if (typeof bound.refId !== 'string' || bound.refId.trim().length === 0) {
      return err('INVALID_INPUT', 'エンティティ境界の refId が空です。');
    }
    const trimmedRefId = bound.refId.trim();
    if (selfRefId && trimmedRefId === selfRefId) {
      return err('INVALID_INPUT', `自身 (${selfRefId}) を日時アンカーに指定できません。`);
    }
    return ok({ kind: 'entity', refId: trimmedRefId });
  }
  return err('INVALID_INPUT', `未知の TemporalBound 種別です: ${String(bound.kind)}`);
}

function validateTemporalExpressionInternal(
  rawExpression: unknown,
  selfRefId?: string | null,
): Result<TemporalExpression> {
  if (!rawExpression || typeof rawExpression !== 'object' || Array.isArray(rawExpression)) {
    return err(
      'INVALID_INPUT',
      '日時表現（TemporalExpression）はオブジェクトである必要があります。',
    );
  }
  const normalizedSelf =
    typeof selfRefId === 'string' && selfRefId.trim().length > 0 ? selfRefId.trim() : null;
  const expr = rawExpression as Record<string, unknown>;
  const kind = expr.kind;

  if (kind === 'unknown') {
    return ok({ kind: 'unknown' });
  }

  if (isCalendarDatePrecision(kind)) {
    if (typeof expr.dateText !== 'string' || expr.dateText.trim().length === 0) {
      return err('INVALID_INPUT', `暦日表現 (${kind}) の dateText が空です。`);
    }
    const trimmedDate = expr.dateText.trim();
    if (!parsePrecisionBounds(trimmedDate, kind)) {
      return err(
        'INVALID_INPUT',
        `暦日表現 (${trimmedDate}) が実在暦日または精度 (${kind}) と整合しません。`,
      );
    }
    const displayLabel =
      typeof expr.displayLabel === 'string' && expr.displayLabel.trim().length > 0
        ? expr.displayLabel.trim()
        : undefined;
    return ok(
      displayLabel
        ? { kind, dateText: trimmedDate, displayLabel }
        : { kind, dateText: trimmedDate },
    );
  }

  if (kind === 'between') {
    const lowerRes = validateTemporalBoundInternal(expr.lower, normalizedSelf);
    if (!lowerRes.ok) return lowerRes;
    const upperRes = validateTemporalBoundInternal(expr.upper, normalizedSelf);
    if (!upperRes.ok) return upperRes;
    const lower = lowerRes.value;
    const upper = upperRes.value;
    if (lower.kind === 'entity' && upper.kind === 'entity' && lower.refId === upper.refId) {
      return err('INVALID_INPUT', 'between の下限と上限に同一エンティティを指定できません。');
    }
    if (lower.kind === 'date' && upper.kind === 'date') {
      const lowerBounds = parsePrecisionBounds(lower.dateText, lower.precision);
      const upperBounds = parsePrecisionBounds(upper.dateText, upper.precision);
      if (!lowerBounds || !upperBounds || lowerBounds.minMs > upperBounds.maxMs) {
        return err('INVALID_INPUT', 'between の下限日時が上限日時より後になっています。');
      }
    }
    return ok({ kind: 'between', lower, upper });
  }

  if (kind === 'after') {
    const lowerRes = validateTemporalBoundInternal(expr.lower, normalizedSelf);
    if (!lowerRes.ok) return lowerRes;
    return ok({ kind: 'after', lower: lowerRes.value });
  }

  if (kind === 'before') {
    const upperRes = validateTemporalBoundInternal(expr.upper, normalizedSelf);
    if (!upperRes.ok) return upperRes;
    return ok({ kind: 'before', upper: upperRes.value });
  }

  if (kind === 'around') {
    const anchorRes = validateTemporalBoundInternal(expr.anchor, normalizedSelf);
    if (!anchorRes.ok) return anchorRes;
    return ok({ kind: 'around', anchor: anchorRes.value });
  }

  return err('INVALID_INPUT', `未知の日時表現種別です: ${String(kind)}`);
}

function formatTemporalBoundLabel(
  bound: TemporalBound,
  titleByRefId?: Readonly<Record<string, string>>,
): string {
  if (bound.kind === 'date') {
    return bound.displayLabel?.trim() || bound.dateText;
  }
  const title = titleByRefId?.[bound.refId]?.trim();
  return title && title.length > 0 ? title : '（基準記録なし）';
}

function formatTemporalExpressionLabelInternal(
  expression: TemporalExpression,
  titleByRefId?: Readonly<Record<string, string>>,
): string {
  switch (expression.kind) {
    case 'unknown':
      return '時期・順序未指定';
    case 'second':
    case 'minute':
    case 'day':
    case 'month':
    case 'year':
      return expression.displayLabel?.trim() || expression.dateText;
    case 'between':
      return `${formatTemporalBoundLabel(expression.lower, titleByRefId)} 〜 ${formatTemporalBoundLabel(expression.upper, titleByRefId)} の間`;
    case 'after':
      return `${formatTemporalBoundLabel(expression.lower, titleByRefId)} より後`;
    case 'before':
      return `${formatTemporalBoundLabel(expression.upper, titleByRefId)} より前`;
    case 'around':
      return `${formatTemporalBoundLabel(expression.anchor, titleByRefId)} と同時期`;
  }
}

function computeLegacyEventAnchors(expression: TemporalExpression): {
  readonly anchorPrevEventId: string | null;
  readonly anchorNextEventId: string | null;
} {
  let anchorPrevEventId: string | null = null;
  let anchorNextEventId: string | null = null;
  if (expression.kind === 'between') {
    if (expression.lower.kind === 'entity' && expression.lower.refId.startsWith('EVT-')) {
      anchorPrevEventId = expression.lower.refId;
    }
    if (expression.upper.kind === 'entity' && expression.upper.refId.startsWith('EVT-')) {
      anchorNextEventId = expression.upper.refId;
    }
  } else if (expression.kind === 'after') {
    if (expression.lower.kind === 'entity' && expression.lower.refId.startsWith('EVT-')) {
      anchorPrevEventId = expression.lower.refId;
    }
  } else if (expression.kind === 'before') {
    if (expression.upper.kind === 'entity' && expression.upper.refId.startsWith('EVT-')) {
      anchorNextEventId = expression.upper.refId;
    }
  }
  return { anchorPrevEventId, anchorNextEventId };
}

function extractDirectedEntityLinks(
  expression: TemporalExpression,
  targetRefId: string,
): { readonly fromRefId: string; readonly toRefId: string }[] {
  const links: { readonly fromRefId: string; readonly toRefId: string }[] = [];
  if (expression.kind === 'between') {
    if (expression.lower.kind === 'entity') {
      links.push({ fromRefId: expression.lower.refId, toRefId: targetRefId });
    }
    if (expression.upper.kind === 'entity') {
      links.push({ fromRefId: targetRefId, toRefId: expression.upper.refId });
    }
  } else if (expression.kind === 'after' && expression.lower.kind === 'entity') {
    links.push({ fromRefId: expression.lower.refId, toRefId: targetRefId });
  } else if (expression.kind === 'before' && expression.upper.kind === 'entity') {
    links.push({ fromRefId: targetRefId, toRefId: expression.upper.refId });
  }
  return links;
}

function areTemporalBoundsEqual(a: TemporalBound, b: TemporalBound): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'entity' && b.kind === 'entity') {
    return a.refId === b.refId;
  }
  if (a.kind === 'date' && b.kind === 'date') {
    return (
      a.dateText === b.dateText &&
      a.precision === b.precision &&
      (a.displayLabel ?? '') === (b.displayLabel ?? '')
    );
  }
  return false;
}

function areTemporalExpressionsEqual(a: TemporalExpression, b: TemporalExpression): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'unknown' && b.kind === 'unknown') return true;
  if (isCalendarDatePrecision(a.kind) && isCalendarDatePrecision(b.kind)) {
    const ac = a as Extract<TemporalExpression, { kind: CalendarDatePrecision }>;
    const bc = b as Extract<TemporalExpression, { kind: CalendarDatePrecision }>;
    return ac.dateText === bc.dateText && (ac.displayLabel ?? '') === (bc.displayLabel ?? '');
  }
  if (a.kind === 'between' && b.kind === 'between') {
    return areTemporalBoundsEqual(a.lower, b.lower) && areTemporalBoundsEqual(a.upper, b.upper);
  }
  if (a.kind === 'after' && b.kind === 'after') {
    return areTemporalBoundsEqual(a.lower, b.lower);
  }
  if (a.kind === 'before' && b.kind === 'before') {
    return areTemporalBoundsEqual(a.upper, b.upper);
  }
  if (a.kind === 'around' && b.kind === 'around') {
    return areTemporalBoundsEqual(a.anchor, b.anchor);
  }
  return false;
}

function validateEdgeSnapshot(raw: unknown): Result<TemporalSyncEdgeSnapshot> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return err('INVALID_INPUT', 'エッジスナップショットが不正です。');
  }
  const e = raw as Record<string, unknown>;
  if (
    typeof e.edgeId !== 'string' ||
    e.edgeId.trim().length === 0 ||
    typeof e.fromRefId !== 'string' ||
    e.fromRefId.trim().length === 0 ||
    typeof e.toRefId !== 'string' ||
    e.toRefId.trim().length === 0 ||
    typeof e.kind !== 'string' ||
    e.kind.trim().length === 0
  ) {
    return err(
      'INVALID_INPUT',
      'エッジの必須フィールド（edgeId / fromRefId / toRefId / kind）が空です。',
    );
  }
  const fromRefId = e.fromRefId.trim();
  const toRefId = e.toRefId.trim();
  if (fromRefId === toRefId) {
    return err('INVALID_INPUT', '自己ループエッジは時系列同期の対象にできません。');
  }
  return ok({
    edgeId: e.edgeId.trim(),
    fromRefId,
    toRefId,
    kind: e.kind.trim(),
  });
}

function compareRankAndId(left: TimelineProjectionItem, right: TimelineProjectionItem): number {
  if (left.lexoRank !== right.lexoRank) {
    return left.lexoRank < right.lexoRank ? -1 : 1;
  }
  return left.id.localeCompare(right.id);
}

function findFallbackLexoInsertIndex(
  projected: readonly TimelineProjectionItem[],
  unknownItem: TimelineProjectionItem,
): number {
  for (let i = 0; i < projected.length; i += 1) {
    const candidate = projected[i];
    if (candidate && unknownItem.lexoRank < candidate.lexoRank) {
      return i;
    }
  }
  return projected.length;
}

function resolveUnknownInsertIndex(
  projected: readonly TimelineProjectionItem[],
  unknownItem: TimelineProjectionItem,
): number {
  const prevAnchorId = unknownItem.anchorPrevId ?? null;
  const nextAnchorId = unknownItem.anchorNextId ?? null;
  const prevIdx = prevAnchorId ? projected.findIndex((entry) => entry.id === prevAnchorId) : -1;
  const nextIdx = nextAnchorId ? projected.findIndex((entry) => entry.id === nextAnchorId) : -1;

  // Rule 1: Both anchors exist and are ordered (prevIdx < nextIdx)
  if (prevIdx !== -1 && nextIdx !== -1 && prevIdx < nextIdx) {
    for (let i = prevIdx + 1; i < nextIdx; i += 1) {
      const candidate = projected[i];
      if (candidate && compareRankAndId(unknownItem, candidate) < 0) {
        return i;
      }
    }
    return nextIdx;
  }

  // Rule 2: Both anchors exist but reversed (prevIdx >= nextIdx) -> fallback to lexoRank
  if (prevIdx !== -1 && nextIdx !== -1 && prevIdx >= nextIdx) {
    return findFallbackLexoInsertIndex(projected, unknownItem);
  }

  // Rule 3: Only prevAnchor exists -> immediately after prevIdx, ordered among consecutive unknowns
  if (prevIdx !== -1) {
    let insertIndex = prevIdx + 1;
    while (insertIndex < projected.length) {
      const candidate = projected[insertIndex];
      if (candidate?.precision !== 'unknown') {
        break;
      }
      if (compareRankAndId(candidate, unknownItem) > 0) {
        break;
      }
      insertIndex += 1;
    }
    return insertIndex;
  }

  // Rule 4: Only nextAnchor exists -> immediately before nextIdx, ordered among consecutive unknowns
  if (nextIdx !== -1) {
    let blockStart = nextIdx;
    while (blockStart > 0 && projected[blockStart - 1]?.precision === 'unknown') {
      blockStart -= 1;
    }
    for (let i = blockStart; i < nextIdx; i += 1) {
      const candidate = projected[i];
      if (candidate && compareRankAndId(unknownItem, candidate) < 0) {
        return i;
      }
    }
    return nextIdx;
  }

  // Rule 5: No resolvable anchors -> pure lexoRank fallback
  return findFallbackLexoInsertIndex(projected, unknownItem);
}

function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isValidCalendar(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

interface PrecisionBounds {
  readonly minMs: number;
  readonly maxMs: number;
}

function parsePrecisionBounds(
  occurredAt: string,
  precision: DatePrecision,
): PrecisionBounds | null {
  const trimmed = occurredAt.trim();
  if (precision === 'unknown' || trimmed.length === 0) {
    return null;
  }

  if (precision === 'year') {
    const match = /^(\d{4})$/.exec(trimmed);
    if (!match) return null;
    const year = Number(match[1]);
    return {
      minMs: Date.UTC(year, 0, 1, 0, 0, 0),
      maxMs: Date.UTC(year, 11, 31, 23, 59, 59),
    };
  }

  if (precision === 'month') {
    const match = /^(\d{4})-(\d{2})$/.exec(trimmed);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) return null;
    const lastDay = daysInCalendarMonth(year, month);
    return {
      minMs: Date.UTC(year, month - 1, 1, 0, 0, 0),
      maxMs: Date.UTC(year, month - 1, lastDay, 23, 59, 59),
    };
  }

  if (precision === 'day') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!isValidCalendar(year, month, day)) return null;
    return {
      minMs: Date.UTC(year, month - 1, day, 0, 0, 0),
      maxMs: Date.UTC(year, month - 1, day, 23, 59, 59),
    };
  }

  if (precision === 'minute') {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(Z|[+-]\d{2}:\d{2})?$/.exec(trimmed);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    if (!isValidCalendar(year, month, day) || hour > 23 || minute > 59) return null;
    const isoCandidate = match[6]
      ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00${match[6]}`
      : `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00Z`;
    const parsedMs = Date.parse(isoCandidate);
    if (Number.isNaN(parsedMs)) return null;
    return { minMs: parsedMs, maxMs: parsedMs + 59_000 };
  }

  const secMatch =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})?$/.exec(
      trimmed,
    );
  if (!secMatch) return null;
  const year = Number(secMatch[1]);
  const month = Number(secMatch[2]);
  const day = Number(secMatch[3]);
  const hour = Number(secMatch[4]);
  const minute = Number(secMatch[5]);
  const second = Number(secMatch[6]);
  if (!isValidCalendar(year, month, day) || hour > 23 || minute > 59 || second > 59) return null;
  const isoCandidate = secMatch[7] ? trimmed : `${trimmed}Z`;
  const parsedMs = Date.parse(isoCandidate);
  if (Number.isNaN(parsedMs)) return null;
  return { minMs: parsedMs, maxMs: parsedMs };
}

function isValidLexoString(rank: string): boolean {
  if (rank.length === 0) return false;
  for (let i = 0; i < rank.length; i += 1) {
    if (!LEXO_ALPHABET.includes(rank[i] ?? '')) {
      return false;
    }
  }
  return true;
}

function charIndex(rank: string, pos: number): number {
  if (pos >= rank.length) return 0;
  return LEXO_ALPHABET.indexOf(rank[pos] ?? '0');
}

function computeMidpointBetween(left: string, right: string): string {
  let pos = 0;
  while (true) {
    const l = charIndex(left, pos);
    const r = pos < right.length ? charIndex(right, pos) : LEXO_RADIX;
    if (l === r) {
      pos += 1;
      continue;
    }
    if (r - l > 1) {
      const midChar = LEXO_ALPHABET[Math.floor((l + r) / 2)] ?? 'i';
      return `${left.slice(0, pos)}${midChar}`;
    }
    let nextPos = pos + 1;
    let prefix = left.slice(0, pos) + (LEXO_ALPHABET[l] ?? '0');
    while (true) {
      const lowerDigit = charIndex(left, nextPos);
      if (lowerDigit < LEXO_RADIX - 1) {
        const midDigit = Math.floor((lowerDigit + LEXO_RADIX) / 2);
        return `${prefix}${LEXO_ALPHABET[midDigit] ?? 'i'}`;
      }
      prefix += LEXO_ALPHABET[LEXO_RADIX - 1] ?? 'z';
      nextPos += 1;
    }
  }
}

function formatSingleDuration(totalSeconds: number): string {
  const safeSec = Math.max(0, Math.floor(totalSeconds));
  if (safeSec < 60) {
    return `+${safeSec}秒`;
  }
  const totalMinutes = Math.floor(safeSec / 60);
  if (totalMinutes < 60) {
    const remSec = safeSec % 60;
    return remSec > 0 ? `+${totalMinutes}分${remSec}秒` : `+${totalMinutes}分`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    const remMin = totalMinutes % 60;
    return remMin > 0 ? `+${totalHours}時間${remMin}分` : `+${totalHours}時間`;
  }
  const totalDays = Math.floor(totalHours / 24);
  if (totalDays < 30) {
    return `+${totalDays}日`;
  }
  if (totalDays < 365) {
    const months = Math.floor(totalDays / 30);
    const remDays = totalDays % 30;
    return remDays > 0 ? `+${months}ヶ月${remDays}日` : `+${months}ヶ月`;
  }
  const years = Math.floor(totalDays / 365);
  const remAfterYears = totalDays % 365;
  const months = Math.floor(remAfterYears / 30);
  const days = remAfterYears % 30;
  let text = `+${years}年`;
  if (months > 0) text += `${months}ヶ月`;
  if (days > 0) text += `${days}日`;
  return text;
}

function hasSelfAnchor(item: TimelineProjectionItem): boolean {
  return item.anchorPrevId === item.id || item.anchorNextId === item.id;
}

function findNearestKnownNeighbor(
  projected: readonly TimelineProjectionItem[],
  startIndex: number,
  step: -1 | 1,
): TimelineProjectionItem | null {
  for (let idx = startIndex + step; idx >= 0 && idx < projected.length; idx += step) {
    const candidate = projected[idx];
    if (candidate && candidate.precision !== 'unknown') {
      return candidate;
    }
  }
  return null;
}

export const multiScaleTimelineEngine: MultiScaleTimelineEngine = {
  projectUnifiedTimeline(items): Result<readonly TimelineProjectionItem[]> {
    const knownWithBounds: { readonly item: TimelineProjectionItem; readonly minMs: number }[] = [];
    const unknownItems: TimelineProjectionItem[] = [];

    for (const item of items) {
      if (item.recordedAtIso.trim().length === 0 || Number.isNaN(Date.parse(item.recordedAtIso))) {
        return err('INVALID_INPUT', `アイテム ${item.id} の登録日時 (recordedAtIso) が不正です。`);
      }
      if (item.lexoRank.trim().length === 0) {
        return err('INVALID_INPUT', `アイテム ${item.id} の lexoRank が空です。`);
      }
      if (hasSelfAnchor(item)) {
        return err(
          'INVALID_INPUT',
          `アイテム ${item.id} は自身をアンカー (anchorPrevId / anchorNextId) に指定できません。`,
        );
      }

      if (item.precision === 'unknown') {
        unknownItems.push(item);
        continue;
      }

      if (item.occurredAt === null) {
        return err(
          'INVALID_INPUT',
          `アイテム ${item.id} は精度 ${item.precision} のため occurredAt が必須です。`,
        );
      }
      const bounds = parsePrecisionBounds(item.occurredAt, item.precision);
      if (!bounds) {
        return err(
          'INVALID_INPUT',
          `アイテム ${item.id} の発生日時 (${item.occurredAt}) が精度 ${item.precision} と整合しません。`,
        );
      }
      knownWithBounds.push({ item, minMs: bounds.minMs });
    }

    knownWithBounds.sort((left, right) => {
      if (left.minMs !== right.minMs) {
        return left.minMs - right.minMs;
      }
      return compareRankAndId(left.item, right.item);
    });

    unknownItems.sort(compareRankAndId);

    const projected: TimelineProjectionItem[] = knownWithBounds.map((entry) => entry.item);
    for (const unknownItem of unknownItems) {
      const insertIndex = resolveUnknownInsertIndex(projected, unknownItem);
      projected.splice(insertIndex, 0, unknownItem);
    }

    return ok(projected);
  },

  projectUnifiedTimelineWithRanges(items): Result<readonly ProjectedTimelineEntry[]> {
    const projectedRes = multiScaleTimelineEngine.projectUnifiedTimeline(items);
    if (!projectedRes.ok) {
      return projectedRes;
    }

    const projected = projectedRes.value;
    const titleByRefId: Record<string, string> = {};
    for (const item of projected) {
      titleByRefId[item.id] = item.title;
    }
    const entries: ProjectedTimelineEntry[] = [];

    for (let idx = 0; idx < projected.length; idx += 1) {
      const current = projected[idx];
      if (!current) continue;

      if (
        current.temporalExpression &&
        (current.temporalExpression.kind === 'between' ||
          current.temporalExpression.kind === 'after' ||
          current.temporalExpression.kind === 'before' ||
          current.temporalExpression.kind === 'around')
      ) {
        const displayLabel = formatTemporalExpressionLabelInternal(
          current.temporalExpression,
          titleByRefId,
        );
        const earliestBound =
          current.temporalExpression.kind === 'between' ||
          current.temporalExpression.kind === 'after'
            ? current.temporalExpression.lower.kind === 'date'
              ? current.temporalExpression.lower.dateText
              : null
            : null;
        const latestBound =
          current.temporalExpression.kind === 'between' ||
          current.temporalExpression.kind === 'before'
            ? current.temporalExpression.upper.kind === 'date'
              ? current.temporalExpression.upper.dateText
              : null
            : null;
        entries.push({
          item: current,
          estimatedRange: { earliestBound, latestBound, displayLabel },
        });
        continue;
      }

      if (current.precision !== 'unknown') {
        entries.push({ item: current, estimatedRange: null });
        continue;
      }

      const prevKnown = findNearestKnownNeighbor(projected, idx, -1);
      const nextKnown = findNearestKnownNeighbor(projected, idx, 1);
      const rangeRes = multiScaleTimelineEngine.computeEstimatedRangeForUnknown(
        prevKnown,
        nextKnown,
      );
      if (!rangeRes.ok) {
        return rangeRes;
      }

      entries.push({ item: current, estimatedRange: rangeRes.value });
    }

    return ok(entries);
  },

  generateMidpointLexoRank(prevRank, nextRank): Result<string> {
    if (prevRank !== null && !isValidLexoString(prevRank)) {
      return err('INVALID_INPUT', 'prevRank に使用できない文字が含まれています。');
    }
    if (nextRank !== null && !isValidLexoString(nextRank)) {
      return err('INVALID_INPUT', 'nextRank に使用できない文字が含まれています。');
    }

    if (prevRank === null && nextRank === null) {
      return ok('m');
    }
    if (prevRank !== null && nextRank === null) {
      if (prevRank < 'z') {
        return ok(computeMidpointBetween(prevRank, 'z'));
      }
      return ok(`${prevRank}i`);
    }
    if (prevRank === null && nextRank !== null) {
      if ('0' < nextRank) {
        return ok(computeMidpointBetween('0', nextRank));
      }
      return err('INVALID_INPUT', 'これ以上先頭側へ中点 LexoRank を生成できません。');
    }

    if (prevRank !== null && nextRank !== null) {
      if (prevRank >= nextRank) {
        return err(
          'INVALID_INPUT',
          'prevRank は nextRank より辞書順で厳密に小さい必要があります。',
        );
      }
      return ok(computeMidpointBetween(prevRank, nextRank));
    }

    return err('INVALID_INPUT', 'LexoRank 生成パラメータが不正です。');
  },

  computeEstimatedRangeForUnknown(prevKnown, nextKnown): Result<EstimatedDateRange> {
    const earliestBound = prevKnown?.occurredAt ?? null;
    const latestBound = nextKnown?.occurredAt ?? null;

    let displayLabel: string;
    if (earliestBound && latestBound) {
      displayLabel = `${earliestBound} 〜 ${latestBound} の間`;
    } else if (earliestBound) {
      displayLabel = `${earliestBound} 以降`;
    } else if (latestBound) {
      displayLabel = `${latestBound} 以前`;
    } else {
      displayLabel = '時期不明（前後に日時確定イベントなし）';
    }

    return ok({ earliestBound, latestBound, displayLabel });
  },

  formatAdaptiveElapsedDuration(earlier, later): Result<AdaptiveDurationLabel> {
    if (
      earlier.precision === 'unknown' ||
      later.precision === 'unknown' ||
      earlier.occurredAt === null ||
      later.occurredAt === null
    ) {
      return err('INVALID_INPUT', '時期不明 (unknown) イベントとの経過期間は算出できません。');
    }

    const earlierBounds = parsePrecisionBounds(earlier.occurredAt, earlier.precision);
    const laterBounds = parsePrecisionBounds(later.occurredAt, later.precision);
    if (!earlierBounds || !laterBounds) {
      return err('INVALID_INPUT', '経過期間計算の対象日時形式が精度と整合しません。');
    }

    if (laterBounds.maxMs < earlierBounds.minMs) {
      return err('INVALID_INPUT', '比較対象の日時が逆転しています（earlier > later）。');
    }

    const sameExactPrecision =
      earlier.precision === later.precision &&
      (earlier.precision === 'second' ||
        earlier.precision === 'minute' ||
        earlier.precision === 'day');

    if (sameExactPrecision) {
      if (laterBounds.minMs < earlierBounds.minMs) {
        return err('INVALID_INPUT', '比較対象の日時が逆転しています（earlier > later）。');
      }
      const exactSeconds = Math.floor((laterBounds.minMs - earlierBounds.minMs) / 1000);
      return ok({
        isRange: false,
        minSeconds: exactSeconds,
        maxSeconds: exactSeconds,
        text: formatSingleDuration(exactSeconds),
      });
    }

    const minSeconds = Math.max(0, Math.floor((laterBounds.minMs - earlierBounds.maxMs) / 1000));
    const maxSeconds = Math.max(0, Math.floor((laterBounds.maxMs - earlierBounds.minMs) / 1000));
    const isRange = minSeconds !== maxSeconds;
    const text = isRange
      ? `約${formatSingleDuration(minSeconds).slice(1)}〜${formatSingleDuration(maxSeconds).slice(1)}`
      : formatSingleDuration(minSeconds);

    return ok({
      isRange,
      minSeconds,
      maxSeconds,
      text,
    });
  },

  validateTemporalExpression(expression, selfRefId): Result<TemporalExpression> {
    return validateTemporalExpressionInternal(expression, selfRefId);
  },

  resolveEffectiveTemporalExpression(input: EffectiveTemporalResolutionInput): TemporalExpression {
    if (input.temporalExpression) {
      const validated = validateTemporalExpressionInternal(input.temporalExpression);
      if (validated.ok) {
        return validated.value;
      }
    }

    const trimmedDate = typeof input.legacyDateText === 'string' ? input.legacyDateText.trim() : '';
    if (trimmedDate.length > 0) {
      const mappedPrecision: CalendarDatePrecision | null =
        input.legacyPrecision === 'date'
          ? 'day'
          : isCalendarDatePrecision(input.legacyPrecision)
            ? input.legacyPrecision
            : inferCalendarPrecisionFromText(trimmedDate);
      if (mappedPrecision && parsePrecisionBounds(trimmedDate, mappedPrecision)) {
        const displayLabel =
          typeof input.legacyDisplayLabel === 'string' && input.legacyDisplayLabel.trim().length > 0
            ? input.legacyDisplayLabel.trim()
            : undefined;
        return displayLabel
          ? { kind: mappedPrecision, dateText: trimmedDate, displayLabel }
          : { kind: mappedPrecision, dateText: trimmedDate };
      }
    }

    const prevId =
      typeof input.legacyAnchorPrevId === 'string' && input.legacyAnchorPrevId.trim().length > 0
        ? input.legacyAnchorPrevId.trim()
        : null;
    const nextId =
      typeof input.legacyAnchorNextId === 'string' && input.legacyAnchorNextId.trim().length > 0
        ? input.legacyAnchorNextId.trim()
        : null;
    if (prevId && nextId && prevId !== nextId) {
      return {
        kind: 'between',
        lower: { kind: 'entity', refId: prevId },
        upper: { kind: 'entity', refId: nextId },
      };
    }
    if (prevId) {
      return { kind: 'after', lower: { kind: 'entity', refId: prevId } };
    }
    if (nextId) {
      return { kind: 'before', upper: { kind: 'entity', refId: nextId } };
    }
    return { kind: 'unknown' };
  },

  formatTemporalExpressionLabel(expression, titleByRefId): string {
    return formatTemporalExpressionLabelInternal(expression, titleByRefId);
  },

  planTemporalToEdgeSync(input: TemporalToEdgeSyncInput): Result<TemporalToEdgeSyncPlan> {
    if (!input || typeof input !== 'object') {
      return err('INVALID_INPUT', 'planTemporalToEdgeSync の入力が不正です。');
    }
    if (typeof input.targetRefId !== 'string' || input.targetRefId.trim().length === 0) {
      return err('INVALID_INPUT', 'targetRefId が空です。', 'targetRefId');
    }
    if (!Array.isArray(input.existingEdges)) {
      return err('INVALID_INPUT', 'existingEdges は配列である必要があります。', 'existingEdges');
    }
    if (!(input.placedRefIds instanceof Set)) {
      return err('INVALID_INPUT', 'placedRefIds は Set である必要があります。', 'placedRefIds');
    }
    const targetRefId = input.targetRefId.trim();
    const prevRes = validateTemporalExpressionInternal(input.previousExpression, targetRefId);
    if (!prevRes.ok) return prevRes;
    const nextRes = validateTemporalExpressionInternal(input.nextExpression, targetRefId);
    if (!nextRes.ok) return nextRes;

    const prevLinks = extractDirectedEntityLinks(prevRes.value, targetRefId);
    const nextLinks = extractDirectedEntityLinks(nextRes.value, targetRefId);
    const nextLinkKeys = new Set(nextLinks.map((l) => `${l.fromRefId}->${l.toRefId}`));

    const edgesToCreate: TemporalSyncEdgeCreateSpec[] = [];
    const createdKeys = new Set<string>();
    for (const link of nextLinks) {
      const key = `${link.fromRefId}->${link.toRefId}`;
      if (createdKeys.has(key)) continue;
      if (!input.placedRefIds.has(link.fromRefId) || !input.placedRefIds.has(link.toRefId)) {
        continue;
      }
      const alreadyCovered = input.existingEdges.some(
        (e) =>
          e.fromRefId === link.fromRefId &&
          e.toRefId === link.toRefId &&
          isTemporalSyncEdgeKind(e.kind),
      );
      if (alreadyCovered) continue;
      createdKeys.add(key);
      edgesToCreate.push({
        fromRefId: link.fromRefId,
        toRefId: link.toRefId,
        kind: 'timeline-next',
      });
    }

    const edgeIdsToRemoveSet = new Set<string>();
    for (const prevLink of prevLinks) {
      const key = `${prevLink.fromRefId}->${prevLink.toRefId}`;
      if (nextLinkKeys.has(key)) continue;
      for (const existing of input.existingEdges) {
        if (
          existing.kind === 'timeline-next' &&
          existing.fromRefId === prevLink.fromRefId &&
          existing.toRefId === prevLink.toRefId
        ) {
          edgeIdsToRemoveSet.add(existing.edgeId);
        }
      }
    }

    return ok({
      edgesToCreate,
      edgeIdsToRemove: Array.from(edgeIdsToRemoveSet),
      legacyEventAnchors: computeLegacyEventAnchors(nextRes.value),
    });
  },

  planEdgeToTemporalSync(
    input: EdgeToTemporalSyncInput,
  ): Result<readonly EdgeToTemporalSyncPatch[]> {
    if (!input || typeof input !== 'object') {
      return err('INVALID_INPUT', 'planEdgeToTemporalSync の入力が不正です。');
    }
    if (
      input.changeKind !== 'add' &&
      input.changeKind !== 'update' &&
      input.changeKind !== 'remove'
    ) {
      return err('INVALID_INPUT', 'changeKind は add / update / remove のいずれかです。');
    }
    const edgeRes = validateEdgeSnapshot(input.edge);
    if (!edgeRes.ok) return edgeRes;
    const edge = edgeRes.value;

    let previousEdge: TemporalSyncEdgeSnapshot | null = null;
    if (input.previousEdge) {
      const prevEdgeRes = validateEdgeSnapshot(input.previousEdge);
      if (!prevEdgeRes.ok) return prevEdgeRes;
      previousEdge = prevEdgeRes.value;
    }

    if (!input.entityStatesByRefId || typeof input.entityStatesByRefId !== 'object') {
      return err('INVALID_INPUT', 'entityStatesByRefId が不正です。');
    }

    const initialByRef = new Map<string, TemporalExpression>();
    const workingByRef = new Map<string, TemporalExpression>();
    for (const [refId, snap] of Object.entries(input.entityStatesByRefId)) {
      if (!snap || typeof snap !== 'object') continue;
      initialByRef.set(refId, snap.effectiveExpression);
      workingByRef.set(refId, snap.effectiveExpression);
    }

    const applyRemove = (snap: TemporalSyncEdgeSnapshot): void => {
      if (!isTemporalSyncEdgeKind(snap.kind)) return;

      const toExpr = workingByRef.get(snap.toRefId);
      if (toExpr && !isCalendarDatePrecision(toExpr.kind)) {
        if (
          toExpr.kind === 'after' &&
          toExpr.lower.kind === 'entity' &&
          toExpr.lower.refId === snap.fromRefId
        ) {
          workingByRef.set(snap.toRefId, { kind: 'unknown' });
        } else if (
          toExpr.kind === 'between' &&
          toExpr.lower.kind === 'entity' &&
          toExpr.lower.refId === snap.fromRefId
        ) {
          workingByRef.set(snap.toRefId, { kind: 'before', upper: toExpr.upper });
        }
      }

      const fromExpr = workingByRef.get(snap.fromRefId);
      if (fromExpr && !isCalendarDatePrecision(fromExpr.kind)) {
        if (
          fromExpr.kind === 'before' &&
          fromExpr.upper.kind === 'entity' &&
          fromExpr.upper.refId === snap.toRefId
        ) {
          workingByRef.set(snap.fromRefId, { kind: 'unknown' });
        } else if (
          fromExpr.kind === 'between' &&
          fromExpr.upper.kind === 'entity' &&
          fromExpr.upper.refId === snap.toRefId
        ) {
          workingByRef.set(snap.fromRefId, { kind: 'after', lower: fromExpr.lower });
        }
      }
    };

    const applyAdd = (snap: TemporalSyncEdgeSnapshot): void => {
      if (!isTemporalSyncEdgeKind(snap.kind)) return;

      const toExpr = workingByRef.get(snap.toRefId);
      if (toExpr && !isCalendarDatePrecision(toExpr.kind)) {
        if (toExpr.kind === 'unknown') {
          workingByRef.set(snap.toRefId, {
            kind: 'after',
            lower: { kind: 'entity', refId: snap.fromRefId },
          });
          return;
        }
        if (toExpr.kind === 'before') {
          if (!(toExpr.upper.kind === 'entity' && toExpr.upper.refId === snap.fromRefId)) {
            workingByRef.set(snap.toRefId, {
              kind: 'between',
              lower: { kind: 'entity', refId: snap.fromRefId },
              upper: toExpr.upper,
            });
          }
          return;
        }
        if (
          (toExpr.kind === 'after' || toExpr.kind === 'between') &&
          toExpr.lower.kind === 'entity' &&
          toExpr.lower.refId === snap.fromRefId
        ) {
          return;
        }
      }

      const fromExpr = workingByRef.get(snap.fromRefId);
      if (fromExpr && !isCalendarDatePrecision(fromExpr.kind)) {
        if (fromExpr.kind === 'unknown') {
          workingByRef.set(snap.fromRefId, {
            kind: 'before',
            upper: { kind: 'entity', refId: snap.toRefId },
          });
          return;
        }
        if (fromExpr.kind === 'after') {
          if (!(fromExpr.lower.kind === 'entity' && fromExpr.lower.refId === snap.toRefId)) {
            workingByRef.set(snap.fromRefId, {
              kind: 'between',
              lower: fromExpr.lower,
              upper: { kind: 'entity', refId: snap.toRefId },
            });
          }
        }
      }
    };

    if (input.changeKind === 'add') {
      applyAdd(edge);
    } else if (input.changeKind === 'remove') {
      applyRemove(edge);
    } else {
      if (previousEdge) {
        applyRemove(previousEdge);
      }
      applyAdd(edge);
    }

    const patches: EdgeToTemporalSyncPatch[] = [];
    for (const [refId, nextExpr] of workingByRef.entries()) {
      const prevExpr = initialByRef.get(refId);
      if (!prevExpr) continue;
      if (areTemporalExpressionsEqual(prevExpr, nextExpr)) continue;
      patches.push({
        targetRefId: refId,
        nextExpression: nextExpr,
        legacyEventAnchors: computeLegacyEventAnchors(nextExpr),
      });
    }

    return ok(patches);
  },
};
