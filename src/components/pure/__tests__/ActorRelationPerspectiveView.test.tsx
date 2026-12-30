/**
 * U-08 ActorRelationPerspectiveView 純粋 UI 部品単体テスト（Phase 5 Red / v2.0）
 * 対象ケース: U08-C02, U08-C03, U08-C04, U08-C05, U08-F02（REQ-159）
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { PerspectiveSvgThemeTokens } from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  ActorRelationPerspectiveViewModel,
  GraphicalActorRelationLayoutResult,
} from '../../../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import { ActorRelationPerspectiveView } from '../ActorRelationPerspectiveView';

const LIGHT_THEME: PerspectiveSvgThemeTokens = {
  isDarkMode: false,
  surfaceBg: 'var(--color-surface)',
  surfaceBorder: 'var(--color-border)',
  gridLine: 'var(--color-grid)',
  axisLine: 'var(--color-axis)',
  axisText: 'var(--color-axis-text)',
  mutedText: 'var(--color-muted)',
  primaryText: 'var(--color-text)',
  gapBreakFill: 'var(--color-gap-fill)',
  gapBreakStroke: 'var(--color-gap-stroke)',
  gapBreakText: 'var(--color-gap-text)',
  todayLineStroke: 'var(--color-today)',
  deadlineLineStroke: 'var(--color-deadline)',
  deadlineOverdueStroke: 'var(--color-overdue)',
  deadlineUrgentStroke: 'var(--color-urgent)',
  ganttBarFill: 'var(--color-gantt-fill)',
  ganttBarStroke: 'var(--color-gantt-stroke)',
  ganttBarText: 'var(--color-gantt-text)',
  swimlaneStripeEven: 'var(--color-stripe-even)',
  swimlaneStripeOdd: 'var(--color-stripe-odd)',
  swimlaneHeaderBg: 'var(--color-lane-header)',
  nodeCardBg: 'var(--color-card)',
  nodeCardBorder: 'var(--color-card-border)',
  nodeCardSelectedBg: 'var(--color-card-selected)',
  nodeCardSelectedBorder: 'var(--color-card-selected-border)',
  nodeKindAccent: {
    claim: 'var(--color-k-claim)',
    fact: 'var(--color-k-fact)',
    context: 'var(--color-k-context)',
    evidence: 'var(--color-k-evidence)',
    document: 'var(--color-k-document)',
    message: 'var(--color-k-message)',
    actor: 'var(--color-k-actor)',
    agreement: 'var(--color-k-agreement)',
    transaction: 'var(--color-k-transaction)',
    law: 'var(--color-k-law)',
    deadline: 'var(--color-k-deadline)',
  },
  orgContainerBg: 'var(--color-org-bg)',
  orgContainerBorder: 'var(--color-org-border)',
  orgContainerTitleText: 'var(--color-org-title)',
  elbowConnectorStroke: 'var(--color-elbow)',
  informalConnectorStroke: 'var(--color-informal)',
  factionSelfBg: 'var(--color-self-bg)',
  factionSelfBorder: 'var(--color-self-border)',
  factionOpponentBg: 'var(--color-opp-bg)',
  factionOpponentBorder: 'var(--color-opp-border)',
  factionThirdBg: 'var(--color-third-bg)',
  factionThirdBorder: 'var(--color-third-border)',
  egoRingStroke: 'var(--color-ego-ring)',
  egoCenterBg: 'var(--color-ego-bg)',
  egoCenterBorder: 'var(--color-ego-border)',
  egoAlterArcStroke: 'var(--color-ego-arc)',
  heatmapScale: [
    'var(--color-hm-0)',
    'var(--color-hm-1)',
    'var(--color-hm-2)',
    'var(--color-hm-3)',
    'var(--color-hm-4)',
  ],
  crosshairHighlightBg: 'var(--color-crosshair)',
  edgeStrokeByKind: {
    unset: 'var(--color-e-unset)',
    supports: 'var(--color-e-supports)',
    contradicts: 'var(--color-e-contradicts)',
    'money-flow': 'var(--color-e-money)',
    'legal-basis': 'var(--color-e-law)',
    hierarchy: 'var(--color-e-hierarchy)',
    causes: 'var(--color-e-causes)',
    'timeline-next': 'var(--color-e-next)',
    communication: 'var(--color-e-comm)',
    affiliated: 'var(--color-e-aff)',
    involves: 'var(--color-e-inv)',
    relation: 'var(--color-e-rel)',
  },
};

const SAMPLE_VM: ActorRelationPerspectiveViewModel = {
  actors: [
    {
      actorId: 'ACT-001',
      displayName: '管理会社本社',
      roleLabel: '貸主代理人',
      kindLabel: '法人・組織',
      actorKind: 'organization',
      factionZone: 'opponent',
      parentActorId: null,
      linkedItemCount: 2,
    },
    {
      actorId: 'ACT-002',
      displayName: '修繕担当課',
      roleLabel: '窓口部署',
      kindLabel: '部署',
      actorKind: 'department',
      factionZone: 'opponent',
      parentActorId: 'ACT-001',
      linkedItemCount: 1,
    },
  ],
  relations: [
    {
      id: 'REL-1',
      fromActorId: 'ACT-001',
      toActorId: 'ACT-002',
      kind: 'hierarchy',
      label: '指揮命令',
      direction: 'directed',
    },
  ],
  orgTreeRoots: [
    {
      actorId: 'ACT-001',
      displayName: '管理会社本社',
      roleLabel: '貸主代理人',
      kindLabel: '法人・組織',
      depth: 0,
      children: [
        {
          actorId: 'ACT-002',
          displayName: '修繕担当課',
          roleLabel: '窓口部署',
          kindLabel: '部署',
          depth: 1,
          children: [],
        },
      ],
    },
  ],
  relationMatrixCells: [
    {
      fromActorId: 'ACT-001',
      toActorId: 'ACT-002',
      relations: [
        {
          id: 'REL-1',
          fromActorId: 'ACT-001',
          toActorId: 'ACT-002',
          kind: 'hierarchy',
          label: '指揮命令',
          direction: 'directed',
        },
      ],
    },
  ],
  selectedActorId: 'ACT-001',
  selectedActorActivities: [
    {
      nodeId: 'N-1',
      refId: 'EVT-20260110-001',
      kind: 'fact',
      title: '初回修繕通知',
      description: '電話で受付',
      canonicalDateYmd: '2026-01-10',
    },
  ],
  orphanActorIds: [],
};

const SAMPLE_LAYOUT: GraphicalActorRelationLayoutResult = {
  orgChart: {
    svgWidth: 960,
    svgHeight: 420,
    enclosureBoxes: [
      {
        actorId: 'ACT-001',
        label: '管理会社本社',
        kindLabel: '法人・組織',
        x: 60,
        y: 40,
        width: 340,
        height: 220,
        depth: 0,
        isCollapsed: false,
        descendantCount: 1,
      },
    ],
    nodeBoxes: [
      {
        actorId: 'ACT-001',
        displayName: '管理会社本社',
        roleLabel: '貸主代理人',
        kindLabel: '法人・組織',
        x: 110,
        y: 70,
        width: 220,
        height: 68,
        depth: 0,
        isOrphan: false,
        isSelected: true,
        hasChildren: true,
        isCollapsed: false,
        linkedItemCount: 2,
      },
      {
        actorId: 'ACT-002',
        displayName: '修繕担当課',
        roleLabel: '窓口部署',
        kindLabel: '部署',
        x: 110,
        y: 170,
        width: 220,
        height: 68,
        depth: 1,
        isOrphan: false,
        isSelected: false,
        hasChildren: false,
        isCollapsed: false,
        linkedItemCount: 1,
      },
    ],
    elbowConnectors: [
      {
        id: 'REL-1',
        fromActorId: 'ACT-001',
        toActorId: 'ACT-002',
        kind: 'hierarchy',
        label: '指揮命令',
        style: 'solid',
        svgPathD: 'M 220 138 L 220 170',
      },
    ],
  },
  sociogram: {
    svgWidth: 960,
    svgHeight: 420,
    factionZones: [
      { zone: 'self', label: '当方陣営', x: 40, y: 40, width: 260, height: 320, actorCount: 0 },
      {
        zone: 'third-party',
        label: '第三者・中立',
        x: 340,
        y: 40,
        width: 260,
        height: 320,
        actorCount: 0,
      },
      {
        zone: 'opponent',
        label: '相手方陣営',
        x: 640,
        y: 40,
        width: 260,
        height: 320,
        actorCount: 2,
      },
    ],
    nodes: [
      {
        actorId: 'ACT-001',
        displayName: '管理会社本社',
        roleLabel: '貸主代理人',
        kindLabel: '法人・組織',
        zone: 'opponent',
        x: 770,
        y: 120,
        radiusPx: 26,
        linkedItemCount: 2,
        isSelected: true,
        isOrphan: false,
      },
      {
        actorId: 'ACT-002',
        displayName: '修繕担当課',
        roleLabel: '窓口部署',
        kindLabel: '部署',
        zone: 'opponent',
        x: 770,
        y: 240,
        radiusPx: 22,
        linkedItemCount: 1,
        isSelected: false,
        isOrphan: false,
      },
    ],
    edges: [
      {
        edgeId: 'REL-1',
        fromActorId: 'ACT-001',
        toActorId: 'ACT-002',
        kind: 'hierarchy',
        label: '指揮命令',
        direction: 'directed',
        svgPathD: 'M 770 146 Q 820 180 770 218',
        labelX: 810,
        labelY: 180,
        strokeWidthPx: 2.5,
        interactionWeight: 1,
        isDashed: false,
      },
    ],
  },
  egoNetwork: {
    svgWidth: 960,
    svgHeight: 420,
    centerActorId: 'ACT-001',
    centerX: 480,
    centerY: 210,
    innerRingRadiusPx: 120,
    outerRingRadiusPx: 220,
    nodes: [
      {
        actorId: 'ACT-001',
        displayName: '管理会社本社',
        roleLabel: '貸主代理人',
        kindLabel: '法人・組織',
        ring: 0,
        x: 480,
        y: 210,
        angleRad: 0,
        linkedItemCount: 2,
        relationSummary: '中心',
      },
      {
        actorId: 'ACT-002',
        displayName: '修繕担当課',
        roleLabel: '窓口部署',
        kindLabel: '部署',
        ring: 1,
        x: 600,
        y: 210,
        angleRad: 0,
        linkedItemCount: 1,
        relationSummary: '指揮命令',
      },
    ],
    edges: [
      {
        edgeId: 'REL-1',
        fromActorId: 'ACT-001',
        toActorId: 'ACT-002',
        kind: 'hierarchy',
        label: '指揮命令',
        direction: 'directed',
        svgPathD: 'M 480 210 L 600 210',
        isAlterAlterTie: false,
      },
    ],
  },
  heatmapMatrix: {
    orderedActorIds: ['ACT-001', 'ACT-002'],
    actorMetaById: {
      'ACT-001': {
        displayName: '管理会社本社',
        roleLabel: '貸主代理人',
        kindLabel: '法人・組織',
        factionZone: 'opponent',
      },
      'ACT-002': {
        displayName: '修繕担当課',
        roleLabel: '窓口部署',
        kindLabel: '部署',
        factionZone: 'opponent',
      },
    },
    cells: [
      {
        fromActorId: 'ACT-001',
        toActorId: 'ACT-002',
        relationCount: 1,
        intensityLevel: 2,
        dominantKind: 'hierarchy',
        relations: SAMPLE_VM.relations,
      },
    ],
  },
};

describe('U-08 ActorRelationPerspectiveView (REQ-159, REQ-181, REQ-183, REQ-186, REQ-187)', () => {
  it('U08-C02: actor-org-chart シートで包含ボックス・直交エルボー・枝折りたたみ・ドシエを描画し旧4モード切替バーを持たない', () => {
    const html = renderToStaticMarkup(
      <ActorRelationPerspectiveView
        activeSheetKind="actor-org-chart"
        viewModel={SAMPLE_VM}
        graphicalLayout={SAMPLE_LAYOUT}
        themeTokens={LIGHT_THEME}
        collapsedBranchIds={[]}
        onToggleBranchCollapse={vi.fn()}
        onSelectActor={vi.fn()}
        onEditActor={vi.fn()}
        onAddActor={vi.fn()}
        onAddActorRelation={vi.fn()}
        onEditRelation={vi.fn()}
        onOpenActivityItem={vi.fn()}
        onExportOrgChart={vi.fn()}
      />,
    );
    expect(html).toContain('<svg');
    expect(html).toContain('管理会社本社');
    expect(html).toContain('修繕担当課');
    expect(html).toContain('初回修繕通知');
    expect(html).not.toContain('rounded-full');
  });

  it('U08-C03: actor-sociogram / actor-ego-network / actor-heatmap 全 3 視点シートが専任描画される', () => {
    const baseProps = {
      viewModel: SAMPLE_VM,
      graphicalLayout: SAMPLE_LAYOUT,
      themeTokens: LIGHT_THEME,
      onSelectActor: vi.fn(),
      onEditActor: vi.fn(),
      onAddActor: vi.fn(),
      onAddActorRelation: vi.fn(),
      onEditRelation: vi.fn(),
      onOpenActivityItem: vi.fn(),
    };

    const socioHtml = renderToStaticMarkup(
      <ActorRelationPerspectiveView {...baseProps} activeSheetKind="actor-sociogram" />,
    );
    expect(socioHtml).toContain('当方陣営');
    expect(socioHtml).toContain('相手方陣営');

    const egoHtml = renderToStaticMarkup(
      <ActorRelationPerspectiveView {...baseProps} activeSheetKind="actor-ego-network" />,
    );
    expect(egoHtml).toContain('<circle');
    expect(egoHtml).toContain('管理会社本社');

    const heatHtml = renderToStaticMarkup(
      <ActorRelationPerspectiveView {...baseProps} activeSheetKind="actor-heatmap" />,
    );
    expect(heatHtml).toContain('<table');
    expect(heatHtml).toContain('指揮命令');
  });

  it('U08-C04/C05: 4 シート共通で SVG/PNG/PDF/Mermaid 出力導線を備え、ハードコード Hex・rounded-full が 0 件', () => {
    for (const kind of [
      'actor-org-chart',
      'actor-sociogram',
      'actor-ego-network',
      'actor-heatmap',
    ] as const) {
      const html = renderToStaticMarkup(
        <ActorRelationPerspectiveView
          activeSheetKind={kind}
          viewModel={SAMPLE_VM}
          graphicalLayout={SAMPLE_LAYOUT}
          themeTokens={LIGHT_THEME}
          onSelectActor={vi.fn()}
          onEditActor={vi.fn()}
          onAddActor={vi.fn()}
          onAddActorRelation={vi.fn()}
          onEditRelation={vi.fn()}
          onOpenActivityItem={vi.fn()}
          onExportOrgChart={vi.fn()}
        />,
      );
      expect(html).not.toContain('rounded-full');
      expect(html).not.toMatch(/#[0-9a-fA-F]{6}/);
    }
  });

  it('U08-F02: 人物 0 件でも空状態 CTA を表示し NaN 座標を出さない', () => {
    const emptyLayout: GraphicalActorRelationLayoutResult = {
      orgChart: {
        svgWidth: 640,
        svgHeight: 240,
        enclosureBoxes: [],
        nodeBoxes: [],
        elbowConnectors: [],
      },
      sociogram: { svgWidth: 640, svgHeight: 240, factionZones: [], nodes: [], edges: [] },
      egoNetwork: {
        svgWidth: 640,
        svgHeight: 240,
        centerActorId: null,
        centerX: 320,
        centerY: 120,
        innerRingRadiusPx: 80,
        outerRingRadiusPx: 140,
        nodes: [],
        edges: [],
      },
      heatmapMatrix: { orderedActorIds: [], actorMetaById: {}, cells: [] },
    };
    const html = renderToStaticMarkup(
      <ActorRelationPerspectiveView
        activeSheetKind="actor-org-chart"
        viewModel={{
          actors: [],
          relations: [],
          orgTreeRoots: [],
          relationMatrixCells: [],
          selectedActorId: null,
          selectedActorActivities: [],
          orphanActorIds: [],
        }}
        graphicalLayout={emptyLayout}
        themeTokens={LIGHT_THEME}
        onSelectActor={vi.fn()}
        onEditActor={vi.fn()}
        onAddActor={vi.fn()}
        onAddActorRelation={vi.fn()}
        onEditRelation={vi.fn()}
        onOpenActivityItem={vi.fn()}
      />,
    );
    expect(html).toContain('人物');
    expect(html).not.toContain('NaN');
  });

  it('U08-C06: 3種 SVG の U-14 統合・検索/孤立警告/ホバー/44px保証', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/ActorRelationPerspectiveView.tsx'),
      'utf8',
    );
    expect(src).not.toContain('min-h-[36px]');
    expect(src).toContain('onMouseEnter');
    expect(src).toContain('onAddActorRelation');
    expect(src).toContain('UnifiedInteractiveCanvasViewport');

    const dirHtml = renderToStaticMarkup(
      <ActorRelationPerspectiveView
        activeSheetKind="actor-org-chart"
        viewModel={{
          ...SAMPLE_VM,
          orphanActorIds: ['ACT-002'],
        }}
        graphicalLayout={{
          ...SAMPLE_LAYOUT,
          orgChart: { ...SAMPLE_LAYOUT.orgChart, svgWidth: 2400 },
        }}
        themeTokens={LIGHT_THEME}
        searchQuery="修繕担当課"
        onSearchQueryChange={vi.fn()}
        onSelectActor={vi.fn()}
        onEditActor={vi.fn()}
        onAddActor={vi.fn()}
        onAddActorRelation={vi.fn()}
        onEditRelation={vi.fn()}
        onOpenActivityItem={vi.fn()}
      />,
    );
    expect(dirHtml).toContain('data-interactive-canvas-viewport="true"');
    expect(dirHtml).toContain('全体表示');
    expect(dirHtml).toContain('修繕担当課');

    const socioHtml = renderToStaticMarkup(
      <ActorRelationPerspectiveView
        activeSheetKind="actor-sociogram"
        viewModel={SAMPLE_VM}
        graphicalLayout={SAMPLE_LAYOUT}
        themeTokens={LIGHT_THEME}
        onSelectActor={vi.fn()}
        onEditActor={vi.fn()}
        onAddActor={vi.fn()}
        onAddActorRelation={vi.fn()}
        onEditRelation={vi.fn()}
        onOpenActivityItem={vi.fn()}
      />,
    );
    expect(socioHtml).toContain('data-sociogram-node="true"');
    expect(socioHtml).toContain('data-interactive-canvas-viewport="true"');

    const egoHtml = renderToStaticMarkup(
      <ActorRelationPerspectiveView
        activeSheetKind="actor-ego-network"
        viewModel={SAMPLE_VM}
        graphicalLayout={SAMPLE_LAYOUT}
        themeTokens={LIGHT_THEME}
        onSelectActor={vi.fn()}
        onEditActor={vi.fn()}
        onAddActor={vi.fn()}
        onAddActorRelation={vi.fn()}
        onEditRelation={vi.fn()}
        onOpenActivityItem={vi.fn()}
      />,
    );
    expect(egoHtml).toContain('data-interactive-canvas-viewport="true"');

    const heatHtml = renderToStaticMarkup(
      <ActorRelationPerspectiveView
        activeSheetKind="actor-heatmap"
        viewModel={SAMPLE_VM}
        graphicalLayout={SAMPLE_LAYOUT}
        themeTokens={LIGHT_THEME}
        onSelectActor={vi.fn()}
        onEditActor={vi.fn()}
        onAddActor={vi.fn()}
        onAddActorRelation={vi.fn()}
        onEditRelation={vi.fn()}
        onOpenActivityItem={vi.fn()}
      />,
    );
    expect(heatHtml).toContain('関係を追加');
  });

  it('U08-C07: actor-heatmap は overflow-auto と sticky 先頭行/列/角セル（WORKSPACE_LAYER_Z_INDEX）を備える', () => {
    const heatHtml = renderToStaticMarkup(
      <ActorRelationPerspectiveView
        activeSheetKind="actor-heatmap"
        viewModel={SAMPLE_VM}
        graphicalLayout={SAMPLE_LAYOUT}
        themeTokens={LIGHT_THEME}
        onSelectActor={vi.fn()}
        onEditActor={vi.fn()}
        onAddActor={vi.fn()}
        onAddActorRelation={vi.fn()}
        onEditRelation={vi.fn()}
        onOpenActivityItem={vi.fn()}
      />,
    );
    expect(heatHtml).toContain('overflow-auto');
    expect(heatHtml).toContain('sticky top-0 left-0');
    expect(heatHtml).toContain('sticky top-0');
    expect(heatHtml).toContain('sticky left-0');
    expect(heatHtml).toContain('z-index:20');
    expect(heatHtml).toContain('z-index:10');
  });

  it('U08-F03: ego-network の autoFitKey 連動・パン時誤選択抑止・純粋 UI 規約を遵守する', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/ActorRelationPerspectiveView.tsx'),
      'utf8',
    );
    expect(src).toContain('autoFitKey');
    expect(src).toContain('viewModel.selectedActorId');
    expect(src).not.toMatch(
      /\b(?:window\.|document\.|localStorage|Date\.now\s*\(|Math\.random\s*\()/,
    );
    expect(src).not.toMatch(/\bWORKSPACE_LAYER_Z_INDEX\.[A-Za-z0-9_]+\s*[+-]\s*\d+/);
  });

  it('U08-C01 / U08-F01 (v2.3 Rev.6 REQ-174): 人物一覧・詳細カルテ・横断アクティビティで氏名/タイトル最優先・ID控えめおよび XSS 無害化を保証する', () => {
    const html = renderToStaticMarkup(
      <ActorRelationPerspectiveView
        activeSheetKind="actor-org-chart"
        viewModel={{
          ...SAMPLE_VM,
          actors: [
            {
              ...SAMPLE_VM.actors[0],
              displayName: '<script>alert(1)</script>管理会社本社',
            },
            SAMPLE_VM.actors[1],
          ],
          selectedActorActivities: [
            {
              ...SAMPLE_VM.selectedActorActivities[0],
              title: '<img src=x onerror=alert(1)>初回修繕通知',
            },
          ],
        }}
        graphicalLayout={SAMPLE_LAYOUT}
        themeTokens={LIGHT_THEME}
        onSelectActor={vi.fn()}
        onEditActor={vi.fn()}
        onAddActor={vi.fn()}
        onAddActorRelation={vi.fn()}
        onEditRelation={vi.fn()}
        onOpenActivityItem={vi.fn()}
      />,
    );

    expect(html).toContain('管理会社本社');
    expect(html).toContain('初回修繕通知');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('[ACT-001]');
    expect(html).not.toContain('[EVT-20260110-001]');
    expect(html).not.toContain('rounded-full');
  });

  it('[Confirmation / UXL1-15] U08-C01 / U08-C02 (v2.5 Rev.7 REQ-181, REQ-183, REQ-187): 全4シート専任・内部4モード切替バー廃止・60文字超SVGテキストへ UiSvgClippedText (<clipPath>+<title>) 適用・基礎部品統一', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/ActorRelationPerspectiveView.tsx'),
      'utf8',
    );
    expect(src).toContain('UiSvgClippedText');
    expect(src).toContain('UiCommandBar');
    expect(src).toContain('UiButton');
    expect(src).toContain('UiDropdownMenu');
    expect(src).not.toContain('ACTOR_DISPLAY_MODE_CATALOG');
    expect(src).not.toMatch(/<button\b|<input\b|<select\b|<textarea\b/);

    const longActorName =
      '首都圏総合不動産管理株式会社法務コンプライアンス本部修繕対応特別対策室長兼第一管理部統括責任者様';
    const longLayout: GraphicalActorRelationLayoutResult = {
      ...SAMPLE_LAYOUT,
      orgChart: {
        ...SAMPLE_LAYOUT.orgChart,
        enclosureBoxes: [{ ...SAMPLE_LAYOUT.orgChart.enclosureBoxes[0], label: longActorName }],
        nodeBoxes: [
          { ...SAMPLE_LAYOUT.orgChart.nodeBoxes[0], displayName: longActorName, hasChildren: true },
          SAMPLE_LAYOUT.orgChart.nodeBoxes[1],
        ],
      },
      sociogram: {
        ...SAMPLE_LAYOUT.sociogram,
        nodes: [
          { ...SAMPLE_LAYOUT.sociogram.nodes[0], displayName: longActorName },
          SAMPLE_LAYOUT.sociogram.nodes[1],
        ],
      },
      egoNetwork: {
        ...SAMPLE_LAYOUT.egoNetwork,
        nodes: [
          { ...SAMPLE_LAYOUT.egoNetwork.nodes[0], displayName: longActorName },
          SAMPLE_LAYOUT.egoNetwork.nodes[1],
        ],
      },
    };

    for (const kind of ['actor-org-chart', 'actor-sociogram', 'actor-ego-network'] as const) {
      const html = renderToStaticMarkup(
        <ActorRelationPerspectiveView
          activeSheetKind={kind}
          viewModel={SAMPLE_VM}
          graphicalLayout={longLayout}
          themeTokens={LIGHT_THEME}
          onSelectActor={vi.fn()}
          onEditActor={vi.fn()}
          onAddActor={vi.fn()}
          onAddActorRelation={vi.fn()}
          onEditRelation={vi.fn()}
          onOpenActivityItem={vi.fn()}
          onExportOrgChart={vi.fn()}
        />,
      );
      expect(html, kind).toContain('<clipPath');
      expect(html, kind).toContain(`<title>${longActorName}</title>`);
      expect(html, kind).toContain('role="toolbar"');
      expect(html, kind).not.toContain('rounded-full');
    }
  });
});
