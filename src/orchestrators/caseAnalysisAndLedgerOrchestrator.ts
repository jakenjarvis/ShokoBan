/**
 * 実装: O-07 CaseAnalysisAndLedgerOrchestrator
 * 参照IF定義書: docs/interfaces/O07-case-analysis-and-ledger-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type {
  AadContext,
  ContextCategory,
  DatePrecision,
  EntityKind,
  Result,
  TemporalExpression,
} from '../domain/common/contracts';
import type {
  ActualTransaction,
  MnAllocation,
  PaymentAgreementSpec,
  ReconciledScheduleRow,
} from '../domain/finance/contractPaymentLedgerEngine.contract';
import type {
  DelayDamagesInput,
  DelayDamagesResult,
  SmallClaimsCapEvaluation,
} from '../domain/finance/statutoryClaimCalculator.contract';
import type {
  ClaimAdmissionStatus,
  ClaimPleadingSummary,
  ClaimRecord,
  ClaimSide,
  FactGraphAudit,
  FactGraphEdge,
  FactGraphEdgePatch,
  FactGraphNode,
} from '../domain/graph/factEvidenceGraphEngine.contract';
import type {
  ActorNodeRecord,
  ActorRelationRecord,
  OrgAndRelationAudit,
} from '../domain/graph/orgAndRelationChartEngine.contract';
import type { ImmutableAuditEntry } from '../domain/timeline/immutableAuditTrailEngine.contract';
import type {
  EvaluatedDeadline,
  LegalDeadlineRecord,
} from '../domain/timeline/legalDeadlineEngine.contract';
import type {
  EstimatedDateRange,
  ProjectedTimelineEntry,
  TimelineProjectionItem,
} from '../domain/timeline/multiScaleTimelineEngine.contract';
import type {
  CaseAnalysisAndLedgerOrchestrator,
  CaseAnalysisAndLedgerOrchestratorDeps,
  CaseAnalysisStateSnapshot,
  PassbookStatementImportInput,
  PassbookStatementImportResult,
  StoredActorEntityLink,
  StoredCaseContextRecord,
  StoredCaseEventRecord,
} from './caseAnalysisAndLedgerOrchestrator.contract';

const ALL_ENTITY_KINDS: readonly EntityKind[] = [
  'evidence',
  'document',
  'event',
  'message',
  'agreement',
  'transaction',
  'actor',
  'claim',
  'law',
  'deadline',
];

const STRICT_YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidStrictCalendarYmd(value: string): boolean {
  const match = STRICT_YMD_RE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

function toEventTimelineItem(event: StoredCaseEventRecord): TimelineProjectionItem {
  const recordedAtIso =
    event.auditHistory[0]?.editedAtIso ??
    (event.occurredAt
      ? `${event.occurredAt.slice(0, 10)}T00:00:00.000Z`
      : '1970-01-01T00:00:00.000Z');
  return {
    id: event.eventId,
    entityKind: 'event',
    occurredAt: event.occurredAt,
    precision: event.precision,
    ...(event.temporalExpression !== undefined
      ? { temporalExpression: event.temporalExpression }
      : {}),
    recordedAtIso,
    lexoRank: event.lexoRank,
    title: event.title,
    anchorPrevId: event.anchorPrevEventId ?? null,
    anchorNextId: event.anchorNextEventId ?? null,
  };
}

function deriveEventFieldsFromTemporalExpression(expr: TemporalExpression): {
  readonly occurredAt: string | null;
  readonly precision: DatePrecision;
  readonly anchorPrevEventId: string | null;
  readonly anchorNextEventId: string | null;
} {
  if (
    expr.kind === 'second' ||
    expr.kind === 'minute' ||
    expr.kind === 'day' ||
    expr.kind === 'month' ||
    expr.kind === 'year'
  ) {
    return {
      occurredAt: expr.dateText,
      precision: expr.kind,
      anchorPrevEventId: null,
      anchorNextEventId: null,
    };
  }
  if (expr.kind === 'between') {
    return {
      occurredAt: null,
      precision: 'unknown',
      anchorPrevEventId:
        expr.lower.kind === 'entity' && expr.lower.refId.startsWith('EVT-')
          ? expr.lower.refId
          : null,
      anchorNextEventId:
        expr.upper.kind === 'entity' && expr.upper.refId.startsWith('EVT-')
          ? expr.upper.refId
          : null,
    };
  }
  if (expr.kind === 'after') {
    return {
      occurredAt: null,
      precision: 'unknown',
      anchorPrevEventId:
        expr.lower.kind === 'entity' && expr.lower.refId.startsWith('EVT-')
          ? expr.lower.refId
          : null,
      anchorNextEventId: null,
    };
  }
  if (expr.kind === 'before') {
    return {
      occurredAt: null,
      precision: 'unknown',
      anchorPrevEventId: null,
      anchorNextEventId:
        expr.upper.kind === 'entity' && expr.upper.refId.startsWith('EVT-')
          ? expr.upper.refId
          : null,
    };
  }
  return {
    occurredAt: null,
    precision: 'unknown',
    anchorPrevEventId: null,
    anchorNextEventId: null,
  };
}

function isNonTimelineActorOrLawRef(
  entityRefId: string,
  snapshot: CaseAnalysisStateSnapshot,
): boolean {
  if (
    entityRefId.startsWith('ACT-') ||
    entityRefId.startsWith('PER-') ||
    entityRefId.startsWith('ORG-') ||
    entityRefId.startsWith('LAW-')
  ) {
    return true;
  }
  return snapshot.actors.some((a) => a.actorId === entityRefId);
}

function entityExistsInSnapshot(snapshot: CaseAnalysisStateSnapshot, entityRefId: string): boolean {
  if (snapshot.events.some((e) => e.eventId === entityRefId)) return true;
  if (
    (snapshot.contexts ?? []).some((c) => c.contextId === entityRefId && c.softDeleted !== true)
  ) {
    return true;
  }
  if ((snapshot.claims ?? []).some((c) => c.claimId === entityRefId && c.softDeleted !== true)) {
    return true;
  }
  if (snapshot.deadlines.some((d) => d.deadlineId === entityRefId)) return true;
  if (snapshot.agreements.some((a) => a.agreementId === entityRefId)) return true;
  if (snapshot.scheduledTransactions.some((t) => t.txId === entityRefId)) return true;
  if (snapshot.actualTransactions.some((t) => t.txId === entityRefId)) return true;
  if ((snapshot.messages ?? []).some((m) => m.messageId === entityRefId)) return true;
  if (snapshot.graphNodes.some((n) => n.id === entityRefId)) return true;
  if ((snapshot.actorLinkedEntities ?? []).some((l) => l.entityId === entityRefId)) return true;
  if (snapshot.temporalExpressionsByRefId && entityRefId in snapshot.temporalExpressionsByRefId) {
    return true;
  }
  if (entityRefId.startsWith('E-') || entityRefId.startsWith('DOC-')) {
    if (snapshot.events.some((e) => e.linkedIds.includes(entityRefId))) return true;
    if ((snapshot.contexts ?? []).some((c) => c.evidenceIds.includes(entityRefId))) return true;
    if ((snapshot.claims ?? []).some((c) => c.linkedRefs.includes(entityRefId))) return true;
    if (snapshot.relations.some((r) => r.basisEntityIds.includes(entityRefId))) return true;
  }
  return false;
}

function formatIndexedLexoRank(prefix: string, index: number): string {
  return `m0${prefix}${String(index).padStart(6, '0')}`;
}

function resolveRelationPeriod(
  validFromYmd?: string,
  validToYmd?: string,
): { readonly occurredYmd: string; readonly periodLabel: string } | null {
  const fromYmd = validFromYmd?.trim() ?? '';
  const toYmd = validToYmd?.trim() ?? '';
  if (fromYmd.length === 0 && toYmd.length === 0) {
    return null;
  }
  if (fromYmd.length > 0 && toYmd.length > 0) {
    return { occurredYmd: fromYmd, periodLabel: `(${fromYmd}〜${toYmd})` };
  }
  if (fromYmd.length > 0) {
    return { occurredYmd: fromYmd, periodLabel: `(${fromYmd}〜)` };
  }
  return { occurredYmd: toYmd, periodLabel: `(〜${toYmd})` };
}

function buildUnifiedProjectionItems(
  snapshot: CaseAnalysisStateSnapshot,
): readonly TimelineProjectionItem[] {
  const eventItems = snapshot.events.map(toEventTimelineItem);

  const messageItems: TimelineProjectionItem[] = (snapshot.messages ?? []).map((msg, idx) => ({
    id: msg.messageId,
    entityKind: 'message',
    occurredAt: msg.occurredAtIso,
    precision: 'second',
    recordedAtIso: msg.recordedAtIso,
    lexoRank: formatIndexedLexoRank('msg', idx),
    title: `${msg.senderRawName}: ${msg.bodySummary}`,
  }));

  const agreementItems: TimelineProjectionItem[] = snapshot.agreements.map((agr, idx) => ({
    id: agr.agreementId,
    entityKind: 'agreement',
    occurredAt: agr.startDateYmd,
    precision: 'day',
    recordedAtIso: `${agr.startDateYmd}T00:00:00.000Z`,
    lexoRank: formatIndexedLexoRank('agr', idx),
    title: `契約・合意 ${agr.agreementId} (¥${agr.amountYenPerInstallment.toLocaleString('ja-JP')} × ${agr.installmentCount}回)`,
  }));

  const scheduledTxItems: TimelineProjectionItem[] = snapshot.scheduledTransactions.map(
    (sched, idx) => ({
      id: sched.txId,
      entityKind: 'transaction',
      occurredAt: sched.dueDateYmd,
      precision: 'day',
      recordedAtIso: `${sched.dueDateYmd}T00:00:00.000Z`,
      lexoRank: formatIndexedLexoRank('stx', idx),
      title: `支払予定 (${sched.agreementId} #${sched.installmentIndex}) ¥${sched.expectedAmountYen.toLocaleString('ja-JP')}`,
    }),
  );

  const actualTxItems: TimelineProjectionItem[] = snapshot.actualTransactions.map(
    (actual, idx) => ({
      id: actual.txId,
      entityKind: 'transaction',
      occurredAt: actual.actualDateYmd,
      precision: 'day',
      recordedAtIso: `${actual.actualDateYmd}T00:00:00.000Z`,
      lexoRank: formatIndexedLexoRank('atx', idx),
      title: `実績取引 (${actual.kind}) ¥${actual.amountYen.toLocaleString('ja-JP')}`,
    }),
  );

  const deadlineItems: TimelineProjectionItem[] = snapshot.deadlines.map((dl, idx) => ({
    id: dl.deadlineId,
    entityKind: 'deadline',
    occurredAt: dl.dueDateYmd,
    precision: 'day',
    recordedAtIso: `${dl.dueDateYmd}T00:00:00.000Z`,
    lexoRank: formatIndexedLexoRank('ddl', idx),
    title: dl.title,
  }));

  const relationItems: TimelineProjectionItem[] = snapshot.relations.flatMap((rel, idx) => {
    const period = resolveRelationPeriod(rel.validFromYmd, rel.validToYmd);
    if (!period) return [];
    return [
      {
        id: rel.relationId,
        entityKind: 'relation' as const,
        occurredAt: period.occurredYmd,
        precision: 'day' as const,
        recordedAtIso: `${period.occurredYmd}T00:00:00.000Z`,
        lexoRank: formatIndexedLexoRank('rel', idx),
        title: `${rel.relationType} ${period.periodLabel}`,
      },
    ];
  });

  return [
    ...eventItems,
    ...messageItems,
    ...agreementItems,
    ...scheduledTxItems,
    ...actualTxItems,
    ...deadlineItems,
    ...relationItems,
  ];
}

function findLastSlotLexoRank(
  events: readonly StoredCaseEventRecord[],
  prevEventId: string | null,
  nextEventId: string | null,
): string | null {
  let lastRank: string | null = null;
  for (const existing of events) {
    if (existing.precision !== 'unknown') continue;
    if ((existing.anchorPrevEventId ?? null) !== prevEventId) continue;
    if ((existing.anchorNextEventId ?? null) !== nextEventId) continue;
    if (lastRank === null || existing.lexoRank > lastRank) {
      lastRank = existing.lexoRank;
    }
  }
  return lastRank;
}

function collectActorLinkedEntityIds(
  snapshot: CaseAnalysisStateSnapshot,
  actorId: string,
): Readonly<Record<EntityKind, readonly string[]>> {
  const sets: Record<EntityKind, Set<string>> = {
    evidence: new Set<string>(),
    document: new Set<string>(),
    event: new Set<string>(),
    context: new Set<string>(),
    message: new Set<string>(),
    agreement: new Set<string>(),
    transaction: new Set<string>(),
    actor: new Set<string>(),
    claim: new Set<string>(),
    law: new Set<string>(),
    deadline: new Set<string>(),
  };

  for (const evt of snapshot.events) {
    if (evt.actorIds?.includes(actorId) || evt.linkedIds.includes(actorId)) {
      sets.event.add(evt.eventId);
    }
  }

  for (const msg of snapshot.messages ?? []) {
    if (msg.actorId === actorId) {
      sets.message.add(msg.messageId);
    }
  }

  for (const claim of snapshot.claims ?? []) {
    if (claim.softDeleted === true) continue;
    if (claim.linkedRefs.includes(actorId)) {
      sets.claim.add(claim.claimId);
    }
  }

  for (const link of snapshot.actorLinkedEntities ?? []) {
    if (link.actorIds.includes(actorId)) {
      sets[link.entityKind].add(link.entityId);
    }
  }

  const result = {} as Record<EntityKind, readonly string[]>;
  for (const kind of ALL_ENTITY_KINDS) {
    result[kind] = Array.from(sets[kind]);
  }
  return result;
}

export function createCaseAnalysisAndLedgerOrchestrator(
  deps: CaseAnalysisAndLedgerOrchestratorDeps,
): CaseAnalysisAndLedgerOrchestrator {
  const requireCaseSnapshot = (
    caseId: string,
  ): Result<{ readonly tenantUid: string; readonly snapshot: CaseAnalysisStateSnapshot }> => {
    if (!deps.context.isVaultUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }
    const tenantUid = deps.context.getTenantUid();
    if (!tenantUid) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '認証済みテナントIDが存在しません。' },
      };
    }
    const snapshot = deps.context.getCaseSnapshot(caseId);
    if (!snapshot) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象事案が見つかりません。' },
      };
    }
    return { ok: true, value: { tenantUid, snapshot } };
  };

  const persistCaseStateChunk = async (
    tenantUid: string,
    caseId: string,
    recordType: string,
    chunkId: string,
    payload: unknown,
  ): Promise<Result<void>> => {
    const keyRing = deps.context.getUnlockedKeyRing();
    const caseKey = keyRing?.caseKeys[caseId] ?? keyRing?.glk;
    if (!caseKey) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '事案暗号鍵が解錠されていません。' },
      };
    }

    const aad: AadContext = {
      tenantUid,
      scope: 'case',
      caseId,
      recordType,
      recordId: chunkId,
      keyVersion: 1,
    };
    const encRes = await deps.cryptoWorker.encryptBytesAsync(
      new TextEncoder().encode(JSON.stringify(payload)),
      caseKey,
      aad,
    );
    if (!encRes.ok) return encRes;

    return deps.syncOrchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId },
      chunkId,
      envelope: encRes.value,
    });
  };

  const upsertEventWithAudit = async (input: {
    readonly caseId: string;
    readonly eventId?: string;
    readonly occurredAt: string | null;
    readonly precision: DatePrecision;
    readonly temporalExpression?: TemporalExpression;
    readonly title: string;
    readonly description: string;
    readonly editReason: string;
  }): Promise<Result<{ readonly eventId: string; readonly auditEntry: ImmutableAuditEntry }>> => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;

    const nowIso = deps.clock.nowIso();
    const afterFields: Readonly<Record<string, string | null>> = {
      occurredAt: input.occurredAt,
      precision: input.precision,
      title: input.title,
      description: input.description,
    };

    if (input.eventId) {
      const existingIdx = snapshot.events.findIndex((e) => e.eventId === input.eventId);
      const existing = existingIdx >= 0 ? snapshot.events[existingIdx] : undefined;
      if (!existing) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: '編集対象の出来事が見つかりません。' },
        };
      }

      const beforeFields: Readonly<Record<string, string | null>> = {
        occurredAt: existing.occurredAt,
        precision: existing.precision,
        title: existing.title,
        description: existing.description,
      };

      // Seed initial audit entry if legacy event had empty history
      let baseTrail = existing.auditHistory;
      if (baseTrail.length === 0) {
        const initEntry = deps.auditTrailEngine.createInitialEntry({
          initialFields: beforeFields,
          createdAtIso: nowIso,
          reason: '初回記録',
        });
        if (!initEntry.ok) return initEntry;
        baseTrail = [initEntry.value];
      }

      const appendedRes = deps.auditTrailEngine.appendAuditEntry({
        existingTrail: baseTrail,
        action: 'edit-fact',
        beforeFields,
        afterFields,
        editedAtIso: nowIso,
        reason: input.editReason,
      });
      if (!appendedRes.ok) return appendedRes;

      const latestAudit = appendedRes.value[appendedRes.value.length - 1];
      if (!latestAudit) {
        return {
          ok: false,
          error: { code: 'INVARIANT_VIOLATION', message: '監査エントリ生成に失敗しました。' },
        };
      }

      const updatedEvent: StoredCaseEventRecord = {
        ...existing,
        occurredAt: input.occurredAt,
        precision: input.precision,
        ...(input.temporalExpression !== undefined
          ? { temporalExpression: input.temporalExpression }
          : {}),
        title: input.title,
        description: input.description,
        auditHistory: appendedRes.value,
      };
      const nextEvents = snapshot.events.map((e, i) => (i === existingIdx ? updatedEvent : e));
      const persistRes = await persistCaseStateChunk(
        tenantUid,
        input.caseId,
        'timeline-events',
        'events',
        nextEvents,
      );
      if (!persistRes.ok) return persistRes;

      deps.context.updateCaseSnapshot(input.caseId, { ...snapshot, events: nextEvents });
      return { ok: true, value: { eventId: existing.eventId, auditEntry: latestAudit } };
    }

    const rawDateDigits = (input.occurredAt ?? '').slice(0, 10).replace(/-/g, '');
    const eventDateYmd = /^\d{8}$/.test(rawDateDigits)
      ? rawDateDigits
      : nowIso.slice(0, 10).replace(/-/g, '');
    const nextIdRes = deps.idAndBacklink.allocateNextId(
      'event',
      snapshot.events.map((e) => e.eventId),
      eventDateYmd,
    );
    if (!nextIdRes.ok) return nextIdRes;

    const initialRes = deps.auditTrailEngine.createInitialEntry({
      initialFields: afterFields,
      createdAtIso: nowIso,
      reason: input.editReason.trim() || '初回登録',
    });
    if (!initialRes.ok) return initialRes;

    const lastRank = snapshot.events[snapshot.events.length - 1]?.lexoRank ?? null;
    const rankRes = deps.timelineEngine.generateMidpointLexoRank(lastRank, null);
    if (!rankRes.ok) return rankRes;

    const newEvent: StoredCaseEventRecord = {
      eventId: nextIdRes.value,
      occurredAt: input.occurredAt,
      precision: input.precision,
      ...(input.temporalExpression !== undefined
        ? { temporalExpression: input.temporalExpression }
        : {}),
      lexoRank: rankRes.value,
      title: input.title,
      description: input.description,
      linkedIds: [],
      auditHistory: [initialRes.value],
    };
    const nextEvents = [...snapshot.events, newEvent];
    const persistRes = await persistCaseStateChunk(
      tenantUid,
      input.caseId,
      'timeline-events',
      'events',
      nextEvents,
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, { ...snapshot, events: nextEvents });
    return { ok: true, value: { eventId: newEvent.eventId, auditEntry: initialRes.value } };
  };

  const insertUnknownDateEvent = async (input: {
    readonly caseId: string;
    readonly prevEventId: string | null;
    readonly nextEventId: string | null;
    readonly title: string;
    readonly description: string;
  }): Promise<
    Result<{ readonly eventId: string; readonly estimatedRange: EstimatedDateRange }>
  > => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;

    const prevEvent = input.prevEventId
      ? (snapshot.events.find((e) => e.eventId === input.prevEventId) ?? null)
      : null;
    const nextEvent = input.nextEventId
      ? (snapshot.events.find((e) => e.eventId === input.nextEventId) ?? null)
      : null;

    if ((input.prevEventId && !prevEvent) || (input.nextEventId && !nextEvent)) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '前後アンカー出来事が見つかりません。' },
      };
    }

    const hasNonMonotonicAnchors =
      prevEvent !== null && nextEvent !== null && prevEvent.lexoRank >= nextEvent.lexoRank;
    const lexoRes = hasNonMonotonicAnchors
      ? deps.timelineEngine.generateMidpointLexoRank(
          findLastSlotLexoRank(snapshot.events, input.prevEventId, input.nextEventId),
          null,
        )
      : deps.timelineEngine.generateMidpointLexoRank(
          prevEvent?.lexoRank ?? null,
          nextEvent?.lexoRank ?? null,
        );
    if (!lexoRes.ok) return lexoRes;

    const rangeRes = deps.timelineEngine.computeEstimatedRangeForUnknown(
      prevEvent ? toEventTimelineItem(prevEvent) : null,
      nextEvent ? toEventTimelineItem(nextEvent) : null,
    );
    if (!rangeRes.ok) return rangeRes;

    const nowIso = deps.clock.nowIso();
    const fallbackDateYmd = nowIso.slice(0, 10).replace(/-/g, '');
    const nextIdRes = deps.idAndBacklink.allocateNextId(
      'event',
      snapshot.events.map((e) => e.eventId),
      fallbackDateYmd,
    );
    if (!nextIdRes.ok) return nextIdRes;

    const initialAudit = deps.auditTrailEngine.createInitialEntry({
      initialFields: {
        occurredAt: null,
        precision: 'unknown',
        title: input.title,
        description: input.description,
      },
      createdAtIso: nowIso,
      reason: '日付不明出来事の前後アンカー挿入',
    });
    if (!initialAudit.ok) return initialAudit;

    const newEvent: StoredCaseEventRecord = {
      eventId: nextIdRes.value,
      occurredAt: null,
      precision: 'unknown',
      lexoRank: lexoRes.value,
      title: input.title,
      description: input.description,
      linkedIds: [],
      anchorPrevEventId: input.prevEventId,
      anchorNextEventId: input.nextEventId,
      estimatedRange: rangeRes.value,
      auditHistory: [initialAudit.value],
    };

    const nextEvents = [...snapshot.events, newEvent];
    const persistRes = await persistCaseStateChunk(
      tenantUid,
      input.caseId,
      'timeline-events',
      'events',
      nextEvents,
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, { ...snapshot, events: nextEvents });
    return {
      ok: true,
      value: {
        eventId: newEvent.eventId,
        estimatedRange: rangeRes.value,
      },
    };
  };

  const buildUnifiedTimeline = (caseId: string): Result<readonly TimelineProjectionItem[]> => {
    const req = requireCaseSnapshot(caseId);
    if (!req.ok) return req;
    const projectionInputs = buildUnifiedProjectionItems(req.value.snapshot);
    return deps.timelineEngine.projectUnifiedTimeline(projectionInputs);
  };

  const buildUnifiedTimelineWithRanges = (
    caseId: string,
  ): Result<readonly ProjectedTimelineEntry[]> => {
    const req = requireCaseSnapshot(caseId);
    if (!req.ok) return req;
    const projectionInputs = buildUnifiedProjectionItems(req.value.snapshot);
    return deps.timelineEngine.projectUnifiedTimelineWithRanges(projectionInputs);
  };

  const evaluateCaseDeadlines = (
    caseId: string,
    todayYmd: string,
  ): Result<readonly EvaluatedDeadline[]> => {
    const req = requireCaseSnapshot(caseId);
    if (!req.ok) return req;
    return deps.deadlineEngine.evaluateDeadlines(req.value.snapshot.deadlines, todayYmd);
  };

  const upsertClaim = async (input: {
    readonly caseId: string;
    readonly claimId?: string;
    readonly side: ClaimSide;
    readonly title: string;
    readonly statement: string;
    readonly admissionStatus: ClaimAdmissionStatus;
    readonly referenceDateYmd: string | null;
    readonly linkedRefs: readonly string[];
    readonly rebuttalNote?: string;
  }): Promise<Result<{ readonly claim: ClaimRecord; readonly summary: ClaimPleadingSummary }>> => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;

    const existingClaims = snapshot.claims ?? [];
    const nowIso = deps.clock.nowIso();

    let resolvedClaimId: string;
    let createdAtIso: string;
    let existingIndex = -1;

    if (input.claimId !== undefined) {
      existingIndex = existingClaims.findIndex((c) => c.claimId === input.claimId);
      const existing = existingIndex >= 0 ? existingClaims[existingIndex] : undefined;
      if (!existing || existing.softDeleted === true) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: '更新対象の有効な主張レコードが見つかりません。' },
        };
      }
      resolvedClaimId = existing.claimId;
      createdAtIso = existing.createdAtIso;
    } else {
      const allocRes = deps.idAndBacklink.allocateNextId(
        'claim',
        existingClaims.map((c) => c.claimId),
      );
      if (!allocRes.ok) return allocRes;
      resolvedClaimId = allocRes.value;
      createdAtIso = nowIso;
    }

    const candidate: ClaimRecord = {
      claimId: resolvedClaimId,
      side: input.side,
      title: input.title,
      statement: input.statement,
      admissionStatus: input.admissionStatus,
      referenceDateYmd: input.referenceDateYmd,
      linkedRefs: input.linkedRefs,
      ...(input.rebuttalNote !== undefined ? { rebuttalNote: input.rebuttalNote } : {}),
      createdAtIso,
      updatedAtIso: nowIso,
    };

    const validated = deps.factGraphEngine.validateClaimRecord(candidate);
    if (!validated.ok) return validated;

    const nextClaims =
      existingIndex >= 0
        ? existingClaims.map((c, i) => (i === existingIndex ? validated.value : c))
        : [...existingClaims, validated.value];

    const existingNodeIdx = snapshot.graphNodes.findIndex((n) => n.id === validated.value.claimId);
    const nextGraphNodes: readonly FactGraphNode[] =
      existingNodeIdx >= 0
        ? snapshot.graphNodes.map((n, i) =>
            i === existingNodeIdx ? { ...n, label: validated.value.title } : n,
          )
        : [
            ...snapshot.graphNodes,
            {
              id: validated.value.claimId,
              entityKind: 'claim',
              label: validated.value.title,
              verificationFlags: [],
            },
          ];

    const summaryRes = deps.factGraphEngine.summarizeClaimsAndAdmissions(
      nextClaims,
      nextGraphNodes,
      snapshot.graphEdges,
    );
    if (!summaryRes.ok) return summaryRes;

    const persistRes = await persistCaseStateChunk(
      tenantUid,
      input.caseId,
      'case-claims',
      'claims',
      {
        claims: nextClaims,
        graphNodes: nextGraphNodes,
      },
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, {
      ...snapshot,
      claims: nextClaims,
      graphNodes: nextGraphNodes,
    });

    return {
      ok: true,
      value: {
        claim: validated.value,
        summary: summaryRes.value,
      },
    };
  };

  const evaluateClaimsAndAdmissions = (
    caseId: string,
  ): Result<{
    readonly claims: readonly ClaimRecord[];
    readonly summary: ClaimPleadingSummary;
  }> => {
    const req = requireCaseSnapshot(caseId);
    if (!req.ok) return req;
    const { snapshot } = req.value;
    const allClaims = snapshot.claims ?? [];
    const summaryRes = deps.factGraphEngine.summarizeClaimsAndAdmissions(
      allClaims,
      snapshot.graphNodes,
      snapshot.graphEdges,
    );
    if (!summaryRes.ok) return summaryRes;

    const activeClaims = allClaims.filter((c) => c.softDeleted !== true);
    return {
      ok: true,
      value: {
        claims: activeClaims,
        summary: summaryRes.value,
      },
    };
  };

  const buildFactEvidenceGraph = (
    caseId: string,
  ): Result<{
    readonly nodes: readonly FactGraphNode[];
    readonly edges: readonly FactGraphEdge[];
    readonly audit: FactGraphAudit;
  }> => {
    const req = requireCaseSnapshot(caseId);
    if (!req.ok) return req;
    const { graphNodes, graphEdges, actors } = req.value.snapshot;
    const auditRes = deps.factGraphEngine.auditFactGraph(graphNodes, graphEdges, {
      knownActorIds: actors.map((a) => a.actorId),
    });
    if (!auditRes.ok) return auditRes;
    return {
      ok: true,
      value: {
        nodes: graphNodes,
        edges: graphEdges,
        audit: auditRes.value,
      },
    };
  };

  const buildOrgOrRelationChart = (
    caseId: string,
  ): Result<{
    readonly actors: readonly ActorNodeRecord[];
    readonly relations: readonly ActorRelationRecord[];
    readonly audit: OrgAndRelationAudit;
  }> => {
    const req = requireCaseSnapshot(caseId);
    if (!req.ok) return req;
    const { actors, relations } = req.value.snapshot;
    const auditRes = deps.orgChartEngine.auditOrgAndRelations(actors, relations);
    if (!auditRes.ok) return auditRes;
    return {
      ok: true,
      value: {
        actors,
        relations,
        audit: auditRes.value,
      },
    };
  };

  const buildActorDossier = (
    caseId: string,
    actorId: string,
  ): Result<{
    readonly actor: ActorNodeRecord;
    readonly relatedRelations: readonly ActorRelationRecord[];
    readonly linkedEntityIdsByKind: Readonly<Record<EntityKind, readonly string[]>>;
    readonly linkedCounts: Readonly<Record<EntityKind, number>>;
  }> => {
    const req = requireCaseSnapshot(caseId);
    if (!req.ok) return req;
    const { snapshot } = req.value;
    const linkedEntityIdsByKind = collectActorLinkedEntityIds(snapshot, actorId);
    const aggregatedRes = deps.orgChartEngine.aggregateActorDossier(
      actorId,
      snapshot.actors,
      snapshot.relations,
      linkedEntityIdsByKind,
    );
    if (!aggregatedRes.ok) return aggregatedRes;

    return {
      ok: true,
      value: {
        actor: aggregatedRes.value.actor,
        relatedRelations: aggregatedRes.value.relatedRelations,
        linkedEntityIdsByKind,
        linkedCounts: aggregatedRes.value.linkedCounts,
      },
    };
  };

  const registerAgreementAndExpandSchedule = async (
    caseId: string,
    spec: PaymentAgreementSpec,
  ): Promise<Result<{ readonly scheduledCount: number }>> => {
    const req = requireCaseSnapshot(caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;

    const expandedRes = deps.ledgerEngine.expandPaymentSchedule(spec);
    if (!expandedRes.ok) return expandedRes;

    const nextAgreements = [...snapshot.agreements, spec];
    const nextSchedules = [...snapshot.scheduledTransactions, ...expandedRes.value];
    const persistRes = await persistCaseStateChunk(tenantUid, caseId, 'payment-ledger', 'ledger', {
      agreements: nextAgreements,
      scheduledTransactions: nextSchedules,
    });
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(caseId, {
      ...snapshot,
      agreements: nextAgreements,
      scheduledTransactions: nextSchedules,
    });
    return { ok: true, value: { scheduledCount: expandedRes.value.length } };
  };

  const recordActualTransactionAndReconcile = async (
    caseId: string,
    tx: ActualTransaction,
    allocations: readonly MnAllocation[],
  ): Promise<Result<{ readonly reconciledRows: readonly ReconciledScheduleRow[] }>> => {
    const req = requireCaseSnapshot(caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;

    const nextActuals = [...snapshot.actualTransactions, tx];
    const nextAllocations = [...snapshot.allocations, ...allocations];
    const reconciledRes = deps.ledgerEngine.reconcileMn(
      snapshot.scheduledTransactions,
      nextActuals,
      nextAllocations,
    );
    if (!reconciledRes.ok) return reconciledRes;

    const persistRes = await persistCaseStateChunk(
      tenantUid,
      caseId,
      'payment-ledger',
      'ledger-actuals',
      { actualTransactions: nextActuals, allocations: nextAllocations },
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(caseId, {
      ...snapshot,
      actualTransactions: nextActuals,
      allocations: nextAllocations,
    });
    return { ok: true, value: { reconciledRows: reconciledRes.value.rows } };
  };

  const importPassbookStatementAndRecordTransactions = async (
    input: PassbookStatementImportInput,
  ): Promise<Result<PassbookStatementImportResult>> => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;

    const discrepancyPolicy = input.discrepancyPolicy ?? 'reject';
    if (discrepancyPolicy !== 'reject' && discrepancyPolicy !== 'allow-with-user-confirmation') {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message:
            'discrepancyPolicy は reject または allow-with-user-confirmation のみ指定可能です。',
        },
      };
    }

    if (
      input.agreementId !== undefined &&
      !snapshot.agreements.some((agr) => agr.agreementId === input.agreementId)
    ) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: `指定された契約 ID (${input.agreementId}) が事案内に見つかりません。`,
        },
      };
    }

    if (
      input.payerActorId !== undefined &&
      !snapshot.actors.some((actor) => actor.actorId === input.payerActorId)
    ) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: `指定された支払者 ID (${input.payerActorId}) が事案内に見つかりません。`,
        },
      };
    }

    if (
      input.payeeActorId !== undefined &&
      !snapshot.actors.some((actor) => actor.actorId === input.payeeActorId)
    ) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: `指定された受取者 ID (${input.payeeActorId}) が事案内に見つかりません。`,
        },
      };
    }

    const parsedRes = deps.ledgerEngine.parsePassbookStatement(input.rawStatementText);
    if (!parsedRes.ok) return parsedRes;

    const auditRes = deps.ledgerEngine.auditPassbookBalances(
      input.openingBalanceYen,
      parsedRes.value,
    );
    if (!auditRes.ok) return auditRes;

    if (!auditRes.value.balanced && discrepancyPolicy !== 'allow-with-user-confirmation') {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message:
            '通帳明細の残高連続性に不連続が検出されたため一括登録を中止しました。該当行を確認のうえ再実行してください。',
          details: {
            discrepancyRowIndexes: auditRes.value.discrepancyRowIndexes,
            parsedRowCount: parsedRes.value.length,
          },
        },
      };
    }

    const candidatesRes = deps.ledgerEngine.buildTransactionsFromPassbookRows(parsedRes.value, {
      direction: input.direction,
      ...(input.sourceEvidenceId !== undefined ? { sourceEvidenceId: input.sourceEvidenceId } : {}),
      ...(input.agreementId !== undefined ? { agreementId: input.agreementId } : {}),
      ...(input.payerActorId !== undefined ? { payerActorId: input.payerActorId } : {}),
      ...(input.payeeActorId !== undefined ? { payeeActorId: input.payeeActorId } : {}),
      ...(input.depositKind !== undefined ? { depositKind: input.depositKind } : {}),
      ...(input.withdrawalKind !== undefined ? { withdrawalKind: input.withdrawalKind } : {}),
    });
    if (!candidatesRes.ok) return candidatesRes;

    const existingAndBatchTxIds: string[] = [
      ...snapshot.scheduledTransactions.map((s) => s.txId),
      ...snapshot.actualTransactions.map((a) => a.txId),
    ];
    const recordedTransactions: ActualTransaction[] = [];

    for (const candidate of candidatesRes.value) {
      const dateCompact = candidate.actualDateYmd.replace(/-/g, '');
      const nextIdRes = deps.idAndBacklink.allocateNextId(
        'transaction',
        existingAndBatchTxIds,
        dateCompact,
      );
      if (!nextIdRes.ok) return nextIdRes;
      existingAndBatchTxIds.push(nextIdRes.value);

      recordedTransactions.push({
        txId: nextIdRes.value,
        actualDateYmd: candidate.actualDateYmd,
        amountYen: candidate.amountYen,
        kind: candidate.kind,
        ...(candidate.agreementId !== undefined ? { agreementId: candidate.agreementId } : {}),
        ...(candidate.payerActorId !== undefined ? { payerActorId: candidate.payerActorId } : {}),
        ...(candidate.payeeActorId !== undefined ? { payeeActorId: candidate.payeeActorId } : {}),
        ...(candidate.evidenceSubAnchor !== undefined
          ? { evidenceSubAnchor: candidate.evidenceSubAnchor }
          : {}),
        ...(candidate.memo.length > 0 ? { memo: candidate.memo } : {}),
      });
    }

    const nextActuals = [...snapshot.actualTransactions, ...recordedTransactions];
    const linkedActorIds = [
      ...(input.payerActorId ? [input.payerActorId] : []),
      ...(input.payeeActorId && input.payeeActorId !== input.payerActorId
        ? [input.payeeActorId]
        : []),
    ];
    const addedActorLinks: StoredActorEntityLink[] =
      linkedActorIds.length > 0
        ? recordedTransactions.map((tx) => ({
            entityKind: 'transaction',
            entityId: tx.txId,
            actorIds: linkedActorIds,
          }))
        : [];
    const nextActorLinks = [...(snapshot.actorLinkedEntities ?? []), ...addedActorLinks];

    const persistRes = await persistCaseStateChunk(
      tenantUid,
      input.caseId,
      'payment-ledger',
      'ledger-actuals',
      {
        actualTransactions: nextActuals,
        allocations: snapshot.allocations,
        actorLinkedEntities: nextActorLinks,
      },
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, {
      ...snapshot,
      actualTransactions: nextActuals,
      ...(addedActorLinks.length > 0 ? { actorLinkedEntities: nextActorLinks } : {}),
    });

    return {
      ok: true,
      value: {
        parsedRows: parsedRes.value,
        audit: auditRes.value,
        recordedTransactions,
      },
    };
  };

  const simulateDelayDamagesAndFees = (input: {
    readonly caseId: string;
    readonly delayInput: DelayDamagesInput;
    readonly claimAmountYen: number;
  }): Result<{
    readonly delayDamages: DelayDamagesResult;
    readonly smallClaimsEvaluation: SmallClaimsCapEvaluation;
    readonly stampFeeYen: number;
  }> => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;

    const delayRes = deps.claimCalculator.calculateDelayDamages(input.delayInput);
    if (!delayRes.ok) return delayRes;

    const capRes = deps.claimCalculator.evaluateSmallClaimsCap(input.claimAmountYen);
    if (!capRes.ok) return capRes;

    const stampRes = deps.claimCalculator.calculateCourtStampFee(input.claimAmountYen);
    if (!stampRes.ok) return stampRes;

    return {
      ok: true,
      value: {
        delayDamages: delayRes.value,
        smallClaimsEvaluation: capRes.value,
        stampFeeYen: stampRes.value.stampFeeYen,
      },
    };
  };

  const upsertContext = async (input: {
    readonly caseId: string;
    readonly contextId?: string;
    readonly title: string;
    readonly description: string;
    readonly category: ContextCategory;
    readonly periodNote?: string;
    readonly actorIds?: readonly string[];
    readonly evidenceIds?: readonly string[];
  }): Promise<Result<{ readonly context: StoredCaseContextRecord }>> => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;
    const trimmedTitle = input.title.trim();
    if (!trimmedTitle) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'title',
          message: '前提・背景のタイトルは必須です。',
        },
      };
    }

    const existing = snapshot.contexts ?? [];
    const nowIso = deps.clock.nowIso();
    let contextId = input.contextId?.trim() ?? '';
    let existingRecord: StoredCaseContextRecord | undefined;
    if (contextId) {
      existingRecord = existing.find((item) => item.contextId === contextId);
    } else {
      const alloc = deps.idAndBacklink.allocateNextId(
        'context',
        existing.map((item) => item.contextId),
      );
      if (!alloc.ok) return alloc;
      contextId = alloc.value;
    }

    const record: StoredCaseContextRecord = {
      contextId,
      title: trimmedTitle,
      description: input.description.trim(),
      category: input.category,
      ...(input.periodNote?.trim() ? { periodNote: input.periodNote.trim() } : {}),
      actorIds: [...new Set(input.actorIds ?? existingRecord?.actorIds ?? [])],
      evidenceIds: [...new Set(input.evidenceIds ?? existingRecord?.evidenceIds ?? [])],
      createdAtIso: existingRecord?.createdAtIso ?? nowIso,
      updatedAtIso: nowIso,
      ...(existingRecord?.softDeleted !== undefined
        ? { softDeleted: existingRecord.softDeleted }
        : {}),
    };

    const nextContexts = existingRecord
      ? existing.map((item) => (item.contextId === contextId ? record : item))
      : [...existing, record];

    const persistRes = await persistCaseStateChunk(tenantUid, input.caseId, 'context', contextId, {
      context: record,
    });
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, {
      ...snapshot,
      contexts: nextContexts,
    });
    return { ok: true, value: { context: record } };
  };

  const buildCurrentExpressionsMap = (
    snapshot: CaseAnalysisStateSnapshot,
  ): Record<string, TemporalExpression> => {
    const map: Record<string, TemporalExpression> = {
      ...(snapshot.temporalExpressionsByRefId ?? {}),
    };
    for (const evt of snapshot.events) {
      if (deps.timelineEngine.resolveEffectiveTemporalExpression) {
        map[evt.eventId] = deps.timelineEngine.resolveEffectiveTemporalExpression({
          temporalExpression: evt.temporalExpression,
          legacyDateText: evt.occurredAt,
          legacyPrecision: evt.precision,
          legacyAnchorPrevId: evt.anchorPrevEventId ?? null,
          legacyAnchorNextId: evt.anchorNextEventId ?? null,
        });
      } else if (evt.temporalExpression) {
        map[evt.eventId] = evt.temporalExpression;
      }
    }
    for (const ctx of snapshot.contexts ?? []) {
      if (!map[ctx.contextId]) {
        map[ctx.contextId] = ctx.temporalExpression ?? { kind: 'unknown' };
      }
    }
    for (const msg of snapshot.messages ?? []) {
      if (!map[msg.messageId]) {
        map[msg.messageId] = msg.temporalExpression ?? { kind: 'unknown' };
      }
    }
    for (const claim of snapshot.claims ?? []) {
      if (!map[claim.claimId]) {
        map[claim.claimId] = claim.referenceDateYmd
          ? { kind: 'day', dateText: claim.referenceDateYmd }
          : { kind: 'unknown' };
      }
    }
    for (const dl of snapshot.deadlines) {
      if (!map[dl.deadlineId]) {
        map[dl.deadlineId] = dl.dueDateYmd
          ? { kind: 'day', dateText: dl.dueDateYmd }
          : { kind: 'unknown' };
      }
    }
    for (const agr of snapshot.agreements) {
      if (!map[agr.agreementId]) {
        map[agr.agreementId] = agr.startDateYmd
          ? { kind: 'day', dateText: agr.startDateYmd }
          : { kind: 'unknown' };
      }
    }
    for (const tx of snapshot.scheduledTransactions) {
      if (!map[tx.txId]) {
        map[tx.txId] = tx.dueDateYmd
          ? { kind: 'day', dateText: tx.dueDateYmd }
          : { kind: 'unknown' };
      }
    }
    for (const tx of snapshot.actualTransactions) {
      if (!map[tx.txId]) {
        map[tx.txId] = tx.actualDateYmd
          ? { kind: 'day', dateText: tx.actualDateYmd }
          : { kind: 'unknown' };
      }
    }
    for (const node of snapshot.graphNodes) {
      if (!map[node.id] && !isNonTimelineActorOrLawRef(node.id, snapshot)) {
        map[node.id] = { kind: 'unknown' };
      }
    }
    return map;
  };

  const applyTemporalPatches = (
    snapshot: CaseAnalysisStateSnapshot,
    patches: readonly {
      readonly targetRefId: string;
      readonly nextExpression: TemporalExpression;
    }[],
    nowIso: string,
    editReason: string,
  ): Result<CaseAnalysisStateSnapshot> => {
    let nextEvents = snapshot.events;
    let nextContexts = snapshot.contexts;
    let nextMessages = snapshot.messages;
    const nextExprMap: Record<string, TemporalExpression> = {
      ...(snapshot.temporalExpressionsByRefId ?? {}),
    };

    for (const patch of patches) {
      nextExprMap[patch.targetRefId] = patch.nextExpression;

      const evtIdx = nextEvents.findIndex((e) => e.eventId === patch.targetRefId);
      if (evtIdx >= 0) {
        const existing = nextEvents[evtIdx];
        if (existing) {
          const derived = deriveEventFieldsFromTemporalExpression(patch.nextExpression);
          const beforeFields: Readonly<Record<string, string | null>> = {
            occurredAt: existing.occurredAt,
            precision: existing.precision,
            temporalExpression: JSON.stringify(existing.temporalExpression ?? null),
          };
          const afterFields: Readonly<Record<string, string | null>> = {
            occurredAt: derived.occurredAt,
            precision: derived.precision,
            temporalExpression: JSON.stringify(patch.nextExpression),
          };
          let baseTrail = existing.auditHistory;
          if (baseTrail.length === 0) {
            const initEntry = deps.auditTrailEngine.createInitialEntry({
              initialFields: beforeFields,
              createdAtIso: nowIso,
              reason: '初回記録',
            });
            if (!initEntry.ok) return initEntry;
            baseTrail = [initEntry.value];
          }
          const appended = deps.auditTrailEngine.appendAuditEntry({
            existingTrail: baseTrail,
            action: 'edit-fact',
            beforeFields,
            afterFields,
            editedAtIso: nowIso,
            reason: editReason.trim() || '統一日時表現を更新',
          });
          if (!appended.ok) return appended;
          const updatedEvt: StoredCaseEventRecord = {
            ...existing,
            occurredAt: derived.occurredAt,
            precision: derived.precision,
            temporalExpression: patch.nextExpression,
            anchorPrevEventId: derived.anchorPrevEventId,
            anchorNextEventId: derived.anchorNextEventId,
            auditHistory: appended.value,
          };
          nextEvents = nextEvents.map((e, i) => (i === evtIdx ? updatedEvt : e));
        }
      }

      if (nextContexts) {
        const ctxIdx = nextContexts.findIndex((c) => c.contextId === patch.targetRefId);
        if (ctxIdx >= 0) {
          nextContexts = nextContexts.map((c, i) =>
            i === ctxIdx
              ? { ...c, temporalExpression: patch.nextExpression, updatedAtIso: nowIso }
              : c,
          );
        }
      }

      if (nextMessages) {
        const msgIdx = nextMessages.findIndex((m) => m.messageId === patch.targetRefId);
        if (msgIdx >= 0) {
          // 原本5項目（messageId / occurredAtIso / recordedAtIso / senderRawName / bodySummary）は一切変更しない
          nextMessages = nextMessages.map((m, i) =>
            i === msgIdx ? { ...m, temporalExpression: patch.nextExpression } : m,
          );
        }
      }
    }

    return {
      ok: true,
      value: {
        ...snapshot,
        events: nextEvents,
        ...(nextContexts !== undefined ? { contexts: nextContexts } : {}),
        ...(nextMessages !== undefined ? { messages: nextMessages } : {}),
        temporalExpressionsByRefId: nextExprMap,
      },
    };
  };

  const updateEntityTemporalExpression = async (input: {
    readonly caseId: string;
    readonly entityRefId: string;
    readonly temporalExpression: TemporalExpression;
    readonly editReason?: string;
  }): Promise<
    Result<{
      readonly entityRefId: string;
      readonly temporalExpression: TemporalExpression;
      readonly edges: readonly FactGraphEdge[];
    }>
  > => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;

    const entityRefId = input.entityRefId.trim();
    if (!entityRefId) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'entityRefId',
          message: '対象エンティティIDは必須です。',
        },
      };
    }
    if (isNonTimelineActorOrLawRef(entityRefId, snapshot)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'entityRefId',
          message: '人物・法人および法条文には時系列日時表現を設定できません。',
        },
      };
    }
    if (!entityExistsInSnapshot(snapshot, entityRefId)) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: `対象エンティティ (${entityRefId}) が事案内に見つかりません。`,
        },
      };
    }

    if (!deps.timelineEngine.validateTemporalExpression) {
      return {
        ok: false,
        error: { code: 'INVARIANT_VIOLATION', message: '日時表現検証エンジンが未定義です。' },
      };
    }
    const validatedRes = deps.timelineEngine.validateTemporalExpression(
      input.temporalExpression,
      entityRefId,
    );
    if (!validatedRes.ok) return validatedRes;
    const validatedExpr = validatedRes.value;

    const currentExpressions = buildCurrentExpressionsMap(snapshot);
    const previousExpression: TemporalExpression = currentExpressions[entityRefId] ?? {
      kind: 'unknown',
    };
    const placedRefIds = new Set(snapshot.graphNodes.map((n) => n.id));

    let nextGraphEdges: readonly FactGraphEdge[] = snapshot.graphEdges;
    if (deps.timelineEngine.planTemporalToEdgeSync) {
      const planRes = deps.timelineEngine.planTemporalToEdgeSync({
        targetRefId: entityRefId,
        previousExpression,
        nextExpression: validatedExpr,
        existingEdges: snapshot.graphEdges.map((edge) => ({
          edgeId: edge.edgeId,
          fromRefId: edge.fromId,
          toRefId: edge.toId,
          kind: edge.kind,
        })),
        placedRefIds,
      });
      if (!planRes.ok) return planRes;

      const removeIdSet = new Set(planRes.value.edgeIdsToRemove);
      const filteredEdges = snapshot.graphEdges.filter((edge) => !removeIdSet.has(edge.edgeId));
      const addedEdges: FactGraphEdge[] = [];
      for (const spec of planRes.value.edgesToCreate) {
        if (!placedRefIds.has(spec.fromRefId) || !placedRefIds.has(spec.toRefId)) continue;
        const alreadyExists =
          filteredEdges.some(
            (e) => e.fromId === spec.fromRefId && e.toId === spec.toRefId && e.kind === spec.kind,
          ) ||
          addedEdges.some(
            (e) => e.fromId === spec.fromRefId && e.toId === spec.toRefId && e.kind === spec.kind,
          );
        if (alreadyExists) continue;
        addedEdges.push({
          edgeId: `edge-tn-${spec.fromRefId}-${spec.toRefId}`,
          fromId: spec.fromRefId,
          toId: spec.toRefId,
          kind: spec.kind,
        });
      }
      nextGraphEdges = [...filteredEdges, ...addedEdges];
    }

    const nowIso = deps.clock.nowIso();
    const patchedRes = applyTemporalPatches(
      { ...snapshot, graphEdges: nextGraphEdges },
      [{ targetRefId: entityRefId, nextExpression: validatedExpr }],
      nowIso,
      input.editReason ?? '統一日時表現を更新',
    );
    if (!patchedRes.ok) return patchedRes;
    const nextSnapshot = patchedRes.value;

    const persistRes = await persistCaseStateChunk(
      tenantUid,
      input.caseId,
      'temporal-expression',
      entityRefId,
      {
        entityRefId,
        temporalExpression: validatedExpr,
        edges: nextGraphEdges,
      },
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, nextSnapshot);
    return {
      ok: true,
      value: {
        entityRefId,
        temporalExpression: validatedExpr,
        edges: nextGraphEdges,
      },
    };
  };

  const updateFactGraphEdge = async (input: {
    readonly caseId: string;
    readonly edgeId: string;
    readonly patch: FactGraphEdgePatch;
  }): Promise<Result<{ readonly edges: readonly FactGraphEdge[] }>> => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;
    if (!deps.factGraphEngine.updateEdge) {
      return {
        ok: false,
        error: { code: 'INVARIANT_VIOLATION', message: 'エッジ更新エンジンが未定義です。' },
      };
    }
    const previousEdge = snapshot.graphEdges.find((e) => e.edgeId === input.edgeId);
    const updatedRes = deps.factGraphEngine.updateEdge(
      snapshot.graphNodes,
      snapshot.graphEdges,
      input.edgeId,
      input.patch,
      { knownActorIds: snapshot.actors.map((a) => a.actorId) },
    );
    if (!updatedRes.ok) return updatedRes;

    let nextSnapshot: CaseAnalysisStateSnapshot = {
      ...snapshot,
      graphEdges: updatedRes.value,
    };
    const nextEdge = updatedRes.value.find((e) => e.edgeId === input.edgeId);
    if (deps.timelineEngine.planEdgeToTemporalSync && previousEdge && nextEdge) {
      const currentExprMap = buildCurrentExpressionsMap(snapshot);
      const entityStatesByRefId: Record<
        string,
        { readonly refId: string; readonly effectiveExpression: TemporalExpression }
      > = {};
      for (const [refId, effectiveExpression] of Object.entries(currentExprMap)) {
        entityStatesByRefId[refId] = { refId, effectiveExpression };
      }
      const syncRes = deps.timelineEngine.planEdgeToTemporalSync({
        changeKind: 'update',
        previousEdge: {
          edgeId: previousEdge.edgeId,
          fromRefId: previousEdge.fromId,
          toRefId: previousEdge.toId,
          kind: previousEdge.kind,
        },
        edge: {
          edgeId: nextEdge.edgeId,
          fromRefId: nextEdge.fromId,
          toRefId: nextEdge.toId,
          kind: nextEdge.kind,
        },
        entityStatesByRefId,
      });
      if (!syncRes.ok) return syncRes;
      if (syncRes.value.length > 0) {
        const patchedRes = applyTemporalPatches(
          nextSnapshot,
          syncRes.value,
          deps.clock.nowIso(),
          '時系列関連エッジ変更に伴う同期',
        );
        if (!patchedRes.ok) return patchedRes;
        nextSnapshot = patchedRes.value;
      }
    }

    const persistRes = await persistCaseStateChunk(
      tenantUid,
      input.caseId,
      'fact-graph',
      input.edgeId,
      {
        edges: updatedRes.value,
        ...(nextSnapshot.temporalExpressionsByRefId !== undefined
          ? { temporalExpressionsByRefId: nextSnapshot.temporalExpressionsByRefId }
          : {}),
      },
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, nextSnapshot);
    return { ok: true, value: { edges: updatedRes.value } };
  };

  const toggleNodeAiFlagResolved = async (input: {
    readonly caseId: string;
    readonly nodeId: string;
    readonly flagId: string;
  }): Promise<
    Result<{ readonly nodeId: string; readonly flagId: string; readonly resolved: boolean }>
  > => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;

    const targetNodeIdx = snapshot.graphNodes.findIndex((n) => n.id === input.nodeId);
    const targetNode = targetNodeIdx >= 0 ? snapshot.graphNodes[targetNodeIdx] : undefined;
    if (!targetNode) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: `対象ノード (${input.nodeId}) が見つかりません。` },
      };
    }

    const flagIdx = targetNode.verificationFlags.findIndex(
      (flag, idx) =>
        flag.flagId === input.flagId ||
        `${targetNode.id}-flag-${idx}` === input.flagId ||
        `flag-idx-${idx}` === input.flagId,
    );
    const targetFlag = flagIdx >= 0 ? targetNode.verificationFlags[flagIdx] : undefined;
    if (!targetFlag) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: `対象フラグ (${input.flagId}) が見つかりません。` },
      };
    }

    const currentlyResolved = 'resolved' in targetFlag && targetFlag.resolved === true;
    const nextResolved = !currentlyResolved;
    const updatedFlag = {
      ...targetFlag,
      resolved: nextResolved,
    };
    const nextFlags = targetNode.verificationFlags.map((flag, idx) =>
      idx === flagIdx ? updatedFlag : flag,
    );
    const nextGraphNodes = snapshot.graphNodes.map((node, idx) =>
      idx === targetNodeIdx ? { ...node, verificationFlags: nextFlags } : node,
    );

    const persistRes = await persistCaseStateChunk(
      tenantUid,
      input.caseId,
      'fact-graph-flags',
      input.nodeId,
      { graphNodes: nextGraphNodes },
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, {
      ...snapshot,
      graphNodes: nextGraphNodes,
    });
    return {
      ok: true,
      value: {
        nodeId: input.nodeId,
        flagId: targetFlag.flagId || input.flagId,
        resolved: nextResolved,
      },
    };
  };

  const registerLegalDeadline = async (input: {
    readonly caseId: string;
    readonly title: string;
    readonly dueDateYmd: string;
    readonly category: LegalDeadlineRecord['category'];
    readonly description?: string;
    readonly lawRef?: string;
    readonly originEventId?: string;
    readonly involvedActorIds?: readonly string[];
  }): Promise<Result<{ readonly deadline: LegalDeadlineRecord }>> => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;

    const trimmedTitle = input.title.trim();
    if (trimmedTitle.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'title',
          message: '法的期限のタイトルは必須です。',
        },
      };
    }
    const trimmedDate = input.dueDateYmd.trim();
    if (!isValidStrictCalendarYmd(trimmedDate)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'dueDateYmd',
          message: `期日 (${input.dueDateYmd}) は実在する暦日 YYYY-MM-DD である必要があります。`,
        },
      };
    }

    const allocRes = deps.idAndBacklink.allocateNextId(
      'deadline',
      snapshot.deadlines.map((d) => d.deadlineId),
      trimmedDate.replace(/-/g, ''),
    );
    if (!allocRes.ok) return allocRes;

    const deadlineRecord: LegalDeadlineRecord = {
      deadlineId: allocRes.value,
      title: trimmedTitle,
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      category: input.category,
      dueDateYmd: trimmedDate,
      ...(input.originEventId?.trim() ? { triggerEntityId: input.originEventId.trim() } : {}),
      ...(input.lawRef?.trim() ? { basisLawId: input.lawRef.trim() } : {}),
      ...(input.involvedActorIds !== undefined
        ? { involvedActorIds: [...new Set(input.involvedActorIds)] }
        : {}),
      completed: false,
    };

    const nextDeadlines = [...snapshot.deadlines, deadlineRecord];
    const persistRes = await persistCaseStateChunk(
      tenantUid,
      input.caseId,
      'legal-deadlines',
      deadlineRecord.deadlineId,
      { deadlines: nextDeadlines },
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, {
      ...snapshot,
      deadlines: nextDeadlines,
    });
    return { ok: true, value: { deadline: deadlineRecord } };
  };

  const updateMessageMetadata = async (input: {
    readonly caseId: string;
    readonly messageId: string;
    readonly title?: string;
    readonly memo?: string;
    readonly involvedActorIds?: readonly string[];
    readonly linkedRefs?: readonly string[];
  }): Promise<Result<{ readonly messageId: string }>> => {
    const req = requireCaseSnapshot(input.caseId);
    if (!req.ok) return req;
    const { tenantUid, snapshot } = req.value;
    const messages = snapshot.messages ?? [];
    const target = messages.find((m) => m.messageId === input.messageId);
    if (!target) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: `メッセージ（${input.messageId}）が見つかりません。` },
      };
    }
    // 原本5項目（messageId / occurredAtIso / recordedAtIso / senderRawName / bodySummary）は一切変更しない
    const nextActorLinks = [...(snapshot.actorLinkedEntities ?? [])];
    if (input.involvedActorIds !== undefined) {
      const idx = nextActorLinks.findIndex(
        (l) => l.entityKind === 'message' && l.entityId === input.messageId,
      );
      const entry: StoredActorEntityLink = {
        entityKind: 'message',
        entityId: input.messageId,
        actorIds: [...new Set(input.involvedActorIds)],
      };
      if (idx >= 0) nextActorLinks[idx] = entry;
      else nextActorLinks.push(entry);
    }

    const persistRes = await persistCaseStateChunk(
      tenantUid,
      input.caseId,
      'message-meta',
      input.messageId,
      {
        messageId: input.messageId,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.memo !== undefined ? { memo: input.memo } : {}),
        ...(input.involvedActorIds !== undefined
          ? { involvedActorIds: [...new Set(input.involvedActorIds)] }
          : {}),
        ...(input.linkedRefs !== undefined ? { linkedRefs: [...new Set(input.linkedRefs)] } : {}),
      },
    );
    if (!persistRes.ok) return persistRes;

    deps.context.updateCaseSnapshot(input.caseId, {
      ...snapshot,
      actorLinkedEntities: nextActorLinks,
    });
    return { ok: true, value: { messageId: input.messageId } };
  };

  return {
    upsertEventWithAudit,
    insertUnknownDateEvent,
    buildUnifiedTimeline,
    buildUnifiedTimelineWithRanges,
    evaluateCaseDeadlines,
    upsertClaim,
    evaluateClaimsAndAdmissions,
    upsertContext,
    updateFactGraphEdge,
    toggleNodeAiFlagResolved,
    registerLegalDeadline,
    updateMessageMetadata,
    updateEntityTemporalExpression,
    buildFactEvidenceGraph,
    buildOrgOrRelationChart,
    buildActorDossier,
    registerAgreementAndExpandSchedule,
    recordActualTransactionAndReconcile,
    importPassbookStatementAndRecordTransactions,
    simulateDelayDamagesAndFees,
  };
}
