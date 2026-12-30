/**
 * v1.9 エンドツーエンド結合ジャーニーテスト（Phase 5 Red）
 * 対象ケース: E2E-V19-01 〜 E2E-V19-03（REQ-143〜REQ-154）
 */
import { describe, expect, it } from 'vitest';
import { createB08ByoAiClient } from '../../adapters/ai/b08ByoAiClient';
import { createB07EgovLawApiClient } from '../../adapters/egov/b07EgovLawApiClient';
import { createB02IndexedDbVaultStore } from '../../adapters/storage/b02IndexedDbVaultStore';
import type {
  IndexedDbBackendPort,
  IndexedDbStoreNamespace,
} from '../../adapters/storage/indexedDbVaultStore.contract';
import { aiConsultantToolEngine } from '../../domain/ai/aiConsultantToolEngine';
import type { CsprngPort } from '../../domain/common/contracts';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import { createWorkspaceFlowAndWindowPolicy } from '../../domain/config/workspaceFlowAndWindowPolicy';
import { WORKSPACE_LAYER_Z_INDEX } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { cascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher';
import { KEY_WRAP_BLOCK_SIZE_BYTES } from '../../domain/crypto/cascadeAeadCipher.contract';
import { markdownCanvasDiffEngine } from '../../domain/document/markdownCanvasDiffEngine';
import { factEvidenceGraphEngine } from '../../domain/graph/factEvidenceGraphEngine';
import { createNodeMultiPerspectiveLayoutEngine } from '../../domain/graph/nodeMultiPerspectiveLayoutEngine';
import { unifiedIdAndBacklinkEngine } from '../../domain/identity/unifiedIdAndBacklinkEngine';
import { disputeProcedureGuideEngine } from '../../domain/legal/disputeProcedureGuideEngine';
import { egovLawParser } from '../../domain/legal/egovLawParser';
import { liveLeakGuardPolicy } from '../../domain/privacy/liveLeakGuardPolicy';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import { relayUrlSecurityPolicy } from '../../domain/security/relayUrlSecurityPolicy';
import { createAiAndLegalGuidanceOrchestrator } from '../../orchestrators/aiAndLegalGuidanceOrchestrator';
import { createWorkspaceUiFeedbackOrchestrator } from '../../orchestrators/workspaceUiFeedbackOrchestrator';

function createDeterministicRng(): CsprngPort {
  let seed = 0x51a7c3;
  return {
    randomBytes(length: number): Uint8Array {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        out[i] = seed & 0xff;
      }
      return out;
    },
  };
}

function createInMemoryIdbBackend(): IndexedDbBackendPort {
  const stores: Record<IndexedDbStoreNamespace, Map<string, unknown>> = {
    encrypted_chunks: new Map(),
    encrypted_blobs: new Map(),
    public_law_cache: new Map(),
  };
  return {
    async put(store, key, value) {
      stores[store].set(key, value);
    },
    async get<T>(store: IndexedDbStoreNamespace, key: string): Promise<T | null> {
      return (stores[store].get(key) as T | undefined) ?? null;
    },
    async listKeys(store) {
      return [...stores[store].keys()];
    },
    async delete(store, key) {
      stores[store].delete(key);
    },
    async clearStore(store) {
      stores[store].clear();
    },
    async clearAllStores() {
      stores.encrypted_chunks.clear();
      stores.encrypted_blobs.clear();
      stores.public_law_cache.clear();
    },
    async estimateQuota() {
      return { usageBytes: 0, quotaBytes: 100_000_000 };
    },
  };
}

describe('v1.9 E2E ユーザージャーニー結合検証 (REQ-143〜REQ-154)', () => {
  it('E2E-V19-01: 実 D-01（KEY_WRAP_BLOCK_SIZE_BYTES=256）での鍵ラップ往復・正規21類型・CTX-001/EVT-UNDATED-0001採番が一気通貫成功する', () => {
    const rng = createDeterministicRng();
    const masterKey = rng.randomBytes(32);
    const caseKey = rng.randomBytes(32);
    const aad = {
      tenantUid: 'owner-1',
      scope: 'case' as const,
      caseId: 'case-lease-01',
      recordType: 'case-key',
      recordId: 'case-lease-01',
      keyVersion: 1,
    };

    expect(KEY_WRAP_BLOCK_SIZE_BYTES).toBe(256);
    const enc = cascadeAeadCipher.encryptCascade(caseKey, masterKey, aad, rng, {
      blockSize: KEY_WRAP_BLOCK_SIZE_BYTES,
    });
    expect(enc.ok).toBe(true);
    if (!enc.ok) return;
    expect(enc.value.blockSize).toBe(256);

    const dec = cascadeAeadCipher.decryptCascade(enc.value, masterKey, aad);
    expect(dec.ok).toBe(true);
    if (!dec.ok) return;
    expect(dec.value).toEqual(caseKey);

    const types = disputeProcedureGuideEngine.listCanonicalDisputeTypes();
    expect(types).toHaveLength(21);
    expect(disputeProcedureGuideEngine.normalizeDisputeTypeKey('real-estate-lease')).toBe(
      'real-estate-lease-management',
    );

    const ctxId = unifiedIdAndBacklinkEngine.allocateNextId('context', []);
    expect(ctxId).toEqual({ ok: true, value: 'CTX-001' });

    const undatedId = unifiedIdAndBacklinkEngine.allocateNextId('event', []);
    expect(undatedId).toEqual({ ok: true, value: 'EVT-UNDATED-0001' });
  });

  it('E2E-V19-02: 案A人物属性化＋複数平行/双方向エッジ＋非ノード3視点（客観5種厳密判定）が一貫動作する', () => {
    const layout = createNodeMultiPerspectiveLayoutEngine();
    const policy = createWorkspaceFlowAndWindowPolicy();

    const nodes = [
      { id: 'n-ev', entityKind: 'evidence' as const, label: '賃貸借契約書', verificationFlags: [] },
      { id: 'n-clm1', entityKind: 'claim' as const, label: '修繕義務違反', verificationFlags: [] },
      { id: 'n-clm2', entityKind: 'claim' as const, label: '結露との反論', verificationFlags: [] },
      { id: 'n-ctx', entityKind: 'context' as const, label: '築30年物件', verificationFlags: [] },
      { id: 'n-act1', entityKind: 'actor' as const, label: '管理会社本社', verificationFlags: [] },
      { id: 'n-act2', entityKind: 'actor' as const, label: '修繕担当課', verificationFlags: [] },
    ];

    const add1 = factEvidenceGraphEngine.validateAndAddEdge(nodes, [], {
      edgeId: 'e1',
      fromId: 'n-ev',
      toId: 'n-clm1',
      kind: 'supports',
      label: '契約書第8条',
      direction: 'directed',
    });
    expect(add1.ok).toBe(true);
    if (!add1.ok) return;

    const add2 = factEvidenceGraphEngine.validateAndAddEdge(nodes, add1.value, {
      edgeId: 'e2',
      fromId: 'n-ev',
      toId: 'n-clm1',
      kind: 'supports',
      label: '特約条項',
      direction: 'bidirectional',
    });
    expect(add2.ok).toBe(true);
    if (!add2.ok) return;

    const addActAct = factEvidenceGraphEngine.validateAndAddEdge(nodes, add2.value, {
      edgeId: 'e-org',
      fromId: 'n-act1',
      toId: 'n-act2',
      kind: 'hierarchy',
      label: '所属部署',
    });
    expect(addActAct.ok).toBe(true);
    if (!addActAct.ok) return;

    const addActCtx = factEvidenceGraphEngine.validateAndAddEdge(nodes, addActAct.value, {
      edgeId: 'e-act-ctx',
      fromId: 'n-act1',
      toId: 'n-ctx',
      kind: 'involves',
      label: '管理担当',
    });
    expect(addActCtx.ok).toBe(true);
    if (!addActCtx.ok) return;

    // 案A正規化: ACT↔ACT は残し、ACT↔CTX は projectedActorIdsByNodeId へ移す
    const norm = factEvidenceGraphEngine.projectAndNormalizeLegacyActorEdges(
      nodes,
      addActCtx.value,
    );
    expect(norm.ok).toBe(true);
    if (!norm.ok) return;
    expect(norm.value.projectedActorIdsByNodeId['n-ctx']).toContain('n-act1');
    expect(norm.value.remainingEdgesAfterNormalization.some((e) => e.edgeId === 'e-org')).toBe(
      true,
    );

    // 非ノード3視点: context のみ紐付く主張は hasObjectiveBacking === false
    const claimsVm = layout.projectClaimsMatrixPerspectiveViewModel({
      claims: [
        {
          claimId: 'CLM-001',
          nodeId: 'n-clm1',
          side: 'self-claim',
          title: '修繕義務違反',
          statement: '貸主負担',
          admissionStatus: 'pending',
          linkedRefs: ['E-001'],
          actorIds: ['n-act1'],
        },
        {
          claimId: 'CLM-002',
          nodeId: 'n-clm2',
          side: 'opponent-allegation',
          title: '結露との反論',
          statement: '換気不足',
          admissionStatus: 'denied',
          linkedRefs: ['CTX-001'],
          actorIds: ['n-act1'],
        },
      ],
      nodes: [
        {
          id: 'n-ev',
          refId: 'E-001',
          kind: 'evidence',
          label: '賃貸借契約書',
          freeX: 0,
          freeY: 0,
          canonicalDateYmd: '2025-04-01',
          actorIds: [],
        },
        {
          id: 'n-ctx',
          refId: 'CTX-001',
          kind: 'context',
          label: '築30年物件',
          freeX: 0,
          freeY: 0,
          canonicalDateYmd: null,
          actorIds: [],
        },
      ],
      edges: [
        { id: 'c1', fromId: 'n-clm1', toId: 'n-clm2', kind: 'contradicts', label: '責任帰属' },
      ],
    });
    expect(claimsVm.ok).toBe(true);
    if (!claimsVm.ok) return;
    expect(claimsVm.value.selfClaims[0]?.hasObjectiveBacking).toBe(true);
    expect(claimsVm.value.opponentClaims[0]?.hasObjectiveBacking).toBe(false);
    expect(claimsVm.value.unbackedClaimIds).toContain('CLM-002');

    // v2.5 厳密3層9段階 Z-Index 単調性と showNodeInspector: false
    expect(WORKSPACE_LAYER_Z_INDEX.canvasBackLayer).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundSidebar,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.foregroundSidebar).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundModal,
    );
    const vis = policy.resolveCanvasSurfaceVisibility({
      selectedNodeId: 'n-clm1',
      activeDrawer: 'none',
    });
    expect(vis.ok).toBe(true);
    if (vis.ok) expect(vis.value.showNodeInspector).toBe(false);
  });

  it('E2E-V19-03: AI 2連ターン（法令検索→最終統合ターン→次ターン LAW ノード作成＋グローバル e-Gov キャッシュ共有）', async () => {
    const backend = createInMemoryIdbBackend();
    const idb = createB02IndexedDbVaultStore({ backend });
    const egovHttpCalls: string[] = [];

    const egovClient = createB07EgovLawApiClient({
      fetchFn: async (input) => {
        const url = String(input);
        egovHttpCalls.push(url);
        if (url.includes('laws?law_title')) {
          return new Response(
            JSON.stringify({
              laws: [
                {
                  law_info: { law_id: '129AC0000000089', law_num: '明治二十九年法律第八十九号' },
                  revision_info: { law_title: '民法' },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            law_info: { law_id: '129AC0000000089', law_num: '明治二十九年法律第八十九号' },
            revision_info: { law_title: '民法' },
            law_full_text: {
              tag: 'Law',
              children: [
                {
                  tag: 'LawBody',
                  children: [
                    {
                      tag: 'MainProvision',
                      children: [
                        {
                          tag: 'Article',
                          attr: { Num: '606' },
                          children: [
                            { tag: 'ArticleTitle', children: ['第六百六条'] },
                            {
                              tag: 'Paragraph',
                              attr: { Num: '1' },
                              children: [
                                {
                                  tag: 'ParagraphSentence',
                                  children: [
                                    '賃貸人は、賃貸物の使用及び収益に必要な修繕をする義務を負う。',
                                  ],
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });

    let aiCallCount = 0;
    const aiClient = createB08ByoAiClient({
      fetchFn: async (_input, init) => {
        aiCallCount += 1;
        const body = JSON.parse(String(init?.body ?? '{}')) as { tools?: unknown[] };
        if (aiCallCount === 1) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  finish_reason: 'tool_calls',
                  message: {
                    content: null,
                    tool_calls: [
                      {
                        id: 'call_1',
                        type: 'function',
                        function: {
                          name: 'egov_search_laws_by_title',
                          arguments: JSON.stringify({ keyword: '民法', limit: 5 }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (aiCallCount === 2) {
          // ツール完走後に本文空・reasoning_contentのみを返すOpenAI互換モデルを再現 → 最終統合ターンが呼ばれる
          return new Response(
            JSON.stringify({
              choices: [
                {
                  finish_reason: 'stop',
                  message: {
                    content: '',
                    reasoning_content: '民法606条の検索結果を確認しました。回答を統合します。',
                  },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (aiCallCount === 3) {
          // 最終統合ターンは tools なしで呼ばれる
          expect(body.tools).toBeUndefined();
          return new Response(
            JSON.stringify({
              choices: [
                {
                  finish_reason: 'stop',
                  message: { content: '民法606条により賃貸人には修繕義務があります。' },
                },
              ],
            }),
            { status: 200 },
          );
        }
        // ターン2: 前ターンの verifiedLawContexts を使って LAW ノード作成を提案
        return new Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  content: '民法606条を法令ノードとして追加提案します。',
                  tool_calls: [
                    {
                      id: 'call_2',
                      type: 'function',
                      function: {
                        name: 'propose_create_node',
                        arguments: JSON.stringify({
                          nodeKind: 'law',
                          title: '民法606条（賃貸人の修繕義務）',
                          lawId: '129AC0000000089',
                          lawNum: '明治二十九年法律第八十九号',
                          lawTitle: '民法',
                          lawOfficialAttribution: '出典：e-Gov法令検索（デジタル庁）',
                          lawArticleNum: '606',
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      },
    });

    const uiFeedback = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });
    const orch = createAiAndLegalGuidanceOrchestrator({
      canvasDiffEngine: markdownCanvasDiffEngine,
      pseudonymEngine: pseudonymMappingEngine,
      egovLawParser,
      disputeGuide: disputeProcedureGuideEngine,
      relaySecurity: relayUrlSecurityPolicy,
      aiConsultantToolEngine,
      indexedDbStore: idb,
      egovApiClient: egovClient,
      byoAiClient: aiClient,
      uiFeedback,
      context: {
        isVaultUnlocked: () => true,
        getCaseSnapshot: (caseId) => ({
          caseId,
          disputeType: 'real-estate-lease-management',
          existingEvidenceCategories: [],
          existingEntityIds: new Set(),
          pseudonymRules: [],
          documentsById: {},
        }),
        getAiProfile: () => ({
          profileId: 'local-1',
          transport: 'browser-direct-local',
          provider: 'openai-compatible',
          endpointUrl: 'http://127.0.0.1:11434/v1',
          model: 'qwen-test',
        }),
        isExternalAiSendApproved: () => true,
        isOnline: () => true,
      },
      clock: { nowIso: () => '2026-12-24T00:00:00.000Z', nowEpochMs: () => 1766534400000 },
    });

    const turn1 = await orch.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '大家の修繕義務について法令を調べてください',
      caseReadSnapshot: {
        caseTitle: '修繕相談',
        disputeTypeLabel: '不動産賃貸借・管理・修繕トラブル',
        summaryJson: {},
        listNodes: () => [],
        listEdges: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(),
      },
    });
    expect(turn1.ok).toBe(true);
    if (!turn1.ok) return;
    expect(turn1.value.assistantText).toContain('民法606条');
    expect(turn1.value.verifiedLawContexts?.length).toBeGreaterThan(0);

    // 別事案からの手動検索もグローバルキャッシュ命中しHTTP呼び出しが増えない
    const callsBefore = egovHttpCalls.length;
    const cachedSearch = await orch.searchEgovLaws('　民法　', { limit: 5 });
    expect(cachedSearch.ok).toBe(true);
    expect(egovHttpCalls.length).toBe(callsBefore);

    const turn2 = await orch.runAiConsultantTurn({
      caseId: 'case-1',
      userMessage: '関連する法令のノードを作成してください',
      conversationHistory: turn1.value.updatedHistory,
      verifiedLawContexts: turn1.value.verifiedLawContexts,
      caseReadSnapshot: {
        caseTitle: '修繕相談',
        disputeTypeLabel: '不動産賃貸借・管理・修繕トラブル',
        summaryJson: {},
        listNodes: () => [],
        listEdges: () => [],
        getNodeDetail: () => null,
        searchCase: () => [],
        existingNodeIds: new Set(),
      },
    });
    expect(turn2.ok).toBe(true);
    if (!turn2.ok) return;
    expect(turn2.value.pendingProposals.some((p) => p.payload.kind === 'create-law-node')).toBe(
      true,
    );
  });
});
