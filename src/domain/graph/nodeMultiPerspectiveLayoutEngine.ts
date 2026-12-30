/**
 * 部品 D-34: NodeMultiPerspectiveLayoutEngine
 * 参照IF定義書: docs/interfaces/D34-node-multi-perspective-layout-engine.md
 * 所属抽象層: pure-logic-boundary (domain-graph)
 */
import type {
  DomainErrorCode,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  RelativeTemporalExpressionKind,
  Result,
  TemporalBound,
  TemporalExpression,
  TimelineAxisMode,
} from '../common/contracts';
import { multiScaleTimelineEngine } from '../timeline/multiScaleTimelineEngine';
import {
  type ActorFactionZone,
  type ActorLinkedActivityItem,
  type ActorOrgTreeNode,
  type ActorPerspectiveCardItem,
  type ActorPerspectiveRelationItem,
  type ActorRelationMatrixCell,
  type ActorRelationPerspectiveViewModel,
  type CanvasDualFilterState,
  type ClaimContradictionPair,
  type ClaimMatrixBackingRef,
  type ClaimMatrixItemInput,
  type ClaimMatrixRow,
  type ClaimsMatrixPerspectiveViewModel,
  type DeadlineUrgency,
  EDGE_LABEL_HEIGHT_PX,
  EDGE_LABEL_MAX_DISPLAY_CHARS,
  EDGE_LABEL_MAX_WIDTH_PX,
  EDGE_LABEL_MIN_WIDTH_PX,
  EDGE_MAX_BORDER_PORTS_PER_SIDE,
  EDGE_PARALLEL_PITCH_PX,
  type EgoNetworkActorNode,
  type EgoNetworkEdge,
  type FilteredCanvasGraphResult,
  GROUP_BAND_PADDING_BOTTOM,
  GROUP_BAND_TOP_Y,
  GROUP_BAND_WIDTH,
  GROUP_COLUMN_STEP_X,
  GROUP_ORIGIN_X,
  GROUP_ORIGIN_Y,
  GROUP_ROW_STEP_Y,
  type GraphicalActorRelationLayoutInput,
  type GraphicalActorRelationLayoutResult,
  type GraphicalTimelineAxisTick,
  type GraphicalTimelineCrossLaneArrow,
  type GraphicalTimelineDensityBin,
  type GraphicalTimelineGanttSpan,
  type GraphicalTimelineGapBreak,
  type GraphicalTimelineLayoutInput,
  type GraphicalTimelineLayoutResult,
  type GraphicalTimelinePositionedEvent,
  type GraphicalTimelineReferenceLine,
  type GraphicalTimelineSplitEntry,
  type GraphicalTimelineSplitRangeEntry,
  type GraphicalTimelineSwimlane,
  type GraphicalTimelineUncertaintyBand,
  type HeatmapMatrixCell,
  NODE_KIND_SORT_ORDER,
  type NodeMultiPerspectiveLayoutEngine,
  type NodePerspectiveLayoutResult,
  type NodePerspectiveMode,
  type NodePerspectiveQuery,
  type OrgChartElbowConnector,
  type OrgChartEnclosureBox,
  type OrgChartNodeBox,
  PERSPECTIVE_MIN_CANVAS_HEIGHT,
  PERSPECTIVE_MIN_CANVAS_WIDTH,
  type PerspectiveAxisTick,
  type PerspectiveEdgeKind,
  type PerspectiveEdgeRenderItem,
  type PerspectiveGraphEdgeInput,
  type PerspectiveGraphNodeInput,
  type PerspectiveGroupBand,
  type PerspectiveNodeKind,
  type Point2D,
  type PositionedPerspectiveNode,
  type ResolvedEdgeAnchorMode,
  type RoutedEdgeInput,
  type RoutedEdgeOptions,
  type RoutedGraphEdgeGeometry,
  type RoutedNodeGeometryInput,
  type SociogramActorNode,
  type SociogramFactionZoneBox,
  type SociogramRelationEdge,
  TIMELINE_BUCKET_STEP_X,
  TIMELINE_ORIGIN_X,
  TIMELINE_ORIGIN_Y,
  TIMELINE_ROW_STEP_Y,
  type TimelineBucketGroup,
  type TimelineEntryItem,
  type TimelinePerspectiveViewModel,
  type TimelinePinnedContextItem,
  type TimelineZoomGranularity,
  type UndatedRailItem,
} from './nodeMultiPerspectiveLayoutEngine.contract';

function isRelativeTemporalKind(
  kind: TemporalExpression['kind'],
): kind is RelativeTemporalExpressionKind {
  return kind === 'between' || kind === 'after' || kind === 'before' || kind === 'around';
}

function extractAnchorRefIdsFromExpr(expr: TemporalExpression | null | undefined): string[] {
  if (!expr) return [];
  const refs: string[] = [];
  if (expr.kind === 'between') {
    if (expr.lower.kind === 'entity') refs.push(expr.lower.refId);
    if (expr.upper.kind === 'entity') refs.push(expr.upper.refId);
  } else if (expr.kind === 'after') {
    if (expr.lower.kind === 'entity') refs.push(expr.lower.refId);
  } else if (expr.kind === 'before') {
    if (expr.upper.kind === 'entity') refs.push(expr.upper.refId);
  } else if (expr.kind === 'around') {
    if (expr.anchor.kind === 'entity') refs.push(expr.anchor.refId);
  }
  return refs;
}

function deriveCanonicalYmdFromCalendarExpr(expr: TemporalExpression): string | null {
  if (expr.kind === 'year' && /^\d{4}$/.test(expr.dateText)) {
    return `${expr.dateText}-01-01`;
  }
  if (expr.kind === 'month' && /^\d{4}-\d{2}$/.test(expr.dateText)) {
    return `${expr.dateText}-01`;
  }
  if (
    (expr.kind === 'day' || expr.kind === 'minute' || expr.kind === 'second') &&
    expr.dateText.length >= 10
  ) {
    const candidate = expr.dateText.slice(0, 10);
    return isValidCalendarYmd(candidate) ? candidate : null;
  }
  return null;
}

function parseTemporalBoundUtcDay(bound: TemporalBound, edge: 'lower' | 'upper'): number | null {
  if (bound.kind !== 'date') return null;
  const text = bound.dateText.trim();
  if (bound.precision === 'year' && /^\d{4}$/.test(text)) {
    const y = Number(text);
    return edge === 'upper'
      ? Math.floor(Date.UTC(y, 11, 31) / 86_400_000)
      : Math.floor(Date.UTC(y, 0, 1) / 86_400_000);
  }
  if (bound.precision === 'month' && /^\d{4}-\d{2}$/.test(text)) {
    const y = Number(text.slice(0, 4));
    const m = Number(text.slice(5, 7));
    if (m < 1 || m > 12) return null;
    return edge === 'upper'
      ? Math.floor(Date.UTC(y, m, 0) / 86_400_000)
      : Math.floor(Date.UTC(y, m - 1, 1) / 86_400_000);
  }
  const ymd = text.slice(0, 10);
  return parseStrictYmdUtcDay(ymd);
}

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(
  code: DomainErrorCode,
  message: string,
  extra?: { readonly field?: string },
): Result<never> {
  return {
    ok: false,
    error: extra?.field ? { code, message, field: extra.field } : { code, message },
  };
}

const VALID_PERSPECTIVES = new Set<NodePerspectiveMode>([
  'relation',
  'timeline',
  'actor',
  'claims',
]);

const VALID_GRANULARITIES = new Set<TimelineZoomGranularity>(['year', 'month', 'day', 'detail']);

const VALID_NODE_KINDS = new Set<PerspectiveNodeKind>(NODE_KIND_SORT_ORDER);

const VALID_EDGE_KINDS = new Set<PerspectiveEdgeKind>([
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

const RELATIVE_ORDERING_EDGE_KINDS = new Set<PerspectiveEdgeKind>(['timeline-next', 'causes']);

const VALID_URGENCY = new Set<DeadlineUrgency>(['overdue', 'urgent', 'upcoming', 'none']);

const OBJECTIVE_BACKING_KINDS = new Set<PerspectiveNodeKind>([
  'evidence',
  'message',
  'transaction',
  'agreement',
  'law',
]);

const KIND_RANK = new Map<PerspectiveNodeKind, number>(
  NODE_KIND_SORT_ORDER.map((kind, index) => [kind, index]),
);

const STRICT_YMD_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidCalendarYmd(value: string): boolean {
  const match = STRICT_YMD_REGEX.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day
  );
}

function getKindRank(kind: PerspectiveNodeKind): number {
  return KIND_RANK.get(kind) ?? NODE_KIND_SORT_ORDER.length;
}

function compareByKindAndId(
  left: PerspectiveGraphNodeInput,
  right: PerspectiveGraphNodeInput,
): number {
  const kindDiff = getKindRank(left.kind) - getKindRank(right.kind);
  if (kindDiff !== 0) {
    return kindDiff;
  }
  return left.id.localeCompare(right.id);
}

function bucketKeyForDate(ymd: string, granularity: TimelineZoomGranularity): string {
  if (granularity === 'year') {
    return ymd.slice(0, 4);
  }
  if (granularity === 'month') {
    return ymd.slice(0, 7);
  }
  return ymd;
}

function validateInputs(
  nodes: readonly PerspectiveGraphNodeInput[],
  edges: readonly PerspectiveGraphEdgeInput[],
  query: NodePerspectiveQuery,
): Result<void> {
  if (!Array.isArray(nodes)) {
    return err('INVALID_INPUT', 'nodes must be an array.', { field: 'nodes' });
  }
  if (!Array.isArray(edges)) {
    return err('INVALID_INPUT', 'edges must be an array.', { field: 'edges' });
  }
  if (!query || typeof query !== 'object') {
    return err('INVALID_INPUT', 'query must be an object.', { field: 'query' });
  }
  if (!VALID_PERSPECTIVES.has(query.perspective)) {
    return err('INVALID_INPUT', 'Unsupported NodePerspectiveMode.', { field: 'perspective' });
  }
  if (!VALID_GRANULARITIES.has(query.timelineGranularity)) {
    return err('INVALID_INPUT', 'Unsupported TimelineZoomGranularity.', {
      field: 'timelineGranularity',
    });
  }
  if (!Array.isArray(query.filterKinds)) {
    return err('INVALID_INPUT', 'filterKinds must be an array.', { field: 'filterKinds' });
  }
  for (const kind of query.filterKinds) {
    if (!VALID_NODE_KINDS.has(kind)) {
      return err('INVALID_INPUT', 'Unsupported kind in filterKinds.', { field: 'filterKinds' });
    }
  }
  if (query.focusAnchorNodeId !== null) {
    if (
      typeof query.focusAnchorNodeId !== 'string' ||
      query.focusAnchorNodeId.trim().length === 0
    ) {
      return err('INVALID_INPUT', 'focusAnchorNodeId must be null or a non-empty string.', {
        field: 'focusAnchorNodeId',
      });
    }
  }
  if (typeof query.searchQuery !== 'string') {
    return err('INVALID_INPUT', 'searchQuery must be a string.', { field: 'searchQuery' });
  }

  const seenNodeIds = new Set<string>();
  for (const node of nodes) {
    if (!node || typeof node !== 'object') {
      return err('INVALID_INPUT', 'Each node must be an object.', { field: 'nodes' });
    }
    if (typeof node.id !== 'string' || node.id.trim().length === 0) {
      return err('INVALID_INPUT', 'node.id must be a non-empty string.', { field: 'id' });
    }
    const trimmedId = node.id.trim();
    if (seenNodeIds.has(trimmedId)) {
      return err('DUPLICATE_ENTITY', `Duplicate node id: ${trimmedId}`, { field: 'nodes' });
    }
    seenNodeIds.add(trimmedId);

    if (typeof node.refId !== 'string' || node.refId.trim().length === 0) {
      return err('INVALID_INPUT', 'node.refId must be a non-empty string.', { field: 'refId' });
    }
    if (typeof node.label !== 'string' || node.label.trim().length === 0) {
      return err('INVALID_INPUT', 'node.label must be a non-empty string.', { field: 'label' });
    }
    if (!VALID_NODE_KINDS.has(node.kind)) {
      return err('INVALID_INPUT', 'Unsupported node.kind.', { field: 'kind' });
    }
    if (!Number.isFinite(node.freeX) || !Number.isFinite(node.freeY)) {
      return err('INVALID_INPUT', 'freeX and freeY must be finite numbers.', {
        field: 'freeX',
      });
    }
    if (node.canonicalDateYmd !== null) {
      if (typeof node.canonicalDateYmd !== 'string' || !isValidCalendarYmd(node.canonicalDateYmd)) {
        return err('INVALID_INPUT', 'canonicalDateYmd must be null or a valid YYYY-MM-DD date.', {
          field: 'canonicalDateYmd',
        });
      }
    }
    if (!Array.isArray(node.actorIds)) {
      return err('INVALID_INPUT', 'actorIds must be an array.', { field: 'actorIds' });
    }
    for (const actorId of node.actorIds) {
      if (typeof actorId !== 'string' || actorId.trim().length === 0) {
        return err('INVALID_INPUT', 'actorIds elements must be non-empty strings.', {
          field: 'actorIds',
        });
      }
    }
    if (node.deadlineUrgency !== undefined && !VALID_URGENCY.has(node.deadlineUrgency)) {
      return err('INVALID_INPUT', 'Unsupported deadlineUrgency.', { field: 'deadlineUrgency' });
    }
  }

  const seenEdgeIds = new Set<string>();
  for (const edge of edges) {
    if (!edge || typeof edge !== 'object') {
      return err('INVALID_INPUT', 'Each edge must be an object.', { field: 'edges' });
    }
    if (
      typeof edge.id !== 'string' ||
      edge.id.trim().length === 0 ||
      typeof edge.fromId !== 'string' ||
      edge.fromId.trim().length === 0 ||
      typeof edge.toId !== 'string' ||
      edge.toId.trim().length === 0
    ) {
      return err('INVALID_INPUT', 'Edge id, fromId, and toId must be non-empty strings.', {
        field: 'edges',
      });
    }
    const trimmedEdgeId = edge.id.trim();
    if (seenEdgeIds.has(trimmedEdgeId)) {
      return err('DUPLICATE_ENTITY', `Duplicate edge id: ${trimmedEdgeId}`, { field: 'edges' });
    }
    seenEdgeIds.add(trimmedEdgeId);
    if (!VALID_EDGE_KINDS.has(edge.kind)) {
      return err('INVALID_INPUT', 'Unsupported edge.kind.', { field: 'edges' });
    }
  }

  return ok(undefined);
}

function buildAdjacencyMap(
  edges: readonly PerspectiveGraphEdgeInput[],
  validNodeIds: ReadonlySet<string>,
): Map<string, Set<string>> {
  const adjacency = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (!validNodeIds.has(edge.fromId) || !validNodeIds.has(edge.toId)) {
      continue;
    }
    const fromNeighbors = adjacency.get(edge.fromId) ?? new Set<string>();
    fromNeighbors.add(edge.toId);
    adjacency.set(edge.fromId, fromNeighbors);

    const toNeighbors = adjacency.get(edge.toId) ?? new Set<string>();
    toNeighbors.add(edge.fromId);
    adjacency.set(edge.toId, toNeighbors);
  }
  return adjacency;
}

function computeMissingBackingClaimIds(
  nodes: readonly PerspectiveGraphNodeInput[],
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
): Set<string> {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const unbacked = new Set<string>();

  for (const node of nodes) {
    if (node.kind !== 'claim') {
      continue;
    }
    const directNeighbors = adjacency.get(node.id);
    if (!directNeighbors || directNeighbors.size === 0) {
      unbacked.add(node.id);
      continue;
    }

    let hasObjective = false;
    for (const neighborId of directNeighbors) {
      const neighbor = nodeById.get(neighborId);
      if (!neighbor) {
        continue;
      }
      if (OBJECTIVE_BACKING_KINDS.has(neighbor.kind)) {
        hasObjective = true;
        break;
      }
      if (neighbor.kind === 'fact') {
        const factNeighbors = adjacency.get(neighbor.id);
        if (factNeighbors) {
          for (const secondHopId of factNeighbors) {
            const secondHop = nodeById.get(secondHopId);
            if (secondHop && OBJECTIVE_BACKING_KINDS.has(secondHop.kind)) {
              hasObjective = true;
              break;
            }
          }
        }
      }
      if (hasObjective) {
        break;
      }
    }

    if (!hasObjective) {
      unbacked.add(node.id);
    }
  }

  return unbacked;
}

function computeHighlightedNodeIds(
  nodes: readonly PerspectiveGraphNodeInput[],
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
  focusAnchorNodeId: string | null,
): Set<string> | null {
  if (!focusAnchorNodeId) {
    return null;
  }
  const anchor = nodes.find((node) => node.id === focusAnchorNodeId);
  if (!anchor) {
    return null;
  }

  const highlighted = new Set<string>([anchor.id]);
  const neighbors = adjacency.get(anchor.id);
  if (neighbors) {
    for (const neighborId of neighbors) {
      highlighted.add(neighborId);
    }
  }
  if (anchor.kind === 'actor') {
    for (const node of nodes) {
      if (node.actorIds.includes(anchor.id) || node.actorIds.includes(anchor.refId)) {
        highlighted.add(node.id);
      }
    }
  }
  return highlighted;
}

function computeCanvasDimensions(
  positioned: readonly PositionedPerspectiveNode[],
  bands: readonly PerspectiveGroupBand[],
): { readonly canvasWidth: number; readonly canvasHeight: number } {
  let maxX: number = PERSPECTIVE_MIN_CANVAS_WIDTH;
  let maxY: number = PERSPECTIVE_MIN_CANVAS_HEIGHT;

  for (const node of positioned) {
    maxX = Math.max(maxX, node.x + 280);
    maxY = Math.max(maxY, node.y + 200);
  }
  for (const band of bands) {
    maxX = Math.max(maxX, band.x + band.width + 64);
    maxY = Math.max(maxY, band.y + band.height + 64);
  }
  return { canvasWidth: maxX, canvasHeight: maxY };
}

export function createNodeMultiPerspectiveLayoutEngine(): NodeMultiPerspectiveLayoutEngine {
  return {
    computePerspectiveLayout(
      nodes: readonly PerspectiveGraphNodeInput[],
      edges: readonly PerspectiveGraphEdgeInput[],
      query: NodePerspectiveQuery,
    ): Result<NodePerspectiveLayoutResult> {
      const validation = validateInputs(nodes, edges, query);
      if (!validation.ok) {
        return validation;
      }

      const validNodeIds = new Set(nodes.map((node) => node.id));
      const adjacency = buildAdjacencyMap(edges, validNodeIds);
      const unbackedClaimIds = computeMissingBackingClaimIds(nodes, adjacency);
      const highlightedSet = computeHighlightedNodeIds(nodes, adjacency, query.focusAnchorNodeId);
      const activeFocusId = highlightedSet ? query.focusAnchorNodeId : null;

      const filterKindSet = new Set(query.filterKinds);
      const normalizedSearch = query.searchQuery.trim().toLowerCase();

      const matchesFilters = (node: PerspectiveGraphNodeInput): boolean => {
        if (filterKindSet.size > 0 && !filterKindSet.has(node.kind)) {
          return false;
        }
        if (normalizedSearch.length > 0) {
          const hayLabel = node.label.toLowerCase();
          const hayRef = node.refId.toLowerCase();
          if (!hayLabel.includes(normalizedSearch) && !hayRef.includes(normalizedSearch)) {
            return false;
          }
        }
        return true;
      };

      const filteredNodes = nodes.filter(matchesFilters);

      const toPositioned = (
        node: PerspectiveGraphNodeInput,
        x: number,
        y: number,
        laneKey: string,
        relativeMeta?: {
          readonly isRelativeUndatedSlot: boolean;
          readonly inferredRangeLabel: string | null;
        },
      ): PositionedPerspectiveNode => ({
        id: node.id,
        refId: node.refId,
        kind: node.kind,
        label: node.label,
        x,
        y,
        canonicalDateYmd: node.canonicalDateYmd,
        laneKey,
        highlighted: highlightedSet ? highlightedSet.has(node.id) : false,
        dimmed: highlightedSet ? !highlightedSet.has(node.id) : false,
        missingBacking: unbackedClaimIds.has(node.id),
        deadlineUrgency: node.deadlineUrgency ?? 'none',
        isRelativeUndatedSlot: relativeMeta?.isRelativeUndatedSlot ?? false,
        inferredRangeLabel: relativeMeta?.inferredRangeLabel ?? null,
      });

      const positionedNodes: PositionedPerspectiveNode[] = [];
      const undatedRailItems: UndatedRailItem[] = [];
      const axisTicks: PerspectiveAxisTick[] = [];
      const groupBands: PerspectiveGroupBand[] = [];
      let inlineRelativeUndatedCount = 0;

      if (query.perspective === 'relation') {
        for (const node of filteredNodes) {
          positionedNodes.push(toPositioned(node, node.freeX, node.freeY, 'free'));
        }
      } else if (query.perspective === 'timeline') {
        const datedNodes = filteredNodes
          .filter(
            (node): node is PerspectiveGraphNodeInput & { readonly canonicalDateYmd: string } =>
              node.canonicalDateYmd !== null,
          )
          .sort((left, right) => {
            const dateDiff = left.canonicalDateYmd.localeCompare(right.canonicalDateYmd);
            if (dateDiff !== 0) {
              return dateDiff;
            }
            return compareByKindAndId(left, right);
          });

        const buckets = new Map<string, PerspectiveGraphNodeInput[]>();
        const datedBucketKeyByNodeId = new Map<string, string>();
        for (const node of datedNodes) {
          const key = bucketKeyForDate(node.canonicalDateYmd, query.timelineGranularity);
          const list = buckets.get(key) ?? [];
          list.push(node);
          buckets.set(key, list);
          datedBucketKeyByNodeId.set(node.id, key);
        }

        const sortedBucketKeys = [...buckets.keys()].sort((left, right) =>
          left.localeCompare(right),
        );
        const bucketIndexByKey = new Map<string, number>(
          sortedBucketKeys.map((key, idx) => [key, idx]),
        );

        const filteredById = new Map(filteredNodes.map((n) => [n.id, n]));
        const rawConstraints: { readonly fromId: string; readonly toId: string }[] = [];
        const constraintDedup = new Set<string>();
        const addConstraint = (fromId: string, toId: string): void => {
          if (fromId === toId || !filteredById.has(fromId) || !filteredById.has(toId)) {
            return;
          }
          const key = `${fromId}->${toId}`;
          if (constraintDedup.has(key)) return;
          constraintDedup.add(key);
          rawConstraints.push({ fromId, toId });
        };

        for (const node of filteredNodes) {
          if (typeof node.afterNodeId === 'string' && node.afterNodeId.trim().length > 0) {
            addConstraint(node.afterNodeId.trim(), node.id);
          }
          if (typeof node.beforeNodeId === 'string' && node.beforeNodeId.trim().length > 0) {
            addConstraint(node.id, node.beforeNodeId.trim());
          }
        }
        for (const edge of edges) {
          if (RELATIVE_ORDERING_EDGE_KINDS.has(edge.kind)) {
            addConstraint(edge.fromId, edge.toId);
          }
        }

        const inlineUndatedIdSet = new Set<string>();
        for (const c of rawConstraints) {
          if (filteredById.get(c.fromId)?.canonicalDateYmd === null) {
            inlineUndatedIdSet.add(c.fromId);
          }
          if (filteredById.get(c.toId)?.canonicalDateYmd === null) {
            inlineUndatedIdSet.add(c.toId);
          }
        }

        const inlineUndatedNodes = filteredNodes.filter(
          (node) => node.canonicalDateYmd === null && inlineUndatedIdSet.has(node.id),
        );
        inlineRelativeUndatedCount = inlineUndatedNodes.length;

        // Build slot graph: vertices are dated buckets ('bucket:<key>') + inline undated nodes ('node:<id>')
        type SlotVertex =
          | {
              readonly slotId: string;
              readonly kind: 'bucket';
              readonly bucketKey: string;
              readonly bucketIndex: number;
            }
          | {
              readonly slotId: string;
              readonly kind: 'undated';
              readonly node: PerspectiveGraphNodeInput;
            };

        const slotVertices = new Map<string, SlotVertex>();
        for (let i = 0; i < sortedBucketKeys.length; i += 1) {
          const bucketKey = sortedBucketKeys[i];
          const slotId = `bucket:${bucketKey}`;
          slotVertices.set(slotId, { slotId, kind: 'bucket', bucketKey, bucketIndex: i });
        }
        for (const node of inlineUndatedNodes) {
          const slotId = `node:${node.id}`;
          slotVertices.set(slotId, { slotId, kind: 'undated', node });
        }

        const toSlotId = (nodeId: string): string | null => {
          const bucketKey = datedBucketKeyByNodeId.get(nodeId);
          if (bucketKey !== undefined) {
            return `bucket:${bucketKey}`;
          }
          if (inlineUndatedIdSet.has(nodeId)) {
            return `node:${nodeId}`;
          }
          return null;
        };

        const slotOut = new Map<string, Set<string>>();
        const slotIn = new Map<string, Set<string>>();
        for (const slotId of slotVertices.keys()) {
          slotOut.set(slotId, new Set());
          slotIn.set(slotId, new Set());
        }

        const addSlotEdge = (fromSlot: string, toSlot: string): void => {
          if (fromSlot === toSlot) return;
          slotOut.get(fromSlot)?.add(toSlot);
          slotIn.get(toSlot)?.add(fromSlot);
        };

        // 1. Chronological backbone for dated buckets (immutable)
        for (let i = 0; i + 1 < sortedBucketKeys.length; i += 1) {
          addSlotEdge(`bucket:${sortedBucketKeys[i]}`, `bucket:${sortedBucketKeys[i + 1]}`);
        }

        // 2. Filter reversed-date anchor edges (if an undated node has both dated after >= dated before, keep after)
        const directDatedPredMax = new Map<string, number>();
        for (const c of rawConstraints) {
          const fromBucket = datedBucketKeyByNodeId.get(c.fromId);
          if (fromBucket !== undefined && inlineUndatedIdSet.has(c.toId)) {
            const idx = bucketIndexByKey.get(fromBucket) ?? -1;
            const cur = directDatedPredMax.get(c.toId) ?? -1;
            if (idx > cur) directDatedPredMax.set(c.toId, idx);
          }
        }

        for (const c of rawConstraints) {
          const fromSlot = toSlotId(c.fromId);
          const toSlot = toSlotId(c.toId);
          if (!fromSlot || !toSlot || fromSlot === toSlot) continue;
          // Do not add arbitrary cross-bucket edges between dated buckets
          if (fromSlot.startsWith('bucket:') && toSlot.startsWith('bucket:')) continue;
          // If an undated node points to a dated bucket <= its own dated predecessor bucket, drop reversed before-anchor
          if (fromSlot.startsWith('node:') && toSlot.startsWith('bucket:')) {
            const predMax = directDatedPredMax.get(c.fromId);
            const targetBucketKey = datedBucketKeyByNodeId.get(c.toId);
            const targetIdx =
              targetBucketKey !== undefined ? (bucketIndexByKey.get(targetBucketKey) ?? -1) : -1;
            if (predMax !== undefined && targetIdx <= predMax) {
              continue;
            }
          }
          addSlotEdge(fromSlot, toSlot);
        }

        // Precompute earliest reachable dated bucket index (upper bound) for each slot via reverse BFS
        const upperBoundBucketIdx = new Map<string, number>();
        for (const [slotId, vertex] of slotVertices) {
          if (vertex.kind === 'bucket') {
            upperBoundBucketIdx.set(slotId, vertex.bucketIndex);
          } else {
            upperBoundBucketIdx.set(slotId, Number.POSITIVE_INFINITY);
          }
        }
        for (let pass = 0; pass < slotVertices.size; pass += 1) {
          let changed = false;
          for (const [fromSlot, outs] of slotOut) {
            const v = slotVertices.get(fromSlot);
            if (!v || v.kind === 'bucket') continue;
            let best = upperBoundBucketIdx.get(fromSlot) ?? Number.POSITIVE_INFINITY;
            for (const nextSlot of outs) {
              const nextUb = upperBoundBucketIdx.get(nextSlot) ?? Number.POSITIVE_INFINITY;
              if (nextUb < best) {
                best = nextUb;
              }
            }
            if (best < (upperBoundBucketIdx.get(fromSlot) ?? Number.POSITIVE_INFINITY)) {
              upperBoundBucketIdx.set(fromSlot, best);
              changed = true;
            }
          }
          if (!changed) break;
        }

        // Cycle-safe deterministic Kahn topological ordering
        const inDegree = new Map<string, number>();
        for (const [slotId, ins] of slotIn) {
          inDegree.set(slotId, ins.size);
        }

        const compareSlotPriority = (leftId: string, rightId: string): number => {
          const left = slotVertices.get(leftId);
          const right = slotVertices.get(rightId);
          if (!left || !right) return leftId.localeCompare(rightId);
          const leftUb = upperBoundBucketIdx.get(leftId) ?? Number.POSITIVE_INFINITY;
          const rightUb = upperBoundBucketIdx.get(rightId) ?? Number.POSITIVE_INFINITY;
          if (leftUb !== rightUb) return leftUb - rightUb;
          // At same upper-bound bucket, place inline undated nodes BEFORE the dated bucket they precede
          if (left.kind !== right.kind) {
            return left.kind === 'undated' ? -1 : 1;
          }
          if (left.kind === 'bucket' && right.kind === 'bucket') {
            return left.bucketIndex - right.bucketIndex;
          }
          if (left.kind === 'undated' && right.kind === 'undated') {
            const leftLex = left.node.lexoRank ?? '';
            const rightLex = right.node.lexoRank ?? '';
            if (leftLex !== rightLex) {
              if (leftLex.length === 0) return 1;
              if (rightLex.length === 0) return -1;
              return leftLex.localeCompare(rightLex);
            }
            return compareByKindAndId(left.node, right.node);
          }
          return leftId.localeCompare(rightId);
        };

        const orderedSlotIds: string[] = [];
        const visited = new Set<string>();
        const ready: string[] = [];
        for (const [slotId, deg] of inDegree) {
          if (deg === 0) ready.push(slotId);
        }

        while (visited.size < slotVertices.size) {
          let chosenId: string | undefined;
          if (ready.length > 0) {
            ready.sort(compareSlotPriority);
            chosenId = ready.shift();
          } else {
            // Break cycle deterministically: prefer remaining dated buckets in chronological order first, then undated
            const remaining = [...slotVertices.keys()].filter((id) => !visited.has(id));
            remaining.sort((a, b) => {
              const va = slotVertices.get(a);
              const vb = slotVertices.get(b);
              if (va?.kind === 'bucket' && vb?.kind === 'bucket') {
                return va.bucketIndex - vb.bucketIndex;
              }
              if (va?.kind === 'bucket') return -1;
              if (vb?.kind === 'bucket') return 1;
              return compareSlotPriority(a, b);
            });
            chosenId = remaining[0];
          }
          if (!chosenId || visited.has(chosenId)) {
            continue;
          }
          visited.add(chosenId);
          orderedSlotIds.push(chosenId);
          const outs = slotOut.get(chosenId);
          if (outs) {
            for (const nextId of outs) {
              if (visited.has(nextId)) continue;
              const nextDeg = (inDegree.get(nextId) ?? 1) - 1;
              inDegree.set(nextId, nextDeg);
              if (nextDeg === 0) {
                ready.push(nextId);
              }
            }
          }
        }

        // Compute nearest dated bucket labels before & after each slot in orderedSlotIds
        const prevBucketLabel: (string | null)[] = new Array(orderedSlotIds.length).fill(null);
        const nextBucketLabel: (string | null)[] = new Array(orderedSlotIds.length).fill(null);
        let lastSeenBucket: string | null = null;
        for (let i = 0; i < orderedSlotIds.length; i += 1) {
          const v = slotVertices.get(orderedSlotIds[i]);
          if (v?.kind === 'bucket') {
            lastSeenBucket = v.bucketKey;
          } else {
            prevBucketLabel[i] = lastSeenBucket;
          }
        }
        let nextSeenBucket: string | null = null;
        for (let i = orderedSlotIds.length - 1; i >= 0; i -= 1) {
          const v = slotVertices.get(orderedSlotIds[i]);
          if (v?.kind === 'bucket') {
            nextSeenBucket = v.bucketKey;
          } else {
            nextBucketLabel[i] = nextSeenBucket;
          }
        }

        orderedSlotIds.forEach((slotId, slotIndex) => {
          const vertex = slotVertices.get(slotId);
          if (!vertex) return;
          const x = TIMELINE_ORIGIN_X + slotIndex * TIMELINE_BUCKET_STEP_X;
          if (vertex.kind === 'bucket') {
            const items = buckets.get(vertex.bucketKey) ?? [];
            axisTicks.push({
              key: vertex.bucketKey,
              label: vertex.bucketKey,
              x,
              nodeCount: items.length,
            });
            items.forEach((node, rowIndex) => {
              const y = TIMELINE_ORIGIN_Y + rowIndex * TIMELINE_ROW_STEP_Y;
              positionedNodes.push(toPositioned(node, x, y, vertex.bucketKey));
            });
          } else {
            const prevLabel = prevBucketLabel[slotIndex];
            const nextLabel = nextBucketLabel[slotIndex];
            let rangeLabel: string;
            if (prevLabel && nextLabel) {
              rangeLabel = `${prevLabel}〜${nextLabel}の間`;
            } else if (prevLabel) {
              rangeLabel = `${prevLabel}以降（日時不明）`;
            } else if (nextLabel) {
              rangeLabel = `${nextLabel}以前（日時不明）`;
            } else {
              rangeLabel = '前後関係あり（日時不明）';
            }
            const tickKey = `rel:${vertex.node.id}`;
            axisTicks.push({
              key: tickKey,
              label: rangeLabel,
              x,
              nodeCount: 1,
              isRelativeSlot: true,
            });
            positionedNodes.push(
              toPositioned(vertex.node, x, TIMELINE_ORIGIN_Y, tickKey, {
                isRelativeUndatedSlot: true,
                inferredRangeLabel: rangeLabel,
              }),
            );
          }
        });

        const undatedCandidates = filteredNodes.filter(
          (node) => node.canonicalDateYmd === null && !inlineUndatedIdSet.has(node.id),
        );
        if (activeFocusId && !inlineUndatedIdSet.has(activeFocusId)) {
          const focusNode = nodes.find((node) => node.id === activeFocusId);
          if (
            focusNode &&
            focusNode.canonicalDateYmd === null &&
            !undatedCandidates.some((item) => item.id === focusNode.id)
          ) {
            undatedCandidates.push(focusNode);
          }
        }
        undatedCandidates.sort(compareByKindAndId);

        for (const undated of undatedCandidates) {
          const connectedDatedIds = new Set<string>();
          const neighbors = adjacency.get(undated.id);
          for (const dated of datedNodes) {
            if (neighbors?.has(dated.id)) {
              connectedDatedIds.add(dated.id);
            }
            if (
              undated.kind === 'actor' &&
              (dated.actorIds.includes(undated.id) || dated.actorIds.includes(undated.refId))
            ) {
              connectedDatedIds.add(dated.id);
            }
          }
          undatedRailItems.push({
            id: undated.id,
            refId: undated.refId,
            kind: undated.kind,
            label: undated.label,
            connectedDatedNodeCount: connectedDatedIds.size,
            isFocused: activeFocusId === undated.id,
          });
        }
      } else if (query.perspective === 'actor') {
        const actorNodes = filteredNodes
          .filter((node) => node.kind === 'actor')
          .sort((left, right) => left.id.localeCompare(right.id));
        const nonActors = filteredNodes.filter((node) => node.kind !== 'actor');

        const membersByActorId = new Map<string, PerspectiveGraphNodeInput[]>(
          actorNodes.map((actor) => [actor.id, []]),
        );
        const unassigned: PerspectiveGraphNodeInput[] = [];

        for (const node of nonActors) {
          const neighbors = adjacency.get(node.id);
          const ownerActor = actorNodes.find(
            (actor) =>
              node.actorIds.includes(actor.id) ||
              node.actorIds.includes(actor.refId) ||
              Boolean(neighbors?.has(actor.id)),
          );
          if (ownerActor) {
            membersByActorId.get(ownerActor.id)?.push(node);
          } else {
            unassigned.push(node);
          }
        }

        actorNodes.forEach((actor, colIndex) => {
          const colX = GROUP_ORIGIN_X + colIndex * GROUP_COLUMN_STEP_X;
          const members = (membersByActorId.get(actor.id) ?? []).sort(compareByKindAndId);
          positionedNodes.push(toPositioned(actor, colX, GROUP_ORIGIN_Y, actor.id));
          members.forEach((member, rowIndex) => {
            positionedNodes.push(
              toPositioned(
                member,
                colX,
                GROUP_ORIGIN_Y + (rowIndex + 1) * GROUP_ROW_STEP_Y,
                actor.id,
              ),
            );
          });
          groupBands.push({
            key: actor.id,
            label: actor.label,
            x: colX - 24,
            y: GROUP_BAND_TOP_Y,
            width: GROUP_BAND_WIDTH,
            height: Math.max(
              180,
              (1 + members.length) * GROUP_ROW_STEP_Y + GROUP_BAND_PADDING_BOTTOM,
            ),
            accentKind: 'actor',
          });
        });

        if (unassigned.length > 0) {
          unassigned.sort(compareByKindAndId);
          const colX = GROUP_ORIGIN_X + actorNodes.length * GROUP_COLUMN_STEP_X;
          unassigned.forEach((node, rowIndex) => {
            positionedNodes.push(
              toPositioned(node, colX, GROUP_ORIGIN_Y + rowIndex * GROUP_ROW_STEP_Y, 'unassigned'),
            );
          });
          groupBands.push({
            key: 'unassigned',
            label: '未割当・共通要素',
            x: colX - 24,
            y: GROUP_BAND_TOP_Y,
            width: GROUP_BAND_WIDTH,
            height: Math.max(180, unassigned.length * GROUP_ROW_STEP_Y + GROUP_BAND_PADDING_BOTTOM),
            accentKind: 'neutral',
          });
        }
      } else {
        const claimNodes = filteredNodes
          .filter((node) => node.kind === 'claim')
          .sort((left, right) => left.id.localeCompare(right.id));
        const nonClaims = filteredNodes.filter((node) => node.kind !== 'claim');

        const membersByClaimId = new Map<string, PerspectiveGraphNodeInput[]>(
          claimNodes.map((claim) => [claim.id, []]),
        );
        const unlinked: PerspectiveGraphNodeInput[] = [];

        for (const node of nonClaims) {
          const directNeighbors = adjacency.get(node.id);
          let ownerClaim = claimNodes.find((claim) => Boolean(directNeighbors?.has(claim.id)));
          if (!ownerClaim && directNeighbors) {
            ownerClaim = claimNodes.find((claim) => {
              for (const midId of directNeighbors) {
                if (adjacency.get(midId)?.has(claim.id)) {
                  return true;
                }
              }
              return false;
            });
          }
          if (ownerClaim) {
            membersByClaimId.get(ownerClaim.id)?.push(node);
          } else {
            unlinked.push(node);
          }
        }

        claimNodes.forEach((claim, colIndex) => {
          const colX = GROUP_ORIGIN_X + colIndex * GROUP_COLUMN_STEP_X;
          const members = (membersByClaimId.get(claim.id) ?? []).sort(compareByKindAndId);
          positionedNodes.push(toPositioned(claim, colX, GROUP_ORIGIN_Y, claim.id));
          members.forEach((member, rowIndex) => {
            positionedNodes.push(
              toPositioned(
                member,
                colX,
                GROUP_ORIGIN_Y + (rowIndex + 1) * GROUP_ROW_STEP_Y,
                claim.id,
              ),
            );
          });
          groupBands.push({
            key: claim.id,
            label: claim.label,
            x: colX - 24,
            y: GROUP_BAND_TOP_Y,
            width: GROUP_BAND_WIDTH,
            height: Math.max(
              180,
              (1 + members.length) * GROUP_ROW_STEP_Y + GROUP_BAND_PADDING_BOTTOM,
            ),
            accentKind: unbackedClaimIds.has(claim.id) ? 'warning' : 'claim',
          });
        });

        if (unlinked.length > 0) {
          unlinked.sort(compareByKindAndId);
          const colX = GROUP_ORIGIN_X + claimNodes.length * GROUP_COLUMN_STEP_X;
          unlinked.forEach((node, rowIndex) => {
            positionedNodes.push(
              toPositioned(
                node,
                colX,
                GROUP_ORIGIN_Y + rowIndex * GROUP_ROW_STEP_Y,
                'unlinked-materials',
              ),
            );
          });
          groupBands.push({
            key: 'unlinked-materials',
            label: '未接続の資料・事実',
            x: colX - 24,
            y: GROUP_BAND_TOP_Y,
            width: GROUP_BAND_WIDTH,
            height: Math.max(180, unlinked.length * GROUP_ROW_STEP_Y + GROUP_BAND_PADDING_BOTTOM),
            accentKind: 'neutral',
          });
        }
      }

      const positionedById = new Map(positionedNodes.map((node) => [node.id, node]));
      const renderedEdges: PerspectiveEdgeRenderItem[] = edges.map((edge) => {
        const fromNode = positionedById.get(edge.fromId);
        const toNode = positionedById.get(edge.toId);
        const direction: GraphEdgeDirection = edge.direction ?? 'directed';
        const anchorMode: GraphEdgeAnchorMode = edge.anchorMode ?? 'auto';
        if (!fromNode || !toNode) {
          return {
            id: edge.id,
            fromId: edge.fromId,
            toId: edge.toId,
            kind: edge.kind,
            label: edge.label,
            direction,
            anchorMode,
            visible: false,
            highlighted: false,
            dimmed: true,
          };
        }
        if (!activeFocusId) {
          return {
            id: edge.id,
            fromId: edge.fromId,
            toId: edge.toId,
            kind: edge.kind,
            label: edge.label,
            direction,
            anchorMode,
            visible: true,
            highlighted: false,
            dimmed: false,
          };
        }
        const isHighlighted =
          edge.fromId === activeFocusId ||
          edge.toId === activeFocusId ||
          (fromNode.highlighted && toNode.highlighted);
        return {
          id: edge.id,
          fromId: edge.fromId,
          toId: edge.toId,
          kind: edge.kind,
          label: edge.label,
          direction,
          anchorMode,
          visible: true,
          highlighted: isHighlighted,
          dimmed: !isHighlighted,
        };
      });

      const { canvasWidth, canvasHeight } = computeCanvasDimensions(positionedNodes, groupBands);
      const urgentDeadlineCount = nodes.filter(
        (node) => node.deadlineUrgency === 'overdue' || node.deadlineUrgency === 'urgent',
      ).length;

      return ok({
        perspective: query.perspective,
        canvasWidth,
        canvasHeight,
        positionedNodes,
        undatedRailItems,
        axisTicks,
        groupBands,
        edges: renderedEdges,
        summary: {
          totalInputNodes: nodes.length,
          visibleCanvasNodes: positionedNodes.length,
          undatedRailCount: undatedRailItems.length,
          inlineRelativeUndatedCount,
          unbackedClaimCount: unbackedClaimIds.size,
          urgentDeadlineCount,
        },
      });
    },

    computeEdgeLabelWidthPx(label: string): number {
      const text = typeof label === 'string' ? label.trim() : '';
      let units = 0;
      for (const ch of Array.from(text)) {
        units += ch.charCodeAt(0) > 0x7f ? 12.5 : 7.5;
      }
      return Math.round(
        Math.min(EDGE_LABEL_MAX_WIDTH_PX, Math.max(EDGE_LABEL_MIN_WIDTH_PX, units + 16)),
      );
    },

    computeRoutedGraphEdges(
      nodes: readonly RoutedNodeGeometryInput[],
      edges: readonly RoutedEdgeInput[],
      options?: RoutedEdgeOptions,
    ): Result<readonly RoutedGraphEdgeGeometry[]> {
      if (!Array.isArray(nodes) || !Array.isArray(edges)) {
        return err('INVALID_INPUT', 'nodes and edges must be arrays.', { field: 'input' });
      }
      const nodeMap = new Map<string, RoutedNodeGeometryInput>();
      for (const n of nodes) {
        if (!n || typeof n.id !== 'string' || !Number.isFinite(n.x) || !Number.isFinite(n.y)) {
          return err('INVALID_INPUT', 'Invalid node geometry input.', { field: 'nodes' });
        }
        nodeMap.set(n.id, n);
      }

      const pitch = options?.parallelPitchPx ?? EDGE_PARALLEL_PITCH_PX;
      const borderMargin = options?.borderMarginPx ?? 16;
      const maxPorts = options?.maxBorderPortsPerSide ?? EDGE_MAX_BORDER_PORTS_PER_SIDE;
      const defaultAnchor: GraphEdgeAnchorMode = options?.defaultAnchorMode ?? 'auto';

      const pairGroups = new Map<string, RoutedEdgeInput[]>();
      for (const edge of edges) {
        if (!nodeMap.has(edge.fromId) || !nodeMap.has(edge.toId)) continue;
        const a = edge.fromId < edge.toId ? edge.fromId : edge.toId;
        const b = edge.fromId < edge.toId ? edge.toId : edge.fromId;
        const pairKey = `${a}\0${b}`;
        const list = pairGroups.get(pairKey) ?? [];
        list.push(edge);
        pairGroups.set(pairKey, list);
      }

      const routed: RoutedGraphEdgeGeometry[] = [];
      const clipToRect = (
        cx: number,
        cy: number,
        hw: number,
        hh: number,
        tx: number,
        ty: number,
      ): Point2D => {
        const dx = tx - cx;
        const dy = ty - cy;
        if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
          return { x: cx + hw, y: cy };
        }
        const scaleX = Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Number.POSITIVE_INFINITY;
        const scaleY = Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Number.POSITIVE_INFINITY;
        const t = Math.min(scaleX, scaleY);
        return { x: cx + dx * t, y: cy + dy * t };
      };

      const computeBorderPortPoint = (
        src: RoutedNodeGeometryInput,
        dst: RoutedNodeGeometryInput,
        portOffset: number,
      ): Point2D => {
        const scx = src.x + src.width / 2;
        const scy = src.y + src.height / 2;
        const dcx = dst.x + dst.width / 2;
        const dcy = dst.y + dst.height / 2;
        const dx = dcx - scx;
        const dy = dcy - scy;
        if (Math.abs(dx) >= Math.abs(dy)) {
          const x = dx >= 0 ? src.x + src.width : src.x;
          const halfSpan = Math.max(0, src.height / 2 - borderMargin);
          const clampedOffset = Math.max(-halfSpan, Math.min(halfSpan, portOffset));
          return { x, y: scy + clampedOffset };
        }
        const y = dy >= 0 ? src.y + src.height : src.y;
        const halfSpan = Math.max(0, src.width / 2 - borderMargin);
        const clampedOffset = Math.max(-halfSpan, Math.min(halfSpan, portOffset));
        return { x: scx + clampedOffset, y };
      };

      for (const group of pairGroups.values()) {
        const sorted = [...group].sort((a, b) => a.id.localeCompare(b.id));
        const total = sorted.length;
        sorted.forEach((edge, index) => {
          const fromNode = nodeMap.get(edge.fromId);
          const toNode = nodeMap.get(edge.toId);
          if (!fromNode || !toNode) return;
          const requestedAnchor = edge.anchorMode ?? defaultAnchor;
          const resolvedAnchorMode: ResolvedEdgeAnchorMode =
            requestedAnchor === 'auto'
              ? total > 1
                ? 'border-port'
                : 'center-clipped'
              : requestedAnchor;

          const centeredIndex = index - (total - 1) / 2;
          const fcx = fromNode.x + fromNode.width / 2;
          const fcy = fromNode.y + fromNode.height / 2;
          const tcx = toNode.x + toNode.width / 2;
          const tcy = toNode.y + toNode.height / 2;
          const rawDx = tcx - fcx;
          const rawDy = tcy - fcy;
          const dist = Math.hypot(rawDx, rawDy);
          // Canonical normal based on sorted endpoints so reverse edges fan on opposite sides
          const isCanonicalOrder = edge.fromId <= edge.toId;
          const cdx = isCanonicalOrder ? rawDx : -rawDx;
          const cdy = isCanonicalOrder ? rawDy : -rawDy;
          const nx = dist > 1e-6 ? -cdy / dist : 0;
          const ny = dist > 1e-6 ? cdx / dist : -1;

          const portStep = total > maxPorts ? (pitch * maxPorts) / total : pitch;
          const portOffset = centeredIndex * portStep;

          let startPoint: Point2D;
          let endPoint: Point2D;
          if (resolvedAnchorMode === 'border-port') {
            startPoint = computeBorderPortPoint(fromNode, toNode, portOffset);
            endPoint = computeBorderPortPoint(toNode, fromNode, portOffset);
          } else {
            startPoint = clipToRect(fcx, fcy, fromNode.width / 2, fromNode.height / 2, tcx, tcy);
            endPoint = clipToRect(tcx, tcy, toNode.width / 2, toNode.height / 2, fcx, fcy);
          }

          const curveOffset = total > 1 ? centeredIndex * pitch * 1.4 : 0;
          const isCurvedFanOut = Math.abs(curveOffset) > 0.5;
          const midX = (startPoint.x + endPoint.x) / 2;
          const midY = (startPoint.y + endPoint.y) / 2;
          const controlPoint: Point2D = {
            x: midX + nx * curveOffset,
            y: midY + ny * curveOffset,
          };
          const svgPathD = isCurvedFanOut
            ? `M ${startPoint.x} ${startPoint.y} Q ${controlPoint.x} ${controlPoint.y} ${endPoint.x} ${endPoint.y}`
            : `M ${startPoint.x} ${startPoint.y} L ${endPoint.x} ${endPoint.y}`;
          const labelPoint: Point2D = {
            x: 0.25 * startPoint.x + 0.5 * controlPoint.x + 0.25 * endPoint.x,
            y: 0.25 * startPoint.y + 0.5 * controlPoint.y + 0.25 * endPoint.y,
          };

          const fullLabel = (edge.label ?? '').trim();
          const codePoints = Array.from(fullLabel);
          const displayLabel =
            codePoints.length > EDGE_LABEL_MAX_DISPLAY_CHARS
              ? `${codePoints.slice(0, EDGE_LABEL_MAX_DISPLAY_CHARS).join('')}…`
              : fullLabel;
          const direction: GraphEdgeDirection = edge.direction ?? 'directed';

          routed.push({
            edgeId: edge.id,
            fromId: edge.fromId,
            toId: edge.toId,
            kind: edge.kind,
            label: fullLabel,
            displayLabel,
            fullLabel,
            direction,
            resolvedAnchorMode,
            isCurvedFanOut,
            startPoint,
            endPoint,
            controlPoint,
            svgPathD,
            labelPoint,
            labelWidthPx: this.computeEdgeLabelWidthPx(displayLabel),
            labelHeightPx: EDGE_LABEL_HEIGHT_PX,
            parallelIndex: index,
            parallelTotal: total,
            hasStartArrow: direction === 'bidirectional',
            hasEndArrow: direction === 'directed' || direction === 'bidirectional',
          });
        });
      }

      // Non-overlapping label vertical resolution
      routed.sort((a, b) => a.labelPoint.y - b.labelPoint.y || a.labelPoint.x - b.labelPoint.x);
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      const adjusted = routed.map((item) => {
        if (!item.displayLabel) return item;
        let ly = item.labelPoint.y;
        const lx = item.labelPoint.x;
        const lw = item.labelWidthPx;
        const lh = item.labelHeightPx;
        let guard = 0;
        while (
          guard < 16 &&
          placed.some(
            (p) =>
              Math.abs(p.x - lx) < (p.w + lw) / 2 + 4 && Math.abs(p.y - ly) < (p.h + lh) / 2 + 2,
          )
        ) {
          ly += lh + 4;
          guard += 1;
        }
        placed.push({ x: lx, y: ly, w: lw, h: lh });
        if (ly === item.labelPoint.y) return item;
        return { ...item, labelPoint: { x: lx, y: ly } };
      });

      return ok(adjusted);
    },

    filterCanvasNodesAndEdges(
      nodes: readonly PerspectiveGraphNodeInput[],
      edges: readonly PerspectiveGraphEdgeInput[],
      filterState: CanvasDualFilterState,
    ): Result<FilteredCanvasGraphResult> {
      if (!Array.isArray(nodes) || !Array.isArray(edges) || !filterState) {
        return err('INVALID_INPUT', 'Invalid arguments for filterCanvasNodesAndEdges.');
      }
      const nodeById = new Map(nodes.map((n) => [n.id, n]));
      const actorNodes = nodes.filter((n) => n.kind === 'actor');
      const actorIdSet = new Set(actorNodes.map((n) => n.id));
      const actorRefById = new Map(actorNodes.map((n) => [n.id, n.refId]));

      // Plan A: project actor references from node.actorIds and edges touching actor nodes
      const projectedActorIdsByNodeId: Record<string, readonly string[]> = {};
      for (const n of nodes) {
        const collected = new Set<string>();
        for (const aid of n.actorIds) {
          collected.add(aid);
        }
        for (const e of edges) {
          if (e.fromId === n.id && actorIdSet.has(e.toId)) {
            collected.add(actorRefById.get(e.toId) ?? e.toId);
          } else if (e.toId === n.id && actorIdSet.has(e.fromId)) {
            collected.add(actorRefById.get(e.fromId) ?? e.fromId);
          }
        }
        projectedActorIdsByNodeId[n.id] = Array.from(collected);
      }

      const kindFilter = new Set(filterState.visibleNodeKinds);
      const edgeKindFilter = new Set(filterState.visibleEdgeKinds);
      const query = filterState.searchQuery.trim().toLowerCase();
      const focusActor = filterState.focusActorId?.trim() || null;

      const visibleNodeIds: string[] = [];
      const visibleNodeSet = new Set<string>();
      for (const n of nodes) {
        if (n.kind === 'actor' && !filterState.showActorNodesOnMap) continue;
        if (kindFilter.size > 0 && !kindFilter.has(n.kind)) continue;
        if (query.length > 0) {
          const hay = `${n.label} ${n.refId} ${n.description ?? ''}`.toLowerCase();
          if (!hay.includes(query)) continue;
        }
        if (focusActor) {
          const proj = projectedActorIdsByNodeId[n.id] ?? [];
          const matchesSelf = n.id === focusActor || n.refId === focusActor;
          const matchesProj =
            proj.includes(focusActor) ||
            n.actorIds.includes(focusActor) ||
            proj.some((aid) => nodeById.get(focusActor)?.refId === aid);
          if (!matchesSelf && !matchesProj) continue;
        }
        visibleNodeIds.push(n.id);
        visibleNodeSet.add(n.id);
      }

      const visibleEdgeIds: string[] = [];
      for (const e of edges) {
        if (!visibleNodeSet.has(e.fromId) || !visibleNodeSet.has(e.toId)) continue;
        if (edgeKindFilter.size > 0 && !edgeKindFilter.has(e.kind)) continue;
        visibleEdgeIds.push(e.id);
      }

      return ok({
        visibleNodeIds,
        visibleEdgeIds,
        projectedActorIdsByNodeId,
        nodeShownCount: visibleNodeIds.length,
        nodeTotalCount: nodes.length,
        edgeShownCount: visibleEdgeIds.length,
        edgeTotalCount: edges.length,
      });
    },

    exportFilteredGraphMermaid(input: {
      readonly nodes: readonly PerspectiveGraphNodeInput[];
      readonly edges: readonly PerspectiveGraphEdgeInput[];
      readonly filterState?: CanvasDualFilterState;
      readonly includeFilteredOut?: boolean;
    }): Result<string> {
      if (!input || !Array.isArray(input.nodes) || !Array.isArray(input.edges)) {
        return err('INVALID_INPUT', 'nodes and edges arrays are required.');
      }
      const escapeLabel = (raw: string): string =>
        raw
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, "'")
          .replace(/\|/g, '/')
          .replace(/\r?\n/g, ' ')
          .trim();

      const sanitizeId = (raw: string): string => raw.replace(/[^A-Za-z0-9_]/g, '_');

      let nodeSet = new Set(input.nodes.map((n) => n.id));
      let edgeSet = new Set(input.edges.map((e) => e.id));
      if (input.filterState && !input.includeFilteredOut) {
        const filtered = this.filterCanvasNodesAndEdges(
          input.nodes,
          input.edges,
          input.filterState,
        );
        if (!filtered.ok) return filtered;
        nodeSet = new Set(filtered.value.visibleNodeIds);
        edgeSet = new Set(filtered.value.visibleEdgeIds);
      }

      const lines: string[] = ['flowchart LR'];
      for (const n of input.nodes) {
        if (!nodeSet.has(n.id)) continue;
        lines.push(`  ${sanitizeId(n.id)}["${escapeLabel(n.refId)}: ${escapeLabel(n.label)}"]`);
      }
      for (const e of input.edges) {
        if (!edgeSet.has(e.id)) continue;
        const fromId = sanitizeId(e.fromId);
        const toId = sanitizeId(e.toId);
        const direction: GraphEdgeDirection = e.direction ?? 'directed';
        const arrow =
          direction === 'bidirectional' ? '<-->' : direction === 'undirected' ? '---' : '-->';
        const edgeLabel = escapeLabel(e.label?.trim() || e.kind);
        lines.push(`  ${fromId} ${arrow}|"${edgeLabel}"| ${toId}`);
      }
      return ok(lines.join('\n'));
    },

    projectTimelinePerspectiveViewModel(input: {
      readonly nodes: readonly PerspectiveGraphNodeInput[];
      readonly edges?: readonly PerspectiveGraphEdgeInput[];
      readonly granularity: TimelineZoomGranularity;
      readonly filterKinds?: readonly PerspectiveNodeKind[];
      readonly filterActorId?: string | null;
      readonly searchQuery?: string;
    }): Result<TimelinePerspectiveViewModel> {
      if (!input || !Array.isArray(input.nodes)) {
        return err('INVALID_INPUT', 'nodes array is required.');
      }
      if (!VALID_GRANULARITIES.has(input.granularity)) {
        return err('INVALID_INPUT', 'Unsupported TimelineZoomGranularity.');
      }
      if (input.edges !== undefined) {
        if (!Array.isArray(input.edges)) {
          return err('INVALID_INPUT', 'edges must be an array.', { field: 'edges' });
        }
        const seenEdgeIds = new Set<string>();
        for (const e of input.edges) {
          if (!e || typeof e.id !== 'string' || e.id.trim().length === 0) {
            return err('INVALID_INPUT', 'Each edge must have a non-empty id.', { field: 'edges' });
          }
          if (seenEdgeIds.has(e.id)) {
            return err('DUPLICATE_ENTITY', `Duplicate edge id: ${e.id}`, { field: 'edges' });
          }
          seenEdgeIds.add(e.id);
          if (!VALID_EDGE_KINDS.has(e.kind)) {
            return err('INVALID_INPUT', `Unsupported edge kind: ${String(e.kind)}`, {
              field: 'edges',
            });
          }
        }
      }

      const kindSet =
        input.filterKinds && input.filterKinds.length > 0 ? new Set(input.filterKinds) : null;
      const actorFilter = input.filterActorId?.trim() || null;
      const query = (input.searchQuery ?? '').trim().toLowerCase();

      const matches = (node: PerspectiveGraphNodeInput): boolean => {
        if (kindSet && !kindSet.has(node.kind)) return false;
        if (actorFilter && !node.actorIds.includes(actorFilter)) return false;
        if (query.length > 0) {
          const hay = `${node.label} ${node.refId} ${node.description ?? ''}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      };

      const refIdByNodeId = new Map<string, string>();
      const labelByRefId = new Map<string, string>();
      const nodeById = new Map<string, PerspectiveGraphNodeInput>();
      const nodeByRefId = new Map<string, PerspectiveGraphNodeInput>();
      for (const n of input.nodes) {
        refIdByNodeId.set(n.id, n.refId);
        labelByRefId.set(n.refId, n.label);
        labelByRefId.set(n.id, n.label);
        nodeById.set(n.id, n);
        nodeByRefId.set(n.refId, n);
      }

      const titleByRefIdRecord: Record<string, string> = {};
      for (const [k, v] of labelByRefId) {
        titleByRefIdRecord[k] = v;
      }

      const filtered = input.nodes.filter(matches);
      const pinnedContexts: TimelinePinnedContextItem[] = filtered
        .filter((n) => n.kind === 'context')
        .sort((a, b) => a.refId.localeCompare(b.refId))
        .map((n) => ({
          id: n.id,
          refId: n.refId,
          title: n.label,
          description: n.description ?? '',
          category: n.contextCategory ?? 'unset',
          ...(n.periodNote ? { periodNote: n.periodNote } : {}),
          actorIds: n.actorIds,
        }));

      const nonContexts = filtered.filter((n) => n.kind !== 'context');

      // Resolve effective TemporalExpression & canonical date for every filtered node
      const exprByNodeId = new Map<string, TemporalExpression>();
      const resolvedDateByNodeId = new Map<string, string | null>();
      for (const n of filtered) {
        const legacyInput = {
          legacyDateText: n.canonicalDateYmd,
          legacyDisplayLabel: n.displayDateLabel,
          legacyAnchorPrevId: n.afterNodeId
            ? (refIdByNodeId.get(n.afterNodeId) ?? n.afterNodeId)
            : null,
          legacyAnchorNextId: n.beforeNodeId
            ? (refIdByNodeId.get(n.beforeNodeId) ?? n.beforeNodeId)
            : null,
        };
        let effectiveExpr: TemporalExpression;
        if (n.temporalExpression && multiScaleTimelineEngine.validateTemporalExpression) {
          const validRes = multiScaleTimelineEngine.validateTemporalExpression(
            n.temporalExpression,
            n.refId,
          );
          effectiveExpr = validRes.ok
            ? validRes.value
            : (multiScaleTimelineEngine.resolveEffectiveTemporalExpression?.(legacyInput) ?? {
                kind: 'unknown',
              });
        } else {
          effectiveExpr = multiScaleTimelineEngine.resolveEffectiveTemporalExpression?.(
            legacyInput,
          ) ?? { kind: 'unknown' };
        }
        exprByNodeId.set(n.id, effectiveExpr);
        if (isRelativeTemporalKind(effectiveExpr.kind) || effectiveExpr.kind === 'unknown') {
          resolvedDateByNodeId.set(n.id, null);
        } else if (n.canonicalDateYmd && isValidCalendarYmd(n.canonicalDateYmd)) {
          resolvedDateByNodeId.set(n.id, n.canonicalDateYmd);
        } else {
          resolvedDateByNodeId.set(n.id, deriveCanonicalYmdFromCalendarExpr(effectiveExpr));
        }
      }

      // Filter strictly to temporal-sync edges (timeline-next / causes) among filtered non-context nodes
      const nonContextIdSet = new Set(nonContexts.map((n) => n.id));
      const temporalEdges: Array<{ readonly fromNodeId: string; readonly toNodeId: string }> = [];
      for (const e of input.edges ?? []) {
        if (!RELATIVE_ORDERING_EDGE_KINDS.has(e.kind)) continue;
        const fromNode = nodeById.get(e.fromId) ?? nodeByRefId.get(e.fromId);
        const toNode = nodeById.get(e.toId) ?? nodeByRefId.get(e.toId);
        if (!fromNode || !toNode || fromNode.id === toNode.id) continue;
        if (!nonContextIdSet.has(fromNode.id) || !nonContextIdSet.has(toNode.id)) continue;
        temporalEdges.push({ fromNodeId: fromNode.id, toNodeId: toNode.id });
      }

      const calendarDatedNodes = nonContexts.filter(
        (n) => (resolvedDateByNodeId.get(n.id) ?? null) !== null,
      );

      // Range nodes: nonContexts with relative expression + context nodes that explicitly have relative temporalExpression
      const explicitRelativeNodes = filtered.filter((n) => {
        const expr = exprByNodeId.get(n.id);
        if (!expr || !isRelativeTemporalKind(expr.kind)) return false;
        if (n.kind === 'context') {
          return n.temporalExpression !== undefined && n.temporalExpression !== null;
        }
        return true;
      });
      const explicitRelativeIdSet = new Set(explicitRelativeNodes.map((n) => n.id));

      const buildBaseEntry = (
        n: PerspectiveGraphNodeInput,
        overrides: Partial<TimelineEntryItem>,
      ): TimelineEntryItem => {
        const expr = exprByNodeId.get(n.id);
        return {
          id: n.id,
          refId: n.refId,
          kind: n.kind,
          title: n.label,
          description: n.description ?? '',
          canonicalDateYmd: overrides.canonicalDateYmd ?? null,
          ...(n.displayDateLabel !== undefined ? { displayDateLabel: n.displayDateLabel } : {}),
          ...(n.endDateYmd !== undefined ? { endDateYmd: n.endDateYmd } : {}),
          ...(n.partySide !== undefined ? { partySide: n.partySide } : {}),
          actorIds: n.actorIds,
          deadlineUrgency: n.deadlineUrgency ?? 'none',
          ...(expr ? { temporalExpression: expr } : {}),
          ...overrides,
        };
      };

      // Case 1: Calendar axis mode
      if (calendarDatedNodes.length > 0) {
        const sortedDated = [...calendarDatedNodes].sort((a, b) => {
          const da = resolvedDateByNodeId.get(a.id) ?? '';
          const db = resolvedDateByNodeId.get(b.id) ?? '';
          return da.localeCompare(db) || compareByKindAndId(a, b);
        });
        const dayByRefId = new Map<string, number>();
        for (const n of sortedDated) {
          const ymd = resolvedDateByNodeId.get(n.id);
          if (ymd) {
            const d = parseStrictYmdUtcDay(ymd);
            if (d !== null) {
              dayByRefId.set(n.refId, d);
              dayByRefId.set(n.id, d);
            }
          }
        }

        const bucketMap = new Map<string, TimelineEntryItem[]>();
        for (const n of sortedDated) {
          const ymd = resolvedDateByNodeId.get(n.id) as string;
          const key = bucketKeyForDate(ymd, input.granularity);
          const list = bucketMap.get(key) ?? [];
          list.push(
            buildBaseEntry(n, {
              canonicalDateYmd: ymd,
              isUncertaintyRange: false,
            }),
          );
          bucketMap.set(key, list);
        }

        const datedBuckets: TimelineBucketGroup[] = [...bucketMap.keys()]
          .sort((a, b) => a.localeCompare(b))
          .map((key) => ({
            bucketKey: key,
            label: key,
            items: bucketMap.get(key) ?? [],
          }));

        const resolveBoundDay = (bound: TemporalBound, edge: 'lower' | 'upper'): number | null => {
          if (bound.kind === 'date') return parseTemporalBoundUtcDay(bound, edge);
          return dayByRefId.get(bound.refId) ?? null;
        };

        // Also promote undated non-context nodes participating in temporalEdges into rangeItems if they have no expression
        const synthesizedExprByNodeId = new Map<string, TemporalExpression>();
        for (const n of nonContexts) {
          if ((resolvedDateByNodeId.get(n.id) ?? null) !== null) continue;
          if (explicitRelativeIdSet.has(n.id)) continue;
          const prevs = temporalEdges
            .filter((e) => e.toNodeId === n.id)
            .map((e) => refIdByNodeId.get(e.fromNodeId))
            .filter((r): r is string => Boolean(r));
          const nexts = temporalEdges
            .filter((e) => e.fromNodeId === n.id)
            .map((e) => refIdByNodeId.get(e.toNodeId))
            .filter((r): r is string => Boolean(r));
          if (prevs.length > 0 && nexts.length > 0) {
            synthesizedExprByNodeId.set(n.id, {
              kind: 'between',
              lower: { kind: 'entity', refId: prevs[0] as string },
              upper: { kind: 'entity', refId: nexts[0] as string },
            });
          } else if (prevs.length > 0) {
            synthesizedExprByNodeId.set(n.id, {
              kind: 'after',
              lower: { kind: 'entity', refId: prevs[0] as string },
            });
          } else if (nexts.length > 0) {
            synthesizedExprByNodeId.set(n.id, {
              kind: 'before',
              upper: { kind: 'entity', refId: nexts[0] as string },
            });
          }
        }

        const allRangeNodes = [
          ...explicitRelativeNodes,
          ...nonContexts.filter((n) => synthesizedExprByNodeId.has(n.id)),
        ].sort(compareByKindAndId);
        const allRangeIdSet = new Set(allRangeNodes.map((n) => n.id));

        const rangeItems: TimelineEntryItem[] = allRangeNodes.map((n) => {
          const expr =
            synthesizedExprByNodeId.get(n.id) ?? (exprByNodeId.get(n.id) as TemporalExpression);
          const rangeDisplayLabel =
            multiScaleTimelineEngine.formatTemporalExpressionLabel?.(expr, titleByRefIdRecord) ??
            '時期・順序未指定';
          let hasTemporalConflict = false;
          let temporalConflictNote: string | null = null;
          if (expr.kind === 'between') {
            const ld = resolveBoundDay(expr.lower, 'lower');
            const ud = resolveBoundDay(expr.upper, 'upper');
            if (ld !== null && ud !== null && ld > ud) {
              hasTemporalConflict = true;
              temporalConflictNote = '開始境界が終了境界より後の日時になっています。';
            }
          }
          return buildBaseEntry(n, {
            canonicalDateYmd: null,
            temporalExpression: expr,
            isUncertaintyRange: true,
            rangeDisplayLabel,
            inferredRangeLabel: rangeDisplayLabel,
            hasTemporalConflict,
            temporalConflictNote,
          });
        });

        const undatedItems: TimelineEntryItem[] = nonContexts
          .filter(
            (n) => (resolvedDateByNodeId.get(n.id) ?? null) === null && !allRangeIdSet.has(n.id),
          )
          .sort(compareByKindAndId)
          .map((n) => buildBaseEntry(n, { canonicalDateYmd: null, isUncertaintyRange: false }));

        return ok({
          granularity: input.granularity,
          axisMode: 'calendar',
          pinnedContexts,
          datedBuckets,
          rangeItems,
          undatedItems,
          totalItemCount: input.nodes.length,
          filteredItemCount: filtered.length,
        });
      }

      // Case 2: Zero calendar dates, but has temporalEdges or relative temporalExpressions -> relative-order axis
      if (temporalEdges.length > 0 || explicitRelativeNodes.length > 0) {
        // Backbone nodes: nonContexts involved in temporalEdges OR referenced as entity anchor by explicitRelativeNodes,
        // excluding nodes that are themselves explicit relative range items
        const backboneIdSet = new Set<string>();
        for (const e of temporalEdges) {
          if (!explicitRelativeIdSet.has(e.fromNodeId)) backboneIdSet.add(e.fromNodeId);
          if (!explicitRelativeIdSet.has(e.toNodeId)) backboneIdSet.add(e.toNodeId);
        }
        for (const rn of explicitRelativeNodes) {
          const expr = exprByNodeId.get(rn.id);
          for (const anchorRef of extractAnchorRefIdsFromExpr(expr)) {
            const target = nodeByRefId.get(anchorRef) ?? nodeById.get(anchorRef);
            if (target && nonContextIdSet.has(target.id) && !explicitRelativeIdSet.has(target.id)) {
              backboneIdSet.add(target.id);
            }
          }
        }

        const backboneNodes = nonContexts
          .filter((n) => backboneIdSet.has(n.id))
          .sort(compareByKindAndId);
        const adj = new Map<string, string[]>();
        const inDegree = new Map<string, number>();
        for (const n of backboneNodes) {
          adj.set(n.id, []);
          inDegree.set(n.id, 0);
        }
        for (const e of temporalEdges) {
          if (!backboneIdSet.has(e.fromNodeId) || !backboneIdSet.has(e.toNodeId)) continue;
          const list = adj.get(e.fromNodeId);
          if (list && !list.includes(e.toNodeId)) {
            list.push(e.toNodeId);
            inDegree.set(e.toNodeId, (inDegree.get(e.toNodeId) ?? 0) + 1);
          }
        }

        // Deterministic Kahn topological sort with longest-path step assignment
        const stepByNodeId = new Map<string, number>();
        const cyclicNodeIds = new Set<string>();
        const queue: PerspectiveGraphNodeInput[] = backboneNodes
          .filter((n) => (inDegree.get(n.id) ?? 0) === 0)
          .sort(compareByKindAndId);
        for (const n of queue) {
          stepByNodeId.set(n.id, 1);
        }
        const visited = new Set<string>();
        while (queue.length > 0) {
          const curr = queue.shift() as PerspectiveGraphNodeInput;
          visited.add(curr.id);
          const currStep = stepByNodeId.get(curr.id) ?? 1;
          const nexts = (adj.get(curr.id) ?? [])
            .map((id) => nodeById.get(id))
            .filter((n): n is PerspectiveGraphNodeInput => Boolean(n))
            .sort(compareByKindAndId);
          for (const nxt of nexts) {
            const prevMax = stepByNodeId.get(nxt.id) ?? 1;
            stepByNodeId.set(nxt.id, Math.max(prevMax, currStep + 1));
            const rem = (inDegree.get(nxt.id) ?? 1) - 1;
            inDegree.set(nxt.id, rem);
            if (rem === 0) {
              queue.push(nxt);
              queue.sort(compareByKindAndId);
            }
          }
        }

        // Cycle fallback: never drop nodes, flag conflict, assign deterministic sequential steps
        const unvisited = backboneNodes.filter((n) => !visited.has(n.id)).sort(compareByKindAndId);
        let fallbackStep = stepByNodeId.size > 0 ? Math.max(...stepByNodeId.values()) + 1 : 1;
        for (const n of unvisited) {
          cyclicNodeIds.add(n.id);
          stepByNodeId.set(n.id, fallbackStep);
          fallbackStep += 1;
        }

        const stepByRefId = new Map<string, number>();
        const stepBuckets = new Map<number, TimelineEntryItem[]>();
        for (const n of backboneNodes) {
          const step = stepByNodeId.get(n.id) ?? 1;
          stepByRefId.set(n.refId, step);
          stepByRefId.set(n.id, step);
          const isCyclic = cyclicNodeIds.has(n.id);
          const list = stepBuckets.get(step) ?? [];
          list.push(
            buildBaseEntry(n, {
              canonicalDateYmd: null,
              displayDateLabel: `順序 ${step}`,
              relativeOrderStep: step,
              isUncertaintyRange: false,
              hasTemporalConflict: isCyclic,
              temporalConflictNote: isCyclic
                ? '時系列の前後関係に循環（矛盾）が検出されました。'
                : null,
            }),
          );
          stepBuckets.set(step, list);
        }

        const datedBuckets: TimelineBucketGroup[] = [...stepBuckets.keys()]
          .sort((a, b) => a - b)
          .map((step) => ({
            bucketKey: `order-${String(step).padStart(4, '0')}`,
            label: `順序 ${step}`,
            items: (stepBuckets.get(step) ?? []).sort((a, b) => a.refId.localeCompare(b.refId)),
          }));

        const rangeItems: TimelineEntryItem[] = [...explicitRelativeNodes]
          .sort(compareByKindAndId)
          .map((n) => {
            const expr = exprByNodeId.get(n.id) as TemporalExpression;
            const rangeDisplayLabel =
              multiScaleTimelineEngine.formatTemporalExpressionLabel?.(expr, titleByRefIdRecord) ??
              '時期・順序未指定';
            let hasTemporalConflict = false;
            let temporalConflictNote: string | null = null;
            if (
              expr.kind === 'between' &&
              expr.lower.kind === 'entity' &&
              expr.upper.kind === 'entity'
            ) {
              const ls = stepByRefId.get(expr.lower.refId);
              const us = stepByRefId.get(expr.upper.refId);
              if (ls !== undefined && us !== undefined && ls > us) {
                hasTemporalConflict = true;
                temporalConflictNote = '開始基準が終了基準より後の順序になっています。';
              }
            }
            return buildBaseEntry(n, {
              canonicalDateYmd: null,
              temporalExpression: expr,
              isUncertaintyRange: true,
              rangeDisplayLabel,
              inferredRangeLabel: rangeDisplayLabel,
              hasTemporalConflict,
              temporalConflictNote,
            });
          });

        const undatedItems: TimelineEntryItem[] = nonContexts
          .filter((n) => !backboneIdSet.has(n.id) && !explicitRelativeIdSet.has(n.id))
          .sort(compareByKindAndId)
          .map((n) => buildBaseEntry(n, { canonicalDateYmd: null, isUncertaintyRange: false }));

        return ok({
          granularity: input.granularity,
          axisMode: 'relative-order',
          pinnedContexts,
          datedBuckets,
          rangeItems,
          undatedItems,
          totalItemCount: input.nodes.length,
          filteredItemCount: filtered.length,
        });
      }

      // Case 3: Empty (all items completely isolated)
      const undatedItems: TimelineEntryItem[] = nonContexts
        .sort(compareByKindAndId)
        .map((n) => buildBaseEntry(n, { canonicalDateYmd: null, isUncertaintyRange: false }));

      return ok({
        granularity: input.granularity,
        axisMode: 'empty',
        pinnedContexts,
        datedBuckets: [],
        rangeItems: [],
        undatedItems,
        totalItemCount: input.nodes.length,
        filteredItemCount: filtered.length,
      });
    },

    projectActorRelationPerspectiveViewModel(input: {
      readonly actors: readonly Omit<ActorPerspectiveCardItem, 'linkedItemCount'>[];
      readonly nodes: readonly PerspectiveGraphNodeInput[];
      readonly edges: readonly PerspectiveGraphEdgeInput[];
      readonly selectedActorId?: string | null;
    }): Result<ActorRelationPerspectiveViewModel> {
      if (
        !input ||
        !Array.isArray(input.actors) ||
        !Array.isArray(input.nodes) ||
        !Array.isArray(input.edges)
      ) {
        return err('INVALID_INPUT', 'actors, nodes, and edges arrays are required.');
      }
      const actorIdSet = new Set(input.actors.map((a) => a.actorId));
      const actorById = new Map(input.actors.map((a) => [a.actorId, a]));

      // Map graph nodeId -> actorId if node represents an actor
      const nodeIdToActorId = new Map<string, string>();
      for (const n of input.nodes) {
        if (n.kind === 'actor') {
          if (actorIdSet.has(n.refId)) nodeIdToActorId.set(n.id, n.refId);
          else if (actorIdSet.has(n.id)) nodeIdToActorId.set(n.id, n.id);
        }
      }

      const linkedActivitiesByActor = new Map<string, ActorLinkedActivityItem[]>();
      for (const a of input.actors) {
        linkedActivitiesByActor.set(a.actorId, []);
      }
      for (const n of input.nodes) {
        if (n.kind === 'actor') continue;
        const connectedActors = new Set<string>();
        for (const aid of n.actorIds) {
          if (actorIdSet.has(aid)) connectedActors.add(aid);
        }
        for (const e of input.edges) {
          if (e.fromId === n.id) {
            const aid = nodeIdToActorId.get(e.toId);
            if (aid) connectedActors.add(aid);
          } else if (e.toId === n.id) {
            const aid = nodeIdToActorId.get(e.fromId);
            if (aid) connectedActors.add(aid);
          }
        }
        for (const aid of connectedActors) {
          linkedActivitiesByActor.get(aid)?.push({
            nodeId: n.id,
            refId: n.refId,
            kind: n.kind,
            title: n.label,
            description: n.description ?? '',
            canonicalDateYmd: n.canonicalDateYmd,
          });
        }
      }

      const relations: ActorPerspectiveRelationItem[] = [];
      for (const e of input.edges) {
        const fromActor =
          nodeIdToActorId.get(e.fromId) ?? (actorIdSet.has(e.fromId) ? e.fromId : undefined);
        const toActor =
          nodeIdToActorId.get(e.toId) ?? (actorIdSet.has(e.toId) ? e.toId : undefined);
        if (!fromActor || !toActor || fromActor === toActor) continue;
        relations.push({
          id: e.id,
          fromActorId: fromActor,
          toActorId: toActor,
          kind: e.kind,
          label: (e.label ?? '').trim() || e.kind,
          direction: e.direction ?? 'directed',
        });
      }

      const relationTouchCount = new Map<string, number>();
      for (const r of relations) {
        relationTouchCount.set(r.fromActorId, (relationTouchCount.get(r.fromActorId) ?? 0) + 1);
        relationTouchCount.set(r.toActorId, (relationTouchCount.get(r.toActorId) ?? 0) + 1);
      }

      const actors: ActorPerspectiveCardItem[] = input.actors.map((a) => ({
        ...a,
        linkedItemCount: (linkedActivitiesByActor.get(a.actorId) ?? []).length,
      }));

      // Cycle-safe org tree construction
      const childrenByParent = new Map<string, string[]>();
      const parentOf = new Map<string, string>();
      for (const a of input.actors) {
        if (a.parentActorId && actorIdSet.has(a.parentActorId) && a.parentActorId !== a.actorId) {
          parentOf.set(a.actorId, a.parentActorId);
        }
      }
      for (const r of relations) {
        if (r.kind === 'hierarchy' && !parentOf.has(r.toActorId) && r.fromActorId !== r.toActorId) {
          parentOf.set(r.toActorId, r.fromActorId);
        }
      }
      for (const [childId, parentId] of parentOf) {
        const list = childrenByParent.get(parentId) ?? [];
        list.push(childId);
        childrenByParent.set(parentId, list);
      }

      const visitedInTree = new Set<string>();
      const buildTreeNode = (
        actorId: string,
        depth: number,
        stack: Set<string>,
      ): ActorOrgTreeNode => {
        const actor = actorById.get(actorId);
        visitedInTree.add(actorId);
        stack.add(actorId);
        const childIds = (childrenByParent.get(actorId) ?? []).filter((cid) => !stack.has(cid));
        const children = childIds.map((cid) => buildTreeNode(cid, depth + 1, stack));
        stack.delete(actorId);
        return {
          actorId,
          displayName: actor?.displayName ?? actorId,
          roleLabel: actor?.roleLabel ?? '',
          kindLabel: actor?.kindLabel ?? '',
          depth,
          children,
        };
      };

      const orgTreeRoots: ActorOrgTreeNode[] = [];
      for (const a of input.actors) {
        if (!parentOf.has(a.actorId)) {
          orgTreeRoots.push(buildTreeNode(a.actorId, 0, new Set()));
        }
      }
      // Handle pure cycles deterministically
      for (const a of input.actors) {
        if (!visitedInTree.has(a.actorId)) {
          orgTreeRoots.push(buildTreeNode(a.actorId, 0, new Set()));
        }
      }

      const relationMatrixCells: ActorRelationMatrixCell[] = [];
      for (const from of input.actors) {
        for (const to of input.actors) {
          if (from.actorId === to.actorId) continue;
          const cellRelations = relations.filter(
            (r) =>
              (r.fromActorId === from.actorId && r.toActorId === to.actorId) ||
              (r.direction !== 'directed' &&
                r.fromActorId === to.actorId &&
                r.toActorId === from.actorId),
          );
          if (cellRelations.length > 0) {
            relationMatrixCells.push({
              fromActorId: from.actorId,
              toActorId: to.actorId,
              relations: cellRelations,
            });
          }
        }
      }

      const orphanActorIds = actors
        .filter((a) => a.linkedItemCount === 0 && (relationTouchCount.get(a.actorId) ?? 0) === 0)
        .map((a) => a.actorId);

      const selectedActorId =
        input.selectedActorId && actorIdSet.has(input.selectedActorId)
          ? input.selectedActorId
          : null;

      return ok({
        actors,
        relations,
        orgTreeRoots,
        relationMatrixCells,
        selectedActorId,
        selectedActorActivities: selectedActorId
          ? (linkedActivitiesByActor.get(selectedActorId) ?? [])
          : [],
        orphanActorIds,
      });
    },

    projectClaimsMatrixPerspectiveViewModel(input: {
      readonly claims: readonly ClaimMatrixItemInput[];
      readonly nodes: readonly PerspectiveGraphNodeInput[];
      readonly edges: readonly PerspectiveGraphEdgeInput[];
    }): Result<ClaimsMatrixPerspectiveViewModel> {
      if (
        !input ||
        !Array.isArray(input.claims) ||
        !Array.isArray(input.nodes) ||
        !Array.isArray(input.edges)
      ) {
        return err('INVALID_INPUT', 'claims, nodes, and edges arrays are required.');
      }
      const nodeById = new Map(input.nodes.map((n) => [n.id, n]));
      const nodeByRefId = new Map(input.nodes.map((n) => [n.refId, n]));
      const claimById = new Map(input.claims.map((c) => [c.claimId, c]));
      const claimByNodeId = new Map<string, ClaimMatrixItemInput>();
      for (const c of input.claims) {
        if (c.nodeId) claimByNodeId.set(c.nodeId, c);
        const matchNode = nodeByRefId.get(c.claimId);
        if (matchNode) claimByNodeId.set(matchNode.id, c);
      }

      const contradictionPairs: ClaimContradictionPair[] = [];
      const opposingByClaimId = new Map<string, Set<string>>();
      for (const e of input.edges) {
        if (e.kind !== 'contradicts') continue;
        const fromClaim = claimByNodeId.get(e.fromId) ?? claimById.get(e.fromId);
        const toClaim = claimByNodeId.get(e.toId) ?? claimById.get(e.toId);
        if (!fromClaim || !toClaim || fromClaim.claimId === toClaim.claimId) continue;

        const aSet = opposingByClaimId.get(fromClaim.claimId) ?? new Set();
        aSet.add(toClaim.claimId);
        opposingByClaimId.set(fromClaim.claimId, aSet);
        const bSet = opposingByClaimId.get(toClaim.claimId) ?? new Set();
        bSet.add(fromClaim.claimId);
        opposingByClaimId.set(toClaim.claimId, bSet);

        const selfClaim =
          fromClaim.side === 'self-claim'
            ? fromClaim
            : toClaim.side === 'self-claim'
              ? toClaim
              : fromClaim;
        const oppClaim = selfClaim === fromClaim ? toClaim : fromClaim;
        contradictionPairs.push({
          edgeId: e.id,
          selfClaimId: selfClaim.claimId,
          opponentClaimId: oppClaim.claimId,
          label: (e.label ?? '').trim() || '矛盾・反論',
        });
      }

      const buildRow = (c: ClaimMatrixItemInput): ClaimMatrixRow => {
        const refMap = new Map<string, ClaimMatrixBackingRef>();
        for (const refId of c.linkedRefs) {
          const n = nodeByRefId.get(refId) ?? nodeById.get(refId);
          if (n) {
            refMap.set(n.refId, { refId: n.refId, kind: n.kind, label: n.label });
          }
        }
        const claimNodeId = c.nodeId ?? nodeByRefId.get(c.claimId)?.id;
        if (claimNodeId) {
          for (const e of input.edges) {
            if (e.kind === 'contradicts') continue;
            const neighborId =
              e.fromId === claimNodeId ? e.toId : e.toId === claimNodeId ? e.fromId : null;
            if (!neighborId) continue;
            const neighbor = nodeById.get(neighborId);
            if (neighbor && neighbor.kind !== 'claim') {
              refMap.set(neighbor.refId, {
                refId: neighbor.refId,
                kind: neighbor.kind,
                label: neighbor.label,
              });
            }
          }
        }
        const backingRefs = [...refMap.values()];
        // REQ-150 strict 5-kind objective backing rule ('fact' & 'context' alone do NOT satisfy)
        const hasObjectiveBacking = backingRefs.some((r) => OBJECTIVE_BACKING_KINDS.has(r.kind));
        return {
          claimId: c.claimId,
          ...(c.nodeId ? { nodeId: c.nodeId } : {}),
          side: c.side,
          title: c.title,
          statement: c.statement,
          admissionStatus: c.admissionStatus,
          ...(c.rebuttalNote ? { rebuttalNote: c.rebuttalNote } : {}),
          backingRefs,
          opposingClaimIds: [...(opposingByClaimId.get(c.claimId) ?? [])],
          hasObjectiveBacking,
          actorIds: c.actorIds,
        };
      };

      const rows = input.claims.map(buildRow);
      const selfClaims = rows.filter((r) => r.side === 'self-claim');
      const opponentClaims = rows.filter((r) => r.side === 'opponent-allegation');
      const neutralClaims = rows.filter((r) => r.side === 'neutral');
      const unbackedClaimIds = rows.filter((r) => !r.hasObjectiveBacking).map((r) => r.claimId);
      const disputedCount = rows.filter((r) => r.admissionStatus === 'denied').length;

      return ok({
        selfClaims,
        opponentClaims,
        neutralClaims,
        contradictionPairs,
        unbackedClaimIds,
        disputedCount,
        totalClaimCount: rows.length,
      });
    },

    computeGraphicalTimelineLayout(
      input: GraphicalTimelineLayoutInput,
    ): Result<GraphicalTimelineLayoutResult> {
      if (!input || typeof input !== 'object' || !input.viewModel) {
        return err('INVALID_INPUT', 'viewModel is required.', { field: 'viewModel' });
      }
      if (input.swimlaneGroupBy !== 'actor' && input.swimlaneGroupBy !== 'kind') {
        return err('INVALID_INPUT', 'swimlaneGroupBy must be actor or kind.', {
          field: 'swimlaneGroupBy',
        });
      }
      const viewportWidth = input.viewportWidthPx ?? 1200;
      if (
        typeof viewportWidth !== 'number' ||
        !Number.isFinite(viewportWidth) ||
        viewportWidth <= 0
      ) {
        return err('INVALID_INPUT', 'viewportWidthPx must be a positive finite number.', {
          field: 'viewportWidthPx',
        });
      }
      const zoomStart = input.zoomStartRatio ?? 0;
      const zoomEnd = input.zoomEndRatio ?? 1;
      if (
        typeof zoomStart !== 'number' ||
        !Number.isFinite(zoomStart) ||
        zoomStart < 0 ||
        zoomStart >= 1
      ) {
        return err('INVALID_INPUT', 'zoomStartRatio must be in [0, 1).', {
          field: 'zoomStartRatio',
        });
      }
      if (
        typeof zoomEnd !== 'number' ||
        !Number.isFinite(zoomEnd) ||
        zoomEnd <= zoomStart ||
        zoomEnd > 1
      ) {
        return err('INVALID_INPUT', 'zoomEndRatio must be in (zoomStartRatio, 1].', {
          field: 'zoomEndRatio',
        });
      }
      const todayYmd =
        input.todayYmd === undefined || input.todayYmd === null ? null : input.todayYmd.trim();
      if (todayYmd !== null && todayYmd.length > 0 && parseStrictYmdUtcDay(todayYmd) === null) {
        return err('INVALID_INPUT', 'todayYmd must be a valid YYYY-MM-DD date.', {
          field: 'todayYmd',
        });
      }
      const gapThresholdDays = input.gapCompressThresholdDays ?? 90;
      if (
        typeof gapThresholdDays !== 'number' ||
        !Number.isFinite(gapThresholdDays) ||
        gapThresholdDays <= 0
      ) {
        return err('INVALID_INPUT', 'gapCompressThresholdDays must be positive.', {
          field: 'gapCompressThresholdDays',
        });
      }

      const laneLabelWidthPx = 176;
      const rightPadPx = 48;
      const headerHeightPx = 48;
      const cardWidthPx = 168;
      const cardHeightPx = 56;
      const bandHeightPx = 38;
      const cardGapYPx = 12;
      const lanePadYPx = 16;
      const ganttRowHeightPx = 28;
      const ganttTrackTopY = headerHeightPx + 10;

      const allBucketItems = input.viewModel.datedBuckets.flatMap((bucket) => bucket.items);
      const rangeItems = input.viewModel.rangeItems ?? [];

      const allCalendarItems = allBucketItems
        .filter((item): item is TimelineEntryItem & { readonly canonicalDateYmd: string } => {
          return (
            typeof item.canonicalDateYmd === 'string' &&
            parseStrictYmdUtcDay(item.canonicalDateYmd) !== null
          );
        })
        .sort(
          (a, b) =>
            a.canonicalDateYmd.localeCompare(b.canonicalDateYmd) ||
            a.refId.localeCompare(b.refId) ||
            a.id.localeCompare(b.id),
        );

      const resolvedAxisMode: TimelineAxisMode =
        allCalendarItems.length > 0
          ? 'calendar'
          : input.viewModel.axisMode === 'relative-order' ||
              allBucketItems.length > 0 ||
              rangeItems.length > 0
            ? 'relative-order'
            : 'empty';

      const emptyDensityBins: GraphicalTimelineDensityBin[] = Array.from(
        { length: 24 },
        (_, i) => ({
          binIndex: i,
          startRatio: i / 24,
          endRatio: (i + 1) / 24,
          count: 0,
          normalizedHeight: 0,
          label: '',
        }),
      );

      if (resolvedAxisMode === 'empty') {
        return ok({
          svgWidth: Math.max(800, Math.round(viewportWidth)),
          svgHeight: 260,
          laneLabelWidthPx,
          ganttTrackTopY,
          ganttTrackHeightPx: 0,
          minDateYmd: null,
          maxDateYmd: null,
          axisTicks: [],
          gapBreaks: [],
          referenceLines: [],
          ganttSpans: [],
          swimlanes: [],
          crossLaneArrows: [],
          densityBins: emptyDensityBins,
          verticalSplitEntries: [],
          axisMode: 'empty',
          uncertaintyBands: [],
          verticalSplitRangeEntries: [],
        });
      }

      const zoomSpan = zoomEnd - zoomStart;
      const basePlotWidth = Math.max(680, viewportWidth - laneLabelWidthPx - rightPadPx);
      const plotWidth = Math.max(basePlotWidth, Math.round(basePlotWidth / zoomSpan));
      const svgWidth = Math.round(laneLabelWidthPx + plotWidth + rightPadPx);
      const plotLeftX = laneLabelWidthPx + 24;
      const maxCardRightX = svgWidth - 16;
      const effectiveCardWidthPx = Math.max(
        1,
        Math.min(cardWidthPx, Math.max(80, maxCardRightX - plotLeftX)),
      );
      const plotMaxCardStartX = Math.max(plotLeftX, maxCardRightX - effectiveCardWidthPx);
      const usablePlotSpanPx = Math.max(1, plotMaxCardStartX - plotLeftX);

      let minDateYmd: string | null = null;
      let maxDateYmd: string | null = null;
      const axisTicks: GraphicalTimelineAxisTick[] = [];
      const gapBreaks: GraphicalTimelineGapBreak[] = [];
      const referenceLines: GraphicalTimelineReferenceLine[] = [];
      const ganttSpans: GraphicalTimelineGanttSpan[] = [];
      let densityBins: GraphicalTimelineDensityBin[] = emptyDensityBins;
      let backboneItems: readonly TimelineEntryItem[] = [];
      let mapItemToX: (item: TimelineEntryItem) => number;
      let mapDateBoundToX: (bound: TemporalBound, edge: 'lower' | 'upper') => number | null = () =>
        null;
      const verticalSplitEntries: GraphicalTimelineSplitEntry[] = [];
      const entryDayByIndex: Array<number | null> = [];

      if (resolvedAxisMode === 'calendar') {
        backboneItems = allCalendarItems;
        const dayNumbers = allCalendarItems.map(
          (it) => parseStrictYmdUtcDay(it.canonicalDateYmd) as number,
        );
        for (const it of allCalendarItems) {
          if (it.endDateYmd && parseStrictYmdUtcDay(it.endDateYmd) !== null) {
            dayNumbers.push(parseStrictYmdUtcDay(it.endDateYmd) as number);
          }
        }
        if (todayYmd && todayYmd.length > 0) {
          const td = parseStrictYmdUtcDay(todayYmd);
          if (td !== null) dayNumbers.push(td);
        }

        const minDay = Math.min(...dayNumbers);
        const maxDay = Math.max(...dayNumbers);
        const totalSpanDays = Math.max(1, maxDay - minDay);
        minDateYmd = formatUtcDayToYmd(minDay);
        maxDateYmd = formatUtcDayToYmd(maxDay);

        const sortedUniqueDays = [...new Set(dayNumbers)].sort((a, b) => a - b);
        interface TimeSegment {
          readonly fromDay: number;
          readonly toDay: number;
          readonly isGap: boolean;
          readonly widthWeight: number;
        }
        const segments: TimeSegment[] = [];
        for (let i = 0; i < sortedUniqueDays.length - 1; i += 1) {
          const a = sortedUniqueDays[i] as number;
          const b = sortedUniqueDays[i + 1] as number;
          const delta = b - a;
          if (delta > gapThresholdDays) {
            segments.push({
              fromDay: a,
              toDay: b,
              isGap: true,
              widthWeight: Math.min(
                gapThresholdDays * 0.45,
                Math.max(24, Math.log2(delta + 1) * 10),
              ),
            });
          } else {
            segments.push({ fromDay: a, toDay: b, isGap: false, widthWeight: Math.max(1, delta) });
          }
        }
        const totalWeight = Math.max(
          1,
          segments.reduce((sum, s) => sum + s.widthWeight, 0),
        );

        const mapDayToX = (day: number): number => {
          if (segments.length === 0 || day <= minDay) {
            return plotLeftX;
          }
          if (day >= maxDay) {
            return plotMaxCardStartX;
          }
          let acc = 0;
          for (const seg of segments) {
            if (day <= seg.toDay) {
              const localRatio =
                seg.toDay > seg.fromDay ? (day - seg.fromDay) / (seg.toDay - seg.fromDay) : 0;
              const globalRatio = (acc + seg.widthWeight * localRatio) / totalWeight;
              return Math.round(plotLeftX + globalRatio * usablePlotSpanPx);
            }
            acc += seg.widthWeight;
          }
          return plotMaxCardStartX;
        };

        mapItemToX = (item: TimelineEntryItem): number => {
          const day = item.canonicalDateYmd ? parseStrictYmdUtcDay(item.canonicalDateYmd) : null;
          return day !== null ? mapDayToX(day) : plotLeftX;
        };
        mapDateBoundToX = (bound: TemporalBound, edge: 'lower' | 'upper'): number | null => {
          const day = parseTemporalBoundUtcDay(bound, edge);
          return day !== null ? mapDayToX(day) : null;
        };

        let segAcc = 0;
        segments.forEach((seg, idx) => {
          if (seg.isGap) {
            const x1 = plotLeftX + (segAcc / totalWeight) * usablePlotSpanPx;
            const x2 = plotLeftX + ((segAcc + seg.widthWeight) / totalWeight) * usablePlotSpanPx;
            const gapDays = seg.toDay - seg.fromDay;
            gapBreaks.push({
              id: `gap-${idx}`,
              xPx: Math.round(x1),
              widthPx: Math.max(28, Math.round(x2 - x1)),
              fromDateYmd: formatUtcDayToYmd(seg.fromDay),
              toDateYmd: formatUtcDayToYmd(seg.toDay),
              elapsedLabel: formatElapsedDaysLabel(gapDays),
            });
          }
          segAcc += seg.widthWeight;
        });

        const granularity = input.viewModel.granularity;
        const minDateParts = formatUtcDayToYmd(minDay).split('-').map(Number);
        const maxDateParts = formatUtcDayToYmd(maxDay).split('-').map(Number);
        const startYear = minDateParts[0] ?? 2000;
        const startMonth = minDateParts[1] ?? 1;
        const endYear = maxDateParts[0] ?? startYear;
        const endMonth = maxDateParts[1] ?? startMonth;
        const spansMultipleYears = startYear !== endYear;

        const seenTickKeys = new Set<string>();
        const pushCalendarTick = (day: number, label: string, keySuffix: string): void => {
          const clampedDay = Math.max(minDay, Math.min(maxDay, day));
          const dateYmd = formatUtcDayToYmd(clampedDay);
          const key = `${granularity}-${keySuffix}-${dateYmd}`;
          if (seenTickKeys.has(key)) {
            return;
          }
          seenTickKeys.add(key);
          axisTicks.push({
            key,
            label,
            xPx: mapDayToX(clampedDay),
            dateYmd,
          });
        };

        if (granularity === 'year') {
          const yearSpan = Math.max(0, endYear - startYear);
          const yearStep = yearSpan > 14 ? Math.ceil(yearSpan / 12) : 1;
          for (let y = startYear; y <= endYear; y += yearStep) {
            const boundaryDay = parseStrictYmdUtcDay(`${String(y).padStart(4, '0')}-01-01`);
            const tickDay =
              boundaryDay !== null ? Math.max(minDay, Math.min(maxDay, boundaryDay)) : minDay;
            pushCalendarTick(tickDay, `${y}年`, String(y));
          }
          if (axisTicks.length === 0 || axisTicks[axisTicks.length - 1]?.label !== `${endYear}年`) {
            pushCalendarTick(maxDay, `${endYear}年`, String(endYear));
          }
        } else if (granularity === 'month') {
          const totalMonths = (endYear - startYear) * 12 + (endMonth - startMonth) + 1;
          const monthStep = totalMonths > 20 ? Math.ceil(totalMonths / 16) : 1;
          for (let offset = 0; offset < totalMonths; offset += monthStep) {
            const absMonth = startYear * 12 + (startMonth - 1) + offset;
            const y = Math.floor(absMonth / 12);
            const m = (absMonth % 12) + 1;
            const boundaryYmd = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
            const boundaryDay = parseStrictYmdUtcDay(boundaryYmd);
            const tickDay =
              boundaryDay !== null ? Math.max(minDay, Math.min(maxDay, boundaryDay)) : minDay;
            pushCalendarTick(tickDay, `${y}年${m}月`, `${y}-${m}`);
          }
          const endLabel = `${endYear}年${endMonth}月`;
          if (axisTicks[axisTicks.length - 1]?.label !== endLabel) {
            pushCalendarTick(maxDay, endLabel, `${endYear}-${endMonth}-end`);
          }
        } else {
          // 'day' | 'detail'
          const totalMonths = Math.max(1, (endYear - startYear) * 12 + (endMonth - startMonth) + 1);
          const targetDayTicks = Math.min(
            36,
            Math.max(totalMonths + 4, Math.min(totalSpanDays + 1, 18)),
          );
          const count = Math.max(2, targetDayTicks);
          for (let i = 0; i < count; i += 1) {
            const day = Math.round(minDay + (totalSpanDays * i) / Math.max(1, count - 1));
            const ymd = formatUtcDayToYmd(day);
            const parts = ymd.split('-').map(Number);
            const y = parts[0] ?? startYear;
            const m = parts[1] ?? 1;
            const d = parts[2] ?? 1;
            const label = spansMultipleYears ? `${y}/${m}/${d}` : `${m}/${d}`;
            pushCalendarTick(day, label, String(i));
          }
        }

        if (todayYmd && todayYmd.length > 0) {
          const td = parseStrictYmdUtcDay(todayYmd);
          if (td !== null) {
            referenceLines.push({
              id: 'ref-today',
              kind: 'today',
              xPx: mapDayToX(td),
              label: `基準日 ${todayYmd}`,
              dateYmd: todayYmd,
            });
          }
        }
        for (const it of allCalendarItems) {
          if (it.kind !== 'deadline') continue;
          const dd = parseStrictYmdUtcDay(it.canonicalDateYmd);
          if (dd === null) continue;
          referenceLines.push({
            id: `ref-deadline-${it.id}`,
            kind: 'deadline',
            xPx: mapDayToX(dd),
            label: `期限: ${it.title}`,
            dateYmd: it.canonicalDateYmd,
            urgency: it.deadlineUrgency,
          });
        }

        const ganttItems = allCalendarItems.filter(
          (it) =>
            it.kind === 'agreement' ||
            (typeof it.endDateYmd === 'string' && it.endDateYmd.trim().length > 0),
        );
        ganttItems.forEach((it, idx) => {
          const startDay = parseStrictYmdUtcDay(it.canonicalDateYmd) as number;
          const parsedEnd =
            typeof it.endDateYmd === 'string' && it.endDateYmd.trim().length > 0
              ? parseStrictYmdUtcDay(it.endDateYmd.trim())
              : null;
          const ongoingEnd = parsedEnd === null;
          const endDay = ongoingEnd ? maxDay : Math.max(startDay, parsedEnd);
          const rawStartX = mapDayToX(startDay);
          const rawEndX = mapDayToX(endDay);
          const desiredWidth = Math.max(48, rawEndX - rawStartX);
          const maxSpanWidth = Math.max(1, maxCardRightX - plotLeftX);
          const boundedWidth = Math.min(desiredWidth, maxSpanWidth);
          const startX = Math.max(plotLeftX, Math.min(rawStartX, maxCardRightX - boundedWidth));
          const widthPx = Math.max(1, Math.min(boundedWidth, svgWidth - startX));
          const startLabel = it.displayDateLabel ?? it.canonicalDateYmd;
          ganttSpans.push({
            id: it.id,
            refId: it.refId,
            kind: it.kind,
            title: it.title,
            startX,
            widthPx,
            rowIndex: idx,
            yPx: ganttTrackTopY + idx * ganttRowHeightPx,
            periodLabel: ongoingEnd ? `${startLabel}〜継続` : `${startLabel}〜${it.endDateYmd}`,
            ongoingEnd,
          });
        });

        const binCounts = new Array<number>(24).fill(0);
        for (const it of allCalendarItems) {
          const day = parseStrictYmdUtcDay(it.canonicalDateYmd) as number;
          const ratio = (day - minDay) / totalSpanDays;
          const binIdx = Math.min(23, Math.max(0, Math.floor(ratio * 24)));
          binCounts[binIdx] = (binCounts[binIdx] ?? 0) + 1;
        }
        const maxBinCount = Math.max(1, ...binCounts);
        densityBins = binCounts.map((count, binIndex) => {
          const startRatio = binIndex / 24;
          const endRatio = (binIndex + 1) / 24;
          const binDay = Math.round(minDay + startRatio * totalSpanDays);
          return {
            binIndex,
            startRatio,
            endRatio,
            count,
            normalizedHeight: count / maxBinCount,
            label: formatUtcDayToYmd(binDay).slice(0, 7),
          };
        });

        let prevDay: number | null = null;
        for (const it of allCalendarItems) {
          const day = parseStrictYmdUtcDay(it.canonicalDateYmd) as number;
          const delta = prevDay === null ? null : day - prevDay;
          const isLongGap = delta !== null && delta > gapThresholdDays;
          const elapsedGapLabel =
            delta !== null && delta > 0 ? formatElapsedDaysLabel(delta) : null;
          prevDay = day;
          const side: 'left' | 'right' | 'center' =
            it.partySide === 'opponent' ? 'right' : it.partySide === 'neutral' ? 'center' : 'left';
          verticalSplitEntries.push({
            item: it,
            side,
            elapsedGapLabel,
            isLongGap,
            dateLabel: it.displayDateLabel ?? it.canonicalDateYmd,
          });
          entryDayByIndex.push(day);
        }
      } else {
        // Relative-order axis mode (zero calendar dates)
        const sortedRelative = [...allBucketItems].sort(
          (a, b) =>
            (a.relativeOrderStep ?? 1) - (b.relativeOrderStep ?? 1) ||
            a.refId.localeCompare(b.refId) ||
            a.id.localeCompare(b.id),
        );
        backboneItems = sortedRelative;
        const distinctSteps =
          sortedRelative.length > 0
            ? [...new Set(sortedRelative.map((it) => it.relativeOrderStep ?? 1))].sort(
                (a, b) => a - b,
              )
            : [1, 2];
        const minStep = distinctSteps[0] ?? 1;
        const maxStep = distinctSteps[distinctSteps.length - 1] ?? minStep;
        const stepSpan = Math.max(1, maxStep - minStep);

        const mapStepToX = (step: number): number => {
          if (maxStep <= minStep) return plotLeftX;
          const ratio = Math.max(0, Math.min(1, (step - minStep) / stepSpan));
          return Math.round(plotLeftX + ratio * usablePlotSpanPx);
        };
        mapItemToX = (item: TimelineEntryItem): number => mapStepToX(item.relativeOrderStep ?? 1);

        for (const step of distinctSteps) {
          axisTicks.push({
            key: `order-${step}`,
            label: `順序 ${step}`,
            xPx: mapStepToX(step),
            dateYmd: '',
          });
        }

        const binCounts = new Array<number>(24).fill(0);
        for (const it of sortedRelative) {
          const step = it.relativeOrderStep ?? 1;
          const ratio = maxStep <= minStep ? 0 : (step - minStep) / stepSpan;
          const binIdx = Math.min(23, Math.max(0, Math.floor(ratio * 24)));
          binCounts[binIdx] = (binCounts[binIdx] ?? 0) + 1;
        }
        const maxBinCount = Math.max(1, ...binCounts);
        densityBins = binCounts.map((count, binIndex) => {
          const startRatio = binIndex / 24;
          const endRatio = (binIndex + 1) / 24;
          const approxStep = Math.round(minStep + startRatio * stepSpan);
          return {
            binIndex,
            startRatio,
            endRatio,
            count,
            normalizedHeight: count / maxBinCount,
            label: `順序 ${approxStep}`,
          };
        });

        for (const it of sortedRelative) {
          const side: 'left' | 'right' | 'center' =
            it.partySide === 'opponent' ? 'right' : it.partySide === 'neutral' ? 'center' : 'left';
          const step = it.relativeOrderStep ?? 1;
          verticalSplitEntries.push({
            item: it,
            side,
            elapsedGapLabel: null,
            isLongGap: false,
            dateLabel: it.displayDateLabel ?? `順序 ${step}`,
          });
          entryDayByIndex.push(null);
        }
      }

      const ganttTrackHeightPx =
        ganttSpans.length > 0 ? ganttSpans.length * ganttRowHeightPx + 12 : 0;

      // Group both backbone items and range items into swimlanes
      const laneOrder: string[] = [];
      const lanePointsMap = new Map<string, TimelineEntryItem[]>();
      const laneRangesMap = new Map<string, TimelineEntryItem[]>();
      const laneLabelMap = new Map<string, string>();
      const actorNames = input.actorNamesById ?? {};

      const resolveLane = (
        it: TimelineEntryItem,
      ): { readonly laneId: string; readonly label: string } => {
        if (input.swimlaneGroupBy === 'actor') {
          const primaryActor = it.actorIds[0];
          if (primaryActor) {
            return { laneId: primaryActor, label: actorNames[primaryActor] ?? primaryActor };
          }
          return { laneId: '__unassigned__', label: '未割当・共通' };
        }
        return { laneId: it.kind, label: PERSPECTIVE_KIND_LABELS[it.kind] ?? it.kind };
      };

      const ensureLane = (laneId: string, label: string): void => {
        if (!lanePointsMap.has(laneId)) {
          laneOrder.push(laneId);
          lanePointsMap.set(laneId, []);
          laneRangesMap.set(laneId, []);
          laneLabelMap.set(laneId, label);
        }
      };

      for (const it of backboneItems) {
        const { laneId, label } = resolveLane(it);
        ensureLane(laneId, label);
        lanePointsMap.get(laneId)?.push(it);
      }
      for (const it of rangeItems) {
        const { laneId, label } = resolveLane(it);
        ensureLane(laneId, label);
        laneRangesMap.get(laneId)?.push(it);
      }

      // Precompute backbone X positions by refId & nodeId so uncertaintyBands can reference anchors across lanes
      const anchorXByRefId = new Map<string, number>();
      const anchorXByNodeId = new Map<string, number>();
      for (const it of backboneItems) {
        const xPx = Math.max(plotLeftX, Math.min(mapItemToX(it), plotMaxCardStartX));
        anchorXByRefId.set(it.refId, xPx);
        anchorXByNodeId.set(it.id, xPx);
      }

      const resolveBoundX = (bound: TemporalBound, edge: 'lower' | 'upper'): number | null => {
        if (bound.kind === 'entity') {
          return anchorXByRefId.get(bound.refId) ?? anchorXByNodeId.get(bound.refId) ?? null;
        }
        return mapDateBoundToX(bound, edge);
      };

      const swimlanes: GraphicalTimelineSwimlane[] = [];
      const uncertaintyBands: GraphicalTimelineUncertaintyBand[] = [];
      const eventCenterById = new Map<string, Point2D>();
      let cursorY = ganttTrackTopY + ganttTrackHeightPx + 14;
      const bandMinX = laneLabelWidthPx + 8;
      const bandMaxX = svgWidth - 8;
      const bandSpanPx = Math.max(24, bandMaxX - bandMinX);

      laneOrder.forEach((laneId, laneIndex) => {
        const points = lanePointsMap.get(laneId) ?? [];
        const laneRanges = laneRangesMap.get(laneId) ?? [];
        const pointRowRightEdgeX: number[] = [];
        const positionedEvents: GraphicalTimelinePositionedEvent[] = [];

        for (const it of points) {
          const xPx = Math.max(plotLeftX, Math.min(mapItemToX(it), plotMaxCardStartX));
          const widthPx = Math.max(1, Math.min(effectiveCardWidthPx, svgWidth - xPx));
          let assignedRow = -1;
          for (let r = 0; r < pointRowRightEdgeX.length; r += 1) {
            if ((pointRowRightEdgeX[r] ?? Number.NEGATIVE_INFINITY) + 10 <= xPx) {
              assignedRow = r;
              break;
            }
          }
          if (assignedRow === -1) {
            assignedRow = pointRowRightEdgeX.length;
            pointRowRightEdgeX.push(xPx + widthPx);
          } else {
            pointRowRightEdgeX[assignedRow] = xPx + widthPx;
          }
          const yPx = cursorY + lanePadYPx + assignedRow * (cardHeightPx + cardGapYPx);
          positionedEvents.push({
            item: it,
            xPx,
            yPx,
            widthPx,
            heightPx: cardHeightPx,
            staggerRow: assignedRow,
            laneId,
          });
          eventCenterById.set(it.id, {
            x: xPx + widthPx / 2,
            y: yPx + cardHeightPx / 2,
          });
        }

        const pointRowCount = pointRowRightEdgeX.length;
        const pointAreaHeightPx =
          pointRowCount > 0 ? pointRowCount * cardHeightPx + (pointRowCount - 1) * cardGapYPx : 0;

        // Place uncertainty bands below point rows (staggerRow >= pointRowCount guarantees 0 collision)
        const bandRowRightEdgeX: number[] = [];
        const bandTopBaseY =
          cursorY + lanePadYPx + (pointAreaHeightPx > 0 ? pointAreaHeightPx + cardGapYPx : 0);

        for (const it of laneRanges) {
          const expr = it.temporalExpression;
          if (!expr || !isRelativeTemporalKind(expr.kind)) continue;
          const anchorRefIds = extractAnchorRefIdsFromExpr(expr);
          let openStart = false;
          let openEnd = false;
          let rawStart = bandMinX;
          let rawEnd = bandMaxX;
          let hasConflict = Boolean(it.hasTemporalConflict);
          let conflictNote = it.temporalConflictNote ?? null;

          if (expr.kind === 'between') {
            const lx = resolveBoundX(expr.lower, 'lower');
            const ux = resolveBoundX(expr.upper, 'upper');
            if (lx !== null && ux !== null) {
              if (lx > ux) {
                hasConflict = true;
                conflictNote = conflictNote ?? '開始境界が終了境界より後になっています。';
                rawStart = ux;
                rawEnd = Math.max(ux + 48, lx + Math.min(effectiveCardWidthPx, 48));
              } else {
                rawStart = lx;
                rawEnd = Math.max(lx + 48, ux + Math.min(effectiveCardWidthPx, 48));
              }
            } else if (lx !== null) {
              rawStart = lx;
              rawEnd = Math.min(bandMaxX, lx + Math.max(84, Math.round(bandSpanPx * 0.25)));
            } else if (ux !== null) {
              rawEnd = Math.max(bandMinX + 48, ux);
              rawStart = Math.max(bandMinX, rawEnd - Math.max(84, Math.round(bandSpanPx * 0.25)));
            } else {
              rawStart = bandMinX + Math.round(bandSpanPx * 0.15);
              rawEnd = bandMaxX - Math.round(bandSpanPx * 0.15);
            }
          } else if (expr.kind === 'after') {
            openEnd = true;
            const lx = resolveBoundX(expr.lower, 'lower');
            rawStart = lx !== null ? lx : bandMinX;
            rawEnd = bandMaxX;
          } else if (expr.kind === 'before') {
            openStart = true;
            const ux = resolveBoundX(expr.upper, 'upper');
            rawStart = bandMinX;
            rawEnd = ux !== null ? Math.max(bandMinX + 48, ux) : bandMaxX;
          } else if (expr.kind === 'around') {
            const ax = resolveBoundX(expr.anchor, 'lower');
            const centerX = ax !== null ? ax : Math.round(bandMinX + bandSpanPx / 2);
            const halfW = Math.max(44, Math.min(96, Math.round(bandSpanPx * 0.12)));
            rawStart = centerX - halfW;
            rawEnd = centerX + halfW;
          } else {
            continue;
          }

          // Strict SVG horizontal containment clamp: laneLabelWidthPx <= startX && startX + widthPx <= svgWidth && widthPx > 0
          const availableSpan = Math.max(1, svgWidth - laneLabelWidthPx);
          const minBandW = Math.min(36, availableSpan);
          let startX = Math.max(laneLabelWidthPx, Math.min(Math.round(rawStart), svgWidth - 1));
          let endX = Math.max(startX + 1, Math.min(Math.round(rawEnd), svgWidth));
          if (endX - startX < minBandW) {
            startX = Math.max(laneLabelWidthPx, Math.min(startX, svgWidth - minBandW));
            endX = Math.min(svgWidth, startX + minBandW);
          }
          const widthPx = Math.max(1, endX - startX);

          let bandSubRow = -1;
          for (let r = 0; r < bandRowRightEdgeX.length; r += 1) {
            if ((bandRowRightEdgeX[r] ?? Number.NEGATIVE_INFINITY) + 10 <= startX) {
              bandSubRow = r;
              break;
            }
          }
          if (bandSubRow === -1) {
            bandSubRow = bandRowRightEdgeX.length;
            bandRowRightEdgeX.push(startX + widthPx);
          } else {
            bandRowRightEdgeX[bandSubRow] = startX + widthPx;
          }

          const staggerRow = pointRowCount + bandSubRow;
          const yPx = bandTopBaseY + bandSubRow * (bandHeightPx + cardGapYPx);
          uncertaintyBands.push({
            id: `band-${it.id}`,
            item: it,
            laneId,
            rangeKind: expr.kind,
            startX,
            endX: startX + widthPx,
            widthPx,
            yPx,
            heightPx: bandHeightPx,
            staggerRow,
            openStart,
            openEnd,
            rangeLabel:
              it.rangeDisplayLabel ??
              multiScaleTimelineEngine.formatTemporalExpressionLabel?.(expr) ??
              '時期・順序未指定',
            anchorRefIds,
            hasConflict,
            conflictNote,
          });
        }

        const bandRowCount = bandRowRightEdgeX.length;
        const bandAreaHeightPx =
          bandRowCount > 0 ? bandRowCount * bandHeightPx + (bandRowCount - 1) * cardGapYPx : 0;
        const totalRows = Math.max(1, pointRowCount + bandRowCount);
        const contentHeightPx =
          pointAreaHeightPx > 0 && bandAreaHeightPx > 0
            ? pointAreaHeightPx + cardGapYPx + bandAreaHeightPx
            : Math.max(cardHeightPx, pointAreaHeightPx + bandAreaHeightPx);
        const heightPx = lanePadYPx * 2 + contentHeightPx;

        swimlanes.push({
          laneId,
          label: laneLabelMap.get(laneId) ?? laneId,
          laneIndex,
          yPx: cursorY,
          heightPx,
          rowCount: totalRows,
          events: positionedEvents,
        });
        cursorY += heightPx + 8;
      });

      const crossLaneArrows: GraphicalTimelineCrossLaneArrow[] = [];
      for (const e of input.edges ?? []) {
        const fromPt = eventCenterById.get(e.fromId);
        const toPt = eventCenterById.get(e.toId);
        if (!fromPt || !toPt || e.fromId === e.toId) continue;
        const c1x = fromPt.x + (toPt.x - fromPt.x) * 0.45;
        const c1y = fromPt.y;
        const c2x = fromPt.x + (toPt.x - fromPt.x) * 0.55;
        const c2y = toPt.y;
        crossLaneArrows.push({
          edgeId: e.id,
          fromNodeId: e.fromId,
          toNodeId: e.toId,
          kind: e.kind,
          label: (e.label ?? '').trim() || e.kind,
          x1: Math.round(fromPt.x),
          y1: Math.round(fromPt.y),
          x2: Math.round(toPt.x),
          y2: Math.round(toPt.y),
          svgPathD: `M ${Math.round(fromPt.x)} ${Math.round(fromPt.y)} C ${Math.round(c1x)} ${Math.round(c1y)}, ${Math.round(c2x)} ${Math.round(c2y)}, ${Math.round(toPt.x)} ${Math.round(toPt.y)}`,
        });
      }

      // Compute verticalSplitRangeEntries with deterministic coveredEntryIds
      const entryIndexByRefId = new Map<string, number>();
      const entryIndexByNodeId = new Map<string, number>();
      verticalSplitEntries.forEach((entry, idx) => {
        entryIndexByRefId.set(entry.item.refId, idx);
        entryIndexByNodeId.set(entry.item.id, idx);
      });

      const resolveSplitBoundIndex = (
        bound: TemporalBound,
        edge: 'lower' | 'upper',
      ): number | null => {
        if (bound.kind === 'entity') {
          return entryIndexByRefId.get(bound.refId) ?? entryIndexByNodeId.get(bound.refId) ?? null;
        }
        if (resolvedAxisMode !== 'calendar' || verticalSplitEntries.length === 0) return null;
        const boundDay = parseTemporalBoundUtcDay(bound, edge);
        if (boundDay === null) return null;
        if (edge === 'lower') {
          for (let i = 0; i < entryDayByIndex.length; i += 1) {
            const d = entryDayByIndex[i];
            if (d !== null && d !== undefined && d >= boundDay) return i;
          }
          return null;
        }
        for (let i = entryDayByIndex.length - 1; i >= 0; i -= 1) {
          const d = entryDayByIndex[i];
          if (d !== null && d !== undefined && d <= boundDay) return i;
        }
        return null;
      };

      const verticalSplitRangeEntries: GraphicalTimelineSplitRangeEntry[] = [];
      for (const it of rangeItems) {
        const expr = it.temporalExpression;
        if (!expr || !isRelativeTemporalKind(expr.kind)) continue;
        const anchorRefIds = extractAnchorRefIdsFromExpr(expr);
        let coveredEntryIds: string[] = [];
        let hasConflict = Boolean(it.hasTemporalConflict);
        let conflictNote = it.temporalConflictNote ?? null;

        if (expr.kind === 'between') {
          const li = resolveSplitBoundIndex(expr.lower, 'lower');
          const ui = resolveSplitBoundIndex(expr.upper, 'upper');
          if (li !== null && ui !== null) {
            if (li > ui) {
              hasConflict = true;
              conflictNote = conflictNote ?? '開始境界が終了境界より後になっています。';
            }
            const lo = Math.min(li, ui);
            const hi = Math.max(li, ui);
            coveredEntryIds = verticalSplitEntries.slice(lo, hi + 1).map((e) => e.item.id);
          } else if (li !== null) {
            const entry = verticalSplitEntries[li];
            coveredEntryIds = entry ? [entry.item.id] : [];
          } else if (ui !== null) {
            const entry = verticalSplitEntries[ui];
            coveredEntryIds = entry ? [entry.item.id] : [];
          }
        } else if (expr.kind === 'after') {
          const li = resolveSplitBoundIndex(expr.lower, 'lower');
          if (li !== null) {
            coveredEntryIds = verticalSplitEntries.slice(li).map((e) => e.item.id);
          }
        } else if (expr.kind === 'before') {
          const ui = resolveSplitBoundIndex(expr.upper, 'upper');
          if (ui !== null) {
            coveredEntryIds = verticalSplitEntries.slice(0, ui + 1).map((e) => e.item.id);
          }
        } else if (expr.kind === 'around') {
          const ai = resolveSplitBoundIndex(expr.anchor, 'lower');
          if (ai !== null) {
            const entry = verticalSplitEntries[ai];
            coveredEntryIds = entry ? [entry.item.id] : [];
          }
        } else {
          continue;
        }

        const side: 'left' | 'right' | 'center' =
          it.partySide === 'opponent' ? 'right' : it.partySide === 'neutral' ? 'center' : 'left';
        verticalSplitRangeEntries.push({
          item: it,
          side,
          rangeKind: expr.kind,
          rangeLabel:
            it.rangeDisplayLabel ??
            multiScaleTimelineEngine.formatTemporalExpressionLabel?.(expr) ??
            '時期・順序未指定',
          coveredEntryIds,
          anchorRefIds,
          hasConflict,
          conflictNote,
        });
      }

      return ok({
        svgWidth,
        svgHeight: Math.max(260, cursorY + 24),
        laneLabelWidthPx,
        ganttTrackTopY,
        ganttTrackHeightPx,
        minDateYmd,
        maxDateYmd,
        axisTicks,
        gapBreaks,
        referenceLines,
        ganttSpans,
        swimlanes,
        crossLaneArrows,
        densityBins,
        verticalSplitEntries,
        axisMode: resolvedAxisMode,
        uncertaintyBands,
        verticalSplitRangeEntries,
      });
    },

    computeGraphicalActorRelationLayout(
      input: GraphicalActorRelationLayoutInput,
    ): Result<GraphicalActorRelationLayoutResult> {
      if (!input || typeof input !== 'object' || !input.viewModel) {
        return err('INVALID_INPUT', 'viewModel is required.', { field: 'viewModel' });
      }
      const viewportWidth = input.viewportWidthPx ?? 1200;
      if (
        typeof viewportWidth !== 'number' ||
        !Number.isFinite(viewportWidth) ||
        viewportWidth <= 0
      ) {
        return err('INVALID_INPUT', 'viewportWidthPx must be a positive finite number.', {
          field: 'viewportWidthPx',
        });
      }
      if (input.collapsedBranchIds !== undefined) {
        if (
          !Array.isArray(input.collapsedBranchIds) ||
          input.collapsedBranchIds.some((id) => typeof id !== 'string')
        ) {
          return err('INVALID_INPUT', 'collapsedBranchIds must be an array of strings.', {
            field: 'collapsedBranchIds',
          });
        }
      }

      const vm = input.viewModel;
      const actors = vm.actors;
      const relations = vm.relations;
      const actorById = new Map(actors.map((a) => [a.actorId, a]));
      const actorIdSet = new Set(actors.map((a) => a.actorId));
      const orphanSet = new Set(vm.orphanActorIds);
      const collapsedSet = new Set(input.collapsedBranchIds ?? []);
      const selectedActorId =
        input.selectedActorId && actorIdSet.has(input.selectedActorId)
          ? input.selectedActorId
          : vm.selectedActorId && actorIdSet.has(vm.selectedActorId)
            ? vm.selectedActorId
            : (actors[0]?.actorId ?? null);

      if (actors.length === 0) {
        return ok({
          orgChart: {
            svgWidth: Math.max(800, Math.round(viewportWidth)),
            svgHeight: 240,
            enclosureBoxes: [],
            nodeBoxes: [],
            elbowConnectors: [],
          },
          sociogram: {
            svgWidth: Math.max(800, Math.round(viewportWidth)),
            svgHeight: 240,
            factionZones: [],
            nodes: [],
            edges: [],
          },
          egoNetwork: {
            svgWidth: Math.max(800, Math.round(viewportWidth)),
            svgHeight: 240,
            centerActorId: null,
            centerX: 400,
            centerY: 120,
            innerRingRadiusPx: 140,
            outerRingRadiusPx: 240,
            nodes: [],
            edges: [],
          },
          heatmapMatrix: {
            orderedActorIds: [],
            actorMetaById: {},
            cells: [],
          },
        });
      }

      // 1. OrgChart (enclosure boxes + elbow connectors + cycle-safe collapse)
      const nodeW = 196;
      const nodeH = 72;
      const gapX = 28;
      const gapY = 56;
      const padEnc = 20;

      const parentOf = new Map<string, string>();
      const childrenOf = new Map<string, string[]>();
      for (const a of actors) {
        if (a.parentActorId && actorIdSet.has(a.parentActorId) && a.parentActorId !== a.actorId) {
          parentOf.set(a.actorId, a.parentActorId);
        }
      }
      for (const r of relations) {
        if (r.kind === 'hierarchy' && !parentOf.has(r.toActorId) && r.fromActorId !== r.toActorId) {
          parentOf.set(r.toActorId, r.fromActorId);
        }
      }
      for (const [childId, parentId] of parentOf) {
        const list = childrenOf.get(parentId) ?? [];
        list.push(childId);
        childrenOf.set(parentId, list);
      }

      const countDescendants = (id: string, stack: Set<string>): number => {
        if (stack.has(id)) return 0;
        stack.add(id);
        let total = 0;
        for (const cid of childrenOf.get(id) ?? []) {
          if (!stack.has(cid)) {
            total += 1 + countDescendants(cid, stack);
          }
        }
        stack.delete(id);
        return total;
      };

      const orgNodeBoxes: OrgChartNodeBox[] = [];
      const orgEnclosureBoxes: OrgChartEnclosureBox[] = [];
      const orgNodePosById = new Map<string, OrgChartNodeBox>();
      const placedOrgIds = new Set<string>();
      const hiddenDescendantIds = new Set<string>();

      const markHiddenDescendants = (id: string, stack: Set<string>): void => {
        if (stack.has(id)) return;
        stack.add(id);
        for (const cid of childrenOf.get(id) ?? []) {
          if (!stack.has(cid)) {
            hiddenDescendantIds.add(cid);
            markHiddenDescendants(cid, stack);
          }
        }
        stack.delete(id);
      };

      const layoutSubtree = (
        actorId: string,
        xStart: number,
        yTop: number,
        depth: number,
        stack: Set<string>,
      ): { width: number; height: number } => {
        const actor = actorById.get(actorId);
        if (!actor || stack.has(actorId) || placedOrgIds.has(actorId)) {
          return { width: 0, height: 0 };
        }
        placedOrgIds.add(actorId);
        stack.add(actorId);
        const rawChildren = (childrenOf.get(actorId) ?? []).filter(
          (cid) => !stack.has(cid) && !placedOrgIds.has(cid),
        );
        const isCollapsed = collapsedSet.has(actorId);
        const descendantCount = countDescendants(actorId, new Set());
        if (isCollapsed) {
          markHiddenDescendants(actorId, new Set());
        }
        const visibleChildren = isCollapsed ? [] : rawChildren;

        let subtreeWidth = nodeW;
        let maxChildBottom = yTop + nodeH;
        const childBounds: { x: number; y: number; w: number; h: number }[] = [];

        if (visibleChildren.length > 0) {
          let cursorX = xStart + padEnc;
          const childY = yTop + nodeH + gapY;
          for (const cid of visibleChildren) {
            const dim = layoutSubtree(cid, cursorX, childY, depth + 1, stack);
            if (dim.width > 0) {
              childBounds.push({ x: cursorX, y: childY, w: dim.width, h: dim.height });
              maxChildBottom = Math.max(maxChildBottom, childY + dim.height);
              cursorX += dim.width + gapX;
            }
          }
          subtreeWidth = Math.max(nodeW + padEnc * 2, cursorX - xStart - gapX + padEnc);
        }

        const boxX = xStart + Math.round((subtreeWidth - nodeW) / 2);
        const nodeBox: OrgChartNodeBox = {
          actorId,
          displayName: actor.displayName,
          roleLabel: actor.roleLabel,
          kindLabel: actor.kindLabel,
          ...(actor.periodNote ? { periodNote: actor.periodNote } : {}),
          x: boxX,
          y: yTop,
          width: nodeW,
          height: nodeH,
          depth,
          isOrphan: orphanSet.has(actorId),
          isSelected: actorId === selectedActorId,
          hasChildren: rawChildren.length > 0,
          isCollapsed,
          linkedItemCount: actor.linkedItemCount,
        };
        orgNodeBoxes.push(nodeBox);
        orgNodePosById.set(actorId, nodeBox);

        if (rawChildren.length > 0) {
          orgEnclosureBoxes.push({
            actorId,
            label: actor.displayName,
            kindLabel: actor.kindLabel,
            x: xStart,
            y: yTop - 16,
            width: subtreeWidth,
            height: maxChildBottom - yTop + (isCollapsed ? 28 : 34),
            depth,
            isCollapsed,
            descendantCount,
          });
        }

        stack.delete(actorId);
        return {
          width: subtreeWidth,
          height: maxChildBottom - yTop + (rawChildren.length > 0 ? 18 : 0),
        };
      };

      const roots = actors.filter((a) => !parentOf.has(a.actorId)).map((a) => a.actorId);
      let rootCursorX = 48;
      let maxOrgBottom = 260;
      for (const rid of roots) {
        const dim = layoutSubtree(rid, rootCursorX, 64, 0, new Set());
        if (dim.width > 0) {
          rootCursorX += dim.width + gapX * 2;
          maxOrgBottom = Math.max(maxOrgBottom, 64 + dim.height + 48);
        }
      }
      // Handle pure cycles deterministically (skip descendants hidden by collapse)
      for (const a of actors) {
        if (!placedOrgIds.has(a.actorId) && !hiddenDescendantIds.has(a.actorId)) {
          const dim = layoutSubtree(a.actorId, rootCursorX, 64, 0, new Set());
          if (dim.width > 0) {
            rootCursorX += dim.width + gapX * 2;
            maxOrgBottom = Math.max(maxOrgBottom, 64 + dim.height + 48);
          }
        }
      }

      const orgChartElbowConnectors: OrgChartElbowConnector[] = [];
      for (const r of relations) {
        const fromBox = orgNodePosById.get(r.fromActorId);
        const toBox = orgNodePosById.get(r.toActorId);
        if (!fromBox || !toBox || r.fromActorId === r.toActorId) continue;
        const fx = fromBox.x + fromBox.width / 2;
        const fy = fromBox.y + fromBox.height;
        const tx = toBox.x + toBox.width / 2;
        const ty = toBox.y;
        const midY = Math.round((fy + ty) / 2);
        const isFormal = r.kind === 'hierarchy' || r.kind === 'affiliated';
        orgChartElbowConnectors.push({
          id: r.id,
          fromActorId: r.fromActorId,
          toActorId: r.toActorId,
          kind: r.kind,
          label: r.label,
          style: isFormal ? 'solid' : 'dashed',
          svgPathD: `M ${Math.round(fx)} ${Math.round(fy)} V ${midY} H ${Math.round(tx)} V ${Math.round(ty)}`,
        });
      }

      // 2. Sociogram (3 faction zones + curved edges)
      const zoneDefs: { zone: ActorFactionZone; label: string }[] = [
        { zone: 'self', label: '当方・味方陣営' },
        { zone: 'third-party', label: '第三者・中立' },
        { zone: 'opponent', label: '相手方陣営' },
      ];
      const socioW = Math.max(1040, Math.round(viewportWidth));
      const zoneMargin = 32;
      const zoneGap = 24;
      const zoneW = Math.floor((socioW - zoneMargin * 2 - zoneGap * 2) / 3);
      const maxZoneCount = Math.max(
        1,
        ...zoneDefs.map(
          (z) => actors.filter((a) => (a.factionZone ?? 'third-party') === z.zone).length,
        ),
      );
      const zoneH = Math.max(360, maxZoneCount * 108 + 92);
      const factionZones: SociogramFactionZoneBox[] = [];
      const socioNodes: SociogramActorNode[] = [];
      const socioPosById = new Map<string, Point2D>();

      zoneDefs.forEach((zd, idx) => {
        const members = actors.filter((a) => (a.factionZone ?? 'third-party') === zd.zone);
        const zx = zoneMargin + idx * (zoneW + zoneGap);
        factionZones.push({
          zone: zd.zone,
          label: zd.label,
          x: zx,
          y: 36,
          width: zoneW,
          height: zoneH,
          actorCount: members.length,
        });
        members.forEach((m, mi) => {
          const cx = zx + Math.round(zoneW / 2) + (mi % 2 === 0 ? -18 : 18);
          const cy = 112 + mi * 104;
          const radiusPx = Math.min(34, 22 + Math.min(12, m.linkedItemCount * 2));
          socioNodes.push({
            actorId: m.actorId,
            displayName: m.displayName,
            roleLabel: m.roleLabel,
            kindLabel: m.kindLabel,
            zone: zd.zone,
            x: cx,
            y: cy,
            radiusPx,
            linkedItemCount: m.linkedItemCount,
            isSelected: m.actorId === selectedActorId,
            isOrphan: orphanSet.has(m.actorId),
          });
          socioPosById.set(m.actorId, { x: cx, y: cy });
        });
      });

      const pairWeight = new Map<string, number>();
      for (const r of relations) {
        const k = [r.fromActorId, r.toActorId].sort().join('\0');
        pairWeight.set(k, (pairWeight.get(k) ?? 0) + 1);
      }
      const socioEdges: SociogramRelationEdge[] = [];
      for (const r of relations) {
        const fp = socioPosById.get(r.fromActorId);
        const tp = socioPosById.get(r.toActorId);
        if (!fp || !tp) continue;
        const k = [r.fromActorId, r.toActorId].sort().join('\0');
        const weight = pairWeight.get(k) ?? 1;
        const strokeWidthPx = Math.min(5, Math.max(1.5, 1.5 + (weight - 1) * 0.9));
        const mx = (fp.x + tp.x) / 2;
        const my = (fp.y + tp.y) / 2 - 28;
        socioEdges.push({
          edgeId: r.id,
          fromActorId: r.fromActorId,
          toActorId: r.toActorId,
          kind: r.kind,
          label: r.label,
          direction: r.direction,
          svgPathD: `M ${fp.x} ${fp.y} Q ${Math.round(mx)} ${Math.round(my)} ${tp.x} ${tp.y}`,
          labelX: Math.round(0.25 * fp.x + 0.5 * mx + 0.25 * tp.x),
          labelY: Math.round(0.25 * fp.y + 0.5 * my + 0.25 * tp.y),
          strokeWidthPx,
          interactionWeight: weight,
          isDashed: r.kind === 'contradicts' || r.kind === 'relation',
        });
      }

      // 3. Ego network (concentric rings 0 / 1 / 2)
      const egoW = Math.max(760, Math.round(viewportWidth));
      const egoH = 560;
      const centerX = Math.round(egoW / 2);
      const centerY = Math.round(egoH / 2);
      const innerRingRadiusPx = 148;
      const outerRingRadiusPx = 238;
      const adj = new Map<string, Set<string>>();
      for (const a of actors) adj.set(a.actorId, new Set());
      for (const r of relations) {
        adj.get(r.fromActorId)?.add(r.toActorId);
        adj.get(r.toActorId)?.add(r.fromActorId);
      }

      const ringById = new Map<string, 0 | 1 | 2>();
      if (selectedActorId) {
        ringById.set(selectedActorId, 0);
        for (const n1 of adj.get(selectedActorId) ?? []) {
          if (!ringById.has(n1)) ringById.set(n1, 1);
        }
        for (const a of actors) {
          if (!ringById.has(a.actorId)) ringById.set(a.actorId, 2);
        }
      }
      const ring1 = actors.filter((a) => ringById.get(a.actorId) === 1);
      const ring2 = actors.filter((a) => ringById.get(a.actorId) === 2);
      const egoNodes: EgoNetworkActorNode[] = [];
      const egoPosById = new Map<string, Point2D>();

      if (selectedActorId) {
        const centerActor = actorById.get(selectedActorId);
        if (centerActor) {
          egoNodes.push({
            actorId: centerActor.actorId,
            displayName: centerActor.displayName,
            roleLabel: centerActor.roleLabel,
            kindLabel: centerActor.kindLabel,
            ring: 0,
            x: centerX,
            y: centerY,
            angleRad: 0,
            linkedItemCount: centerActor.linkedItemCount,
            relationSummary: '中心人物',
          });
          egoPosById.set(centerActor.actorId, { x: centerX, y: centerY });
        }
      }
      ring1.forEach((a, idx) => {
        const angleRad = (Math.PI * 2 * idx) / Math.max(1, ring1.length) - Math.PI / 2;
        const x = Math.round(centerX + Math.cos(angleRad) * innerRingRadiusPx);
        const y = Math.round(centerY + Math.sin(angleRad) * innerRingRadiusPx);
        egoNodes.push({
          actorId: a.actorId,
          displayName: a.displayName,
          roleLabel: a.roleLabel,
          kindLabel: a.kindLabel,
          ring: 1,
          x,
          y,
          angleRad,
          linkedItemCount: a.linkedItemCount,
          relationSummary: '直接関係',
        });
        egoPosById.set(a.actorId, { x, y });
      });
      ring2.forEach((a, idx) => {
        const angleRad = (Math.PI * 2 * idx) / Math.max(1, ring2.length) - Math.PI / 3;
        const x = Math.round(centerX + Math.cos(angleRad) * outerRingRadiusPx);
        const y = Math.round(centerY + Math.sin(angleRad) * outerRingRadiusPx);
        egoNodes.push({
          actorId: a.actorId,
          displayName: a.displayName,
          roleLabel: a.roleLabel,
          kindLabel: a.kindLabel,
          ring: 2,
          x,
          y,
          angleRad,
          linkedItemCount: a.linkedItemCount,
          relationSummary: '間接・その他',
        });
        egoPosById.set(a.actorId, { x, y });
      });

      const egoEdges: EgoNetworkEdge[] = [];
      for (const r of relations) {
        const fp = egoPosById.get(r.fromActorId);
        const tp = egoPosById.get(r.toActorId);
        if (!fp || !tp) continue;
        const isAlterAlterTie =
          r.fromActorId !== selectedActorId && r.toActorId !== selectedActorId;
        egoEdges.push({
          edgeId: r.id,
          fromActorId: r.fromActorId,
          toActorId: r.toActorId,
          kind: r.kind,
          label: r.label,
          direction: r.direction,
          svgPathD: `M ${fp.x} ${fp.y} L ${tp.x} ${tp.y}`,
          isAlterAlterTie,
        });
      }

      // 4. Heatmap Matrix (0..4 intensity)
      const orderedActors = [...actors].sort((a, b) => {
        const zoneOrder = { self: 0, 'third-party': 1, opponent: 2 };
        const za = zoneOrder[a.factionZone ?? 'third-party'];
        const zb = zoneOrder[b.factionZone ?? 'third-party'];
        return za - zb || a.actorId.localeCompare(b.actorId);
      });
      const orderedActorIds = orderedActors.map((a) => a.actorId);
      const actorMetaById: Record<
        string,
        {
          readonly displayName: string;
          readonly roleLabel: string;
          readonly kindLabel: string;
          readonly factionZone: ActorFactionZone;
        }
      > = {};
      for (const a of orderedActors) {
        actorMetaById[a.actorId] = {
          displayName: a.displayName,
          roleLabel: a.roleLabel,
          kindLabel: a.kindLabel,
          factionZone: a.factionZone ?? 'third-party',
        };
      }
      const cells: HeatmapMatrixCell[] = [];
      for (const from of orderedActors) {
        for (const to of orderedActors) {
          const matching =
            from.actorId === to.actorId
              ? []
              : relations.filter(
                  (r) =>
                    (r.fromActorId === from.actorId && r.toActorId === to.actorId) ||
                    (r.direction !== 'directed' &&
                      r.fromActorId === to.actorId &&
                      r.toActorId === from.actorId),
                );
          const count = matching.length;
          const intensityLevel: 0 | 1 | 2 | 3 | 4 =
            count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count === 3 ? 3 : 4;
          cells.push({
            fromActorId: from.actorId,
            toActorId: to.actorId,
            relationCount: count,
            intensityLevel,
            dominantKind: matching[0]?.kind ?? null,
            relations: matching,
          });
        }
      }

      return ok({
        orgChart: {
          svgWidth: Math.max(800, Math.round(viewportWidth), rootCursorX + 48),
          svgHeight: Math.max(260, maxOrgBottom),
          enclosureBoxes: orgEnclosureBoxes,
          nodeBoxes: orgNodeBoxes,
          elbowConnectors: orgChartElbowConnectors,
        },
        sociogram: {
          svgWidth: socioW,
          svgHeight: zoneH + 72,
          factionZones,
          nodes: socioNodes,
          edges: socioEdges,
        },
        egoNetwork: {
          svgWidth: egoW,
          svgHeight: egoH,
          centerActorId: selectedActorId,
          centerX,
          centerY,
          innerRingRadiusPx,
          outerRingRadiusPx,
          nodes: egoNodes,
          edges: egoEdges,
        },
        heatmapMatrix: {
          orderedActorIds,
          actorMetaById,
          cells,
        },
      });
    },
  };
}

const PERSPECTIVE_KIND_LABELS: Readonly<Record<PerspectiveNodeKind, string>> = {
  fact: '出来事',
  context: '前提・背景',
  claim: '主張・争点',
  evidence: '原本証跡',
  document: '作成文書',
  message: 'メッセージ',
  agreement: '契約・合意',
  transaction: '金銭取引',
  deadline: '法的期限',
  law: '法令・条文',
  actor: '人物・組織',
};

function parseStrictYmdUtcDay(raw: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return null;
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }
  return Math.floor(dt.getTime() / 86_400_000);
}

function formatUtcDayToYmd(day: number): string {
  const dt = new Date(day * 86_400_000);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatElapsedDaysLabel(days: number): string {
  if (days >= 365) {
    const years = Math.floor(days / 365);
    const months = Math.floor((days % 365) / 30);
    return months > 0 ? `約${years}年${months}か月` : `約${years}年`;
  }
  if (days >= 30) {
    const months = Math.floor(days / 30);
    return `約${months}か月`;
  }
  return `${days}日`;
}

export const nodeMultiPerspectiveLayoutEngine: NodeMultiPerspectiveLayoutEngine =
  createNodeMultiPerspectiveLayoutEngine();
