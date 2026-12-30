import { describe, expect, it } from 'vitest';
import { createNodeMultiPerspectiveLayoutEngine } from '../nodeMultiPerspectiveLayoutEngine';
import {
  GROUP_BAND_PADDING_BOTTOM,
  GROUP_BAND_TOP_Y,
  GROUP_BAND_WIDTH,
  GROUP_COLUMN_STEP_X,
  GROUP_ORIGIN_X,
  GROUP_ORIGIN_Y,
  GROUP_ROW_STEP_Y,
  type NodePerspectiveQuery,
  PERSPECTIVE_MIN_CANVAS_HEIGHT,
  PERSPECTIVE_MIN_CANVAS_WIDTH,
  type PerspectiveGraphEdgeInput,
  type PerspectiveGraphNodeInput,
  TIMELINE_BUCKET_STEP_X,
  TIMELINE_ORIGIN_X,
  TIMELINE_ORIGIN_Y,
  TIMELINE_ROW_STEP_Y,
} from '../nodeMultiPerspectiveLayoutEngine.contract';

const engine = createNodeMultiPerspectiveLayoutEngine();

function makeNode(overrides: Partial<PerspectiveGraphNodeInput> = {}): PerspectiveGraphNodeInput {
  return {
    id: 'n-1',
    refId: 'EVT-001',
    kind: 'fact',
    label: '契約締結',
    freeX: 180,
    freeY: 220,
    canonicalDateYmd: '2026-01-15',
    actorIds: [],
    ...overrides,
  };
}

function makeQuery(overrides: Partial<NodePerspectiveQuery> = {}): NodePerspectiveQuery {
  return {
    perspective: 'relation',
    timelineGranularity: 'day',
    filterKinds: [],
    focusAnchorNodeId: null,
    searchQuery: '',
    ...overrides,
  };
}

describe('D-34 NodeMultiPerspectiveLayoutEngine — Stage A: Confirmation', () => {
  it('D34-C01: relation perspective preserves free coordinates, keeps auxiliary rails empty, and does not mutate inputs', () => {
    const nodes: PerspectiveGraphNodeInput[] = [
      makeNode({
        id: 'n-a',
        refId: 'CLM-001',
        kind: 'claim',
        label: '貸金返還請求',
        freeX: 140,
        freeY: 160,
        canonicalDateYmd: null,
      }),
      makeNode({
        id: 'n-b',
        refId: 'E-001',
        kind: 'evidence',
        label: '借用書',
        freeX: 480,
        freeY: 310,
        canonicalDateYmd: '2026-01-10',
      }),
    ];
    const edges: PerspectiveGraphEdgeInput[] = [
      { id: 'e-1', fromId: 'n-b', toId: 'n-a', kind: 'supports', label: '裏付け' },
    ];
    const snapshot = JSON.stringify({ nodes, edges });

    const res = engine.computePerspectiveLayout(
      nodes,
      edges,
      makeQuery({ perspective: 'relation' }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(JSON.stringify({ nodes, edges })).toBe(snapshot);
    expect(res.value.perspective).toBe('relation');
    expect(res.value.canvasWidth).toBeGreaterThanOrEqual(PERSPECTIVE_MIN_CANVAS_WIDTH);
    expect(res.value.canvasHeight).toBeGreaterThanOrEqual(PERSPECTIVE_MIN_CANVAS_HEIGHT);
    expect(res.value.undatedRailItems).toEqual([]);
    expect(res.value.axisTicks).toEqual([]);
    expect(res.value.groupBands).toEqual([]);
    expect(
      res.value.positionedNodes.map((n) => ({ id: n.id, x: n.x, y: n.y, laneKey: n.laneKey })),
    ).toEqual([
      { id: 'n-a', x: 140, y: 160, laneKey: 'free' },
      { id: 'n-b', x: 480, y: 310, laneKey: 'free' },
    ]);
    expect(res.value.edges).toEqual([
      {
        id: 'e-1',
        fromId: 'n-b',
        toId: 'n-a',
        kind: 'supports',
        direction: 'directed',
        anchorMode: 'auto',
        label: '裏付け',
        visible: true,
        highlighted: false,
        dimmed: false,
      },
    ]);
  });

  it('D34-C02: timeline perspective sorts dated nodes by date/kind/id across day, month, and year granularities with visible edges', () => {
    const nodes: PerspectiveGraphNodeInput[] = [
      makeNode({
        id: 'n-e',
        refId: 'E-001',
        kind: 'evidence',
        label: '領収書',
        canonicalDateYmd: '2026-01-15',
      }),
      makeNode({
        id: 'n-ddl',
        refId: 'DDL-001',
        kind: 'deadline',
        label: '返済期限',
        canonicalDateYmd: '2026-01-15',
        deadlineUrgency: 'overdue',
      }),
      makeNode({
        id: 'n-evt',
        refId: 'EVT-002',
        kind: 'fact',
        label: '催告送付',
        canonicalDateYmd: '2026-02-01',
      }),
      makeNode({
        id: 'n-tx',
        refId: 'TX-001',
        kind: 'transaction',
        label: '一部入金',
        canonicalDateYmd: '2025-12-20',
      }),
    ];
    const edges: PerspectiveGraphEdgeInput[] = [
      { id: 'edge-1', fromId: 'n-e', toId: 'n-ddl', kind: 'supports' },
    ];

    const dayRes = engine.computePerspectiveLayout(
      nodes,
      edges,
      makeQuery({ perspective: 'timeline', timelineGranularity: 'day' }),
    );
    expect(dayRes.ok).toBe(true);
    if (!dayRes.ok) return;

    expect(dayRes.value.axisTicks.map((t) => ({ key: t.key, x: t.x, count: t.nodeCount }))).toEqual(
      [
        { key: '2025-12-20', x: TIMELINE_ORIGIN_X, count: 1 },
        { key: '2026-01-15', x: TIMELINE_ORIGIN_X + TIMELINE_BUCKET_STEP_X, count: 2 },
        { key: '2026-02-01', x: TIMELINE_ORIGIN_X + TIMELINE_BUCKET_STEP_X * 2, count: 1 },
      ],
    );

    // Same-day bucket orders deadline before evidence per NODE_KIND_SORT_ORDER
    const jan15Nodes = dayRes.value.positionedNodes.filter((n) => n.laneKey === '2026-01-15');
    expect(jan15Nodes.map((n) => ({ id: n.id, y: n.y }))).toEqual([
      { id: 'n-ddl', y: TIMELINE_ORIGIN_Y },
      { id: 'n-e', y: TIMELINE_ORIGIN_Y + TIMELINE_ROW_STEP_Y },
    ]);
    expect(dayRes.value.edges[0].visible).toBe(true);

    const yearRes = engine.computePerspectiveLayout(
      nodes,
      edges,
      makeQuery({ perspective: 'timeline', timelineGranularity: 'year' }),
    );
    expect(yearRes.ok).toBe(true);
    if (!yearRes.ok) return;
    expect(yearRes.value.axisTicks.map((t) => t.key)).toEqual(['2025', '2026']);
    expect(yearRes.value.axisTicks[1].nodeCount).toBe(3);
  });

  it('D34-C03: timeline separates undated nodes into undatedRailItems, counts connected dated nodes via edges + actorIds, and highlights on anchor focus', () => {
    const nodes: PerspectiveGraphNodeInput[] = [
      makeNode({
        id: 'act-1',
        refId: 'ACT-001',
        kind: 'actor',
        label: '山田太郎',
        canonicalDateYmd: null,
      }),
      makeNode({
        id: 'law-1',
        refId: 'LAW-001',
        kind: 'law',
        label: '民法587条',
        canonicalDateYmd: null,
      }),
      makeNode({
        id: 'evt-1',
        refId: 'EVT-001',
        kind: 'fact',
        label: '貸付',
        canonicalDateYmd: '2026-01-10',
        actorIds: ['ACT-001'],
      }),
      makeNode({
        id: 'tx-1',
        refId: 'TX-001',
        kind: 'transaction',
        label: '振込',
        canonicalDateYmd: '2026-01-12',
        actorIds: ['ACT-001'],
      }),
      makeNode({
        id: 'evt-2',
        refId: 'EVT-002',
        kind: 'fact',
        label: '無関係な出来事',
        canonicalDateYmd: '2026-01-20',
        actorIds: [],
      }),
    ];
    const edges: PerspectiveGraphEdgeInput[] = [
      { id: 'e-act', fromId: 'act-1', toId: 'evt-1', kind: 'relation' }, // duplicate with actorIds -> must deduplicate!
      { id: 'e-law', fromId: 'law-1', toId: 'evt-1', kind: 'legal-basis' },
    ];

    const res = engine.computePerspectiveLayout(
      nodes,
      edges,
      makeQuery({ perspective: 'timeline', focusAnchorNodeId: 'act-1' }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.value.undatedRailItems).toEqual([
      {
        id: 'act-1',
        refId: 'ACT-001',
        kind: 'actor',
        label: '山田太郎',
        connectedDatedNodeCount: 2,
        isFocused: true,
      },
      {
        id: 'law-1',
        refId: 'LAW-001',
        kind: 'law',
        label: '民法587条',
        connectedDatedNodeCount: 1,
        isFocused: false,
      },
    ]);

    const byId = new Map(res.value.positionedNodes.map((n) => [n.id, n]));
    expect(byId.get('evt-1')?.highlighted).toBe(true);
    expect(byId.get('evt-1')?.dimmed).toBe(false);
    expect(byId.get('tx-1')?.highlighted).toBe(true);
    expect(byId.get('tx-1')?.dimmed).toBe(false);
    expect(byId.get('evt-2')?.highlighted).toBe(false);
    expect(byId.get('evt-2')?.dimmed).toBe(true);
  });

  it('D34-C04: actor perspective arranges actor columns with member nodes underneath and unassigned column on the right', () => {
    const nodes: PerspectiveGraphNodeInput[] = [
      makeNode({
        id: 'act-b',
        refId: 'ACT-002',
        kind: 'actor',
        label: '相手方B',
        canonicalDateYmd: null,
      }),
      makeNode({
        id: 'act-a',
        refId: 'ACT-001',
        kind: 'actor',
        label: '当事者A',
        canonicalDateYmd: null,
      }),
      makeNode({
        id: 'evt-1',
        refId: 'EVT-001',
        kind: 'fact',
        label: '交渉',
        actorIds: ['ACT-001'],
      }),
      makeNode({ id: 'e-1', refId: 'E-001', kind: 'evidence', label: '契約書', actorIds: [] }),
      makeNode({
        id: 'law-1',
        refId: 'LAW-001',
        kind: 'law',
        label: '一般法理',
        canonicalDateYmd: null,
      }),
    ];
    const edges: PerspectiveGraphEdgeInput[] = [
      { id: 'edge-actor', fromId: 'e-1', toId: 'act-b', kind: 'relation' },
    ];

    const res = engine.computePerspectiveLayout(nodes, edges, makeQuery({ perspective: 'actor' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const byId = new Map(res.value.positionedNodes.map((n) => [n.id, n]));
    expect(byId.get('act-a')).toMatchObject({ x: GROUP_ORIGIN_X, y: GROUP_ORIGIN_Y });
    expect(byId.get('evt-1')).toMatchObject({
      x: GROUP_ORIGIN_X,
      y: GROUP_ORIGIN_Y + GROUP_ROW_STEP_Y,
    });
    expect(byId.get('act-b')).toMatchObject({
      x: GROUP_ORIGIN_X + GROUP_COLUMN_STEP_X,
      y: GROUP_ORIGIN_Y,
    });
    expect(byId.get('e-1')).toMatchObject({
      x: GROUP_ORIGIN_X + GROUP_COLUMN_STEP_X,
      y: GROUP_ORIGIN_Y + GROUP_ROW_STEP_Y,
    });
    expect(byId.get('law-1')).toMatchObject({
      x: GROUP_ORIGIN_X + GROUP_COLUMN_STEP_X * 2,
      y: GROUP_ORIGIN_Y,
      laneKey: 'unassigned',
    });

    expect(res.value.groupBands).toEqual([
      {
        key: 'act-a',
        label: '当事者A',
        x: GROUP_ORIGIN_X - 24,
        y: GROUP_BAND_TOP_Y,
        width: GROUP_BAND_WIDTH,
        height: Math.max(180, 2 * GROUP_ROW_STEP_Y + GROUP_BAND_PADDING_BOTTOM),
        accentKind: 'actor',
      },
      {
        key: 'act-b',
        label: '相手方B',
        x: GROUP_ORIGIN_X + GROUP_COLUMN_STEP_X - 24,
        y: GROUP_BAND_TOP_Y,
        width: GROUP_BAND_WIDTH,
        height: Math.max(180, 2 * GROUP_ROW_STEP_Y + GROUP_BAND_PADDING_BOTTOM),
        accentKind: 'actor',
      },
      {
        key: 'unassigned',
        label: '未割当・共通要素',
        x: GROUP_ORIGIN_X + GROUP_COLUMN_STEP_X * 2 - 24,
        y: GROUP_BAND_TOP_Y,
        width: GROUP_BAND_WIDTH,
        height: Math.max(180, 1 * GROUP_ROW_STEP_Y + GROUP_BAND_PADDING_BOTTOM),
        accentKind: 'neutral',
      },
    ]);
  });

  it('D34-C05: claims perspective identifies direct and fact-mediated objective backing vs unbacked claims and isolates unlinked materials', () => {
    const nodes: PerspectiveGraphNodeInput[] = [
      makeNode({
        id: 'clm-1',
        refId: 'CLM-001',
        kind: 'claim',
        label: '裏付けあり主張',
        canonicalDateYmd: null,
      }),
      makeNode({
        id: 'clm-2',
        refId: 'CLM-002',
        kind: 'claim',
        label: '裏付け不足主張',
        canonicalDateYmd: null,
      }),
      makeNode({ id: 'evt-1', refId: 'EVT-001', kind: 'fact', label: '金銭交付事実' }),
      makeNode({ id: 'e-1', refId: 'E-001', kind: 'evidence', label: '振込明細' }),
      makeNode({ id: 'doc-1', refId: 'DOC-001', kind: 'document', label: '自作メモ' }),
      makeNode({ id: 'e-free', refId: 'E-002', kind: 'evidence', label: '未接続領収書' }),
    ];
    const edges: PerspectiveGraphEdgeInput[] = [
      { id: 'ed-1', fromId: 'evt-1', toId: 'clm-1', kind: 'supports' },
      { id: 'ed-2', fromId: 'e-1', toId: 'evt-1', kind: 'supports' },
      { id: 'ed-3', fromId: 'doc-1', toId: 'clm-2', kind: 'supports' }, // DOC is NOT objective backing!
    ];

    const res = engine.computePerspectiveLayout(nodes, edges, makeQuery({ perspective: 'claims' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const byId = new Map(res.value.positionedNodes.map((n) => [n.id, n]));
    expect(byId.get('clm-1')?.missingBacking).toBe(false);
    expect(byId.get('clm-2')?.missingBacking).toBe(true);
    expect(byId.get('e-1')?.laneKey).toBe('clm-1');
    expect(byId.get('e-free')?.laneKey).toBe('unlinked-materials');
    expect(res.value.summary.unbackedClaimCount).toBe(1);
    expect(res.value.groupBands.find((b) => b.key === 'clm-1')?.accentKind).toBe('claim');
    expect(res.value.groupBands.find((b) => b.key === 'clm-2')?.accentKind).toBe('warning');
    expect(res.value.groupBands.find((b) => b.key === 'unlinked-materials')?.accentKind).toBe(
      'neutral',
    );
  });

  it('D34-C06: filterKinds, searchQuery, timeline focused-anchor preservation, and urgentDeadlineCount summary work together', () => {
    const nodes: PerspectiveGraphNodeInput[] = [
      makeNode({
        id: 'act-1',
        refId: 'ACT-001',
        kind: 'actor',
        label: '山田太郎',
        canonicalDateYmd: null,
      }),
      makeNode({
        id: 'ddl-1',
        refId: 'DDL-001',
        kind: 'deadline',
        label: '消滅時効',
        canonicalDateYmd: '2026-03-01',
        deadlineUrgency: 'urgent',
        actorIds: ['ACT-001'],
      }),
      makeNode({
        id: 'ddl-2',
        refId: 'DDL-002',
        kind: 'deadline',
        label: '遅延期限',
        canonicalDateYmd: '2026-01-01',
        deadlineUrgency: 'overdue',
      }),
      makeNode({
        id: 'e-1',
        refId: 'E-001',
        kind: 'evidence',
        label: '請求書',
        canonicalDateYmd: '2026-02-01',
      }),
    ];

    const res = engine.computePerspectiveLayout(
      nodes,
      [],
      makeQuery({
        perspective: 'timeline',
        filterKinds: ['deadline'],
        focusAnchorNodeId: 'act-1',
        searchQuery: 'ddl-001',
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.value.positionedNodes.map((n) => n.id)).toEqual(['ddl-1']);
    // Focused undated actor remains in undatedRailItems even though filterKinds=['deadline']
    expect(res.value.undatedRailItems.map((u) => u.id)).toEqual(['act-1']);
    expect(res.value.summary).toEqual({
      totalInputNodes: 4,
      visibleCanvasNodes: 1,
      undatedRailCount: 1,
      inlineRelativeUndatedCount: 0,
      unbackedClaimCount: 0,
      urgentDeadlineCount: 2,
    });
  });
});

describe('D-34 NodeMultiPerspectiveLayoutEngine — Stage B: Falsification', () => {
  it('D34-F01: rejects non-array nodes/edges, non-object query, and invalid enum values', () => {
    const calls = [
      () =>
        engine.computePerspectiveLayout(
          null as unknown as PerspectiveGraphNodeInput[],
          [],
          makeQuery(),
        ),
      () =>
        engine.computePerspectiveLayout(
          [],
          null as unknown as PerspectiveGraphEdgeInput[],
          makeQuery(),
        ),
      () => engine.computePerspectiveLayout([], [], null as unknown as NodePerspectiveQuery),
      () =>
        engine.computePerspectiveLayout(
          [],
          [],
          makeQuery({ perspective: 'invalid' as 'relation' }),
        ),
      () =>
        engine.computePerspectiveLayout(
          [],
          [],
          makeQuery({ timelineGranularity: 'week' as 'day' }),
        ),
      () =>
        engine.computePerspectiveLayout([], [], makeQuery({ filterKinds: ['unknown' as 'fact'] })),
      () =>
        engine.computePerspectiveLayout(
          [],
          [],
          makeQuery({ searchQuery: 123 as unknown as string }),
        ),
      () =>
        engine.computePerspectiveLayout([makeNode({ kind: 'bogus' as 'fact' })], [], makeQuery()),
      () =>
        engine.computePerspectiveLayout(
          [makeNode({ deadlineUrgency: 'critical' as 'urgent' })],
          [],
          makeQuery(),
        ),
      () =>
        engine.computePerspectiveLayout(
          [makeNode({ id: 'n-1' }), makeNode({ id: 'n-2' })],
          [{ id: 'e-1', fromId: 'n-1', toId: 'n-2', kind: 'invalid' as 'supports' }],
          makeQuery(),
        ),
    ];

    for (const invoke of calls) {
      const res = invoke();
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }
  });

  it('D34-F02: rejects blank identifiers, non-finite coordinates, impossible calendar dates, blank actorIds, and blank focusAnchorNodeId', () => {
    const badNodeCases: PerspectiveGraphNodeInput[] = [
      makeNode({ id: '   ' }),
      makeNode({ refId: '' }),
      makeNode({ label: '\t' }),
      makeNode({ freeX: Number.NaN }),
      makeNode({ freeY: Number.POSITIVE_INFINITY }),
      makeNode({ canonicalDateYmd: '2026-02-30' }),
      makeNode({ canonicalDateYmd: '2026/01/15' }),
      makeNode({ canonicalDateYmd: '' }),
      makeNode({ actorIds: ['ACT-001', '   '] }),
    ];

    for (const badNode of badNodeCases) {
      const res = engine.computePerspectiveLayout([badNode], [], makeQuery());
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }

    const blankAnchor = engine.computePerspectiveLayout(
      [makeNode()],
      [],
      makeQuery({ focusAnchorNodeId: '   ' }),
    );
    expect(blankAnchor.ok).toBe(false);
    if (!blankAnchor.ok) {
      expect(blankAnchor.error.code).toBe('INVALID_INPUT');
      expect(blankAnchor.error.field).toBe('focusAnchorNodeId');
    }
  });

  it('D34-F03: rejects duplicate node ids and duplicate edge ids with DUPLICATE_ENTITY', () => {
    const dupNodes = engine.computePerspectiveLayout(
      [makeNode({ id: 'n-1' }), makeNode({ id: ' n-1 ' })],
      [],
      makeQuery(),
    );
    expect(dupNodes.ok).toBe(false);
    if (!dupNodes.ok) expect(dupNodes.error.code).toBe('DUPLICATE_ENTITY');

    const dupEdges = engine.computePerspectiveLayout(
      [makeNode({ id: 'n-1' }), makeNode({ id: 'n-2' })],
      [
        { id: 'e-1', fromId: 'n-1', toId: 'n-2', kind: 'supports' },
        { id: 'e-1', fromId: 'n-2', toId: 'n-1', kind: 'relation' },
      ],
      makeQuery(),
    );
    expect(dupEdges.ok).toBe(false);
    if (!dupEdges.ok) expect(dupEdges.error.code).toBe('DUPLICATE_ENTITY');
  });

  it('D34-F04: handles empty inputs, dangling edges, missing focus anchor, and non-objective-only claim links gracefully', () => {
    const empty = engine.computePerspectiveLayout([], [], makeQuery({ perspective: 'timeline' }));
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.value.positionedNodes).toEqual([]);
      expect(empty.value.canvasWidth).toBe(PERSPECTIVE_MIN_CANVAS_WIDTH);
      expect(empty.value.canvasHeight).toBe(PERSPECTIVE_MIN_CANVAS_HEIGHT);
    }

    const res = engine.computePerspectiveLayout(
      [
        makeNode({
          id: 'clm-1',
          refId: 'CLM-001',
          kind: 'claim',
          label: '主張',
          canonicalDateYmd: null,
        }),
        makeNode({ id: 'evt-1', refId: 'EVT-001', kind: 'fact', label: '事実' }),
      ],
      [
        { id: 'ed-ok', fromId: 'evt-1', toId: 'clm-1', kind: 'supports' },
        { id: 'ed-dangling', fromId: 'evt-1', toId: 'ghost-node', kind: 'relation' },
      ],
      makeQuery({ perspective: 'claims', focusAnchorNodeId: 'unknown-anchor' }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.value.positionedNodes.every((n) => !n.dimmed && !n.highlighted)).toBe(true);
    expect(res.value.positionedNodes.find((n) => n.id === 'clm-1')?.missingBacking).toBe(true);
    expect(res.value.edges.find((e) => e.id === 'ed-dangling')).toMatchObject({
      visible: false,
      highlighted: false,
      dimmed: true,
    });
  });

  it('D34-F05: computes deterministic, collision-free finite coordinates for 200 mixed nodes', () => {
    const kinds: PerspectiveGraphNodeInput['kind'][] = [
      'fact',
      'evidence',
      'claim',
      'transaction',
      'deadline',
      'actor',
      'law',
      'document',
      'message',
      'agreement',
    ];
    const nodes: PerspectiveGraphNodeInput[] = Array.from({ length: 200 }, (_, i) => {
      const kind = kinds[i % kinds.length];
      const month = String((i % 12) + 1).padStart(2, '0');
      const day = String((i % 20) + 1).padStart(2, '0');
      const year = 2024 + (i % 3);
      return makeNode({
        id: `n-${String(i).padStart(3, '0')}`,
        refId: `EVT-${String(i + 1).padStart(3, '0')}`,
        kind,
        label: `ノード ${i}`,
        freeX: (i % 10) * 180,
        freeY: Math.floor(i / 10) * 120,
        canonicalDateYmd: kind === 'actor' || kind === 'law' ? null : `${year}-${month}-${day}`,
      });
    });

    const first = engine.computePerspectiveLayout(
      nodes,
      [],
      makeQuery({ perspective: 'timeline', timelineGranularity: 'month' }),
    );
    const second = engine.computePerspectiveLayout(
      nodes,
      [],
      makeQuery({ perspective: 'timeline', timelineGranularity: 'month' }),
    );
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;

    expect(first.value).toEqual(second.value);
    const coordKeys = new Set<string>();
    for (const node of first.value.positionedNodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      const key = `${node.x}:${node.y}`;
      expect(coordKeys.has(key)).toBe(false);
      coordKeys.add(key);
    }
  });
});

describe('D-34 Rev.2 (v1.7 REQ-135): 全12種エッジ受理＆無日付ノード時系列インライン相対配置', () => {
  const all12EdgeKinds: readonly PerspectiveGraphEdgeInput['kind'][] = [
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
  ];

  it.each(all12EdgeKinds)(
    '[Confirmation] D34-C05a: 全12種 PerspectiveEdgeKind (%s) を接続してもエラーやノード消失が発生しない',
    (edgeKind) => {
      const nodes: PerspectiveGraphNodeInput[] = [
        makeNode({ id: 'n-a', refId: 'EVT-001', label: '出来事A', canonicalDateYmd: '2025-01-10' }),
        makeNode({ id: 'n-u', refId: 'EVT-002', label: '日時不明U', canonicalDateYmd: null }),
      ];
      const edges: PerspectiveGraphEdgeInput[] = [
        { id: 'e-1', fromId: 'n-a', toId: 'n-u', kind: edgeKind },
      ];
      for (const perspective of ['relation', 'timeline', 'actor', 'claims'] as const) {
        const res = engine.computePerspectiveLayout(nodes, edges, makeQuery({ perspective }));
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        const totalRendered = res.value.positionedNodes.length + res.value.undatedRailItems.length;
        expect(totalRendered).toBe(2);
      }
    },
  );

  it('[Confirmation] D34-C05b: 両側挟み込み(A→U→B)・多段(A→U1→U2→B)・片側・無日付同士チェーンを時系列キャンバス上にインライン配置し、真の無アンカーのみレールへ残す', () => {
    const nodes: PerspectiveGraphNodeInput[] = [
      makeNode({ id: 'a', refId: 'EVT-001', label: 'A契約', canonicalDateYmd: '2025-01-10' }),
      makeNode({ id: 'u1', refId: 'EVT-002', label: 'U1やり取り', canonicalDateYmd: null }),
      makeNode({ id: 'u2', refId: 'EVT-003', label: 'U2催告前交渉', canonicalDateYmd: null }),
      makeNode({ id: 'b', refId: 'EVT-004', label: 'B催告', canonicalDateYmd: '2025-03-10' }),
      makeNode({ id: 'u-after', refId: 'EVT-005', label: 'Bの後の出来事', canonicalDateYmd: null }),
      makeNode({
        id: 'u-before',
        refId: 'EVT-006',
        label: 'Aの前の出来事',
        canonicalDateYmd: null,
      }),
      makeNode({ id: 'u-free', refId: 'EVT-007', label: '独立メモ', canonicalDateYmd: null }),
    ];
    const edges: PerspectiveGraphEdgeInput[] = [
      { id: 'e-0', fromId: 'u-before', toId: 'a', kind: 'timeline-next' },
      { id: 'e-1', fromId: 'a', toId: 'u1', kind: 'timeline-next' },
      { id: 'e-2', fromId: 'u1', toId: 'u2', kind: 'causes' },
      { id: 'e-3', fromId: 'u2', toId: 'b', kind: 'timeline-next' },
      { id: 'e-4', fromId: 'b', toId: 'u-after', kind: 'timeline-next' },
    ];

    const res = engine.computePerspectiveLayout(
      nodes,
      edges,
      makeQuery({ perspective: 'timeline', focusAnchorNodeId: 'u1' }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const byId = new Map(res.value.positionedNodes.map((n) => [n.id, n]));
    expect(byId.has('u-before')).toBe(true);
    expect(byId.has('u1')).toBe(true);
    expect(byId.has('u2')).toBe(true);
    expect(byId.has('u-after')).toBe(true);
    expect(byId.has('u-free')).toBe(false);
    expect(res.value.undatedRailItems.map((item) => item.id)).toEqual(['u-free']);

    // Strict horizontal ordering: u-before < a < u1 < u2 < b < u-after
    expect(byId.get('u-before')!.x).toBeLessThan(byId.get('a')!.x);
    expect(byId.get('a')!.x).toBeLessThan(byId.get('u1')!.x);
    expect(byId.get('u1')!.x).toBeLessThan(byId.get('u2')!.x);
    expect(byId.get('u2')!.x).toBeLessThan(byId.get('b')!.x);
    expect(byId.get('b')!.x).toBeLessThan(byId.get('u-after')!.x);

    expect(byId.get('u1')?.isRelativeUndatedSlot).toBe(true);
    expect(byId.get('u1')?.inferredRangeLabel).toBeTruthy();
    expect(byId.get('a')?.isRelativeUndatedSlot).toBe(false);
    expect(byId.get('u1')?.highlighted).toBe(true);
    expect(byId.get('a')?.highlighted).toBe(true);
    expect(byId.get('u2')?.highlighted).toBe(true);
    expect(byId.get('u-after')?.dimmed).toBe(true);

    expect(res.value.edges.every((e) => e.visible)).toBe(true);
    expect(res.value.summary.inlineRelativeUndatedCount).toBe(4);
    expect(res.value.summary.undatedRailCount).toBe(1);
  });

  it('[Confirmation] D34-C05c: afterNodeId / beforeNodeId 指定と無日付のみチェーン(U1→U2)も時系列インライン配置される', () => {
    const nodes: PerspectiveGraphNodeInput[] = [
      makeNode({ id: 'u1', refId: 'EVT-010', label: '先', canonicalDateYmd: null }),
      makeNode({
        id: 'u2',
        refId: 'EVT-011',
        label: '後',
        canonicalDateYmd: null,
        afterNodeId: 'u1',
      }),
    ];
    const res = engine.computePerspectiveLayout(nodes, [], makeQuery({ perspective: 'timeline' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const byId = new Map(res.value.positionedNodes.map((n) => [n.id, n]));
    expect(byId.get('u1')!.x).toBeLessThan(byId.get('u2')!.x);
    expect(res.value.undatedRailItems).toEqual([]);
    expect(res.value.summary.inlineRelativeUndatedCount).toBe(2);
  });

  it('[Falsification #4/#5] D34-F05(v1.7): 循環グラフ・逆転日付アンカー・自己参照・ダングリング参照でも無限ループやノード消失を起こさない', () => {
    const nodes: PerspectiveGraphNodeInput[] = [
      makeNode({ id: 'early', refId: 'EVT-101', label: '早い', canonicalDateYmd: '2025-01-01' }),
      makeNode({ id: 'late', refId: 'EVT-102', label: '遅い', canonicalDateYmd: '2025-06-01' }),
      // Reversed date anchors: after late, before early
      makeNode({
        id: 'u-rev',
        refId: 'EVT-103',
        label: '逆転アンカー',
        canonicalDateYmd: null,
        afterNodeId: 'late',
        beforeNodeId: 'early',
      }),
      // Cycle U1 -> U2 -> U1
      makeNode({ id: 'c1', refId: 'EVT-104', label: '循環1', canonicalDateYmd: null }),
      makeNode({ id: 'c2', refId: 'EVT-105', label: '循環2', canonicalDateYmd: null }),
      // Self-ref + dangling ref only -> safely ignored -> goes to undated rail
      makeNode({
        id: 'u-self',
        refId: 'EVT-106',
        label: '自己参照のみ',
        canonicalDateYmd: null,
        afterNodeId: 'u-self',
        beforeNodeId: 'nonexistent-node',
      }),
    ];
    const edges: PerspectiveGraphEdgeInput[] = [
      { id: 'ec-1', fromId: 'c1', toId: 'c2', kind: 'timeline-next' },
      { id: 'ec-2', fromId: 'c2', toId: 'c1', kind: 'timeline-next' },
    ];

    const res = engine.computePerspectiveLayout(
      nodes,
      edges,
      makeQuery({ perspective: 'timeline' }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const totalRendered = res.value.positionedNodes.length + res.value.undatedRailItems.length;
    expect(totalRendered).toBe(nodes.length);
    for (const n of res.value.positionedNodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
      expect(n.x).toBeGreaterThanOrEqual(0);
    }
    expect(res.value.undatedRailItems.map((i) => i.id)).toEqual(['u-self']);
  });

  describe('[v1.9] REQ-148/149/150 複数線ルーティング・デュアルフィルタ・非ノード型3視点', () => {
    it('[Confirmation] D34-C08: 複数平行/双方向エッジの非重複ラベル座標・アンカー方式・20文字省略', () => {
      const nodes = [
        { id: 'A', x: 100, y: 100, width: 240, height: 100 },
        { id: 'B', x: 500, y: 100, width: 240, height: 100 },
      ];
      const edges = [
        {
          id: 'e1',
          fromId: 'A',
          toId: 'B',
          kind: 'supports' as const,
          label: 'あいうえおかきくけこさしすせそたちつてとなにぬねの',
          direction: 'directed' as const,
          anchorMode: 'border-port' as const,
        },
        {
          id: 'e2',
          fromId: 'A',
          toId: 'B',
          kind: 'causes' as const,
          label: '起因',
          direction: 'bidirectional' as const,
          anchorMode: 'center-clipped' as const,
        },
        {
          id: 'e3',
          fromId: 'B',
          toId: 'A',
          kind: 'contradicts' as const,
          label: '反論',
          direction: 'undirected' as const,
          anchorMode: 'auto' as const,
        },
      ];

      const res = engine.computeRoutedGraphEdges(nodes, edges);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value).toHaveLength(3);
      expect(res.value[0]?.parallelTotal).toBe(3);
      expect(res.value[0]?.displayLabel.length).toBeLessThanOrEqual(21);
      expect(res.value[0]?.fullLabel).toBe('あいうえおかきくけこさしすせそたちつてとなにぬねの');
      expect(res.value[1]?.hasStartArrow).toBe(true);
      expect(res.value[1]?.hasEndArrow).toBe(true);
      expect(res.value[2]?.hasStartArrow).toBe(false);
      expect(res.value[2]?.hasEndArrow).toBe(false);

      const labelYs = res.value.map((r) => Math.round(r.labelPoint.y));
      expect(new Set(labelYs).size).toBe(3);
    });

    it('[Confirmation] D34-C09: デュアルフィルタと方向付き Mermaid 出力が一致する', () => {
      const nodes = [
        makeNode({
          id: 'n1',
          refId: 'E-001',
          kind: 'evidence',
          label: '契約書',
          actorIds: ['act-1'],
        }),
        makeNode({
          id: 'n2',
          refId: 'CLM-001',
          kind: 'claim',
          label: '修繕義務',
          actorIds: ['act-1'],
        }),
        makeNode({ id: 'n3', refId: 'ACT-001', kind: 'actor', label: '管理会社', actorIds: [] }),
      ];
      const edges: readonly PerspectiveGraphEdgeInput[] = [
        {
          id: 'e1',
          fromId: 'n1',
          toId: 'n2',
          kind: 'supports',
          label: '立証',
          direction: 'directed',
        },
        {
          id: 'e2',
          fromId: 'n3',
          toId: 'n2',
          kind: 'involves',
          label: '関与',
          direction: 'undirected',
        },
      ];
      const filterState = {
        visibleNodeKinds: ['evidence', 'claim', 'actor'] as const,
        visibleEdgeKinds: ['supports'] as const,
        showActorNodesOnMap: false,
        searchQuery: '',
      };
      const filtered = engine.filterCanvasNodesAndEdges(nodes, edges, filterState);
      expect(filtered.ok).toBe(true);
      if (!filtered.ok) return;
      expect(filtered.value.visibleNodeIds).toEqual(['n1', 'n2']);
      expect(filtered.value.visibleEdgeIds).toEqual(['e1']);

      const mermaid = engine.exportFilteredGraphMermaid({ nodes, edges, filterState });
      expect(mermaid.ok).toBe(true);
      if (!mermaid.ok) return;
      expect(mermaid.value).toContain('-->');
      expect(mermaid.value).not.toContain('管理会社');
    });

    it('[Confirmation] D34-C10: 非ノード3視点（時系列・組織ツリー/マトリクス・3値認否マトリクス）が決定的VMを生成する', () => {
      const timeline = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'ctx1',
            refId: 'CTX-001',
            kind: 'context',
            label: '背景',
            canonicalDateYmd: null,
            contextCategory: 'property-condition',
          }),
          makeNode({
            id: 'e1',
            refId: 'EVT-20260110-001',
            kind: 'fact',
            label: '漏水',
            canonicalDateYmd: '2026-01-10',
          }),
        ],
        granularity: 'month',
      });
      expect(timeline.ok).toBe(true);
      if (timeline.ok) {
        expect(timeline.value.pinnedContexts).toHaveLength(1);
        expect(timeline.value.datedBuckets[0]?.bucketKey).toBe('2026-01');
      }

      const actorVm = engine.projectActorRelationPerspectiveViewModel({
        actors: [
          {
            actorId: 'a1',
            displayName: '本社',
            roleLabel: '親',
            kindLabel: '法人',
            parentActorId: null,
          },
          {
            actorId: 'a2',
            displayName: '支店',
            roleLabel: '子',
            kindLabel: '部署',
            parentActorId: 'a1',
          },
        ],
        nodes: [
          makeNode({ id: 'e1', refId: 'EVT-1', kind: 'fact', label: '通知', actorIds: ['a1'] }),
        ],
        edges: [{ id: 'r1', fromId: 'a1', toId: 'a2', kind: 'hierarchy', label: '指揮' }],
        selectedActorId: 'a1',
      });
      expect(actorVm.ok).toBe(true);
      if (actorVm.ok) {
        expect(actorVm.value.orgTreeRoots[0]?.children[0]?.actorId).toBe('a2');
        expect(actorVm.value.relationMatrixCells).toHaveLength(1);
      }

      const claimsVm = engine.projectClaimsMatrixPerspectiveViewModel({
        claims: [
          {
            claimId: 'CLM-1',
            nodeId: 'c1',
            side: 'self-claim',
            title: '客観あり',
            statement: 's',
            admissionStatus: 'pending',
            linkedRefs: ['E-001'],
            actorIds: [],
          },
          {
            claimId: 'CLM-2',
            nodeId: 'c2',
            side: 'opponent-allegation',
            title: '背景のみ',
            statement: 's',
            admissionStatus: 'denied',
            linkedRefs: ['CTX-001'],
            actorIds: [],
          },
        ],
        nodes: [
          makeNode({ id: 'n-e1', refId: 'E-001', kind: 'evidence', label: '契約書' }),
          makeNode({ id: 'n-ctx', refId: 'CTX-001', kind: 'context', label: '背景' }),
        ],
        edges: [{ id: 'cx', fromId: 'c1', toId: 'c2', kind: 'contradicts', label: '対立' }],
      });
      expect(claimsVm.ok).toBe(true);
      if (claimsVm.ok) {
        expect(claimsVm.value.selfClaims[0]?.hasObjectiveBacking).toBe(true);
        expect(claimsVm.value.opponentClaims[0]?.hasObjectiveBacking).toBe(false);
        expect(claimsVm.value.unbackedClaimIds).toEqual(['CLM-2']);
      }
    });

    it('[Falsification] D34-F08: ゼロ距離NaN防止・循環組織ツリー無限再帰防止・Mermaid XSSサニタイズ', () => {
      const zeroDist = engine.computeRoutedGraphEdges(
        [
          { id: 'A', x: 100, y: 100, width: 240, height: 100 },
          { id: 'B', x: 100, y: 100, width: 240, height: 100 },
        ],
        [{ id: 'e1', fromId: 'A', toId: 'B', kind: 'supports', label: '重複位置' }],
      );
      expect(zeroDist.ok).toBe(true);
      if (zeroDist.ok) {
        expect(Number.isFinite(zeroDist.value[0]?.startPoint.x)).toBe(true);
        expect(Number.isFinite(zeroDist.value[0]?.labelPoint.y)).toBe(true);
      }

      const cycle = engine.projectActorRelationPerspectiveViewModel({
        actors: [
          {
            actorId: 'a1',
            displayName: 'A',
            roleLabel: '',
            kindLabel: '法人',
            parentActorId: 'a2',
          },
          {
            actorId: 'a2',
            displayName: 'B',
            roleLabel: '',
            kindLabel: '法人',
            parentActorId: 'a1',
          },
        ],
        nodes: [],
        edges: [],
      });
      expect(cycle.ok).toBe(true);

      const safeMermaid = engine.exportFilteredGraphMermaid({
        nodes: [
          makeNode({
            id: 'n1',
            refId: 'CLM-1',
            kind: 'claim',
            label: 'A"]<script>alert(1)</script>',
          }),
        ],
        edges: [],
      });
      expect(safeMermaid.ok).toBe(true);
      if (safeMermaid.ok) {
        expect(safeMermaid.value).not.toContain('<script>');
      }
    });
  });

  describe('v2.0 (REQ-158/159) 本格グラフィカル時系列・人物/組織図レイアウト', () => {
    it('[Confirmation] D34-C11: computeGraphicalTimelineLayout は時間比例軸・期間圧縮・基準線・ガント帯・段組み・矢印・密度ミニマップ・分類順を生成する', () => {
      const vmRes = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'ctx-1',
            refId: 'CTX-001',
            kind: 'context',
            label: '入居前からの前提',
            canonicalDateYmd: '2025-01-01',
            endDateYmd: '2025-12-31',
            periodNote: '2025年通年',
            actorIds: ['ACT-001'],
          }),
          makeNode({
            id: 'evt-1',
            refId: 'EVT-001',
            kind: 'fact',
            label: '契約締結',
            canonicalDateYmd: '2025-02-01',
            actorIds: ['ACT-001'],
            partySide: 'self',
          }),
          makeNode({
            id: 'evt-2',
            refId: 'EVT-002',
            kind: 'message',
            label: '同日連絡',
            canonicalDateYmd: '2025-02-01',
            actorIds: ['ACT-001'],
            partySide: 'opponent',
          }),
          makeNode({
            id: 'evt-3',
            refId: 'EVT-003',
            kind: 'fact',
            label: '半年後の通知',
            canonicalDateYmd: '2025-08-15',
            actorIds: ['ACT-002'],
            partySide: 'opponent',
          }),
          makeNode({
            id: 'ddl-1',
            refId: 'DDL-001',
            kind: 'deadline',
            label: '返還期限',
            canonicalDateYmd: '2025-09-01',
            deadlineUrgency: 'urgent',
            actorIds: [],
          }),
          makeNode({
            id: 'agr-1',
            refId: 'AGR-001',
            kind: 'agreement',
            label: '継続保守契約',
            canonicalDateYmd: '2025-02-01',
            endDateYmd: null,
            periodNote: '2025-02-01〜現在',
            actorIds: ['ACT-001'],
          }),
        ],
        granularity: 'month',
      });
      expect(vmRes.ok).toBe(true);
      if (!vmRes.ok) return;

      const byActor = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        edges: [{ id: 'e-1', fromId: 'evt-1', toId: 'evt-3', kind: 'causes', label: '起因' }],
        actorNamesById: { 'ACT-001': '借主A', 'ACT-002': '管理会社B' },
        swimlaneGroupBy: 'actor',
        todayYmd: '2025-09-01',
        viewportWidthPx: 1200,
        gapCompressThresholdDays: 90,
      });
      expect(byActor.ok).toBe(true);
      if (!byActor.ok) return;
      expect(byActor.value.axisTicks.length).toBeGreaterThan(0);
      expect(byActor.value.gapBreaks.length).toBeGreaterThanOrEqual(1);
      expect(byActor.value.gapBreaks[0]?.elapsedLabel.length).toBeGreaterThan(0);
      expect(byActor.value.referenceLines.some((l) => l.kind === 'today')).toBe(true);
      expect(byActor.value.referenceLines.some((l) => l.kind === 'deadline')).toBe(true);
      expect(byActor.value.ganttSpans.length).toBeGreaterThanOrEqual(1);
      expect(byActor.value.ganttSpans.some((s) => s.ongoingEnd)).toBe(true);
      expect(byActor.value.densityBins).toHaveLength(24);
      expect(
        byActor.value.densityBins.every((b) => b.normalizedHeight >= 0 && b.normalizedHeight <= 1),
      ).toBe(true);
      expect(byActor.value.crossLaneArrows).toHaveLength(1);
      expect(byActor.value.crossLaneArrows[0]?.svgPathD).toContain('C');
      const actorLane = byActor.value.swimlanes.find((l) => l.laneId === 'ACT-001');
      expect(actorLane).toBeDefined();
      expect((actorLane?.rowCount ?? 0) >= 2).toBe(true);

      // todayYmd omitted -> no today line (proves zero implicit Date.now())
      const noToday = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        swimlaneGroupBy: 'kind',
      });
      expect(noToday.ok).toBe(true);
      if (noToday.ok) {
        expect(noToday.value.referenceLines.some((l) => l.kind === 'today')).toBe(false);
        expect(noToday.value.swimlanes.length).toBeGreaterThan(0);
      }

      // zoomRange scales X coordinates wider
      const zoomed = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        swimlaneGroupBy: 'actor',
        zoomStartRatio: 0.2,
        zoomEndRatio: 0.6,
        viewportWidthPx: 1200,
      });
      expect(zoomed.ok).toBe(true);
      if (zoomed.ok) {
        expect(Number.isFinite(zoomed.value.svgWidth)).toBe(true);
        expect(zoomed.value.svgWidth).toBeGreaterThanOrEqual(1200);
      }
    });

    it('[Confirmation] D34-C12: verticalSplitEntries は 4 値 partySide・長期空白・無日付/前提分離を正確に算出する', () => {
      const vmRes = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'n-self',
            refId: 'EVT-1',
            kind: 'fact',
            label: '当方通知',
            canonicalDateYmd: '2025-01-10',
            partySide: 'self',
          }),
          makeNode({
            id: 'n-opp',
            refId: 'EVT-2',
            kind: 'fact',
            label: '相手方回答',
            canonicalDateYmd: '2025-05-20',
            partySide: 'opponent',
          }),
          makeNode({
            id: 'n-third',
            refId: 'EVT-3',
            kind: 'fact',
            label: '業者点検',
            canonicalDateYmd: '2025-05-25',
            partySide: 'third-party',
          }),
          makeNode({
            id: 'n-neutral',
            refId: 'EVT-4',
            kind: 'fact',
            label: '中立記録',
            canonicalDateYmd: '2025-05-28',
            partySide: 'neutral',
          }),
          makeNode({
            id: 'n-undated',
            refId: 'EVT-5',
            kind: 'fact',
            label: '時期不明',
            canonicalDateYmd: null,
          }),
        ],
        granularity: 'month',
      });
      expect(vmRes.ok).toBe(true);
      if (!vmRes.ok) return;

      const res = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        swimlaneGroupBy: 'actor',
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      const byId = new Map(res.value.verticalSplitEntries.map((e) => [e.item.id, e]));
      expect(byId.get('n-self')?.side).toBe('left');
      expect(byId.get('n-opp')?.side).toBe('right');
      expect(byId.get('n-third')?.side).toBe('left');
      expect(byId.get('n-neutral')?.side).toBe('center');
      expect(byId.get('n-opp')?.isLongGap).toBe(true);
      expect(byId.get('n-opp')?.elapsedGapLabel).not.toBeNull();
      expect(byId.has('n-undated')).toBe(false);
    });

    it('[Confirmation] D34-C13: computeGraphicalActorRelationLayout は 4 表現すべての幾何レイアウトを決定論生成する', () => {
      const vmRes = engine.projectActorRelationPerspectiveViewModel({
        actors: [
          {
            actorId: 'ACT-1',
            displayName: '管理会社本社',
            roleLabel: '貸主代理',
            kindLabel: '法人・組織',
            actorKind: 'organization',
            factionZone: 'opponent',
            parentActorId: null,
          },
          {
            actorId: 'ACT-2',
            displayName: '修繕課',
            roleLabel: '担当部署',
            kindLabel: '部署',
            actorKind: 'department',
            factionZone: 'opponent',
            parentActorId: 'ACT-1',
          },
          {
            actorId: 'ACT-3',
            displayName: '借主A',
            roleLabel: '契約者',
            kindLabel: '個人',
            actorKind: 'person',
            factionZone: 'self',
            parentActorId: null,
          },
          {
            actorId: 'ACT-4',
            displayName: '修繕業者C',
            roleLabel: '点検',
            kindLabel: '法人・組織',
            actorKind: 'organization',
            factionZone: 'third-party',
            parentActorId: null,
          },
        ],
        nodes: [],
        edges: [
          {
            id: 'E-1',
            fromId: 'ACT-1',
            toId: 'ACT-2',
            kind: 'hierarchy',
            label: '管轄',
            direction: 'directed',
          },
          {
            id: 'E-2',
            fromId: 'ACT-3',
            toId: 'ACT-2',
            kind: 'communication',
            label: '連絡',
            direction: 'bidirectional',
          },
          {
            id: 'E-3',
            fromId: 'ACT-2',
            toId: 'ACT-4',
            kind: 'relation',
            label: '発注',
            direction: 'directed',
          },
        ],
        selectedActorId: 'ACT-3',
      });
      expect(vmRes.ok).toBe(true);
      if (!vmRes.ok) return;

      const layout = engine.computeGraphicalActorRelationLayout({
        viewModel: vmRes.value,
        collapsedBranchIds: [],
        selectedActorId: 'ACT-3',
        viewportWidthPx: 1200,
      });
      expect(layout.ok).toBe(true);
      if (!layout.ok) return;

      expect(layout.value.orgChart.enclosureBoxes.length).toBeGreaterThanOrEqual(1);
      expect(layout.value.orgChart.nodeBoxes).toHaveLength(4);
      expect(layout.value.orgChart.elbowConnectors.some((c) => c.style === 'solid')).toBe(true);
      expect(layout.value.orgChart.elbowConnectors.some((c) => c.style === 'dashed')).toBe(true);

      const collapsed = engine.computeGraphicalActorRelationLayout({
        viewModel: vmRes.value,
        collapsedBranchIds: ['ACT-1'],
        selectedActorId: 'ACT-3',
      });
      expect(collapsed.ok).toBe(true);
      if (collapsed.ok) {
        expect(collapsed.value.orgChart.nodeBoxes.some((n) => n.actorId === 'ACT-2')).toBe(false);
        const enc = collapsed.value.orgChart.enclosureBoxes.find((e) => e.actorId === 'ACT-1');
        expect(enc?.isCollapsed).toBe(true);
        expect(enc?.descendantCount).toBe(1);
      }

      expect(layout.value.sociogram.factionZones.length).toBe(3);
      expect(layout.value.sociogram.nodes).toHaveLength(4);
      expect(
        layout.value.sociogram.edges.every((e) => e.strokeWidthPx >= 1.5 && e.strokeWidthPx <= 5),
      ).toBe(true);

      expect(layout.value.egoNetwork.centerActorId).toBe('ACT-3');
      const egoById = new Map(layout.value.egoNetwork.nodes.map((n) => [n.actorId, n]));
      expect(egoById.get('ACT-3')?.ring).toBe(0);
      expect(egoById.get('ACT-2')?.ring).toBe(1);
      expect(egoById.get('ACT-4')?.ring).toBe(2);
      expect(layout.value.egoNetwork.edges.some((e) => e.isAlterAlterTie)).toBe(true);

      expect(layout.value.heatmapMatrix.orderedActorIds).toHaveLength(4);
      expect(
        layout.value.heatmapMatrix.cells.every(
          (c) => c.intensityLevel >= 0 && c.intensityLevel <= 4,
        ),
      ).toBe(true);
    });

    it('[Confirmation] D34-C14: 既存関数（computePerspectiveLayout 等）が非デグレで動作する', () => {
      const res = engine.projectTimelinePerspectiveViewModel({
        nodes: [makeNode({ id: 'n1', canonicalDateYmd: '2026-01-01' })],
        granularity: 'month',
      });
      expect(res.ok).toBe(true);
      const routed = engine.computeRoutedGraphEdges(
        [
          { id: 'A', x: 0, y: 0, width: 200, height: 100 },
          { id: 'B', x: 400, y: 0, width: 200, height: 100 },
        ],
        [{ id: 'e1', fromId: 'A', toId: 'B', kind: 'supports', label: '裏付け' }],
      );
      expect(routed.ok).toBe(true);
    });

    it('[Falsification] D34-F09: 空データ・不正パラメータ・100年超スパン・同日20件集中で破綻しない', () => {
      const emptyVm = engine.projectTimelinePerspectiveViewModel({
        nodes: [],
        granularity: 'month',
      });
      expect(emptyVm.ok).toBe(true);
      if (!emptyVm.ok) return;

      const emptyLayout = engine.computeGraphicalTimelineLayout({
        viewModel: emptyVm.value,
        swimlaneGroupBy: 'actor',
      });
      expect(emptyLayout.ok).toBe(true);
      if (emptyLayout.ok) {
        expect(emptyLayout.value.minDateYmd).toBeNull();
        expect(emptyLayout.value.maxDateYmd).toBeNull();
        expect(Number.isFinite(emptyLayout.value.svgWidth)).toBe(true);
        expect(Number.isFinite(emptyLayout.value.svgHeight)).toBe(true);
      }

      const badToday = engine.computeGraphicalTimelineLayout({
        viewModel: emptyVm.value,
        swimlaneGroupBy: 'actor',
        todayYmd: '2026-13-40',
      });
      expect(badToday.ok).toBe(false);
      if (!badToday.ok) expect(badToday.error.field).toBe('todayYmd');

      const badZoom = engine.computeGraphicalTimelineLayout({
        viewModel: emptyVm.value,
        swimlaneGroupBy: 'actor',
        zoomStartRatio: 0.8,
        zoomEndRatio: 0.2,
      });
      expect(badZoom.ok).toBe(false);

      const badViewport = engine.computeGraphicalTimelineLayout({
        viewModel: emptyVm.value,
        swimlaneGroupBy: 'actor',
        viewportWidthPx: 0,
      });
      expect(badViewport.ok).toBe(false);
      if (!badViewport.ok) expect(badViewport.error.field).toBe('viewportWidthPx');

      const badGroup = engine.computeGraphicalTimelineLayout({
        viewModel: emptyVm.value,
        swimlaneGroupBy: 'invalid' as unknown as 'actor',
      });
      expect(badGroup.ok).toBe(false);
      if (!badGroup.ok) expect(badGroup.error.field).toBe('swimlaneGroupBy');

      const crowdedNodes: PerspectiveGraphNodeInput[] = [
        makeNode({ id: 'old', refId: 'EVT-OLD', canonicalDateYmd: '1920-01-01', label: '100年前' }),
        ...Array.from({ length: 20 }, (_, i) =>
          makeNode({
            id: `c-${i}`,
            refId: `EVT-C-${i}`,
            canonicalDateYmd: '2026-05-01',
            label: `同日事象${i}`,
            actorIds: ['ACT-1'],
          }),
        ),
      ];
      const crowdedVm = engine.projectTimelinePerspectiveViewModel({
        nodes: crowdedNodes,
        granularity: 'day',
      });
      expect(crowdedVm.ok).toBe(true);
      if (!crowdedVm.ok) return;
      const crowdedRes = engine.computeGraphicalTimelineLayout({
        viewModel: crowdedVm.value,
        swimlaneGroupBy: 'actor',
      });
      expect(crowdedRes.ok).toBe(true);
      if (crowdedRes.ok) {
        expect(Number.isFinite(crowdedRes.value.svgWidth)).toBe(true);
        expect(Number.isFinite(crowdedRes.value.svgHeight)).toBe(true);
      }
    });

    it('[Falsification] D34-F10: 人物0件・循環hierarchy・不正viewport/collapsedBranchIds・未知focusActorIdで安全動作する', () => {
      const emptyVm = engine.projectActorRelationPerspectiveViewModel({
        actors: [],
        nodes: [],
        edges: [],
      });
      expect(emptyVm.ok).toBe(true);
      if (!emptyVm.ok) return;
      const emptyRes = engine.computeGraphicalActorRelationLayout({ viewModel: emptyVm.value });
      expect(emptyRes.ok).toBe(true);
      if (emptyRes.ok) {
        expect(emptyRes.value.egoNetwork.centerActorId).toBeNull();
        expect(Number.isFinite(emptyRes.value.orgChart.svgWidth)).toBe(true);
      }

      const badViewport = engine.computeGraphicalActorRelationLayout({
        viewModel: emptyVm.value,
        viewportWidthPx: -10,
      });
      expect(badViewport.ok).toBe(false);
      if (!badViewport.ok) expect(badViewport.error.field).toBe('viewportWidthPx');

      const badCollapsed = engine.computeGraphicalActorRelationLayout({
        viewModel: emptyVm.value,
        collapsedBranchIds: [123 as unknown as string],
      });
      expect(badCollapsed.ok).toBe(false);
      if (!badCollapsed.ok) expect(badCollapsed.error.field).toBe('collapsedBranchIds');

      const cycleVm = engine.projectActorRelationPerspectiveViewModel({
        actors: [
          { actorId: 'A', displayName: 'A', roleLabel: '', kindLabel: '法人', parentActorId: 'C' },
          { actorId: 'B', displayName: 'B', roleLabel: '', kindLabel: '法人', parentActorId: 'A' },
          { actorId: 'C', displayName: 'C', roleLabel: '', kindLabel: '法人', parentActorId: 'B' },
        ],
        nodes: [],
        edges: [],
        selectedActorId: 'NON_EXISTENT',
      });
      expect(cycleVm.ok).toBe(true);
      if (!cycleVm.ok) return;
      const cycleRes = engine.computeGraphicalActorRelationLayout({
        viewModel: cycleVm.value,
        selectedActorId: 'NON_EXISTENT',
      });
      expect(cycleRes.ok).toBe(true);
      if (cycleRes.ok) {
        expect(cycleRes.value.orgChart.nodeBoxes.length).toBe(3);
      }
    });
  });

  describe('v2.2 (REQ-166) displayDateLabel 部分精度透過・右端カード/ガントバー SVG 水平内包', () => {
    it('[Confirmation] V22-TL-C03: displayDateLabel を透過保持し、単日および maxDay 右端カード・ガントバーが svgWidth 内に完全収容される', () => {
      const vmRes = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'evt-ym',
            refId: 'EVT-YM',
            kind: 'fact',
            label: '3月頃の出来事',
            canonicalDateYmd: '2026-03-01',
            displayDateLabel: '2026年3月',
            actorIds: ['ACT-1'],
          }),
          makeNode({
            id: 'evt-max',
            refId: 'EVT-MAX',
            kind: 'fact',
            label: '最終日の出来事',
            canonicalDateYmd: '2026-06-30',
            endDateYmd: '2026-06-30',
            actorIds: ['ACT-1'],
          }),
          makeNode({
            id: 'agr-span',
            refId: 'AGR-1',
            kind: 'agreement',
            label: '契約期間',
            canonicalDateYmd: '2026-03-01',
            endDateYmd: '2026-06-30',
            actorIds: ['ACT-1'],
          }),
        ],
        granularity: 'month',
      });
      expect(vmRes.ok).toBe(true);
      if (!vmRes.ok) return;

      const ymItem = vmRes.value.datedBuckets
        .flatMap((b) => b.items)
        .find((item) => item.id === 'evt-ym');
      expect(ymItem?.displayDateLabel).toBe('2026年3月');

      const layoutRes = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        swimlaneGroupBy: 'actor',
        viewportWidthPx: 900,
      });
      expect(layoutRes.ok).toBe(true);
      if (!layoutRes.ok) return;

      const { svgWidth, swimlanes, ganttSpans } = layoutRes.value;
      for (const lane of swimlanes) {
        for (const ev of lane.events) {
          expect(ev.xPx + ev.widthPx).toBeLessThanOrEqual(svgWidth);
        }
      }
      for (const span of ganttSpans) {
        expect(span.startX + span.widthPx).toBeLessThanOrEqual(svgWidth);
      }

      // 単日（minDay === maxDay）ケースでも右端見切れゼロ
      const singleVm = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'single-1',
            refId: 'EVT-SINGLE',
            kind: 'fact',
            label: '単日出来事',
            canonicalDateYmd: '2026-05-01',
            displayDateLabel: '2026年5月',
          }),
        ],
        granularity: 'day',
      });
      expect(singleVm.ok).toBe(true);
      if (!singleVm.ok) return;
      const singleLayout = engine.computeGraphicalTimelineLayout({
        viewModel: singleVm.value,
        swimlaneGroupBy: 'kind',
        viewportWidthPx: 640,
      });
      expect(singleLayout.ok).toBe(true);
      if (!singleLayout.ok) return;
      const placed = singleLayout.value.swimlanes.flatMap((l) => l.events);
      expect(placed).toHaveLength(1);
      expect(placed[0].xPx + placed[0].widthPx).toBeLessThanOrEqual(singleLayout.value.svgWidth);
      expect(placed[0].item.displayDateLabel).toBe('2026年5月');
    });

    it('[Falsification #2/#10] V22-TL-F02: 極端狭幅 480px かつ maxDay 同一レーン 4 件集中でも全要素が有限座標で svgWidth 内に収まる', () => {
      const crowdedVm = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'e-start',
            refId: 'EVT-0',
            canonicalDateYmd: '2026-01-01',
            actorIds: ['ACT-1'],
          }),
          ...Array.from({ length: 4 }, (_, i) =>
            makeNode({
              id: `e-end-${i}`,
              refId: `EVT-END-${i}`,
              label: `最終日集中事象${i}`,
              canonicalDateYmd: '2026-06-30',
              actorIds: ['ACT-1'],
            }),
          ),
        ],
        granularity: 'month',
      });
      expect(crowdedVm.ok).toBe(true);
      if (!crowdedVm.ok) return;

      const res = engine.computeGraphicalTimelineLayout({
        viewModel: crowdedVm.value,
        swimlaneGroupBy: 'actor',
        viewportWidthPx: 480,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      for (const lane of res.value.swimlanes) {
        for (const ev of lane.events) {
          expect(Number.isFinite(ev.xPx)).toBe(true);
          expect(Number.isFinite(ev.widthPx)).toBe(true);
          expect(ev.widthPx).toBeGreaterThanOrEqual(1);
          expect(ev.xPx + ev.widthPx).toBeLessThanOrEqual(res.value.svgWidth);
        }
      }
    });
  });

  describe('[v2.3] D-34 Rev.6: 相対順序軸(axisMode)・存在可能範囲バー・縦ブラケット連動・タイトル最優先 (REQ-169, REQ-170, REQ-172, REQ-174)', () => {
    it('[Confirmation] D34-C01 (v2.3): 暦日0件＋timeline-next連鎖(A→B→C)で axisMode=relative-order・順序バケット・順序目盛り・全3モード算出が成立する', () => {
      const nodes: PerspectiveGraphNodeInput[] = [
        makeNode({ id: 'n-a', refId: 'EVT-A', label: '初回相談', canonicalDateYmd: null }),
        makeNode({ id: 'n-b', refId: 'EVT-B', label: '書面送付', canonicalDateYmd: null }),
        makeNode({ id: 'n-c', refId: 'EVT-C', label: '相手方回答', canonicalDateYmd: null }),
      ];
      const edges: PerspectiveGraphEdgeInput[] = [
        { id: 'e-1', fromId: 'n-a', toId: 'n-b', kind: 'timeline-next' },
        { id: 'e-2', fromId: 'n-b', toId: 'n-c', kind: 'timeline-next' },
      ];

      const vmRes = engine.projectTimelinePerspectiveViewModel({
        nodes,
        edges,
        granularity: 'month',
      });
      expect(vmRes.ok).toBe(true);
      if (!vmRes.ok) return;
      expect(vmRes.value.axisMode).toBe('relative-order');
      expect(vmRes.value.datedBuckets.length).toBeGreaterThanOrEqual(3);
      expect(vmRes.value.datedBuckets.flatMap((b) => b.items).map((i) => i.refId)).toEqual([
        'EVT-A',
        'EVT-B',
        'EVT-C',
      ]);
      expect(vmRes.value.undatedItems).toHaveLength(0);

      const layoutRes = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        edges,
        swimlaneGroupBy: 'kind',
        viewportWidthPx: 960,
      });
      expect(layoutRes.ok).toBe(true);
      if (!layoutRes.ok) return;
      expect(layoutRes.value.axisMode).toBe('relative-order');
      expect(layoutRes.value.axisTicks.map((t) => t.label)).toContain('順序 1');
      expect(layoutRes.value.swimlanes.length).toBeGreaterThan(0);
      expect(layoutRes.value.verticalSplitEntries).toHaveLength(3);
    });

    it('[Confirmation] D34-C02 (v2.3): 暦日0件＋causes(A→B)＋between(A, B)で axisMode=relative-order・XがrangeItems/uncertaintyBandsに入り完全孤立0件となる', () => {
      const nodes: PerspectiveGraphNodeInput[] = [
        makeNode({ id: 'n-a', refId: 'EVT-A', label: '賃貸借契約', canonicalDateYmd: null }),
        makeNode({
          id: 'n-b',
          refId: 'MSG-B',
          kind: 'message',
          label: '督促メール',
          canonicalDateYmd: null,
        }),
        makeNode({
          id: 'n-x',
          refId: 'CLM-X',
          kind: 'claim',
          label: '口頭約束',
          canonicalDateYmd: null,
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'entity', refId: 'EVT-A' },
            upper: { kind: 'entity', refId: 'MSG-B' },
          },
        }),
      ];
      const edges: PerspectiveGraphEdgeInput[] = [
        { id: 'e-c', fromId: 'n-a', toId: 'n-b', kind: 'causes' },
      ];

      const vmRes = engine.projectTimelinePerspectiveViewModel({
        nodes,
        edges,
        granularity: 'month',
      });
      expect(vmRes.ok).toBe(true);
      if (!vmRes.ok) return;
      expect(vmRes.value.axisMode).toBe('relative-order');
      expect(vmRes.value.rangeItems).toHaveLength(1);
      expect(vmRes.value.rangeItems?.[0]?.isUncertaintyRange).toBe(true);
      expect(vmRes.value.rangeItems?.[0]?.rangeDisplayLabel).toBe('賃貸借契約 〜 督促メール の間');
      expect(vmRes.value.undatedItems).toHaveLength(0);

      const layoutRes = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        edges,
        swimlaneGroupBy: 'kind',
      });
      expect(layoutRes.ok).toBe(true);
      if (!layoutRes.ok) return;
      expect(layoutRes.value.uncertaintyBands).toHaveLength(1);
      expect(layoutRes.value.uncertaintyBands?.[0]?.rangeKind).toBe('between');
    });

    it('[Confirmation] D34-C03 / D34-C04 / D34-C05 / D34-C06 (v2.3): 暦日軸上の4種相対表現・ハイブリッド境界・幾何不変条件・coveredEntryIds決定表を検証する', () => {
      const nodes: PerspectiveGraphNodeInput[] = [
        makeNode({
          id: 'n-a',
          refId: 'EVT-A',
          label: '契約締結',
          canonicalDateYmd: '2025-10-01',
          actorIds: ['ACT-1'],
        }),
        makeNode({
          id: 'n-b',
          refId: 'EVT-B',
          label: '督促送付',
          canonicalDateYmd: '2025-10-31',
          actorIds: ['ACT-1'],
        }),
        makeNode({
          id: 'n-x',
          refId: 'EVT-X',
          label: '中間交渉',
          canonicalDateYmd: null,
          actorIds: ['ACT-1'],
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'entity', refId: 'EVT-A' },
            upper: { kind: 'entity', refId: 'EVT-B' },
          },
        }),
        makeNode({
          id: 'n-y',
          refId: 'EVT-Y',
          label: '督促後の連絡',
          canonicalDateYmd: null,
          actorIds: ['ACT-1'],
          temporalExpression: {
            kind: 'after',
            lower: { kind: 'entity', refId: 'EVT-B' },
          },
        }),
        makeNode({
          id: 'n-z',
          refId: 'EVT-Z',
          label: '契約前の下見',
          canonicalDateYmd: null,
          actorIds: ['ACT-1'],
          temporalExpression: {
            kind: 'before',
            upper: { kind: 'entity', refId: 'EVT-A' },
          },
        }),
        makeNode({
          id: 'n-w',
          refId: 'EVT-W',
          label: '契約頃のメモ',
          canonicalDateYmd: null,
          actorIds: ['ACT-1'],
          temporalExpression: {
            kind: 'around',
            anchor: { kind: 'entity', refId: 'EVT-A' },
          },
        }),
        makeNode({
          id: 'n-hyb',
          refId: 'DOC-HYB',
          kind: 'document',
          label: 'ハイブリッド期間文書',
          canonicalDateYmd: null,
          actorIds: ['ACT-1'],
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
            upper: { kind: 'entity', refId: 'EVT-B' },
          },
        }),
        makeNode({
          id: 'n-u',
          refId: 'EVT-U',
          label: '完全孤立メモ',
          canonicalDateYmd: null,
          actorIds: ['ACT-1'],
          temporalExpression: { kind: 'unknown' },
        }),
      ];

      const vmRes = engine.projectTimelinePerspectiveViewModel({
        nodes,
        granularity: 'day',
      });
      expect(vmRes.ok).toBe(true);
      if (!vmRes.ok) return;
      expect(vmRes.value.axisMode).toBe('calendar');
      expect(vmRes.value.rangeItems).toHaveLength(5);
      expect(vmRes.value.undatedItems.map((u) => u.refId)).toEqual(['EVT-U']);

      const layoutRes = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        swimlaneGroupBy: 'actor',
        viewportWidthPx: 1000,
      });
      expect(layoutRes.ok).toBe(true);
      if (!layoutRes.ok) return;

      // 範囲項目は verticalSplitEntries の点行へ架空混入しない
      expect(layoutRes.value.verticalSplitEntries.map((e) => e.item.refId)).toEqual([
        'EVT-A',
        'EVT-B',
      ]);

      const bands = layoutRes.value.uncertaintyBands ?? [];
      expect(bands).toHaveLength(5);
      const bandByRef = new Map(bands.map((b) => [b.item.refId, b]));
      expect(bandByRef.get('EVT-X')?.openStart).toBe(false);
      expect(bandByRef.get('EVT-X')?.openEnd).toBe(false);
      expect(bandByRef.get('EVT-Y')?.openEnd).toBe(true);
      expect(bandByRef.get('EVT-Z')?.openStart).toBe(true);
      expect(bandByRef.get('EVT-W')?.openStart).toBe(false);
      expect(bandByRef.get('EVT-W')?.openEnd).toBe(false);
      expect(bandByRef.get('DOC-HYB')?.openStart).toBe(false);
      expect(bandByRef.get('DOC-HYB')?.openEnd).toBe(false);

      // SVG 水平内包保証
      for (const band of bands) {
        expect(band.widthPx).toBeGreaterThan(0);
        expect(band.startX).toBeGreaterThanOrEqual(layoutRes.value.laneLabelWidthPx);
        expect(band.startX + band.widthPx).toBeLessThanOrEqual(layoutRes.value.svgWidth);
      }

      // 同一レーン内の点イベントと staggerRow が衝突しない
      const lane0 = layoutRes.value.swimlanes[0];
      const eventRows = new Set(lane0?.events.map((e) => e.staggerRow) ?? []);
      for (const band of bands.filter((b) => b.laneId === lane0?.laneId)) {
        expect(eventRows.has(band.staggerRow)).toBe(false);
      }

      // verticalSplitRangeEntries の coveredEntryIds 決定表
      const splitRanges = layoutRes.value.verticalSplitRangeEntries ?? [];
      expect(splitRanges).toHaveLength(5);
      const srByRef = new Map(splitRanges.map((r) => [r.item.refId, r]));
      expect(srByRef.get('EVT-X')?.coveredEntryIds).toEqual(['n-a', 'n-b']);
      expect(srByRef.get('EVT-Y')?.coveredEntryIds).toEqual(['n-b']);
      expect(srByRef.get('EVT-Z')?.coveredEntryIds).toEqual(['n-a']);
      expect(srByRef.get('EVT-W')?.coveredEntryIds).toEqual(['n-a']);
    });

    it('[Confirmation] D34-C07 / D34-C08 / D34-C09 / D34-C10 (v2.3): 完全孤立empty・全9種混在・期限基準線タイトル最優先・非時系列エッジ除外を検証する', () => {
      // D34-C07: 全項目完全孤立 → axisMode === 'empty'
      const emptyVm = engine.projectTimelinePerspectiveViewModel({
        nodes: [makeNode({ id: 'u1', refId: 'EVT-U1', canonicalDateYmd: null })],
        granularity: 'month',
      });
      expect(emptyVm.ok).toBe(true);
      if (emptyVm.ok) {
        expect(emptyVm.value.axisMode).toBe('empty');
        expect(emptyVm.value.datedBuckets).toEqual([]);
        expect(emptyVm.value.rangeItems).toEqual([]);
        expect(emptyVm.value.undatedItems).toHaveLength(1);
      }

      // D34-C08 & D34-C09: 全9種混在＋期限基準線に DDL- 接頭辞なし
      const all9Nodes: PerspectiveGraphNodeInput[] = [
        makeNode({
          id: 'n-evt',
          refId: 'EVT-1',
          kind: 'fact',
          label: '契約締結',
          canonicalDateYmd: '2025-10-01',
        }),
        makeNode({
          id: 'n-ctx',
          refId: 'CTX-1',
          kind: 'context',
          label: '築30年背景',
          canonicalDateYmd: null,
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-1' } },
        }),
        makeNode({
          id: 'n-clm',
          refId: 'CLM-1',
          kind: 'claim',
          label: '修繕請求',
          canonicalDateYmd: null,
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-1' } },
        }),
        makeNode({
          id: 'n-ddl',
          refId: 'DDL-20251020-001',
          kind: 'deadline',
          label: '消滅時効満了',
          canonicalDateYmd: '2025-10-20',
        }),
        makeNode({
          id: 'n-agr',
          refId: 'AGR-1',
          kind: 'agreement',
          label: '賃貸借契約',
          canonicalDateYmd: '2025-10-05',
        }),
        makeNode({
          id: 'n-tx',
          refId: 'TX-1',
          kind: 'transaction',
          label: '敷金振込',
          canonicalDateYmd: null,
          temporalExpression: { kind: 'around', anchor: { kind: 'entity', refId: 'AGR-1' } },
        }),
        makeNode({
          id: 'n-msg',
          refId: 'MSG-1',
          kind: 'message',
          label: '督促LINE',
          canonicalDateYmd: null,
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'entity', refId: 'AGR-1' },
            upper: { kind: 'entity', refId: 'DDL-20251020-001' },
          },
        }),
        makeNode({
          id: 'n-ev',
          refId: 'E-1',
          kind: 'evidence',
          label: '契約書PDF',
          canonicalDateYmd: null,
          temporalExpression: {
            kind: 'before',
            upper: { kind: 'entity', refId: 'DDL-20251020-001' },
          },
        }),
        makeNode({
          id: 'n-doc',
          refId: 'DOC-1',
          kind: 'document',
          label: '内容証明案',
          canonicalDateYmd: null,
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'MSG-1' } },
        }),
      ];
      const all9Vm = engine.projectTimelinePerspectiveViewModel({
        nodes: all9Nodes,
        granularity: 'day',
      });
      expect(all9Vm.ok).toBe(true);
      if (all9Vm.ok) {
        expect(all9Vm.value.axisMode).toBe('calendar');
        expect(all9Vm.value.undatedItems).toHaveLength(0);
        const layout = engine.computeGraphicalTimelineLayout({
          viewModel: all9Vm.value,
          swimlaneGroupBy: 'kind',
        });
        expect(layout.ok).toBe(true);
        if (layout.ok) {
          const ddlLine = layout.value.referenceLines.find((r) => r.kind === 'deadline');
          expect(ddlLine?.label).toBe('期限: 消滅時効満了');
          expect(ddlLine?.label).not.toContain('DDL-20251020-001');
        }
      }

      // D34-C10: 非時系列エッジのみの無日付ノードは完全孤立
      const nonTemporalOnly = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({ id: 'a', refId: 'EVT-A', canonicalDateYmd: null }),
          makeNode({ id: 'b', refId: 'CLM-B', kind: 'claim', canonicalDateYmd: null }),
        ],
        edges: [{ id: 'e-sup', fromId: 'a', toId: 'b', kind: 'supports' }],
        granularity: 'month',
      });
      expect(nonTemporalOnly.ok).toBe(true);
      if (nonTemporalOnly.ok) {
        expect(nonTemporalOnly.value.axisMode).toBe('empty');
        expect(nonTemporalOnly.value.undatedItems).toHaveLength(2);
      }
    });

    it('[Falsification #1/#4/#8] D34-F01 (v2.3): edges の非配列・未知 kind は INVALID_INPUT、重複 ID は DUPLICATE_ENTITY を返す', () => {
      const baseNodes = [makeNode({ id: 'a', refId: 'EVT-A' })];
      const notArr = engine.projectTimelinePerspectiveViewModel({
        nodes: baseNodes,
        edges: 'invalid' as unknown as readonly PerspectiveGraphEdgeInput[],
        granularity: 'day',
      });
      expect(notArr.ok).toBe(false);
      if (!notArr.ok) expect(notArr.error.code).toBe('INVALID_INPUT');

      const badKind = engine.projectTimelinePerspectiveViewModel({
        nodes: baseNodes,
        edges: [
          {
            id: 'e1',
            fromId: 'a',
            toId: 'b',
            kind: 'bogus' as unknown as PerspectiveGraphEdgeInput['kind'],
          },
        ],
        granularity: 'day',
      });
      expect(badKind.ok).toBe(false);
      if (!badKind.ok) expect(badKind.error.code).toBe('INVALID_INPUT');

      const dupEdge = engine.projectTimelinePerspectiveViewModel({
        nodes: baseNodes,
        edges: [
          { id: 'EDGE-1', fromId: 'a', toId: 'b', kind: 'timeline-next' },
          { id: 'EDGE-1', fromId: 'b', toId: 'a', kind: 'timeline-next' },
        ],
        granularity: 'day',
      });
      expect(dupEdge.ok).toBe(false);
      if (!dupEdge.ok) expect(dupEdge.error.code).toBe('DUPLICATE_ENTITY');
    });

    it('[Falsification #7] D34-F02 / D34-F03 (v2.3): 相対循環（2ノード/3ノード）および境界逆転でも消失ノード0件＋hasTemporalConflict警告＋有限座標を保証する', () => {
      // 3ノード循環
      const cycNodes: PerspectiveGraphNodeInput[] = [
        makeNode({ id: 'c1', refId: 'EVT-1', label: '事象1', canonicalDateYmd: null }),
        makeNode({ id: 'c2', refId: 'EVT-2', label: '事象2', canonicalDateYmd: null }),
        makeNode({ id: 'c3', refId: 'EVT-3', label: '事象3', canonicalDateYmd: null }),
      ];
      const cycEdges: PerspectiveGraphEdgeInput[] = [
        { id: 'e1', fromId: 'c1', toId: 'c2', kind: 'timeline-next' },
        { id: 'e2', fromId: 'c2', toId: 'c3', kind: 'timeline-next' },
        { id: 'e3', fromId: 'c3', toId: 'c1', kind: 'timeline-next' },
      ];
      const cycVm = engine.projectTimelinePerspectiveViewModel({
        nodes: cycNodes,
        edges: cycEdges,
        granularity: 'month',
      });
      expect(cycVm.ok).toBe(true);
      if (cycVm.ok) {
        const allItems = [
          ...cycVm.value.datedBuckets.flatMap((b) => b.items),
          ...(cycVm.value.rangeItems ?? []),
          ...cycVm.value.undatedItems,
        ];
        expect(allItems).toHaveLength(3);
        expect(allItems.some((i) => i.hasTemporalConflict === true)).toBe(true);
        const cycLayout = engine.computeGraphicalTimelineLayout({
          viewModel: cycVm.value,
          edges: cycEdges,
          swimlaneGroupBy: 'kind',
        });
        expect(cycLayout.ok).toBe(true);
      }

      // 境界逆転 between(A:10/30, B:10/01)
      const invVm = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'na',
            refId: 'EVT-A',
            label: '遅い基準A',
            canonicalDateYmd: '2025-10-30',
          }),
          makeNode({
            id: 'nb',
            refId: 'EVT-B',
            label: '早い基準B',
            canonicalDateYmd: '2025-10-01',
          }),
          makeNode({
            id: 'nx',
            refId: 'EVT-X',
            label: '逆転範囲X',
            canonicalDateYmd: null,
            temporalExpression: {
              kind: 'between',
              lower: { kind: 'entity', refId: 'EVT-A' },
              upper: { kind: 'entity', refId: 'EVT-B' },
            },
          }),
        ],
        granularity: 'day',
      });
      expect(invVm.ok).toBe(true);
      if (invVm.ok) {
        const rangeX = invVm.value.rangeItems?.find((r) => r.refId === 'EVT-X');
        expect(rangeX).toBeDefined();
        expect(rangeX?.hasTemporalConflict).toBe(true);
        const invLayout = engine.computeGraphicalTimelineLayout({
          viewModel: invVm.value,
          swimlaneGroupBy: 'kind',
        });
        expect(invLayout.ok).toBe(true);
        if (invLayout.ok) {
          const bandX = invLayout.value.uncertaintyBands?.find((b) => b.item.refId === 'EVT-X');
          expect(bandX?.hasConflict).toBe(true);
          expect(bandX?.widthPx).toBeGreaterThan(0);
          const srX = invLayout.value.verticalSplitRangeEntries?.find(
            (r) => r.item.refId === 'EVT-X',
          );
          expect(srX?.hasConflict).toBe(true);
          expect(srX?.coveredEntryIds).toContain('na');
          expect(srX?.coveredEntryIds).toContain('nb');
        }
      }
    });

    it('[Falsification #6/#2] D34-F04 / D34-F05 (v2.3): 削除済ダングリングアンカー安全処理および極端狭幅480px単日での全バンドSVG水平内包を保証する', () => {
      const danglingVm = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({ id: 'n1', refId: 'EVT-1', label: '単日基準', canonicalDateYmd: '2025-10-15' }),
          makeNode({
            id: 'n-miss-both',
            refId: 'EVT-M1',
            label: '両端欠損',
            canonicalDateYmd: null,
            temporalExpression: {
              kind: 'between',
              lower: { kind: 'entity', refId: 'MISSING-999' },
              upper: { kind: 'entity', refId: 'MISSING-888' },
            },
          }),
          makeNode({
            id: 'n-miss-one',
            refId: 'EVT-M2',
            label: '片側欠損',
            canonicalDateYmd: null,
            temporalExpression: {
              kind: 'between',
              lower: { kind: 'entity', refId: 'EVT-1' },
              upper: { kind: 'entity', refId: 'MISSING-999' },
            },
          }),
          makeNode({
            id: 'n-after',
            refId: 'EVT-AF',
            label: '右端以後',
            canonicalDateYmd: null,
            temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-1' } },
          }),
          makeNode({
            id: 'n-before',
            refId: 'EVT-BF',
            label: '左端以前',
            canonicalDateYmd: null,
            temporalExpression: { kind: 'before', upper: { kind: 'entity', refId: 'EVT-1' } },
          }),
          makeNode({
            id: 'n-around',
            refId: 'EVT-AR',
            label: '同時期',
            canonicalDateYmd: null,
            temporalExpression: { kind: 'around', anchor: { kind: 'entity', refId: 'EVT-1' } },
          }),
        ],
        granularity: 'day',
      });
      expect(danglingVm.ok).toBe(true);
      if (!danglingVm.ok) return;

      const layout = engine.computeGraphicalTimelineLayout({
        viewModel: danglingVm.value,
        swimlaneGroupBy: 'kind',
        viewportWidthPx: 480,
        zoomStartRatio: 0.7,
        zoomEndRatio: 1.0,
      });
      expect(layout.ok).toBe(true);
      if (!layout.ok) return;

      const srBoth = layout.value.verticalSplitRangeEntries?.find((r) => r.item.refId === 'EVT-M1');
      expect(srBoth?.coveredEntryIds).toEqual([]);
      expect(srBoth?.rangeLabel).toContain('（基準記録なし）');

      const srOne = layout.value.verticalSplitRangeEntries?.find((r) => r.item.refId === 'EVT-M2');
      expect(srOne?.coveredEntryIds).toEqual(['n1']);

      for (const band of layout.value.uncertaintyBands ?? []) {
        expect(Number.isFinite(band.startX)).toBe(true);
        expect(Number.isFinite(band.widthPx)).toBe(true);
        expect(band.widthPx).toBeGreaterThan(0);
        expect(band.startX).toBeGreaterThanOrEqual(layout.value.laneLabelWidthPx);
        expect(band.startX + band.widthPx).toBeLessThanOrEqual(layout.value.svgWidth);
      }
    });

    it('[Falsification #10/#9] D34-F06 / D34-F07 (v2.3): A〜B間にN=30件混在時の点行非捏造＋coveredEntryIds=32件完全一致、および非時系列10種完全無視を保証する', () => {
      const middle30: PerspectiveGraphNodeInput[] = Array.from({ length: 30 }, (_, idx) => {
        const day = String(idx + 2).padStart(2, '0');
        return makeNode({
          id: `mid-${idx + 1}`,
          refId: `EVT-MID-${idx + 1}`,
          label: `中間事象${idx + 1}`,
          canonicalDateYmd: `2025-10-${day}`,
          actorIds: ['ACT-1'],
        });
      });
      const denseVm = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'node-a',
            refId: 'EVT-A',
            label: '開始A',
            canonicalDateYmd: '2025-10-01',
            actorIds: ['ACT-1'],
          }),
          ...middle30,
          makeNode({
            id: 'node-b',
            refId: 'EVT-B',
            label: '終了B',
            canonicalDateYmd: '2025-11-01',
            actorIds: ['ACT-1'],
          }),
          makeNode({
            id: 'node-x',
            refId: 'EVT-X',
            label: 'A〜B間の不確定事象',
            canonicalDateYmd: null,
            actorIds: ['ACT-1'],
            temporalExpression: {
              kind: 'between',
              lower: { kind: 'entity', refId: 'EVT-A' },
              upper: { kind: 'entity', refId: 'EVT-B' },
            },
          }),
        ],
        granularity: 'day',
      });
      expect(denseVm.ok).toBe(true);
      if (denseVm.ok) {
        const layout = engine.computeGraphicalTimelineLayout({
          viewModel: denseVm.value,
          swimlaneGroupBy: 'actor',
          viewportWidthPx: 1100,
        });
        expect(layout.ok).toBe(true);
        if (layout.ok) {
          expect(layout.value.verticalSplitEntries).toHaveLength(32);
          expect(layout.value.verticalSplitEntries.some((e) => e.item.id === 'node-x')).toBe(false);
          const srX = layout.value.verticalSplitRangeEntries?.find((r) => r.item.id === 'node-x');
          expect(srX?.coveredEntryIds).toHaveLength(32);
          expect(srX?.coveredEntryIds[0]).toBe('node-a');
          expect(srX?.coveredEntryIds[31]).toBe('node-b');
        }
      }

      // D34-F07: 非時系列10種すべてが順序制約から除外される
      const nonTemporalKinds: readonly PerspectiveGraphEdgeInput['kind'][] = [
        'supports',
        'contradicts',
        'money-flow',
        'legal-basis',
        'hierarchy',
        'communication',
        'affiliated',
        'involves',
        'relation',
        'unset',
      ];
      const ntNodes = Array.from({ length: 10 }, (_, i) =>
        makeNode({ id: `nt-${i}`, refId: `EVT-NT-${i}`, canonicalDateYmd: null }),
      );
      const ntEdges: PerspectiveGraphEdgeInput[] = nonTemporalKinds.map((kind, i) => ({
        id: `nt-e-${i}`,
        fromId: `nt-${i}`,
        toId: `nt-${(i + 1) % 10}`,
        kind,
      }));
      const ntVm = engine.projectTimelinePerspectiveViewModel({
        nodes: ntNodes,
        edges: ntEdges,
        granularity: 'month',
      });
      expect(ntVm.ok).toBe(true);
      if (ntVm.ok) {
        expect(ntVm.value.axisMode).toBe('empty');
        expect(ntVm.value.datedBuckets).toEqual([]);
        expect(ntVm.value.rangeItems).toEqual([]);
        expect(ntVm.value.undatedItems).toHaveLength(10);
      }
    });

    it('[White-Box Falsification] D34-WF01 (v2.3): 暦日0件・エッジ0件・単独 after(date) 項目1件のみでも axisMode=relative-order となり有限座標の uncertaintyBands と verticalSplitRangeEntries を生成して消失ゼロを保つ', () => {
      const vmRes = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'solo-range',
            refId: 'EVT-SOLO',
            kind: 'fact',
            label: '10月中旬以降の単独記録',
            canonicalDateYmd: null,
            actorIds: ['ACT-1'],
            temporalExpression: {
              kind: 'after',
              lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
            },
          }),
        ],
        edges: [],
        granularity: 'month',
      });
      expect(vmRes.ok).toBe(true);
      if (!vmRes.ok) return;
      expect(vmRes.value.axisMode).toBe('relative-order');
      expect(vmRes.value.datedBuckets).toEqual([]);
      expect(vmRes.value.rangeItems).toHaveLength(1);
      expect(vmRes.value.undatedItems).toEqual([]);

      const layoutRes = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        swimlaneGroupBy: 'actor',
        viewportWidthPx: 880,
      });
      expect(layoutRes.ok).toBe(true);
      if (!layoutRes.ok) return;
      expect(layoutRes.value.axisMode).toBe('relative-order');
      expect(layoutRes.value.uncertaintyBands).toHaveLength(1);
      const band = layoutRes.value.uncertaintyBands![0]!;
      expect(Number.isFinite(band.startX)).toBe(true);
      expect(Number.isFinite(band.widthPx)).toBe(true);
      expect(band.widthPx).toBeGreaterThan(0);
      expect(band.startX).toBeGreaterThanOrEqual(layoutRes.value.laneLabelWidthPx);
      expect(band.startX + band.widthPx).toBeLessThanOrEqual(layoutRes.value.svgWidth);
      expect(layoutRes.value.verticalSplitRangeEntries).toHaveLength(1);
      expect(layoutRes.value.verticalSplitRangeEntries?.[0]?.item.refId).toBe('EVT-SOLO');
    });

    it('[White-Box Falsification] D34-WF02 (v2.3): relative-order 軸上の causes 逆転矛盾 between(A, B) で hasTemporalConflict=true を検知しつつ有限 SVG 座標と全件保全を維持する', () => {
      const vmRes = engine.projectTimelinePerspectiveViewModel({
        nodes: [
          makeNode({
            id: 'n-a',
            refId: 'EVT-A',
            label: '事象A',
            canonicalDateYmd: null,
            actorIds: ['ACT-1'],
          }),
          makeNode({
            id: 'n-b',
            refId: 'EVT-B',
            label: '事象B',
            canonicalDateYmd: null,
            actorIds: ['ACT-1'],
          }),
          makeNode({
            id: 'n-inv',
            refId: 'EVT-INV',
            label: '逆転範囲事象',
            canonicalDateYmd: null,
            actorIds: ['ACT-1'],
            temporalExpression: {
              kind: 'between',
              lower: { kind: 'entity', refId: 'EVT-A' },
              upper: { kind: 'entity', refId: 'EVT-B' },
            },
          }),
          makeNode({
            id: 'n-mix',
            refId: 'DOC-MIX',
            kind: 'document',
            label: '混在範囲文書',
            canonicalDateYmd: null,
            actorIds: ['ACT-1'],
            temporalExpression: {
              kind: 'between',
              lower: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
              upper: { kind: 'entity', refId: 'EVT-A' },
            },
          }),
        ],
        edges: [{ id: 'e-rev', fromId: 'n-b', toId: 'n-a', kind: 'causes' }],
        granularity: 'month',
      });
      expect(vmRes.ok).toBe(true);
      if (!vmRes.ok) return;
      expect(vmRes.value.axisMode).toBe('relative-order');
      const invRange = vmRes.value.rangeItems?.find((r) => r.refId === 'EVT-INV');
      expect(invRange?.hasTemporalConflict).toBe(true);
      expect(vmRes.value.undatedItems).toHaveLength(0);

      const layoutRes = engine.computeGraphicalTimelineLayout({
        viewModel: vmRes.value,
        edges: [{ id: 'e-rev', fromId: 'n-b', toId: 'n-a', kind: 'causes' }],
        swimlaneGroupBy: 'actor',
        viewportWidthPx: 900,
      });
      expect(layoutRes.ok).toBe(true);
      if (!layoutRes.ok) return;
      expect(layoutRes.value.uncertaintyBands).toHaveLength(2);
      for (const band of layoutRes.value.uncertaintyBands ?? []) {
        expect(Number.isFinite(band.startX)).toBe(true);
        expect(Number.isFinite(band.widthPx)).toBe(true);
        expect(band.widthPx).toBeGreaterThan(0);
        expect(band.startX).toBeGreaterThanOrEqual(layoutRes.value.laneLabelWidthPx);
        expect(band.startX + band.widthPx).toBeLessThanOrEqual(layoutRes.value.svgWidth);
      }
    });
  });

  describe('[v2.5] D-34 Rev.7: 時系列 granularity(年/月/日) SVG 軸目盛り反映 (REQ-185)', () => {
    it('[Confirmation] D34-C01 (v2.5): computeGraphicalTimelineLayout は granularity year/month/day で軸目盛りラベル形式と間隔を明確に変化させる', () => {
      const baseNodes: PerspectiveGraphNodeInput[] = [
        makeNode({
          id: 'e1',
          refId: 'EVT-1',
          label: '開始',
          canonicalDateYmd: '2024-01-10',
          actorIds: ['ACT-1'],
        }),
        makeNode({
          id: 'e2',
          refId: 'EVT-2',
          label: '中間',
          canonicalDateYmd: '2024-01-25',
          actorIds: ['ACT-1'],
        }),
        makeNode({
          id: 'e3',
          refId: 'EVT-3',
          label: '翌年',
          canonicalDateYmd: '2025-03-05',
          actorIds: ['ACT-1'],
        }),
      ];

      const vmYear = engine.projectTimelinePerspectiveViewModel({
        nodes: baseNodes,
        granularity: 'year',
      });
      const vmMonth = engine.projectTimelinePerspectiveViewModel({
        nodes: baseNodes,
        granularity: 'month',
      });
      const vmDay = engine.projectTimelinePerspectiveViewModel({
        nodes: baseNodes,
        granularity: 'day',
      });
      expect(vmYear.ok && vmMonth.ok && vmDay.ok).toBe(true);
      if (!vmYear.ok || !vmMonth.ok || !vmDay.ok) return;

      const yearLayout = engine.computeGraphicalTimelineLayout({
        viewModel: vmYear.value,
        swimlaneGroupBy: 'actor',
        viewportWidthPx: 1200,
      });
      const monthLayout = engine.computeGraphicalTimelineLayout({
        viewModel: vmMonth.value,
        swimlaneGroupBy: 'actor',
        viewportWidthPx: 1200,
      });
      const dayLayout = engine.computeGraphicalTimelineLayout({
        viewModel: vmDay.value,
        swimlaneGroupBy: 'actor',
        viewportWidthPx: 1200,
      });
      expect(yearLayout.ok && monthLayout.ok && dayLayout.ok).toBe(true);
      if (!yearLayout.ok || !monthLayout.ok || !dayLayout.ok) return;

      const yearLabels = yearLayout.value.axisTicks.map((t) => t.label);
      const monthLabels = monthLayout.value.axisTicks.map((t) => t.label);
      const dayLabels = dayLayout.value.axisTicks.map((t) => t.label);

      expect(yearLabels.length).toBeGreaterThanOrEqual(2);
      expect(yearLabels.every((l) => /^\d{4}年$/.test(l))).toBe(true);

      expect(monthLabels.length).toBeGreaterThan(yearLabels.length);
      expect(monthLabels.every((l) => /^\d{4}年\d{1,2}月$/.test(l))).toBe(true);

      expect(dayLabels.length).toBeGreaterThanOrEqual(monthLabels.length);
      expect(dayLabels.every((l) => /(\d{1,2}\/\d{1,2})/.test(l))).toBe(true);
    });

    it('[Confirmation] D34-C02 (v2.5): 暦日 0 件・相対順序のみデータに対し 3 粒度すべてで relative-order 軸を安全維持する', () => {
      const nodes: PerspectiveGraphNodeInput[] = [
        makeNode({
          id: 'r1',
          refId: 'EVT-R1',
          label: '相対出来事',
          canonicalDateYmd: null,
          actorIds: ['ACT-1'],
          temporalExpression: {
            kind: 'after',
            lower: { kind: 'date', dateText: '2025-05-01', precision: 'day' },
          },
        }),
      ];

      for (const granularity of ['year', 'month', 'day'] as const) {
        const vm = engine.projectTimelinePerspectiveViewModel({ nodes, granularity });
        expect(vm.ok).toBe(true);
        if (!vm.ok) continue;
        const layout = engine.computeGraphicalTimelineLayout({
          viewModel: vm.value,
          swimlaneGroupBy: 'actor',
          viewportWidthPx: 900,
        });
        expect(layout.ok).toBe(true);
        if (layout.ok) {
          expect(layout.value.axisMode).toBe('relative-order');
        }
      }
    });
  });
});
