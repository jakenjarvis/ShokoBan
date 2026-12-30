/**
 * 実装 D-17: FactEvidenceGraphEngine
 * 参照IF定義書: docs/interfaces/D17-fact-evidence-graph-engine.md
 * 所属抽象層: pure-logic-boundary (domain-graph)
 */
import type { DomainErrorCode, EntityKind, Result } from '../common/contracts';
import type {
  ClaimAdmissionStatus,
  ClaimPleadingSummary,
  ClaimRecord,
  ClaimSide,
  FactEvidenceGraphEngine,
  FactGraphAudit,
  FactGraphAuditOptions,
  FactGraphEdge,
  FactGraphEdgeKind,
  FactGraphEdgePatch,
  FactGraphNode,
  LegacyActorEdgeProjectionResult,
} from './factEvidenceGraphEngine.contract';

const VALID_EDGE_KINDS = new Set<FactGraphEdgeKind>([
  'unset',
  'supports',
  'contradicts',
  'money-flow',
  'legal-basis',
  'hierarchy',
  'causes',
  'timeline-next',
  'communication',
  'affiliated',
  'involves',
  'relation',
]);

const OBJECTIVE_SUPPORT_KINDS = new Set<EntityKind>([
  'evidence',
  'message',
  'transaction',
  'agreement',
  'law',
]);

const CLAIM_ID_PATTERN = /^CLM-\d{3,}$/;
const STRICT_YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const STRICT_ISO_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const OBJECTIVE_REF_PATTERN = /^(?:E|MSG|TX|AGR|LAW)-\d+(?:-\d+)?(?:[#@][^\s]+)?$/;

const VALID_CLAIM_SIDES = new Set<ClaimSide>(['self-claim', 'opponent-allegation', 'neutral']);
const VALID_ADMISSION_STATUSES = new Set<ClaimAdmissionStatus>([
  'admitted',
  'denied',
  'unknown',
  'pending',
]);

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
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

function isValidStrictYmd(value: string): boolean {
  const match = STRICT_YMD_PATTERN.exec(value);
  if (!match) return false;
  return isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

function parseStrictIsoMs(value: string): number | null {
  const trimmed = value.trim();
  const match = STRICT_ISO_DATETIME_PATTERN.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (!isValidCalendarDate(year, month, day) || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

function buildKnownEndpointIds(
  nodes: readonly FactGraphNode[],
  options?: FactGraphAuditOptions,
): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const node of nodes) {
    ids.add(node.id);
  }
  for (const actorId of options?.knownActorIds ?? []) {
    const trimmed = actorId.trim();
    if (trimmed.length > 0) {
      ids.add(trimmed);
    }
  }
  return ids;
}

function normalizeBasisRefs(
  basisRefs: readonly string[] | undefined,
): Result<readonly string[] | undefined> {
  if (basisRefs === undefined) {
    return ok(undefined);
  }
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const raw of basisRefs) {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (trimmed.length === 0) {
      return err('INVALID_INPUT', '根拠参照 (basisRefs) に空白のみの要素を含められません。');
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      normalized.push(trimmed);
    }
  }
  return ok(normalized);
}

function buildGraphSupportIndex(
  nodes: readonly FactGraphNode[],
  edges: readonly FactGraphEdge[],
  options?: FactGraphAuditOptions,
): {
  readonly nodeById: ReadonlyMap<string, FactGraphNode>;
  readonly incomingSupportEdges: ReadonlyMap<string, readonly FactGraphEdge[]>;
  readonly danglingEdgeIds: readonly string[];
  readonly contradictionEdgeIds: readonly string[];
} {
  const nodeById = new Map<string, FactGraphNode>();
  for (const node of nodes) {
    nodeById.set(node.id, node);
  }
  const knownEndpointIds = buildKnownEndpointIds(nodes, options);

  const incomingSupportEdges = new Map<string, FactGraphEdge[]>();
  const danglingEdgeIds: string[] = [];
  const contradictionEdgeIds: string[] = [];

  for (const edge of edges) {
    if (!knownEndpointIds.has(edge.fromId) || !knownEndpointIds.has(edge.toId)) {
      danglingEdgeIds.push(edge.edgeId);
      continue;
    }
    if (edge.kind === 'contradicts') {
      contradictionEdgeIds.push(edge.edgeId);
    }
    if (edge.kind === 'supports' || edge.kind === 'legal-basis') {
      const list = incomingSupportEdges.get(edge.toId) ?? [];
      list.push(edge);
      incomingSupportEdges.set(edge.toId, list);
    }
  }

  return { nodeById, incomingSupportEdges, danglingEdgeIds, contradictionEdgeIds };
}

function hasObjectiveSupport(
  claimId: string,
  nodeById: ReadonlyMap<string, FactGraphNode>,
  incomingSupportEdges: ReadonlyMap<string, readonly FactGraphEdge[]>,
): boolean {
  const visited = new Set<string>([claimId]);
  const queue: string[] = [claimId];

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (!currentId) continue;
    const incoming = incomingSupportEdges.get(currentId) ?? [];

    for (const edge of incoming) {
      const sourceNode = nodeById.get(edge.fromId);
      if (!sourceNode) continue;

      if (OBJECTIVE_SUPPORT_KINDS.has(sourceNode.entityKind)) {
        return true;
      }
      if (sourceNode.entityKind === 'event' && !visited.has(sourceNode.id)) {
        visited.add(sourceNode.id);
        queue.push(sourceNode.id);
      }
    }
  }

  return false;
}

export const factEvidenceGraphEngine: FactEvidenceGraphEngine = {
  validateAndAddEdge(nodes, edges, candidate, options): Result<readonly FactGraphEdge[]> {
    if (
      candidate.edgeId.trim().length === 0 ||
      candidate.fromId.trim().length === 0 ||
      candidate.toId.trim().length === 0
    ) {
      return err('INVALID_INPUT', 'エッジ ID・起点ノード ID・終点ノード ID は空にできません。');
    }
    if (!VALID_EDGE_KINDS.has(candidate.kind)) {
      return err('INVALID_INPUT', `エッジ種別 (${String(candidate.kind)}) が不正です。`);
    }
    if (candidate.fromId === candidate.toId) {
      return err('INVALID_INPUT', '同一ノードへの自己ループエッジは禁止されています。');
    }

    const basisRes = normalizeBasisRefs(candidate.basisRefs);
    if (!basisRes.ok) {
      return basisRes;
    }

    const knownEndpointIds = buildKnownEndpointIds(nodes, options);
    if (!knownEndpointIds.has(candidate.fromId) || !knownEndpointIds.has(candidate.toId)) {
      return err('NOT_FOUND', 'エッジの起点または終点ノードがグラフ内に存在しません。');
    }

    const normalizedCandidateLabel = (candidate.label ?? '').normalize('NFKC').trim().toLowerCase();
    const duplicate = edges.some((existing) => {
      if (existing.edgeId === candidate.edgeId) return true;
      const existingLabel = (existing.label ?? '').normalize('NFKC').trim().toLowerCase();
      return (
        existing.fromId === candidate.fromId &&
        existing.toId === candidate.toId &&
        existing.kind === candidate.kind &&
        existingLabel === normalizedCandidateLabel
      );
    });
    if (duplicate) {
      return err('DUPLICATE_ENTITY', '同一の起点・終点・種別・ラベルのエッジがすでに存在します。');
    }

    const normalizedPeriod =
      candidate.periodLabel !== undefined ? candidate.periodLabel.trim() : undefined;
    const normalizedEdge: FactGraphEdge = {
      ...candidate,
      ...(normalizedPeriod !== undefined && normalizedPeriod.length > 0
        ? { periodLabel: normalizedPeriod }
        : {}),
      ...(basisRes.value !== undefined ? { basisRefs: basisRes.value } : {}),
    };

    return ok([...edges, normalizedEdge]);
  },

  updateEdge(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
    edgeId: string,
    patch: FactGraphEdgePatch,
    options?: FactGraphAuditOptions,
  ): Result<readonly FactGraphEdge[]> {
    const idx = edges.findIndex((edge) => edge.edgeId === edgeId);
    if (idx === -1) {
      return err('NOT_FOUND', `対象エッジ ID (${edgeId}) が見つかりません。`);
    }
    const current = edges[idx];
    const nextKind = patch.kind ?? current.kind;
    if (!VALID_EDGE_KINDS.has(nextKind)) {
      return err('INVALID_INPUT', `エッジ種別 (${String(nextKind)}) が不正です。`);
    }

    const baseFrom = patch.fromId !== undefined ? patch.fromId.trim() : current.fromId;
    const baseTo = patch.toId !== undefined ? patch.toId.trim() : current.toId;
    if (baseFrom.length === 0 || baseTo.length === 0) {
      return err('INVALID_INPUT', 'エッジの起点・終点 ID は空にできません。');
    }
    const nextFrom = patch.flipDirection ? baseTo : baseFrom;
    const nextTo = patch.flipDirection ? baseFrom : baseTo;
    if (nextFrom === nextTo) {
      return err('INVALID_INPUT', '同一ノードへの自己ループエッジは禁止されています。');
    }

    const basisRes = normalizeBasisRefs(patch.basisRefs);
    if (!basisRes.ok) {
      return basisRes;
    }

    const knownEndpointIds = buildKnownEndpointIds(nodes, options);
    if (!knownEndpointIds.has(nextFrom) || !knownEndpointIds.has(nextTo)) {
      return err('NOT_FOUND', 'エッジの起点または終点ノードがグラフ内に存在しません。');
    }
    const nextLabel = patch.label !== undefined ? patch.label.trim() : current.label;
    const normNextLabel = (nextLabel ?? '').normalize('NFKC').trim().toLowerCase();
    const conflict = edges.some((other) => {
      if (other.edgeId === edgeId) return false;
      const otherLabel = (other.label ?? '').normalize('NFKC').trim().toLowerCase();
      return (
        other.fromId === nextFrom &&
        other.toId === nextTo &&
        other.kind === nextKind &&
        otherLabel === normNextLabel
      );
    });
    if (conflict) {
      return err('DUPLICATE_ENTITY', '編集後のエッジが既存エッジと完全に重複しています。');
    }

    const resolvedPeriodLabel =
      patch.periodLabel === undefined
        ? current.periodLabel
        : patch.periodLabel === null || patch.periodLabel.trim().length === 0
          ? undefined
          : patch.periodLabel.trim();
    const resolvedBasisRefs = patch.basisRefs !== undefined ? basisRes.value : current.basisRefs;

    const updatedEdge: FactGraphEdge = {
      edgeId: current.edgeId,
      fromId: nextFrom,
      toId: nextTo,
      kind: nextKind,
      ...(nextLabel !== undefined ? { label: nextLabel } : {}),
      ...(patch.direction !== undefined
        ? { direction: patch.direction }
        : current.direction !== undefined
          ? { direction: current.direction }
          : {}),
      ...(patch.anchorMode !== undefined
        ? { anchorMode: patch.anchorMode }
        : current.anchorMode !== undefined
          ? { anchorMode: current.anchorMode }
          : {}),
      ...(resolvedPeriodLabel !== undefined ? { periodLabel: resolvedPeriodLabel } : {}),
      ...(resolvedBasisRefs !== undefined ? { basisRefs: resolvedBasisRefs } : {}),
    };
    const nextEdges = [...edges];
    nextEdges[idx] = updatedEdge;
    return ok(nextEdges);
  },

  auditFactGraph(nodes, edges, options): Result<FactGraphAudit> {
    const { nodeById, incomingSupportEdges, danglingEdgeIds, contradictionEdgeIds } =
      buildGraphSupportIndex(nodes, edges, options);

    const orphanClaimIds: string[] = [];
    for (const node of nodes) {
      if (node.entityKind !== 'claim') {
        continue;
      }
      if (!hasObjectiveSupport(node.id, nodeById, incomingSupportEdges)) {
        orphanClaimIds.push(node.id);
      }
    }

    return ok({
      orphanClaimIds,
      contradictionEdgeIds,
      danglingEdgeIds,
    });
  },

  attachVerificationFlag(nodes, targetNodeId, flag): Result<readonly FactGraphNode[]> {
    if (flag.flagId.trim().length === 0 || flag.note.trim().length === 0) {
      return err('INVALID_INPUT', '検証フラグの ID および注記文言は空にできません。');
    }

    const targetExists = nodes.some((node) => node.id === targetNodeId);
    if (!targetExists) {
      return err('NOT_FOUND', `対象ノード ID (${targetNodeId}) が見つかりません。`);
    }

    const updatedNodes = nodes.map((node) => {
      if (node.id !== targetNodeId) {
        return node;
      }
      return {
        ...node,
        verificationFlags: [...node.verificationFlags, flag],
      };
    });

    return ok(updatedNodes);
  },

  validateClaimRecord(claim): Result<ClaimRecord> {
    const claimId = claim.claimId.trim();
    if (!CLAIM_ID_PATTERN.test(claimId)) {
      return err(
        'INVALID_INPUT',
        `主張 ID (${claim.claimId}) は統一 ID 形式 CLM-NNN に違反しています。`,
      );
    }
    if (!VALID_CLAIM_SIDES.has(claim.side)) {
      return err('INVALID_INPUT', `主張区分 (${String(claim.side)}) が不正です。`);
    }
    if (!VALID_ADMISSION_STATUSES.has(claim.admissionStatus)) {
      return err('INVALID_INPUT', `認否ステータス (${String(claim.admissionStatus)}) が不正です。`);
    }

    const title = claim.title.trim();
    const statement = claim.statement.trim();
    if (title.length === 0 || statement.length === 0) {
      return err('INVALID_INPUT', '主張の件名 (title) および本文 (statement) は空にできません。');
    }

    if (claim.referenceDateYmd !== null && !isValidStrictYmd(claim.referenceDateYmd)) {
      return err(
        'INVALID_INPUT',
        `基準日 (${claim.referenceDateYmd}) は実在する暦日 YYYY-MM-DD である必要があります。`,
      );
    }

    const createdMs = parseStrictIsoMs(claim.createdAtIso);
    const updatedMs = parseStrictIsoMs(claim.updatedAtIso);
    if (createdMs === null || updatedMs === null) {
      return err('INVALID_INPUT', '作成日時または更新日時が有効な ISO-8601 日時ではありません。');
    }
    if (updatedMs < createdMs) {
      return err(
        'INVALID_INPUT',
        '更新日時 (updatedAtIso) は作成日時 (createdAtIso) 以降である必要があります。',
      );
    }

    const normalizedRefs: string[] = [];
    const seenRefs = new Set<string>();
    for (const rawRef of claim.linkedRefs) {
      const trimmedRef = rawRef.trim();
      if (trimmedRef.length === 0) {
        return err(
          'INVALID_INPUT',
          '根拠・反証リンク (linkedRefs) に空白のみの要素を含められません。',
        );
      }
      if (!seenRefs.has(trimmedRef)) {
        seenRefs.add(trimmedRef);
        normalizedRefs.push(trimmedRef);
      }
    }

    const normalized: ClaimRecord = {
      claimId,
      side: claim.side,
      title,
      statement,
      admissionStatus: claim.admissionStatus,
      referenceDateYmd: claim.referenceDateYmd,
      linkedRefs: normalizedRefs,
      ...(claim.involvedActorIds !== undefined
        ? {
            involvedActorIds: [
              ...new Set(claim.involvedActorIds.map((id) => id.trim()).filter(Boolean)),
            ],
          }
        : {}),
      ...(claim.rebuttalNote !== undefined ? { rebuttalNote: claim.rebuttalNote.trim() } : {}),
      createdAtIso: claim.createdAtIso.trim(),
      updatedAtIso: claim.updatedAtIso.trim(),
      ...(claim.softDeleted !== undefined ? { softDeleted: claim.softDeleted } : {}),
    };

    return ok(normalized);
  },

  summarizeClaimsAndAdmissions(claims, nodes, edges): Result<ClaimPleadingSummary> {
    const activeNormalized: ClaimRecord[] = [];
    const seenClaimIds = new Set<string>();

    for (const claim of claims) {
      if (claim.softDeleted === true) {
        continue;
      }
      const validated = factEvidenceGraphEngine.validateClaimRecord(claim);
      if (!validated.ok) {
        return validated;
      }
      if (seenClaimIds.has(validated.value.claimId)) {
        return err(
          'DUPLICATE_ENTITY',
          `有効な主張レコード内で claimId (${validated.value.claimId}) が重複しています。`,
        );
      }
      seenClaimIds.add(validated.value.claimId);
      activeNormalized.push(validated.value);
    }

    const { nodeById, incomingSupportEdges } = buildGraphSupportIndex(nodes, edges);

    let selfClaimCount = 0;
    let opponentAllegationCount = 0;
    let neutralClaimCount = 0;
    let admittedCount = 0;
    let deniedCount = 0;
    let unknownCount = 0;
    let pendingCount = 0;
    const unbackedClaimIds: string[] = [];
    const disputedClaimIds: string[] = [];

    for (const claim of activeNormalized) {
      if (claim.side === 'self-claim') {
        selfClaimCount += 1;
      } else if (claim.side === 'opponent-allegation') {
        opponentAllegationCount += 1;
      } else {
        neutralClaimCount += 1;
      }

      switch (claim.admissionStatus) {
        case 'admitted':
          admittedCount += 1;
          break;
        case 'denied':
          deniedCount += 1;
          disputedClaimIds.push(claim.claimId);
          break;
        case 'unknown':
          unknownCount += 1;
          disputedClaimIds.push(claim.claimId);
          break;
        case 'pending':
          pendingCount += 1;
          break;
      }

      const hasDirectObjectiveRef = claim.linkedRefs.some((ref) => OBJECTIVE_REF_PATTERN.test(ref));
      const hasGraphObjectiveSupport = hasObjectiveSupport(
        claim.claimId,
        nodeById,
        incomingSupportEdges,
      );
      if (!hasDirectObjectiveRef && !hasGraphObjectiveSupport) {
        unbackedClaimIds.push(claim.claimId);
      }
    }

    unbackedClaimIds.sort((left, right) => left.localeCompare(right));
    disputedClaimIds.sort((left, right) => left.localeCompare(right));

    return ok({
      totalActiveCount: activeNormalized.length,
      selfClaimCount,
      opponentAllegationCount,
      neutralClaimCount,
      admittedCount,
      deniedCount,
      unknownCount,
      pendingCount,
      unbackedClaimIds,
      disputedClaimIds,
    });
  },

  projectAndNormalizeLegacyActorEdges(
    nodes: readonly FactGraphNode[],
    edges: readonly FactGraphEdge[],
  ): Result<LegacyActorEdgeProjectionResult> {
    const actorIds = new Set(nodes.filter((n) => n.entityKind === 'actor').map((n) => n.id));
    const projectedMap = new Map<string, Set<string>>();
    const legacyActorEdgeIds: string[] = [];
    const remainingEdgesAfterNormalization: FactGraphEdge[] = [];

    for (const edge of edges) {
      const fromIsActor = actorIds.has(edge.fromId);
      const toIsActor = actorIds.has(edge.toId);
      // ACT↔ACT は組織・相関構造として必ず保持
      if (fromIsActor && toIsActor) {
        remainingEdgesAfterNormalization.push(edge);
        continue;
      }
      if (fromIsActor || toIsActor) {
        const actorId = fromIsActor ? edge.fromId : edge.toId;
        const targetNodeId = fromIsActor ? edge.toId : edge.fromId;
        let bucket = projectedMap.get(targetNodeId);
        if (!bucket) {
          bucket = new Set<string>();
          projectedMap.set(targetNodeId, bucket);
        }
        bucket.add(actorId);
        legacyActorEdgeIds.push(edge.edgeId);
        continue;
      }
      remainingEdgesAfterNormalization.push(edge);
    }

    const projectedActorIdsByNodeId: Record<string, readonly string[]> = {};
    for (const [nodeId, set] of projectedMap.entries()) {
      projectedActorIdsByNodeId[nodeId] = [...set].sort((a, b) => a.localeCompare(b));
    }

    return ok({
      projectedActorIdsByNodeId,
      legacyActorEdgeIds,
      remainingEdgesAfterNormalization,
    });
  },
};
