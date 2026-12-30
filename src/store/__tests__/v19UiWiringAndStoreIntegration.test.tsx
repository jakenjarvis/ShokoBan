/**
 * Phase 5 (Red): v1.9 Phase 9 検収差戻し NG-1〜NG-9 実ストア・実 UI 結線回帰テスト
 *
 * 規約準拠:
 * - AAA パターン・1 テスト 1 責務・テスト間独立。
 * - 下位層単体ではなく「本番 UI コンテナ・ストアスライス・D-23・ヘルプ KB・利用者文書」の実結線を直接検証する。
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AiWriteProposal } from '../../domain/ai/aiConsultantToolEngine.contract';
import { SHOKOBAN_HELP_TOPICS } from '../../domain/ai/shokobanHelpKnowledgeBase';
import { exhibitNumberingAndBriefEngine } from '../../domain/output/exhibitNumberingAndBriefEngine';
import type { CaseRecord } from '../contracts';
import {
  appendPendingUserMessageToSession,
  applyProposalToCaseRecord,
  buildCaseReadSnapshot,
  resolveAiConsultantTurnInSession,
  undoProposalOnCaseRecord,
} from '../slices/useAiLegalSlice';

const REPO_ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

function collectTsxFiles(dirRelPath: string): string[] {
  const root = path.join(REPO_ROOT, dirRelPath);
  const out: string[] = [];
  const walk = (cur: string) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      if (entry.name === '__tests__') continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) {
        out.push(path.relative(REPO_ROOT, full));
      }
    }
  };
  walk(root);
  return out;
}

function makeRichCase(): CaseRecord {
  return {
    id: 'case_v19_001',
    title: '賃貸修繕トラブル',
    disputeType: 'real-estate-lease-management',
    summary: '雨漏り修繕の争い',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-04-01T00:00:00.000Z',
    updatedAtIso: '2026-04-01T00:00:00.000Z',
    revision: 1,
    actors: [
      {
        id: 'ACT-001',
        scope: 'case',
        caseId: 'case_v19_001',
        kind: 'person',
        realName: '山田太郎',
        aliasName: '貸主A',
        roleLabel: '賃貸人',
        chatAliases: [],
        notes: '',
        createdAtIso: '2026-04-01T00:00:00.000Z',
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      },
    ],
    pseudonymRules: [],
    evidences: [],
    documents: [],
    messages: [
      {
        id: 'MSG-20260402-0001',
        threadId: 'thread_line_1',
        platform: 'line',
        occurredAtIso: '2026-04-02T09:00:00.000Z',
        secondSeq: 1,
        senderRaw: '山田太郎',
        actorId: 'ACT-001',
        body: '来週確認します',
        fingerprint: 'fp_001',
        status: 'active',
        title: '修繕連絡LINE',
        involvedActorIds: ['ACT-001'],
      },
    ],
    agreements: [
      {
        id: 'AGR-001',
        title: '賃貸借契約',
        startDateYmd: '2025-04-01',
        totalInstallments: 12,
        dueDayOfMonth: 27,
        amountYen: 80000,
        annualInterestRateBps: 0,
        scheduleType: 'monthly-recurring',
      },
    ],
    transactions: [
      {
        id: 'TX-20260401-0001',
        kind: 'actual-payment',
        actualDateYmd: '2026-04-01',
        recordedAtIso: '2026-04-01T10:00:00.000Z',
        amountYen: 80000,
        memo: '4月分家賃',
      },
    ],
    allocations: [],
    timelineEvents: [
      {
        id: 'EVT-20260401-0001',
        title: '天井から雨漏り発生',
        description: '居間天井から漏水',
        occurredAt: '2026-04-01',
        precision: 'date',
        recordedAtIso: '2026-04-01T12:00:00.000Z',
        timelineOrder: '000001',
        involvedActorIds: ['ACT-001'],
        linkedRefs: [],
        auditHistory: [],
      },
      {
        id: 'EVT-20260402-0002',
        title: '論理削除済み出来事',
        description: '検索結果に出てはいけない',
        occurredAt: '2026-04-02',
        precision: 'date',
        recordedAtIso: '2026-04-02T12:00:00.000Z',
        timelineOrder: '000002',
        involvedActorIds: [],
        linkedRefs: [],
        auditHistory: [],
        softDeleted: true,
      },
    ],
    contexts: [
      {
        id: 'CTX-001',
        title: '築35年の木造賃貸物件',
        description: '屋根の防水塗装が15年間未実施という前提状況',
        category: 'property-condition',
        periodNote: '入居前〜現在',
        involvedActorIds: ['ACT-001'],
        evidenceIds: [],
        createdAtIso: '2026-04-01T00:00:00.000Z',
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      },
    ],
    deadlines: [
      {
        id: 'DDL-20260415-0001',
        title: '修繕回答期限',
        dueDateYmd: '2026-04-15',
        category: 'notice-response',
      },
    ],
    lawRefs: [],
    claims: [],
    graphNodes: [
      {
        id: 'n_evt_1',
        refId: 'EVT-20260401-0001',
        type: 'fact',
        label: '雨漏り発生',
        x: 100,
        y: 100,
      },
      {
        id: 'n_ctx_1',
        refId: 'CTX-001',
        type: 'context',
        label: '築35年の木造賃貸物件',
        x: 300,
        y: 100,
      },
      {
        id: 'n_msg_1',
        refId: 'MSG-20260402-0001',
        type: 'message',
        label: '修繕連絡LINE',
        x: 500,
        y: 100,
      },
      {
        id: 'n_ddl_1',
        refId: 'DDL-20260415-0001',
        type: 'deadline',
        label: '修繕回答期限',
        x: 100,
        y: 260,
      },
      { id: 'n_agr_1', refId: 'AGR-001', type: 'agreement', label: '賃貸借契約', x: 300, y: 260 },
      {
        id: 'n_tx_1',
        refId: 'TX-20260401-0001',
        type: 'transaction',
        label: '4月分家賃',
        x: 500,
        y: 260,
      },
    ],
    graphEdges: [
      {
        id: 'edge_1',
        sourceId: 'n_ctx_1',
        targetId: 'n_evt_1',
        type: 'causes',
        label: '老朽化に起因',
        direction: 'directed',
        anchorMode: 'border-port',
        basisRefs: [],
      },
    ],
    shares: [],
    certifiedMailDraft: '',
    hearingCheatSheet: '',
    enforcementMemo: '',
  };
}

describe('v1.9 Phase 9 差戻回帰: NG-1〜NG-9 本番結線・ストア・D-23・静的規約検証', () => {
  it('NG-1: 純粋 UI 11 部品（U-01〜U-11）がすべて対応する本番 UI コンテナへインポート＆結線されている', () => {
    const wiringExpectations: readonly {
      readonly component: string;
      readonly container: string;
    }[] = [
      { component: 'CreateWorkspaceModal', container: 'src/components/AppShell.tsx' },
      {
        component: 'EntityFullEditorForm',
        container: 'src/components/modeless/ModelessWindowForms.tsx',
      },
      {
        component: 'GraphEdgeEditorForm',
        container: 'src/components/modeless/ModelessWindowForms.tsx',
      },
      { component: 'CanvasNodeCardAndOnNodeMenu', container: 'src/components/NodeGraphView.tsx' },
      { component: 'MultiEdgeSvgLayer', container: 'src/components/NodeGraphView.tsx' },
      { component: 'CanvasDualFilterBar', container: 'src/components/NodeGraphView.tsx' },
      { component: 'TimelinePerspectiveView', container: 'src/components/NodeGraphView.tsx' },
      { component: 'ActorRelationPerspectiveView', container: 'src/components/NodeGraphView.tsx' },
      { component: 'ClaimsMatrixPerspectiveView', container: 'src/components/NodeGraphView.tsx' },
      {
        component: 'TimelinePerspectiveView',
        container: 'src/components/TimelinePersonOrgView.tsx',
      },
      {
        component: 'ActorRelationPerspectiveView',
        container: 'src/components/TimelinePersonOrgView.tsx',
      },
      { component: 'EgovCachedLawsPanel', container: 'src/components/AiAndLawView.tsx' },
      {
        component: 'EgovCachedLawsPanel',
        container: 'src/components/LibrarySettingsGuideView.tsx',
      },
      {
        component: 'UnifiedModelessWindowFrame',
        container: 'src/components/modeless/ModelessWindowHost.tsx',
      },
    ];

    for (const item of wiringExpectations) {
      const src = readRepoFile(item.container);
      expect(src, `${item.container} must import and render ${item.component}`).toContain(
        item.component,
      );
    }
  });

  it('NG-2: AppShell 新規ワークスペース作成が失敗時エラーを表示し、全画面が CANONICAL_DISPUTE_TYPE_CATALOG（21類型）を使用する', () => {
    const appShell = readRepoFile('src/components/AppShell.tsx');
    const settings = readRepoFile('src/components/LibrarySettingsGuideView.tsx');
    const aiLaw = readRepoFile('src/components/AiAndLawView.tsx');

    // AppShell must use CreateWorkspaceModal with error state on failure
    expect(appShell).toContain('CreateWorkspaceModal');
    expect(appShell).toContain('newCaseError');
    expect(appShell).not.toContain('value="consumer-contract"');
    expect(appShell).not.toContain('value="real-estate-lease"');

    // Settings & AiAndLawView must derive dispute types from canonical 21-type catalog
    expect(settings).toContain('CANONICAL_DISPUTE_TYPE_CATALOG');
    expect(aiLaw).toContain('CANONICAL_DISPUTE_TYPE_CATALOG');
  });

  it('NG-3 & NG-4: NodeGraphView が D-34 新設メソッド・案Aトグル/正規化・非ノード3視点を結線し、TimelinePersonOrgView と純粋部品を共有する', () => {
    const graph = readRepoFile('src/components/NodeGraphView.tsx');
    const timeline = readRepoFile('src/components/TimelinePersonOrgView.tsx');

    expect(graph).toContain('computeRoutedGraphEdges');
    expect(graph).toContain('filterCanvasNodesAndEdges');
    expect(graph).toContain('exportFilteredGraphMermaid');
    expect(graph).toContain('projectTimelinePerspectiveViewModel');
    expect(graph).toContain('projectActorRelationPerspectiveViewModel');
    expect(graph).toContain('projectClaimsMatrixPerspectiveViewModel');
    expect(graph).toContain('normalizeLegacyActorEdgesToAttributes');
    expect(timeline).toContain('projectTimelinePerspectiveViewModel');
    expect(timeline).toContain('projectActorRelationPerspectiveViewModel');
  });

  it('NG-5: ModelessWindowContext / Host / Forms が 4 配置切替（D-33）と modelessWindow(40) 最小化ドックバーを結線している', () => {
    const ctx = readRepoFile('src/components/modeless/ModelessWindowContext.tsx');
    const host = readRepoFile('src/components/modeless/ModelessWindowHost.tsx');
    const forms = readRepoFile('src/components/modeless/ModelessWindowForms.tsx');

    expect(ctx).toContain('setModelessWindowPlacement');
    expect(ctx).toContain('resizeDockedModelessWindow');
    expect(ctx).toContain('computeMaximizedModelessBounds');
    expect(host).toContain('UnifiedModelessWindowFrame');
    expect(host).not.toContain('WORKSPACE_LAYER_Z_INDEX.floatingHud');
    expect(forms).toContain('EntityFullEditorForm');
    expect(forms).toContain('GraphEdgeEditorForm');
  });

  it('NG-6a: buildCaseReadSnapshot が listEdges・involvedActorIds・全11種詳細・論理削除除外を提供する', () => {
    const caseRec = makeRichCase();
    const snap = buildCaseReadSnapshot(caseRec);

    expect(typeof snap.listEdges).toBe('function');
    const edges = snap.listEdges?.({});
    expect(edges).toHaveLength(1);
    expect(edges?.[0]).toMatchObject({
      id: 'edge_1',
      sourceId: 'n_ctx_1',
      targetId: 'n_evt_1',
      type: 'causes',
      direction: 'directed',
    });

    const nodes = snap.listNodes();
    const evtNode = nodes.find((n) => n.refId === 'EVT-20260401-0001');
    expect(evtNode?.involvedActorIds).toEqual(['ACT-001']);

    expect(snap.getNodeDetail('CTX-001')).toMatchObject({
      context: { title: '築35年の木造賃貸物件', category: 'property-condition' },
    });
    expect(snap.getNodeDetail('MSG-20260402-0001')).toMatchObject({
      message: { sourceChannel: 'line', senderRaw: '山田太郎' },
    });
    expect(snap.getNodeDetail('DDL-20260415-0001')).toMatchObject({
      deadline: { title: '修繕回答期限', category: 'notice-response' },
    });
    expect(snap.getNodeDetail('AGR-001')).toMatchObject({
      agreement: { title: '賃貸借契約', amountYen: 80000 },
    });
    expect(snap.getNodeDetail('TX-20260401-0001')).toMatchObject({
      transaction: { amountYen: 80000, memo: '4月分家賃' },
    });

    const searchHits = snap.searchCase('論理削除済み');
    expect(searchHits).toHaveLength(0);
    const ctxHits = snap.searchCase('防水塗装');
    expect(ctxHits.some((h) => h.refId === 'CTX-001')).toBe(true);
  });

  it('NG-6b: applyProposalToCaseRecord が CTX- 作成/Undo・無日付 EVT-UNDATED-0001（当日日付混入禁止）・ClaimSide neutral を正しく処理する', () => {
    const base = makeRichCase();
    const nowIso = '2026-12-24T12:00:00.000Z';

    // 1. context (CTX-) creation + undo
    const ctxProposal: AiWriteProposal = {
      proposalId: 'prop_ctx_1',
      toolName: 'propose_create_node',
      safetyTier: 'standard-graph',
      summary: '背景事情を追加',
      payload: {
        kind: 'create-node',
        nodeKind: 'context',
        title: '近隣工事による振動環境',
        description: '隣地で半年間の解体工事が継続中',
        contextCategory: 'property-condition',
        periodNote: '2026年1月〜現在',
        involvedActorIds: ['ACT-001'],
      },
    };
    const appliedCtx = applyProposalToCaseRecord(base, ctxProposal, nowIso, 'seq1');
    expect(appliedCtx.ok).toBe(true);
    if (!appliedCtx.ok) return;
    const createdCtx = (appliedCtx.value.nextCase.contexts ?? []).find(
      (c) => c.title === '近隣工事による振動環境',
    );
    expect(createdCtx?.id).toBe('CTX-002');
    expect(createdCtx?.involvedActorIds).toEqual(['ACT-001']);
    const undoneCtx = undoProposalOnCaseRecord(appliedCtx.value.nextCase, appliedCtx.value.undoRef);
    expect((undoneCtx.contexts ?? []).some((c) => c.id === 'CTX-002')).toBe(false);

    // 2. undated fact MUST use EVT-UNDATED-0001 (never system date 20261224)
    const undatedProposal: AiWriteProposal = {
      proposalId: 'prop_evt_undated',
      toolName: 'propose_create_node',
      safetyTier: 'standard-graph',
      summary: '時期不明の出来事を追加',
      payload: {
        kind: 'create-node',
        nodeKind: 'fact',
        title: '口頭での修繕約束',
        description: '具体的な時期は未確認だが大家が修理すると発言',
        involvedActorIds: ['ACT-001'],
      },
    };
    const appliedUndated = applyProposalToCaseRecord(base, undatedProposal, nowIso, 'seq2');
    expect(appliedUndated.ok).toBe(true);
    if (!appliedUndated.ok) return;
    const createdEvt = appliedUndated.value.nextCase.timelineEvents.find(
      (e) => e.title === '口頭での修繕約束',
    );
    expect(createdEvt?.id).toBe('EVT-UNDATED-0001');
    expect(createdEvt?.id).not.toContain('20261224');
    expect(createdEvt?.involvedActorIds).toEqual(['ACT-001']);

    // 3. ClaimSide 'neutral'
    const neutralClaimProposal: AiWriteProposal = {
      proposalId: 'prop_clm_neutral',
      toolName: 'propose_create_node',
      safetyTier: 'standard-graph',
      summary: '中立争点を追加',
      payload: {
        kind: 'create-node',
        nodeKind: 'claim',
        title: '修繕費用負担区分の解釈',
        description: '特約条項の有効性が争点',
        claimSide: 'neutral',
      },
    };
    const appliedNeutral = applyProposalToCaseRecord(base, neutralClaimProposal, nowIso, 'seq3');
    expect(appliedNeutral.ok).toBe(true);
    if (!appliedNeutral.ok) return;
    const neutralNode = appliedNeutral.value.nextCase.graphNodes.find(
      (n) => n.label === '修繕費用負担区分の解釈',
    );
    expect(neutralNode?.stance).toBe('neutral');
  });

  it('NG-6c: resolveAiConsultantTurnInSession が verifiedLawContexts をセッションへ永続化し、ストア型が v1.9 操作を公開している', () => {
    const base = makeRichCase();
    const withPending = appendPendingUserMessageToSession(
      base,
      'msg_u_1',
      '民法606条を調べて',
      '2026-12-24T00:00:00.000Z',
    );
    const resolved = resolveAiConsultantTurnInSession(
      withPending,
      'msg_u_1',
      {
        ok: true,
        assistantMessage: {
          id: 'msg_a_1',
          role: 'assistant',
          content: '民法606条を確認しました。',
          createdAtIso: '2026-12-24T00:00:05.000Z',
          deliveryStatus: 'sent',
        },
        verifiedLawContexts: [
          {
            lawId: '129AC0000000089',
            lawNum: '明治二十九年法律第八十九号',
            lawTitle: '民法',
            articleNum: '606',
            excerpt: '賃貸人は、賃貸物の使用及び収益に必要な修繕をする義務を負う。',
          },
        ],
      },
      '2026-12-24T00:00:05.000Z',
    );
    const activeSession = resolved.aiConsultantSessions?.find(
      (s) => s.sessionId === resolved.activeAiConsultantSessionId,
    );
    expect(activeSession?.verifiedLawContexts).toHaveLength(1);
    expect(activeSession?.verifiedLawContexts?.[0]?.lawId).toBe('129AC0000000089');

    const aiSliceSrc = readRepoFile('src/store/slices/useAiLegalSlice.ts');
    expect(aiSliceSrc).toContain('verifiedLawContexts: activeSession.verifiedLawContexts');

    const storeTypesSrc = readRepoFile('src/store/slices/vaultStoreTypes.ts');
    for (const method of [
      'upsertContext',
      'updateFactGraphEdge',
      'updateMessageMetadata',
      'normalizeLegacyActorEdgesToAttributes',
      'listEgovCacheEntries',
      'deleteEgovCacheEntry',
      'clearEgovCache',
    ]) {
      expect(storeTypesSrc, `VaultContextValue must expose ${method}`).toContain(method);
    }
  });

  it('NG-6d: D-23 exhibitNumberingAndBriefEngine が contexts（前提事実・背景事情）を答弁書ドラフトおよびプレゼン資料へ出力する', () => {
    const contexts = [
      {
        contextId: 'CTX-001',
        title: '築35年の木造賃貸物件',
        description: '屋根の防水塗装が15年間未実施',
        periodNote: '入居前〜現在',
      },
    ];
    const draft = exhibitNumberingAndBriefEngine.buildDefendantAnswerDraft({
      caseTitle: '賃貸修繕トラブル',
      displayMode: 'real-name',
      claims: [],
      contexts,
    });
    expect(draft.ok).toBe(true);
    if (draft.ok) {
      expect(draft.value.markdown).toContain('前提事実・背景事情');
      expect(draft.value.markdown).toContain('CTX-001');
      expect(draft.value.markdown).toContain('築35年の木造賃貸物件');
    }

    const deck = exhibitNumberingAndBriefEngine.buildPresentationDeckModel({
      position: 'plaintiff',
      displayMode: 'real-name',
      caseTitle: '賃貸修繕トラブル',
      exhibits: [],
      timelineSummaryLines: ['2026-04-01: 雨漏り発生'],
      contexts,
    });
    expect(deck.ok).toBe(true);
    if (deck.ok) {
      const ctxSlide = deck.value.slides.find((s) => s.title.includes('前提事実'));
      expect(ctxSlide).toBeDefined();
      expect(ctxSlide?.bullets.join('\n')).toContain('築35年の木造賃貸物件');
    }
  });

  it('NG-7: AiAndLawView と LibrarySettingsGuideView が旧 defaultB02IndexedDbVaultStore.*PublicLawCache を直呼び出しせずストア経由＋U-10 で描画する', () => {
    const aiLaw = readRepoFile('src/components/AiAndLawView.tsx');
    const settings = readRepoFile('src/components/LibrarySettingsGuideView.tsx');

    expect(aiLaw).not.toContain('defaultB02IndexedDbVaultStore');
    expect(settings).not.toContain('defaultB02IndexedDbVaultStore');
    expect(aiLaw).toContain('EgovCachedLawsPanel');
    expect(settings).toContain('EgovCachedLawsPanel');
  });

  it('NG-8: src/components/** に手書き <option value="..."> および暗黙現在時刻 Date.now()/new Date() が 0 件である', () => {
    const files = collectTsxFiles('src/components');
    const handwrittenOptions: string[] = [];
    const implicitTimes: string[] = [];

    for (const rel of files) {
      const src = readRepoFile(rel);
      const lines = src.split('\n');
      lines.forEach((line, idx) => {
        if (/<option\s+[^>]*value=["'][^"']+["']/.test(line)) {
          handwrittenOptions.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
        if (/\bDate\.now\(\)|\bnew\s+Date\(\s*\)/.test(line)) {
          implicitTimes.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    expect(
      handwrittenOptions,
      `Handwritten <option> found:\n${handwrittenOptions.slice(0, 10).join('\n')}`,
    ).toEqual([]);
    expect(
      implicitTimes,
      `Implicit Date.now()/new Date() found:\n${implicitTimes.slice(0, 10).join('\n')}`,
    ).toEqual([]);
  });

  it('NG-9: 公式操作ヘルプ KB と利用者文書（README.md / docs/USER_GUIDE.md）が v1.9 新機能を反映し内部 ID 露出ゼロである', () => {
    const kbText = SHOKOBAN_HELP_TOPICS.map(
      (t) => `${t.title}\n${t.summary}\n${t.steps.join('\n')}`,
    ).join('\n');
    expect(kbText).toContain('背景・前提事情');
    expect(kbText).toContain('関与者');
    expect(kbText).toContain('複数本');
    expect(kbText).toContain('キャッシュ');
    expect(kbText).toContain('ドッキング');
    expect(kbText).not.toMatch(/\b(REQ-\d+|D-\d+|B-\d+|O-\d+|U-\d+|Phase \d+|SSOT)\b/);

    const readme = readRepoFile('README.md');
    const userGuide = readRepoFile('docs/USER_GUIDE.md');
    expect(readme).toContain('CTX-');
    expect(userGuide).toContain('背景・前提事情');
    expect(userGuide).toContain('グローバル');
  });
});
