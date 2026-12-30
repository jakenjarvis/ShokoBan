/**
 * Vault Store Slice 4: Timeline, Deadlines, Actors, Node Graph, Claims & Payments Ledger (O-07 synced)
 * 所属抽象層: orchestrator (store/slices)
 */

import { useCallback } from 'react';
import type { DatePrecision, TemporalExpression } from '../../domain/common/contracts';
import type {
  ContextCategory,
  ContextRecord,
  DataScope,
  EventAuditEntry,
  FinancialTransaction,
  GraphEdge,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  GraphNode,
  LegalDeadline,
  PaymentAgreement,
  PaymentAllocation,
  Result,
  TimelineEvent,
  TimePrecision,
} from '../../domain/contracts';
import { contractPaymentLedgerEngine } from '../../domain/finance/contractPaymentLedgerEngine';
import { factEvidenceGraphEngine } from '../../domain/graph/factEvidenceGraphEngine';
import { unifiedIdAndBacklinkEngine } from '../../domain/identity/unifiedIdAndBacklinkEngine';
import { multiScaleTimelineEngine } from '../../domain/timeline/multiScaleTimelineEngine';
import type {
  ActorRecord,
  CaseRecord,
  ClaimAdmissionStatus,
  ClaimPleadingSummary,
  ClaimRecord,
  ClaimSide,
  GlobalVaultPayload,
} from '../contracts';
import { actorMigrationPlanner } from '../services/actorMigrationPlanner';
import type { SyncSliceResult } from './useSyncSlice';
import type { UiFeedbackSliceResult } from './useUiFeedbackSlice';
import {
  formatNextUnifiedId,
  projectCaseGraphForD17,
  toStoreError,
  toStoreResult,
  type VaultCoreBridge,
} from './vaultStoreTypes';

export interface AnalysisLedgerSliceDeps {
  readonly bridge: VaultCoreBridge;
  readonly ui: UiFeedbackSliceResult;
  readonly sync: SyncSliceResult;
}

export interface AnalysisLedgerSliceResult {
  readonly addTimelineEvent: (params: {
    title: string;
    description: string;
    occurredAt: string | null;
    precision: TimePrecision;
    temporalExpression?: TemporalExpression;
    insertBetweenOrderKeys?: [string | null, string | null];
    anchorPrevEventId?: string | null;
    anchorNextEventId?: string | null;
    involvedActorIds?: string[];
    linkedRefs?: string[];
  }) => Promise<Result<TimelineEvent>>;
  readonly editTimelineEvent: (
    eventId: string,
    patch: {
      title?: string;
      description?: string;
      occurredAt?: string | null;
      precision?: TimePrecision;
      temporalExpression?: TemporalExpression;
      anchorPrevEventId?: string | null;
      anchorNextEventId?: string | null;
      involvedActorIds?: readonly string[];
      linkedRefs?: readonly string[];
    },
    reason?: string,
  ) => Promise<Result<TimelineEvent>>;
  readonly upsertContext: (input: {
    readonly contextId?: string;
    readonly title: string;
    readonly description: string;
    readonly category: ContextCategory;
    readonly periodNote?: string;
    readonly temporalExpression?: TemporalExpression;
    readonly involvedActorIds?: readonly string[];
    readonly linkedRefs?: readonly string[];
  }) => Promise<Result<{ readonly context: ContextRecord; readonly graphNodeId: string }>>;
  readonly updateFactGraphEdge: (input: {
    readonly edgeId: string;
    readonly patch: {
      readonly sourceId?: string;
      readonly targetId?: string;
      readonly type?: GraphEdge['type'];
      readonly label?: string;
      readonly direction?: GraphEdgeDirection;
      readonly anchorMode?: GraphEdgeAnchorMode;
      readonly periodLabel?: string | null;
      readonly basisRefs?: readonly string[];
      readonly flipDirection?: boolean;
    };
  }) => Promise<Result<GraphEdge>>;
  readonly updateMessageMetadata: (input: {
    readonly messageId: string;
    readonly title?: string;
    readonly memo?: string;
    readonly temporalExpression?: TemporalExpression;
    readonly involvedActorIds?: readonly string[];
    readonly linkedRefs?: readonly string[];
  }) => Promise<Result<{ readonly messageId: string }>>;
  readonly updateEntityTemporalExpression: (input: {
    readonly entityRefId: string;
    readonly temporalExpression: TemporalExpression;
    readonly editReason?: string;
  }) => Promise<
    Result<{
      readonly entityRefId: string;
      readonly temporalExpression: TemporalExpression;
    }>
  >;
  readonly addLegalDeadline: (params: Omit<LegalDeadline, 'id'>) => Promise<Result<LegalDeadline>>;
  readonly updateLegalDeadline: (
    deadlineId: string,
    patch: Partial<Omit<LegalDeadline, 'id'>>,
  ) => Promise<Result<LegalDeadline>>;
  readonly addActor: (
    scope: DataScope,
    actor: Omit<ActorRecord, 'id' | 'scope' | 'caseId' | 'createdAtIso' | 'updatedAtIso'>,
  ) => Promise<ActorRecord | null>;
  readonly updateActor: (
    scope: DataScope,
    actorId: string,
    patch: Partial<ActorRecord>,
  ) => Promise<void>;
  readonly migrateActorBidirectional: (params: {
    direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
    actorId: string;
    sourceCaseId?: string;
    targetCaseId?: string;
    mode?: 'move' | 'independent-copy';
    forceCopyIfShared?: boolean;
  }) => Promise<
    Result<{
      mode: 'moved' | 'copied' | 'copied-due-to-shared-refs';
      blockingCaseIds: readonly string[];
    }>
  >;
  readonly upsertClaim: (input: {
    readonly claimId?: string;
    readonly side: ClaimSide;
    readonly title: string;
    readonly statement: string;
    readonly admissionStatus: ClaimAdmissionStatus;
    readonly referenceDateYmd: string | null;
    readonly temporalExpression?: TemporalExpression;
    readonly linkedRefs: readonly string[];
    readonly involvedActorIds?: readonly string[];
    readonly rebuttalNote?: string;
  }) => Promise<
    Result<{
      readonly claim: ClaimRecord;
      readonly summary: ClaimPleadingSummary;
      readonly graphNodeId?: string;
    }>
  >;
  readonly deleteClaim: (claimId: string) => Promise<Result<true>>;
  readonly addGraphNode: (node: Omit<GraphNode, 'id'>) => Promise<GraphNode | null>;
  readonly moveGraphNode: (nodeId: string, x: number, y: number) => Promise<void>;
  readonly addGraphEdge: (edge: Omit<GraphEdge, 'id'>) => Promise<void>;
  readonly deleteGraphEdge: (edgeId: string) => Promise<void>;
  readonly attachAiFlagToNode: (
    nodeId: string,
    severity: 'warn' | 'risk',
    note: string,
  ) => Promise<void>;
  readonly toggleNodeAiFlagResolved: (
    nodeId: string,
    flagId: string,
  ) => Promise<
    Result<{ readonly nodeId: string; readonly flagId: string; readonly resolved: boolean }>
  >;
  readonly addAgreementAndExpand: (
    agreement: Omit<PaymentAgreement, 'id'>,
  ) => Promise<Result<PaymentAgreement>>;
  readonly updateAgreement: (
    agreementId: string,
    patch: Partial<Omit<PaymentAgreement, 'id'>>,
  ) => Promise<Result<PaymentAgreement>>;
  readonly addFinancialTransaction: (
    tx: Omit<FinancialTransaction, 'id' | 'recordedAtIso'>,
  ) => Promise<FinancialTransaction | null>;
  readonly updateFinancialTransaction: (
    txId: string,
    patch: Partial<Omit<FinancialTransaction, 'id' | 'recordedAtIso'>>,
  ) => Promise<Result<FinancialTransaction>>;
  readonly addFinancialTransactionsBulk: (
    txInputs: readonly Omit<FinancialTransaction, 'id' | 'recordedAtIso'>[],
    progressLabel?: string,
  ) => Promise<Result<readonly FinancialTransaction[]>>;
  readonly addPaymentAllocation: (alloc: PaymentAllocation) => Promise<void>;
}

function toDatePrecisionFromTimePrecision(precision: TimePrecision): DatePrecision {
  if (precision === 'date') return 'day';
  return precision;
}

function toTimePrecisionFromTemporalKind(kind: TemporalExpression['kind']): TimePrecision {
  if (kind === 'second') return 'second';
  if (kind === 'minute') return 'minute';
  if (kind === 'day') return 'date';
  if (kind === 'month') return 'month';
  if (kind === 'year') return 'year';
  return 'unknown';
}

function isCalendarExpression(
  expr: TemporalExpression,
): expr is Extract<
  TemporalExpression,
  { readonly kind: 'second' | 'minute' | 'day' | 'month' | 'year' }
> {
  return (
    expr.kind === 'second' ||
    expr.kind === 'minute' ||
    expr.kind === 'day' ||
    expr.kind === 'month' ||
    expr.kind === 'year'
  );
}

function buildCaseTemporalExpressionMap(caseRec: CaseRecord): Record<string, TemporalExpression> {
  const map: Record<string, TemporalExpression> = {};
  for (const evt of caseRec.timelineEvents) {
    if (evt.softDeleted) continue;
    map[evt.id] = multiScaleTimelineEngine.resolveEffectiveTemporalExpression?.({
      temporalExpression: evt.temporalExpression,
      legacyDateText: evt.occurredAt,
      legacyPrecision: toDatePrecisionFromTimePrecision(evt.precision),
      legacyAnchorPrevId: evt.anchorPrevEventId ?? null,
      legacyAnchorNextId: evt.anchorNextEventId ?? null,
    }) ?? { kind: 'unknown' };
  }
  for (const ctx of caseRec.contexts ?? []) {
    if (ctx.softDeleted) continue;
    map[ctx.id] = ctx.temporalExpression ?? { kind: 'unknown' };
  }
  for (const clm of caseRec.claims ?? []) {
    if (clm.softDeleted) continue;
    if (clm.temporalExpression) map[clm.claimId] = clm.temporalExpression;
    else if (clm.referenceDateYmd)
      map[clm.claimId] = { kind: 'day', dateText: clm.referenceDateYmd };
    else map[clm.claimId] = { kind: 'unknown' };
  }
  for (const dl of caseRec.deadlines) {
    if (dl.softDeleted) continue;
    if (dl.temporalExpression) map[dl.id] = dl.temporalExpression;
    else if (dl.dueDateYmd) map[dl.id] = { kind: 'day', dateText: dl.dueDateYmd };
    else map[dl.id] = { kind: 'unknown' };
  }
  for (const agr of caseRec.agreements) {
    if (agr.softDeleted) continue;
    if (agr.temporalExpression) map[agr.id] = agr.temporalExpression;
    else if (agr.startDateYmd) map[agr.id] = { kind: 'day', dateText: agr.startDateYmd };
    else map[agr.id] = { kind: 'unknown' };
  }
  for (const tx of caseRec.transactions) {
    if (tx.softDeleted) continue;
    const txDate = tx.actualDateYmd ?? tx.dueDateYmd;
    if (tx.temporalExpression) map[tx.id] = tx.temporalExpression;
    else if (txDate) map[tx.id] = { kind: 'day', dateText: txDate };
    else map[tx.id] = { kind: 'unknown' };
  }
  for (const msg of caseRec.messages) {
    map[msg.id] = msg.temporalExpression ?? { kind: 'unknown' };
  }
  for (const ev of caseRec.evidences) {
    if (ev.softDeleted) continue;
    map[ev.id] = ev.temporalExpression ?? { kind: 'unknown' };
  }
  for (const doc of caseRec.documents) {
    if (doc.softDeleted) continue;
    map[doc.id] = doc.temporalExpression ?? { kind: 'unknown' };
  }
  return map;
}

function applyTemporalPatchToCaseRecord(
  caseRec: CaseRecord,
  entityRefId: string,
  nextExpr: TemporalExpression,
  nowIso: string,
  editReason?: string,
): CaseRecord {
  const isCal = isCalendarExpression(nextExpr);
  const nextAnchorPrev =
    (nextExpr.kind === 'between' || nextExpr.kind === 'after') &&
    nextExpr.lower.kind === 'entity' &&
    nextExpr.lower.refId.startsWith('EVT-')
      ? nextExpr.lower.refId
      : null;
  const nextAnchorNext =
    (nextExpr.kind === 'between' || nextExpr.kind === 'before') &&
    nextExpr.upper.kind === 'entity' &&
    nextExpr.upper.refId.startsWith('EVT-')
      ? nextExpr.upper.refId
      : null;

  return {
    ...caseRec,
    timelineEvents: caseRec.timelineEvents.map((e) => {
      if (e.id !== entityRefId) return e;
      const nextOccurredAt = isCal ? nextExpr.dateText : null;
      const nextPrecision = toTimePrecisionFromTemporalKind(nextExpr.kind);
      return {
        ...e,
        occurredAt: nextOccurredAt,
        precision: nextPrecision,
        temporalExpression: nextExpr,
        anchorPrevEventId: nextAnchorPrev,
        anchorNextEventId: nextAnchorNext,
        auditHistory: [
          ...e.auditHistory,
          {
            editedAtIso: nowIso,
            field: 'temporalExpression',
            beforeValue: JSON.stringify(e.temporalExpression ?? null),
            afterValue: JSON.stringify(nextExpr),
            ...(editReason ? { reason: editReason } : {}),
          },
        ],
      };
    }),
    contexts: (caseRec.contexts ?? []).map((ctx) =>
      ctx.id === entityRefId ? { ...ctx, temporalExpression: nextExpr, updatedAtIso: nowIso } : ctx,
    ),
    claims: (caseRec.claims ?? []).map((clm) =>
      clm.claimId === entityRefId
        ? {
            ...clm,
            temporalExpression: nextExpr,
            referenceDateYmd:
              isCal && nextExpr.dateText.length >= 10 ? nextExpr.dateText.slice(0, 10) : null,
            updatedAtIso: nowIso,
          }
        : clm,
    ),
    deadlines: caseRec.deadlines.map((dl) =>
      dl.id === entityRefId
        ? {
            ...dl,
            temporalExpression: nextExpr,
            ...(isCal && nextExpr.dateText.length >= 10
              ? { dueDateYmd: nextExpr.dateText.slice(0, 10) }
              : {}),
          }
        : dl,
    ),
    agreements: caseRec.agreements.map((agr) =>
      agr.id === entityRefId
        ? {
            ...agr,
            temporalExpression: nextExpr,
            ...(isCal && nextExpr.dateText.length >= 10
              ? { startDateYmd: nextExpr.dateText.slice(0, 10) }
              : {}),
          }
        : agr,
    ),
    transactions: caseRec.transactions.map((tx) =>
      tx.id === entityRefId
        ? {
            ...tx,
            temporalExpression: nextExpr,
            ...(isCal && nextExpr.dateText.length >= 10
              ? { dateYmd: nextExpr.dateText.slice(0, 10) }
              : {}),
          }
        : tx,
    ),
    // 原本不変保護: MSG-/E- は整理用 temporalExpression のみ更新し原本項目は絶対変更しない
    messages: caseRec.messages.map((msg) =>
      msg.id === entityRefId ? { ...msg, temporalExpression: nextExpr } : msg,
    ),
    evidences: caseRec.evidences.map((ev) =>
      ev.id === entityRefId ? { ...ev, temporalExpression: nextExpr } : ev,
    ),
    documents: caseRec.documents.map((doc) =>
      doc.id === entityRefId ? { ...doc, temporalExpression: nextExpr, updatedAtIso: nowIso } : doc,
    ),
  };
}

function syncCaseTemporalEdgesFromExpression(
  caseRec: CaseRecord,
  entityRefId: string,
  previousExpression: TemporalExpression | null,
  nextExpression: TemporalExpression,
): readonly GraphEdge[] {
  const placedRefToNodeId = new Map<string, string>();
  const nodeIdToRefId = new Map<string, string>();
  for (const node of caseRec.graphNodes) {
    placedRefToNodeId.set(node.refId, node.id);
    nodeIdToRefId.set(node.id, node.refId);
  }
  const planRes = multiScaleTimelineEngine.planTemporalToEdgeSync?.({
    targetRefId: entityRefId,
    previousExpression: previousExpression ?? { kind: 'unknown' },
    nextExpression,
    existingEdges: caseRec.graphEdges.map((e) => ({
      edgeId: e.id,
      fromRefId: nodeIdToRefId.get(e.sourceId) ?? e.sourceId,
      toRefId: nodeIdToRefId.get(e.targetId) ?? e.targetId,
      kind: e.type,
    })),
    placedRefIds: new Set(placedRefToNodeId.keys()),
  });
  if (!planRes || !planRes.ok) return caseRec.graphEdges;

  const removeSet = new Set(planRes.value.edgeIdsToRemove);
  const kept = caseRec.graphEdges.filter((e) => !removeSet.has(e.id));
  const added: GraphEdge[] = [];
  for (const spec of planRes.value.edgesToCreate) {
    const sourceId = placedRefToNodeId.get(spec.fromRefId);
    const targetId = placedRefToNodeId.get(spec.toRefId);
    if (!sourceId || !targetId) continue;
    const exists =
      kept.some(
        (e) => e.sourceId === sourceId && e.targetId === targetId && e.type === spec.kind,
      ) ||
      added.some((e) => e.sourceId === sourceId && e.targetId === targetId && e.type === spec.kind);
    if (exists) continue;
    added.push({
      id: `edge_tn_${spec.fromRefId}_${spec.toRefId}`,
      sourceId,
      targetId,
      type: 'timeline-next',
      label: '',
      direction: 'directed',
      basisRefs: [],
    });
  }
  return [...kept, ...added];
}

function applyEdgeToTemporalSyncOnCase(
  caseRec: CaseRecord,
  input: {
    readonly changeKind: 'add' | 'update' | 'delete';
    readonly previousEdge?: GraphEdge;
    readonly nextEdge?: GraphEdge;
  },
  nowIso: string,
): CaseRecord {
  const targetEdge = input.nextEdge ?? input.previousEdge;
  if (!targetEdge) return caseRec;
  const nodeIdToRefId = new Map(caseRec.graphNodes.map((n) => [n.id, n.refId] as const));
  const toSnapshot = (edge: GraphEdge) => ({
    edgeId: edge.id,
    fromRefId: nodeIdToRefId.get(edge.sourceId) ?? edge.sourceId,
    toRefId: nodeIdToRefId.get(edge.targetId) ?? edge.targetId,
    kind: edge.type,
  });
  const exprMap = buildCaseTemporalExpressionMap(caseRec);
  const entityStatesByRefId: Record<
    string,
    { readonly refId: string; readonly effectiveExpression: TemporalExpression }
  > = {};
  for (const [refId, effectiveExpression] of Object.entries(exprMap)) {
    entityStatesByRefId[refId] = { refId, effectiveExpression };
  }
  const syncRes = multiScaleTimelineEngine.planEdgeToTemporalSync?.({
    changeKind: input.changeKind === 'delete' ? 'remove' : input.changeKind,
    ...(input.previousEdge ? { previousEdge: toSnapshot(input.previousEdge) } : {}),
    edge: toSnapshot(targetEdge),
    entityStatesByRefId,
  });
  if (!syncRes || !syncRes.ok || syncRes.value.length === 0) return caseRec;

  let working = caseRec;
  for (const patch of syncRes.value) {
    working = applyTemporalPatchToCaseRecord(
      working,
      patch.targetRefId,
      patch.nextExpression,
      nowIso,
      '時系列関連エッジ変更に伴う自動同期',
    );
  }
  return working;
}

export function useAnalysisLedgerSlice(deps: AnalysisLedgerSliceDeps): AnalysisLedgerSliceResult {
  const { bridge, ui, sync } = deps;
  const { header, globalData, setGlobalData, cases, setCases, activeCase } = bridge;
  const { runTrackedTask, setNoticeBanner } = ui;
  const { commitActiveCase, commitGlobalData, persistGlobalEncrypted, persistCaseEncrypted } = sync;

  const addTimelineEvent = useCallback(
    async (params: {
      title: string;
      description: string;
      occurredAt: string | null;
      precision: TimePrecision;
      temporalExpression?: TemporalExpression;
      insertBetweenOrderKeys?: [string | null, string | null];
      anchorPrevEventId?: string | null;
      anchorNextEventId?: string | null;
      involvedActorIds?: string[];
      linkedRefs?: string[];
    }): Promise<Result<TimelineEvent>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const nowIso = new Date().toISOString();
      const rawDigits = params.occurredAt?.replace(/[^0-9]/g, '').slice(0, 8) ?? '';
      const ymd =
        params.precision === 'unknown' || rawDigits.length === 0
          ? undefined
          : rawDigits.padEnd(8, '0');
      const idRes = formatNextUnifiedId(
        'EVT',
        activeCase.timelineEvents.map((e) => e.id),
        ymd,
      );
      if (!idRes.ok) return idRes;

      const sortedKeys = [...activeCase.timelineEvents].map((e) => e.timelineOrder).sort();
      const prevAnchorEvent = params.anchorPrevEventId
        ? activeCase.timelineEvents.find((e) => e.id === params.anchorPrevEventId)
        : undefined;
      const nextAnchorEvent = params.anchorNextEventId
        ? activeCase.timelineEvents.find((e) => e.id === params.anchorNextEventId)
        : undefined;

      const [prevK, nextK] =
        params.precision === 'unknown' && (prevAnchorEvent || nextAnchorEvent)
          ? [prevAnchorEvent?.timelineOrder ?? null, nextAnchorEvent?.timelineOrder ?? null]
          : (params.insertBetweenOrderKeys ?? [sortedKeys[sortedKeys.length - 1] ?? null, null]);

      let orderRes: Result<string>;
      if (prevK !== null && nextK !== null && prevK >= nextK) {
        let lastSlotRank: string | null = null;
        for (const existing of activeCase.timelineEvents) {
          if (
            existing.precision === 'unknown' &&
            (existing.anchorPrevEventId ?? null) === (params.anchorPrevEventId ?? null) &&
            (existing.anchorNextEventId ?? null) === (params.anchorNextEventId ?? null)
          ) {
            if (lastSlotRank === null || existing.timelineOrder > lastSlotRank) {
              lastSlotRank = existing.timelineOrder;
            }
          }
        }
        orderRes = toStoreResult(
          multiScaleTimelineEngine.generateMidpointLexoRank(lastSlotRank, null),
        );
      } else {
        orderRes = toStoreResult(multiScaleTimelineEngine.generateMidpointLexoRank(prevK, nextK));
      }
      if (!orderRes.ok) return orderRes;

      const evt: TimelineEvent = {
        id: idRes.value,
        title: params.title.trim(),
        description: params.description.trim(),
        occurredAt: params.precision === 'unknown' ? null : params.occurredAt,
        precision: params.precision,
        ...(params.temporalExpression !== undefined
          ? { temporalExpression: params.temporalExpression }
          : {}),
        recordedAtIso: nowIso,
        timelineOrder: orderRes.value,
        ...(params.precision === 'unknown'
          ? {
              anchorPrevEventId: params.anchorPrevEventId ?? null,
              anchorNextEventId: params.anchorNextEventId ?? null,
            }
          : {}),
        involvedActorIds: params.involvedActorIds ?? [],
        linkedRefs: params.linkedRefs ?? [],
        auditHistory: [],
      };
      await commitActiveCase(
        (c) => ({ ...c, timelineEvents: [...c.timelineEvents, evt] }),
        `${evt.id} を時系列へ記録中`,
      );
      return { ok: true, value: evt };
    },
    [activeCase, commitActiveCase],
  );

  const editTimelineEvent = useCallback(
    async (
      eventId: string,
      patch: {
        title?: string;
        description?: string;
        occurredAt?: string | null;
        precision?: TimePrecision;
        temporalExpression?: TemporalExpression;
        anchorPrevEventId?: string | null;
        anchorNextEventId?: string | null;
        involvedActorIds?: readonly string[];
        linkedRefs?: readonly string[];
      },
      reason?: string,
    ): Promise<Result<TimelineEvent>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const target = activeCase.timelineEvents.find((e) => e.id === eventId);
      if (!target) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の出来事が見つかりません。' },
        };
      }
      if (patch.temporalExpression !== undefined) {
        const exprCheck = multiScaleTimelineEngine.validateTemporalExpression?.(
          patch.temporalExpression,
          eventId,
        );
        if (exprCheck && !exprCheck.ok) return toStoreResult(exprCheck);
      }
      const editedAtIso = new Date().toISOString();
      const newEntries: EventAuditEntry[] = [];
      if (patch.title !== undefined && patch.title !== target.title) {
        newEntries.push({
          editedAtIso,
          field: 'title',
          beforeValue: target.title,
          afterValue: patch.title,
          ...(reason ? { reason } : {}),
        });
      }
      if (patch.description !== undefined && patch.description !== target.description) {
        newEntries.push({
          editedAtIso,
          field: 'description',
          beforeValue: target.description,
          afterValue: patch.description,
          ...(reason ? { reason } : {}),
        });
      }
      if (patch.occurredAt !== undefined && patch.occurredAt !== target.occurredAt) {
        newEntries.push({
          editedAtIso,
          field: 'occurredAt',
          beforeValue: target.occurredAt ?? '',
          afterValue: patch.occurredAt ?? '',
          ...(reason ? { reason } : {}),
        });
      }
      const hasMetaChange =
        patch.precision !== undefined ||
        patch.temporalExpression !== undefined ||
        patch.anchorPrevEventId !== undefined ||
        patch.anchorNextEventId !== undefined ||
        patch.involvedActorIds !== undefined ||
        patch.linkedRefs !== undefined;
      if (newEntries.length === 0 && !hasMetaChange) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '変更された項目がありません。' },
        };
      }
      const prevEffective = multiScaleTimelineEngine.resolveEffectiveTemporalExpression?.({
        temporalExpression: target.temporalExpression,
        legacyDateText: target.occurredAt,
        legacyPrecision: toDatePrecisionFromTimePrecision(target.precision),
        legacyAnchorPrevId: target.anchorPrevEventId ?? null,
        legacyAnchorNextId: target.anchorNextEventId ?? null,
      }) ?? { kind: 'unknown' };
      const updatedEvent: TimelineEvent = {
        ...target,
        title: patch.title ?? target.title,
        description: patch.description ?? target.description,
        occurredAt: patch.occurredAt !== undefined ? patch.occurredAt : target.occurredAt,
        precision: patch.precision ?? target.precision,
        ...(patch.temporalExpression !== undefined
          ? { temporalExpression: patch.temporalExpression }
          : {}),
        anchorPrevEventId:
          patch.anchorPrevEventId !== undefined
            ? patch.anchorPrevEventId
            : target.anchorPrevEventId,
        anchorNextEventId:
          patch.anchorNextEventId !== undefined
            ? patch.anchorNextEventId
            : target.anchorNextEventId,
        involvedActorIds:
          patch.involvedActorIds !== undefined
            ? [...patch.involvedActorIds]
            : target.involvedActorIds,
        linkedRefs: patch.linkedRefs !== undefined ? [...patch.linkedRefs] : target.linkedRefs,
        auditHistory: [...target.auditHistory, ...newEntries],
      };
      await commitActiveCase((c) => {
        const nextEdges =
          patch.temporalExpression !== undefined
            ? syncCaseTemporalEdgesFromExpression(
                c,
                eventId,
                prevEffective,
                patch.temporalExpression,
              )
            : c.graphEdges;
        return {
          ...c,
          timelineEvents: c.timelineEvents.map((e) => (e.id === eventId ? updatedEvent : e)),
          graphNodes: c.graphNodes.map((n) =>
            n.refId === eventId ? { ...n, label: updatedEvent.title } : n,
          ),
          graphEdges: nextEdges,
        };
      }, `${eventId} の監査履歴付更新を保存中`);
      return { ok: true, value: updatedEvent };
    },
    [activeCase, commitActiveCase],
  );

  const upsertContext = useCallback(
    async (input: {
      readonly contextId?: string;
      readonly title: string;
      readonly description: string;
      readonly category: ContextCategory;
      readonly periodNote?: string;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds?: readonly string[];
      readonly linkedRefs?: readonly string[];
    }): Promise<Result<{ readonly context: ContextRecord; readonly graphNodeId: string }>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const cleanTitle = input.title.trim();
      if (!cleanTitle) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'タイトルは空にできません。' },
        };
      }
      const existingContexts = activeCase.contexts ?? [];
      const nowIso = new Date().toISOString();
      let resolvedId: string;
      let createdAtIso: string;
      let existingIdx = -1;
      let prevExpr: TemporalExpression | null = null;

      if (input.contextId) {
        existingIdx = existingContexts.findIndex((c) => c.id === input.contextId);
        const existing = existingIdx >= 0 ? existingContexts[existingIdx] : undefined;
        if (!existing || existing.softDeleted) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: '更新対象の背景・前提事情 (CTX-) が見つかりません。',
            },
          };
        }
        resolvedId = existing.id;
        createdAtIso = existing.createdAtIso;
        prevExpr = existing.temporalExpression ?? null;
      } else {
        const idRes = formatNextUnifiedId(
          'CTX',
          existingContexts.map((c) => c.id),
        );
        if (!idRes.ok) return idRes;
        resolvedId = idRes.value;
        createdAtIso = nowIso;
      }

      if (input.temporalExpression !== undefined) {
        const validated = multiScaleTimelineEngine.validateTemporalExpression?.(
          input.temporalExpression,
          resolvedId,
        );
        if (validated && !validated.ok) return toStoreResult(validated);
      }

      const nextContext: ContextRecord = {
        id: resolvedId,
        title: cleanTitle,
        description: input.description.trim(),
        category: input.category,
        ...(input.periodNote?.trim() ? { periodNote: input.periodNote.trim() } : {}),
        ...(input.temporalExpression !== undefined
          ? { temporalExpression: input.temporalExpression }
          : prevExpr !== null
            ? { temporalExpression: prevExpr }
            : {}),
        involvedActorIds: [...(input.involvedActorIds ?? [])],
        evidenceIds: [...(input.linkedRefs ?? [])],
        createdAtIso,
        updatedAtIso: nowIso,
      };
      const nextContexts =
        existingIdx >= 0
          ? existingContexts.map((c, idx) => (idx === existingIdx ? nextContext : c))
          : [...existingContexts, nextContext];
      const existingNodeIdx = activeCase.graphNodes.findIndex((n) => n.refId === resolvedId);
      const createdNodeId = `node_${Date.now().toString(36)}_${activeCase.graphNodes.length}`;
      const syncedNodeId =
        existingNodeIdx >= 0 ? activeCase.graphNodes[existingNodeIdx].id : createdNodeId;
      const nextGraphNodes: readonly GraphNode[] =
        existingNodeIdx >= 0
          ? activeCase.graphNodes.map((n, idx) =>
              idx === existingNodeIdx ? { ...n, label: nextContext.title } : n,
            )
          : [
              ...activeCase.graphNodes,
              {
                id: createdNodeId,
                type: 'context',
                refId: resolvedId,
                label: nextContext.title,
                x: 60 + (activeCase.graphNodes.length % 4) * 195,
                y: 60 + Math.floor(activeCase.graphNodes.length / 4) * 120,
              },
            ];

      await commitActiveCase((c) => {
        const nextEdges =
          input.temporalExpression !== undefined
            ? syncCaseTemporalEdgesFromExpression(
                { ...c, graphNodes: nextGraphNodes },
                resolvedId,
                prevExpr,
                input.temporalExpression,
              )
            : c.graphEdges;
        return {
          ...c,
          contexts: nextContexts,
          graphNodes: nextGraphNodes,
          graphEdges: nextEdges,
        };
      }, `${resolvedId} を背景・前提事情として保存中`);
      return { ok: true, value: { context: nextContext, graphNodeId: syncedNodeId } };
    },
    [activeCase, commitActiveCase],
  );

  const updateFactGraphEdge = useCallback(
    async (input: {
      readonly edgeId: string;
      readonly patch: {
        readonly sourceId?: string;
        readonly targetId?: string;
        readonly type?: GraphEdge['type'];
        readonly label?: string;
        readonly direction?: GraphEdgeDirection;
        readonly anchorMode?: GraphEdgeAnchorMode;
        readonly periodLabel?: string | null;
        readonly basisRefs?: readonly string[];
        readonly flipDirection?: boolean;
      };
    }): Promise<Result<GraphEdge>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const target = activeCase.graphEdges.find((e) => e.id === input.edgeId);
      if (!target) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '更新対象の関係線が見つかりません。' },
        };
      }
      const baseSourceId =
        input.patch.sourceId !== undefined ? input.patch.sourceId.trim() : target.sourceId;
      const baseTargetId =
        input.patch.targetId !== undefined ? input.patch.targetId.trim() : target.targetId;
      if (!baseSourceId || !baseTargetId) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '関係線の起点・終点は空にできません。' },
        };
      }
      const nextSourceId = input.patch.flipDirection ? baseTargetId : baseSourceId;
      const nextTargetId = input.patch.flipDirection ? baseSourceId : baseTargetId;
      if (nextSourceId === nextTargetId) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '同一対象への自己ループ関係線は設定できません。',
          },
        };
      }
      const nextType = input.patch.type ?? target.type;
      const nextLabel = input.patch.label !== undefined ? input.patch.label.trim() : target.label;
      const normLabel = nextLabel.normalize('NFKC').trim().toLowerCase();
      const duplicate = activeCase.graphEdges.some(
        (other) =>
          other.id !== input.edgeId &&
          other.sourceId === nextSourceId &&
          other.targetId === nextTargetId &&
          other.type === nextType &&
          other.label.normalize('NFKC').trim().toLowerCase() === normLabel,
      );
      if (duplicate) {
        return {
          ok: false,
          error: {
            code: 'DUPLICATE_ID',
            message: '同一の起点・終点・種別・ラベルの関係線が既に存在します。',
          },
        };
      }
      const nextPeriodLabel =
        input.patch.periodLabel === undefined
          ? target.periodLabel
          : input.patch.periodLabel === null || input.patch.periodLabel.trim().length === 0
            ? undefined
            : input.patch.periodLabel.trim();
      const nextBasisRefs =
        input.patch.basisRefs !== undefined
          ? [...new Set(input.patch.basisRefs.map((r) => r.trim()).filter(Boolean))]
          : target.basisRefs;

      const updatedEdge: GraphEdge = {
        id: target.id,
        sourceId: nextSourceId,
        targetId: nextTargetId,
        type: nextType,
        label: nextLabel,
        basisRefs: nextBasisRefs,
        ...(input.patch.direction !== undefined
          ? { direction: input.patch.direction }
          : target.direction !== undefined
            ? { direction: target.direction }
            : {}),
        ...(input.patch.anchorMode !== undefined
          ? { anchorMode: input.patch.anchorMode }
          : target.anchorMode !== undefined
            ? { anchorMode: target.anchorMode }
            : {}),
        ...(nextPeriodLabel !== undefined ? { periodLabel: nextPeriodLabel } : {}),
      };
      const nowIso = new Date().toISOString();
      await commitActiveCase((c) => {
        const withEdges: CaseRecord = {
          ...c,
          graphEdges: c.graphEdges.map((e) => (e.id === input.edgeId ? updatedEdge : e)),
        };
        return applyEdgeToTemporalSyncOnCase(
          withEdges,
          { changeKind: 'update', previousEdge: target, nextEdge: updatedEdge },
          nowIso,
        );
      }, '関係線の設定を暗号化保存中');
      return { ok: true, value: updatedEdge };
    },
    [activeCase, commitActiveCase],
  );

  const updateMessageMetadata = useCallback(
    async (input: {
      readonly messageId: string;
      readonly title?: string;
      readonly memo?: string;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds?: readonly string[];
      readonly linkedRefs?: readonly string[];
    }): Promise<Result<{ readonly messageId: string }>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const target = activeCase.messages.find((m) => m.id === input.messageId);
      if (!target) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象のメッセージ (MSG-) が見つかりません。' },
        };
      }
      if (input.temporalExpression !== undefined) {
        const validated = multiScaleTimelineEngine.validateTemporalExpression?.(
          input.temporalExpression,
          input.messageId,
        );
        if (validated && !validated.ok) return toStoreResult(validated);
      }
      const prevExpr = target.temporalExpression ?? null;
      const nextTitle = input.title !== undefined ? input.title.trim() : target.title;
      await commitActiveCase((c) => {
        const nextEdges =
          input.temporalExpression !== undefined
            ? syncCaseTemporalEdgesFromExpression(
                c,
                input.messageId,
                prevExpr,
                input.temporalExpression,
              )
            : c.graphEdges;
        return {
          ...c,
          messages: c.messages.map((m) =>
            m.id === input.messageId
              ? {
                  ...m,
                  ...(nextTitle !== undefined ? { title: nextTitle } : {}),
                  ...(input.memo !== undefined ? { memo: input.memo } : {}),
                  ...(input.temporalExpression !== undefined
                    ? { temporalExpression: input.temporalExpression }
                    : {}),
                  ...(input.involvedActorIds !== undefined
                    ? { involvedActorIds: [...input.involvedActorIds] }
                    : {}),
                  ...(input.linkedRefs !== undefined ? { linkedRefs: [...input.linkedRefs] } : {}),
                }
              : m,
          ),
          ...(nextTitle
            ? {
                graphNodes: c.graphNodes.map((n) =>
                  n.refId === input.messageId ? { ...n, label: nextTitle } : n,
                ),
              }
            : {}),
          graphEdges: nextEdges,
        };
      }, `${input.messageId} の補足メタデータを保存中`);
      return { ok: true, value: { messageId: input.messageId } };
    },
    [activeCase, commitActiveCase],
  );

  const updateEntityTemporalExpression = useCallback(
    async (input: {
      readonly entityRefId: string;
      readonly temporalExpression: TemporalExpression;
      readonly editReason?: string;
    }): Promise<
      Result<{
        readonly entityRefId: string;
        readonly temporalExpression: TemporalExpression;
      }>
    > => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const entityRefId = input.entityRefId.trim();
      if (!entityRefId) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象項目が指定されていません。' },
        };
      }
      const validated = multiScaleTimelineEngine.validateTemporalExpression?.(
        input.temporalExpression,
        entityRefId,
      );
      if (!validated || !validated.ok) {
        return validated
          ? toStoreResult(validated)
          : {
              ok: false,
              error: { code: 'INVALID_INPUT', message: '日時表現検証エンジンが未定義です。' },
            };
      }
      const nextExpr = validated.value;
      const nowIso = new Date().toISOString();

      await commitActiveCase((c) => {
        const prevMap = buildCaseTemporalExpressionMap(c);
        const prevExpr = prevMap[entityRefId] ?? null;
        const nextEdges = syncCaseTemporalEdgesFromExpression(c, entityRefId, prevExpr, nextExpr);
        return applyTemporalPatchToCaseRecord(
          { ...c, graphEdges: nextEdges },
          entityRefId,
          nextExpr,
          nowIso,
          input.editReason ?? '日時・順序設定を更新',
        );
      }, '日時・前後順序の設定を暗号化保存中');
      return { ok: true, value: { entityRefId, temporalExpression: nextExpr } };
    },
    [activeCase, commitActiveCase],
  );

  const addLegalDeadline = useCallback(
    async (params: Omit<LegalDeadline, 'id'>): Promise<Result<LegalDeadline>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const trimmedTitle = params.title.trim();
      if (!trimmedTitle) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '法的期限のタイトルは必須です。' },
        };
      }
      const ymd = params.dueDateYmd.replace(/-/g, '');
      const idRes = formatNextUnifiedId(
        'DDL',
        activeCase.deadlines.map((d) => d.id),
        ymd,
      );
      if (!idRes.ok) return idRes;
      const created: LegalDeadline = {
        ...params,
        title: trimmedTitle,
        id: idRes.value,
      };
      await commitActiveCase(
        (c) => ({ ...c, deadlines: [...c.deadlines, created] }),
        '法的期限を登録中',
      );
      return { ok: true, value: created };
    },
    [activeCase, commitActiveCase],
  );

  const updateLegalDeadline = useCallback(
    async (
      deadlineId: string,
      patch: Partial<Omit<LegalDeadline, 'id'>>,
    ): Promise<Result<LegalDeadline>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const target = activeCase.deadlines.find((d) => d.id === deadlineId);
      if (!target) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の期限 (DDL-) が見つかりません。' },
        };
      }
      const updated: LegalDeadline = { ...target, ...patch };
      await commitActiveCase(
        (c) => ({
          ...c,
          deadlines: c.deadlines.map((d) => (d.id === deadlineId ? updated : d)),
          graphNodes: c.graphNodes.map((n) =>
            n.refId === deadlineId ? { ...n, label: updated.title } : n,
          ),
        }),
        `${deadlineId} を更新中`,
      );
      return { ok: true, value: updated };
    },
    [activeCase, commitActiveCase],
  );

  const addActor = useCallback(
    async (
      scope: DataScope,
      actorInput: Omit<ActorRecord, 'id' | 'scope' | 'caseId' | 'createdAtIso' | 'updatedAtIso'>,
    ): Promise<ActorRecord | null> => {
      const allIds = [
        ...globalData.actors.map((a) => a.id),
        ...cases.flatMap((c) => c.actors.map((a) => a.id)),
      ];
      const idRes = formatNextUnifiedId('ACT', allIds);
      if (!idRes.ok) return null;
      const nowIso = new Date().toISOString();
      const record: ActorRecord = {
        ...actorInput,
        id: idRes.value,
        scope,
        caseId: scope === 'case' ? activeCase?.id : undefined,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };
      if (scope === 'global') {
        await commitGlobalData(
          (g) => ({ ...g, actors: [...g.actors, record] }),
          '共通人物マスタを暗号化保存中',
        );
      } else {
        await commitActiveCase(
          (c) => ({ ...c, actors: [...c.actors, record] }),
          '事案別人物マスタを暗号化保存中',
        );
      }
      return record;
    },
    [globalData.actors, cases, activeCase?.id, commitGlobalData, commitActiveCase],
  );

  const updateActor = useCallback(
    async (scope: DataScope, actorId: string, patch: Partial<ActorRecord>) => {
      const nowIso = new Date().toISOString();
      if (scope === 'global') {
        await commitGlobalData((g) => ({
          ...g,
          actors: g.actors.map((a) =>
            a.id === actorId ? { ...a, ...patch, updatedAtIso: nowIso } : a,
          ),
        }));
      } else {
        await commitActiveCase((c) => ({
          ...c,
          actors: c.actors.map((a) =>
            a.id === actorId ? { ...a, ...patch, updatedAtIso: nowIso } : a,
          ),
        }));
      }
    },
    [commitGlobalData, commitActiveCase],
  );

  const migrateActorBidirectional = useCallback(
    async (params: {
      direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
      actorId: string;
      sourceCaseId?: string;
      targetCaseId?: string;
      mode?: 'move' | 'independent-copy';
      forceCopyIfShared?: boolean;
    }): Promise<
      Result<{
        mode: 'moved' | 'copied' | 'copied-due-to-shared-refs';
        blockingCaseIds: readonly string[];
      }>
    > => {
      if (!header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '金庫が解錠されていません。' },
        };
      }
      const sourceCaseId =
        params.direction === 'global-to-case'
          ? 'GLOBAL'
          : (params.sourceCaseId ?? activeCase?.id ?? '');
      const targetCaseId =
        params.direction === 'case-to-global'
          ? 'GLOBAL'
          : (params.targetCaseId ?? activeCase?.id ?? '');
      const nowIso = new Date().toISOString();
      const outcome = actorMigrationPlanner.planAndApplyMigration({
        direction: params.direction,
        actorId: params.actorId,
        sourceCaseId,
        targetCaseId,
        globalActors: globalData.actors,
        cases,
        nowIso,
        ...(params.mode ? { mode: params.mode } : {}),
        forceCopyIfShared: params.forceCopyIfShared,
      });
      if (!outcome.ok) return outcome;

      return runTrackedTask('2フェーズ双方向マスタ移設を実行中', async (setPct) => {
        if (params.direction !== 'case-to-case') {
          const nextGlobal: GlobalVaultPayload = {
            ...globalData,
            actors: outcome.value.nextGlobalActors,
            revision: globalData.revision + 1,
          };
          setGlobalData(nextGlobal);
          await persistGlobalEncrypted(nextGlobal, header);
        }
        setCases(outcome.value.nextCases);
        setPct(45);
        const affectedIds = new Set<string>();
        if (sourceCaseId !== 'GLOBAL' && sourceCaseId) affectedIds.add(sourceCaseId);
        if (targetCaseId !== 'GLOBAL' && targetCaseId) affectedIds.add(targetCaseId);
        for (const cid of affectedIds) {
          const affectedCase = outcome.value.nextCases.find((c) => c.id === cid);
          if (affectedCase) {
            await persistCaseEncrypted(affectedCase, header);
          }
        }
        setPct(100);
        setNoticeBanner({
          tone: 'info',
          message:
            outcome.value.mode === 'copied-due-to-shared-refs'
              ? '移動元を保持したまま独立コピーを作成し再暗号化しました。'
              : params.direction === 'case-to-global'
                ? '事案別人物マスタを共通マスタへ移設しました。'
                : params.direction === 'case-to-case'
                  ? '人物マスタを別ワークスペースへ移設しました。'
                  : '共通マスタを事案別人物マスタへ移設しました。',
        });
        return {
          ok: true,
          value: { mode: outcome.value.mode, blockingCaseIds: outcome.value.blockingCaseIds },
        };
      });
    },
    [
      header,
      activeCase,
      globalData,
      cases,
      setGlobalData,
      setCases,
      persistGlobalEncrypted,
      persistCaseEncrypted,
      runTrackedTask,
      setNoticeBanner,
    ],
  );

  const upsertClaim = useCallback(
    async (input: {
      readonly claimId?: string;
      readonly side: ClaimSide;
      readonly title: string;
      readonly statement: string;
      readonly admissionStatus: ClaimAdmissionStatus;
      readonly referenceDateYmd: string | null;
      readonly temporalExpression?: TemporalExpression;
      readonly linkedRefs: readonly string[];
      readonly involvedActorIds?: readonly string[];
      readonly rebuttalNote?: string;
    }): Promise<
      Result<{
        readonly claim: ClaimRecord;
        readonly summary: ClaimPleadingSummary;
        readonly graphNodeId?: string;
      }>
    > => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const existingClaims = activeCase.claims ?? [];
      const nowIso = new Date().toISOString();

      let resolvedClaimId: string;
      let createdAtIso: string;
      let existingIdx = -1;
      let prevExpr: TemporalExpression | null = null;

      if (input.claimId !== undefined) {
        existingIdx = existingClaims.findIndex((c) => c.claimId === input.claimId);
        const target = existingIdx >= 0 ? existingClaims[existingIdx] : undefined;
        if (!target || target.softDeleted === true) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: '更新対象の有効な主張 (CLM-) が見つかりません。',
            },
          };
        }
        resolvedClaimId = target.claimId;
        createdAtIso = target.createdAtIso;
        prevExpr = target.temporalExpression ?? null;
      } else {
        const allocRes = unifiedIdAndBacklinkEngine.allocateNextId(
          'claim',
          existingClaims.map((c) => c.claimId),
        );
        if (!allocRes.ok) return { ok: false, error: toStoreError(allocRes.error) };
        resolvedClaimId = allocRes.value;
        createdAtIso = nowIso;
      }

      if (input.temporalExpression !== undefined) {
        const validatedExpr = multiScaleTimelineEngine.validateTemporalExpression?.(
          input.temporalExpression,
          resolvedClaimId,
        );
        if (validatedExpr && !validatedExpr.ok) return toStoreResult(validatedExpr);
      }

      const candidate: ClaimRecord = {
        claimId: resolvedClaimId,
        side: input.side,
        title: input.title,
        statement: input.statement,
        admissionStatus: input.admissionStatus,
        referenceDateYmd: input.referenceDateYmd,
        ...(input.temporalExpression !== undefined
          ? { temporalExpression: input.temporalExpression }
          : prevExpr !== null
            ? { temporalExpression: prevExpr }
            : {}),
        linkedRefs: input.linkedRefs,
        ...(input.involvedActorIds !== undefined
          ? { involvedActorIds: [...input.involvedActorIds] }
          : {}),
        ...(input.rebuttalNote !== undefined ? { rebuttalNote: input.rebuttalNote } : {}),
        createdAtIso,
        updatedAtIso: nowIso,
      };

      const validated = factEvidenceGraphEngine.validateClaimRecord(candidate);
      if (!validated.ok) return { ok: false, error: toStoreError(validated.error) };

      const claimToSave: ClaimRecord = {
        ...validated.value,
        ...(candidate.temporalExpression !== undefined
          ? { temporalExpression: candidate.temporalExpression }
          : {}),
      };

      const nextClaims =
        existingIdx >= 0
          ? existingClaims.map((c, idx) => (idx === existingIdx ? claimToSave : c))
          : [...existingClaims, claimToSave];

      const existingNodeIdx = activeCase.graphNodes.findIndex(
        (n) => n.refId === claimToSave.claimId,
      );
      const createdGraphNodeId = `node_${Date.now().toString(36)}_${activeCase.graphNodes.length}`;
      const syncedGraphNodeId =
        existingNodeIdx >= 0 ? activeCase.graphNodes[existingNodeIdx].id : createdGraphNodeId;
      const nodeStance =
        claimToSave.side === 'opponent-allegation'
          ? 'opponent'
          : claimToSave.side === 'neutral'
            ? 'neutral'
            : 'self';
      const nextGraphNodes: readonly GraphNode[] =
        existingNodeIdx >= 0
          ? activeCase.graphNodes.map((n, idx) =>
              idx === existingNodeIdx ? { ...n, label: claimToSave.title, stance: nodeStance } : n,
            )
          : [
              ...activeCase.graphNodes,
              {
                id: createdGraphNodeId,
                type: 'claim',
                refId: claimToSave.claimId,
                label: claimToSave.title,
                stance: nodeStance,
                x: 40 + (activeCase.graphNodes.length % 4) * 185,
                y: 40 + Math.floor(activeCase.graphNodes.length / 4) * 115,
              },
            ];

      const { nodes: d17Nodes, edges: d17Edges } = projectCaseGraphForD17(
        nextGraphNodes,
        activeCase.graphEdges,
      );

      const summaryRes = factEvidenceGraphEngine.summarizeClaimsAndAdmissions(
        nextClaims,
        d17Nodes,
        d17Edges,
      );
      if (!summaryRes.ok) return { ok: false, error: toStoreError(summaryRes.error) };

      await commitActiveCase((c) => {
        const nextEdges =
          input.temporalExpression !== undefined
            ? syncCaseTemporalEdgesFromExpression(
                { ...c, graphNodes: nextGraphNodes },
                claimToSave.claimId,
                prevExpr,
                input.temporalExpression,
              )
            : c.graphEdges;
        return {
          ...c,
          claims: nextClaims,
          graphNodes: nextGraphNodes,
          graphEdges: nextEdges,
        };
      }, `${claimToSave.claimId} を主張台帳・グラフへ暗号化保存中`);

      return {
        ok: true,
        value: {
          claim: claimToSave,
          summary: summaryRes.value,
          graphNodeId: syncedGraphNodeId,
        },
      };
    },
    [activeCase, commitActiveCase],
  );

  const deleteClaim = useCallback(
    async (claimId: string): Promise<Result<true>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const existingClaims = activeCase.claims ?? [];
      const exists = existingClaims.some((c) => c.claimId === claimId && c.softDeleted !== true);
      if (!exists) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '削除対象の主張が見つかりません。' },
        };
      }
      const nowIso = new Date().toISOString();
      await commitActiveCase(
        (c) => ({
          ...c,
          claims: (c.claims ?? []).map((clm) =>
            clm.claimId === claimId ? { ...clm, softDeleted: true, updatedAtIso: nowIso } : clm,
          ),
        }),
        `${claimId} を論理削除中`,
      );
      return { ok: true, value: true };
    },
    [activeCase, commitActiveCase],
  );

  const addGraphNode = useCallback(
    async (node: Omit<GraphNode, 'id'>): Promise<GraphNode | null> => {
      if (!activeCase) {
        return null;
      }
      let created: GraphNode | null = null;
      await commitActiveCase((c) => {
        const nextNode: GraphNode = {
          ...node,
          id: `node_${Date.now().toString(36)}_${c.graphNodes.length}`,
        };
        created = nextNode;
        return {
          ...c,
          graphNodes: [...c.graphNodes, nextNode],
        };
      });
      return created;
    },
    [activeCase, commitActiveCase],
  );

  const moveGraphNode = useCallback(
    async (nodeId: string, x: number, y: number) => {
      await commitActiveCase((c) => ({
        ...c,
        graphNodes: c.graphNodes.map((n) =>
          n.id === nodeId ? { ...n, x: Math.round(x), y: Math.round(y) } : n,
        ),
      }));
    },
    [commitActiveCase],
  );

  const addGraphEdge = useCallback(
    async (edge: Omit<GraphEdge, 'id'>) => {
      const nowIso = new Date().toISOString();
      await commitActiveCase((c) => {
        const created: GraphEdge = {
          ...edge,
          id: `edge_${Date.now().toString(36)}_${c.graphEdges.length}`,
        };
        const withEdges: CaseRecord = {
          ...c,
          graphEdges: [...c.graphEdges, created],
        };
        return applyEdgeToTemporalSyncOnCase(
          withEdges,
          { changeKind: 'add', nextEdge: created },
          nowIso,
        );
      });
    },
    [commitActiveCase],
  );

  const deleteGraphEdge = useCallback(
    async (edgeId: string) => {
      const nowIso = new Date().toISOString();
      await commitActiveCase((c) => {
        const prevEdge = c.graphEdges.find((e) => e.id === edgeId);
        const withEdges: CaseRecord = {
          ...c,
          graphEdges: c.graphEdges.filter((e) => e.id !== edgeId),
        };
        if (!prevEdge) return withEdges;
        return applyEdgeToTemporalSyncOnCase(
          withEdges,
          { changeKind: 'delete', previousEdge: prevEdge },
          nowIso,
        );
      });
    },
    [commitActiveCase],
  );

  const attachAiFlagToNode = useCallback(
    async (nodeId: string, severity: 'warn' | 'risk', note: string) => {
      await commitActiveCase((c) => ({
        ...c,
        graphNodes: c.graphNodes.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                aiFlags: [
                  ...(n.aiFlags ?? []),
                  { id: `flag_${Date.now().toString(36)}`, severity, note, resolved: false },
                ],
              }
            : n,
        ),
      }));
    },
    [commitActiveCase],
  );

  const toggleNodeAiFlagResolved = useCallback(
    async (
      nodeId: string,
      flagId: string,
    ): Promise<
      Result<{ readonly nodeId: string; readonly flagId: string; readonly resolved: boolean }>
    > => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const targetNode = activeCase.graphNodes.find((n) => n.id === nodeId);
      if (!targetNode) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象ノードが見つかりません。' },
        };
      }
      const flags = targetNode.aiFlags ?? [];
      const targetIdx = flags.findIndex(
        (f, idx) =>
          f.id === flagId || `${nodeId}-flag-${idx}` === flagId || `flag-idx-${idx}` === flagId,
      );
      if (targetIdx === -1) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の検証フラグが見つかりません。' },
        };
      }
      const targetFlag = flags[targetIdx];
      const nextResolved = !targetFlag.resolved;
      const resolvedId = targetFlag.id || `${nodeId}-flag-${targetIdx}`;
      await commitActiveCase(
        (c) => ({
          ...c,
          graphNodes: c.graphNodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  aiFlags: (n.aiFlags ?? []).map((f, idx) =>
                    idx === targetIdx ? { ...f, id: resolvedId, resolved: nextResolved } : f,
                  ),
                }
              : n,
          ),
        }),
        '検証フラグの確認状態を暗号化保存中',
      );
      return { ok: true, value: { nodeId, flagId: resolvedId, resolved: nextResolved } };
    },
    [activeCase, commitActiveCase],
  );

  const addAgreementAndExpand = useCallback(
    async (agreementInput: Omit<PaymentAgreement, 'id'>): Promise<Result<PaymentAgreement>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const idRes = formatNextUnifiedId(
        'AGR',
        activeCase.agreements.map((a) => a.id),
      );
      if (!idRes.ok) return idRes;

      const agreement: PaymentAgreement = { ...agreementInput, id: idRes.value };
      const expandedD12 = contractPaymentLedgerEngine.expandPaymentSchedule({
        agreementId: agreement.id,
        startDateYmd: agreement.startDateYmd,
        installmentCount: agreement.totalInstallments,
        monthlyDueDay: agreement.dueDayOfMonth,
        amountYenPerInstallment: agreement.amountYen,
        ...(agreement.scheduleType !== undefined ? { scheduleType: agreement.scheduleType } : {}),
        ...(agreement.maturityDateYmd !== undefined
          ? { maturityDateYmd: agreement.maturityDateYmd }
          : {}),
        ...(agreement.basisEvidenceId !== undefined ? { basisRef: agreement.basisEvidenceId } : {}),
        ...(agreement.terminationClauseRef !== undefined
          ? { terminationClauseRef: agreement.terminationClauseRef }
          : {}),
        ...(agreement.payerActorId !== undefined ? { payerActorId: agreement.payerActorId } : {}),
        ...(agreement.payeeActorId !== undefined ? { payeeActorId: agreement.payeeActorId } : {}),
      });
      if (!expandedD12.ok) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: expandedD12.error.message,
          },
        };
      }

      const nowIso = new Date().toISOString();
      const usedTxIds = activeCase.transactions.map((t) => t.id);
      const scheduledTxs: FinancialTransaction[] = [];
      for (const sched of expandedD12.value) {
        const ymdCompact = sched.dueDateYmd.replace(/-/g, '');
        const txIdRes = unifiedIdAndBacklinkEngine.allocateNextId(
          'transaction',
          usedTxIds,
          ymdCompact,
        );
        const allocatedId = txIdRes.ok ? txIdRes.value : sched.txId;
        usedTxIds.push(allocatedId);
        scheduledTxs.push({
          id: allocatedId,
          agreementId: agreement.id,
          kind: 'scheduled',
          dueDateYmd: sched.dueDateYmd,
          amountYen: sched.expectedAmountYen,
          ...(agreement.payerActorId !== undefined ? { payerActorId: agreement.payerActorId } : {}),
          ...(agreement.payeeActorId !== undefined ? { payeeActorId: agreement.payeeActorId } : {}),
          ...(agreement.basisEvidenceId !== undefined
            ? { evidenceRef: agreement.basisEvidenceId }
            : {}),
          memo: `${agreement.title} 第${sched.installmentIndex}回予定`,
          recordedAtIso: nowIso,
        });
      }

      await commitActiveCase(
        (c) => ({
          ...c,
          agreements: [...c.agreements, agreement],
          transactions: [...c.transactions, ...scheduledTxs],
        }),
        `${agreement.id} 登録および予定支払スケジュール（${scheduledTxs.length}件）を展開中`,
      );
      return { ok: true, value: agreement };
    },
    [activeCase, commitActiveCase],
  );

  const addFinancialTransaction = useCallback(
    async (
      txInput: Omit<FinancialTransaction, 'id' | 'recordedAtIso'>,
    ): Promise<FinancialTransaction | null> => {
      if (!activeCase) return null;
      const nowIso = new Date().toISOString();
      const ymd = (txInput.actualDateYmd ?? txInput.dueDateYmd ?? nowIso.slice(0, 10)).replace(
        /-/g,
        '',
      );
      const idRes = unifiedIdAndBacklinkEngine.allocateNextId(
        'transaction',
        activeCase.transactions.map((t) => t.id),
        ymd,
      );
      if (!idRes.ok) return null;
      const tx: FinancialTransaction = {
        ...txInput,
        id: idRes.value,
        recordedAtIso: nowIso,
      };
      await commitActiveCase(
        (c) => ({ ...c, transactions: [...c.transactions, tx] }),
        `${tx.id} を金銭台帳へ記録中`,
      );
      return tx;
    },
    [activeCase, commitActiveCase],
  );

  const addFinancialTransactionsBulk = useCallback(
    async (
      txInputs: readonly Omit<FinancialTransaction, 'id' | 'recordedAtIso'>[],
      progressLabel?: string,
    ): Promise<Result<readonly FinancialTransaction[]>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      if (txInputs.length === 0) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '一括登録対象の金銭取引が 0 件です。' },
        };
      }

      const nowIso = new Date().toISOString();
      const usedTxIds = activeCase.transactions.map((t) => t.id);
      const created: FinancialTransaction[] = [];

      for (const txInput of txInputs) {
        const ymdCompact = (
          txInput.actualDateYmd ??
          txInput.dueDateYmd ??
          nowIso.slice(0, 10)
        ).replace(/-/g, '');
        const idRes = unifiedIdAndBacklinkEngine.allocateNextId(
          'transaction',
          usedTxIds,
          ymdCompact,
        );
        if (!idRes.ok) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: idRes.error.message,
            },
          };
        }
        usedTxIds.push(idRes.value);
        created.push({
          ...txInput,
          id: idRes.value,
          recordedAtIso: nowIso,
        });
      }

      await commitActiveCase(
        (c) => ({ ...c, transactions: [...c.transactions, ...created] }),
        progressLabel ?? `銀行明細から ${created.length} 件の金銭取引（TX-）を一括暗号化保存中`,
      );
      return { ok: true, value: created };
    },
    [activeCase, commitActiveCase],
  );

  const addPaymentAllocation = useCallback(
    async (alloc: PaymentAllocation) => {
      await commitActiveCase(
        (c) => ({ ...c, allocations: [...c.allocations, alloc] }),
        '充当紐づけを保存中',
      );
    },
    [commitActiveCase],
  );

  const updateAgreement = useCallback(
    async (
      agreementId: string,
      patch: Partial<Omit<PaymentAgreement, 'id'>>,
    ): Promise<Result<PaymentAgreement>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const target = activeCase.agreements.find((a) => a.id === agreementId);
      if (!target) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の契約・合意 (AGR-) が見つかりません。' },
        };
      }
      const updated: PaymentAgreement = { ...target, ...patch };
      await commitActiveCase(
        (c) => ({
          ...c,
          agreements: c.agreements.map((a) => (a.id === agreementId ? updated : a)),
          graphNodes: c.graphNodes.map((n) =>
            n.refId === agreementId ? { ...n, label: updated.title } : n,
          ),
        }),
        `${agreementId} を更新中`,
      );
      return { ok: true, value: updated };
    },
    [activeCase, commitActiveCase],
  );

  const updateFinancialTransaction = useCallback(
    async (
      txId: string,
      patch: Partial<Omit<FinancialTransaction, 'id' | 'recordedAtIso'>>,
    ): Promise<Result<FinancialTransaction>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const target = activeCase.transactions.find((t) => t.id === txId);
      if (!target) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の金銭取引 (TX-) が見つかりません。' },
        };
      }
      const updated: FinancialTransaction = { ...target, ...patch };
      await commitActiveCase(
        (c) => ({
          ...c,
          transactions: c.transactions.map((t) => (t.id === txId ? updated : t)),
          ...(updated.memo
            ? {
                graphNodes: c.graphNodes.map((n) =>
                  n.refId === txId ? { ...n, label: updated.memo || n.label } : n,
                ),
              }
            : {}),
        }),
        `${txId} を更新中`,
      );
      return { ok: true, value: updated };
    },
    [activeCase, commitActiveCase],
  );

  return {
    addTimelineEvent,
    editTimelineEvent,
    upsertContext,
    updateFactGraphEdge,
    updateMessageMetadata,
    updateEntityTemporalExpression,
    addLegalDeadline,
    updateLegalDeadline,
    addActor,
    updateActor,
    migrateActorBidirectional,
    upsertClaim,
    deleteClaim,
    addGraphNode,
    moveGraphNode,
    addGraphEdge,
    deleteGraphEdge,
    attachAiFlagToNode,
    toggleNodeAiFlagResolved,
    addAgreementAndExpand,
    updateAgreement,
    addFinancialTransaction,
    updateFinancialTransaction,
    addFinancialTransactionsBulk,
    addPaymentAllocation,
  };
}
