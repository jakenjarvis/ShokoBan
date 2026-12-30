/**
 * Vault Store Slice 5: Law Snapshots, BYO-AI Profile Management, Connection Test,
 * e-Gov Keyword Search & AI Consultant MCP-Style Tool Workflow (O-04 synced)
 * 所属抽象層: orchestrator (store/slices)
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ByoAiConnectionTestReport } from '../../adapters/ai/byoAiClient.contract';
import { toCanonicalByoAiProfile } from '../../adapters/ai/registeredAiProfileMapper';
import type { RegisteredAiProfile } from '../../adapters/contracts';
import type {
  EgovCacheEntryKind,
  EgovCacheEntryRecord,
} from '../../adapters/storage/indexedDbVaultStore.contract';
import { aiConsultantToolEngine } from '../../domain/ai/aiConsultantToolEngine';
import type {
  AiConsultantLiveToolActivity,
  AiConsultantLogMessageInput,
  AiConsultantSessionSummaryInput,
  AiSessionVerifiedLawContextInput,
  AiWriteProposal,
  ExistingEdgeTupleInput,
} from '../../domain/ai/aiConsultantToolEngine.contract';
import type {
  Result as CommonResult,
  NameDisplayMode,
  TemporalBound,
  TemporalExpression,
} from '../../domain/common/contracts';
import type {
  ContextRecord,
  DataScope,
  GraphEdge,
  GraphNode,
  LawArticleSnapshot,
  PseudonymRule,
  Result,
} from '../../domain/contracts';
import type {
  EgovKeywordSearchHit,
  NormalizedLawDocument,
} from '../../domain/legal/egovLawParser.contract';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import type {
  AiConsultantCaseReadSnapshot,
  AiConsultantHistoryMessage,
  AiConsultantTurnOutcome,
  CompactAiConsultantSessionOutcome,
} from '../../orchestrators/aiAndLegalGuidanceOrchestrator.contract';
import type {
  ActorRecord,
  AiConsultantAppliedUndoRef,
  AiConsultantLegacyGraphUndoRef,
  AiConsultantProposalRecord,
  AiConsultantProposalStatus,
  AiConsultantSessionRecord,
  AiConsultantThreadMessage,
  AiSessionVerifiedLawContext,
  CaseRecord,
  ClaimRecord,
  ECertifiedMailDraftRecord,
  SavedLawRecord,
} from '../contracts';
import type { SyncSliceResult } from './useSyncSlice';
import type { UiFeedbackSliceResult } from './useUiFeedbackSlice';
import { restoreTrashNodeInCase, softDeleteCaseNodeToTrash } from './useWorkspaceSlice';
import {
  DEFAULT_AI_PROFILES,
  formatNextUnifiedId,
  toD19Rule,
  toStoreResult,
  type VaultCoreBridge,
} from './vaultStoreTypes';

export interface AiLegalSliceDeps {
  readonly bridge: VaultCoreBridge;
  readonly ui: Pick<UiFeedbackSliceResult, 'runTrackedTask'>;
  readonly sync: SyncSliceResult;
}

export interface RunAiConsultantTurnParams {
  readonly userMessage: string;
  readonly profileId?: string;
  readonly presetId?: 'initial-hearing' | 'missing-evidence-audit' | 'deep-dive-selected-node';
  readonly selectedNodeId?: string | null;
  readonly pseudonymizeBeforeSend?: boolean;
  readonly cloudSendApproved?: boolean;
  readonly forceJsonFallback?: boolean;
  readonly autoApplyProposals?: boolean;
}

export interface AiLegalSliceResult {
  readonly saveLawRecord: (
    scope: DataScope,
    snapshot: LawArticleSnapshot,
    userMemo: string,
    linkedRefs?: string[],
  ) => Promise<void>;
  readonly updateLawExplanation: (
    scope: DataScope,
    lawRefId: string,
    explanation: string,
  ) => Promise<void>;
  readonly upsertAiProfile: (profile: RegisteredAiProfile) => Promise<void>;
  readonly deleteAiProfile: (profileId: string) => Promise<void>;
  readonly setActiveAiProfile: (profileId: string) => Promise<void>;
  readonly testAiProfileConnection: (
    profile: RegisteredAiProfile,
    options?: { readonly probeTools?: boolean },
  ) => Promise<CommonResult<ByoAiConnectionTestReport>>;
  readonly searchEgovLawKeyword: (
    keyword: string,
    limit?: number,
  ) => Promise<
    CommonResult<{
      readonly hits: readonly EgovKeywordSearchHit[];
      readonly fromOfflineCache: boolean;
    }>
  >;
  readonly fetchEgovLawDocument: (
    lawId: string,
    options?: { readonly forceRefresh?: boolean },
  ) => Promise<
    CommonResult<{
      readonly document: NormalizedLawDocument;
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  >;
  readonly listEgovCacheEntries: (
    kind?: EgovCacheEntryKind,
  ) => Promise<CommonResult<readonly EgovCacheEntryRecord[]>>;
  readonly deleteEgovCacheEntry: (cacheKey: string) => Promise<CommonResult<void>>;
  readonly clearEgovCache: () => Promise<CommonResult<void>>;
  readonly runAiConsultantTurn: (
    params: RunAiConsultantTurnParams,
  ) => Promise<CommonResult<AiConsultantTurnOutcome>>;
  readonly clearAiConsultantThread: () => Promise<void>;
  readonly startNewAiConsultantSession: (title?: string) => Promise<string>;
  readonly switchAiConsultantSession: (sessionId: string) => Promise<void>;
  readonly deleteAiConsultantSessionById: (sessionId: string) => Promise<void>;
  readonly compactActiveAiConsultantSession: (options?: {
    readonly profileId?: string;
    readonly pseudonymizeBeforeSend?: boolean;
    readonly cloudSendApproved?: boolean;
  }) => Promise<CommonResult<CompactAiConsultantSessionOutcome>>;
  readonly retryFailedAiConsultantMessage: (
    failedMessageId: string,
    options?: Omit<RunAiConsultantTurnParams, 'userMessage'>,
  ) => Promise<CommonResult<AiConsultantTurnOutcome>>;
  readonly formatAiSessionLogsMarkdown: (
    sessionId: string,
    displayMode: NameDisplayMode,
  ) => CommonResult<string>;
  readonly applyAiProposal: (
    messageId: string,
    proposalId: string,
  ) => Promise<Result<AiConsultantAppliedUndoRef>>;
  readonly applyAiProposalsBatch: (
    messageId: string,
    proposalIds: readonly string[],
  ) => Promise<Result<number>>;
  readonly rejectAiProposalsBatch: (
    messageId: string,
    proposalIds: readonly string[],
  ) => Promise<void>;
  readonly applyAllPendingStandardAiProposals: () => Promise<
    Result<{ readonly appliedCount: number; readonly skippedCount: number }>
  >;
  readonly rejectAllPendingAiProposals: () => Promise<number>;
  readonly undoAiProposalsBatch: (
    messageId: string,
    proposalIds: readonly string[],
  ) => Promise<Result<number>>;
  readonly rejectAiProposal: (messageId: string, proposalId: string) => Promise<void>;
  readonly undoAiProposal: (messageId: string, proposalId: string) => Promise<Result<true>>;
  readonly isAiRequestRunning: boolean;
  readonly aiRequestStartedAtMs: number | null;
  readonly liveToolActivities: readonly AiConsultantLiveToolActivity[];
  readonly cancelActiveAiRequest: () => void;
}

const DEFAULT_SESSION_TITLE = '新しい相談';

function deriveSessionTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) return DEFAULT_SESSION_TITLE;
  return cleaned.length <= 28 ? cleaned : `${cleaned.slice(0, 27)}…`;
}

function toLogMessageInput(msg: AiConsultantThreadMessage): AiConsultantLogMessageInput {
  return {
    id: msg.id,
    role: msg.role,
    content: msg.content,
    createdAtIso: msg.createdAtIso,
    ...(msg.deliveryStatus ? { deliveryStatus: msg.deliveryStatus } : {}),
    ...(msg.toolTrace && msg.toolTrace.length > 0
      ? { toolNames: msg.toolTrace.map((t) => t.toolName) }
      : {}),
    ...(msg.proposals && msg.proposals.length > 0
      ? { proposalSummaries: msg.proposals.map((p) => p.proposal.summary) }
      : {}),
    ...(msg.egovVerifiedLawIds && msg.egovVerifiedLawIds.length > 0
      ? { egovVerifiedLawIds: msg.egovVerifiedLawIds }
      : {}),
  };
}

function toSessionSummaryInput(
  session: AiConsultantSessionRecord,
): AiConsultantSessionSummaryInput {
  return {
    sessionId: session.sessionId,
    title: session.title,
    createdAtIso: session.createdAtIso,
    updatedAtIso: session.updatedAtIso,
    archived: session.archived,
    ...(session.handoffSummary ? { handoffSummary: session.handoffSummary } : {}),
    ...(session.profileLabel ? { profileLabel: session.profileLabel } : {}),
    messages: session.messages.map(toLogMessageInput),
  };
}

export function ensureAiConsultantSessions(
  caseRec: CaseRecord,
  nowIso: string,
): {
  readonly sessions: readonly AiConsultantSessionRecord[];
  readonly activeSessionId: string;
  readonly migrated: boolean;
} {
  const existing = caseRec.aiConsultantSessions;
  if (existing && existing.length > 0) {
    const activeExists =
      caseRec.activeAiConsultantSessionId &&
      existing.some((s) => s.sessionId === caseRec.activeAiConsultantSessionId);
    const activeSessionId = activeExists
      ? (caseRec.activeAiConsultantSessionId as string)
      : (existing.find((s) => !s.archived)?.sessionId ?? existing[0].sessionId);
    return { sessions: existing, activeSessionId, migrated: false };
  }

  const legacy = caseRec.aiConsultantThread ?? [];
  if (legacy.length > 0) {
    const firstMsg = legacy[0];
    const lastMsg = legacy[legacy.length - 1];
    const sessionId = `sess_legacy_${caseRec.id}`;
    const firstUser = legacy.find((m) => m.role === 'user');
    return {
      sessions: [
        {
          sessionId,
          title: firstUser ? deriveSessionTitle(firstUser.content) : 'これまでの相談',
          createdAtIso: firstMsg?.createdAtIso ?? nowIso,
          updatedAtIso: lastMsg?.createdAtIso ?? nowIso,
          archived: false,
          messages: legacy,
        },
      ],
      activeSessionId: sessionId,
      migrated: true,
    };
  }

  const initialId = `sess_${caseRec.id}_init`;
  return {
    sessions: [
      {
        sessionId: initialId,
        title: DEFAULT_SESSION_TITLE,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        archived: false,
        messages: [],
      },
    ],
    activeSessionId: initialId,
    migrated: false,
  };
}

export function appendPendingUserMessageToSession(
  caseRec: CaseRecord,
  messageId: string,
  content: string,
  nowIso: string,
  sessionTitleHint?: string,
): CaseRecord {
  const ensured = ensureAiConsultantSessions(caseRec, nowIso);
  const pendingMsg: AiConsultantThreadMessage = {
    id: messageId,
    role: 'user',
    content,
    createdAtIso: nowIso,
    deliveryStatus: 'sending',
  };
  const nextSessions = ensured.sessions.map((session) => {
    if (session.sessionId !== ensured.activeSessionId) return session;
    const isFresh = session.messages.length === 0 && session.title === DEFAULT_SESSION_TITLE;
    const nextTitle = isFresh ? deriveSessionTitle(sessionTitleHint ?? content) : session.title;
    return {
      ...session,
      title: nextTitle,
      updatedAtIso: nowIso,
      messages: [...session.messages, pendingMsg],
    };
  });
  const activeMsgs =
    nextSessions.find((s) => s.sessionId === ensured.activeSessionId)?.messages ?? [];
  return {
    ...caseRec,
    aiConsultantSessions: nextSessions,
    activeAiConsultantSessionId: ensured.activeSessionId,
    aiConsultantThread: activeMsgs,
  };
}

function mergeVerifiedLawContexts(
  existing: readonly AiSessionVerifiedLawContext[] | undefined,
  incoming: readonly AiSessionVerifiedLawContextInput[] | undefined,
  nowIso: string,
): readonly AiSessionVerifiedLawContext[] | undefined {
  if (!incoming || incoming.length === 0) {
    return existing;
  }
  const byKey = new Map<string, AiSessionVerifiedLawContext>();
  for (const item of existing ?? []) {
    byKey.set(`${item.lawId}::${item.articleNum ?? ''}`, item);
  }
  for (const item of incoming) {
    const key = `${item.lawId}::${item.articleNum ?? ''}`;
    byKey.set(key, {
      lawId: item.lawId,
      lawTitle: item.lawTitle,
      lawNum: item.lawNum,
      ...(item.articleNum !== undefined ? { articleNum: item.articleNum } : {}),
      excerpt: item.excerpt,
      verifiedAtIso: nowIso,
    });
  }
  return Array.from(byKey.values()).slice(-24);
}

export function resolveAiConsultantTurnInSession(
  caseRec: CaseRecord,
  userMessageId: string,
  outcome:
    | {
        readonly ok: true;
        readonly assistantMessage: AiConsultantThreadMessage;
        readonly verifiedLawContexts?: readonly AiSessionVerifiedLawContextInput[];
      }
    | { readonly ok: false; readonly errorMessage: string },
  nowIso: string,
): CaseRecord {
  const ensured = ensureAiConsultantSessions(caseRec, nowIso);
  let targetSessionId = ensured.activeSessionId;
  const nextSessions = ensured.sessions.map((session) => {
    const hasMsg = session.messages.some((m) => m.id === userMessageId);
    if (!hasMsg) return session;
    targetSessionId = session.sessionId;
    if (outcome.ok) {
      const updatedMessages = session.messages.map((m) => {
        if (m.id !== userMessageId) return m;
        const { deliveryError: _cleared, ...rest } = m;
        return { ...rest, deliveryStatus: 'sent' as const };
      });
      const mergedLaws = mergeVerifiedLawContexts(
        session.verifiedLawContexts,
        outcome.verifiedLawContexts,
        nowIso,
      );
      return {
        ...session,
        updatedAtIso: nowIso,
        ...(mergedLaws && mergedLaws.length > 0 ? { verifiedLawContexts: mergedLaws } : {}),
        messages: [...updatedMessages, outcome.assistantMessage],
      };
    }
    const failedMessages = session.messages.map((m) =>
      m.id === userMessageId
        ? {
            ...m,
            deliveryStatus: 'failed' as const,
            deliveryError: outcome.errorMessage,
          }
        : m,
    );
    return {
      ...session,
      updatedAtIso: nowIso,
      messages: failedMessages,
    };
  });
  const activeMsgs =
    nextSessions.find((s) => s.sessionId === targetSessionId)?.messages ??
    nextSessions.find((s) => s.sessionId === ensured.activeSessionId)?.messages ??
    [];
  return {
    ...caseRec,
    aiConsultantSessions: nextSessions,
    activeAiConsultantSessionId: ensured.activeSessionId,
    aiConsultantThread: activeMsgs,
  };
}

export function archiveAndCreateNewAiSession(
  caseRec: CaseRecord,
  newSessionId: string,
  nowIso: string,
  options?: {
    readonly title?: string;
    readonly handoffSummary?: string;
    readonly compactedFromSessionId?: string;
    readonly profileLabel?: string;
  },
): CaseRecord {
  const ensured = ensureAiConsultantSessions(caseRec, nowIso);
  const archivedSessions = ensured.sessions.map((session) => ({
    ...session,
    archived: true,
  }));
  const newSession: AiConsultantSessionRecord = {
    sessionId: newSessionId,
    title: options?.title?.trim() || DEFAULT_SESSION_TITLE,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    archived: false,
    ...(options?.handoffSummary ? { handoffSummary: options.handoffSummary } : {}),
    ...(options?.compactedFromSessionId
      ? { compactedFromSessionId: options.compactedFromSessionId }
      : {}),
    ...(options?.profileLabel ? { profileLabel: options.profileLabel } : {}),
    messages: [],
  };
  return {
    ...caseRec,
    aiConsultantSessions: [...archivedSessions, newSession],
    activeAiConsultantSessionId: newSessionId,
    aiConsultantThread: [],
  };
}

export function switchActiveAiSession(caseRec: CaseRecord, sessionId: string): CaseRecord {
  const ensured = ensureAiConsultantSessions(caseRec, caseRec.updatedAtIso);
  const target = ensured.sessions.find((s) => s.sessionId === sessionId);
  if (!target) return caseRec;
  return {
    ...caseRec,
    aiConsultantSessions: ensured.sessions,
    activeAiConsultantSessionId: sessionId,
    aiConsultantThread: target.messages,
  };
}

export function deleteAiConsultantSession(
  caseRec: CaseRecord,
  sessionId: string,
  fallbackNewSessionId: string,
  nowIso: string,
): CaseRecord {
  const ensured = ensureAiConsultantSessions(caseRec, nowIso);
  const remaining = ensured.sessions.filter((s) => s.sessionId !== sessionId);
  if (remaining.length === 0) {
    const fallback: AiConsultantSessionRecord = {
      sessionId: fallbackNewSessionId,
      title: DEFAULT_SESSION_TITLE,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      archived: false,
      messages: [],
    };
    return {
      ...caseRec,
      aiConsultantSessions: [fallback],
      activeAiConsultantSessionId: fallbackNewSessionId,
      aiConsultantThread: [],
    };
  }
  let nextActiveId = ensured.activeSessionId;
  if (nextActiveId === sessionId) {
    const sorted = [...remaining].sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
    nextActiveId = sorted[0].sessionId;
  }
  const activeMsgs = remaining.find((s) => s.sessionId === nextActiveId)?.messages ?? [];
  return {
    ...caseRec,
    aiConsultantSessions: remaining,
    activeAiConsultantSessionId: nextActiveId,
    aiConsultantThread: activeMsgs,
  };
}

function nextNodeCoords(existingCount: number): { readonly x: number; readonly y: number } {
  const col = existingCount % 4;
  const row = Math.floor(existingCount / 4);
  return { x: 80 + col * 240, y: 80 + row * 140 };
}

export function shouldAutoApplyProposal(
  proposal: AiWriteProposal,
  autoApplyEnabled: boolean,
): boolean {
  return autoApplyEnabled && proposal.safetyTier === 'standard-graph';
}

export function filterBatchApplicableProposalIds(
  proposals: readonly Pick<AiConsultantProposalRecord, 'proposal' | 'status'>[],
  requestedIds: readonly string[],
): readonly string[] {
  const idSet = new Set(requestedIds);
  return proposals
    .filter(
      (rec) =>
        rec.status === 'pending' &&
        rec.proposal.safetyTier === 'standard-graph' &&
        idSet.has(rec.proposal.proposalId),
    )
    .map((rec) => rec.proposal.proposalId);
}

export function buildCaseReadSnapshot(
  caseRec: CaseRecord,
  _displayMode?: NameDisplayMode,
): AiConsultantCaseReadSnapshot {
  const contexts = caseRec.contexts ?? [];
  const softDeletedRefIds = new Set<string>([
    ...caseRec.evidences.filter((e) => e.softDeleted).map((e) => e.id),
    ...caseRec.documents.filter((d) => d.softDeleted).map((d) => d.id),
    ...caseRec.timelineEvents.filter((e) => e.softDeleted).map((e) => e.id),
    ...contexts.filter((c) => c.softDeleted).map((c) => c.id),
    ...(caseRec.claims ?? []).filter((c) => c.softDeleted).map((c) => c.claimId),
    ...caseRec.actors.filter((a) => a.softDeleted).map((a) => a.id),
    ...caseRec.deadlines.filter((d) => d.softDeleted).map((d) => d.id),
    ...caseRec.agreements.filter((a) => a.softDeleted).map((a) => a.id),
    ...caseRec.transactions.filter((t) => t.softDeleted).map((t) => t.id),
    ...caseRec.lawRefs.filter((l) => l.softDeleted).map((l) => l.snapshot.lawRefId),
  ]);

  const activeGraphNodes = caseRec.graphNodes.filter((n) => !softDeletedRefIds.has(n.refId));
  const existingNodeIds = new Set<string>(activeGraphNodes.map((n) => n.id));
  const existingEvidenceIds = new Set<string>(
    caseRec.evidences.filter((e) => !e.softDeleted).map((e) => e.id),
  );
  const readNodeType = (n: GraphNode): string =>
    n.type ?? (n as unknown as { readonly kind?: string }).kind ?? '';
  const readEdge = (edge: GraphEdge) => {
    const compat = edge as unknown as {
      readonly fromId?: string;
      readonly toId?: string;
      readonly kind?: GraphEdge['type'];
    };
    return {
      id: edge.id,
      sourceId: edge.sourceId ?? compat.fromId ?? '',
      targetId: edge.targetId ?? compat.toId ?? '',
      type: edge.type ?? compat.kind ?? 'relation',
      label: edge.label,
      direction: edge.direction ?? 'directed',
      anchorMode: edge.anchorMode ?? 'auto',
    };
  };
  const existingEdges: readonly ExistingEdgeTupleInput[] = caseRec.graphEdges.map((edge) => {
    const normalized = readEdge(edge);
    return {
      edgeId: normalized.id,
      fromNodeId: normalized.sourceId,
      toNodeId: normalized.targetId,
      edgeType: normalized.type,
      ...(normalized.label ? { label: normalized.label } : {}),
    };
  });

  const resolveInvolvedActorIds = (refId: string): readonly string[] => {
    const evt = caseRec.timelineEvents.find((e) => e.id === refId);
    if (evt) return evt.involvedActorIds;
    const ctx = contexts.find((c) => c.id === refId);
    if (ctx) return ctx.involvedActorIds;
    const clm = (caseRec.claims ?? []).find((c) => c.claimId === refId);
    if (clm?.involvedActorIds) return clm.involvedActorIds;
    const msg = caseRec.messages.find((m) => m.id === refId);
    if (msg) {
      const merged = new Set<string>([
        ...(msg.involvedActorIds ?? []),
        ...(msg.actorId ? [msg.actorId] : []),
      ]);
      return Array.from(merged);
    }
    const ev = caseRec.evidences.find((e) => e.id === refId);
    if (ev?.involvedActorIds) return ev.involvedActorIds;
    const doc = caseRec.documents.find((d) => d.id === refId);
    if (doc?.involvedActorIds) return doc.involvedActorIds;
    const law = caseRec.lawRefs.find((l) => l.snapshot.lawRefId === refId);
    if (law?.involvedActorIds) return law.involvedActorIds;
    const ddl = caseRec.deadlines.find((d) => d.id === refId);
    if (ddl?.involvedActorIds) return ddl.involvedActorIds;
    const agr = caseRec.agreements.find((a) => a.id === refId);
    if (agr) {
      return [
        ...(agr.involvedActorIds ?? []),
        ...(agr.payerActorId ? [agr.payerActorId] : []),
        ...(agr.payeeActorId ? [agr.payeeActorId] : []),
      ].filter((id, idx, arr) => arr.indexOf(id) === idx);
    }
    const tx = caseRec.transactions.find((t) => t.id === refId);
    if (tx) {
      return [
        ...(tx.involvedActorIds ?? []),
        ...(tx.payerActorId ? [tx.payerActorId] : []),
        ...(tx.payeeActorId ? [tx.payeeActorId] : []),
      ].filter((id, idx, arr) => arr.indexOf(id) === idx);
    }
    return [];
  };

  const listNodes = (
    nodeKind?: string,
    options?: { readonly offset?: number; readonly limit?: number },
  ): readonly Readonly<Record<string, unknown>>[] => {
    const filtered = nodeKind
      ? activeGraphNodes.filter((n) => readNodeType(n) === nodeKind)
      : activeGraphNodes;
    const offset = Math.max(0, options?.offset ?? 0);
    const limit =
      options?.limit !== undefined ? Math.min(500, Math.max(1, options.limit)) : filtered.length;
    return filtered.slice(offset, offset + limit).map((n) => {
      const involvedActorIds = resolveInvolvedActorIds(n.refId);
      return {
        id: n.id,
        refId: n.refId,
        type: readNodeType(n),
        label: n.label,
        ...(n.stance ? { stance: n.stance } : {}),
        ...(involvedActorIds.length > 0 ? { involvedActorIds } : {}),
      };
    });
  };

  const listEdges = (filter?: {
    readonly nodeId?: string;
    readonly edgeType?: string;
    readonly limit?: number;
  }): readonly Readonly<Record<string, unknown>>[] => {
    const maxCount = Math.min(500, Math.max(1, filter?.limit ?? 200));
    const filtered = caseRec.graphEdges.map(readEdge).filter((edge) => {
      if (filter?.nodeId) {
        const matchesNode =
          edge.sourceId === filter.nodeId ||
          edge.targetId === filter.nodeId ||
          activeGraphNodes.some(
            (n) => n.refId === filter.nodeId && (n.id === edge.sourceId || n.id === edge.targetId),
          );
        if (!matchesNode) return false;
      }
      if (filter?.edgeType && edge.type !== filter.edgeType) {
        return false;
      }
      return true;
    });
    return filtered.slice(0, maxCount);
  };

  const getNodeDetail = (nodeOrRefId: string): Readonly<Record<string, unknown>> | null => {
    const target = activeGraphNodes.find((n) => n.id === nodeOrRefId || n.refId === nodeOrRefId);
    const refId = target?.refId ?? nodeOrRefId;
    if (softDeletedRefIds.has(refId)) return null;
    const connectedEdges = target
      ? caseRec.graphEdges
          .filter((e) => e.sourceId === target.id || e.targetId === target.id)
          .map((e) => ({
            id: e.id,
            sourceId: e.sourceId,
            targetId: e.targetId,
            type: e.type,
            label: e.label,
            direction: e.direction ?? 'directed',
          }))
      : [];
    const event = caseRec.timelineEvents.find((ev) => ev.id === refId && !ev.softDeleted);
    const context = contexts.find((ctx) => ctx.id === refId && !ctx.softDeleted);
    const claim = (caseRec.claims ?? []).find((c) => c.claimId === refId && !c.softDeleted);
    const actor = caseRec.actors.find((a) => a.id === refId && !a.softDeleted);
    const evidence = caseRec.evidences.find((ev) => ev.id === refId && !ev.softDeleted);
    const doc = caseRec.documents.find((d) => d.id === refId && !d.softDeleted);
    const law = caseRec.lawRefs.find((l) => l.snapshot.lawRefId === refId && !l.softDeleted);
    const message = caseRec.messages.find((m) => m.id === refId);
    const deadline = caseRec.deadlines.find((d) => d.id === refId && !d.softDeleted);
    const agreement = caseRec.agreements.find((a) => a.id === refId && !a.softDeleted);
    const transaction = caseRec.transactions.find((t) => t.id === refId && !t.softDeleted);

    if (
      !target &&
      !event &&
      !context &&
      !claim &&
      !actor &&
      !evidence &&
      !doc &&
      !law &&
      !message &&
      !deadline &&
      !agreement &&
      !transaction
    ) {
      return null;
    }

    const involvedActorIds = resolveInvolvedActorIds(refId);
    return {
      ...(target
        ? { node: { id: target.id, refId: target.refId, type: target.type, label: target.label } }
        : { node: { id: refId, refId, type: 'unknown', label: refId } }),
      ...(involvedActorIds.length > 0 ? { involvedActorIds } : {}),
      connectedEdges,
      ...(event
        ? {
            event: {
              title: event.title,
              occurredAt: event.occurredAt,
              precision: event.precision,
              description: event.description,
              involvedActorIds: event.involvedActorIds,
            },
          }
        : {}),
      ...(context
        ? {
            context: {
              title: context.title,
              category: context.category,
              description: context.description,
              ...(context.periodNote ? { periodNote: context.periodNote } : {}),
              involvedActorIds: context.involvedActorIds,
            },
          }
        : {}),
      ...(claim
        ? {
            claim: {
              side: claim.side,
              title: claim.title,
              statement: claim.statement,
              admissionStatus: claim.admissionStatus,
              ...(claim.rebuttalNote ? { rebuttalNote: claim.rebuttalNote } : {}),
            },
          }
        : {}),
      ...(actor
        ? {
            actor: {
              kind: actor.kind,
              aliasName: actor.aliasName,
              roleLabel: actor.roleLabel,
              notes: actor.notes,
            },
          }
        : {}),
      ...(evidence
        ? {
            evidence: {
              title: evidence.title,
              category: evidence.category,
              fileName: evidence.fileName,
              excerpt: evidence.ocrText.slice(0, 600),
            },
          }
        : {}),
      ...(doc ? { document: { title: doc.title, excerpt: doc.content.slice(0, 600) } } : {}),
      ...(law
        ? {
            law: {
              lawId: law.snapshot.lawId,
              lawTitle: law.snapshot.lawTitle,
              articleNum: law.snapshot.articleNum,
              paragraphs: law.snapshot.paragraphs.slice(0, 5),
            },
          }
        : {}),
      ...(message
        ? {
            message: {
              id: message.id,
              occurredAtIso: message.occurredAtIso,
              senderRaw: message.senderRaw,
              sourceChannel: message.platform,
              body: message.body.slice(0, 600),
              ...(message.title ? { title: message.title } : {}),
              ...(message.memo ? { memo: message.memo } : {}),
            },
          }
        : {}),
      ...(deadline
        ? {
            deadline: {
              id: deadline.id,
              title: deadline.title,
              dueDateYmd: deadline.dueDateYmd,
              category: deadline.category,
              ...(deadline.description ? { description: deadline.description } : {}),
            },
          }
        : {}),
      ...(agreement
        ? {
            agreement: {
              id: agreement.id,
              title: agreement.title,
              startDateYmd: agreement.startDateYmd,
              amountYen: agreement.amountYen,
              totalInstallments: agreement.totalInstallments,
              scheduleType: agreement.scheduleType ?? 'monthly-recurring',
            },
          }
        : {}),
      ...(transaction
        ? {
            transaction: {
              id: transaction.id,
              kind: transaction.kind,
              amountYen: transaction.amountYen,
              ...(transaction.actualDateYmd ? { actualDateYmd: transaction.actualDateYmd } : {}),
              ...(transaction.dueDateYmd ? { dueDateYmd: transaction.dueDateYmd } : {}),
              memo: transaction.memo ?? '',
            },
          }
        : {}),
    };
  };

  const searchCase = (
    query: string,
    limit?: number,
  ): readonly Readonly<Record<string, unknown>>[] => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results: Record<string, unknown>[] = [];
    for (const n of activeGraphNodes) {
      if (n.label.toLowerCase().includes(q) || n.refId.toLowerCase().includes(q)) {
        results.push({ id: n.id, refId: n.refId, kind: readNodeType(n), title: n.label });
      }
    }
    for (const ev of caseRec.timelineEvents) {
      if (ev.softDeleted) continue;
      if (ev.title.toLowerCase().includes(q) || ev.description.toLowerCase().includes(q)) {
        results.push({
          refId: ev.id,
          kind: 'event',
          title: ev.title,
          snippet: ev.description.slice(0, 180),
        });
      }
    }
    for (const ctx of contexts) {
      if (ctx.softDeleted) continue;
      if (
        ctx.title.toLowerCase().includes(q) ||
        ctx.description.toLowerCase().includes(q) ||
        (ctx.periodNote ?? '').toLowerCase().includes(q)
      ) {
        results.push({
          refId: ctx.id,
          kind: 'context',
          title: ctx.title,
          snippet: ctx.description.slice(0, 180),
        });
      }
    }
    for (const c of caseRec.claims ?? []) {
      if (c.softDeleted) continue;
      if (c.title.toLowerCase().includes(q) || c.statement.toLowerCase().includes(q)) {
        results.push({
          refId: c.claimId,
          kind: 'claim',
          title: c.title,
          snippet: c.statement.slice(0, 180),
        });
      }
    }
    for (const e of caseRec.evidences) {
      if (e.softDeleted) continue;
      if (e.title.toLowerCase().includes(q) || e.ocrText.toLowerCase().includes(q)) {
        results.push({
          refId: e.id,
          kind: 'evidence',
          title: e.title,
          snippet: e.ocrText.slice(0, 180),
        });
      }
    }
    for (const d of caseRec.documents) {
      if (d.softDeleted) continue;
      if (d.title.toLowerCase().includes(q) || d.content.toLowerCase().includes(q)) {
        results.push({
          refId: d.id,
          kind: 'document',
          title: d.title,
          snippet: d.content.slice(0, 180),
        });
      }
    }
    for (const m of caseRec.messages) {
      if (
        m.body.toLowerCase().includes(q) ||
        m.senderRaw.toLowerCase().includes(q) ||
        (m.title ?? '').toLowerCase().includes(q)
      ) {
        results.push({
          refId: m.id,
          kind: 'message',
          title: m.title ?? m.senderRaw,
          snippet: m.body.slice(0, 180),
        });
      }
    }
    const maxCount = limit !== undefined ? Math.min(200, Math.max(1, limit)) : 200;
    return results.slice(0, maxCount);
  };

  const upcomingDeadlines = caseRec.deadlines
    .filter((d) => !d.softDeleted)
    .slice(0, 10)
    .map((d) => ({ id: d.id, title: d.title, dueDateYmd: d.dueDateYmd, category: d.category }));

  return {
    caseTitle: caseRec.title,
    disputeTypeLabel: caseRec.disputeType,
    summaryJson: {
      caseId: caseRec.id,
      caseTitle: caseRec.title,
      disputeType: caseRec.disputeType,
      summary: caseRec.summary,
      counts: {
        evidences: caseRec.evidences.filter((e) => !e.softDeleted).length,
        documents: caseRec.documents.filter((d) => !d.softDeleted).length,
        messages: caseRec.messages.length,
        events: caseRec.timelineEvents.filter((e) => !e.softDeleted).length,
        contexts: contexts.filter((c) => !c.softDeleted).length,
        claims: (caseRec.claims ?? []).filter((c) => !c.softDeleted).length,
        actors: caseRec.actors.filter((a) => !a.softDeleted).length,
        agreements: caseRec.agreements.filter((a) => !a.softDeleted).length,
        transactions: caseRec.transactions.filter((t) => !t.softDeleted).length,
        laws: caseRec.lawRefs.filter((l) => !l.softDeleted).length,
        graphNodes: activeGraphNodes.length,
        graphEdges: caseRec.graphEdges.length,
      },
      upcomingDeadlines,
    },
    listNodes,
    listEdges,
    getNodeDetail,
    searchCase,
    existingNodeIds,
    existingEvidenceIds,
    existingEdges,
    getSubmissionAndSettings: (): Readonly<Record<string, unknown>> => ({
      caseMeta: {
        title: caseRec.title,
        summary: caseRec.summary,
        disputeType: caseRec.disputeType,
        hearingCheatSheet: caseRec.hearingCheatSheet,
        enforcementMemo: caseRec.enforcementMemo,
      },
      courtSelection: {
        targetCourtName: caseRec.targetCourtName,
        ...(caseRec.targetCourtKind ? { targetCourtKind: caseRec.targetCourtKind } : {}),
        ...(caseRec.targetCourtPrefecture
          ? { targetCourtPrefecture: caseRec.targetCourtPrefecture }
          : {}),
        ...(caseRec.targetCourtPostageHintYen !== undefined
          ? { targetCourtPostageHintYen: caseRec.targetCourtPostageHintYen }
          : {}),
        ...(caseRec.targetCourtJurisdictionMemo
          ? { targetCourtJurisdictionMemo: caseRec.targetCourtJurisdictionMemo }
          : {}),
        ...(caseRec.targetCourtSource ? { targetCourtSource: caseRec.targetCourtSource } : {}),
      },
      paperCertifiedMailDraftPresent: Boolean(caseRec.certifiedMailDraft),
      paperCertifiedMailDraftLength: caseRec.certifiedMailDraft?.length ?? 0,
      ...(caseRec.eCertifiedMailDraft
        ? {
            eCertifiedMailDraft: {
              orientation: caseRec.eCertifiedMailDraft.orientation,
              fontSizePt: caseRec.eCertifiedMailDraft.fontSizePt,
              marginsMm: caseRec.eCertifiedMailDraft.marginsMm,
              stampMarginEdge: caseRec.eCertifiedMailDraft.stampMarginEdge,
              title: caseRec.eCertifiedMailDraft.title,
              documentDateText: caseRec.eCertifiedMailDraft.documentDateText,
              bodyLength: caseRec.eCertifiedMailDraft.bodyText.length,
              updatedAtIso: caseRec.eCertifiedMailDraft.updatedAtIso,
            },
          }
        : { eCertifiedMailDraft: null }),
      pseudonymRuleCount: caseRec.pseudonymRules.length,
      pseudonymRules: caseRec.pseudonymRules.map((rule) => ({
        id: rule.id,
        category: rule.category,
        aliasValue: rule.aliasValue,
      })),
      evidencePresentationMeta: caseRec.evidences
        .filter((e) => !e.softDeleted)
        .map((e) => ({
          evidenceId: e.id,
          title: e.title,
          ...(e.groupKey ? { groupKey: e.groupKey } : {}),
          ...(e.branchIndex !== undefined ? { branchIndex: e.branchIndex } : {}),
        })),
    }),
    listChatSessions: (limit: number) => {
      const ensured = ensureAiConsultantSessions(caseRec, caseRec.updatedAtIso);
      const res = aiConsultantToolEngine.summarizeChatSessions(
        ensured.sessions.map(toSessionSummaryInput),
        limit,
      );
      return res.ok ? (res.value as unknown as readonly Readonly<Record<string, unknown>>[]) : [];
    },
    searchChatLogs: (query: string, sessionId: string | undefined, limit: number) => {
      const ensured = ensureAiConsultantSessions(caseRec, caseRec.updatedAtIso);
      const res = aiConsultantToolEngine.searchChatSessionLogs({
        sessions: ensured.sessions.map(toSessionSummaryInput),
        query,
        ...(sessionId ? { sessionId } : {}),
        limit,
      });
      return res.ok ? (res.value as unknown as readonly Readonly<Record<string, unknown>>[]) : [];
    },
    getChatSessionMessages: (sessionId: string | undefined, offset: number, limit: number) => {
      const ensured = ensureAiConsultantSessions(caseRec, caseRec.updatedAtIso);
      const targetId = sessionId ?? ensured.activeSessionId;
      const target = ensured.sessions.find((s) => s.sessionId === targetId);
      if (!target) return null;
      const res = aiConsultantToolEngine.sliceChatSessionMessages({
        session: toSessionSummaryInput(target),
        offset,
        limit,
      });
      return res.ok ? (res.value as unknown as Readonly<Record<string, unknown>>) : null;
    },
  };
}

function allocateUniqueAiId(
  prefix: string,
  seqTag: string,
  existingIds: ReadonlySet<string>,
): string {
  const base = `${prefix}${seqTag}`;
  if (!existingIds.has(base)) return base;
  let suffix = 1;
  while (existingIds.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export function applyProposalToCaseRecord(
  caseRec: CaseRecord,
  proposal: AiWriteProposal,
  nowIso: string,
  seqTag = '0',
  tempNodeIdMap?: Readonly<Record<string, string>>,
  tempActorIdMap?: Readonly<Record<string, string>>,
): Result<{ readonly nextCase: CaseRecord; readonly undoRef: AiConsultantAppliedUndoRef }> {
  const payload = proposal.payload;
  const dateYmd = nowIso.slice(0, 10);
  const resolveNodeId = (id: string): string => tempNodeIdMap?.[id] ?? id;
  const existingNodeIds = new Set(caseRec.graphNodes.map((n) => n.id));
  const existingEdgeIds = new Set(caseRec.graphEdges.map((e) => e.id));
  const resolveActorIds = (ids?: readonly string[]): readonly string[] =>
    (ids ?? []).map((id) => tempActorIdMap?.[id] ?? id);
  const resolveTemporalRefId = (rawRefId: string): string => {
    const mappedNodeId = tempNodeIdMap?.[rawRefId];
    if (mappedNodeId) {
      const node = caseRec.graphNodes.find((n) => n.id === mappedNodeId);
      if (node) return node.refId;
    }
    return tempActorIdMap?.[rawRefId] ?? rawRefId;
  };
  const resolveTemporalBound = (bound: TemporalBound): TemporalBound =>
    bound.kind === 'entity' ? { kind: 'entity', refId: resolveTemporalRefId(bound.refId) } : bound;
  const resolveTemporalExpr = (expr?: TemporalExpression): TemporalExpression | undefined => {
    if (!expr) return undefined;
    if (expr.kind === 'between') {
      return {
        kind: 'between',
        lower: resolveTemporalBound(expr.lower),
        upper: resolveTemporalBound(expr.upper),
      };
    }
    if (expr.kind === 'after') {
      return { kind: 'after', lower: resolveTemporalBound(expr.lower) };
    }
    if (expr.kind === 'before') {
      return { kind: 'before', upper: resolveTemporalBound(expr.upper) };
    }
    if (expr.kind === 'around') {
      return { kind: 'around', anchor: resolveTemporalBound(expr.anchor) };
    }
    return expr;
  };

  if (payload.kind === 'connect-edge') {
    const resolvedFrom = resolveNodeId(payload.fromNodeId);
    const resolvedTo = resolveNodeId(payload.toNodeId);
    const srcNode = caseRec.graphNodes.find(
      (n) => n.id === resolvedFrom || n.refId === resolvedFrom,
    );
    const tgtNode = caseRec.graphNodes.find((n) => n.id === resolvedTo || n.refId === resolvedTo);
    if (!srcNode || !tgtNode) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '接続元または接続先ノードが存在しません。' },
      };
    }
    const edgeId = allocateUniqueAiId('edge_ai_', seqTag, existingEdgeIds);
    const newEdge: GraphEdge = {
      id: edgeId,
      sourceId: srcNode.id,
      targetId: tgtNode.id,
      type: payload.edgeType,
      label: payload.label ?? payload.edgeType,
      basisRefs: [],
    };
    return {
      ok: true,
      value: {
        nextCase: { ...caseRec, graphEdges: [...caseRec.graphEdges, newEdge] },
        undoRef: { createdEdgeId: edgeId },
      },
    };
  }

  if (payload.kind === 'update-node') {
    return applyUpdateNodeProposal(caseRec, payload, nowIso, tempNodeIdMap, tempActorIdMap);
  }

  if (payload.kind === 'update-case-meta') {
    const previousCaseMeta = {
      title: caseRec.title,
      summary: caseRec.summary,
      disputeType: caseRec.disputeType,
      hearingCheatSheet: caseRec.hearingCheatSheet,
      enforcementMemo: caseRec.enforcementMemo,
    };
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          ...(payload.title !== undefined ? { title: payload.title } : {}),
          ...(payload.summary !== undefined ? { summary: payload.summary } : {}),
          ...(payload.disputeType !== undefined ? { disputeType: payload.disputeType } : {}),
          ...(payload.hearingCheatSheet !== undefined
            ? { hearingCheatSheet: payload.hearingCheatSheet }
            : {}),
          ...(payload.enforcementMemo !== undefined
            ? { enforcementMemo: payload.enforcementMemo }
            : {}),
          updatedAtIso: nowIso,
        },
        undoRef: {
          undoKind: 'update-case-meta',
          previousCaseMeta,
        },
      },
    };
  }

  if (payload.kind === 'select-court') {
    const resolved = payload.resolvedCourt;
    const previousCourtSelection = {
      targetCourtName: caseRec.targetCourtName,
      ...(caseRec.targetCourtKind ? { targetCourtKind: caseRec.targetCourtKind } : {}),
      ...(caseRec.targetCourtPrefecture
        ? { targetCourtPrefecture: caseRec.targetCourtPrefecture }
        : {}),
      ...(caseRec.targetCourtPostageHintYen !== undefined
        ? { targetCourtPostageHintYen: caseRec.targetCourtPostageHintYen }
        : {}),
      ...(caseRec.targetCourtJurisdictionMemo
        ? { targetCourtJurisdictionMemo: caseRec.targetCourtJurisdictionMemo }
        : {}),
      ...(caseRec.targetCourtSource ? { targetCourtSource: caseRec.targetCourtSource } : {}),
    };
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          targetCourtName: resolved.courtName,
          targetCourtKind: resolved.courtKind,
          targetCourtPrefecture: resolved.prefecture,
          targetCourtPostageHintYen: resolved.postageHintYen,
          targetCourtJurisdictionMemo: resolved.jurisdictionMemo,
          targetCourtSource: resolved.mode,
          updatedAtIso: nowIso,
        },
        undoRef: {
          undoKind: 'select-court',
          previousCourtSelection,
        },
      },
    };
  }

  if (payload.kind === 'draft-paper-certified-mail') {
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          certifiedMailDraft: payload.draftText,
          updatedAtIso: nowIso,
        },
        undoRef: {
          undoKind: 'draft-paper-certified-mail',
          previousCertifiedMailDraft: caseRec.certifiedMailDraft,
        },
      },
    };
  }

  if (payload.kind === 'draft-e-certified-mail') {
    const nextDraft: ECertifiedMailDraftRecord = {
      orientation: payload.draft.orientation,
      fontSizePt: payload.draft.fontSizePt,
      marginsMm: { ...payload.draft.marginsMm },
      stampMarginEdge: payload.draft.stampMarginEdge,
      title: payload.draft.title,
      documentDateText: payload.draft.documentDateText ?? '',
      senderName: payload.draft.sender.name,
      senderAddress: payload.draft.sender.address,
      recipientName: payload.draft.recipient.name,
      recipientAddress: payload.draft.recipient.address,
      bodyText: payload.draft.bodyText,
      updatedAtIso: nowIso,
    };
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          eCertifiedMailDraft: nextDraft,
          updatedAtIso: nowIso,
        },
        undoRef: {
          undoKind: 'draft-e-certified-mail',
          previousECertifiedMailDraft: caseRec.eCertifiedMailDraft,
        },
      },
    };
  }

  if (payload.kind === 'upsert-pseudonym-rule') {
    const previousPseudonymRules: readonly PseudonymRule[] = caseRec.pseudonymRules.map((rule) => ({
      ...rule,
    }));
    const existingIdx = caseRec.pseudonymRules.findIndex(
      (rule) => rule.realValue === payload.realValue,
    );
    const nextRules: readonly PseudonymRule[] =
      existingIdx >= 0
        ? caseRec.pseudonymRules.map((rule, idx) =>
            idx === existingIdx
              ? {
                  ...rule,
                  aliasValue: payload.aliasValue,
                  category: payload.category,
                }
              : rule,
          )
        : [
            ...caseRec.pseudonymRules,
            {
              id: `rule_ai_${seqTag}`,
              scope: 'case',
              realValue: payload.realValue,
              aliasValue: payload.aliasValue,
              category: payload.category,
            },
          ];
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          pseudonymRules: nextRules,
          updatedAtIso: nowIso,
        },
        undoRef: {
          undoKind: 'upsert-pseudonym-rule',
          previousPseudonymRules,
        },
      },
    };
  }

  if (payload.kind === 'update-evidence-presentation-meta') {
    const targetEvidence = caseRec.evidences.find(
      (ev) => ev.id === payload.evidenceId && !ev.softDeleted,
    );
    if (!targetEvidence) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: `整理対象の証跡（${payload.evidenceId}）が見つかりません。`,
        },
      };
    }
    const previousEvidenceMeta = {
      evidenceId: targetEvidence.id,
      title: targetEvidence.title,
      category: targetEvidence.category,
      ...(targetEvidence.groupKey !== undefined ? { groupKey: targetEvidence.groupKey } : {}),
      ...(targetEvidence.branchIndex !== undefined
        ? { branchIndex: targetEvidence.branchIndex }
        : {}),
    };
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          evidences: caseRec.evidences.map((ev) => {
            if (ev.id !== targetEvidence.id) return ev;
            const nextEv = {
              ...ev,
              ...(payload.title !== undefined ? { title: payload.title } : {}),
              ...(payload.category !== undefined ? { category: payload.category } : {}),
              ...(payload.branchIndex !== undefined ? { branchIndex: payload.branchIndex } : {}),
            };
            if (payload.groupKey !== undefined) {
              if (payload.groupKey.trim().length === 0) {
                const { groupKey: _cleared, ...withoutGroupKey } = nextEv;
                return withoutGroupKey;
              }
              return { ...nextEv, groupKey: payload.groupKey };
            }
            return nextEv;
          }),
          updatedAtIso: nowIso,
        },
        undoRef: {
          undoKind: 'update-evidence-presentation-meta',
          previousEvidenceMeta,
        },
      },
    };
  }

  if (payload.kind === 'soft-delete-node') {
    const targetNode = caseRec.graphNodes.find(
      (n) =>
        n.id === payload.targetNodeId ||
        (payload.targetRefId !== undefined && n.refId === payload.targetRefId),
    );
    if (!targetNode) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: `ゴミ箱移動対象のノード（${payload.targetNodeId}）が見つかりません。`,
        },
      };
    }
    const softDelRes = softDeleteCaseNodeToTrash(caseRec, targetNode.id, nowIso);
    if (!softDelRes.ok) {
      return toStoreResult(softDelRes);
    }
    return {
      ok: true,
      value: {
        nextCase: softDelRes.value.nextCase,
        undoRef: {
          undoKind: 'soft-delete-node',
          targetNodeId: targetNode.id,
          targetRefId: softDelRes.value.targetRefId,
          entityKind: softDelRes.value.entityKind,
        },
      },
    };
  }

  if (payload.kind === 'disconnect-edge') {
    const getEdgeEndpoints = (edge: GraphEdge): { readonly from: string; readonly to: string } => {
      const compat = edge as GraphEdge & {
        readonly fromNodeId?: string;
        readonly toNodeId?: string;
      };
      return {
        from: edge.sourceId ?? compat.fromNodeId ?? '',
        to: edge.targetId ?? compat.toNodeId ?? '',
      };
    };
    const targetEdge = caseRec.graphEdges.find((edge) => {
      if (payload.edgeId && edge.id === payload.edgeId) return true;
      const ep = getEdgeEndpoints(edge);
      return ep.from === payload.fromNodeId && ep.to === payload.toNodeId;
    });
    if (!targetEdge) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '解除対象のエッジが見つかりません。',
        },
      };
    }
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          graphEdges: caseRec.graphEdges.filter((edge) => edge !== targetEdge),
        },
        undoRef: {
          undoKind: 'disconnect-edge',
          removedEdge: targetEdge,
        },
      },
    };
  }

  if (payload.kind === 'update-edge') {
    const targetEdge = caseRec.graphEdges.find((edge) => edge.id === payload.edgeId);
    if (!targetEdge) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '更新対象のエッジが見つかりません。',
        },
      };
    }
    const nextSourceId = payload.flipDirection ? targetEdge.targetId : targetEdge.sourceId;
    const nextTargetId = payload.flipDirection ? targetEdge.sourceId : targetEdge.targetId;
    const updatedEdge: GraphEdge = {
      ...targetEdge,
      sourceId: nextSourceId,
      targetId: nextTargetId,
      ...(payload.edgeType !== undefined ? { type: payload.edgeType } : {}),
      ...(payload.label !== undefined ? { label: payload.label } : {}),
      ...(payload.direction !== undefined ? { direction: payload.direction } : {}),
      ...(payload.anchorMode !== undefined ? { anchorMode: payload.anchorMode } : {}),
    };
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          graphEdges: caseRec.graphEdges.map((edge) =>
            edge.id === targetEdge.id ? updatedEdge : edge,
          ),
        },
        undoRef: {
          undoKind: 'update-edge',
          previousEdge: targetEdge,
        },
      },
    };
  }

  const coords = nextNodeCoords(caseRec.graphNodes.length);
  const attachOptionalEdge = (
    edges: readonly GraphEdge[],
    newNodeId: string,
    connectToNodeId?: string,
    connectEdgeType?: GraphEdge['type'],
  ): { readonly edges: readonly GraphEdge[]; readonly createdEdgeId?: string } => {
    if (!connectToNodeId) return { edges };
    const resolvedTarget = resolveNodeId(connectToNodeId);
    const tgt = caseRec.graphNodes.find(
      (n) => n.id === resolvedTarget || n.refId === resolvedTarget,
    );
    if (!tgt) return { edges };
    const edgeId = allocateUniqueAiId('edge_ai_', seqTag, existingEdgeIds);
    return {
      edges: [
        ...edges,
        {
          id: edgeId,
          sourceId: newNodeId,
          targetId: tgt.id,
          type: connectEdgeType ?? 'relation',
          label: connectEdgeType ?? '関連',
          basisRefs: [],
        },
      ],
      createdEdgeId: edgeId,
    };
  };

  if (payload.kind === 'create-law-node') {
    const existingLawIds = caseRec.lawRefs.map((l) => l.snapshot.lawRefId);
    const idRes = formatNextUnifiedId('LAW', existingLawIds);
    const lawRefId = idRes.ok
      ? idRes.value
      : `LAW-${String(existingLawIds.length + 1).padStart(3, '0')}`;
    const lawRecord: SavedLawRecord = {
      scope: 'case',
      caseId: caseRec.id,
      snapshot: {
        lawRefId,
        lawId: payload.lawId,
        lawTitle: payload.lawTitle,
        lawNum: payload.lawNum,
        articleNum: payload.lawArticleNum ?? '',
        articleCaption: '',
        paragraphs: payload.excerpt ? [payload.excerpt] : [],
        revisionDate: payload.lawRevisionId ?? dateYmd,
        attribution: payload.lawOfficialAttribution,
      },
      userMemo: payload.description ?? '',
      linkedRefs: [],
      savedAtIso: nowIso,
    };
    const nodeId = allocateUniqueAiId('node_ai_', seqTag, existingNodeIds);
    const newNode: GraphNode = {
      id: nodeId,
      refId: lawRefId,
      type: 'law',
      label: payload.title,
      x: coords.x,
      y: coords.y,
    };
    const edgeOut = attachOptionalEdge(
      caseRec.graphEdges,
      nodeId,
      payload.connectToNodeId,
      payload.connectEdgeType,
    );
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          lawRefs: [...caseRec.lawRefs, lawRecord],
          graphNodes: [...caseRec.graphNodes, newNode],
          graphEdges: edgeOut.edges,
        },
        undoRef: {
          createdNodeId: nodeId,
          createdEntityKind: 'law',
          createdEntityId: lawRefId,
          ...(payload.tempId ? { resolvedTempId: payload.tempId } : {}),
          ...(edgeOut.createdEdgeId ? { createdEdgeId: edgeOut.createdEdgeId } : {}),
        },
      },
    };
  }

  // payload.kind === 'create-node'
  const resolvedTemporalExpr = resolveTemporalExpr(payload.temporalExpression);
  const nodeId = allocateUniqueAiId('node_ai_', seqTag, existingNodeIds);
  const kind = payload.nodeKind;
  if (kind === 'context') {
    const existingContexts = caseRec.contexts ?? [];
    const idRes = formatNextUnifiedId(
      'CTX',
      existingContexts.map((c) => c.id),
    );
    const refId = idRes.ok
      ? idRes.value
      : `CTX-${String(existingContexts.length + 1).padStart(3, '0')}`;
    const newContext: ContextRecord = {
      id: refId,
      title: payload.title,
      description: payload.description ?? '',
      category: payload.contextCategory ?? 'other',
      ...(payload.periodNote ? { periodNote: payload.periodNote } : {}),
      ...(resolvedTemporalExpr !== undefined ? { temporalExpression: resolvedTemporalExpr } : {}),
      involvedActorIds: [...resolveActorIds(payload.involvedActorIds)],
      evidenceIds: [],
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    const edgeOut = attachOptionalEdge(
      caseRec.graphEdges,
      nodeId,
      payload.connectToNodeId,
      payload.connectEdgeType,
    );
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          contexts: [...existingContexts, newContext],
          graphNodes: [
            ...caseRec.graphNodes,
            { id: nodeId, refId, type: 'context', label: payload.title, x: coords.x, y: coords.y },
          ],
          graphEdges: edgeOut.edges,
        },
        undoRef: {
          createdNodeId: nodeId,
          createdEntityKind: 'context',
          createdEntityId: refId,
          ...(payload.tempId ? { resolvedTempId: payload.tempId } : {}),
          ...(edgeOut.createdEdgeId ? { createdEdgeId: edgeOut.createdEdgeId } : {}),
        },
      },
    };
  }

  if (kind === 'fact') {
    const cleanOccurredAt = payload.occurredAt?.trim() || null;
    const occurredDateCompact = cleanOccurredAt
      ? cleanOccurredAt.replace(/[^0-9]/g, '').slice(0, 8)
      : undefined;
    const idRes = formatNextUnifiedId(
      'EVT',
      caseRec.timelineEvents.map((e) => e.id),
      occurredDateCompact && occurredDateCompact.length === 8 ? occurredDateCompact : undefined,
    );
    const refId = idRes.ok
      ? idRes.value
      : occurredDateCompact && occurredDateCompact.length === 8
        ? `EVT-${occurredDateCompact}-${seqTag}`
        : `EVT-UNDATED-${String(caseRec.timelineEvents.length + 1).padStart(4, '0')}`;
    const newEvent = {
      id: refId,
      title: payload.title,
      description: payload.description ?? '',
      occurredAt: cleanOccurredAt,
      ...(payload.endDateYmd ? { endDateYmd: payload.endDateYmd } : {}),
      ...(payload.partySide ? { partySide: payload.partySide } : {}),
      ...(resolvedTemporalExpr !== undefined ? { temporalExpression: resolvedTemporalExpr } : {}),
      precision: cleanOccurredAt ? ('date' as const) : ('unknown' as const),
      recordedAtIso: nowIso,
      timelineOrder: `${Date.now().toString(36)}_${seqTag}`,
      involvedActorIds: [...resolveActorIds(payload.involvedActorIds)],
      linkedRefs: [],
      auditHistory: [],
    };
    const edgeOut = attachOptionalEdge(
      caseRec.graphEdges,
      nodeId,
      payload.connectToNodeId,
      payload.connectEdgeType,
    );
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          timelineEvents: [...caseRec.timelineEvents, newEvent],
          graphNodes: [
            ...caseRec.graphNodes,
            { id: nodeId, refId, type: 'fact', label: payload.title, x: coords.x, y: coords.y },
          ],
          graphEdges: edgeOut.edges,
        },
        undoRef: {
          createdNodeId: nodeId,
          createdEntityKind: 'fact',
          createdEntityId: refId,
          ...(payload.tempId ? { resolvedTempId: payload.tempId } : {}),
          ...(edgeOut.createdEdgeId ? { createdEdgeId: edgeOut.createdEdgeId } : {}),
        },
      },
    };
  }

  if (kind === 'claim') {
    const existing = caseRec.claims ?? [];
    const idRes = formatNextUnifiedId(
      'CLM',
      existing.map((c) => c.claimId),
    );
    const refId = idRes.ok ? idRes.value : `CLM-${String(existing.length + 1).padStart(3, '0')}`;
    const side = payload.claimSide ?? 'self-claim';
    const nodeStance =
      side === 'opponent-allegation' ? 'opponent' : side === 'neutral' ? 'neutral' : 'self';
    const resolvedActors = resolveActorIds(payload.involvedActorIds);
    const newClaim: ClaimRecord = {
      claimId: refId,
      side,
      title: payload.title,
      statement: payload.description ?? payload.title,
      admissionStatus: 'unknown',
      referenceDateYmd: payload.occurredAt ?? null,
      ...(resolvedTemporalExpr !== undefined ? { temporalExpression: resolvedTemporalExpr } : {}),
      linkedRefs: [],
      ...(resolvedActors.length > 0 ? { involvedActorIds: [...resolvedActors] } : {}),
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    const edgeOut = attachOptionalEdge(
      caseRec.graphEdges,
      nodeId,
      payload.connectToNodeId,
      payload.connectEdgeType,
    );
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          claims: [...existing, newClaim],
          graphNodes: [
            ...caseRec.graphNodes,
            {
              id: nodeId,
              refId,
              type: 'claim',
              label: payload.title,
              stance: nodeStance,
              x: coords.x,
              y: coords.y,
            },
          ],
          graphEdges: edgeOut.edges,
        },
        undoRef: {
          createdNodeId: nodeId,
          createdEntityKind: 'claim',
          createdEntityId: refId,
          ...(payload.tempId ? { resolvedTempId: payload.tempId } : {}),
          ...(edgeOut.createdEdgeId ? { createdEdgeId: edgeOut.createdEdgeId } : {}),
        },
      },
    };
  }

  if (kind === 'actor') {
    const idRes = formatNextUnifiedId(
      'ACT',
      caseRec.actors.map((a) => a.id),
    );
    const refId = idRes.ok
      ? idRes.value
      : `ACT-${String(caseRec.actors.length + 1).padStart(3, '0')}`;
    const newActor: ActorRecord = {
      id: refId,
      scope: 'case',
      caseId: caseRec.id,
      kind: payload.actorKind ?? 'person',
      realName: payload.title,
      aliasName: `当事者${caseRec.actors.length + 1}`,
      roleLabel: payload.roleLabel ?? '関係者',
      ...(payload.partySide ? { partySide: payload.partySide } : {}),
      chatAliases: [],
      notes: payload.description ?? '',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    const edgeOut = attachOptionalEdge(
      caseRec.graphEdges,
      nodeId,
      payload.connectToNodeId,
      payload.connectEdgeType,
    );
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          actors: [...caseRec.actors, newActor],
          graphNodes: [
            ...caseRec.graphNodes,
            { id: nodeId, refId, type: 'actor', label: payload.title, x: coords.x, y: coords.y },
          ],
          graphEdges: edgeOut.edges,
        },
        undoRef: {
          createdNodeId: nodeId,
          createdEntityKind: 'actor',
          createdEntityId: refId,
          ...(payload.tempId ? { resolvedTempId: payload.tempId } : {}),
          ...(edgeOut.createdEdgeId ? { createdEdgeId: edgeOut.createdEdgeId } : {}),
        },
      },
    };
  }

  if (kind === 'deadline') {
    const idRes = formatNextUnifiedId(
      'DDL',
      caseRec.deadlines.map((d) => d.id),
      dateYmd,
    );
    const refId = idRes.ok ? idRes.value : `DDL-${dateYmd.replaceAll('-', '')}-${seqTag}`;
    const resolvedActors = resolveActorIds(payload.involvedActorIds);
    const newDeadline = {
      id: refId,
      title: payload.title,
      dueDateYmd: payload.dueDateYmd ?? dateYmd,
      category: payload.deadlineCategory ?? ('notice-response' as const),
      ...(resolvedTemporalExpr !== undefined ? { temporalExpression: resolvedTemporalExpr } : {}),
      ...(payload.description ? { description: payload.description } : {}),
      ...(resolvedActors.length > 0 ? { involvedActorIds: [...resolvedActors] } : {}),
    };
    const edgeOut = attachOptionalEdge(
      caseRec.graphEdges,
      nodeId,
      payload.connectToNodeId,
      payload.connectEdgeType,
    );
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          deadlines: [...caseRec.deadlines, newDeadline],
          graphNodes: [
            ...caseRec.graphNodes,
            { id: nodeId, refId, type: 'deadline', label: payload.title, x: coords.x, y: coords.y },
          ],
          graphEdges: edgeOut.edges,
        },
        undoRef: {
          createdNodeId: nodeId,
          createdEntityKind: 'deadline',
          createdEntityId: refId,
          ...(payload.tempId ? { resolvedTempId: payload.tempId } : {}),
          ...(edgeOut.createdEdgeId ? { createdEdgeId: edgeOut.createdEdgeId } : {}),
        },
      },
    };
  }

  if (kind === 'agreement') {
    const idRes = formatNextUnifiedId(
      'AGR',
      caseRec.agreements.map((a) => a.id),
    );
    const refId = idRes.ok
      ? idRes.value
      : `AGR-${String(caseRec.agreements.length + 1).padStart(3, '0')}`;
    const resolvedActors = resolveActorIds(payload.involvedActorIds);
    const newAgreement = {
      id: refId,
      title: payload.title,
      startDateYmd: payload.occurredAt ?? dateYmd,
      ...(payload.endDateYmd ? { maturityDateYmd: payload.endDateYmd } : {}),
      totalInstallments: 1,
      dueDayOfMonth: 25,
      amountYen: Math.max(0, Math.round(payload.amountYen ?? 0)),
      annualInterestRateBps: 0,
      scheduleType: payload.scheduleType ?? ('lump-sum' as const),
      ...(resolvedTemporalExpr !== undefined ? { temporalExpression: resolvedTemporalExpr } : {}),
      ...(resolvedActors.length > 0 ? { involvedActorIds: [...resolvedActors] } : {}),
    };
    const edgeOut = attachOptionalEdge(
      caseRec.graphEdges,
      nodeId,
      payload.connectToNodeId,
      payload.connectEdgeType,
    );
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          agreements: [...caseRec.agreements, newAgreement],
          graphNodes: [
            ...caseRec.graphNodes,
            {
              id: nodeId,
              refId,
              type: 'agreement',
              label: payload.title,
              x: coords.x,
              y: coords.y,
            },
          ],
          graphEdges: edgeOut.edges,
        },
        undoRef: {
          createdNodeId: nodeId,
          createdEntityKind: 'agreement',
          createdEntityId: refId,
          ...(payload.tempId ? { resolvedTempId: payload.tempId } : {}),
          ...(edgeOut.createdEdgeId ? { createdEdgeId: edgeOut.createdEdgeId } : {}),
        },
      },
    };
  }

  if (kind === 'transaction') {
    const idRes = formatNextUnifiedId(
      'TX',
      caseRec.transactions.map((t) => t.id),
      dateYmd,
    );
    const refId = idRes.ok ? idRes.value : `TX-${dateYmd.replaceAll('-', '')}-${seqTag}`;
    const resolvedActors = resolveActorIds(payload.involvedActorIds);
    const newTx = {
      id: refId,
      kind: payload.transactionKind ?? ('one-time' as const),
      actualDateYmd: payload.occurredAt ?? dateYmd,
      recordedAtIso: nowIso,
      amountYen: Math.max(0, Math.round(payload.amountYen ?? 0)),
      memo: payload.description ?? payload.title,
      ...(resolvedTemporalExpr !== undefined ? { temporalExpression: resolvedTemporalExpr } : {}),
      ...(resolvedActors.length > 0 ? { involvedActorIds: [...resolvedActors] } : {}),
    };
    const edgeOut = attachOptionalEdge(
      caseRec.graphEdges,
      nodeId,
      payload.connectToNodeId,
      payload.connectEdgeType,
    );
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          transactions: [...caseRec.transactions, newTx],
          graphNodes: [
            ...caseRec.graphNodes,
            {
              id: nodeId,
              refId,
              type: 'transaction',
              label: payload.title,
              x: coords.x,
              y: coords.y,
            },
          ],
          graphEdges: edgeOut.edges,
        },
        undoRef: {
          createdNodeId: nodeId,
          createdEntityKind: 'transaction',
          createdEntityId: refId,
          ...(payload.tempId ? { resolvedTempId: payload.tempId } : {}),
          ...(edgeOut.createdEdgeId ? { createdEdgeId: edgeOut.createdEdgeId } : {}),
        },
      },
    };
  }

  // kind === 'document'
  const idRes = formatNextUnifiedId(
    'DOC',
    caseRec.documents.map((d) => d.id),
  );
  const refId = idRes.ok
    ? idRes.value
    : `DOC-${String(caseRec.documents.length + 1).padStart(3, '0')}`;
  const resolvedDocActors = resolveActorIds(payload.involvedActorIds);
  const body = payload.description ?? `# ${payload.title}\n`;
  const newDoc = {
    id: refId,
    title: payload.title,
    docKind: 'markdown' as const,
    content: body,
    versions: [{ version: 1, savedAtIso: nowIso, summary: 'AI相談提案から作成', content: body }],
    linkedRefs: [],
    ...(resolvedTemporalExpr !== undefined ? { temporalExpression: resolvedTemporalExpr } : {}),
    ...(resolvedDocActors.length > 0 ? { involvedActorIds: [...resolvedDocActors] } : {}),
    updatedAtIso: nowIso,
  };
  const edgeOut = attachOptionalEdge(
    caseRec.graphEdges,
    nodeId,
    payload.connectToNodeId,
    payload.connectEdgeType,
  );
  return {
    ok: true,
    value: {
      nextCase: {
        ...caseRec,
        documents: [...caseRec.documents, newDoc],
        graphNodes: [
          ...caseRec.graphNodes,
          { id: nodeId, refId, type: 'document', label: payload.title, x: coords.x, y: coords.y },
        ],
        graphEdges: edgeOut.edges,
      },
      undoRef: {
        createdNodeId: nodeId,
        createdEntityKind: 'document',
        createdEntityId: refId,
        ...(payload.tempId ? { resolvedTempId: payload.tempId } : {}),
        ...(edgeOut.createdEdgeId ? { createdEdgeId: edgeOut.createdEdgeId } : {}),
      },
    },
  };
}

export function applyProposalsBatchToCaseRecord(
  baseCase: CaseRecord,
  proposals: readonly AiWriteProposal[],
  nowIso: string,
  baseSeqTag = 'batch',
): Result<{
  readonly nextCase: CaseRecord;
  readonly appliedCount: number;
  readonly skippedCount: number;
  readonly appliedRecords: readonly AiConsultantProposalRecord[];
  readonly tempNodeIdMap: Readonly<Record<string, string>>;
  readonly tempActorIdMap: Readonly<Record<string, string>>;
}> {
  const plan = aiConsultantToolEngine.planProposalBatchExecutionOrder(proposals);
  if (!plan.ok) {
    return toStoreResult(plan);
  }
  const byId = new Map(proposals.map((p) => [p.proposalId, p] as const));
  const skippedCount = proposals.length - plan.value.standardProposalIds.length;
  const tempNodeIdMap: Record<string, string> = {};
  const tempActorIdMap: Record<string, string> = {};
  const appliedRecords: AiConsultantProposalRecord[] = [];
  let working = baseCase;

  plan.value.standardProposalIds.forEach((pid, idx) => {
    const proposal = byId.get(pid);
    if (!proposal) return;
    const out = applyProposalToCaseRecord(
      working,
      proposal,
      nowIso,
      `${baseSeqTag}_${idx}`,
      tempNodeIdMap,
      tempActorIdMap,
    );
    if (!out.ok) return;
    working = out.value.nextCase;
    const undo = out.value.undoRef as AiConsultantLegacyGraphUndoRef;
    if (
      (proposal.payload.kind === 'create-node' || proposal.payload.kind === 'create-law-node') &&
      proposal.payload.tempId
    ) {
      const tid = proposal.payload.tempId;
      if (undo.createdNodeId) {
        tempNodeIdMap[tid] = undo.createdNodeId;
      }
      if (
        proposal.payload.kind === 'create-node' &&
        proposal.payload.nodeKind === 'actor' &&
        undo.createdEntityId
      ) {
        tempActorIdMap[tid] = undo.createdEntityId;
      }
    }
    appliedRecords.push({
      proposal,
      status: 'applied',
      appliedAtIso: nowIso,
      undoRef: out.value.undoRef,
    });
  });

  return {
    ok: true,
    value: {
      nextCase: working,
      appliedCount: appliedRecords.length,
      skippedCount,
      appliedRecords,
      tempNodeIdMap,
      tempActorIdMap,
    },
  };
}

function getBatchUndoPriority(rec: AiConsultantProposalRecord): number {
  const kind = rec.proposal.payload.kind;
  if (kind === 'connect-edge' || kind === 'disconnect-edge' || kind === 'update-edge') {
    return 0;
  }
  if (kind === 'create-node') {
    return rec.proposal.payload.nodeKind === 'actor' ? 3 : 2;
  }
  if (kind === 'create-law-node') {
    return 2;
  }
  return 1;
}

export function undoProposalsBatchOnCaseRecord(
  curCase: CaseRecord,
  appliedRecords: readonly AiConsultantProposalRecord[],
  _nowIso: string,
): Result<{ readonly nextCase: CaseRecord; readonly undoneCount: number }> {
  const ordered = appliedRecords
    .map((rec, idx) => ({ rec, idx, priority: getBatchUndoPriority(rec) }))
    .sort((a, b) => a.priority - b.priority || b.idx - a.idx);
  let working = curCase;
  let undoneCount = 0;
  for (const entry of ordered) {
    if (!entry.rec.undoRef) continue;
    working = undoProposalOnCaseRecord(working, entry.rec.undoRef);
    undoneCount += 1;
  }
  return { ok: true, value: { nextCase: working, undoneCount } };
}

export function undoProposalOnCaseRecord(
  caseRec: CaseRecord,
  undoRef: AiConsultantAppliedUndoRef,
): CaseRecord;
export function undoProposalOnCaseRecord(
  caseRec: CaseRecord,
  record: AiConsultantProposalRecord,
  nowIso: string,
): Result<CaseRecord>;
export function undoProposalOnCaseRecord(
  caseRec: CaseRecord,
  undoRefOrRecord: AiConsultantAppliedUndoRef | AiConsultantProposalRecord,
  _nowIso?: string,
): CaseRecord | Result<CaseRecord> {
  if ('proposal' in undoRefOrRecord && 'status' in undoRefOrRecord) {
    if (!undoRefOrRecord.undoRef) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '取り消し対象の反映履歴が見つかりません。' },
      };
    }
    return {
      ok: true,
      value: undoProposalOnCaseRecord(caseRec, undoRefOrRecord.undoRef),
    };
  }
  const undoRef = undoRefOrRecord;
  if (undoRef.undoKind === 'update-case-meta') {
    return { ...caseRec, ...undoRef.previousCaseMeta };
  }
  if (undoRef.undoKind === 'select-court') {
    const prev = undoRef.previousCourtSelection;
    return {
      ...caseRec,
      targetCourtName: prev.targetCourtName,
      ...(prev.targetCourtKind !== undefined
        ? { targetCourtKind: prev.targetCourtKind }
        : { targetCourtKind: undefined }),
      ...(prev.targetCourtPrefecture !== undefined
        ? { targetCourtPrefecture: prev.targetCourtPrefecture }
        : { targetCourtPrefecture: undefined }),
      ...(prev.targetCourtPostageHintYen !== undefined
        ? { targetCourtPostageHintYen: prev.targetCourtPostageHintYen }
        : { targetCourtPostageHintYen: undefined }),
      ...(prev.targetCourtJurisdictionMemo !== undefined
        ? { targetCourtJurisdictionMemo: prev.targetCourtJurisdictionMemo }
        : { targetCourtJurisdictionMemo: undefined }),
      ...(prev.targetCourtSource !== undefined
        ? { targetCourtSource: prev.targetCourtSource }
        : { targetCourtSource: undefined }),
    };
  }
  if (undoRef.undoKind === 'draft-paper-certified-mail') {
    return { ...caseRec, certifiedMailDraft: undoRef.previousCertifiedMailDraft };
  }
  if (undoRef.undoKind === 'draft-e-certified-mail') {
    return { ...caseRec, eCertifiedMailDraft: undoRef.previousECertifiedMailDraft };
  }
  if (undoRef.undoKind === 'upsert-pseudonym-rule') {
    return { ...caseRec, pseudonymRules: undoRef.previousPseudonymRules };
  }
  if (undoRef.undoKind === 'update-evidence-presentation-meta') {
    const prev = undoRef.previousEvidenceMeta;
    return {
      ...caseRec,
      evidences: caseRec.evidences.map((ev) =>
        ev.id === prev.evidenceId
          ? {
              ...ev,
              title: prev.title,
              ...(prev.category !== undefined ? { category: prev.category } : {}),
              groupKey: prev.groupKey,
              branchIndex: prev.branchIndex,
            }
          : ev,
      ),
    };
  }
  if (undoRef.undoKind === 'soft-delete-node') {
    const restored = restoreTrashNodeInCase(caseRec, undoRef.targetNodeId);
    return restored.ok ? restored.value : caseRec;
  }
  if (undoRef.undoKind === 'disconnect-edge') {
    const alreadyExists = caseRec.graphEdges.some((e) => e.id === undoRef.removedEdge.id);
    if (alreadyExists) return caseRec;
    return {
      ...caseRec,
      graphEdges: [...caseRec.graphEdges, undoRef.removedEdge],
    };
  }
  if (undoRef.undoKind === 'update-edge') {
    return {
      ...caseRec,
      graphEdges: caseRec.graphEdges.map((e) =>
        e.id === undoRef.previousEdge.id ? undoRef.previousEdge : e,
      ),
    };
  }

  let next = caseRec;
  if (undoRef.createdEdgeId) {
    next = { ...next, graphEdges: next.graphEdges.filter((e) => e.id !== undoRef.createdEdgeId) };
  }
  if (undoRef.createdNodeId) {
    next = { ...next, graphNodes: next.graphNodes.filter((n) => n.id !== undoRef.createdNodeId) };
  }
  if (undoRef.createdEntityId && undoRef.createdEntityKind) {
    const id = undoRef.createdEntityId;
    switch (undoRef.createdEntityKind) {
      case 'fact':
        next = { ...next, timelineEvents: next.timelineEvents.filter((e) => e.id !== id) };
        break;
      case 'context':
        next = { ...next, contexts: (next.contexts ?? []).filter((c) => c.id !== id) };
        break;
      case 'claim':
        next = { ...next, claims: (next.claims ?? []).filter((c) => c.claimId !== id) };
        break;
      case 'actor':
        next = { ...next, actors: next.actors.filter((a) => a.id !== id) };
        break;
      case 'deadline':
        next = { ...next, deadlines: next.deadlines.filter((d) => d.id !== id) };
        break;
      case 'agreement':
        next = { ...next, agreements: next.agreements.filter((a) => a.id !== id) };
        break;
      case 'transaction':
        next = { ...next, transactions: next.transactions.filter((t) => t.id !== id) };
        break;
      case 'document':
        next = { ...next, documents: next.documents.filter((d) => d.id !== id) };
        break;
      case 'law':
        next = { ...next, lawRefs: next.lawRefs.filter((l) => l.snapshot.lawRefId !== id) };
        break;
      default:
        break;
    }
  }
  if (undoRef.updatedNodeId && undoRef.previousNodeTitle !== undefined) {
    next = revertUpdatedEntityOnCaseRecord(next, undoRef);
  }
  return next;
}

function applyUpdateNodeProposal(
  caseRec: CaseRecord,
  payload: Extract<AiWriteProposal['payload'], { readonly kind: 'update-node' }>,
  nowIso: string,
  tempNodeIdMap?: Readonly<Record<string, string>>,
  tempActorIdMap?: Readonly<Record<string, string>>,
): Result<{ readonly nextCase: CaseRecord; readonly undoRef: AiConsultantAppliedUndoRef }> {
  const resolvedTargetId = tempNodeIdMap?.[payload.targetNodeId] ?? payload.targetNodeId;
  const resolveActorIds = (ids: readonly string[]): readonly string[] =>
    ids.map((id) => tempActorIdMap?.[id] ?? id);
  const target = caseRec.graphNodes.find(
    (n) =>
      n.id === resolvedTargetId ||
      n.id === payload.targetNodeId ||
      (payload.targetRefId && n.refId === payload.targetRefId),
  );
  if (!target) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', message: '更新対象のノードが見つかりませんでした。' },
    };
  }
  if (target.type === 'evidence' || /^E-\d+/i.test(target.refId)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: '原本証跡（E-）ノードは不変保全のため更新できません。',
      },
    };
  }
  const trimmedTitle = payload.title?.trim();
  const nextLabel = trimmedTitle || target.label;
  const nextGraphNodes = caseRec.graphNodes.map((n) =>
    n.id === target.id ? { ...n, label: nextLabel } : n,
  );
  const baseUndo: AiConsultantAppliedUndoRef = {
    updatedNodeId: target.id,
    previousNodeTitle: target.label,
  };

  const resolvedUpdateTemporalExpr = payload.temporalExpression;

  const prevEvent = caseRec.timelineEvents.find((ev) => ev.id === target.refId);
  if (prevEvent) {
    const nextTitle = trimmedTitle || prevEvent.title;
    const nextDescription = payload.description ?? prevEvent.description;
    const nextOccurredAt =
      payload.occurredAt !== undefined ? payload.occurredAt : prevEvent.occurredAt;
    const nextEndDateYmd =
      payload.endDateYmd !== undefined ? payload.endDateYmd : prevEvent.endDateYmd;
    const nextPartySide = payload.partySide !== undefined ? payload.partySide : prevEvent.partySide;
    const nextInvolvedActorIds =
      payload.involvedActorIds !== undefined
        ? [...resolveActorIds(payload.involvedActorIds)]
        : prevEvent.involvedActorIds;
    const auditEntries = [
      ...(nextTitle !== prevEvent.title
        ? [
            {
              editedAtIso: nowIso,
              field: 'title',
              beforeValue: prevEvent.title,
              afterValue: nextTitle,
              reason: `AI提案反映: ${payload.reason}`,
            },
          ]
        : []),
      ...(nextDescription !== prevEvent.description
        ? [
            {
              editedAtIso: nowIso,
              field: 'description',
              beforeValue: prevEvent.description,
              afterValue: nextDescription,
              reason: `AI提案反映: ${payload.reason}`,
            },
          ]
        : []),
    ];
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          timelineEvents: caseRec.timelineEvents.map((ev) =>
            ev.id === target.refId
              ? {
                  ...ev,
                  title: nextTitle,
                  description: nextDescription,
                  occurredAt: nextOccurredAt,
                  ...(nextEndDateYmd !== undefined ? { endDateYmd: nextEndDateYmd } : {}),
                  ...(nextPartySide !== undefined ? { partySide: nextPartySide } : {}),
                  ...(resolvedUpdateTemporalExpr !== undefined
                    ? { temporalExpression: resolvedUpdateTemporalExpr }
                    : {}),
                  involvedActorIds: nextInvolvedActorIds,
                  auditHistory: [...ev.auditHistory, ...auditEntries],
                }
              : ev,
          ),
          graphNodes: nextGraphNodes,
        },
        undoRef: {
          ...baseUndo,
          updatedEntityKind: 'fact',
          updatedEntityId: prevEvent.id,
          previousEntityTitle: prevEvent.title,
          previousEntityBody: prevEvent.description,
          previousNodeSummary: prevEvent.description,
          previousOccurredAt: prevEvent.occurredAt,
          ...(prevEvent.temporalExpression !== undefined
            ? { previousTemporalExpression: prevEvent.temporalExpression }
            : {}),
          ...(prevEvent.endDateYmd !== undefined
            ? { previousEndDateYmd: prevEvent.endDateYmd }
            : {}),
          ...(prevEvent.partySide !== undefined ? { previousPartySide: prevEvent.partySide } : {}),
          previousInvolvedActorIds: [...prevEvent.involvedActorIds],
        },
      },
    };
  }

  const prevContext = (caseRec.contexts ?? []).find((ctx) => ctx.id === target.refId);
  if (prevContext) {
    const nextTitle = trimmedTitle || prevContext.title;
    const nextDesc = payload.description ?? prevContext.description;
    const nextCategory = payload.contextCategory ?? prevContext.category;
    const nextPeriodNote =
      payload.periodNote !== undefined ? payload.periodNote : prevContext.periodNote;
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          contexts: (caseRec.contexts ?? []).map((ctx) =>
            ctx.id === prevContext.id
              ? {
                  ...ctx,
                  title: nextTitle,
                  description: nextDesc,
                  category: nextCategory,
                  ...(nextPeriodNote !== undefined ? { periodNote: nextPeriodNote } : {}),
                  ...(resolvedUpdateTemporalExpr !== undefined
                    ? { temporalExpression: resolvedUpdateTemporalExpr }
                    : {}),
                  ...(payload.involvedActorIds !== undefined
                    ? { involvedActorIds: [...resolveActorIds(payload.involvedActorIds)] }
                    : {}),
                  updatedAtIso: nowIso,
                }
              : ctx,
          ),
          graphNodes: nextGraphNodes,
        },
        undoRef: {
          ...baseUndo,
          updatedEntityKind: 'context',
          updatedEntityId: prevContext.id,
          previousEntityTitle: prevContext.title,
          previousEntityBody: prevContext.description,
          previousContextCategory: prevContext.category,
          ...(prevContext.periodNote !== undefined
            ? { previousPeriodNote: prevContext.periodNote }
            : {}),
          ...(prevContext.temporalExpression !== undefined
            ? { previousTemporalExpression: prevContext.temporalExpression }
            : {}),
          previousInvolvedActorIds: [...prevContext.involvedActorIds],
          previousUpdatedAtIso: prevContext.updatedAtIso,
        },
      },
    };
  }

  const prevClaim = (caseRec.claims ?? []).find((cl) => cl.claimId === target.refId);
  if (prevClaim) {
    const nextTitle = trimmedTitle || prevClaim.title;
    const nextStatement = payload.description ?? prevClaim.statement;
    const nextClaimSide = payload.claimSide ?? prevClaim.side;
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          claims: (caseRec.claims ?? []).map((cl) =>
            cl.claimId === prevClaim.claimId
              ? {
                  ...cl,
                  title: nextTitle,
                  statement: nextStatement,
                  side: nextClaimSide,
                  ...(payload.occurredAt !== undefined
                    ? { referenceDateYmd: payload.occurredAt }
                    : {}),
                  ...(resolvedUpdateTemporalExpr !== undefined
                    ? { temporalExpression: resolvedUpdateTemporalExpr }
                    : {}),
                  ...(payload.involvedActorIds !== undefined
                    ? { involvedActorIds: [...resolveActorIds(payload.involvedActorIds)] }
                    : {}),
                  updatedAtIso: nowIso,
                }
              : cl,
          ),
          graphNodes: nextGraphNodes,
        },
        undoRef: {
          ...baseUndo,
          updatedEntityKind: 'claim',
          updatedEntityId: prevClaim.claimId,
          previousEntityTitle: prevClaim.title,
          previousEntityBody: prevClaim.statement,
          previousClaimSide: prevClaim.side,
          previousOccurredAt: prevClaim.referenceDateYmd ?? null,
          ...(prevClaim.temporalExpression !== undefined
            ? { previousTemporalExpression: prevClaim.temporalExpression }
            : {}),
          ...(prevClaim.involvedActorIds !== undefined
            ? { previousInvolvedActorIds: [...prevClaim.involvedActorIds] }
            : {}),
          previousUpdatedAtIso: prevClaim.updatedAtIso,
        },
      },
    };
  }

  const prevActor = caseRec.actors.find((act) => act.id === target.refId);
  if (prevActor) {
    const nextRealName = trimmedTitle || prevActor.realName;
    const nextNotes = payload.description ?? prevActor.notes;
    const nextKind = payload.actorKind ?? prevActor.kind;
    const nextRoleLabel = payload.roleLabel ?? prevActor.roleLabel;
    const nextPartySide = payload.partySide ?? prevActor.partySide;
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          actors: caseRec.actors.map((act) =>
            act.id === prevActor.id
              ? {
                  ...act,
                  realName: nextRealName,
                  notes: nextNotes,
                  kind: nextKind,
                  roleLabel: nextRoleLabel,
                  ...(nextPartySide !== undefined ? { partySide: nextPartySide } : {}),
                  updatedAtIso: nowIso,
                }
              : act,
          ),
          graphNodes: nextGraphNodes,
        },
        undoRef: {
          ...baseUndo,
          updatedEntityKind: 'actor',
          updatedEntityId: prevActor.id,
          previousEntityTitle: prevActor.realName,
          previousEntityBody: prevActor.notes,
          previousActorKind: prevActor.kind,
          previousRoleLabel: prevActor.roleLabel,
          ...(prevActor.partySide !== undefined ? { previousPartySide: prevActor.partySide } : {}),
          previousUpdatedAtIso: prevActor.updatedAtIso,
        },
      },
    };
  }

  const prevDoc = caseRec.documents.find((doc) => doc.id === target.refId);
  if (prevDoc) {
    const nextTitle = trimmedTitle || prevDoc.title;
    const nextContent = payload.description ?? prevDoc.content;
    const maxVersion = prevDoc.versions.reduce((max, ver) => Math.max(max, ver.version), 0);
    const nextVersions =
      nextContent !== prevDoc.content
        ? [
            ...prevDoc.versions,
            {
              version: maxVersion + 1,
              savedAtIso: nowIso,
              summary: `AI提案反映: ${payload.reason}`,
              content: nextContent,
            },
          ]
        : prevDoc.versions;
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          documents: caseRec.documents.map((doc) =>
            doc.id === prevDoc.id
              ? {
                  ...doc,
                  title: nextTitle,
                  content: nextContent,
                  versions: nextVersions,
                  ...(payload.involvedActorIds !== undefined
                    ? { involvedActorIds: [...resolveActorIds(payload.involvedActorIds)] }
                    : {}),
                  updatedAtIso: nowIso,
                }
              : doc,
          ),
          graphNodes: nextGraphNodes,
        },
        undoRef: {
          ...baseUndo,
          updatedEntityKind: 'document',
          updatedEntityId: prevDoc.id,
          previousEntityTitle: prevDoc.title,
          previousEntityBody: prevDoc.content,
          ...(prevDoc.involvedActorIds !== undefined
            ? { previousInvolvedActorIds: [...prevDoc.involvedActorIds] }
            : {}),
          previousUpdatedAtIso: prevDoc.updatedAtIso,
        },
      },
    };
  }

  const prevDeadline = caseRec.deadlines.find((ddl) => ddl.id === target.refId);
  if (prevDeadline) {
    const nextTitle = trimmedTitle || prevDeadline.title;
    const nextCategory = payload.deadlineCategory ?? prevDeadline.category;
    const nextDueDateYmd = payload.dueDateYmd ?? prevDeadline.dueDateYmd;
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          deadlines: caseRec.deadlines.map((ddl) =>
            ddl.id === prevDeadline.id
              ? {
                  ...ddl,
                  title: nextTitle,
                  category: nextCategory,
                  dueDateYmd: nextDueDateYmd,
                  ...(payload.involvedActorIds !== undefined
                    ? { involvedActorIds: [...resolveActorIds(payload.involvedActorIds)] }
                    : {}),
                }
              : ddl,
          ),
          graphNodes: nextGraphNodes,
        },
        undoRef: {
          ...baseUndo,
          updatedEntityKind: 'deadline',
          updatedEntityId: prevDeadline.id,
          previousEntityTitle: prevDeadline.title,
          previousDeadlineCategory: prevDeadline.category,
          previousDueDateYmd: prevDeadline.dueDateYmd,
          ...(prevDeadline.involvedActorIds !== undefined
            ? { previousInvolvedActorIds: [...prevDeadline.involvedActorIds] }
            : {}),
        },
      },
    };
  }

  const prevAgreement = caseRec.agreements.find((agr) => agr.id === target.refId);
  if (prevAgreement) {
    const nextTitle = trimmedTitle || prevAgreement.title;
    const nextScheduleType = payload.scheduleType ?? prevAgreement.scheduleType;
    const nextAmountYen =
      payload.amountYen !== undefined
        ? Math.max(0, Math.round(payload.amountYen))
        : prevAgreement.amountYen;
    const nextStartDateYmd = payload.occurredAt ?? prevAgreement.startDateYmd;
    const nextMaturityDateYmd =
      payload.endDateYmd !== undefined ? payload.endDateYmd : prevAgreement.maturityDateYmd;
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          agreements: caseRec.agreements.map((agr) =>
            agr.id === prevAgreement.id
              ? {
                  ...agr,
                  title: nextTitle,
                  amountYen: nextAmountYen,
                  startDateYmd: nextStartDateYmd,
                  ...(nextMaturityDateYmd !== undefined
                    ? { maturityDateYmd: nextMaturityDateYmd }
                    : {}),
                  ...(nextScheduleType !== undefined ? { scheduleType: nextScheduleType } : {}),
                  ...(payload.involvedActorIds !== undefined
                    ? { involvedActorIds: [...resolveActorIds(payload.involvedActorIds)] }
                    : {}),
                }
              : agr,
          ),
          graphNodes: nextGraphNodes,
        },
        undoRef: {
          ...baseUndo,
          updatedEntityKind: 'agreement',
          updatedEntityId: prevAgreement.id,
          previousEntityTitle: prevAgreement.title,
          previousAmountYen: prevAgreement.amountYen,
          previousOccurredAt: prevAgreement.startDateYmd,
          ...(typeof prevAgreement.maturityDateYmd === 'string'
            ? { previousEndDateYmd: prevAgreement.maturityDateYmd }
            : {}),
          ...(prevAgreement.scheduleType !== undefined
            ? { previousScheduleType: prevAgreement.scheduleType }
            : {}),
          ...(prevAgreement.involvedActorIds !== undefined
            ? { previousInvolvedActorIds: [...prevAgreement.involvedActorIds] }
            : {}),
        },
      },
    };
  }

  const prevTx = caseRec.transactions.find((tx) => tx.id === target.refId);
  if (prevTx) {
    const nextMemo = payload.description ?? prevTx.memo;
    const nextKind = payload.transactionKind ?? prevTx.kind;
    const nextAmountYen =
      payload.amountYen !== undefined
        ? Math.max(0, Math.round(payload.amountYen))
        : prevTx.amountYen;
    const nextActualDateYmd = payload.occurredAt ?? prevTx.actualDateYmd;
    return {
      ok: true,
      value: {
        nextCase: {
          ...caseRec,
          transactions: caseRec.transactions.map((tx) =>
            tx.id === prevTx.id
              ? {
                  ...tx,
                  memo: nextMemo,
                  kind: nextKind,
                  amountYen: nextAmountYen,
                  ...(nextActualDateYmd !== undefined ? { actualDateYmd: nextActualDateYmd } : {}),
                  ...(payload.involvedActorIds !== undefined
                    ? { involvedActorIds: [...resolveActorIds(payload.involvedActorIds)] }
                    : {}),
                }
              : tx,
          ),
          graphNodes: nextGraphNodes,
        },
        undoRef: {
          ...baseUndo,
          updatedEntityKind: 'transaction',
          updatedEntityId: prevTx.id,
          previousEntityBody: prevTx.memo ?? '',
          previousTransactionKind: prevTx.kind,
          previousAmountYen: prevTx.amountYen,
          ...(prevTx.actualDateYmd !== undefined
            ? { previousOccurredAt: prevTx.actualDateYmd }
            : {}),
          ...(prevTx.involvedActorIds !== undefined
            ? { previousInvolvedActorIds: [...prevTx.involvedActorIds] }
            : {}),
        },
      },
    };
  }

  return {
    ok: true,
    value: {
      nextCase: { ...caseRec, graphNodes: nextGraphNodes },
      undoRef: baseUndo,
    },
  };
}

function revertUpdatedEntityOnCaseRecord(
  caseRec: CaseRecord,
  undoRef: AiConsultantLegacyGraphUndoRef,
): CaseRecord {
  const targetNode = caseRec.graphNodes.find((n) => n.id === undoRef.updatedNodeId);
  const restoredNodes = caseRec.graphNodes.map((n) =>
    n.id === undoRef.updatedNodeId ? { ...n, label: undoRef.previousNodeTitle ?? n.label } : n,
  );
  const entityId = undoRef.updatedEntityId ?? targetNode?.refId;
  if (!entityId) {
    return { ...caseRec, graphNodes: restoredNodes };
  }

  switch (undoRef.updatedEntityKind) {
    case 'context':
      return {
        ...caseRec,
        graphNodes: restoredNodes,
        contexts: (caseRec.contexts ?? []).map((ctx) =>
          ctx.id === entityId
            ? {
                ...ctx,
                title: undoRef.previousEntityTitle ?? undoRef.previousNodeTitle ?? ctx.title,
                description: undoRef.previousEntityBody ?? ctx.description,
                category: undoRef.previousContextCategory ?? ctx.category,
                ...(undoRef.previousPeriodNote !== undefined
                  ? { periodNote: undoRef.previousPeriodNote }
                  : {}),
                ...(undoRef.previousTemporalExpression !== undefined
                  ? { temporalExpression: undoRef.previousTemporalExpression }
                  : {}),
                ...(undoRef.previousInvolvedActorIds !== undefined
                  ? { involvedActorIds: [...undoRef.previousInvolvedActorIds] }
                  : {}),
                updatedAtIso: undoRef.previousUpdatedAtIso ?? ctx.updatedAtIso,
              }
            : ctx,
        ),
      };
    case 'claim':
      return {
        ...caseRec,
        graphNodes: restoredNodes,
        claims: (caseRec.claims ?? []).map((cl) =>
          cl.claimId === entityId
            ? {
                ...cl,
                title: undoRef.previousEntityTitle ?? undoRef.previousNodeTitle ?? cl.title,
                statement: undoRef.previousEntityBody ?? cl.statement,
                ...(undoRef.previousClaimSide !== undefined
                  ? { side: undoRef.previousClaimSide }
                  : {}),
                ...(undoRef.previousOccurredAt !== undefined
                  ? { referenceDateYmd: undoRef.previousOccurredAt }
                  : {}),
                ...(undoRef.previousTemporalExpression !== undefined
                  ? { temporalExpression: undoRef.previousTemporalExpression }
                  : {}),
                ...(undoRef.previousInvolvedActorIds !== undefined
                  ? { involvedActorIds: [...undoRef.previousInvolvedActorIds] }
                  : {}),
                updatedAtIso: undoRef.previousUpdatedAtIso ?? cl.updatedAtIso,
              }
            : cl,
        ),
      };
    case 'actor':
      return {
        ...caseRec,
        graphNodes: restoredNodes,
        actors: caseRec.actors.map((act) =>
          act.id === entityId
            ? {
                ...act,
                realName: undoRef.previousEntityTitle ?? undoRef.previousNodeTitle ?? act.realName,
                notes: undoRef.previousEntityBody ?? act.notes,
                kind: undoRef.previousActorKind ?? act.kind,
                ...(undoRef.previousRoleLabel !== undefined
                  ? { roleLabel: undoRef.previousRoleLabel }
                  : {}),
                ...(undoRef.previousPartySide !== undefined
                  ? { partySide: undoRef.previousPartySide }
                  : {}),
                updatedAtIso: undoRef.previousUpdatedAtIso ?? act.updatedAtIso,
              }
            : act,
        ),
      };
    case 'document':
      return {
        ...caseRec,
        graphNodes: restoredNodes,
        documents: caseRec.documents.map((doc) =>
          doc.id === entityId
            ? {
                ...doc,
                title: undoRef.previousEntityTitle ?? undoRef.previousNodeTitle ?? doc.title,
                content: undoRef.previousEntityBody ?? doc.content,
                ...(undoRef.previousTemporalExpression !== undefined
                  ? { temporalExpression: undoRef.previousTemporalExpression }
                  : {}),
                ...(undoRef.previousInvolvedActorIds !== undefined
                  ? { involvedActorIds: [...undoRef.previousInvolvedActorIds] }
                  : {}),
                updatedAtIso: undoRef.previousUpdatedAtIso ?? doc.updatedAtIso,
              }
            : doc,
        ),
      };
    case 'deadline':
      return {
        ...caseRec,
        graphNodes: restoredNodes,
        deadlines: caseRec.deadlines.map((ddl) =>
          ddl.id === entityId
            ? {
                ...ddl,
                title: undoRef.previousEntityTitle ?? undoRef.previousNodeTitle ?? ddl.title,
                category: undoRef.previousDeadlineCategory ?? ddl.category,
                ...(undoRef.previousDueDateYmd !== undefined
                  ? { dueDateYmd: undoRef.previousDueDateYmd }
                  : {}),
                ...(undoRef.previousTemporalExpression !== undefined
                  ? { temporalExpression: undoRef.previousTemporalExpression }
                  : {}),
                ...(undoRef.previousInvolvedActorIds !== undefined
                  ? { involvedActorIds: [...undoRef.previousInvolvedActorIds] }
                  : {}),
              }
            : ddl,
        ),
      };
    case 'agreement':
      return {
        ...caseRec,
        graphNodes: restoredNodes,
        agreements: caseRec.agreements.map((agr) =>
          agr.id === entityId
            ? {
                ...agr,
                title: undoRef.previousEntityTitle ?? undoRef.previousNodeTitle ?? agr.title,
                ...(undoRef.previousAmountYen !== undefined
                  ? { amountYen: undoRef.previousAmountYen }
                  : {}),
                ...(typeof undoRef.previousOccurredAt === 'string'
                  ? { startDateYmd: undoRef.previousOccurredAt }
                  : {}),
                ...(undoRef.previousEndDateYmd !== undefined
                  ? { maturityDateYmd: undoRef.previousEndDateYmd }
                  : {}),
                ...(undoRef.previousTemporalExpression !== undefined
                  ? { temporalExpression: undoRef.previousTemporalExpression }
                  : {}),
                ...(undoRef.previousScheduleType !== undefined
                  ? { scheduleType: undoRef.previousScheduleType }
                  : {}),
                ...(undoRef.previousInvolvedActorIds !== undefined
                  ? { involvedActorIds: [...undoRef.previousInvolvedActorIds] }
                  : {}),
              }
            : agr,
        ),
      };
    case 'transaction':
      return {
        ...caseRec,
        graphNodes: restoredNodes,
        transactions: caseRec.transactions.map((tx) =>
          tx.id === entityId
            ? {
                ...tx,
                memo: undoRef.previousEntityBody ?? tx.memo,
                kind: undoRef.previousTransactionKind ?? tx.kind,
                ...(undoRef.previousAmountYen !== undefined
                  ? { amountYen: undoRef.previousAmountYen }
                  : {}),
                ...(typeof undoRef.previousOccurredAt === 'string'
                  ? { actualDateYmd: undoRef.previousOccurredAt }
                  : {}),
                ...(undoRef.previousTemporalExpression !== undefined
                  ? { temporalExpression: undoRef.previousTemporalExpression }
                  : {}),
                ...(undoRef.previousInvolvedActorIds !== undefined
                  ? { involvedActorIds: [...undoRef.previousInvolvedActorIds] }
                  : {}),
              }
            : tx,
        ),
      };
    default:
      return {
        ...caseRec,
        graphNodes: restoredNodes,
        timelineEvents: caseRec.timelineEvents.map((ev) =>
          ev.id === entityId
            ? {
                ...ev,
                title: undoRef.previousEntityTitle ?? undoRef.previousNodeTitle ?? ev.title,
                description:
                  undoRef.previousEntityBody ?? undoRef.previousNodeSummary ?? ev.description,
                ...(undoRef.previousOccurredAt !== undefined
                  ? { occurredAt: undoRef.previousOccurredAt }
                  : {}),
                ...(undoRef.previousEndDateYmd !== undefined
                  ? { endDateYmd: undoRef.previousEndDateYmd }
                  : {}),
                ...(undoRef.previousTemporalExpression !== undefined
                  ? { temporalExpression: undoRef.previousTemporalExpression }
                  : {}),
                ...(undoRef.previousPartySide !== undefined
                  ? { partySide: undoRef.previousPartySide }
                  : {}),
                ...(undoRef.previousInvolvedActorIds !== undefined
                  ? { involvedActorIds: [...undoRef.previousInvolvedActorIds] }
                  : {}),
              }
            : ev,
        ),
      };
  }
}

function updateProposalInThread(
  thread: readonly AiConsultantThreadMessage[] | undefined,
  messageId: string,
  proposalId: string,
  status: AiConsultantProposalStatus,
  undoRef?: AiConsultantAppliedUndoRef,
  appliedAtIso?: string,
): readonly AiConsultantThreadMessage[] {
  return (thread ?? []).map((msg) => {
    if (msg.id !== messageId || !msg.proposals) return msg;
    return {
      ...msg,
      proposals: msg.proposals.map((rec) =>
        rec.proposal.proposalId === proposalId
          ? {
              ...rec,
              status,
              ...(appliedAtIso !== undefined ? { appliedAtIso } : {}),
              ...(undoRef !== undefined ? { undoRef } : {}),
            }
          : rec,
      ),
    };
  });
}

function updateProposalInCaseSessions(
  caseRec: CaseRecord,
  messageId: string,
  proposalId: string,
  status: AiConsultantProposalStatus,
  undoRef?: AiConsultantAppliedUndoRef,
  appliedAtIso?: string,
): Pick<CaseRecord, 'aiConsultantSessions' | 'activeAiConsultantSessionId' | 'aiConsultantThread'> {
  const nextThread = updateProposalInThread(
    caseRec.aiConsultantThread,
    messageId,
    proposalId,
    status,
    undoRef,
    appliedAtIso,
  );
  if (!caseRec.aiConsultantSessions || caseRec.aiConsultantSessions.length === 0) {
    return { aiConsultantThread: nextThread };
  }
  const nextSessions = caseRec.aiConsultantSessions.map((session) => ({
    ...session,
    messages: updateProposalInThread(
      session.messages,
      messageId,
      proposalId,
      status,
      undoRef,
      appliedAtIso,
    ),
  }));
  const activeId = caseRec.activeAiConsultantSessionId ?? nextSessions[0].sessionId;
  const activeMsgs = nextSessions.find((s) => s.sessionId === activeId)?.messages ?? nextThread;
  return {
    aiConsultantSessions: nextSessions,
    activeAiConsultantSessionId: activeId,
    aiConsultantThread: activeMsgs,
  };
}

function findMessageAcrossCase(
  caseRec: CaseRecord | undefined,
  messageId: string,
): AiConsultantThreadMessage | undefined {
  if (!caseRec) return undefined;
  if (caseRec.aiConsultantSessions) {
    for (const session of caseRec.aiConsultantSessions) {
      const hit = session.messages.find((m) => m.id === messageId);
      if (hit) return hit;
    }
  }
  return (caseRec.aiConsultantThread ?? []).find((m) => m.id === messageId);
}

export function useAiLegalSlice(deps: AiLegalSliceDeps): AiLegalSliceResult {
  const { bridge, ui, sync } = deps;
  const { runTrackedTask } = ui;
  const { activeCase, runtime, casesRef, globalDataRef, isOnline } = bridge;
  const { commitGlobalData, commitActiveCase } = sync;

  const approvedCloudProfileIdsRef = useRef<Set<string>>(new Set());
  const activeAiAbortControllerRef = useRef<AbortController | null>(null);
  const [isAiRequestRunning, setIsAiRequestRunning] = useState(false);
  const [aiRequestStartedAtMs, setAiRequestStartedAtMs] = useState<number | null>(null);
  const [liveToolActivities, setLiveToolActivities] = useState<
    readonly AiConsultantLiveToolActivity[]
  >([]);
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  const cancelActiveAiRequest = useCallback(() => {
    const ctrl = activeAiAbortControllerRef.current;
    if (ctrl) {
      ctrl.abort();
      activeAiAbortControllerRef.current = null;
    }
    setIsAiRequestRunning(false);
    setAiRequestStartedAtMs(null);
    setLiveToolActivities([]);
  }, []);

  // Bind live O-04 AiAndLegalContextPort into VaultOrchestratorRuntime
  useEffect(() => {
    runtime.bindContextPorts({
      aiLegal: {
        isVaultUnlocked: () => bridge.isUnlocked,
        getCaseSnapshot: (caseId: string) => {
          const target = casesRef.current.find((c) => c.id === caseId);
          if (!target) return null;
          return {
            caseId: target.id,
            disputeType: target.disputeType,
            existingEvidenceCategories: target.evidences
              .filter((e) => !e.softDeleted)
              .map((e) => e.category),
            existingEntityIds: new Set([
              ...target.evidences.map((e) => e.id),
              ...target.documents.map((d) => d.id),
              ...target.timelineEvents.map((e) => e.id),
              ...target.messages.map((m) => m.id),
              ...target.transactions.map((t) => t.id),
              ...target.agreements.map((a) => a.id),
              ...target.lawRefs.map((l) => l.snapshot.lawRefId),
            ]),
            pseudonymRules: [
              ...globalDataRef.current.pseudonymRules.map(toD19Rule),
              ...target.pseudonymRules.map(toD19Rule),
            ],
            documentsById: Object.fromEntries(target.documents.map((d) => [d.id, d.content])),
          };
        },
        getAiProfile: (profileId?: string) => {
          const profiles = globalDataRef.current.aiProfiles;
          const targetId = profileId ?? globalDataRef.current.activeAiProfileId;
          const found = profiles.find((p) => p.id === targetId) ?? null;
          return found ? toCanonicalByoAiProfile(found) : null;
        },
        isExternalAiSendApproved: (profileId: string) =>
          approvedCloudProfileIdsRef.current.has(profileId),
        isOnline: () => isOnlineRef.current,
      },
    });
  }, [runtime, bridge.isUnlocked, casesRef, globalDataRef]);

  const saveLawRecord = useCallback(
    async (
      scope: DataScope,
      snapshot: LawArticleSnapshot,
      userMemo: string,
      linkedRefs: string[] = [],
    ) => {
      const record: SavedLawRecord = {
        snapshot,
        scope,
        caseId: scope === 'case' ? activeCase?.id : undefined,
        userMemo,
        linkedRefs,
        savedAtIso: new Date().toISOString(),
      };
      if (scope === 'global') {
        await commitGlobalData(
          (g) => ({ ...g, lawBookmarks: [...g.lawBookmarks, record] }),
          `${snapshot.lawRefId} を共通法令へ保存中`,
        );
      } else {
        await commitActiveCase(
          (c) => ({ ...c, lawRefs: [...c.lawRefs, record] }),
          `${snapshot.lawRefId} を事案法令へ保存中`,
        );
      }
    },
    [activeCase?.id, commitGlobalData, commitActiveCase],
  );

  const updateLawExplanation = useCallback(
    async (scope: DataScope, lawRefId: string, explanation: string) => {
      if (scope === 'global') {
        await commitGlobalData((g) => ({
          ...g,
          lawBookmarks: g.lawBookmarks.map((l) =>
            l.snapshot.lawRefId === lawRefId ? { ...l, aiExplanation: explanation } : l,
          ),
        }));
      } else {
        await commitActiveCase((c) => ({
          ...c,
          lawRefs: c.lawRefs.map((l) =>
            l.snapshot.lawRefId === lawRefId ? { ...l, aiExplanation: explanation } : l,
          ),
        }));
      }
    },
    [commitGlobalData, commitActiveCase],
  );

  const upsertAiProfile = useCallback(
    async (profile: RegisteredAiProfile) => {
      await commitGlobalData((g) => {
        const exists = g.aiProfiles.some((p) => p.id === profile.id);
        return {
          ...g,
          aiProfiles: exists
            ? g.aiProfiles.map((p) => (p.id === profile.id ? profile : p))
            : [...g.aiProfiles, profile],
          activeAiProfileId: profile.id,
        };
      }, 'BYO-AI設定をE2EE金庫内へ保存中');
    },
    [commitGlobalData],
  );

  const deleteAiProfile = useCallback(
    async (profileId: string) => {
      await commitGlobalData((g) => {
        const remaining = g.aiProfiles.filter((p) => p.id !== profileId);
        return {
          ...g,
          aiProfiles: remaining.length > 0 ? remaining : [...DEFAULT_AI_PROFILES],
          activeAiProfileId:
            g.activeAiProfileId === profileId ? 'ai-browser-rules' : g.activeAiProfileId,
        };
      });
    },
    [commitGlobalData],
  );

  const setActiveAiProfile = useCallback(
    async (profileId: string) => {
      await commitGlobalData((g) => ({ ...g, activeAiProfileId: profileId }));
    },
    [commitGlobalData],
  );

  const testAiProfileConnection = useCallback(
    async (
      profile: RegisteredAiProfile,
      options?: { readonly probeTools?: boolean },
    ): Promise<CommonResult<ByoAiConnectionTestReport>> => {
      const canonical = toCanonicalByoAiProfile(profile);
      if (!canonical) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'ブラウザ内ルール監査エンジンは外部通信を行わないため接続テスト不要です。',
          },
        };
      }
      const protocol: 'https:' | 'http:' =
        typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'https:' : 'http:';
      const controller = new AbortController();
      activeAiAbortControllerRef.current = controller;
      setIsAiRequestRunning(true);
      setAiRequestStartedAtMs(Date.now());
      try {
        return await runTrackedTask('AI接続診断を実行中', () =>
          runtime.o04AiLegal.testByoAiProfileConnection({
            profile: canonical,
            currentPageProtocol: protocol,
            probeTools: options?.probeTools ?? true,
            signal: controller.signal,
          }),
        );
      } finally {
        if (activeAiAbortControllerRef.current === controller) {
          activeAiAbortControllerRef.current = null;
        }
        setIsAiRequestRunning(false);
        setAiRequestStartedAtMs(null);
      }
    },
    [runtime, runTrackedTask],
  );

  const searchEgovLawKeyword = useCallback(
    async (
      keyword: string,
      limit = 20,
    ): Promise<
      CommonResult<{
        readonly hits: readonly EgovKeywordSearchHit[];
        readonly fromOfflineCache: boolean;
      }>
    > => {
      return runTrackedTask('e-Gov法令本文を検索中', () =>
        runtime.o04AiLegal.searchEgovLawKeyword(keyword, { limit }),
      );
    },
    [runtime, runTrackedTask],
  );

  const fetchEgovLawDocument = useCallback(
    async (
      lawId: string,
      options?: { readonly forceRefresh?: boolean },
    ): Promise<
      CommonResult<{
        readonly document: NormalizedLawDocument;
        readonly fromOfflineCache: boolean;
        readonly cachedAtIso?: string;
        readonly isStale?: boolean;
      }>
    > => {
      return runTrackedTask('e-Gov法令全文を取得中', () =>
        runtime.o04AiLegal.fetchEgovLawDocument(lawId, options),
      );
    },
    [runtime, runTrackedTask],
  );

  const listEgovCacheEntries = useCallback(
    async (kind?: EgovCacheEntryKind): Promise<CommonResult<readonly EgovCacheEntryRecord[]>> => {
      return runtime.o04AiLegal.listEgovCacheEntries(kind);
    },
    [runtime],
  );

  const deleteEgovCacheEntry = useCallback(
    async (cacheKey: string): Promise<CommonResult<void>> => {
      return runtime.o04AiLegal.deleteEgovCacheEntry(cacheKey);
    },
    [runtime],
  );

  const clearEgovCache = useCallback(async (): Promise<CommonResult<void>> => {
    return runtime.o04AiLegal.clearEgovCache();
  }, [runtime]);

  const runAiConsultantTurn = useCallback(
    async (params: RunAiConsultantTurnParams): Promise<CommonResult<AiConsultantTurnOutcome>> => {
      const currentCase = casesRef.current.find((c) => c.id === (activeCase?.id ?? ''));
      if (!currentCase) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: '事案が選択されていません。' },
        };
      }
      const targetProfileId = params.profileId ?? globalDataRef.current.activeAiProfileId;
      const targetProfile = globalDataRef.current.aiProfiles.find((p) => p.id === targetProfileId);
      if (!targetProfile || targetProfile.kind === 'browser-local-rules') {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message:
              '対話型AI相談にはローカルLLM（Ollama / LM Studio等）またはご自身のクラウドAIプロファイルを選択してください。',
          },
        };
      }

      const wasApproved = approvedCloudProfileIdsRef.current.has(targetProfileId);
      if (params.cloudSendApproved) {
        approvedCloudProfileIdsRef.current.add(targetProfileId);
      }

      const startIso = new Date().toISOString();
      const ts = Date.now().toString(36);
      const userMessageId = `aimsg_u_${ts}`;
      const ensured = ensureAiConsultantSessions(currentCase, startIso);
      const activeSession = ensured.sessions.find((s) => s.sessionId === ensured.activeSessionId);
      const priorMessages = (activeSession?.messages ?? []).filter(
        (m) => m.deliveryStatus !== 'failed',
      );
      const maxHistory = Math.min(50, Math.max(4, targetProfile.contextWindowMessages ?? 20));
      const history: readonly AiConsultantHistoryMessage[] = priorMessages
        .slice(-maxHistory)
        .map((m) => ({
          role: m.role,
          content: m.content,
          createdAtIso: m.createdAtIso,
        }));
      const lengthRes = aiConsultantToolEngine.evaluateSessionLengthStatus(
        priorMessages.map((m) => ({
          content: m.content,
          ...(m.deliveryStatus ? { deliveryStatus: m.deliveryStatus } : {}),
        })),
      );
      const sessionLengthState = lengthRes.ok ? lengthRes.value.state : 'normal';

      // Commit pending user message immediately BEFORE calling LLM
      await commitActiveCase((c) =>
        appendPendingUserMessageToSession(c, userMessageId, params.userMessage, startIso),
      );

      const controller = new AbortController();
      activeAiAbortControllerRef.current = controller;
      setIsAiRequestRunning(true);
      setAiRequestStartedAtMs(Date.now());
      setLiveToolActivities([]);

      try {
        const selectedNode = params.selectedNodeId
          ? currentCase.graphNodes.find((n) => n.id === params.selectedNodeId)
          : undefined;
        const selectedNodeSummary = selectedNode
          ? `${selectedNode.type} ${selectedNode.refId}: ${selectedNode.label}`
          : undefined;

        const outcomeRes = await runTrackedTask('AI相談ツールを実行中', () =>
          runtime.o04AiLegal.runAiConsultantTurn({
            caseId: currentCase.id,
            userMessage: params.userMessage,
            conversationHistory: history,
            profileId: targetProfileId,
            ...(params.presetId ? { presetId: params.presetId } : {}),
            ...(selectedNodeSummary ? { selectedNodeSummary } : {}),
            ...(params.pseudonymizeBeforeSend !== undefined
              ? { pseudonymizeBeforeSend: params.pseudonymizeBeforeSend }
              : {}),
            ...(params.forceJsonFallback ? { forceJsonFallback: true } : {}),
            ...(activeSession?.handoffSummary
              ? { handoffSummary: activeSession.handoffSummary }
              : {}),
            ...(activeSession?.verifiedLawContexts && activeSession.verifiedLawContexts.length > 0
              ? { verifiedLawContexts: activeSession.verifiedLawContexts }
              : {}),
            sessionLengthState,
            caseReadSnapshot: buildCaseReadSnapshot(currentCase),
            onToolActivity: (activity) => {
              setLiveToolActivities((prev) => {
                const existingIdx = prev.findIndex((item) => item.callId === activity.callId);
                if (existingIdx >= 0) {
                  const next = [...prev];
                  next[existingIdx] = activity;
                  return next;
                }
                return [...prev, activity];
              });
            },
            signal: controller.signal,
          }),
        );
        if (!outcomeRes.ok) {
          const failIso = new Date().toISOString();
          await commitActiveCase((c) =>
            resolveAiConsultantTurnInSession(
              c,
              userMessageId,
              { ok: false, errorMessage: outcomeRes.error.message },
              failIso,
            ),
          );
          return outcomeRes;
        }

        const outcome = outcomeRes.value;
        const doneIso = new Date().toISOString();

        await commitActiveCase((c) => {
          let workingCase = c;
          const autoCandidates = outcome.pendingProposals.filter((p) =>
            shouldAutoApplyProposal(p, Boolean(params.autoApplyProposals)),
          );
          const appliedMap = new Map<string, AiConsultantProposalRecord>();
          if (autoCandidates.length > 0) {
            const batch = applyProposalsBatchToCaseRecord(
              workingCase,
              autoCandidates,
              doneIso,
              `${ts}`,
            );
            if (batch.ok) {
              workingCase = batch.value.nextCase;
              for (const rec of batch.value.appliedRecords) {
                appliedMap.set(rec.proposal.proposalId, rec);
              }
            }
          }
          const proposalRecords: AiConsultantProposalRecord[] = outcome.pendingProposals.map(
            (proposal) => appliedMap.get(proposal.proposalId) ?? { proposal, status: 'pending' },
          );

          const assistantMsg: AiConsultantThreadMessage = {
            id: `aimsg_a_${ts}`,
            role: 'assistant',
            content: outcome.assistantText,
            createdAtIso: doneIso,
            deliveryStatus: 'sent',
            toolTrace: outcome.toolTrace,
            proposals: proposalRecords,
            egovVerifiedLawIds: outcome.egovVerifiedLawIds,
            residualPiiWarningCount: outcome.residualPiiWarnings.length,
            pseudonymized: outcome.pseudonymized,
          };

          return resolveAiConsultantTurnInSession(
            workingCase,
            userMessageId,
            {
              ok: true,
              assistantMessage: assistantMsg,
              ...(outcome.verifiedLawContexts
                ? { verifiedLawContexts: outcome.verifiedLawContexts }
                : {}),
            },
            doneIso,
          );
        }, 'AI相談履歴をE2EE金庫へ保存中');

        return outcomeRes;
      } finally {
        if (activeAiAbortControllerRef.current === controller) {
          activeAiAbortControllerRef.current = null;
        }
        setIsAiRequestRunning(false);
        setAiRequestStartedAtMs(null);
        setLiveToolActivities([]);
        if (!wasApproved) {
          approvedCloudProfileIdsRef.current.delete(targetProfileId);
        }
      }
    },
    [activeCase?.id, casesRef, globalDataRef, runtime, runTrackedTask, commitActiveCase],
  );

  const retryFailedAiConsultantMessage = useCallback(
    async (
      failedMessageId: string,
      options?: Omit<RunAiConsultantTurnParams, 'userMessage'>,
    ): Promise<CommonResult<AiConsultantTurnOutcome>> => {
      const currentCase = casesRef.current.find((c) => c.id === (activeCase?.id ?? ''));
      const failedMsg = findMessageAcrossCase(currentCase, failedMessageId);
      if (!currentCase || !failedMsg) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: '再送信対象のメッセージが見つかりません。' },
        };
      }
      const text = failedMsg.content;
      await commitActiveCase((c) => {
        const ensured = ensureAiConsultantSessions(c, new Date().toISOString());
        const nextSessions = ensured.sessions.map((s) => ({
          ...s,
          messages: s.messages.filter((m) => m.id !== failedMessageId),
        }));
        const activeMsgs =
          nextSessions.find((s) => s.sessionId === ensured.activeSessionId)?.messages ?? [];
        return {
          ...c,
          aiConsultantSessions: nextSessions,
          activeAiConsultantSessionId: ensured.activeSessionId,
          aiConsultantThread: activeMsgs,
        };
      });
      return runAiConsultantTurn({ ...options, userMessage: text });
    },
    [activeCase?.id, casesRef, commitActiveCase, runAiConsultantTurn],
  );

  const startNewAiConsultantSession = useCallback(
    async (title?: string): Promise<string> => {
      const nowIso = new Date().toISOString();
      const newSessionId = `sess_${Date.now().toString(36)}`;
      await commitActiveCase(
        (c) => archiveAndCreateNewAiSession(c, newSessionId, nowIso, title ? { title } : undefined),
        '新しいAI相談セッションを開始中',
      );
      return newSessionId;
    },
    [commitActiveCase],
  );

  const switchAiConsultantSession = useCallback(
    async (sessionId: string) => {
      await commitActiveCase((c) => switchActiveAiSession(c, sessionId));
    },
    [commitActiveCase],
  );

  const deleteAiConsultantSessionById = useCallback(
    async (sessionId: string) => {
      const nowIso = new Date().toISOString();
      const fallbackId = `sess_${Date.now().toString(36)}`;
      await commitActiveCase(
        (c) => deleteAiConsultantSession(c, sessionId, fallbackId, nowIso),
        'AI相談セッションを削除中',
      );
    },
    [commitActiveCase],
  );

  const compactActiveAiConsultantSession = useCallback(
    async (options?: {
      readonly profileId?: string;
      readonly pseudonymizeBeforeSend?: boolean;
      readonly cloudSendApproved?: boolean;
    }): Promise<CommonResult<CompactAiConsultantSessionOutcome>> => {
      const currentCase = casesRef.current.find((c) => c.id === (activeCase?.id ?? ''));
      if (!currentCase) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: '事案が選択されていません。' },
        };
      }
      const nowIso = new Date().toISOString();
      const ensured = ensureAiConsultantSessions(currentCase, nowIso);
      const activeSession = ensured.sessions.find((s) => s.sessionId === ensured.activeSessionId);
      if (!activeSession) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: 'アクティブな相談セッションがありません。' },
        };
      }
      const targetProfileId = options?.profileId ?? globalDataRef.current.activeAiProfileId;
      const targetProfile = globalDataRef.current.aiProfiles.find((p) => p.id === targetProfileId);
      const useProfileId =
        targetProfile && targetProfile.kind !== 'browser-local-rules' ? targetProfileId : undefined;
      const wasApproved = useProfileId
        ? approvedCloudProfileIdsRef.current.has(useProfileId)
        : false;
      if (useProfileId && options?.cloudSendApproved) {
        approvedCloudProfileIdsRef.current.add(useProfileId);
      }

      const controller = new AbortController();
      activeAiAbortControllerRef.current = controller;
      setIsAiRequestRunning(true);
      setAiRequestStartedAtMs(Date.now());

      try {
        const res = await runTrackedTask('AI相談を引き継ぎ要約（Compaction）中', () =>
          runtime.o04AiLegal.compactAiConsultantSession({
            caseId: currentCase.id,
            sessionTitle: activeSession.title,
            messages: activeSession.messages.map(toLogMessageInput),
            ...(activeSession.handoffSummary
              ? { previousHandoffSummary: activeSession.handoffSummary }
              : {}),
            ...(useProfileId ? { profileId: useProfileId } : {}),
            ...(options?.pseudonymizeBeforeSend !== undefined
              ? { pseudonymizeBeforeSend: options.pseudonymizeBeforeSend }
              : {}),
            signal: controller.signal,
          }),
        );
        if (!res.ok) return res;

        const doneIso = new Date().toISOString();
        const newSessionId = `sess_${Date.now().toString(36)}`;
        await commitActiveCase(
          (c) =>
            archiveAndCreateNewAiSession(c, newSessionId, doneIso, {
              title: `${activeSession.title}（続）`,
              handoffSummary: res.value.summary,
              compactedFromSessionId: activeSession.sessionId,
              ...(targetProfile ? { profileLabel: targetProfile.label } : {}),
            }),
          '引き継ぎ要約を保存して新規セッションを作成中',
        );
        return res;
      } finally {
        if (activeAiAbortControllerRef.current === controller) {
          activeAiAbortControllerRef.current = null;
        }
        setIsAiRequestRunning(false);
        setAiRequestStartedAtMs(null);
        if (useProfileId && !wasApproved) {
          approvedCloudProfileIdsRef.current.delete(useProfileId);
        }
      }
    },
    [activeCase?.id, casesRef, globalDataRef, runtime, runTrackedTask, commitActiveCase],
  );

  const formatAiSessionLogsMarkdown = useCallback(
    (sessionId: string, displayMode: NameDisplayMode): CommonResult<string> => {
      const currentCase = casesRef.current.find((c) => c.id === (activeCase?.id ?? ''));
      if (!currentCase) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: '事案が選択されていません。' },
        };
      }
      const ensured = ensureAiConsultantSessions(currentCase, new Date().toISOString());
      const target = ensured.sessions.find((s) => s.sessionId === sessionId);
      if (!target) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: '対象の相談セッションが見つかりません。' },
        };
      }
      const mdRes = aiConsultantToolEngine.formatSessionLogsAsMarkdown({
        caseTitle: currentCase.title,
        session: toSessionSummaryInput(target),
        displayMode,
      });
      if (!mdRes.ok || displayMode === 'real-name') {
        return mdRes;
      }
      const rules = [
        ...globalDataRef.current.pseudonymRules.map(toD19Rule),
        ...currentCase.pseudonymRules.map(toD19Rule),
      ];
      const masked = pseudonymMappingEngine.applyPseudonyms(mdRes.value, rules);
      return masked.ok ? { ok: true, value: masked.value.outputText } : mdRes;
    },
    [activeCase?.id, casesRef, globalDataRef],
  );

  const clearAiConsultantThread = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const newSessionId = `sess_${Date.now().toString(36)}`;
    await commitActiveCase(
      (c) => archiveAndCreateNewAiSession(c, newSessionId, nowIso),
      '現在の相談をアーカイブして新規セッションを開始中',
    );
  }, [commitActiveCase]);

  const applyAiProposal = useCallback(
    async (messageId: string, proposalId: string): Promise<Result<AiConsultantAppliedUndoRef>> => {
      const currentCase = casesRef.current.find((c) => c.id === (activeCase?.id ?? ''));
      if (!currentCase) {
        return toStoreResult({
          ok: false,
          error: { code: 'NOT_FOUND', message: '事案が選択されていません。' },
        });
      }
      const msg = findMessageAcrossCase(currentCase, messageId);
      const rec = msg?.proposals?.find((p) => p.proposal.proposalId === proposalId);
      if (rec?.status !== 'pending') {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '適用可能な未承認提案が見つかりません。' },
        };
      }
      const buildAppliedTempMaps = (
        proposals: readonly AiConsultantProposalRecord[] | undefined,
      ): {
        readonly tempNodeIdMap: Record<string, string>;
        readonly tempActorIdMap: Record<string, string>;
      } => {
        const tempNodeIdMap: Record<string, string> = {};
        const tempActorIdMap: Record<string, string> = {};
        for (const p of proposals ?? []) {
          if (p.status !== 'applied' || !p.undoRef) continue;
          const undo = p.undoRef as AiConsultantLegacyGraphUndoRef;
          const tid =
            undo.resolvedTempId ??
            (p.proposal.payload.kind === 'create-node' ||
            p.proposal.payload.kind === 'create-law-node'
              ? p.proposal.payload.tempId
              : undefined);
          if (!tid) continue;
          if (undo.createdNodeId) {
            tempNodeIdMap[tid] = undo.createdNodeId;
          }
          if (
            p.proposal.payload.kind === 'create-node' &&
            p.proposal.payload.nodeKind === 'actor' &&
            undo.createdEntityId
          ) {
            tempActorIdMap[tid] = undo.createdEntityId;
          }
        }
        return { tempNodeIdMap, tempActorIdMap };
      };
      const nowIso = new Date().toISOString();
      const seqTag = Date.now().toString(36);
      const outerMaps = buildAppliedTempMaps(msg?.proposals);
      const applied = applyProposalToCaseRecord(
        currentCase,
        rec.proposal,
        nowIso,
        seqTag,
        outerMaps.tempNodeIdMap,
        outerMaps.tempActorIdMap,
      );
      if (!applied.ok) return applied;

      await commitActiveCase((c) => {
        const innerMsg = findMessageAcrossCase(c, messageId);
        const innerMaps = buildAppliedTempMaps(innerMsg?.proposals);
        const innerApplied = applyProposalToCaseRecord(
          c,
          rec.proposal,
          nowIso,
          seqTag,
          innerMaps.tempNodeIdMap,
          innerMaps.tempActorIdMap,
        );
        if (!innerApplied.ok) return c;
        return {
          ...innerApplied.value.nextCase,
          ...updateProposalInCaseSessions(
            innerApplied.value.nextCase,
            messageId,
            proposalId,
            'applied',
            innerApplied.value.undoRef,
            nowIso,
          ),
        };
      }, 'AI提案をキャンバスへ反映中');

      return { ok: true, value: applied.value.undoRef };
    },
    [activeCase?.id, casesRef, commitActiveCase],
  );

  const applyAiProposalsBatch = useCallback(
    async (messageId: string, proposalIds: readonly string[]): Promise<Result<number>> => {
      if (proposalIds.length === 0) return { ok: true, value: 0 };
      const nowIso = new Date().toISOString();
      const baseTag = Date.now().toString(36);
      let appliedCount = 0;

      await commitActiveCase((c) => {
        const msg = findMessageAcrossCase(c, messageId);
        if (!msg?.proposals) return c;
        const allowedIds = new Set(filterBatchApplicableProposalIds(msg.proposals, proposalIds));
        if (allowedIds.size === 0) return c;
        const targetProposals = msg.proposals
          .filter(
            (rec) =>
              rec.status === 'pending' &&
              rec.proposal.safetyTier === 'standard-graph' &&
              allowedIds.has(rec.proposal.proposalId),
          )
          .map((rec) => rec.proposal);
        const batch = applyProposalsBatchToCaseRecord(c, targetProposals, nowIso, baseTag);
        if (!batch.ok) return c;
        appliedCount = batch.value.appliedCount;
        let working = batch.value.nextCase;
        for (const rec of batch.value.appliedRecords) {
          working = {
            ...working,
            ...updateProposalInCaseSessions(
              working,
              messageId,
              rec.proposal.proposalId,
              'applied',
              rec.undoRef,
              nowIso,
            ),
          };
        }
        return working;
      }, `AI提案 ${proposalIds.length} 件を一括反映中`);

      return { ok: true, value: appliedCount };
    },
    [commitActiveCase],
  );

  const rejectAiProposalsBatch = useCallback(
    async (messageId: string, proposalIds: readonly string[]) => {
      if (proposalIds.length === 0) return;
      await commitActiveCase((c) => {
        let working = c;
        for (const pid of proposalIds) {
          working = {
            ...working,
            ...updateProposalInCaseSessions(working, messageId, pid, 'rejected'),
          };
        }
        return working;
      }, `AI提案 ${proposalIds.length} 件を一括却下中`);
    },
    [commitActiveCase],
  );

  const applyAllPendingStandardAiProposals = useCallback(async (): Promise<
    Result<{ readonly appliedCount: number; readonly skippedCount: number }>
  > => {
    const nowIso = new Date().toISOString();
    const baseTag = Date.now().toString(36);
    let appliedCount = 0;
    let skippedCount = 0;

    await commitActiveCase((c) => {
      const { sessions, activeSessionId } = ensureAiConsultantSessions(c, nowIso);
      const activeSession = sessions.find((s) => s.sessionId === activeSessionId);
      const msgs = activeSession?.messages ?? c.aiConsultantThread ?? [];
      let working = c;
      for (const msg of msgs) {
        const pendingStandard = (msg.proposals ?? []).filter(
          (r) => r.status === 'pending' && r.proposal.safetyTier === 'standard-graph',
        );
        const nonStandardPending = (msg.proposals ?? []).filter(
          (r) => r.status === 'pending' && r.proposal.safetyTier !== 'standard-graph',
        );
        skippedCount += nonStandardPending.length;
        if (pendingStandard.length === 0) continue;
        const batch = applyProposalsBatchToCaseRecord(
          working,
          pendingStandard.map((r) => r.proposal),
          nowIso,
          `${baseTag}_${msg.id}`,
        );
        if (!batch.ok) continue;
        appliedCount += batch.value.appliedCount;
        working = batch.value.nextCase;
        for (const rec of batch.value.appliedRecords) {
          working = {
            ...working,
            ...updateProposalInCaseSessions(
              working,
              msg.id,
              rec.proposal.proposalId,
              'applied',
              rec.undoRef,
              nowIso,
            ),
          };
        }
      }
      return working;
    }, '未確認AI提案（通常）を一括反映中');

    return { ok: true, value: { appliedCount, skippedCount } };
  }, [commitActiveCase]);

  const rejectAllPendingAiProposals = useCallback(async (): Promise<number> => {
    const nowIso = new Date().toISOString();
    let rejectedCount = 0;
    await commitActiveCase((c) => {
      const { sessions, activeSessionId } = ensureAiConsultantSessions(c, nowIso);
      const activeSession = sessions.find((s) => s.sessionId === activeSessionId);
      const msgs = activeSession?.messages ?? c.aiConsultantThread ?? [];
      let working = c;
      for (const msg of msgs) {
        for (const rec of msg.proposals ?? []) {
          if (rec.status !== 'pending') continue;
          rejectedCount += 1;
          working = {
            ...working,
            ...updateProposalInCaseSessions(working, msg.id, rec.proposal.proposalId, 'rejected'),
          };
        }
      }
      return working;
    }, '未確認AI提案を一括却下中');
    return rejectedCount;
  }, [commitActiveCase]);

  const undoAiProposalsBatch = useCallback(
    async (messageId: string, proposalIds: readonly string[]): Promise<Result<number>> => {
      if (proposalIds.length === 0) return { ok: true, value: 0 };
      const nowIso = new Date().toISOString();
      const idSet = new Set(proposalIds);
      let undoneCount = 0;
      await commitActiveCase((c) => {
        const msg = findMessageAcrossCase(c, messageId);
        if (!msg?.proposals) return c;
        const targets = msg.proposals.filter(
          (r) => r.status === 'applied' && r.undoRef && idSet.has(r.proposal.proposalId),
        );
        if (targets.length === 0) return c;
        const undone = undoProposalsBatchOnCaseRecord(c, targets, nowIso);
        if (!undone.ok) return c;
        undoneCount = undone.value.undoneCount;
        let working = undone.value.nextCase;
        for (const rec of targets) {
          working = {
            ...working,
            ...updateProposalInCaseSessions(working, messageId, rec.proposal.proposalId, 'undone'),
          };
        }
        return working;
      }, `AI提案 ${proposalIds.length} 件を一括取消中`);
      return { ok: true, value: undoneCount };
    },
    [commitActiveCase],
  );

  const rejectAiProposal = useCallback(
    async (messageId: string, proposalId: string) => {
      await commitActiveCase((c) => ({
        ...c,
        ...updateProposalInCaseSessions(c, messageId, proposalId, 'rejected'),
      }));
    },
    [commitActiveCase],
  );

  const undoAiProposal = useCallback(
    async (messageId: string, proposalId: string): Promise<Result<true>> => {
      const currentCase = casesRef.current.find((c) => c.id === (activeCase?.id ?? ''));
      const msg = findMessageAcrossCase(currentCase, messageId);
      const rec = msg?.proposals?.find((p) => p.proposal.proposalId === proposalId);
      if (rec?.status !== 'applied' || !rec.undoRef) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '取り消し対象の反映履歴が見つかりません。' },
        };
      }
      const undoRef = rec.undoRef;
      await commitActiveCase((c) => {
        const reverted = undoProposalOnCaseRecord(c, undoRef);
        return {
          ...reverted,
          ...updateProposalInCaseSessions(reverted, messageId, proposalId, 'undone'),
        };
      }, 'AI提案の反映を取り消し中');
      return { ok: true, value: true };
    },
    [activeCase?.id, casesRef, commitActiveCase],
  );

  return {
    saveLawRecord,
    updateLawExplanation,
    upsertAiProfile,
    deleteAiProfile,
    setActiveAiProfile,
    testAiProfileConnection,
    searchEgovLawKeyword,
    fetchEgovLawDocument,
    listEgovCacheEntries,
    deleteEgovCacheEntry,
    clearEgovCache,
    runAiConsultantTurn,
    clearAiConsultantThread,
    startNewAiConsultantSession,
    switchAiConsultantSession,
    deleteAiConsultantSessionById,
    compactActiveAiConsultantSession,
    retryFailedAiConsultantMessage,
    formatAiSessionLogsMarkdown,
    applyAiProposal,
    applyAiProposalsBatch,
    rejectAiProposalsBatch,
    applyAllPendingStandardAiProposals,
    rejectAllPendingAiProposals,
    undoAiProposalsBatch,
    rejectAiProposal,
    undoAiProposal,
    isAiRequestRunning,
    aiRequestStartedAtMs,
    liveToolActivities,
    cancelActiveAiRequest,
  };
}
