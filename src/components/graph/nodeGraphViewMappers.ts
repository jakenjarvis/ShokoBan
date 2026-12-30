import type { TemporalExpression } from '../../domain/common/contracts';
import {
  type CatalogOption,
  GRAPH_NODE_KIND_CATALOG,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { GraphEdge, GraphNode } from '../../domain/contracts';
import type {
  ActorPerspectiveCardItem,
  ClaimMatrixItemInput,
  DeadlineUrgency,
  PerspectiveGraphEdgeInput,
  PerspectiveGraphNodeInput,
  TimelineZoomGranularity,
} from '../../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import type { ActorRecord, CaseRecord, GlobalVaultPayload } from '../../store/contracts';
import type {
  CanvasNodeCardModel,
  NodeCardActorBadge,
} from '../pure/canvasNodeCardAndOnNodeMenu.contract';

export const TIMELINE_GRANULARITY_CATALOG: readonly CatalogOption<TimelineZoomGranularity>[] = [
  { value: 'year', label: '年' },
  { value: 'month', label: '月' },
  { value: 'day', label: '日' },
  { value: 'detail', label: '詳細' },
] as const;

export const NODE_KIND_LABEL_BY_KIND: Readonly<Record<GraphNode['type'], string>> =
  Object.fromEntries(GRAPH_NODE_KIND_CATALOG.map((opt) => [opt.value, opt.label])) as Record<
    GraphNode['type'],
    string
  >;

const ACTOR_KIND_LABELS: Readonly<Record<ActorRecord['kind'], string>> = {
  unset: '未分類',
  person: '個人',
  organization: '法人・団体',
  department: '部署・店舗',
  'public-agency': '官公庁・裁判所',
  professional: '専門家',
  'account-anonymous': 'アカウント・匿名',
  other: 'その他',
};

const STRICT_YMD = /^\d{4}-\d{2}-\d{2}$/;

function toHalfWidthAndTrim(raw: string): string {
  const half = raw
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[／]/g, '/')
    .replace(/[－ー―]/g, '-')
    .replace(/[．]/g, '.')
    .replace(/\u3000/g, ' ')
    .trim();
  return half
    .replace(/^(?:約|およそ|頃|~|〜|～)\s*/, '')
    .replace(/\s*頃$/, '')
    .trim();
}

function validateCalendarYmd(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() + 1 !== month || dt.getUTCDate() !== day) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

interface ParsedTimelineDate {
  readonly canonicalDateYmd: string | null;
  readonly displayDateLabel?: string;
}

function parseDateForTimeline(raw?: string | null): ParsedTimelineDate {
  if (!raw || typeof raw !== 'string') return { canonicalDateYmd: null };
  const cleaned = toHalfWidthAndTrim(raw);
  if (cleaned.length === 0) return { canonicalDateYmd: null };

  const fullSep = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(cleaned);
  if (fullSep) {
    const ymd = validateCalendarYmd(Number(fullSep[1]), Number(fullSep[2]), Number(fullSep[3]));
    return { canonicalDateYmd: ymd };
  }

  const fullJa = /^(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日?(?:\s.*)?$/.exec(cleaned);
  if (fullJa) {
    const ymd = validateCalendarYmd(Number(fullJa[1]), Number(fullJa[2]), Number(fullJa[3]));
    return { canonicalDateYmd: ymd };
  }

  const ymSep = /^(\d{4})[-/.](\d{1,2})$/.exec(cleaned);
  if (ymSep) {
    const year = Number(ymSep[1]);
    const month = Number(ymSep[2]);
    const ymd = validateCalendarYmd(year, month, 1);
    return ymd
      ? { canonicalDateYmd: ymd, displayDateLabel: `${year}年${month}月` }
      : { canonicalDateYmd: null };
  }

  const ymJa = /^(\d{4})年\s*(\d{1,2})月$/.exec(cleaned);
  if (ymJa) {
    const year = Number(ymJa[1]);
    const month = Number(ymJa[2]);
    const ymd = validateCalendarYmd(year, month, 1);
    return ymd
      ? { canonicalDateYmd: ymd, displayDateLabel: `${year}年${month}月` }
      : { canonicalDateYmd: null };
  }

  const yOnly = /^(\d{4})年?$/.exec(cleaned);
  if (yOnly) {
    const year = Number(yOnly[1]);
    const ymd = validateCalendarYmd(year, 1, 1);
    return ymd
      ? { canonicalDateYmd: ymd, displayDateLabel: `${year}年` }
      : { canonicalDateYmd: null };
  }

  return { canonicalDateYmd: null };
}

export function normalizeToValidYmd(raw?: string | null): string | null {
  return parseDateForTimeline(raw).canonicalDateYmd;
}

function mapClaimSideToPartySide(
  side: 'self-claim' | 'opponent-allegation' | 'neutral',
): 'self' | 'opponent' | 'neutral' {
  if (side === 'self-claim') return 'self';
  if (side === 'opponent-allegation') return 'opponent';
  return 'neutral';
}

function extractContextPeriodBounds(periodNote?: string): {
  readonly canonicalDateYmd: string | null;
  readonly endDateYmd?: string | null;
  readonly displayDateLabel?: string;
} {
  if (!periodNote?.trim()) {
    return { canonicalDateYmd: null };
  }
  const parts = periodNote.split(/[〜～~]|から/).map((p) => p.trim());
  const startParsed = parseDateForTimeline(parts[0]);
  const endYmd = parts.length > 1 ? normalizeToValidYmd(parts[1]) : null;
  return {
    canonicalDateYmd: startParsed.canonicalDateYmd,
    endDateYmd: endYmd,
    displayDateLabel: startParsed.displayDateLabel,
  };
}

export function computeDeadlineUrgency(dueDateYmd: string, todayYmd: string): DeadlineUrgency {
  if (!STRICT_YMD.test(dueDateYmd)) return 'none';
  const dueMs = Date.parse(`${dueDateYmd}T00:00:00Z`);
  const todayMs = Date.parse(`${todayYmd}T00:00:00Z`);
  if (!Number.isFinite(dueMs) || !Number.isFinite(todayMs)) return 'none';
  const diffDays = Math.floor((dueMs - todayMs) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'overdue';
  if (diffDays <= 30) return 'urgent';
  return 'upcoming';
}

export interface ResolvedActorSummary {
  readonly actorId: string;
  readonly displayName: string;
  readonly roleLabel: string;
  readonly kindLabel: string;
}

export function buildActiveActorMap(
  activeCase: CaseRecord,
  globalData: GlobalVaultPayload,
  livePseudonymMode: boolean,
  maskText: (raw: string) => string,
): ReadonlyMap<string, ResolvedActorSummary> {
  const map = new Map<string, ResolvedActorSummary>();
  const overrides = activeCase.actorOverrides ?? {};
  const combined = [...globalData.actors, ...activeCase.actors].filter(
    (a) => a.softDeleted !== true,
  );
  for (const actor of combined) {
    if (map.has(actor.id)) continue;
    const ov = actor.scope === 'global' ? overrides[actor.id] : undefined;
    const resolved = pseudonymMappingEngine.resolveActorCaseOverride({
      actorId: actor.id,
      realName: actor.realName,
      globalAliasName: actor.aliasName,
      globalRoleLabel: actor.roleLabel,
      caseAliasNameOverride: ov?.aliasNameOverride,
      caseRoleLabelOverride: ov?.roleLabelOverride,
    });
    const effectiveAlias = resolved.ok ? resolved.value.effectiveAliasName : actor.aliasName;
    const effectiveRole = resolved.ok ? resolved.value.effectiveRoleLabel : actor.roleLabel;
    const displayName = livePseudonymMode ? effectiveAlias : maskText(actor.realName);
    map.set(actor.id, {
      actorId: actor.id,
      displayName: displayName || actor.id,
      roleLabel: maskText(effectiveRole || '関係者'),
      kindLabel: ACTOR_KIND_LABELS[actor.kind] ?? 'その他',
    });
  }
  return map;
}

export function buildPerspectiveInputsFromCase(params: {
  readonly activeCase: CaseRecord;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly maskText: (raw: string) => string;
  readonly todayYmd: string;
  readonly dragPreview?: { readonly nodeId: string; readonly x: number; readonly y: number } | null;
  readonly edgeKindLabelMap: Readonly<Record<GraphEdge['type'], string>>;
  readonly includeUnplacedRecords?: boolean;
}): {
  readonly nodes: readonly PerspectiveGraphNodeInput[];
  readonly edges: readonly PerspectiveGraphEdgeInput[];
  readonly summaryByNodeId: ReadonlyMap<string, string>;
} {
  const {
    activeCase,
    nodes,
    edges,
    maskText,
    todayYmd,
    dragPreview,
    edgeKindLabelMap,
    includeUnplacedRecords = false,
  } = params;

  const activeEvents = activeCase.timelineEvents.filter((e) => e.softDeleted !== true);
  const activeContexts = (activeCase.contexts ?? []).filter((c) => c.softDeleted !== true);
  const activeDeadlines = activeCase.deadlines.filter((d) => d.softDeleted !== true);
  const activeTransactions = activeCase.transactions.filter((t) => t.softDeleted !== true);
  const activeAgreements = activeCase.agreements.filter((a) => a.softDeleted !== true);
  const activeClaims = (activeCase.claims ?? []).filter((c) => c.softDeleted !== true);
  const activeEvidences = activeCase.evidences.filter((e) => e.softDeleted !== true);
  const activeDocuments = activeCase.documents.filter((d) => d.softDeleted !== true);
  const activeMessages = activeCase.messages.filter((m) => m.softDeleted !== true);

  const eventById = new Map(activeCase.timelineEvents.map((e) => [e.id, e]));
  const contextById = new Map((activeCase.contexts ?? []).map((c) => [c.id, c]));
  const deadlineById = new Map(activeCase.deadlines.map((d) => [d.id, d]));
  const txById = new Map(activeCase.transactions.map((t) => [t.id, t]));
  const agrById = new Map(activeCase.agreements.map((a) => [a.id, a]));
  const claimById = new Map(activeClaims.map((c) => [c.claimId, c]));
  const evidenceById = new Map(activeCase.evidences.map((e) => [e.id, e]));
  const docById = new Map(activeCase.documents.map((d) => [d.id, d]));
  const msgById = new Map(activeCase.messages.map((m) => [m.id, m]));
  const lawById = new Map(activeCase.lawRefs.map((l) => [l.snapshot.lawRefId, l]));

  const placedRefIds = new Set(nodes.map((n) => n.refId));
  const nodeIdByRefId = new Map<string, string>(nodes.map((n) => [n.refId, n.id]));
  if (includeUnplacedRecords) {
    const registerUnplacedRef = (refId: string): void => {
      if (!nodeIdByRefId.has(refId)) {
        nodeIdByRefId.set(refId, `unplaced:${refId}`);
      }
    };
    for (const ev of activeEvents) registerUnplacedRef(ev.id);
    for (const ctx of activeContexts) registerUnplacedRef(ctx.id);
    for (const clm of activeClaims) registerUnplacedRef(clm.claimId);
    for (const ddl of activeDeadlines) registerUnplacedRef(ddl.id);
    for (const agr of activeAgreements) registerUnplacedRef(agr.id);
    for (const tx of activeTransactions) registerUnplacedRef(tx.id);
    for (const msg of activeMessages) registerUnplacedRef(msg.id);
    for (const ev of activeEvidences) registerUnplacedRef(ev.id);
    for (const doc of activeDocuments) registerUnplacedRef(doc.id);
  }

  const summaryByNodeId = new Map<string, string>();

  const pNodes: PerspectiveGraphNodeInput[] = nodes.map((node) => {
    let canonicalDateYmd: string | null = null;
    let displayDateLabel: string | undefined;
    let endDateYmd: string | null | undefined;
    let temporalExpression: TemporalExpression | undefined;
    let partySide: PerspectiveGraphNodeInput['partySide'];
    const actorIds = new Set<string>();
    let deadlineUrgency: DeadlineUrgency = 'none';
    let afterNodeId: string | null = null;
    let beforeNodeId: string | null = null;
    let lexoRank: string | null = null;
    let description = '';
    let contextCategory: PerspectiveGraphNodeInput['contextCategory'];
    let periodNote: string | undefined;

    switch (node.type) {
      case 'fact': {
        const ev = eventById.get(node.refId);
        if (ev) {
          const parsed =
            ev.precision !== 'unknown'
              ? parseDateForTimeline(ev.occurredAt)
              : { canonicalDateYmd: null };
          canonicalDateYmd = parsed.canonicalDateYmd;
          displayDateLabel = parsed.displayDateLabel;
          endDateYmd = normalizeToValidYmd(ev.endDateYmd);
          temporalExpression = ev.temporalExpression;
          partySide = ev.partySide;
          description = maskText(ev.description);
          for (const aid of ev.involvedActorIds) actorIds.add(aid);
          afterNodeId = ev.anchorPrevEventId
            ? (nodeIdByRefId.get(ev.anchorPrevEventId) ?? null)
            : null;
          beforeNodeId = ev.anchorNextEventId
            ? (nodeIdByRefId.get(ev.anchorNextEventId) ?? null)
            : null;
          lexoRank = ev.timelineOrder ?? null;
        }
        break;
      }
      case 'context': {
        const ctx = contextById.get(node.refId);
        if (ctx) {
          const bounds = extractContextPeriodBounds(ctx.periodNote);
          canonicalDateYmd = bounds.canonicalDateYmd;
          endDateYmd = bounds.endDateYmd;
          displayDateLabel = bounds.displayDateLabel;
          temporalExpression = ctx.temporalExpression;
          description = maskText(ctx.description);
          contextCategory = ctx.category;
          periodNote = ctx.periodNote ? maskText(ctx.periodNote) : undefined;
          for (const aid of ctx.involvedActorIds) actorIds.add(aid);
        }
        break;
      }
      case 'deadline': {
        const ddl = deadlineById.get(node.refId);
        const parsed = parseDateForTimeline(ddl?.dueDateYmd);
        canonicalDateYmd = parsed.canonicalDateYmd;
        displayDateLabel = parsed.displayDateLabel;
        temporalExpression = ddl?.temporalExpression;
        if (ddl) {
          description = maskText(ddl.description ?? ddl.lawRef ?? '');
          for (const aid of ddl.involvedActorIds ?? []) actorIds.add(aid);
        }
        if (canonicalDateYmd) {
          deadlineUrgency = computeDeadlineUrgency(canonicalDateYmd, todayYmd);
        }
        break;
      }
      case 'transaction': {
        const tx = txById.get(node.refId);
        const parsed = parseDateForTimeline(tx?.actualDateYmd ?? tx?.dueDateYmd);
        canonicalDateYmd = parsed.canonicalDateYmd;
        displayDateLabel = parsed.displayDateLabel;
        temporalExpression = tx?.temporalExpression;
        if (tx) {
          description = maskText(`${tx.amountYen.toLocaleString()}円 ${tx.memo ?? ''}`.trim());
          if (tx.payerActorId) actorIds.add(tx.payerActorId);
          if (tx.payeeActorId) actorIds.add(tx.payeeActorId);
          for (const aid of tx.involvedActorIds ?? []) actorIds.add(aid);
        }
        break;
      }
      case 'agreement': {
        const agr = agrById.get(node.refId);
        const parsed = parseDateForTimeline(agr?.startDateYmd);
        canonicalDateYmd = parsed.canonicalDateYmd;
        displayDateLabel = parsed.displayDateLabel;
        endDateYmd = normalizeToValidYmd(agr?.maturityDateYmd);
        temporalExpression = agr?.temporalExpression;
        if (agr) {
          description = maskText(
            `${agr.amountYen.toLocaleString()}円 × ${agr.totalInstallments}回`,
          );
          if (agr.payerActorId) actorIds.add(agr.payerActorId);
          if (agr.payeeActorId) actorIds.add(agr.payeeActorId);
          for (const aid of agr.involvedActorIds ?? []) actorIds.add(aid);
        }
        break;
      }
      case 'claim': {
        const clm = claimById.get(node.refId);
        const parsed = parseDateForTimeline(clm?.referenceDateYmd);
        canonicalDateYmd = parsed.canonicalDateYmd;
        displayDateLabel = parsed.displayDateLabel;
        temporalExpression = clm?.temporalExpression;
        if (clm) {
          partySide = mapClaimSideToPartySide(clm.side);
          description = maskText(clm.statement);
          for (const aid of clm.involvedActorIds ?? []) actorIds.add(aid);
        }
        break;
      }
      case 'evidence': {
        const ev = evidenceById.get(node.refId);
        const parsed = parseDateForTimeline(ev?.recordedAtIso);
        canonicalDateYmd = parsed.canonicalDateYmd;
        displayDateLabel = parsed.displayDateLabel;
        temporalExpression = ev?.temporalExpression;
        if (ev) {
          description = maskText(ev.description || ev.ocrText.slice(0, 120) || ev.fileName);
          for (const aid of ev.involvedActorIds ?? []) actorIds.add(aid);
        }
        break;
      }
      case 'document': {
        const doc = docById.get(node.refId);
        const parsed = parseDateForTimeline(doc?.updatedAtIso);
        canonicalDateYmd = parsed.canonicalDateYmd;
        displayDateLabel = parsed.displayDateLabel;
        temporalExpression = doc?.temporalExpression;
        if (doc) {
          description = maskText(doc.content.slice(0, 120));
          for (const aid of doc.involvedActorIds ?? []) actorIds.add(aid);
        }
        break;
      }
      case 'message': {
        const msg = msgById.get(node.refId);
        const parsed = parseDateForTimeline(msg?.occurredAtIso);
        canonicalDateYmd = parsed.canonicalDateYmd;
        displayDateLabel = parsed.displayDateLabel;
        temporalExpression = msg?.temporalExpression;
        if (msg) {
          description = maskText(msg.body.slice(0, 120));
          if (msg.actorId) actorIds.add(msg.actorId);
          for (const aid of msg.involvedActorIds ?? []) actorIds.add(aid);
        }
        break;
      }
      case 'law': {
        const law = lawById.get(node.refId);
        if (law) {
          description = maskText(law.snapshot.paragraphs.join(' ').slice(0, 120));
        }
        break;
      }
      case 'actor': {
        description = maskText(node.label);
        break;
      }
    }

    summaryByNodeId.set(node.id, description || `${NODE_KIND_LABEL_BY_KIND[node.type]}ノード`);

    const xPos = dragPreview?.nodeId === node.id ? dragPreview.x : node.x;
    const yPos = dragPreview?.nodeId === node.id ? dragPreview.y : node.y;

    return {
      id: node.id,
      refId: node.refId,
      kind: node.type,
      label: maskText(node.label) || node.refId,
      description,
      freeX: Number.isFinite(xPos) ? xPos : 40,
      freeY: Number.isFinite(yPos) ? yPos : 40,
      canonicalDateYmd,
      displayDateLabel,
      endDateYmd,
      ...(temporalExpression !== undefined ? { temporalExpression } : {}),
      partySide,
      actorIds: [...actorIds],
      deadlineUrgency,
      afterNodeId,
      beforeNodeId,
      lexoRank,
      contextCategory,
      periodNote,
    };
  });

  if (includeUnplacedRecords) {
    const pushUnplaced = (item: PerspectiveGraphNodeInput): void => {
      summaryByNodeId.set(
        item.id,
        item.description || `${NODE_KIND_LABEL_BY_KIND[item.kind]}ノード`,
      );
      pNodes.push(item);
    };

    for (const ev of activeEvents) {
      if (placedRefIds.has(ev.id)) continue;
      const parsed =
        ev.precision !== 'unknown'
          ? parseDateForTimeline(ev.occurredAt)
          : { canonicalDateYmd: null };
      pushUnplaced({
        id: `unplaced:${ev.id}`,
        refId: ev.id,
        kind: 'fact',
        label: maskText(ev.title) || ev.id,
        description: maskText(ev.description),
        freeX: 40,
        freeY: 40,
        canonicalDateYmd: parsed.canonicalDateYmd,
        displayDateLabel: parsed.displayDateLabel,
        endDateYmd: normalizeToValidYmd(ev.endDateYmd),
        ...(ev.temporalExpression !== undefined
          ? { temporalExpression: ev.temporalExpression }
          : {}),
        partySide: ev.partySide,
        actorIds: [...new Set(ev.involvedActorIds)],
        deadlineUrgency: 'none',
        afterNodeId: ev.anchorPrevEventId
          ? (nodeIdByRefId.get(ev.anchorPrevEventId) ?? null)
          : null,
        beforeNodeId: ev.anchorNextEventId
          ? (nodeIdByRefId.get(ev.anchorNextEventId) ?? null)
          : null,
        lexoRank: ev.timelineOrder ?? null,
      });
    }

    for (const ctx of activeContexts) {
      if (placedRefIds.has(ctx.id)) continue;
      const bounds = extractContextPeriodBounds(ctx.periodNote);
      pushUnplaced({
        id: `unplaced:${ctx.id}`,
        refId: ctx.id,
        kind: 'context',
        label: maskText(ctx.title) || ctx.id,
        description: maskText(ctx.description),
        freeX: 40,
        freeY: 40,
        canonicalDateYmd: bounds.canonicalDateYmd,
        displayDateLabel: bounds.displayDateLabel,
        endDateYmd: bounds.endDateYmd,
        ...(ctx.temporalExpression !== undefined
          ? { temporalExpression: ctx.temporalExpression }
          : {}),
        actorIds: [...new Set(ctx.involvedActorIds)],
        deadlineUrgency: 'none',
        contextCategory: ctx.category,
        periodNote: ctx.periodNote ? maskText(ctx.periodNote) : undefined,
      });
    }

    for (const clm of activeClaims) {
      if (placedRefIds.has(clm.claimId)) continue;
      const parsed = parseDateForTimeline(clm.referenceDateYmd);
      pushUnplaced({
        id: `unplaced:${clm.claimId}`,
        refId: clm.claimId,
        kind: 'claim',
        label: maskText(clm.title) || clm.claimId,
        description: maskText(clm.statement),
        freeX: 40,
        freeY: 40,
        canonicalDateYmd: parsed.canonicalDateYmd,
        displayDateLabel: parsed.displayDateLabel,
        ...(clm.temporalExpression !== undefined
          ? { temporalExpression: clm.temporalExpression }
          : {}),
        partySide: mapClaimSideToPartySide(clm.side),
        actorIds: [...new Set(clm.involvedActorIds ?? [])],
        deadlineUrgency: 'none',
      });
    }

    for (const ddl of activeDeadlines) {
      if (placedRefIds.has(ddl.id)) continue;
      const parsed = parseDateForTimeline(ddl.dueDateYmd);
      pushUnplaced({
        id: `unplaced:${ddl.id}`,
        refId: ddl.id,
        kind: 'deadline',
        label: maskText(ddl.title) || ddl.id,
        description: maskText(ddl.description ?? ddl.lawRef ?? ''),
        freeX: 40,
        freeY: 40,
        canonicalDateYmd: parsed.canonicalDateYmd,
        displayDateLabel: parsed.displayDateLabel,
        ...(ddl.temporalExpression !== undefined
          ? { temporalExpression: ddl.temporalExpression }
          : {}),
        actorIds: [...new Set(ddl.involvedActorIds ?? [])],
        deadlineUrgency: parsed.canonicalDateYmd
          ? computeDeadlineUrgency(parsed.canonicalDateYmd, todayYmd)
          : 'none',
      });
    }

    for (const agr of activeAgreements) {
      if (placedRefIds.has(agr.id)) continue;
      const parsed = parseDateForTimeline(agr.startDateYmd);
      const actorIds = new Set<string>(agr.involvedActorIds ?? []);
      if (agr.payerActorId) actorIds.add(agr.payerActorId);
      if (agr.payeeActorId) actorIds.add(agr.payeeActorId);
      pushUnplaced({
        id: `unplaced:${agr.id}`,
        refId: agr.id,
        kind: 'agreement',
        label: maskText(agr.title) || agr.id,
        description: maskText(`${agr.amountYen.toLocaleString()}円 × ${agr.totalInstallments}回`),
        freeX: 40,
        freeY: 40,
        canonicalDateYmd: parsed.canonicalDateYmd,
        displayDateLabel: parsed.displayDateLabel,
        endDateYmd: normalizeToValidYmd(agr.maturityDateYmd),
        ...(agr.temporalExpression !== undefined
          ? { temporalExpression: agr.temporalExpression }
          : {}),
        actorIds: [...actorIds],
        deadlineUrgency: 'none',
      });
    }

    for (const tx of activeTransactions) {
      if (placedRefIds.has(tx.id)) continue;
      const parsed = parseDateForTimeline(tx.actualDateYmd ?? tx.dueDateYmd);
      const actorIds = new Set<string>(tx.involvedActorIds ?? []);
      if (tx.payerActorId) actorIds.add(tx.payerActorId);
      if (tx.payeeActorId) actorIds.add(tx.payeeActorId);
      pushUnplaced({
        id: `unplaced:${tx.id}`,
        refId: tx.id,
        kind: 'transaction',
        label: maskText(tx.memo?.trim() || `${tx.amountYen.toLocaleString()}円`) || tx.id,
        description: maskText(`${tx.amountYen.toLocaleString()}円 ${tx.memo ?? ''}`.trim()),
        freeX: 40,
        freeY: 40,
        canonicalDateYmd: parsed.canonicalDateYmd,
        displayDateLabel: parsed.displayDateLabel,
        ...(tx.temporalExpression !== undefined
          ? { temporalExpression: tx.temporalExpression }
          : {}),
        actorIds: [...actorIds],
        deadlineUrgency: 'none',
      });
    }

    for (const msg of activeMessages) {
      if (placedRefIds.has(msg.id)) continue;
      const parsed = parseDateForTimeline(msg.occurredAtIso);
      const actorIds = new Set<string>(msg.involvedActorIds ?? []);
      if (msg.actorId) actorIds.add(msg.actorId);
      pushUnplaced({
        id: `unplaced:${msg.id}`,
        refId: msg.id,
        kind: 'message',
        label: maskText(msg.title || `${msg.senderRaw}: ${msg.body.slice(0, 32)}`) || msg.id,
        description: maskText(msg.body.slice(0, 120)),
        freeX: 40,
        freeY: 40,
        canonicalDateYmd: parsed.canonicalDateYmd,
        displayDateLabel: parsed.displayDateLabel,
        ...(msg.temporalExpression !== undefined
          ? { temporalExpression: msg.temporalExpression }
          : {}),
        actorIds: [...actorIds],
        deadlineUrgency: 'none',
      });
    }

    for (const ev of activeEvidences) {
      if (placedRefIds.has(ev.id)) continue;
      const parsed = parseDateForTimeline(ev.recordedAtIso);
      pushUnplaced({
        id: `unplaced:${ev.id}`,
        refId: ev.id,
        kind: 'evidence',
        label: maskText(ev.title || ev.fileName) || ev.id,
        description: maskText(ev.description || ev.ocrText.slice(0, 120) || ev.fileName),
        freeX: 40,
        freeY: 40,
        canonicalDateYmd: parsed.canonicalDateYmd,
        displayDateLabel: parsed.displayDateLabel,
        ...(ev.temporalExpression !== undefined
          ? { temporalExpression: ev.temporalExpression }
          : {}),
        actorIds: [...new Set(ev.involvedActorIds ?? [])],
        deadlineUrgency: 'none',
      });
    }

    for (const doc of activeDocuments) {
      if (placedRefIds.has(doc.id)) continue;
      const parsed = parseDateForTimeline(doc.updatedAtIso);
      pushUnplaced({
        id: `unplaced:${doc.id}`,
        refId: doc.id,
        kind: 'document',
        label: maskText(doc.title) || doc.id,
        description: maskText(doc.content.slice(0, 120)),
        freeX: 40,
        freeY: 40,
        canonicalDateYmd: parsed.canonicalDateYmd,
        displayDateLabel: parsed.displayDateLabel,
        ...(doc.temporalExpression !== undefined
          ? { temporalExpression: doc.temporalExpression }
          : {}),
        actorIds: [...new Set(doc.involvedActorIds ?? [])],
        deadlineUrgency: 'none',
      });
    }
  }

  const pEdges: PerspectiveGraphEdgeInput[] = edges.map((e) => ({
    id: e.id,
    fromId: e.sourceId,
    toId: e.targetId,
    kind: e.type,
    label: maskText(e.label || edgeKindLabelMap[e.type]),
    direction: e.direction ?? 'directed',
    anchorMode: e.anchorMode ?? 'auto',
  }));

  return { nodes: pNodes, edges: pEdges, summaryByNodeId };
}

export function buildActorPerspectiveInputsFromCase(
  activeCase: CaseRecord,
  actorMap: ReadonlyMap<string, ResolvedActorSummary>,
  edges: readonly GraphEdge[],
): readonly Omit<ActorPerspectiveCardItem, 'linkedItemCount'>[] {
  const parentByChild = new Map<string, string>();
  const actorNodeRefById = new Map(
    activeCase.graphNodes
      .filter((n) => !n.softDeleted && n.type === 'actor')
      .map((n) => [n.id, n.refId]),
  );
  for (const edge of edges) {
    if (edge.type !== 'hierarchy') continue;
    const srcActorId = actorNodeRefById.get(edge.sourceId) ?? edge.sourceId;
    const dstActorId = actorNodeRefById.get(edge.targetId) ?? edge.targetId;
    if (actorMap.has(srcActorId) && actorMap.has(dstActorId) && !parentByChild.has(dstActorId)) {
      parentByChild.set(dstActorId, srcActorId);
    }
  }
  return [...actorMap.values()].map((actor) => ({
    actorId: actor.actorId,
    displayName: actor.displayName,
    roleLabel: actor.roleLabel,
    kindLabel: actor.kindLabel,
    parentActorId: parentByChild.get(actor.actorId) ?? null,
  }));
}

export function buildClaimMatrixInputsFromCase(
  activeCase: CaseRecord,
  nodes: readonly GraphNode[],
  maskText: (raw: string) => string,
): readonly ClaimMatrixItemInput[] {
  const nodeIdByRefId = new Map(nodes.map((n) => [n.refId, n.id]));
  return (activeCase.claims ?? [])
    .filter((c) => c.softDeleted !== true)
    .map((c) => ({
      claimId: c.claimId,
      nodeId: nodeIdByRefId.get(c.claimId),
      side: c.side,
      title: maskText(c.title),
      statement: maskText(c.statement),
      admissionStatus: c.admissionStatus,
      rebuttalNote: c.rebuttalNote ? maskText(c.rebuttalNote) : undefined,
      linkedRefs: c.linkedRefs,
      actorIds: c.involvedActorIds ?? [],
    }));
}

export function buildCanvasNodeCardModel(params: {
  readonly rawNode: GraphNode;
  readonly x: number;
  readonly y: number;
  readonly widthPx: number;
  readonly title: string;
  readonly summaryText: string;
  readonly dateLabel?: string | null;
  readonly isSelected: boolean;
  readonly isHighlighted: boolean;
  readonly isDimmed: boolean;
  readonly isMissingBacking: boolean;
  readonly projectedActorIds: readonly string[];
  readonly actorMap: ReadonlyMap<string, ResolvedActorSummary>;
  readonly connectionCount: number;
}): CanvasNodeCardModel {
  const {
    rawNode,
    x,
    y,
    widthPx,
    title,
    summaryText,
    dateLabel,
    isSelected,
    isHighlighted,
    isDimmed,
    isMissingBacking,
    projectedActorIds,
    actorMap,
    connectionCount,
  } = params;
  const involvedActors: NodeCardActorBadge[] = [];
  const seen = new Set<string>();
  for (const actorId of projectedActorIds) {
    if (seen.has(actorId)) continue;
    const summary = actorMap.get(actorId);
    if (!summary) continue;
    seen.add(actorId);
    involvedActors.push({
      actorId: summary.actorId,
      displayName: summary.displayName,
      roleLabel: summary.roleLabel,
    });
  }
  const unresolvedFlagCount = (rawNode.aiFlags ?? []).filter((f) => !f.resolved).length;
  return {
    nodeId: rawNode.id,
    refId: rawNode.refId,
    kind: rawNode.type,
    kindLabel: NODE_KIND_LABEL_BY_KIND[rawNode.type] ?? rawNode.type,
    title,
    summaryText,
    dateLabel,
    x,
    y,
    widthPx,
    isSelected,
    isHighlighted,
    isDimmed,
    isMissingBacking,
    involvedActors,
    connectionCount,
    unresolvedFlagCount,
  };
}
