/**
 * 実装 D-18: OrgAndRelationChartEngine
 * 参照IF定義書: docs/interfaces/D18-org-and-relation-chart-engine.md
 * 所属抽象層: pure-logic-boundary (domain-graph)
 */
import type { DomainErrorCode, EntityKind, Result } from '../common/contracts';
import type {
  ActorNodeRecord,
  ActorRelationRecord,
  OrgAndRelationAudit,
  OrgAndRelationChartEngine,
  OrgChartLayoutEdge,
  OrgChartLayoutNode,
  OrgChartLayoutResult,
  OrgChartSvgResult,
} from './orgAndRelationChartEngine.contract';

const YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SVG_MIN_WIDTH = 760;
const SVG_MIN_HEIGHT = 320;
const SVG_NODE_WIDTH = 200;
const SVG_NODE_HEIGHT = 68;
const SVG_PAD_X = 48;
const SVG_PAD_Y = 64;
const ORG_GAP_X = 48;
const ORG_GAP_Y = 72;
const NETWORK_MIN_RADIUS_X = 200;
const NETWORK_MIN_RADIUS_Y = 110;

const ALL_ENTITY_KINDS: readonly EntityKind[] = [
  'evidence',
  'document',
  'message',
  'agreement',
  'transaction',
  'event',
  'claim',
  'actor',
  'law',
  'deadline',
];

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

function validateActorsAndRelations(
  actors: readonly ActorNodeRecord[],
  relations: readonly ActorRelationRecord[],
): Result<void> {
  for (const actor of actors) {
    if (actor.actorId.trim().length === 0 || actor.displayName.trim().length === 0) {
      return err('INVALID_INPUT', '人物・組織の actorId および displayName は空にできません。');
    }
  }
  for (const relation of relations) {
    if (relation.relationId.trim().length === 0 || relation.relationType.trim().length === 0) {
      return err('INVALID_INPUT', '関係線の relationId および relationType は空にできません。');
    }
    if (relation.fromActorId === relation.toActorId) {
      return err('INVALID_INPUT', `関係線 ${relation.relationId} に自己参照は設定できません。`);
    }
  }
  return ok(undefined);
}

function detectCyclicOrgActors(actors: readonly ActorNodeRecord[]): readonly string[] {
  const parentById = new Map<string, string | null>();
  for (const actor of actors) {
    parentById.set(actor.actorId, actor.parentOrgActorId ?? null);
  }

  const cyclicSet = new Set<string>();
  for (const actor of actors) {
    const path: string[] = [];
    const indexInPath = new Map<string, number>();
    let current: string | null = actor.actorId;

    while (current !== null) {
      const seenIndex = indexInPath.get(current);
      if (seenIndex !== undefined) {
        for (let idx = seenIndex; idx < path.length; idx += 1) {
          const cyclicId = path[idx];
          if (cyclicId) {
            cyclicSet.add(cyclicId);
          }
        }
        break;
      }
      if (!parentById.has(current)) {
        break;
      }
      indexInPath.set(current, path.length);
      path.push(current);
      current = parentById.get(current) ?? null;
    }
  }

  return [...cyclicSet].sort((a, b) => a.localeCompare(b));
}

function sanitizeMermaidLabel(raw: string): string {
  return raw
    .replace(/-->/g, '→')
    .replace(/--/g, '―')
    .replace(/</g, '＜')
    .replace(/>/g, '＞')
    .replace(/"/g, '”')
    .replace(/'/g, '’')
    .replace(/\[/g, '（')
    .replace(/\]/g, '）')
    .replace(/\{/g, '｛')
    .replace(/\}/g, '｝')
    .replace(/;/g, '；')
    .replace(/\|/g, '｜')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toSafeMermaidId(actorId: string): string {
  return actorId.replace(/[^A-Za-z0-9_]/g, '_');
}

function escapeMarkdownCell(raw: string): string {
  return raw.replace(/\|/g, '｜').replace(/\r?\n/g, ' ').trim();
}

function isInvalidPeriod(validFromYmd?: string, validToYmd?: string): boolean {
  if (validFromYmd && !YMD_PATTERN.test(validFromYmd)) {
    return true;
  }
  if (validToYmd && !YMD_PATTERN.test(validToYmd)) {
    return true;
  }
  if (validFromYmd && validToYmd && validFromYmd > validToYmd) {
    return true;
  }
  return false;
}

function formatPeriodLabel(validFromYmd?: string, validToYmd?: string): string | undefined {
  const from = validFromYmd?.trim() ?? '';
  const to = validToYmd?.trim() ?? '';
  if (from.length > 0 && to.length > 0) {
    return `${from}〜${to}`;
  }
  if (from.length > 0) {
    return `${from}〜`;
  }
  if (to.length > 0) {
    return `〜${to}`;
  }
  return undefined;
}

function computeCycleSafeOrgDepth(
  actorId: string,
  actorById: ReadonlyMap<string, ActorNodeRecord>,
): number {
  const visited = new Set<string>([actorId]);
  let depth = 0;
  let current = actorById.get(actorId)?.parentOrgActorId ?? null;

  while (current !== null && actorById.has(current)) {
    if (visited.has(current)) {
      return 0;
    }
    visited.add(current);
    depth += 1;
    current = actorById.get(current)?.parentOrgActorId ?? null;
  }

  return depth;
}

function resolveNodeColors(kind: ActorNodeRecord['kind']): {
  readonly fill: string;
  readonly stroke: string;
  readonly badge: string;
} {
  if (kind === 'organization') {
    return { fill: '#EFF6FF', stroke: '#1D4ED8', badge: '組織' };
  }
  if (kind === 'account') {
    return { fill: '#F0FDF4', stroke: '#15803D', badge: '口座/アカウント' };
  }
  return { fill: '#F8FAFC', stroke: '#334155', badge: '人物' };
}

function buildOrgHierarchyLayout(
  sortedActors: readonly ActorNodeRecord[],
  actorById: ReadonlyMap<string, ActorNodeRecord>,
): OrgChartLayoutResult {
  const rowsByDepth = new Map<number, ActorNodeRecord[]>();
  for (const actor of sortedActors) {
    const depth = computeCycleSafeOrgDepth(actor.actorId, actorById);
    const bucket = rowsByDepth.get(depth);
    if (bucket) {
      bucket.push(actor);
    } else {
      rowsByDepth.set(depth, [actor]);
    }
  }

  const depths = [...rowsByDepth.keys()].sort((a, b) => a - b);
  let maxRowCols = 1;
  for (const depth of depths) {
    const rowLen = rowsByDepth.get(depth)?.length ?? 1;
    if (rowLen > maxRowCols) {
      maxRowCols = rowLen;
    }
  }

  const contentWidth = maxRowCols * SVG_NODE_WIDTH + Math.max(0, maxRowCols - 1) * ORG_GAP_X;
  const widthPx = Math.max(SVG_MIN_WIDTH, Math.round(contentWidth + SVG_PAD_X * 2));
  const contentHeight =
    depths.length * SVG_NODE_HEIGHT + Math.max(0, depths.length - 1) * ORG_GAP_Y;
  const heightPx = Math.max(SVG_MIN_HEIGHT, Math.round(contentHeight + SVG_PAD_Y * 2));

  const nodes: OrgChartLayoutNode[] = [];
  for (let rowIdx = 0; rowIdx < depths.length; rowIdx += 1) {
    const depth = depths[rowIdx];
    if (depth === undefined) continue;
    const rowActors = rowsByDepth.get(depth) ?? [];
    const rowWidth =
      rowActors.length * SVG_NODE_WIDTH + Math.max(0, rowActors.length - 1) * ORG_GAP_X;
    const startX = Math.round((widthPx - rowWidth) / 2);
    const y = SVG_PAD_Y + rowIdx * (SVG_NODE_HEIGHT + ORG_GAP_Y);

    for (let colIdx = 0; colIdx < rowActors.length; colIdx += 1) {
      const actor = rowActors[colIdx];
      if (!actor) continue;
      const x = startX + colIdx * (SVG_NODE_WIDTH + ORG_GAP_X);
      nodes.push({
        actorId: actor.actorId,
        kind: actor.kind,
        displayName: actor.displayName,
        ...(actor.roleTitle !== undefined ? { roleTitle: actor.roleTitle } : {}),
        ...(actor.parentOrgActorId !== undefined
          ? { parentOrgActorId: actor.parentOrgActorId }
          : {}),
        depth,
        column: colIdx,
        x,
        y,
        width: SVG_NODE_WIDTH,
        height: SVG_NODE_HEIGHT,
      });
    }
  }

  const edges: OrgChartLayoutEdge[] = [];
  for (const actor of sortedActors) {
    const parentId = actor.parentOrgActorId;
    if (!parentId || parentId === actor.actorId || !actorById.has(parentId)) {
      continue;
    }
    edges.push({
      edgeId: `org:${parentId}->${actor.actorId}`,
      fromActorId: parentId,
      toActorId: actor.actorId,
      label: '所属',
      basisEntityIds: [],
      isSubstantiated: true,
      isDashed: false,
    });
  }
  edges.sort((left, right) => left.edgeId.localeCompare(right.edgeId));

  return {
    mode: 'org-hierarchy',
    widthPx,
    heightPx,
    nodes,
    edges,
  };
}

function buildActorNetworkLayout(
  sortedActors: readonly ActorNodeRecord[],
  sortedRelations: readonly ActorRelationRecord[],
  actorById: ReadonlyMap<string, ActorNodeRecord>,
): OrgChartLayoutResult {
  const count = sortedActors.length;
  const radiusX =
    count <= 1
      ? 0
      : Math.max(NETWORK_MIN_RADIUS_X, Math.round((count * (SVG_NODE_WIDTH + 32)) / (2 * Math.PI)));
  const radiusY =
    count <= 1
      ? 0
      : Math.max(
          NETWORK_MIN_RADIUS_Y,
          Math.round((count * (SVG_NODE_HEIGHT + 40)) / (2 * Math.PI)),
        );

  const widthPx = Math.max(SVG_MIN_WIDTH, Math.round(radiusX * 2 + SVG_NODE_WIDTH + SVG_PAD_X * 2));
  const heightPx = Math.max(
    SVG_MIN_HEIGHT,
    Math.round(radiusY * 2 + SVG_NODE_HEIGHT + SVG_PAD_Y * 2),
  );
  const centerX = widthPx / 2;
  const centerY = heightPx / 2;

  const nodes: OrgChartLayoutNode[] = sortedActors.map((actor, idx) => {
    let x: number;
    let y: number;
    if (count === 1) {
      x = Math.round((widthPx - SVG_NODE_WIDTH) / 2);
      y = Math.round((heightPx - SVG_NODE_HEIGHT) / 2);
    } else {
      const angle = -Math.PI / 2 + (2 * Math.PI * idx) / count;
      const rawX = Math.round(centerX + radiusX * Math.cos(angle) - SVG_NODE_WIDTH / 2);
      const rawY = Math.round(centerY + radiusY * Math.sin(angle) - SVG_NODE_HEIGHT / 2);
      x = Math.min(widthPx - SVG_NODE_WIDTH, Math.max(0, rawX));
      y = Math.min(heightPx - SVG_NODE_HEIGHT, Math.max(0, rawY));
    }

    return {
      actorId: actor.actorId,
      kind: actor.kind,
      displayName: actor.displayName,
      ...(actor.roleTitle !== undefined ? { roleTitle: actor.roleTitle } : {}),
      ...(actor.parentOrgActorId !== undefined ? { parentOrgActorId: actor.parentOrgActorId } : {}),
      depth: 0,
      column: idx,
      x,
      y,
      width: SVG_NODE_WIDTH,
      height: SVG_NODE_HEIGHT,
    };
  });

  const edges: OrgChartLayoutEdge[] = [];
  for (const relation of sortedRelations) {
    if (!actorById.has(relation.fromActorId) || !actorById.has(relation.toActorId)) {
      continue;
    }
    const isSubstantiated = relation.basisEntityIds.length > 0;
    const periodLabel = formatPeriodLabel(relation.validFromYmd, relation.validToYmd);
    edges.push({
      edgeId: relation.relationId,
      fromActorId: relation.fromActorId,
      toActorId: relation.toActorId,
      label: relation.relationType,
      ...(periodLabel !== undefined ? { periodLabel } : {}),
      basisEntityIds: [...relation.basisEntityIds],
      isSubstantiated,
      isDashed: !isSubstantiated,
    });
  }

  return {
    mode: 'actor-network',
    widthPx,
    heightPx,
    nodes,
    edges,
  };
}

export const orgAndRelationChartEngine: OrgAndRelationChartEngine = {
  auditOrgAndRelations(actors, relations): Result<OrgAndRelationAudit> {
    const validCheck = validateActorsAndRelations(actors, relations);
    if (!validCheck.ok) {
      return validCheck;
    }

    const cyclicOrgActorIds = detectCyclicOrgActors(actors);
    const unsubstantiatedRelationIds: string[] = [];
    const invalidPeriodRelationIds: string[] = [];
    const warnings: string[] = [];

    if (cyclicOrgActorIds.length > 0) {
      warnings.push(`組織親子階層に循環参照が検出されました: ${cyclicOrgActorIds.join(', ')}`);
    }

    for (const relation of relations) {
      if (relation.basisEntityIds.length === 0) {
        unsubstantiatedRelationIds.push(relation.relationId);
        warnings.push(
          `関係線 ${relation.relationId} (${relation.relationType}) は根拠証跡が未設定です（要裏付け）。`,
        );
      }
      if (isInvalidPeriod(relation.validFromYmd, relation.validToYmd)) {
        invalidPeriodRelationIds.push(relation.relationId);
        warnings.push(`関係線 ${relation.relationId} の有効期間（開始日〜終了日）が不整合です。`);
      }
    }

    return ok({
      cyclicOrgActorIds,
      unsubstantiatedRelationIds,
      invalidPeriodRelationIds,
      warnings,
    });
  },

  computeChartLayout(mode, actors, relations): Result<OrgChartLayoutResult> {
    if (mode !== 'org-hierarchy' && mode !== 'actor-network') {
      return err('INVALID_INPUT', '未対応のチャートレイアウト種別が指定されました。');
    }
    if (actors.length === 0) {
      return err('INVALID_INPUT', 'レイアウト対象の人物・組織が 1 件も存在しません。');
    }

    const validCheck = validateActorsAndRelations(actors, relations);
    if (!validCheck.ok) {
      return validCheck;
    }

    const seenActorIds = new Set<string>();
    for (const actor of actors) {
      if (seenActorIds.has(actor.actorId)) {
        return err('INVALID_INPUT', `重複した人物・組織 ID (${actor.actorId}) が含まれています。`);
      }
      seenActorIds.add(actor.actorId);
    }

    const sortedActors = [...actors].sort((a, b) => a.actorId.localeCompare(b.actorId));
    const sortedRelations = [...relations].sort((a, b) => a.relationId.localeCompare(b.relationId));
    const actorById = new Map<string, ActorNodeRecord>(
      sortedActors.map((actor) => [actor.actorId, actor]),
    );

    const layout =
      mode === 'org-hierarchy'
        ? buildOrgHierarchyLayout(sortedActors, actorById)
        : buildActorNetworkLayout(sortedActors, sortedRelations, actorById);

    return ok(layout);
  },

  generateChartExports(mode, actors, relations) {
    if (mode !== 'org-hierarchy' && mode !== 'actor-network') {
      return err('INVALID_INPUT', '未対応のチャート出力種別が指定されました。');
    }
    const validCheck = validateActorsAndRelations(actors, relations);
    if (!validCheck.ok) {
      return validCheck;
    }

    const sortedActors = [...actors].sort((a, b) => a.actorId.localeCompare(b.actorId));
    const sortedRelations = [...relations].sort((a, b) => a.relationId.localeCompare(b.relationId));
    const actorById = new Map<string, ActorNodeRecord>(
      sortedActors.map((actor) => [actor.actorId, actor]),
    );

    const mermaidLines: string[] = [mode === 'org-hierarchy' ? 'graph TD' : 'graph LR'];
    for (const actor of sortedActors) {
      const nodeId = toSafeMermaidId(actor.actorId);
      const roleSuffix = actor.roleTitle ? ` (${sanitizeMermaidLabel(actor.roleTitle)})` : '';
      const label = `${sanitizeMermaidLabel(actor.actorId)}: ${sanitizeMermaidLabel(actor.displayName)}${roleSuffix}`;
      mermaidLines.push(`  ${nodeId}["${label}"]`);
    }

    if (mode === 'org-hierarchy') {
      for (const actor of sortedActors) {
        if (actor.parentOrgActorId && actorById.has(actor.parentOrgActorId)) {
          mermaidLines.push(
            `  ${toSafeMermaidId(actor.parentOrgActorId)} --> ${toSafeMermaidId(actor.actorId)}`,
          );
        }
      }
    } else {
      for (const relation of sortedRelations) {
        const unsubTag = relation.basisEntityIds.length === 0 ? ' [要裏付け]' : '';
        const edgeLabel = sanitizeMermaidLabel(
          `${relation.relationId}: ${relation.relationType}${unsubTag}`,
        );
        mermaidLines.push(
          `  ${toSafeMermaidId(relation.fromActorId)} -->|"${edgeLabel}"| ${toSafeMermaidId(relation.toActorId)}`,
        );
      }
    }

    const tableLines: string[] = [
      '| 関係ID | 起点 | 終点 | 関係種別 | 期間 | 根拠ID | 注記 |',
      '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    ];
    for (const relation of sortedRelations) {
      const fromName = actorById.get(relation.fromActorId)?.displayName ?? relation.fromActorId;
      const toName = actorById.get(relation.toActorId)?.displayName ?? relation.toActorId;
      const period = formatPeriodLabel(relation.validFromYmd, relation.validToYmd) ?? '-';
      const basis = relation.basisEntityIds.length > 0 ? relation.basisEntityIds.join(', ') : '-';
      const note = relation.basisEntityIds.length === 0 ? '要裏付け' : '根拠確認済';
      tableLines.push(
        `| ${escapeMarkdownCell(relation.relationId)} | ${escapeMarkdownCell(fromName)} | ${escapeMarkdownCell(toName)} | ${escapeMarkdownCell(relation.relationType)} | ${escapeMarkdownCell(period)} | ${escapeMarkdownCell(basis)} | ${note} |`,
      );
    }

    return ok({
      mermaidCode: mermaidLines.join('\n'),
      markdownRelationTable: tableLines.join('\n'),
    });
  },

  generateChartSvgMarkup(mode, actors, relations): Result<OrgChartSvgResult> {
    const layoutRes = this.computeChartLayout(mode, actors, relations);
    if (!layoutRes.ok) {
      return layoutRes;
    }

    const layout = layoutRes.value;
    const nodeById = new Map<string, OrgChartLayoutNode>(
      layout.nodes.map((node) => [node.actorId, node]),
    );

    const chartTitle = mode === 'org-hierarchy' ? '組織階層図' : '人物相関図';
    const svgParts: string[] = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.widthPx}" height="${layout.heightPx}" viewBox="0 0 ${layout.widthPx} ${layout.heightPx}" role="img" aria-label="${escapeXml(chartTitle)}">`,
      '  <defs>',
      '    <marker id="arrow-solid" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">',
      '      <path d="M 0 0 L 10 5 L 0 10 z" fill="#1E3A5F" />',
      '    </marker>',
      '    <marker id="arrow-dashed" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">',
      '      <path d="M 0 0 L 10 5 L 0 10 z" fill="#B45309" />',
      '    </marker>',
      '  </defs>',
      `  <rect width="${layout.widthPx}" height="${layout.heightPx}" fill="#FFFFFF" />`,
      `  <text x="24" y="32" font-family="sans-serif" font-size="16" font-weight="700" fill="#0F172A">${escapeXml(chartTitle)}</text>`,
    ];

    if (mode === 'org-hierarchy') {
      for (const edge of layout.edges) {
        const parentNode = nodeById.get(edge.fromActorId);
        const childNode = nodeById.get(edge.toActorId);
        if (!parentNode || !childNode) continue;
        const x1 = parentNode.x + parentNode.width / 2;
        const y1 = parentNode.y + parentNode.height;
        const x2 = childNode.x + childNode.width / 2;
        const y2 = childNode.y;
        svgParts.push(
          `  <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1E3A5F" stroke-width="1.6" marker-end="url(#arrow-solid)" />`,
        );
      }
    } else {
      let edgeOffsetIndex = 0;
      for (const edge of layout.edges) {
        const fromNode = nodeById.get(edge.fromActorId);
        const toNode = nodeById.get(edge.toActorId);
        if (!fromNode || !toNode) continue;

        const fromCenterX = fromNode.x + fromNode.width / 2;
        const fromCenterY = fromNode.y + fromNode.height / 2;
        const toCenterX = toNode.x + toNode.width / 2;
        const toCenterY = toNode.y + toNode.height / 2;

        const strokeColor = edge.isDashed ? '#B45309' : '#1E3A5F';
        const dashAttr = edge.isDashed ? ' stroke-dasharray="5,4"' : '';
        const markerId = edge.isDashed ? 'arrow-dashed' : 'arrow-solid';

        const periodPart = edge.periodLabel ? ` (${edge.periodLabel})` : '';
        const basisPart = edge.isSubstantiated
          ? ` [${edge.basisEntityIds.join(',')}]`
          : ' [要裏付け]';
        const edgeLabel = `${edge.edgeId}: ${edge.label}${periodPart}${basisPart}`;

        const midX = Math.round((fromCenterX + toCenterX) / 2);
        const midY = Math.round((fromCenterY + toCenterY) / 2) - 8 + (edgeOffsetIndex % 3) * 14;
        edgeOffsetIndex += 1;

        svgParts.push(
          `  <line x1="${fromCenterX}" y1="${fromCenterY}" x2="${toCenterX}" y2="${toCenterY}" stroke="${strokeColor}" stroke-width="1.6"${dashAttr} marker-end="url(#${markerId})" />`,
        );
        svgParts.push(
          `  <text x="${midX}" y="${midY}" text-anchor="middle" font-family="sans-serif" font-size="11" fill="${strokeColor}">${escapeXml(edgeLabel)}</text>`,
        );
      }
    }

    for (const node of layout.nodes) {
      const colors = resolveNodeColors(node.kind);
      const roleLine = node.roleTitle?.trim() ?? '';

      svgParts.push(
        `  <g data-actor-id="${escapeXml(node.actorId)}">`,
        `    <rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="8" fill="${colors.fill}" stroke="${colors.stroke}" stroke-width="1.5" />`,
        `    <text x="${node.x + 12}" y="${node.y + 20}" font-family="sans-serif" font-size="10" font-weight="700" fill="${colors.stroke}">${escapeXml(`${node.actorId} · ${colors.badge}`)}</text>`,
        `    <text x="${node.x + 12}" y="${node.y + 40}" font-family="sans-serif" font-size="13" font-weight="700" fill="#0F172A">${escapeXml(node.displayName)}</text>`,
      );
      if (roleLine.length > 0) {
        svgParts.push(
          `    <text x="${node.x + 12}" y="${node.y + 57}" font-family="sans-serif" font-size="11" fill="#475569">${escapeXml(roleLine)}</text>`,
        );
      }
      svgParts.push('  </g>');
    }

    svgParts.push('</svg>');

    return ok({
      svgMarkup: svgParts.join('\n'),
      widthPx: layout.widthPx,
      heightPx: layout.heightPx,
    });
  },

  aggregateActorDossier(actorId, actors, relations, linkedEntityIdsByKind) {
    const actor = actors.find((item) => item.actorId === actorId);
    if (!actor) {
      return err('NOT_FOUND', `指定された人物・組織 ID (${actorId}) が見つかりません。`);
    }

    const relatedRelations = relations.filter(
      (relation) => relation.fromActorId === actorId || relation.toActorId === actorId,
    );

    const linkedCounts = {} as Record<EntityKind, number>;
    for (const kind of ALL_ENTITY_KINDS) {
      linkedCounts[kind] = linkedEntityIdsByKind[kind]?.length ?? 0;
    }

    return ok({
      actor,
      relatedRelations,
      linkedCounts,
    });
  },
};
