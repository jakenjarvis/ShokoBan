/**
 * Phase 5 (Red) 統合テスト: v2.3 時系列最上位原則・統一日時表現（相対/範囲）・双方向同期・タイトル最優先 UI
 * 対象ケース: V23-INT-C02〜C07, V23-INT-F01〜F04
 * 参照テスト設計書: docs/test-designs/v23-timeline-temporal-and-title-first.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  GRAPH_NODE_KIND_CATALOG,
  TIMELINE_SWIMLANE_GROUP_BY_CATALOG,
} from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { createWorkspaceFlowAndWindowPolicy } from '../../../domain/config/workspaceFlowAndWindowPolicy';
import type { GraphEdge, GraphNode } from '../../../domain/contracts';
import { nodeMultiPerspectiveLayoutEngine } from '../../../domain/graph/nodeMultiPerspectiveLayoutEngine';
import type { CaseRecord } from '../../../store/contracts';
import { buildPerspectiveInputsFromCase } from '../../graph/nodeGraphViewMappers';
import { TimelinePerspectiveView } from '../../pure/TimelinePerspectiveView';

const workspaceFlowAndWindowPolicy = createWorkspaceFlowAndWindowPolicy();

const REPO_ROOT = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

const EDGE_KIND_LABELS: Readonly<Record<GraphEdge['type'], string>> = {
  unset: '未設定',
  supports: '裏付け',
  contradicts: '対立',
  'money-flow': '金銭移動',
  'legal-basis': '法的根拠',
  hierarchy: '上位・下位',
  causes: '起因',
  'timeline-next': '時系列次',
  communication: '連絡',
  affiliated: '所属',
  involves: '関与',
  relation: '関連',
};

function makeBaseCase(): CaseRecord {
  return {
    id: 'case_v23_int',
    title: '敷金返還請求テスト事案',
    disputeType: 'security-deposit',
    summary: '',
    targetCourtName: '',
    createdAtIso: '2026-01-01T00:00:00.000Z',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
    revision: 1,
    actors: [
      {
        id: 'ACT-001',
        scope: 'case',
        caseId: 'case_v23_int',
        kind: 'person',
        realName: '山田太郎',
        aliasName: '人物A',
        roleLabel: '相手方貸主',
        chatAliases: [],
        notes: '',
        createdAtIso: '2026-01-01T00:00:00.000Z',
        updatedAtIso: '2026-01-01T00:00:00.000Z',
      },
    ],
    pseudonymRules: [],
    evidences: [],
    documents: [],
    messages: [],
    agreements: [],
    transactions: [],
    allocations: [],
    timelineEvents: [],
    contexts: [],
    claims: [],
    deadlines: [],
    graphNodes: [],
    graphEdges: [],
    lawRefs: [],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
  };
}

describe('v2.3 統合テスト: 時系列最上位原則・統一日時表現・双方向同期・タイトル最優先 UI (REQ-169〜174)', () => {
  it('[Confirmation] V23-INT-C02 (AC-1 / REQ-169): カレンダー日付 0 件・相対順序のみ（A→B→C + X=between(A,B)）で Mapper→D-34→U-07 の全3表示モードが空白にならず正常描画される', () => {
    const graphNodes: GraphNode[] = [
      { id: 'N-A', refId: 'EVT-A', type: 'fact', label: '鍵の受領', x: 0, y: 0 },
      { id: 'N-B', refId: 'EVT-B', type: 'fact', label: '漏水の発覚', x: 200, y: 0 },
      { id: 'N-C', refId: 'EVT-C', type: 'fact', label: '退去立会い', x: 400, y: 0 },
    ];
    const graphEdges: GraphEdge[] = [
      {
        id: 'E-1',
        sourceId: 'N-A',
        targetId: 'N-B',
        type: 'timeline-next',
        label: '',
        basisRefs: [],
      },
      {
        id: 'E-2',
        sourceId: 'N-B',
        targetId: 'N-C',
        type: 'timeline-next',
        label: '',
        basisRefs: [],
      },
    ];
    const activeCase: CaseRecord = {
      ...makeBaseCase(),
      timelineEvents: [
        {
          id: 'EVT-A',
          title: '鍵の受領',
          description: '',
          occurredAt: null,
          recordedAtIso: '2026-01-01T00:00:00.000Z',
          timelineOrder: '0001',
          precision: 'unknown',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-B',
          title: '漏水の発覚',
          description: '',
          occurredAt: null,
          recordedAtIso: '2026-01-02T00:00:00.000Z',
          timelineOrder: '0002',
          precision: 'unknown',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-C',
          title: '退去立会い',
          description: '',
          occurredAt: null,
          recordedAtIso: '2026-01-03T00:00:00.000Z',
          timelineOrder: '0003',
          precision: 'unknown',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
      ],
      documents: [
        {
          id: 'DOC-X',
          title: '修繕要望メモ',
          docKind: 'markdown',
          content: '',
          versions: [],
          linkedRefs: [],
          updatedAtIso: '2026-01-04T00:00:00.000Z',
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'entity', refId: 'EVT-A' },
            upper: { kind: 'entity', refId: 'EVT-B' },
          },
        },
      ],
      graphNodes,
      graphEdges,
    };

    const mapped = buildPerspectiveInputsFromCase({
      activeCase,
      nodes: graphNodes,
      edges: graphEdges,
      maskText: (s) => s,
      todayYmd: '2026-04-01',
      edgeKindLabelMap: EDGE_KIND_LABELS,
      includeUnplacedRecords: true,
    });

    const vmRes = nodeMultiPerspectiveLayoutEngine.projectTimelinePerspectiveViewModel({
      nodes: mapped.nodes,
      edges: mapped.edges,
      granularity: 'month',
    });
    expect(vmRes.ok).toBe(true);
    if (!vmRes.ok) return;
    expect(vmRes.value.axisMode).toBe('relative-order');
    expect(vmRes.value.datedBuckets.length).toBeGreaterThanOrEqual(3);
    expect(vmRes.value.rangeItems?.map((r) => r.refId)).toContain('DOC-X');

    const layoutRes = nodeMultiPerspectiveLayoutEngine.computeGraphicalTimelineLayout({
      viewModel: vmRes.value,
      edges: mapped.edges,
      swimlaneGroupBy: 'kind',
      todayYmd: '2026-04-01',
      viewportWidthPx: 1100,
    });
    expect(layoutRes.ok).toBe(true);
    if (!layoutRes.ok) return;
    expect(layoutRes.value.axisMode).toBe('relative-order');
    expect(layoutRes.value.uncertaintyBands?.length).toBe(1);

    const theme = workspaceFlowAndWindowPolicy.resolvePerspectiveSvgThemeTokens(false);
    for (const sheetKind of ['timeline-swimlane', 'timeline-vertical', 'timeline-list'] as const) {
      const html = renderToStaticMarkup(
        <TimelinePerspectiveView
          activeSheetKind={sheetKind}
          viewModel={vmRes.value}
          graphicalLayout={layoutRes.value}
          themeTokens={theme}
          swimlaneGroupBy="kind"
          swimlaneGroupByOptions={TIMELINE_SWIMLANE_GROUP_BY_CATALOG}
          granularity="month"
          granularityOptions={[{ value: 'month', label: '月' }]}
          nodeKindOptions={GRAPH_NODE_KIND_CATALOG}
          actorOptions={[]}
          selectedKinds={GRAPH_NODE_KIND_CATALOG.map((o) => o.value)}
          selectedActorId={null}
          searchQuery=""
          pinnedContextsCollapsed={false}
          selectedNodeId={null}
          temporalAnchorOptions={[]}
          onChangeSwimlaneGroupBy={vi.fn()}
          onSelectItem={vi.fn()}
          onTogglePinnedContexts={vi.fn()}
          onChangeGranularity={vi.fn()}
          onToggleKind={vi.fn()}
          onSelectActor={vi.fn()}
          onSearchQueryChange={vi.fn()}
          onEditItem={vi.fn()}
          onJumpToMap={vi.fn()}
          onAddEvent={vi.fn()}
          onAddContext={vi.fn()}
          onAddDeadline={vi.fn()}
          onSetTemporalExpression={vi.fn()}
          onNotifyMessage={vi.fn()}
        />,
      );
      expect(html, sheetKind).not.toContain('日付付きの項目がまだありません');
      expect(html, sheetKind).toContain('日付未確定');
      expect(html, sheetKind).toContain('修繕要望メモ');
      expect(html, sheetKind).toContain('鍵の受領 〜 漏水の発覚 の間');
    }
  });

  it('[Confirmation] V23-INT-C03 / V23-INT-C04 / V23-INT-C05 / [Falsification] V23-INT-F01: ストア・コンテナ（NodeGraphView / TimelinePersonOrgView / ModelessWindowForms / useAnalysisLedgerSlice）が全9種 temporalExpression・双方向同期・edges 連携を配線している', () => {
    const storeContracts = read('src/store/contracts.ts');
    const analysisSlice = read('src/store/slices/useAnalysisLedgerSlice.ts');
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    const timelineOrg = read('src/components/TimelinePersonOrgView.tsx');
    const modelessForms = read('src/components/modeless/ModelessWindowForms.tsx');

    // ストア契約＆実装: 全9種統一日時表現更新＆単一トランザクション双方向同期
    expect(storeContracts).toContain('updateEntityTemporalExpression');
    expect(analysisSlice).toContain('updateEntityTemporalExpression');
    expect(analysisSlice).toContain('planEdgeToTemporalSync');
    expect(analysisSlice).toContain('planTemporalToEdgeSync');

    // 両時系列画面が D-34 へ edges を供給し、U-07 へ onSetTemporalExpression と temporalAnchorOptions を配線
    expect(nodeGraph).toContain('onSetTemporalExpression');
    expect(nodeGraph).toContain('temporalAnchorOptions');
    expect(nodeGraph).toMatch(/projectTimelinePerspectiveViewModel\(\{[\s\S]{0,400}edges/);
    expect(timelineOrg).toContain('onSetTemporalExpression');
    expect(timelineOrg).toContain('temporalAnchorOptions');
    expect(timelineOrg).toMatch(/projectTimelinePerspectiveViewModel\(\{[\s\S]{0,400}edges/);

    // U-02 編集フォームが availableTemporalAnchors と temporalExpression 保存へ結線
    expect(modelessForms).toContain('availableTemporalAnchors');
    expect(modelessForms).toContain('temporalExpression');
  });

  it('[Confirmation] V23-INT-C06 / V23-INT-C07 & [Falsification #11] V23-INT-F03: 人間向け画面群から [EVT-...] / DDL-...: 先頭ID連結を排除しつつ、AI相談・Cmd+K・Markdown引用・ハッシュ監査の ID 機能を100%維持する', () => {
    const humanUiFiles = [
      'src/components/pure/EntityFullEditorForm.tsx',
      'src/components/pure/GraphEdgeEditorForm.tsx',
      'src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx',
      'src/components/pure/TimelinePerspectiveView.tsx',
      'src/components/pure/ActorRelationPerspectiveView.tsx',
      'src/components/pure/ClaimsMatrixPerspectiveView.tsx',
      'src/components/NodeGraphView.tsx',
      'src/components/TimelinePersonOrgView.tsx',
      'src/components/modeless/ModelessWindowForms.tsx',
    ];
    for (const file of humanUiFiles) {
      const src = read(file);
      // 人間向け <option> / ヘッダでの `[${...refId}] ${title}` 形式の先頭連結が撲滅されていること
      expect(src, file).not.toMatch(/`\[\$\{[^}]*(?:refId|id|claimId|actorId)[^}]*\}\]\s+\$\{/);
      // 期限基準線等の `DDL-...:` 形式が排除されていること
      expect(src, file).not.toMatch(/`DDL-\$\{[^}]+\}:/);
    }

    // 機械/AI/法務用途の ID 保持（V23-INT-C07）
    const nodeGraph = read('src/components/NodeGraphView.tsx');
    expect(nodeGraph).toContain('onSendToAiConsultant');
    const appShell = read('src/components/AppShell.tsx');
    expect(appShell).toMatch(/Cmd|Ctrl\+K|commandPalette|search/i);
    const evidenceView = read('src/components/EvidenceWorkspaceView.tsx');
    expect(evidenceView).toContain('sha256');
  });

  it('[Falsification #11] V23-INT-F02: ライブ仮名モード ON（山田太郎 → 人物A）で時系列3モード・範囲ラベル・存在可能範囲バーに実名「山田太郎」が 0 文字漏洩しない', () => {
    const activeCase: CaseRecord = {
      ...makeBaseCase(),
      timelineEvents: [
        {
          id: 'EVT-1',
          title: '山田太郎との契約締結',
          description: '山田太郎が署名',
          occurredAt: '2025-10-01',
          recordedAtIso: '2025-10-01T00:00:00.000Z',
          timelineOrder: '0001',
          precision: 'date',
          involvedActorIds: ['ACT-001'],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-2',
          title: '山田太郎からの督促通知',
          description: '山田太郎が送付',
          occurredAt: '2025-10-31',
          recordedAtIso: '2025-10-31T00:00:00.000Z',
          timelineOrder: '0002',
          precision: 'date',
          involvedActorIds: ['ACT-001'],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-3',
          title: '山田太郎へ電話相談',
          description: '間接記録',
          occurredAt: null,
          recordedAtIso: '2025-10-15T00:00:00.000Z',
          timelineOrder: '0003',
          precision: 'unknown',
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'entity', refId: 'EVT-1' },
            upper: { kind: 'entity', refId: 'EVT-2' },
          },
          involvedActorIds: ['ACT-001'],
          linkedRefs: [],
          auditHistory: [],
        },
      ],
    };

    const maskText = (raw: string) => raw.replaceAll('山田太郎', '人物A');
    const mapped = buildPerspectiveInputsFromCase({
      activeCase,
      nodes: [],
      edges: [],
      maskText,
      todayYmd: '2026-04-01',
      edgeKindLabelMap: EDGE_KIND_LABELS,
      includeUnplacedRecords: true,
    });
    const vmRes = nodeMultiPerspectiveLayoutEngine.projectTimelinePerspectiveViewModel({
      nodes: mapped.nodes,
      edges: mapped.edges,
      granularity: 'month',
    });
    expect(vmRes.ok).toBe(true);
    if (!vmRes.ok) return;
    const layoutRes = nodeMultiPerspectiveLayoutEngine.computeGraphicalTimelineLayout({
      viewModel: vmRes.value,
      edges: mapped.edges,
      actorNamesById: { 'ACT-001': '人物A' },
      swimlaneGroupBy: 'actor',
      todayYmd: '2026-04-01',
      viewportWidthPx: 1100,
    });
    expect(layoutRes.ok).toBe(true);
    if (!layoutRes.ok) return;

    const theme = workspaceFlowAndWindowPolicy.resolvePerspectiveSvgThemeTokens(false);
    for (const sheetKind of ['timeline-swimlane', 'timeline-vertical', 'timeline-list'] as const) {
      const html = renderToStaticMarkup(
        <TimelinePerspectiveView
          activeSheetKind={sheetKind}
          viewModel={vmRes.value}
          graphicalLayout={layoutRes.value}
          themeTokens={theme}
          swimlaneGroupBy="actor"
          swimlaneGroupByOptions={TIMELINE_SWIMLANE_GROUP_BY_CATALOG}
          granularity="month"
          granularityOptions={[{ value: 'month', label: '月' }]}
          nodeKindOptions={GRAPH_NODE_KIND_CATALOG}
          actorOptions={[{ actorId: 'ACT-001', displayName: '人物A' }]}
          selectedKinds={GRAPH_NODE_KIND_CATALOG.map((o) => o.value)}
          selectedActorId={null}
          searchQuery=""
          pinnedContextsCollapsed={false}
          selectedNodeId={null}
          temporalAnchorOptions={mapped.nodes.map((n) => ({
            refId: n.refId,
            title: n.label,
            kindLabel: '出来事',
            dateSummary: n.displayDateLabel ?? n.canonicalDateYmd,
          }))}
          onChangeSwimlaneGroupBy={vi.fn()}
          onSelectItem={vi.fn()}
          onTogglePinnedContexts={vi.fn()}
          onChangeGranularity={vi.fn()}
          onToggleKind={vi.fn()}
          onSelectActor={vi.fn()}
          onSearchQueryChange={vi.fn()}
          onEditItem={vi.fn()}
          onJumpToMap={vi.fn()}
          onAddEvent={vi.fn()}
          onAddContext={vi.fn()}
          onAddDeadline={vi.fn()}
          onSetTemporalExpression={vi.fn()}
          onNotifyMessage={vi.fn()}
        />,
      );
      expect(html, sheetKind).toContain('人物A');
      expect(html, sheetKind).not.toContain('山田太郎');
    }
  });

  it('[Falsification #7] V23-INT-F04: temporalExpression を一切持たない旧 .shokoban-vault 1.0.0 スナップショット（occurredAt + anchorPrevEventId/anchorNextEventId）が損失ゼロで互換動作する', () => {
    const legacyCase: CaseRecord = {
      ...makeBaseCase(),
      timelineEvents: [
        {
          id: 'EVT-OLD-1',
          title: '旧形式契約',
          description: '',
          occurredAt: '2024-04-01',
          recordedAtIso: '2024-04-01T00:00:00.000Z',
          timelineOrder: '0001',
          precision: 'date',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-OLD-2',
          title: '旧形式請求',
          description: '',
          occurredAt: '2024-05-01',
          recordedAtIso: '2024-05-01T00:00:00.000Z',
          timelineOrder: '0002',
          precision: 'date',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
        {
          id: 'EVT-OLD-MID',
          title: '旧形式の間の出来事',
          description: '',
          occurredAt: null,
          recordedAtIso: '2024-04-15T00:00:00.000Z',
          timelineOrder: '0003',
          precision: 'unknown',
          anchorPrevEventId: 'EVT-OLD-1',
          anchorNextEventId: 'EVT-OLD-2',
          involvedActorIds: [],
          linkedRefs: [],
          auditHistory: [],
        },
      ],
    };

    const mapped = buildPerspectiveInputsFromCase({
      activeCase: legacyCase,
      nodes: [],
      edges: [],
      maskText: (s) => s,
      todayYmd: '2026-04-01',
      edgeKindLabelMap: EDGE_KIND_LABELS,
      includeUnplacedRecords: true,
    });
    const vmRes = nodeMultiPerspectiveLayoutEngine.projectTimelinePerspectiveViewModel({
      nodes: mapped.nodes,
      edges: mapped.edges,
      granularity: 'month',
    });
    expect(vmRes.ok).toBe(true);
    if (!vmRes.ok) return;
    expect(vmRes.value.axisMode).toBe('calendar');
    expect(vmRes.value.datedBuckets.flatMap((b) => b.items).map((i) => i.refId)).toEqual([
      'EVT-OLD-1',
      'EVT-OLD-2',
    ]);
    expect(vmRes.value.rangeItems?.map((r) => r.refId)).toEqual(['EVT-OLD-MID']);
    expect(vmRes.value.rangeItems?.[0]?.rangeDisplayLabel).toContain('旧形式契約');
    expect(vmRes.value.rangeItems?.[0]?.rangeDisplayLabel).toContain('旧形式請求');
  });
});
