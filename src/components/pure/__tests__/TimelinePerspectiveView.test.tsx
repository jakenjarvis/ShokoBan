/**
 * U-07 TimelinePerspectiveView 純粋 UI 部品単体テスト（Phase 5 Red / v2.0）
 * 対象ケース: U07-C02, U07-C03, U07-C04, U07-F02（REQ-157, REQ-158）
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  GRAPH_NODE_KIND_CATALOG,
  type PerspectiveSvgThemeTokens,
  TIMELINE_SWIMLANE_GROUP_BY_CATALOG,
} from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  GraphicalTimelineLayoutResult,
  TimelinePerspectiveViewModel,
} from '../../../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import { TimelinePerspectiveView } from '../TimelinePerspectiveView';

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

const DARK_THEME: PerspectiveSvgThemeTokens = {
  ...LIGHT_THEME,
  isDarkMode: true,
  surfaceBg: 'var(--color-dark-surface)',
  primaryText: 'var(--color-dark-text)',
};

const SAMPLE_VM: TimelinePerspectiveViewModel = {
  granularity: 'month',
  pinnedContexts: [
    {
      id: 'CTX-N1',
      refId: 'CTX-001',
      title: '築30年木造物件',
      description: '入居前からの前提事情',
      category: 'property-condition',
      periodNote: '継続中',
      actorIds: ['ACT-001'],
    },
  ],
  datedBuckets: [
    {
      bucketKey: '2026-01',
      label: '2026年1月',
      items: [
        {
          id: 'EVT-N1',
          refId: 'EVT-20260110-001',
          kind: 'fact',
          title: '漏水発生を確認',
          description: '天井から水滴が落ちていた',
          canonicalDateYmd: '2026-01-10',
          actorIds: ['ACT-001'],
          deadlineUrgency: 'none',
          partySide: 'self',
          elapsedFromPreviousLabel: null,
        },
        {
          id: 'EVT-N3',
          refId: 'EVT-20260520-001',
          kind: 'message',
          title: '相手方回答',
          description: '修繕拒否',
          canonicalDateYmd: '2026-05-20',
          actorIds: ['ACT-002'],
          deadlineUrgency: 'none',
          partySide: 'opponent',
          elapsedFromPreviousLabel: '130日経過',
        },
      ],
    },
  ],
  undatedItems: [
    {
      id: 'EVT-N2',
      refId: 'EVT-UNDATED-0001',
      kind: 'fact',
      title: '時期不明の連絡',
      description: 'メモ記録あり',
      canonicalDateYmd: null,
      actorIds: [],
      deadlineUrgency: 'none',
      inferredRangeLabel: '2026年1月以降',
    },
  ],
  totalItemCount: 3,
  filteredItemCount: 3,
};

const SAMPLE_LAYOUT: GraphicalTimelineLayoutResult = {
  svgWidth: 1100,
  svgHeight: 420,
  laneLabelWidthPx: 160,
  ganttTrackTopY: 48,
  ganttTrackHeightPx: 44,
  minDateYmd: '2026-01-10',
  maxDateYmd: '2026-05-20',
  axisTicks: [
    { key: '2026-01', label: '2026/01', xPx: 200, dateYmd: '2026-01-01' },
    { key: '2026-05', label: '2026/05', xPx: 820, dateYmd: '2026-05-01' },
  ],
  gapBreaks: [
    {
      id: 'gap-1',
      xPx: 440,
      widthPx: 36,
      fromDateYmd: '2026-01-10',
      toDateYmd: '2026-05-20',
      elapsedLabel: '約4か月経過',
    },
  ],
  referenceLines: [
    {
      id: 'today',
      kind: 'today',
      xPx: 900,
      label: '基準日',
      dateYmd: '2026-06-01',
    },
  ],
  ganttSpans: [
    {
      id: 'CTX-N1',
      refId: 'CTX-001',
      kind: 'context',
      title: '築30年木造物件',
      startX: 200,
      widthPx: 480,
      rowIndex: 0,
      yPx: 54,
      periodLabel: '継続中',
      ongoingEnd: true,
    },
  ],
  swimlanes: [
    {
      laneId: 'ACT-001',
      label: '借主A',
      laneIndex: 0,
      yPx: 110,
      heightPx: 84,
      rowCount: 1,
      events: [
        {
          item: SAMPLE_VM.datedBuckets[0].items[0],
          xPx: 220,
          yPx: 120,
          widthPx: 180,
          heightPx: 56,
          staggerRow: 0,
          laneId: 'ACT-001',
        },
      ],
    },
  ],
  crossLaneArrows: [],
  densityBins: Array.from({ length: 24 }, (_, i) => ({
    binIndex: i,
    startRatio: i / 24,
    endRatio: (i + 1) / 24,
    count: i === 2 ? 2 : 0,
    normalizedHeight: i === 2 ? 1 : 0,
    label: `bin-${i}`,
  })),
  verticalSplitEntries: [
    {
      item: SAMPLE_VM.datedBuckets[0].items[0],
      side: 'left',
      elapsedGapLabel: null,
      isLongGap: false,
      dateLabel: '2026-01-10',
    },
    {
      item: SAMPLE_VM.datedBuckets[0].items[1],
      side: 'right',
      elapsedGapLabel: '130日経過',
      isLongGap: true,
      dateLabel: '2026-05-20',
    },
  ],
};

describe('U-07 TimelinePerspectiveView (REQ-157, REQ-158, REQ-181, REQ-183, REQ-185, REQ-186, REQ-187)', () => {
  const createBaseProps = () => ({
    viewModel: SAMPLE_VM,
    graphicalLayout: SAMPLE_LAYOUT,
    themeTokens: LIGHT_THEME,
    swimlaneGroupBy: 'actor' as const,
    swimlaneGroupByOptions: TIMELINE_SWIMLANE_GROUP_BY_CATALOG,
    granularity: 'month' as const,
    granularityOptions: [
      { value: 'year' as const, label: '年' },
      { value: 'month' as const, label: '月' },
      { value: 'day' as const, label: '日' },
    ],
    nodeKindOptions: GRAPH_NODE_KIND_CATALOG,
    actorOptions: [{ actorId: 'ACT-001', displayName: '借主A' }],
    selectedKinds: GRAPH_NODE_KIND_CATALOG.map((o) => o.value),
    selectedActorId: null,
    searchQuery: '',
    pinnedContextsCollapsed: false,
    selectedNodeId: null,
    temporalAnchorOptions: [],
    onChangeSwimlaneGroupBy: vi.fn(),
    onTogglePinnedContexts: vi.fn(),
    onChangeGranularity: vi.fn(),
    onToggleKind: vi.fn(),
    onSelectActor: vi.fn(),
    onSearchQueryChange: vi.fn(),
    onEditItem: vi.fn(),
    onJumpToMap: vi.fn(),
    onAddEvent: vi.fn(),
    onAddContext: vi.fn(),
    onAddDeadline: vi.fn(),
    onSelectItem: vi.fn(),
    onSetTemporalExpression: vi.fn(),
    onNotifyMessage: vi.fn(),
  });

  it('[Confirmation] U07-C01 (v2.5 Rev.8): 4種細分化シート（swimlane/vertical/list/unplaced）を専任描画し、旧3モード切替バー・11ボタン種別横並び・下部未設定トレイ直列積みを撤去する', () => {
    const base = createBaseProps();

    const swimlaneHtml = renderToStaticMarkup(
      <TimelinePerspectiveView {...base} activeSheetKind="timeline-swimlane" />,
    );
    expect(swimlaneHtml).toContain('<svg');
    expect(swimlaneHtml).toContain('data-interactive-canvas-viewport="true"');
    expect(swimlaneHtml).toContain('全体表示');
    expect(swimlaneHtml).toContain('手のひら');
    expect(swimlaneHtml).toContain('築30年木造物件');
    expect(swimlaneHtml).toContain('約4か月経過');
    expect(swimlaneHtml).toContain('基準日');
    expect(swimlaneHtml).toContain('漏水発生を確認');
    // 旧 3 モード切替バーや下部未設定トレイ直列積みが出ないこと
    expect(swimlaneHtml).not.toContain('スイムレーン＋期間バー図');
    expect(swimlaneHtml).not.toContain('時期不明の連絡');
    expect(swimlaneHtml).not.toContain('rounded-full');

    const verticalHtml = renderToStaticMarkup(
      <TimelinePerspectiveView {...base} activeSheetKind="timeline-vertical" />,
    );
    expect(verticalHtml).toContain('漏水発生を確認');
    expect(verticalHtml).toContain('相手方回答');
    expect(verticalHtml).toContain('130日経過');
    expect(verticalHtml).not.toContain('時期不明の連絡');

    const listHtml = renderToStaticMarkup(
      <TimelinePerspectiveView {...base} activeSheetKind="timeline-list" />,
    );
    expect(listHtml).toContain('2026年1月');
    expect(listHtml).toContain('漏水発生を確認');
    expect(listHtml).not.toContain('時期不明の連絡');

    const unplacedHtml = renderToStaticMarkup(
      <TimelinePerspectiveView {...base} activeSheetKind="timeline-unplaced" />,
    );
    expect(unplacedHtml).toContain('時期不明の連絡');
    expect(unplacedHtml).toContain('EVT-UNDATED-0001');
  });

  it('[Confirmation] U07-C02 (v2.5 Rev.8 REQ-185): timeline-swimlane で年/月/日 granularity 切替と SVG axisTicks 軸目盛り描画を提供する', () => {
    const base = createBaseProps();
    const html = renderToStaticMarkup(
      <TimelinePerspectiveView
        {...base}
        activeSheetKind="timeline-swimlane"
        granularity="day"
        graphicalLayout={{
          ...SAMPLE_LAYOUT,
          axisTicks: [
            { key: '2026-01-10', label: '1/10', xPx: 200, dateYmd: '2026-01-10' },
            { key: '2026-01-11', label: '1/11', xPx: 320, dateYmd: '2026-01-11' },
          ],
        }}
      />,
    );
    expect(html).toContain('1/10');
    expect(html).toContain('1/11');
    expect(html).toContain('年');
    expect(html).toContain('月');
    expect(html).toContain('日');
  });

  it('[Confirmation] U07-C03 (v2.5 Rev.8 REQ-185): selectedNodeId 選択時に中間レイヤー下部ミニ操作バー（タイトル・日時・編集・関連図で表示）を表示し、ダブルクリック即編集を備える', async () => {
    const base = createBaseProps();
    const selectedHtml = renderToStaticMarkup(
      <TimelinePerspectiveView
        {...base}
        activeSheetKind="timeline-swimlane"
        selectedNodeId="EVT-N1"
      />,
    );
    expect(selectedHtml).toContain('data-timeline-selection-bar="true"');
    expect(selectedHtml).toContain('漏水発生を確認');
    expect(selectedHtml).toContain('編集');
    expect(selectedHtml).toContain('関連図で表示');

    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/TimelinePerspectiveView.tsx'),
      'utf8',
    );
    expect(src).toContain('onDoubleClick');
  });

  it('[Confirmation / Falsification / UXL1-14] U07-C04 / U07-F01 / U07-F02 (v2.5 Rev.8): timeline-unplaced の失敗時 onNotifyMessage 通知・全SVG UiSvgClippedText (<clipPath>+<title>)・基礎部品統一', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/TimelinePerspectiveView.tsx'),
      'utf8',
    );
    expect(src).toContain('UiSvgClippedText');
    expect(src).toContain('UiCommandBar');
    expect(src).toContain('UiPopoverPanel');
    expect(src).toContain('UiButton');
    expect(src).toContain('onNotifyMessage');
    expect(src).not.toContain('TIMELINE_DISPLAY_MODE_CATALOG');
    expect(src).not.toMatch(/<button\b|<input\b|<select\b|<textarea\b/);

    const longTitle =
      '無空白の長大な時系列出来事タイトルが連続して入力されてもSVGレーンカードやガントバーから右側にはみ出さない検証用記録タイトル';
    const base = createBaseProps();
    const longHtml = renderToStaticMarkup(
      <TimelinePerspectiveView
        {...base}
        activeSheetKind="timeline-swimlane"
        graphicalLayout={{
          ...SAMPLE_LAYOUT,
          ganttSpans: [{ ...SAMPLE_LAYOUT.ganttSpans[0], title: longTitle }],
          swimlanes: [
            {
              ...SAMPLE_LAYOUT.swimlanes[0],
              events: [
                {
                  ...SAMPLE_LAYOUT.swimlanes[0].events[0],
                  item: { ...SAMPLE_VM.datedBuckets[0].items[0], title: longTitle },
                },
              ],
            },
          ],
        }}
      />,
    );
    expect(longHtml).toContain('<clipPath');
    expect(longHtml).toContain(`<title>${longTitle}</title>`);
    expect(longHtml).not.toContain('rounded-full');
  });

  it('U07-C04-theme: themeTokens のライト/ダークへ連動しハードコード Hex 色・rounded-full が 0 件', () => {
    const base = createBaseProps();
    const darkHtml = renderToStaticMarkup(
      <TimelinePerspectiveView
        {...base}
        themeTokens={DARK_THEME}
        activeSheetKind="timeline-swimlane"
      />,
    );
    expect(darkHtml).toContain('var(--color-dark-surface)');
    expect(darkHtml).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(darkHtml).not.toContain('rounded-full');
  });

  it('U07-F02-empty: 完全空状態でも NaN を出さず空状態 CTA を安全描画する', () => {
    const emptyLayout: GraphicalTimelineLayoutResult = {
      ...SAMPLE_LAYOUT,
      minDateYmd: null,
      maxDateYmd: null,
      axisTicks: [],
      gapBreaks: [],
      referenceLines: [],
      ganttSpans: [],
      swimlanes: [],
      crossLaneArrows: [],
      verticalSplitEntries: [],
    };
    const base = createBaseProps();
    const html = renderToStaticMarkup(
      <TimelinePerspectiveView
        {...base}
        activeSheetKind="timeline-swimlane"
        viewModel={{
          granularity: 'month',
          pinnedContexts: [],
          datedBuckets: [],
          undatedItems: [],
          totalItemCount: 0,
          filteredItemCount: 0,
        }}
        graphicalLayout={emptyLayout}
        selectedKinds={[]}
      />,
    );
    expect(html).toContain('出来事');
    expect(html).toContain('前提・背景');
    expect(html).not.toContain('NaN');
  });

  it('V22-TL-C05 (REQ-166 #4): autoFitKey が granularity・svgWidth/svgHeight・有日付件数・期間・レーン構造を追跡する', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/TimelinePerspectiveView.tsx'),
      'utf8',
    );
    expect(src).toMatch(/autoFitKey=\{[^}]*granularity/);
    expect(src).toMatch(/autoFitKey=\{[^}]*svgWidth/);
    expect(src).toMatch(/autoFitKey=\{[^}]*svgHeight/);
    expect(src).toMatch(/autoFitKey=\{[^}]*minDateYmd/);
    expect(src).toMatch(/autoFitKey=\{[^}]*maxDateYmd/);
    expect(src).toMatch(/autoFitKey=\{[^}]*swimlanes/);
  });

  it('v2.3+v2.5 相対順序軸・存在可能範囲バー・未設定ボード全9種クイック設定・タイトル最優先・unplaced接頭辞禁止を維持する', async () => {
    const V23_THEME: PerspectiveSvgThemeTokens = {
      ...LIGHT_THEME,
      uncertaintyBandFill: 'var(--color-uncertainty-fill)',
      uncertaintyBandStroke: 'var(--color-uncertainty-stroke)',
      uncertaintyBandText: 'var(--color-uncertainty-text)',
      uncertaintyConflictFill: 'var(--color-uncertainty-conflict-fill)',
      uncertaintyConflictStroke: 'var(--color-uncertainty-conflict-stroke)',
      uncertaintyBracketStroke: 'var(--color-uncertainty-bracket)',
    };
    const REL_VM: TimelinePerspectiveViewModel = {
      granularity: 'month',
      axisMode: 'relative-order',
      pinnedContexts: [],
      datedBuckets: [
        {
          bucketKey: 'rel-step-1',
          label: '順序 1',
          items: [
            {
              id: 'N-A',
              refId: 'AGR-001',
              kind: 'agreement',
              title: '賃貸借契約の締結',
              description: '初回契約',
              canonicalDateYmd: null,
              displayDateLabel: '順序 1',
              actorIds: ['ACT-001'],
              deadlineUrgency: 'none',
              partySide: 'self',
              relativeOrderStep: 1,
            },
          ],
        },
      ],
      rangeItems: [
        {
          id: 'N-X',
          refId: 'EVT-X',
          kind: 'fact',
          title: '管理会社への初回電話',
          description: '契約後',
          canonicalDateYmd: null,
          actorIds: ['ACT-001'],
          deadlineUrgency: 'none',
          partySide: 'self',
          isUncertaintyRange: true,
          rangeDisplayLabel: '賃貸借契約の締結 より後',
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'AGR-001' } },
        },
      ],
      undatedItems: [
        {
          id: 'unplaced:CLM-001',
          refId: 'CLM-001',
          kind: 'claim',
          title: '修繕義務違反の主張',
          description: '時期未指定',
          canonicalDateYmd: null,
          actorIds: [],
          deadlineUrgency: 'none',
        },
      ],
      totalItemCount: 3,
      filteredItemCount: 3,
    };
    const REL_LAYOUT: GraphicalTimelineLayoutResult = {
      ...SAMPLE_LAYOUT,
      axisMode: 'relative-order',
      minDateYmd: null,
      maxDateYmd: null,
      uncertaintyBands: [
        {
          id: 'band-N-X',
          item: REL_VM.rangeItems![0],
          laneId: 'ACT-001',
          rangeKind: 'after',
          startX: 260,
          endX: 660,
          widthPx: 400,
          yPx: 162,
          heightPx: 40,
          staggerRow: 1,
          openStart: false,
          openEnd: true,
          rangeLabel: '賃貸借契約の締結 より後',
          anchorRefIds: ['AGR-001'],
          hasConflict: false,
          conflictNote: null,
        },
      ],
    };
    const base = createBaseProps();

    const relSwimlaneHtml = renderToStaticMarkup(
      <TimelinePerspectiveView
        {...base}
        activeSheetKind="timeline-swimlane"
        viewModel={REL_VM}
        graphicalLayout={REL_LAYOUT}
        themeTokens={V23_THEME}
      />,
    );
    expect(relSwimlaneHtml).toContain('data-uncertainty-band="true"');
    expect(relSwimlaneHtml).toContain('var(--color-uncertainty-fill)');

    const unplacedHtml = renderToStaticMarkup(
      <TimelinePerspectiveView
        {...base}
        activeSheetKind="timeline-unplaced"
        viewModel={REL_VM}
        graphicalLayout={REL_LAYOUT}
        themeTokens={V23_THEME}
        temporalAnchorOptions={[
          {
            refId: 'AGR-001',
            title: '賃貸借契約の締結',
            kindLabel: '契約・合意',
            dateSummary: null,
          },
        ]}
      />,
    );
    expect(unplacedHtml).toContain('data-tray-temporal-editor="CLM-001"');
    expect(unplacedHtml).not.toContain('[CLM-001]');

    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/TimelinePerspectiveView.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/onSetTemporalExpression\(\s*item\.id\b/);
    expect(src).toMatch(/\.filter\([\s\S]{0,80}refId\s*!==\s*item\.refId/);
  });
});
