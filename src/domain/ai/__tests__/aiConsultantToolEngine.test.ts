/**
 * Phase 5 (Red) テスト: D-35 AiConsultantToolEngine
 * SSOT: docs/interfaces/D35-ai-consultant-tool-engine.md
 * テスト設計: docs/TEST_DESIGN.md §26.1.2 (D35-C01..C07, D35-F01..F04)
 */
import { describe, expect, it } from 'vitest';
import { CANONICAL_DISPUTE_TYPE_CATALOG } from '../../legal/disputeProcedureGuideEngine.contract';
import { aiConsultantToolEngine } from '../aiConsultantToolEngine';
import {
  AI_CASE_LIST_NODES_LIMIT_BOUNDS,
  AI_CASE_SEARCH_LIMIT_BOUNDS,
  AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT,
  type AiProviderWireKind,
  type AiToolCallMode,
  type AiWriteProposal,
} from '../aiConsultantToolEngine.contract';

describe('D-35: AiConsultantToolEngine (v1.2 Phase 5 Red)', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D35-C01 / D35-C08 / D35-C18: listToolDefinitions は読取15種＋書込提案10種＝25種を返し不可逆削除・禁止領域ツールを含まず、3種ヒアリングプリセットを返す', () => {
      // Act
      const tools = aiConsultantToolEngine.listToolDefinitions();
      const presets = aiConsultantToolEngine.listHearingPresets();

      // Assert
      expect(tools).toHaveLength(27);
      const readTools = tools.filter((t) => t.accessKind === 'read');
      const writeTools = tools.filter((t) => t.accessKind === 'write-proposal');
      expect(readTools).toHaveLength(16);
      expect(writeTools).toHaveLength(11);
      expect(readTools.map((t) => t.name).sort()).toEqual(
        [
          'case_get_summary',
          'case_list_nodes',
          'case_list_edges',
          'case_get_node_detail',
          'case_search',
          'case_get_submission_and_settings',
          'court_search_presets',
          'egov_search_laws_by_title',
          'egov_search_law_keyword',
          'egov_get_law_articles',
          'egov_get_law_revisions',
          'chat_list_sessions',
          'chat_search_logs',
          'chat_get_session_messages',
          'app_search_help',
          'app_get_help_topic',
        ].sort(),
      );
      expect(writeTools.map((t) => t.name).sort()).toEqual(
        [
          'propose_create_node',
          'propose_update_node',
          'propose_connect_edge',
          'propose_update_edge',
          'propose_update_case_meta',
          'propose_select_court',
          'propose_draft_certified_mail',
          'propose_upsert_pseudonym_rule',
          'propose_update_evidence_presentation_meta',
          'propose_soft_delete_node',
          'propose_disconnect_edge',
        ].sort(),
      );
      expect(
        tools.some((t) => /(permanent|purge|shred|wipe|destroy|overwrite)/i.test(t.name)),
      ).toBe(false);

      expect(presets.map((p) => p.id)).toEqual([
        'initial-hearing',
        'missing-evidence-audit',
        'deep-dive-selected-node',
      ]);
      for (const preset of presets) {
        expect(preset.label.trim().length).toBeGreaterThan(0);
        expect(preset.starterUserMessage.trim().length).toBeGreaterThan(0);
        expect(preset.promptDirective.trim().length).toBeGreaterThan(0);
      }
    });

    it('[Confirmation] D35-C02: normalizeOpenAiEndpointUrl は末尾パス除去とローカル /v1 漏れ検出を決定論実行する', () => {
      // Act
      const ollamaBare =
        aiConsultantToolEngine.normalizeOpenAiEndpointUrl('http://localhost:11434/');
      const lmStudioBare =
        aiConsultantToolEngine.normalizeOpenAiEndpointUrl('http://127.0.0.1:1234');
      const withChatSuffix = aiConsultantToolEngine.normalizeOpenAiEndpointUrl(
        'http://localhost:8080/v1/chat/completions///',
      );
      const withModelsSuffix = aiConsultantToolEngine.normalizeOpenAiEndpointUrl(
        'https://api.openai.com/v1/models',
      );

      // Assert
      expect(ollamaBare.ok).toBe(true);
      if (ollamaBare.ok) {
        expect(ollamaBare.value.normalizedBaseUrl).toBe('http://localhost:11434');
        expect(ollamaBare.value.modelsUrl).toBe('http://localhost:11434/models');
        expect(ollamaBare.value.chatCompletionsUrl).toBe('http://localhost:11434/chat/completions');
        expect(ollamaBare.value.missingV1Likely).toBe(true);
        expect(ollamaBare.value.suggestedV1BaseUrl).toBe('http://localhost:11434/v1');
      }

      expect(lmStudioBare.ok).toBe(true);
      if (lmStudioBare.ok) {
        expect(lmStudioBare.value.missingV1Likely).toBe(true);
        expect(lmStudioBare.value.suggestedV1BaseUrl).toBe('http://127.0.0.1:1234/v1');
      }

      expect(withChatSuffix.ok).toBe(true);
      if (withChatSuffix.ok) {
        expect(withChatSuffix.value.normalizedBaseUrl).toBe('http://localhost:8080/v1');
        expect(withChatSuffix.value.modelsUrl).toBe('http://localhost:8080/v1/models');
        expect(withChatSuffix.value.chatCompletionsUrl).toBe(
          'http://localhost:8080/v1/chat/completions',
        );
        expect(withChatSuffix.value.missingV1Likely).toBe(false);
      }

      expect(withModelsSuffix.ok).toBe(true);
      if (withModelsSuffix.ok) {
        expect(withModelsSuffix.value.normalizedBaseUrl).toBe('https://api.openai.com/v1');
        expect(withModelsSuffix.value.missingV1Likely).toBe(false);
      }
    });

    it('[Confirmation] D35-C03: diagnoseConnectionFailure は全8原因を決定論分類し具体的日本語対処手順を返す', () => {
      // Act
      const mixedContent = aiConsultantToolEngine.diagnoseConnectionFailure({
        endpointUrl: 'http://192.168.1.50:11434/v1',
        isLocalEndpoint: true,
        currentPageProtocol: 'https:',
        networkError: true,
      });
      const timeout = aiConsultantToolEngine.diagnoseConnectionFailure({
        endpointUrl: 'http://localhost:11434/v1',
        isLocalEndpoint: true,
        timedOut: true,
      });
      const authFailed = aiConsultantToolEngine.diagnoseConnectionFailure({
        endpointUrl: 'https://api.openai.com/v1',
        isLocalEndpoint: false,
        httpStatus: 401,
      });
      const missingV1 = aiConsultantToolEngine.diagnoseConnectionFailure({
        endpointUrl: 'http://localhost:11434',
        isLocalEndpoint: true,
        httpStatus: 404,
        missingV1Likely: true,
        suggestedV1BaseUrl: 'http://localhost:11434/v1',
      });
      const modelNotFound = aiConsultantToolEngine.diagnoseConnectionFailure({
        endpointUrl: 'http://localhost:11434/v1',
        isLocalEndpoint: true,
        modelNotFoundInList: true,
      });
      const corsBlocked = aiConsultantToolEngine.diagnoseConnectionFailure({
        endpointUrl: 'http://localhost:11434/v1',
        isLocalEndpoint: true,
        currentPageProtocol: 'https:',
        networkError: true,
      });
      const invalidResp = aiConsultantToolEngine.diagnoseConnectionFailure({
        endpointUrl: 'http://localhost:11434/v1',
        isLocalEndpoint: true,
        invalidJson: true,
      });
      const unreachable = aiConsultantToolEngine.diagnoseConnectionFailure({
        endpointUrl: 'https://example.invalid/v1',
        isLocalEndpoint: false,
        networkError: true,
      });

      // Assert
      expect(mixedContent.cause).toBe('mixed-content-blocked');
      expect(timeout.cause).toBe('timeout');
      expect(authFailed.cause).toBe('auth-failed');
      expect(missingV1.cause).toBe('missing-v1-path');
      expect(missingV1.remediationSteps.join(' ')).toContain('/v1');
      expect(modelNotFound.cause).toBe('model-not-found');
      expect(corsBlocked.cause).toBe('cors-blocked');
      expect(corsBlocked.remediationSteps.join(' ')).toContain('OLLAMA_ORIGINS');
      expect(invalidResp.cause).toBe('invalid-response');
      expect(unreachable.cause).toBe('network-unreachable');
      for (const diag of [
        mixedContent,
        timeout,
        authFailed,
        missingV1,
        modelNotFound,
        corsBlocked,
        invalidResp,
        unreachable,
      ]) {
        expect(diag.remediationSteps.length).toBeGreaterThan(0);
      }
    });

    it('[Confirmation] D35-C04: buildConsultantSystemPrompt は弁護士法72条・e-Gov原本参照強制・原本E-改変禁止・JSONフォールバックプロトコルを含める', () => {
      // Act
      const res = aiConsultantToolEngine.buildConsultantSystemPrompt({
        caseTitle: '敷金返還請求事案',
        disputeTypeLabel: '敷金返還',
        toolMode: 'json-fallback',
        presetId: 'initial-hearing',
        selectedNodeSummary: 'ノード: 退去立会確認書',
        pseudonymizedSession: true,
      });

      // Assert
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value).toContain('72条');
      expect(res.value).toContain('e-Gov');
      expect(res.value).toContain('egov_search_law_keyword');
      expect(res.value).toContain('egov_get_law_articles');
      expect(res.value).toContain('egov_get_law_revisions');
      expect(res.value).toContain('E-');
      expect(res.value).toContain('tool_calls');
      expect(res.value).toContain('退去立会確認書');
      expect(res.value).toContain('敷金返還請求事案');
      for (const def of aiConsultantToolEngine.listToolDefinitions()) {
        expect(res.value).toContain(def.name);
      }
    });

    it('[Confirmation] D35-C05: parseFallbackToolCalls は JSON コードブロックから複数/単発ツール呼び出しを抽出し可視テキストを返す', () => {
      // Arrange
      const multi = [
        'まず条文を調べます。',
        '```json',
        JSON.stringify({
          tool_calls: [
            { name: 'case_get_summary', arguments: {} },
            { name: 'egov_search_law_keyword', arguments: { keyword: '敷金', limit: 5 } },
          ],
        }),
        '```',
      ].join('\n');
      const single =
        '```json\n{"tool_call":{"name":"case_search","arguments":{"query":"契約"}}}\n```';

      // Act
      const multiRes = aiConsultantToolEngine.parseFallbackToolCalls(multi);
      const singleRes = aiConsultantToolEngine.parseFallbackToolCalls(single);

      // Assert
      expect(multiRes.ok && singleRes.ok).toBe(true);
      if (multiRes.ok) {
        expect(multiRes.value.visibleText).toBe('まず条文を調べます。');
        expect(multiRes.value.toolCalls).toHaveLength(2);
        expect(multiRes.value.toolCalls[1]?.name).toBe('egov_search_law_keyword');
      }
      if (singleRes.ok) {
        expect(singleRes.value.visibleText).toBe('');
        expect(singleRes.value.toolCalls).toEqual([
          { name: 'case_search', arguments: { query: '契約' } },
        ]);
      }
    });

    it('[Confirmation] D35-C06: validateToolCallAndBuildProposal は全8読取ツールと書込4分岐(create-node/create-law-node/update-node/connect-edge)を検証変換する', () => {
      // Arrange
      const existingNodeIds = new Set(['node-1', 'node-2']);

      // Act & Assert read tools
      const readChecks = [
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'r1',
          toolName: 'case_get_summary',
          rawArguments: {},
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'r2',
          toolName: 'case_list_nodes',
          rawArguments: { nodeKind: 'fact' },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'r3',
          toolName: 'case_get_node_detail',
          rawArguments: { nodeOrRefId: 'EVT-001' },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'r4',
          toolName: 'case_search',
          rawArguments: { query: '敷金' },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'r5',
          toolName: 'egov_search_laws_by_title',
          rawArguments: { keyword: '民法' },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'r6',
          toolName: 'egov_search_law_keyword',
          rawArguments: { keyword: '敷金' },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'r7',
          toolName: 'egov_get_law_articles',
          rawArguments: { lawId: '129AC0000000089', articleNums: ['622_2'] },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'r8',
          toolName: 'egov_get_law_revisions',
          rawArguments: { lawId: '129AC0000000089' },
        }),
      ];
      for (const r of readChecks) {
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value.kind).toBe('read');
      }
      if (readChecks[4]?.ok && readChecks[4].value.kind === 'read') {
        expect(readChecks[4].value.args).toEqual({ keyword: '民法', limit: 8 });
      }
      if (readChecks[6]?.ok && readChecks[6].value.kind === 'read') {
        expect(readChecks[6].value.args).toEqual({
          lawId: '129AC0000000089',
          articleNums: ['622_2'],
          maxArticles: 5,
        });
      }

      // Act & Assert write proposals
      const createFact = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'w1',
        toolName: 'propose_create_node',
        rawArguments: {
          nodeKind: 'fact',
          title: '退去立会を実施',
          occurredAt: '2026-03-31',
          connectToNodeId: 'node-1',
          connectEdgeType: 'supports',
        },
        existingNodeIds,
      });
      const createLaw = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'w2',
        toolName: 'propose_create_node',
        rawArguments: {
          nodeKind: 'law',
          title: '民法622条の2（敷金）',
          lawId: '129AC0000000089',
          lawNum: '明治二十九年法律第八十九号',
          lawTitle: '民法',
          lawOfficialAttribution: '出典：e-Gov法令検索（デジタル庁）',
          lawArticleNum: '622_2',
        },
        existingNodeIds,
      });
      const updateNode = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'w3',
        toolName: 'propose_update_node',
        rawArguments: {
          targetNodeId: 'node-1',
          description: '追記説明',
          reason: 'ヒアリングで補足確認',
        },
        existingNodeIds,
      });
      const connectEdge = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'w4',
        toolName: 'propose_connect_edge',
        rawArguments: {
          fromNodeId: 'node-1',
          toNodeId: 'node-2',
          edgeType: 'legal-basis',
        },
        existingNodeIds,
      });

      expect(createFact.ok && createFact.value.kind === 'write-proposal').toBe(true);
      if (createFact.ok && createFact.value.kind === 'write-proposal') {
        expect(createFact.value.proposal.payload.kind).toBe('create-node');
      }
      expect(createLaw.ok && createLaw.value.kind === 'write-proposal').toBe(true);
      if (createLaw.ok && createLaw.value.kind === 'write-proposal') {
        expect(createLaw.value.proposal.payload.kind).toBe('create-law-node');
      }
      expect(updateNode.ok && updateNode.value.kind === 'write-proposal').toBe(true);
      if (updateNode.ok && updateNode.value.kind === 'write-proposal') {
        expect(updateNode.value.proposal.payload.kind).toBe('update-node');
      }
      expect(connectEdge.ok && connectEdge.value.kind === 'write-proposal').toBe(true);
      if (connectEdge.ok && connectEdge.value.kind === 'write-proposal') {
        expect(connectEdge.value.proposal.payload.kind).toBe('connect-edge');
      }
    });

    it('[Confirmation] D35-C07: computePanelWidth は範囲クランプ(340..680)と非有限フォールバック(400)を行う', () => {
      expect(aiConsultantToolEngine.computePanelWidth(400)).toBe(400);
      expect(aiConsultantToolEngine.computePanelWidth(500.6)).toBe(501);
      expect(aiConsultantToolEngine.computePanelWidth(200)).toBe(340);
      expect(aiConsultantToolEngine.computePanelWidth(900)).toBe(680);
      expect(aiConsultantToolEngine.computePanelWidth(Number.NaN)).toBe(400);
      expect(aiConsultantToolEngine.computePanelWidth(Number.POSITIVE_INFINITY)).toBe(400);
      expect(aiConsultantToolEngine.computePanelWidth(Number.NEGATIVE_INFINITY)).toBe(400);
    });
  });

  describe('[Falsification] 破壊的テスト・原本証跡改変遮断・出典必須化・境界値', () => {
    it.each(['', '   ', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://host/v1', 'not-a-url'])(
      '[Falsification #1/#3/#11] D35-F01: normalizeOpenAiEndpointUrl は不正URL (%s) を INVALID_INPUT で拒否する',
      (rawUrl) => {
        const res = aiConsultantToolEngine.normalizeOpenAiEndpointUrl(rawUrl);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      },
    );

    it('[Falsification #1] D35-F01b: buildConsultantSystemPrompt は空 caseTitle を INVALID_INPUT で拒否する', () => {
      const res = aiConsultantToolEngine.buildConsultantSystemPrompt({
        caseTitle: '   ',
        disputeTypeLabel: '敷金返還',
        toolMode: 'native-tools',
        pseudonymizedSession: true,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    });

    it.each([
      ['破損JSONブロック', '案内です\n```json\n{broken json}\n```'],
      ['非配列 tool_calls', '```json\n{"tool_calls":"bad"}\n```'],
      ['name 欠落要素', '```json\n{"tool_calls":[{"arguments":{}}]}\n```'],
      ['__proto__ 汚染JSON', '```json\n{"__proto__":{"polluted":true},"tool_calls":[]}\n```'],
      ['ツールブロックなし通常文', '事実を整理しましょう。'],
    ])(
      '[Falsification #1/#3/#11] D35-F02: parseFallbackToolCalls は異常入力 (%s) で例外を投げず toolCalls:[] へフォールバックする',
      (_label, text) => {
        const res = aiConsultantToolEngine.parseFallbackToolCalls(text);
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.value.toolCalls).toEqual([]);
        }
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      },
    );

    it('[Falsification #11] D35-F03: 原本証跡 (evidence / E- / node-e-) の作成・更新試行は INVARIANT_VIOLATION で拒否する', () => {
      const createEvidence = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'e1',
        toolName: 'propose_create_node',
        rawArguments: { nodeKind: 'evidence', title: '改ざん原本' },
      });
      const updateByRef = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'e2',
        toolName: 'propose_update_node',
        rawArguments: { targetRefId: 'E-001', title: '改ざん', reason: '上書き' },
      });
      const updateByLowerRef = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'e3',
        toolName: 'propose_update_node',
        rawArguments: { targetRefId: 'e-12', description: '改ざん', reason: '上書き' },
      });
      const updateByNodeId = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'e4',
        toolName: 'propose_update_node',
        rawArguments: { targetNodeId: 'node-e-001', title: '改ざん', reason: '上書き' },
      });

      for (const res of [createEvidence, updateByRef, updateByLowerRef, updateByNodeId]) {
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVARIANT_VIOLATION');
      }
    });

    it.each(['lawId', 'lawNum', 'lawTitle', 'lawOfficialAttribution'] as const)(
      '[Falsification #7] D35-F04a: create-law-node は必須出典項目 (%s) が欠落すると INVALID_INPUT で拒否する',
      (missingField) => {
        const args: Record<string, unknown> = {
          nodeKind: 'law',
          title: '民法622条の2',
          lawId: '129AC0000000089',
          lawNum: '明治二十九年法律第八十九号',
          lawTitle: '民法',
          lawOfficialAttribution: '出典：e-Gov法令検索（デジタル庁）',
        };
        delete args[missingField];

        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: `law-${missingField}`,
          toolName: 'propose_create_node',
          rawArguments: args,
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      },
    );

    it('[Falsification #1/#2/#3/#4] D35-F04b: validateToolCallAndBuildProposal は不正引数/未知ツールを INVALID_INPUT、未存在参照ノードを NOT_FOUND で拒否する', () => {
      const existingNodeIds = new Set(['node-1', 'node-2']);

      const invalidCases = [
        { callId: '   ', toolName: 'case_get_summary', rawArguments: {} },
        { callId: 'x1', toolName: 'unknown_tool', rawArguments: {} },
        { callId: 'x2', toolName: 'case_get_node_detail', rawArguments: { nodeOrRefId: '  ' } },
        { callId: 'x3', toolName: 'case_search', rawArguments: { query: '' } },
        { callId: 'x4', toolName: 'egov_search_law_keyword', rawArguments: { keyword: '  ' } },
        {
          callId: 'x5',
          toolName: 'egov_search_law_keyword',
          rawArguments: { keyword: '敷金', limit: 21 },
        },
        {
          callId: 'x6',
          toolName: 'egov_get_law_articles',
          rawArguments: { lawId: '129AC0000000089' },
        },
        {
          callId: 'x7',
          toolName: 'egov_get_law_articles',
          rawArguments: { lawId: '../bad', articleNums: ['404'] },
        },
        {
          callId: 'x8',
          toolName: 'egov_get_law_articles',
          rawArguments: { lawId: '129AC0000000089', articleNums: ['404'], maxArticles: 0 },
        },
        {
          callId: 'x9',
          toolName: 'propose_create_node',
          rawArguments: { nodeKind: 'transaction', title: '支払', amountYen: -100 },
        },
        {
          callId: 'x10',
          toolName: 'propose_create_node',
          rawArguments: { nodeKind: 'transaction', title: '支払', amountYen: 100.5 },
        },
        {
          callId: 'x11',
          toolName: 'propose_connect_edge',
          rawArguments: { fromNodeId: 'node-1', toNodeId: 'node-1', edgeType: 'supports' },
        },
        {
          callId: 'x12',
          toolName: 'propose_connect_edge',
          rawArguments: { fromNodeId: 'node-1', toNodeId: 'node-2', edgeType: 'invalid-edge' },
        },
        {
          callId: 'x13',
          toolName: 'propose_update_node',
          rawArguments: { targetNodeId: 'node-1', reason: '理由のみ' },
        },
        {
          callId: 'x14',
          toolName: 'propose_update_node',
          rawArguments: { targetNodeId: 'node-1', title: '新', reason: '   ' },
        },
      ];

      for (const c of invalidCases) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          ...c,
          existingNodeIds,
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }

      const notFoundCases = [
        {
          callId: 'nf1',
          toolName: 'propose_update_node',
          rawArguments: { targetNodeId: 'node-missing', title: 'x', reason: 'r' },
        },
        {
          callId: 'nf2',
          toolName: 'propose_connect_edge',
          rawArguments: { fromNodeId: 'node-1', toNodeId: 'node-missing', edgeType: 'supports' },
        },
        {
          callId: 'nf3',
          toolName: 'propose_create_node',
          rawArguments: {
            nodeKind: 'fact',
            title: '新事実',
            connectToNodeId: 'node-missing',
            connectEdgeType: 'supports',
          },
        },
      ];
      for (const c of notFoundCases) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          ...c,
          existingNodeIds,
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('NOT_FOUND');
      }
    });
  });

  describe('v1.3 Rev.2 — 過去ログ3ツール・セッション長・Compaction・検索/スライス/Markdown', () => {
    it('[Confirmation] D35-C09: validateToolCallAndBuildProposal は新設過去ログ読取3ツールを既定値補完・トリム正規化する', () => {
      const listDefault = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'cl1',
        toolName: 'chat_list_sessions',
        rawArguments: {},
      });
      const listCustom = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'cl2',
        toolName: 'chat_list_sessions',
        rawArguments: { limit: 25 },
      });
      const searchDefault = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'cs1',
        toolName: 'chat_search_logs',
        rawArguments: { query: '  敷金  ', sessionId: '  sess-1  ' },
      });
      const sliceDefault = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'cg1',
        toolName: 'chat_get_session_messages',
        rawArguments: {},
      });

      expect(listDefault).toEqual({
        ok: true,
        value: { kind: 'read', callId: 'cl1', toolName: 'chat_list_sessions', args: { limit: 10 } },
      });
      expect(listCustom).toEqual({
        ok: true,
        value: { kind: 'read', callId: 'cl2', toolName: 'chat_list_sessions', args: { limit: 25 } },
      });
      expect(searchDefault).toEqual({
        ok: true,
        value: {
          kind: 'read',
          callId: 'cs1',
          toolName: 'chat_search_logs',
          args: { query: '敷金', sessionId: 'sess-1', limit: 10 },
        },
      });
      expect(sliceDefault).toEqual({
        ok: true,
        value: {
          kind: 'read',
          callId: 'cg1',
          toolName: 'chat_get_session_messages',
          args: { offset: 0, limit: 20 },
        },
      });
    });

    it('[Confirmation] D35-C10: buildConsultantSystemPrompt は handoffSummary・sessionLengthState・過去ログツール案内・全14ツール名を埋め込む', () => {
      const res = aiConsultantToolEngine.buildConsultantSystemPrompt({
        caseTitle: '敷金返還請求',
        disputeTypeLabel: '敷金返還',
        toolMode: 'json-fallback',
        pseudonymizedSession: true,
        handoffSummary: '前回は退去立会日の争点まで確認済。',
        sessionLengthState: 'recommend-compaction',
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value).toContain('【前セッションからの引き継ぎ要約】');
      expect(res.value).toContain('前回は退去立会日の争点まで確認済。');
      expect(res.value).toContain('Compaction');
      expect(res.value).toContain('chat_list_sessions');
      expect(res.value).toContain('chat_search_logs');
      expect(res.value).toContain('chat_get_session_messages');
      for (const tool of aiConsultantToolEngine.listToolDefinitions()) {
        expect(res.value).toContain(tool.name);
      }
    });

    it('[Confirmation] D35-C11: evaluateSessionLengthStatus は 23/24件・11,999/12,000文字境界を守り failed 発言を除外する', () => {
      const empty = aiConsultantToolEngine.evaluateSessionLengthStatus([]);
      expect(empty).toMatchObject({
        ok: true,
        value: {
          messageCount: 0,
          totalChars: 0,
          shouldRecommendCompaction: false,
          state: 'normal',
        },
      });

      const msgs23 = Array.from({ length: 23 }, () => ({
        content: 'a',
        deliveryStatus: 'sent' as const,
      }));
      const belowMsg = aiConsultantToolEngine.evaluateSessionLengthStatus([
        ...msgs23,
        { content: 'failed-msg-ignored', deliveryStatus: 'failed' },
      ]);
      expect(belowMsg.ok).toBe(true);
      if (belowMsg.ok) {
        expect(belowMsg.value.messageCount).toBe(23);
        expect(belowMsg.value.shouldRecommendCompaction).toBe(false);
        expect(belowMsg.value.state).toBe('normal');
        expect(belowMsg.value.recommendationText).toBeUndefined();
      }

      const atMsg = aiConsultantToolEngine.evaluateSessionLengthStatus([
        ...msgs23,
        { content: 'x', deliveryStatus: 'sent' },
      ]);
      expect(atMsg.ok).toBe(true);
      if (atMsg.ok) {
        expect(atMsg.value.exceedsMessageThreshold).toBe(true);
        expect(atMsg.value.shouldRecommendCompaction).toBe(true);
        expect(atMsg.value.state).toBe('recommend-compaction');
        expect(atMsg.value.recommendationText?.trim().length).toBeGreaterThan(0);
      }

      const belowChar = aiConsultantToolEngine.evaluateSessionLengthStatus([
        { content: 'あ'.repeat(11_999) },
      ]);
      expect(belowChar.ok && !belowChar.value.shouldRecommendCompaction).toBe(true);

      const atChar = aiConsultantToolEngine.evaluateSessionLengthStatus([
        { content: 'あ'.repeat(6_000) },
        { content: 'い'.repeat(6_000) },
      ]);
      expect(
        atChar.ok && atChar.value.exceedsCharThreshold && atChar.value.shouldRecommendCompaction,
      ).toBe(true);
    });

    it('[Confirmation] D35-C12: buildCompactionPrompt / buildDeterministicCompactionSummary は5見出し＋72条制約を含み failed を除外し 2,400 文字以内に収める', () => {
      const input = {
        caseTitle: '貸金返還',
        sessionTitle: '初回整理',
        previousHandoffSummary: '前回までの要約です',
        messages: [
          {
            id: 'm1',
            role: 'user' as const,
            content: '令和6年5月1日に50万円を貸し付けました。',
            createdAtIso: '2026-04-01T10:00:00.000Z',
          },
          {
            id: 'm-fail',
            role: 'user' as const,
            content: 'FAILED_SECRET_SENTINEL',
            createdAtIso: '2026-04-01T10:01:00.000Z',
            deliveryStatus: 'failed' as const,
          },
          {
            id: 'm2',
            role: 'assistant' as const,
            content: `振込明細の確認が必要です。${'長文補足'.repeat(800)}`,
            createdAtIso: '2026-04-01T10:02:00.000Z',
            proposalSummaries: ['ノード追加: 貸付実行'],
            egovVerifiedLawIds: ['129AC0000000089'],
          },
        ],
      };

      const promptRes = aiConsultantToolEngine.buildCompactionPrompt(input);
      const detRes = aiConsultantToolEngine.buildDeterministicCompactionSummary(input);

      expect(promptRes.ok && detRes.ok).toBe(true);
      const requiredHeadings = [
        '相談の目的',
        '確認済みの事実',
        '未確認事項・課題',
        '作成・更新したノード／提案',
        '次に確認すべき質問',
      ];
      if (promptRes.ok) {
        for (const h of requiredHeadings) expect(promptRes.value).toContain(h);
        expect(promptRes.value).toContain('72条');
        expect(promptRes.value).not.toContain('FAILED_SECRET_SENTINEL');
        expect(promptRes.value).toContain('前回までの要約です');
      }
      if (detRes.ok) {
        for (const h of requiredHeadings) expect(detRes.value).toContain(h);
        expect(detRes.value).toContain('72条');
        expect(detRes.value).not.toContain('FAILED_SECRET_SENTINEL');
        expect(detRes.value).toContain('129AC0000000089');
        expect(detRes.value.length).toBeLessThanOrEqual(2_400);
      }
    });

    it('[Confirmation] D35-C13: summarizeChatSessions / searchChatSessionLogs / sliceChatSessionMessages / formatSessionLogsAsMarkdown が決定論的に動作する', () => {
      const sOld = {
        sessionId: 'sess-old',
        title: '古い相談',
        createdAtIso: '2026-03-01T10:00:00.000Z',
        updatedAtIso: '2026-03-02T10:00:00.000Z',
        archived: true,
        handoffSummary: 'Deposit dispute memo',
        messages: [
          {
            id: 'a1',
            role: 'user' as const,
            content: '契約書の写しを確認',
            createdAtIso: '2026-03-01T10:00:00.000Z',
          },
          {
            id: 'a2',
            role: 'assistant' as const,
            content: '民法622条の2を確認しました',
            createdAtIso: '2026-03-02T10:00:00.000Z',
            toolNames: ['egov_get_law_articles'],
            proposalSummaries: ['法令ノード作成: 民法622条の2'],
            egovVerifiedLawIds: ['129AC0000000089'],
          },
        ],
      };
      const sNew = {
        sessionId: 'sess-new',
        title: '新しい相談',
        createdAtIso: '2026-04-01T10:00:00.000Z',
        updatedAtIso: '2026-04-02T10:00:00.000Z',
        archived: false,
        messages: [
          {
            id: 'b1',
            role: 'user' as const,
            content: '敷金の返還請求額を確認したい',
            createdAtIso: '2026-04-01T10:00:00.000Z',
          },
        ],
      };
      const sessions = [sOld, sNew];
      const beforeJson = JSON.stringify(sessions);

      const summary = aiConsultantToolEngine.summarizeChatSessions(sessions, 10);
      expect(summary.ok).toBe(true);
      if (summary.ok) {
        expect(summary.value.map((e) => e.sessionId)).toEqual(['sess-new', 'sess-old']);
        expect(summary.value[1]?.hasHandoffSummary).toBe(true);
      }

      const searchByHandoff = aiConsultantToolEngine.searchChatSessionLogs({
        sessions,
        query: 'deposit dispute',
      });
      expect(searchByHandoff.ok && searchByHandoff.value.length > 0).toBe(true);

      const searchByProposal = aiConsultantToolEngine.searchChatSessionLogs({
        sessions,
        query: '法令ノード作成',
        sessionId: 'sess-old',
      });
      expect(searchByProposal.ok && searchByProposal.value.length > 0).toBe(true);

      const sliced = aiConsultantToolEngine.sliceChatSessionMessages({
        session: sOld,
        offset: 0,
        limit: 1,
      });
      expect(sliced.ok).toBe(true);
      if (sliced.ok) {
        expect(sliced.value.totalMessages).toBe(2);
        expect(sliced.value.messages).toHaveLength(1);
        expect(sliced.value.hasMore).toBe(true);
        expect(sliced.value.handoffSummary).toBe('Deposit dispute memo');
      }

      const mdReal = aiConsultantToolEngine.formatSessionLogsAsMarkdown({
        caseTitle: '敷金返還',
        session: sOld,
        displayMode: 'real-name',
      });
      const mdPseudo = aiConsultantToolEngine.formatSessionLogsAsMarkdown({
        caseTitle: '敷金返還',
        session: sOld,
        displayMode: 'pseudonym',
      });
      expect(mdReal.ok && mdPseudo.ok).toBe(true);
      if (mdReal.ok) {
        expect(mdReal.value).toContain('古い相談');
        expect(mdReal.value).toContain('Deposit dispute memo');
        expect(mdReal.value).toContain('egov_get_law_articles');
        expect(mdReal.value).toContain('129AC0000000089');
        expect(mdReal.value).toContain('72条');
      }
      if (mdPseudo.ok) {
        expect(mdPseudo.value).toContain('仮名');
      }

      expect(JSON.stringify(sessions)).toBe(beforeJson);
    });

    it('[Falsification #1/#2] D35-F05: 過去ログ3ツールの不正引数は INVALID_INPUT で拒否する', () => {
      const badCalls = [
        { callId: 'b1', toolName: 'chat_list_sessions', rawArguments: { limit: 0 } },
        { callId: 'b2', toolName: 'chat_list_sessions', rawArguments: { limit: 51 } },
        { callId: 'b3', toolName: 'chat_list_sessions', rawArguments: { limit: 1.5 } },
        { callId: 'b4', toolName: 'chat_list_sessions', rawArguments: { limit: Number.NaN } },
        { callId: 'b5', toolName: 'chat_search_logs', rawArguments: { query: '   ' } },
        { callId: 'b6', toolName: 'chat_search_logs', rawArguments: { query: 'a', limit: 0 } },
        { callId: 'b7', toolName: 'chat_search_logs', rawArguments: { query: 'a', limit: 31 } },
        { callId: 'b8', toolName: 'chat_get_session_messages', rawArguments: { offset: -1 } },
        { callId: 'b9', toolName: 'chat_get_session_messages', rawArguments: { offset: 0.5 } },
        { callId: 'b10', toolName: 'chat_get_session_messages', rawArguments: { limit: 0 } },
        { callId: 'b11', toolName: 'chat_get_session_messages', rawArguments: { limit: 51 } },
      ];
      for (const c of badCalls) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal(c);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #1/#2/#10] D35-F06: 新規純粋メソッドの異常入力拒否・offset超過安全返却・超長文2,400文字収束', () => {
      expect(
        aiConsultantToolEngine.evaluateSessionLengthStatus(
          null as unknown as readonly { content: string }[],
        ).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.evaluateSessionLengthStatus([{ content: 123 as unknown as string }])
          .ok,
      ).toBe(false);

      expect(
        aiConsultantToolEngine.buildCompactionPrompt({
          caseTitle: '   ',
          sessionTitle: 's',
          messages: [
            { id: '1', role: 'user', content: 'hi', createdAtIso: '2026-04-01T00:00:00Z' },
          ],
        }).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.buildCompactionPrompt({
          caseTitle: '案件',
          sessionTitle: 's',
          messages: [
            {
              id: '1',
              role: 'user',
              content: '失敗',
              createdAtIso: '2026-04-01T00:00:00Z',
              deliveryStatus: 'failed',
            },
          ],
        }).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.buildDeterministicCompactionSummary({
          caseTitle: '案件',
          sessionTitle: 's',
          messages: [],
        }).ok,
      ).toBe(false);

      expect(aiConsultantToolEngine.summarizeChatSessions([]).ok).toBe(true);
      expect(aiConsultantToolEngine.summarizeChatSessions([], 0).ok).toBe(false);
      expect(aiConsultantToolEngine.searchChatSessionLogs({ sessions: [], query: '  ' }).ok).toBe(
        false,
      );

      const sampleSession = {
        sessionId: 's1',
        title: 't1',
        createdAtIso: '2026-04-01T00:00:00Z',
        updatedAtIso: '2026-04-01T00:00:00Z',
        archived: false,
        messages: [
          {
            id: 'm1',
            role: 'user' as const,
            content: 'テスト',
            createdAtIso: '2026-04-01T00:00:00Z',
          },
        ],
      };
      expect(
        aiConsultantToolEngine.sliceChatSessionMessages({ session: sampleSession, offset: -1 }).ok,
      ).toBe(false);
      const pastEnd = aiConsultantToolEngine.sliceChatSessionMessages({
        session: sampleSession,
        offset: 5,
      });
      expect(pastEnd.ok).toBe(true);
      if (pastEnd.ok) {
        expect(pastEnd.value.messages).toEqual([]);
        expect(pastEnd.value.hasMore).toBe(false);
      }

      expect(
        aiConsultantToolEngine.formatSessionLogsAsMarkdown({
          caseTitle: '   ',
          session: sampleSession,
        }).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.formatSessionLogsAsMarkdown({
          caseTitle: '案件',
          session: sampleSession,
          displayMode: 'raw' as unknown as 'real-name',
        }).ok,
      ).toBe(false);

      const hugeSummary = aiConsultantToolEngine.buildDeterministicCompactionSummary({
        caseTitle: '超長文案件',
        sessionTitle: '超長文',
        messages: [
          {
            id: 'h1',
            role: 'user',
            content: 'あ'.repeat(50_000),
            createdAtIso: '2026-04-01T00:00:00Z',
          },
        ],
      });
      expect(hugeSummary.ok).toBe(true);
      if (hugeSummary.ok) {
        expect(hugeSummary.value.length).toBeLessThanOrEqual(2_400);
      }
    });
  });

  describe('v1.4 Rev.3 (REQ-103): 21ツール・2段階安全策・6禁止領域ハードブロック', () => {
    it('[Confirmation] D35-C14: safetyTier がグラフ3種=standard-graph、新設5種=explicit-approval-required に厳密分離される', () => {
      const existingNodeIds = new Set(['node-1', 'node-2']);
      const existingEvidenceIds = new Set(['E-001']);

      const standardCalls = [
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'sg1',
          toolName: 'propose_create_node',
          rawArguments: { nodeKind: 'fact', title: '新事実' },
          existingNodeIds,
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'sg2',
          toolName: 'propose_update_node',
          rawArguments: { targetNodeId: 'node-1', title: '更新', reason: '補足' },
          existingNodeIds,
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'sg3',
          toolName: 'propose_connect_edge',
          rawArguments: { fromNodeId: 'node-1', toNodeId: 'node-2', edgeType: 'supports' },
          existingNodeIds,
        }),
      ];
      for (const res of standardCalls) {
        expect(res.ok && res.value.kind === 'write-proposal').toBe(true);
        if (res.ok && res.value.kind === 'write-proposal') {
          expect(res.value.proposal.safetyTier).toBe('standard-graph');
        }
      }

      const explicitCalls = [
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'ex1',
          toolName: 'propose_update_case_meta',
          rawArguments: { title: '新事案名', reason: '明確化' },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'ex2',
          toolName: 'propose_select_court',
          rawArguments: { mode: 'preset', presetName: '東京地方裁判所', reason: '通常訴訟管轄' },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'ex3',
          toolName: 'propose_draft_certified_mail',
          rawArguments: { channel: 'paper', draftText: '支払いを求めます。', reason: '催告案' },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'ex4',
          toolName: 'propose_upsert_pseudonym_rule',
          rawArguments: {
            realValue: '山田太郎',
            aliasValue: '当事者A',
            category: 'person',
            reason: '仮名化',
          },
        }),
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'ex5',
          toolName: 'propose_update_evidence_presentation_meta',
          rawArguments: { evidenceId: 'E-001', title: '整理表示名', reason: '分かりやすく' },
          existingEvidenceIds,
        }),
      ];
      for (const res of explicitCalls) {
        expect(res.ok && res.value.kind === 'write-proposal').toBe(true);
        if (res.ok && res.value.kind === 'write-proposal') {
          expect(res.value.proposal.safetyTier).toBe('explicit-approval-required');
        }
      }
    });

    it('[Confirmation] D35-C15: case_get_submission_and_settings と court_search_presets を正規化検証する', () => {
      const settingsRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'cs-sub',
        toolName: 'case_get_submission_and_settings',
        rawArguments: {},
      });
      const courtRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'cs-crt',
        toolName: 'court_search_presets',
        rawArguments: {
          query: '  札幌  ',
          kind: 'district-main',
          prefecture: '  北海道  ',
          limit: 500,
        },
      });

      expect(settingsRes).toEqual({
        ok: true,
        value: {
          kind: 'read',
          callId: 'cs-sub',
          toolName: 'case_get_submission_and_settings',
          args: {},
        },
      });
      expect(courtRes).toEqual({
        ok: true,
        value: {
          kind: 'read',
          callId: 'cs-crt',
          toolName: 'court_search_presets',
          args: { query: '札幌', kind: 'district-main', prefecture: '北海道', limit: 50 },
        },
      });
    });

    it('[Confirmation] D35-C16: propose_update_case_meta / propose_select_court / propose_draft_certified_mail（書面 & e内容証明）を検証正規化する', () => {
      const metaRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'm1',
        toolName: 'propose_update_case_meta',
        rawArguments: {
          title: '  改定事案名  ',
          summary: '  要約  ',
          disputeType: 'unpaid-invoice',
          reason: '整理反映',
        },
      });
      const courtRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c1',
        toolName: 'propose_select_court',
        rawArguments: {
          mode: 'preset',
          presetName: '大阪簡易裁判所',
          reason: '相手方住所地',
        },
      });
      const paperMailRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'pm1',
        toolName: 'propose_draft_certified_mail',
        rawArguments: {
          channel: 'paper',
          draftText: '返還を求めます。',
          reason: '書面案',
        },
      });
      const eMailRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'em1',
        toolName: 'propose_draft_certified_mail',
        rawArguments: {
          channel: 'e-naiyoshoumei',
          title: '請求通知書',
          sender: { name: '山田太郎', address: '東京都' },
          recipient: { name: '佐藤花子', address: '大阪府' },
          bodyText: '50万円の返還を求めます。',
          reason: 'e内容証明案',
        },
      });

      expect(metaRes.ok && metaRes.value.kind === 'write-proposal').toBe(true);
      if (metaRes.ok && metaRes.value.kind === 'write-proposal') {
        expect(metaRes.value.proposal.payload).toMatchObject({
          kind: 'update-case-meta',
          title: '改定事案名',
          summary: '要約',
          disputeType: 'unpaid-invoice',
        });
      }
      expect(courtRes.ok && courtRes.value.kind === 'write-proposal').toBe(true);
      if (courtRes.ok && courtRes.value.kind === 'write-proposal') {
        expect(courtRes.value.proposal.payload).toMatchObject({
          kind: 'select-court',
          resolvedCourt: { courtName: '大阪簡易裁判所', courtKind: 'summary' },
        });
      }
      expect(paperMailRes.ok && paperMailRes.value.kind === 'write-proposal').toBe(true);
      if (paperMailRes.ok && paperMailRes.value.kind === 'write-proposal') {
        expect(paperMailRes.value.proposal.payload.kind).toBe('draft-paper-certified-mail');
      }
      expect(eMailRes.ok && eMailRes.value.kind === 'write-proposal').toBe(true);
      if (eMailRes.ok && eMailRes.value.kind === 'write-proposal') {
        expect(eMailRes.value.proposal.payload.kind).toBe('draft-e-certified-mail');
        if (eMailRes.value.proposal.payload.kind === 'draft-e-certified-mail') {
          expect(eMailRes.value.proposal.payload.compliancePlan.compliant).toBe(true);
        }
      }
    });

    it('[Confirmation] D35-C17: propose_upsert_pseudonym_rule と propose_update_evidence_presentation_meta を検証正規化する', () => {
      const ruleRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'pr1',
        toolName: 'propose_upsert_pseudonym_rule',
        rawArguments: {
          realValue: '  山田太郎  ',
          aliasValue: '  当事者A  ',
          category: 'person',
          reason: '匿名化',
        },
      });
      const evMetaRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'em1',
        toolName: 'propose_update_evidence_presentation_meta',
        rawArguments: {
          evidenceId: 'E-001',
          title: '  賃貸借契約書  ',
          groupKey: '  contract  ',
          branchIndex: 1,
          reason: '枝番整理',
        },
        existingEvidenceIds: new Set(['E-001']),
      });

      expect(ruleRes.ok && ruleRes.value.kind === 'write-proposal').toBe(true);
      if (ruleRes.ok && ruleRes.value.kind === 'write-proposal') {
        expect(ruleRes.value.proposal.payload).toMatchObject({
          kind: 'upsert-pseudonym-rule',
          realValue: '山田太郎',
          aliasValue: '当事者A',
          category: 'person',
        });
      }
      expect(evMetaRes.ok && evMetaRes.value.kind === 'write-proposal').toBe(true);
      if (evMetaRes.ok && evMetaRes.value.kind === 'write-proposal') {
        expect(evMetaRes.value.proposal.payload).toMatchObject({
          kind: 'update-evidence-presentation-meta',
          evidenceId: 'E-001',
          title: '賃貸借契約書',
          groupKey: 'contract',
          branchIndex: 1,
        });
      }
    });

    it.each([
      'update_ai_profile',
      'update_ai_provider',
      'read_api_key',
      'change_vault_passphrase',
      'change_vault_settings',
      'reset_recovery_key',
      'shred_case',
      'cloud_sync_config',
      'update_r2_bucket',
      'read_dropbox_token',
      'sync_to_cloud',
      'firebase_rules_update',
      'delete_trash_permanently',
      'purge_deleted_items',
      'create_share_link',
      'revoke_share',
      'revoke_share_link',
      'modify_evidence_binary',
      'modify_original_evidence',
      'remove_node',
      'delete_case',
    ])(
      '[Falsification] D35-F07: 禁止6セキュリティ領域ツール名 (%s) を INVARIANT_VIOLATION で厳格拒否する',
      (forbiddenToolName) => {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'fb1',
          toolName: forbiddenToolName,
          rawArguments: {},
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVARIANT_VIOLATION');
      },
    );

    it('[Falsification] D35-F08: 原本16禁止キー混入は INVARIANT_VIOLATION、未存在裁判所・空パッチ・同一仮名値は拒否する', () => {
      const forbiddenKeys = [
        'fileBytes',
        'bytes',
        'hashes',
        'sha256',
        'sha512',
        'recipe',
        'redactions',
        'highlights',
        'softDeleted',
        'deletedAtIso',
        'delete',
        'storageBlobKey',
        'fileName',
        'mimeType',
        'sizeBytes',
        'ocrText',
      ];
      for (const key of forbiddenKeys) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: `fk-${key}`,
          toolName: 'propose_update_evidence_presentation_meta',
          rawArguments: {
            evidenceId: 'E-001',
            title: '表示名',
            reason: '不正キー混入テスト',
            [key]: 'tampered',
          },
          existingEvidenceIds: new Set(['E-001']),
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVARIANT_VIOLATION');
      }

      const missingCourt = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'mc1',
        toolName: 'propose_select_court',
        rawArguments: { mode: 'preset', presetName: '存在しない裁判所', reason: 'r' },
      });
      expect(missingCourt.ok).toBe(false);
      if (!missingCourt.ok) expect(missingCourt.error.code).toBe('NOT_FOUND');

      const emptyMeta = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'em0',
        toolName: 'propose_update_case_meta',
        rawArguments: { reason: '項目なし' },
      });
      expect(emptyMeta.ok).toBe(false);
      if (!emptyMeta.ok) expect(emptyMeta.error.code).toBe('INVALID_INPUT');

      const sameAlias = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'sa1',
        toolName: 'propose_upsert_pseudonym_rule',
        rawArguments: {
          realValue: '山田太郎',
          aliasValue: '山田太郎',
          category: 'person',
          reason: 'r',
        },
      });
      expect(sameAlias.ok).toBe(false);
      if (!sameAlias.ok) expect(sameAlias.error.code).toBe('INVALID_INPUT');
    });

    it('[Falsification] D35-F09: 新設5書込ツールの境界値・型厳密検証（サイレント補完禁止・空文字クリア許容）を保証する', () => {
      // 1. propose_update_evidence_presentation_meta: evidenceId regex, branchIndex >= 1, groupKey "" clear
      const badEvId = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'ev-bad-id',
        toolName: 'propose_update_evidence_presentation_meta',
        rawArguments: { evidenceId: 'DOC-001', title: '表示名', reason: 'r' },
        existingEvidenceIds: new Set(['DOC-001', 'E-001']),
      });
      const zeroBranch = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'ev-zero-br',
        toolName: 'propose_update_evidence_presentation_meta',
        rawArguments: { evidenceId: 'E-001', branchIndex: 0, reason: 'r' },
        existingEvidenceIds: new Set(['E-001']),
      });
      const clearGroupKey = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'ev-clear-grp',
        toolName: 'propose_update_evidence_presentation_meta',
        rawArguments: { evidenceId: 'E-001', groupKey: '', reason: 'グループ解除' },
        existingEvidenceIds: new Set(['E-001']),
      });
      expect(badEvId.ok).toBe(false);
      if (!badEvId.ok) expect(badEvId.error.code).toBe('INVALID_INPUT');
      expect(zeroBranch.ok).toBe(false);
      if (!zeroBranch.ok) expect(zeroBranch.error.code).toBe('INVALID_INPUT');
      expect(clearGroupKey.ok && clearGroupKey.value.kind === 'write-proposal').toBe(true);
      if (clearGroupKey.ok && clearGroupKey.value.kind === 'write-proposal') {
        expect(clearGroupKey.value.proposal.payload).toMatchObject({
          kind: 'update-evidence-presentation-meta',
          groupKey: '',
        });
      }

      // 2. propose_update_case_meta: "" clear allowed for optional memos, empty title & non-string rejected
      const clearSummary = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'cm-clear',
        toolName: 'propose_update_case_meta',
        rawArguments: { summary: '', hearingCheatSheet: '', enforcementMemo: '', reason: 'クリア' },
      });
      expect(clearSummary.ok && clearSummary.value.kind === 'write-proposal').toBe(true);
      if (clearSummary.ok && clearSummary.value.kind === 'write-proposal') {
        expect(clearSummary.value.proposal.payload).toMatchObject({
          kind: 'update-case-meta',
          summary: '',
          hearingCheatSheet: '',
          enforcementMemo: '',
        });
      }
      const emptyTitle = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'cm-empty-title',
        toolName: 'propose_update_case_meta',
        rawArguments: { title: '   ', reason: 'r' },
      });
      const nonStringSummary = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'cm-num-sum',
        toolName: 'propose_update_case_meta',
        rawArguments: { summary: 123, reason: 'r' },
      });
      expect(emptyTitle.ok).toBe(false);
      if (!emptyTitle.ok) expect(emptyTitle.error.code).toBe('INVALID_INPUT');
      expect(nonStringSummary.ok).toBe(false);
      if (!nonStringSummary.ok) expect(nonStringSummary.error.code).toBe('INVALID_INPUT');

      // 3. propose_select_court (manual): missing or invalid postageHintYen must be rejected (no silent 6000)
      const manualMissingPostage = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'sc-no-postage',
        toolName: 'propose_select_court',
        rawArguments: { mode: 'manual', courtName: '特別手入力裁判所', reason: 'r' },
      });
      const manualBadPostage = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'sc-bad-postage',
        toolName: 'propose_select_court',
        rawArguments: {
          mode: 'manual',
          courtName: '特別手入力裁判所',
          postageHintYen: -100,
          reason: 'r',
        },
      });
      expect(manualMissingPostage.ok).toBe(false);
      if (!manualMissingPostage.ok) expect(manualMissingPostage.error.code).toBe('INVALID_INPUT');
      expect(manualBadPostage.ok).toBe(false);
      if (!manualBadPostage.ok) expect(manualBadPostage.error.code).toBe('INVALID_INPUT');

      // 4. propose_draft_certified_mail (e-naiyoshoumei): invalid orientation / fontSizePt / sender rejected
      const badOrientation = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'em-bad-orient',
        toolName: 'propose_draft_certified_mail',
        rawArguments: {
          channel: 'e-naiyoshoumei',
          orientation: 'b5-diagonal',
          title: '請求書',
          sender: { name: '山田太郎', address: '東京都' },
          recipient: { name: '佐藤花子', address: '大阪府' },
          bodyText: '請求します。',
          reason: 'r',
        },
      });
      const badFontSize = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'em-bad-font',
        toolName: 'propose_draft_certified_mail',
        rawArguments: {
          channel: 'e-naiyoshoumei',
          fontSizePt: '12pt',
          title: '請求書',
          sender: { name: '山田太郎', address: '東京都' },
          recipient: { name: '佐藤花子', address: '大阪府' },
          bodyText: '請求します。',
          reason: 'r',
        },
      });
      const badSender = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'em-bad-sender',
        toolName: 'propose_draft_certified_mail',
        rawArguments: {
          channel: 'e-naiyoshoumei',
          title: '請求書',
          sender: '山田太郎',
          recipient: { name: '佐藤花子', address: '大阪府' },
          bodyText: '請求します。',
          reason: 'r',
        },
      });
      for (const badRes of [badOrientation, badFontSize, badSender]) {
        expect(badRes.ok).toBe(false);
        if (!badRes.ok) expect(badRes.error.code).toBe('INVALID_INPUT');
      }
    });
  });

  describe('v1.5 Rev.4 (REQ-108 / REQ-109 / REQ-110): 推論設定・公式ヘルプKB・可逆削除提案・7禁止不可逆キー遮断', () => {
    it('[Confirmation] D35-C18 / D35-C19: 定数上限と3段階 safetyTier（destructive-soft-delete 2種）および原本E-含む可逆ゴミ箱移動・エッジ切断提案を検証正規化する', async () => {
      const contract = await import('../aiConsultantToolEngine.contract');
      expect(contract.MAX_CONSULTANT_TOOL_ROUNDS).toBe(8);
      expect(contract.AI_MAX_SOFT_DELETE_PROPOSALS_PER_TURN).toBe(3);

      const existingNodeIds = new Set(['node-ev-1', 'node-fact-1', 'node-clm-1']);
      const softDeleteEv = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'sd-1',
        toolName: 'propose_soft_delete_node',
        rawArguments: {
          targetNodeId: '  node-ev-1  ',
          targetRefId: '  E-001  ',
          reason: '  重複登録のためゴミ箱へ移動  ',
        },
        existingNodeIds,
      });
      const disconnectEdge = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'de-1',
        toolName: 'propose_disconnect_edge',
        rawArguments: {
          edgeId: '  edge-1  ',
          fromNodeId: '  node-fact-1  ',
          toNodeId: '  node-clm-1  ',
          edgeType: 'supports',
          reason: '  根拠関係の見直し  ',
        },
        existingNodeIds,
      });

      expect(softDeleteEv.ok && softDeleteEv.value.kind === 'write-proposal').toBe(true);
      if (softDeleteEv.ok && softDeleteEv.value.kind === 'write-proposal') {
        expect(softDeleteEv.value.proposal.safetyTier).toBe('destructive-soft-delete');
        expect(softDeleteEv.value.proposal.payload).toEqual({
          kind: 'soft-delete-node',
          targetNodeId: 'node-ev-1',
          targetRefId: 'E-001',
          reason: '重複登録のためゴミ箱へ移動',
        });
      }

      expect(disconnectEdge.ok && disconnectEdge.value.kind === 'write-proposal').toBe(true);
      if (disconnectEdge.ok && disconnectEdge.value.kind === 'write-proposal') {
        expect(disconnectEdge.value.proposal.safetyTier).toBe('destructive-soft-delete');
        expect(disconnectEdge.value.proposal.payload).toEqual({
          kind: 'disconnect-edge',
          edgeId: 'edge-1',
          fromNodeId: 'node-fact-1',
          toNodeId: 'node-clm-1',
          edgeType: 'supports',
          reason: '根拠関係の見直し',
        });
      }
    });

    it('[Confirmation] D35-C20: validateAiRuntimeSettings はローカル/クラウド既定値と全許容境界値を正規化する', () => {
      const localDefault = aiConsultantToolEngine.validateAiRuntimeSettings({
        isLocalEndpoint: true,
      });
      expect(localDefault).toEqual({
        ok: true,
        value: {
          timeoutSeconds: 300,
          timeoutMs: 300_000,
          temperature: 0.2,
          maxTokens: null,
          toolCallMode: 'auto',
          maxToolRounds: 8,
          contextWindowMessages: 20,
          customSystemNote: '',
        },
      });

      const cloudDefault = aiConsultantToolEngine.validateAiRuntimeSettings({
        isLocalEndpoint: false,
      });
      expect(cloudDefault).toEqual({
        ok: true,
        value: {
          timeoutSeconds: 120,
          timeoutMs: 120_000,
          temperature: 0.2,
          maxTokens: null,
          toolCallMode: 'auto',
          maxToolRounds: 8,
          contextWindowMessages: 20,
          customSystemNote: '',
        },
      });

      const localMax = aiConsultantToolEngine.validateAiRuntimeSettings({
        isLocalEndpoint: true,
        timeoutSeconds: 1800,
        temperature: 2.0,
        maxTokens: 32768,
        toolCallMode: 'json-fallback',
        maxToolRounds: 12,
        contextWindowMessages: 50,
        customSystemNote: `  ${'あ'.repeat(1000)}  `,
      });
      expect(localMax.ok).toBe(true);
      if (localMax.ok) {
        expect(localMax.value.timeoutMs).toBe(1_800_000);
        expect(localMax.value.customSystemNote.length).toBe(1000);
      }

      const cloudMin = aiConsultantToolEngine.validateAiRuntimeSettings({
        isLocalEndpoint: false,
        timeoutSeconds: 15,
        temperature: 0,
        maxTokens: 256,
        toolCallMode: 'native-tools',
        maxToolRounds: 1,
        contextWindowMessages: 4,
      });
      expect(cloudMin.ok).toBe(true);
    });

    it('[Confirmation] D35-C21: 公式操作ヘルプKB は10カテゴリ・12件以上を網羅し、検索/詳細取得/ツール検証が決定論動作する', () => {
      const topics = aiConsultantToolEngine.listShokobanHelpTopics();
      expect(topics.length).toBeGreaterThanOrEqual(12);
      expect(new Set(topics.map((t) => t.topicId)).size).toBe(topics.length);

      const expectedCategories = [
        'navigation-workspace',
        'canvas-nodes',
        'evidence-documents',
        'finance-payments',
        'output-share',
        'ai-settings-help',
        'sync-backup',
        'vault-security-trash',
        'privacy-pseudonym',
        'troubleshooting',
      ];
      const presentCategories = new Set(topics.map((t) => t.category));
      for (const cat of expectedCategories) {
        expect(presentCategories.has(cat as never)).toBe(true);
      }
      for (const t of topics) {
        expect(t.title).not.toContain('本体');
        expect(t.summary).not.toContain('本体');
        expect(t.steps.length).toBeGreaterThan(0);
      }

      const searchTrash = aiConsultantToolEngine.searchShokobanHelpTopics({
        query: 'ゴミ箱、完全消去 パスフレーズ',
        limit: 50,
      });
      expect(searchTrash.ok).toBe(true);
      if (searchTrash.ok) {
        expect(searchTrash.value.length).toBeGreaterThan(0);
        expect(searchTrash.value.length).toBeLessThanOrEqual(20);
        const top = searchTrash.value[0];
        expect(top).toBeDefined();
        if (top) {
          const detail = aiConsultantToolEngine.getShokobanHelpTopic(top.topicId);
          expect(detail.ok).toBe(true);
          if (detail.ok) {
            expect(detail.value.topicId).toBe(top.topicId);
          }
        }
      }

      const toolSearch = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'hlp-1',
        toolName: 'app_search_help',
        rawArguments: {
          query: '  タイムアウト ローカル  ',
          category: 'ai-settings-help',
          limit: 99,
        },
      });
      expect(toolSearch).toEqual({
        ok: true,
        value: {
          kind: 'read',
          callId: 'hlp-1',
          toolName: 'app_search_help',
          args: { query: 'タイムアウト ローカル', category: 'ai-settings-help', limit: 20 },
        },
      });

      const firstTopicId = topics[0]?.topicId ?? '';
      const toolGet = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'hlp-2',
        toolName: 'app_get_help_topic',
        rawArguments: { topicId: `  ${firstTopicId}  ` },
      });
      expect(toolGet).toEqual({
        ok: true,
        value: {
          kind: 'read',
          callId: 'hlp-2',
          toolName: 'app_get_help_topic',
          args: { topicId: firstTopicId },
        },
      });
    });

    it('[Confirmation] D35-C22: buildConsultantSystemPrompt はヘルプハルシネーション抑止・可逆削除規約を含み customSystemNote を安全規約の後ろへ隔離追記し、diagnoseConnectionFailure は設定秒数を案内する', () => {
      const noteMarker = 'CUSTOM_USER_STYLE_BULLETS_ONLY';
      const promptRes = aiConsultantToolEngine.buildConsultantSystemPrompt({
        caseTitle: '敷金返還',
        disputeTypeLabel: '敷金返還',
        toolMode: 'json-fallback',
        pseudonymizedSession: true,
        customSystemNote: noteMarker,
      });
      expect(promptRes.ok).toBe(true);
      if (promptRes.ok) {
        expect(promptRes.value).toContain('app_search_help');
        expect(promptRes.value).toContain('app_get_help_topic');
        expect(promptRes.value).toContain('propose_soft_delete_node');
        expect(promptRes.value).toContain('propose_disconnect_edge');
        const law72Idx = promptRes.value.indexOf('72条');
        const helpRuleIdx = promptRes.value.indexOf('app_search_help');
        const customIdx = promptRes.value.indexOf(noteMarker);
        expect(law72Idx).toBeGreaterThan(-1);
        expect(helpRuleIdx).toBeGreaterThan(-1);
        expect(customIdx).toBeGreaterThan(law72Idx);
        expect(customIdx).toBeGreaterThan(helpRuleIdx);
        for (const def of aiConsultantToolEngine.listToolDefinitions()) {
          expect(promptRes.value).toContain(def.name);
        }
      }

      const diag = aiConsultantToolEngine.diagnoseConnectionFailure({
        endpointUrl: 'http://localhost:11434/v1',
        isLocalEndpoint: true,
        timedOut: true,
        timeoutSeconds: 300,
      });
      expect(diag.cause).toBe('timeout');
      const combined = `${diag.summary} ${diag.remediationSteps.join(' ')}`;
      expect(combined).toContain('300');
      expect(combined).toContain('AI 設定・相談履歴');
      expect(combined).toContain('json-fallback');
    });

    it.each([
      ['permanent: true', { permanent: true }],
      ['hardDelete: true', { hardDelete: true }],
      ['shred: true', { shred: true }],
      ['bypassTrash: true', { bypassTrash: true }],
      ['deleteForever: true', { deleteForever: true }],
      ['purge: true', { purge: true }],
      ['irreversible: true', { irreversible: true }],
      ['mode: "permanent"', { mode: 'permanent' }],
    ] as const)(
      '[Falsification #11] D35-F09a: propose_soft_delete_node への禁止不可逆パラメータ (%s) は INVARIANT_VIOLATION で即拒否する',
      (_label, forbiddenPatch) => {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'atk-soft-del',
          toolName: 'propose_soft_delete_node',
          rawArguments: {
            targetNodeId: 'node-1',
            reason: '削除試行',
            ...forbiddenPatch,
          },
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVARIANT_VIOLATION');
      },
    );

    it.each([
      'delete_node_permanently',
      'purge_trash',
      'shred_evidence',
      'wipe_vault',
      'destroy_case',
      'remove_trash_item',
      'change_reauth_timeout',
    ])(
      '[Falsification #11] D35-F09b: 未許可破壊・セキュリティツール名 (%s) は INVARIANT_VIOLATION で即拒否する',
      (toolName) => {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: `atk-${toolName}`,
          toolName,
          rawArguments: {},
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVARIANT_VIOLATION');
      },
    );

    it('[Falsification #1/#2/#3/#4] D35-F10: 推論設定・ヘルプ検索・可逆削除提案の境界外/型不正/自己ループ/不在ノードを厳格拒否する', () => {
      const badSettings: readonly unknown[] = [
        null,
        { isLocalEndpoint: 'true' },
        { isLocalEndpoint: true, timeoutSeconds: 14 },
        { isLocalEndpoint: true, timeoutSeconds: 1801 },
        { isLocalEndpoint: true, timeoutSeconds: 60.5 },
        { isLocalEndpoint: false, timeoutSeconds: 14 },
        { isLocalEndpoint: false, timeoutSeconds: 601 },
        { isLocalEndpoint: true, temperature: -0.01 },
        { isLocalEndpoint: true, temperature: 2.01 },
        { isLocalEndpoint: true, temperature: Number.NaN },
        { isLocalEndpoint: true, maxTokens: 255 },
        { isLocalEndpoint: true, maxTokens: 32769 },
        { isLocalEndpoint: true, maxTokens: 512.5 },
        { isLocalEndpoint: true, toolCallMode: 'magic' },
        { isLocalEndpoint: true, maxToolRounds: 0 },
        { isLocalEndpoint: true, maxToolRounds: 21 },
        { isLocalEndpoint: true, contextWindowMessages: 3 },
        { isLocalEndpoint: true, contextWindowMessages: 51 },
        { isLocalEndpoint: true, customSystemNote: 'x'.repeat(1001) },
        { isLocalEndpoint: true, customSystemNote: 123 },
      ];
      for (const bad of badSettings) {
        const res = aiConsultantToolEngine.validateAiRuntimeSettings(bad as never);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }

      const existingNodeIds = new Set(['node-1', 'node-2']);
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'sd-empty',
          toolName: 'propose_soft_delete_node',
          rawArguments: { targetNodeId: '  ', reason: 'r' },
        }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'sd-bad-ref',
          toolName: 'propose_soft_delete_node',
          rawArguments: { targetNodeId: 'node-1', targetRefId: 123, reason: 'r' },
        }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'sd-nf',
          toolName: 'propose_soft_delete_node',
          rawArguments: { targetNodeId: 'node-999', reason: 'r' },
          existingNodeIds,
        }),
      ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });

      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'de-loop',
          toolName: 'propose_disconnect_edge',
          rawArguments: { fromNodeId: 'node-1', toNodeId: 'node-1', reason: 'r' },
          existingNodeIds,
        }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT', field: 'toNodeId' } });
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'de-bad-edge',
          toolName: 'propose_disconnect_edge',
          rawArguments: { fromNodeId: 'node-1', toNodeId: 'node-2', edgeType: 'bad', reason: 'r' },
          existingNodeIds,
        }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'de-nf',
          toolName: 'propose_disconnect_edge',
          rawArguments: { fromNodeId: 'node-1', toNodeId: 'node-999', reason: 'r' },
          existingNodeIds,
        }),
      ).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });

      expect(aiConsultantToolEngine.searchShokobanHelpTopics({ query: '   ' })).toMatchObject({
        ok: false,
        error: { code: 'INVALID_INPUT' },
      });
      expect(
        aiConsultantToolEngine.searchShokobanHelpTopics({
          query: 'ゴミ箱',
          category: 'unknown' as never,
        }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
      for (const badLimit of [0, -1, 1.5, Number.NaN]) {
        expect(
          aiConsultantToolEngine.searchShokobanHelpTopics({ query: 'ゴミ箱', limit: badLimit }),
        ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT', field: 'limit' } });
        expect(
          aiConsultantToolEngine.validateToolCallAndBuildProposal({
            callId: `hlp-lim-${badLimit}`,
            toolName: 'app_search_help',
            rawArguments: { query: 'ゴミ箱', limit: badLimit },
          }),
        ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT', field: 'limit' } });
      }
      expect(aiConsultantToolEngine.getShokobanHelpTopic('   ')).toMatchObject({
        ok: false,
        error: { code: 'INVALID_INPUT' },
      });
      expect(aiConsultantToolEngine.getShokobanHelpTopic('no-such-topic-id')).toMatchObject({
        ok: false,
        error: { code: 'NOT_FOUND' },
      });
      expect(
        aiConsultantToolEngine.buildConsultantSystemPrompt({
          caseTitle: '敷金',
          disputeTypeLabel: '敷金',
          toolMode: 'native-tools',
          pseudonymizedSession: true,
          customSystemNote: 'a'.repeat(1001),
        }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    });

    it('[Confirmation] D35-C23: v1.6 拡張分類（Actor/Evidence/Transaction/Dispute/Pseudonym/Deadline/Schedule/12種EdgeKind）をツール提案で受理し、ヘルプKBに内部IDを含めない', () => {
      const existingNodeIds = new Set(['node-1', 'node-2']);
      const existingEvidenceIds = new Set(['E-001']);

      // 1. propose_create_node with expanded actorKind & connectEdgeType='involves'
      const createActorRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v16-c1',
        toolName: 'propose_create_node',
        rawArguments: {
          nodeKind: 'actor',
          title: '関東地方裁判所',
          actorKind: 'public-agency',
          connectToNodeId: 'node-1',
          connectEdgeType: 'involves',
        },
        existingNodeIds,
      });
      expect(createActorRes.ok).toBe(true);
      if (createActorRes.ok && createActorRes.value.kind === 'write-proposal') {
        expect(createActorRes.value.proposal.payload).toMatchObject({
          kind: 'create-node',
          actorKind: 'public-agency',
          connectEdgeType: 'involves',
        });
      }

      // 2. propose_create_node with expanded deadlineCategory / scheduleType / transactionKind
      const createDeadlineRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v16-c2',
        toolName: 'propose_create_node',
        rawArguments: {
          nodeKind: 'deadline',
          title: '控訴期限',
          deadlineCategory: 'appeal',
        },
        existingNodeIds,
      });
      expect(createDeadlineRes.ok).toBe(true);
      if (createDeadlineRes.ok && createDeadlineRes.value.kind === 'write-proposal') {
        expect(createDeadlineRes.value.proposal.payload).toMatchObject({
          kind: 'create-node',
          deadlineCategory: 'appeal',
        });
      }

      const createAgreementRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v16-c3',
        toolName: 'propose_create_node',
        rawArguments: {
          nodeKind: 'agreement',
          title: 'マイルストーン請負契約',
          scheduleType: 'milestone',
        },
        existingNodeIds,
      });
      expect(createAgreementRes.ok).toBe(true);
      if (createAgreementRes.ok && createAgreementRes.value.kind === 'write-proposal') {
        expect(createAgreementRes.value.proposal.payload).toMatchObject({
          kind: 'create-node',
          scheduleType: 'milestone',
        });
      }

      const createTxRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v16-c4',
        toolName: 'propose_create_node',
        rawArguments: {
          nodeKind: 'transaction',
          title: '相殺処理',
          transactionKind: 'offset',
        },
        existingNodeIds,
      });
      expect(createTxRes.ok).toBe(true);
      if (createTxRes.ok && createTxRes.value.kind === 'write-proposal') {
        expect(createTxRes.value.proposal.payload).toMatchObject({
          kind: 'create-node',
          transactionKind: 'offset',
        });
      }

      // 3. propose_update_node with unset -> classified fields
      const updateNodeRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v16-c5',
        toolName: 'propose_update_node',
        rawArguments: {
          targetNodeId: 'node-1',
          actorKind: 'professional',
          transactionKind: 'claim-billing',
          deadlineCategory: 'payment-due',
          scheduleType: 'monthly-recurring',
          reason: '未設定の分類を内容から自動分類',
        },
        existingNodeIds,
      });
      expect(updateNodeRes.ok).toBe(true);
      if (updateNodeRes.ok && updateNodeRes.value.kind === 'write-proposal') {
        expect(updateNodeRes.value.proposal.payload).toMatchObject({
          kind: 'update-node',
          actorKind: 'professional',
          transactionKind: 'claim-billing',
          deadlineCategory: 'payment-due',
          scheduleType: 'monthly-recurring',
        });
      }

      // 4. propose_update_evidence_presentation_meta with expanded AiEvidenceCategory
      const updateEvRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v16-c6',
        toolName: 'propose_update_evidence_presentation_meta',
        rawArguments: {
          evidenceId: 'E-001',
          category: 'medical-certificate',
          reason: '診断書のため分類を医療記録へ設定',
        },
        existingEvidenceIds,
      });
      expect(updateEvRes.ok).toBe(true);
      if (updateEvRes.ok && updateEvRes.value.kind === 'write-proposal') {
        expect(updateEvRes.value.proposal.payload).toMatchObject({
          kind: 'update-evidence-presentation-meta',
          category: 'medical-certificate',
        });
      }

      // 5. propose_update_case_meta & propose_upsert_pseudonym_rule expanded values
      const updateCaseRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v16-c7',
        toolName: 'propose_update_case_meta',
        rawArguments: {
          disputeType: 'contract-breach-damages',
          reason: '契約違反・損害賠償へ分類変更',
        },
      });
      expect(updateCaseRes.ok).toBe(true);

      const upsertRuleRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v16-c8',
        toolName: 'propose_upsert_pseudonym_rule',
        rawArguments: {
          realValue: '品川 300 あ 12-34',
          aliasValue: '車両A',
          category: 'property-vehicle',
          reason: '車両ナンバーを仮名化',
        },
      });
      expect(upsertRuleRes.ok).toBe(true);

      // 6. propose_disconnect_edge accepts 'involves' & 'unset'
      for (const edgeType of ['involves', 'unset'] as const) {
        const discRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: `v16-disc-${edgeType}`,
          toolName: 'propose_disconnect_edge',
          rawArguments: {
            fromNodeId: 'node-1',
            toNodeId: 'node-2',
            edgeType,
            reason: '整理',
          },
          existingNodeIds,
        });
        expect(discRes.ok).toBe(true);
      }

      // 7. Help KB topics contain zero internal IDs & include v1.6 concepts (privacy cover / cross-scope)
      const topics = aiConsultantToolEngine.listShokobanHelpTopics();
      const forbiddenPattern = /REQ-\d+|\b[DOBA]-\d{2}\b|Phase\s*\d|\bSSOT\b|Rev\.\d+|本体/;
      for (const topic of topics) {
        const blob = `${topic.title}\n${topic.summary}\n${topic.steps.join('\n')}\n${topic.keywords.join(' ')}`;
        expect(blob).not.toMatch(forbiddenPattern);
      }
      const privacySearch = aiConsultantToolEngine.searchShokobanHelpTopics({
        query: '画面の一時目隠し',
      });
      expect(privacySearch.ok).toBe(true);
      if (privacySearch.ok) {
        expect(privacySearch.value.length).toBeGreaterThanOrEqual(1);
      }
    });

    it('[Falsification #1/#3] D35-F11: v1.6 拡張分類に属さない未知の分類値を INVALID_INPUT で拒否する', () => {
      const existingNodeIds = new Set(['node-1']);
      const existingEvidenceIds = new Set(['E-001']);

      const invalidCases = [
        {
          callId: 'v16-f1',
          toolName: 'propose_create_node' as const,
          rawArguments: { nodeKind: 'actor', title: 'X', actorKind: 'alien-entity' },
          existingNodeIds,
        },
        {
          callId: 'v16-f2',
          toolName: 'propose_create_node' as const,
          rawArguments: { nodeKind: 'deadline', title: 'X', deadlineCategory: 'not-a-deadline' },
          existingNodeIds,
        },
        {
          callId: 'v16-f3',
          toolName: 'propose_create_node' as const,
          rawArguments: { nodeKind: 'agreement', title: 'X', scheduleType: 'weekly-forever' },
          existingNodeIds,
        },
        {
          callId: 'v16-f4',
          toolName: 'propose_create_node' as const,
          rawArguments: { nodeKind: 'transaction', title: 'X', transactionKind: 'bitcoin' },
          existingNodeIds,
        },
        {
          callId: 'v16-f5',
          toolName: 'propose_update_evidence_presentation_meta' as const,
          rawArguments: { evidenceId: 'E-001', category: 'hologram', reason: 'r' },
          existingEvidenceIds,
        },
      ];

      for (const c of invalidCases) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal(c);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });
  });

  describe('v1.7 Rev.6 (REQ-134 / REQ-136): リアルタイム簡易ツール活動通知＆v1.7ヘルプKB', () => {
    it('[Confirmation] D35-C24: formatLiveToolActivityMessage は全25ツール×3フェーズで生ツール名/内部IDゼロの FormattedLiveToolActivity を返し、24文字超キーワードを安全丸めする', () => {
      const tools = aiConsultantToolEngine.listToolDefinitions();
      expect(tools.length).toBeGreaterThanOrEqual(25);
      const forbiddenPattern = /REQ-\d+|\b[DOBA]-\d{2}\b|Phase\s*\d|\bSSOT\b|Rev\.\d+|本体/;
      const phases = ['started', 'completed', 'rejected'] as const;

      for (const tool of tools) {
        for (const phase of phases) {
          const formatted = aiConsultantToolEngine.formatLiveToolActivityMessage({
            toolName: tool.name,
            rawArguments: { keyword: '民法415条', query: '敷金返還', title: '賃貸借契約書' },
            phase,
          });
          expect(formatted.displayMessage.trim().length).toBeGreaterThan(0);
          expect(formatted.displayMessage).not.toContain(tool.name);
          expect(formatted.displayMessage).not.toMatch(forbiddenPattern);
          if (formatted.keyword !== undefined) {
            expect(formatted.keyword).not.toMatch(forbiddenPattern);
          }
        }
      }

      const lawSearch = aiConsultantToolEngine.formatLiveToolActivityMessage({
        toolName: 'egov_search_law_keyword',
        rawArguments: { keyword: '民法 415条' },
        phase: 'started',
      });
      expect(lawSearch.displayMessage).toContain('民法 415条');
      expect(lawSearch.keyword).toBe('民法 415条');

      const longKeyword = 'あ'.repeat(40);
      const truncated = aiConsultantToolEngine.formatLiveToolActivityMessage({
        toolName: 'egov_search_law_keyword',
        rawArguments: { keyword: longKeyword },
        phase: 'started',
      });
      expect(truncated.keyword).toBe(`${'あ'.repeat(24)}…`);
      expect(truncated.displayMessage).toContain(`${'あ'.repeat(24)}…`);

      // v1.7 Help KB covers .shokoban-vault & deep copy with zero internal IDs
      const topics = aiConsultantToolEngine.listShokobanHelpTopics();
      for (const topic of topics) {
        const blob = `${topic.title}\n${topic.summary}\n${topic.steps.join('\n')}\n${topic.keywords.join(' ')}`;
        expect(blob).not.toMatch(forbiddenPattern);
      }
      const deepCopySearch = aiConsultantToolEngine.searchShokobanHelpTopics({
        query: 'ワークスペースのコピー',
      });
      expect(deepCopySearch.ok).toBe(true);
      if (deepCopySearch.ok) {
        expect(deepCopySearch.value.length).toBeGreaterThanOrEqual(1);
      }
    });

    it('[Falsification #1/#3] D35-F12: 壊れた引数・制御文字入りキーワード・未知ツール名でも例外を投げず安全フォールバックを返す', () => {
      const brokenInputs = [null, undefined, 42, 'raw', { keyword: '民法\n\r\t415条' }] as const;
      for (const rawArguments of brokenInputs) {
        const res = aiConsultantToolEngine.formatLiveToolActivityMessage({
          toolName: 'unknown_future_tool' as never,
          rawArguments,
          phase: 'started',
        });
        expect(res.displayMessage.trim().length).toBeGreaterThan(0);
        expect(res.displayMessage).not.toContain('unknown_future_tool');
        expect(res.displayMessage).not.toMatch(/[\r\n\t]/);
      }
    });
  });

  describe('v1.8 (REQ-141): 公式ヘルプKBの現行メニュー名整合・v1.8機能網羅・旧名称/内部IDゼロ', () => {
    it('[Confirmation] HELP-C01: listShokobanHelpTopics に旧名称（バックアップ・クラウド同期等）および内部IDが0件で、同期・バックアップ／解錠後復元／鍵ヘッダ自動同期／バックグラウンド自動ロックを網羅する', () => {
      const topics = aiConsultantToolEngine.listShokobanHelpTopics();
      const forbiddenPattern = /REQ-\d+|\b[DOBA]-\d{2}\b|Phase\s*\d|\bSSOT\b|Rev\.\d+|本体/;
      const staleMenuPattern = /バックアップ・クラウド同期/;

      const allText = topics
        .map((t) => `${t.title}\n${t.summary}\n${t.steps.join('\n')}\n${t.keywords.join(' ')}`)
        .join('\n---\n');

      expect(allText).not.toMatch(forbiddenPattern);
      expect(allText).not.toMatch(staleMenuPattern);
      expect(allText).toContain('同期・バックアップ');
      expect(allText).toMatch(/バックグラウンド/);
      expect(allText).toMatch(/vault-config|鍵ヘッダ|別端末/);
    });
  });

  describe('[v1.9] REQ-148/151/153 27ツール・4系統オントロジー・4,000字トリム・決定論フォールバック', () => {
    it('[Confirmation] D35-C24: case_list_edges / propose_update_edge / 4系統プロンプト / 決定論フォールバック', () => {
      const listEdges = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c1',
        toolName: 'case_list_edges',
        rawArguments: { nodeId: 'N-1', edgeType: 'supports', limit: 20 },
      });
      expect(listEdges.ok).toBe(true);
      if (listEdges.ok && listEdges.value.kind === 'read') {
        expect(listEdges.value.toolName).toBe('case_list_edges');
      }

      const updEdge = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c2',
        toolName: 'propose_update_edge',
        rawArguments: {
          edgeId: 'EDGE-1',
          label: '更新ラベル',
          direction: 'bidirectional',
          anchorMode: 'border-port',
          flipDirection: true,
          reason: '方向修正',
        },
        existingEdges: [
          {
            edgeId: 'EDGE-1',
            fromNodeId: 'N-1',
            toNodeId: 'N-2',
            edgeType: 'supports',
            label: '旧ラベル',
          },
        ],
      });
      expect(updEdge.ok).toBe(true);
      if (updEdge.ok && updEdge.value.kind === 'write-proposal') {
        expect(updEdge.value.proposal.payload.kind).toBe('update-edge');
      }

      const prompt = aiConsultantToolEngine.buildConsultantSystemPrompt({
        caseTitle: '修繕相談',
        disputeTypeLabel: '不動産賃貸借',
        toolMode: 'native-tools',
        pseudonymizedSession: false,
        verifiedLawContexts: [
          {
            lawId: '129AC0000000089',
            lawTitle: '民法',
            lawNum: '明治二十九年法律第八十九号',
            articleNum: '606',
            excerpt: '修繕義務を負う。',
          },
        ],
      });
      expect(prompt.ok).toBe(true);
      if (prompt.ok) {
        expect(prompt.value).toContain('context');
        expect(prompt.value).toContain('129AC0000000089');
      }

      const fallback = aiConsultantToolEngine.buildDeterministicToolSynthesisFallback({
        userPrompt: '大家の義務を調べて',
        executedToolSummaries: [
          { toolName: 'egov_search_laws_by_title', summary: '民法を取得しました' },
        ],
        proposals: [],
        truncatedByTokenLimit: true,
      });
      expect(fallback).toContain('民法');
    });

    it('[Falsification] D35-F14: 構造単一エッジ重複拒否・範囲外 limit 拒否・50,000字結果の4,000字トリム', () => {
      const singletonDup = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c-dup',
        toolName: 'propose_connect_edge',
        rawArguments: {
          fromNodeId: 'N-1',
          toNodeId: 'N-2',
          edgeType: 'timeline-next',
          label: '別ラベルでも重複',
        },
        existingNodeIds: new Set(['N-1', 'N-2']),
        existingEdges: [
          {
            edgeId: 'E-1',
            fromNodeId: 'N-1',
            toNodeId: 'N-2',
            edgeType: 'timeline-next',
            label: '既存',
          },
        ],
      });
      expect(singletonDup.ok).toBe(false);

      const badLimit = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c-lim',
        toolName: 'case_list_edges',
        rawArguments: { limit: 999 },
      });
      expect(badLimit.ok).toBe(false);

      const huge = 'あ'.repeat(50_000);
      const trimmed = aiConsultantToolEngine.trimToolResultForLlmContext(huge);
      expect(trimmed.truncated).toBe(true);
      expect(trimmed.originalLength).toBe(50_000);
      expect(trimmed.text.length).toBeLessThanOrEqual(4_000);
    });
  });

  describe('v2.0 (REQ-160/161/162) 27 ツール完全リファレンス・tempId・バッチ計画・プロバイダ整合・リサイズクランプ', () => {
    it('[Confirmation] D35-C25: 全 27 ツールが category/whenToCall/usageNotes と全パラメータ description・補完スキーマ・21 紛争類型を網羅する', () => {
      const tools = aiConsultantToolEngine.listToolDefinitions();
      expect(tools).toHaveLength(27);

      for (const tool of tools) {
        expect(tool.category?.trim().length ?? 0).toBeGreaterThan(0);
        expect(tool.whenToCall?.trim().length ?? 0).toBeGreaterThan(0);
        expect((tool.usageNotes?.length ?? 0) > 0).toBe(true);
        const props = (tool.parametersJsonSchema.properties ?? {}) as Record<
          string,
          Record<string, unknown>
        >;
        for (const [key, spec] of Object.entries(props)) {
          const desc = typeof spec?.description === 'string' ? spec.description.trim() : '';
          expect(desc.length, `${tool.name}.${key} missing description`).toBeGreaterThan(0);
        }
      }

      const byName = new Map(tools.map((t) => [t.name, t]));
      const createProps = (byName.get('propose_create_node')?.parametersJsonSchema.properties ??
        {}) as Record<string, unknown>;
      expect(createProps).toHaveProperty('tempId');
      expect(createProps).toHaveProperty('endDateYmd');
      expect(createProps).toHaveProperty('partySide');

      const updateProps = (byName.get('propose_update_node')?.parametersJsonSchema.properties ??
        {}) as Record<string, unknown>;
      for (const key of [
        'occurredAt',
        'endDateYmd',
        'partySide',
        'dueDateYmd',
        'amountYen',
        'roleLabel',
      ]) {
        expect(updateProps).toHaveProperty(key);
      }

      const listNodesProps = (byName.get('case_list_nodes')?.parametersJsonSchema.properties ??
        {}) as Record<string, unknown>;
      expect(listNodesProps).toHaveProperty('offset');
      expect(listNodesProps).toHaveProperty('limit');

      const searchProps = (byName.get('case_search')?.parametersJsonSchema.properties ??
        {}) as Record<string, unknown>;
      expect(searchProps).toHaveProperty('limit');

      const caseMetaProps = (byName.get('propose_update_case_meta')?.parametersJsonSchema
        .properties ?? {}) as Record<string, Record<string, unknown>>;
      const disputeEnum = caseMetaProps.disputeType?.enum as string[] | undefined;
      expect(disputeEnum?.slice().sort()).toEqual(
        CANONICAL_DISPUTE_TYPE_CATALOG.map((d) => d.value).sort(),
      );
      expect(disputeEnum).toHaveLength(21);
    });

    it('[Confirmation] D35-C26: buildConsultantSystemPrompt が 3 段階記述基準・分割指針・複数日付・27 ツール一覧・Good/Bad 例を含む', () => {
      const promptRes = aiConsultantToolEngine.buildConsultantSystemPrompt({
        caseTitle: 'テスト案件',
        disputeTypeLabel: '不動産賃貸借・管理・修繕トラブル',
        toolMode: 'json-fallback',
        pseudonymizedSession: true,
      });
      expect(promptRes.ok).toBe(true);
      if (!promptRes.ok) return;
      const prompt = promptRes.value;

      expect(prompt).toContain('レベル A');
      expect(prompt).toContain('レベル B');
      expect(prompt).toContain('レベル C');
      expect(prompt).toContain('100%');
      expect(prompt).toContain('[未確認／要確認]');
      expect(prompt).toContain('1 ノード');
      expect(prompt).toContain('15〜25');
      expect(prompt).toContain('20');
      expect(prompt).toContain('involvedActorIds');
      expect(prompt).toContain('tempId');
      for (const tool of aiConsultantToolEngine.listToolDefinitions()) {
        expect(prompt).toContain(tool.name);
      }
      expect(prompt).toMatch(/Good|良い例/);
      expect(prompt).toMatch(/Bad|悪い例/);
    });

    it('[Confirmation] D35-C27: tempId 受理および同一ターン pendingTempIds / pendingTempActorIds 参照検証', () => {
      const createActor = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c1',
        toolName: 'propose_create_node',
        rawArguments: { nodeKind: 'actor', tempId: 'tmp-actor-1', title: '賃貸人A' },
      });
      expect(createActor.ok).toBe(true);
      if (createActor.ok && createActor.value.kind === 'write-proposal') {
        expect(createActor.value.proposal.payload.kind).toBe('create-node');
        if (createActor.value.proposal.payload.kind === 'create-node') {
          expect(createActor.value.proposal.payload.tempId).toBe('tmp-actor-1');
        }
      }

      const createFact = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c2',
        toolName: 'propose_create_node',
        rawArguments: {
          nodeKind: 'fact',
          tempId: 'tmp_fact.01:a',
          title: '漏水連絡',
          occurredAt: '2026-04-01',
          involvedActorIds: ['tmp-actor-1'],
          connectToNodeId: 'tmp-actor-1',
        },
        pendingTempIds: new Set(['tmp-actor-1']),
        pendingTempActorIds: new Set(['tmp-actor-1']),
      });
      expect(createFact.ok).toBe(true);

      const connect = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c3',
        toolName: 'propose_connect_edge',
        rawArguments: {
          fromNodeId: 'tmp_fact.01:a',
          toNodeId: 'tmp-actor-1',
          edgeType: 'involves',
        },
        pendingTempIds: new Set(['tmp-actor-1', 'tmp_fact.01:a']),
      });
      expect(connect.ok).toBe(true);
    });

    it('[Confirmation] D35-C28: planProposalBatchExecutionOrder が actor → 非 actor → 更新 → エッジ順＆3 安全ティア分離を行う', () => {
      const proposals: AiWriteProposal[] = [
        {
          proposalId: 'p-edge',
          toolName: 'propose_connect_edge',
          safetyTier: 'standard-graph',
          summary: 'エッジ',
          payload: {
            kind: 'connect-edge',
            fromNodeId: 'tmp-f',
            toNodeId: 'tmp-a',
            edgeType: 'involves',
          },
        },
        {
          proposalId: 'p-upd',
          toolName: 'propose_update_node',
          safetyTier: 'standard-graph',
          summary: '更新',
          payload: { kind: 'update-node', targetNodeId: 'N-1', title: '更新後', reason: '追記' },
        },
        {
          proposalId: 'p-fact',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: '事実',
          payload: { kind: 'create-node', nodeKind: 'fact', tempId: 'tmp-f', title: '事実' },
        },
        {
          proposalId: 'p-actor',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: '人物',
          payload: { kind: 'create-node', nodeKind: 'actor', tempId: 'tmp-a', title: '人物A' },
        },
        {
          proposalId: 'p-meta',
          toolName: 'propose_update_case_meta',
          safetyTier: 'explicit-approval-required',
          summary: '案件メタ',
          payload: { kind: 'update-case-meta', title: '新題名', reason: '整理' },
        },
        {
          proposalId: 'p-del',
          toolName: 'propose_soft_delete_node',
          safetyTier: 'destructive-soft-delete',
          summary: '削除',
          payload: { kind: 'soft-delete-node', targetNodeId: 'N-2', reason: '重複' },
        },
      ];

      const plan = aiConsultantToolEngine.planProposalBatchExecutionOrder(proposals);
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(plan.value.orderedProposalIds.slice(0, 4)).toEqual([
        'p-actor',
        'p-fact',
        'p-upd',
        'p-edge',
      ]);
      expect(plan.value.tempIdCreators).toEqual({
        'tmp-a': 'p-actor',
        'tmp-f': 'p-fact',
      });
      expect(plan.value.standardProposalIds).toEqual(['p-actor', 'p-fact', 'p-upd', 'p-edge']);
      expect(plan.value.explicitApprovalProposalIds).toEqual(['p-meta']);
      expect(plan.value.destructiveProposalIds).toEqual(['p-del']);
    });

    it.each([
      ['openai-compatible', 'auto', false, 'native-tools'],
      ['openai-compatible', 'native-tools', false, 'native-tools'],
      ['openai-compatible', 'json-fallback', false, 'json-fallback'],
      ['openai-compatible', 'auto', true, 'json-fallback'],
      ['openai-compatible', 'native-tools', true, 'json-fallback'],
      ['openai-compatible', 'json-fallback', true, 'json-fallback'],
      ['ollama-local', 'auto', false, 'json-fallback'],
      ['ollama-local', 'native-tools', false, 'json-fallback'],
      ['ollama-local', 'json-fallback', false, 'json-fallback'],
      ['ollama-local', 'auto', true, 'json-fallback'],
      ['ollama-local', 'native-tools', true, 'json-fallback'],
      ['ollama-local', 'json-fallback', true, 'json-fallback'],
      ['anthropic', 'auto', false, 'json-fallback'],
      ['anthropic', 'native-tools', false, 'json-fallback'],
      ['anthropic', 'json-fallback', false, 'json-fallback'],
      ['anthropic', 'auto', true, 'json-fallback'],
      ['anthropic', 'native-tools', true, 'json-fallback'],
      ['anthropic', 'json-fallback', true, 'json-fallback'],
      ['gemini', 'auto', false, 'json-fallback'],
      ['gemini', 'native-tools', false, 'json-fallback'],
      ['gemini', 'json-fallback', false, 'json-fallback'],
      ['gemini', 'auto', true, 'json-fallback'],
      ['gemini', 'native-tools', true, 'json-fallback'],
      ['gemini', 'json-fallback', true, 'json-fallback'],
    ] as const)(
      '[Confirmation] D35-C29: resolveEffectiveToolCallMode(%s, %s, %s) === %s',
      (provider: AiProviderWireKind, configuredMode: AiToolCallMode, forceJsonFallback: boolean, expected) => {
        expect(
          aiConsultantToolEngine.resolveEffectiveToolCallMode({
            provider,
            configuredMode,
            forceJsonFallback,
          }),
        ).toBe(expected);
      },
    );

    it('[Confirmation] D35-C30: maxToolRounds 既定 8 / 最大 20 と読取/圧縮定数契約', () => {
      const defRes = aiConsultantToolEngine.validateAiRuntimeSettings({ isLocalEndpoint: false });
      expect(defRes.ok).toBe(true);
      if (defRes.ok) expect(defRes.value.maxToolRounds).toBe(8);

      const maxRes = aiConsultantToolEngine.validateAiRuntimeSettings({
        isLocalEndpoint: false,
        maxToolRounds: 20,
      });
      expect(maxRes.ok).toBe(true);
      if (maxRes.ok) expect(maxRes.value.maxToolRounds).toBe(20);

      expect(AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT).toBe(5);
      expect(AI_CASE_LIST_NODES_LIMIT_BOUNDS).toEqual({ min: 1, max: 500, defaultValue: 200 });
      expect(AI_CASE_SEARCH_LIMIT_BOUNDS).toEqual({ min: 1, max: 200, defaultValue: 50 });
    });

    it('[Confirmation] D35-C31: computeComposerHeightPx リサイズクランプ', () => {
      expect(aiConsultantToolEngine.computeComposerHeightPx(120)).toBe(120);
      expect(aiConsultantToolEngine.computeComposerHeightPx(20)).toBe(60);
      expect(aiConsultantToolEngine.computeComposerHeightPx(900)).toBe(420);
      expect(aiConsultantToolEngine.computeComposerHeightPx(400, 600)).toBe(330);
    });

    it('[Confirmation] D35-C32: 補完スキーマ（partySide/endDateYmd/update単一項目/21紛争類型/ページング）受理', () => {
      for (const side of ['self', 'opponent', 'third-party', 'neutral'] as const) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: `c-side-${side}`,
          toolName: 'propose_create_node',
          rawArguments: {
            nodeKind: 'fact',
            title: 'テスト出来事',
            endDateYmd: '2026-06-30',
            partySide: side,
          },
        });
        expect(res.ok).toBe(true);
      }

      const updateCases = [
        { targetNodeId: 'N-1', occurredAt: '2026-05-01', reason: '日付補正' },
        { targetNodeId: 'N-1', endDateYmd: '2026-06-30', reason: '終了日設定' },
        { targetNodeId: 'N-1', partySide: 'opponent', reason: '陣営設定' },
        { targetNodeId: 'N-1', dueDateYmd: '2026-07-15', reason: '期限補正' },
        { targetNodeId: 'N-1', amountYen: 150000, reason: '金額補正' },
        { targetNodeId: 'N-1', roleLabel: '管理担当', reason: '役割補正' },
      ];
      for (const args of updateCases) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'c-upd',
          toolName: 'propose_update_node',
          rawArguments: args,
          existingNodeIds: new Set(['N-1']),
        });
        expect(res.ok, JSON.stringify(args)).toBe(true);
      }

      for (const entry of CANONICAL_DISPUTE_TYPE_CATALOG) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: `c-dt-${entry.value}`,
          toolName: 'propose_update_case_meta',
          rawArguments: { disputeType: entry.value, reason: '類型同期' },
        });
        expect(res.ok, entry.value).toBe(true);
      }

      const listRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c-list',
        toolName: 'case_list_nodes',
        rawArguments: {},
      });
      expect(listRes.ok).toBe(true);
      if (
        listRes.ok &&
        listRes.value.kind === 'read' &&
        listRes.value.toolName === 'case_list_nodes'
      ) {
        expect(listRes.value.args.offset).toBe(0);
        expect(listRes.value.args.limit).toBe(200);
      }

      const searchRes = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c-search',
        toolName: 'case_search',
        rawArguments: { query: '契約' },
      });
      expect(searchRes.ok).toBe(true);
      if (
        searchRes.ok &&
        searchRes.value.kind === 'read' &&
        searchRes.value.toolName === 'case_search'
      ) {
        expect(searchRes.value.args.limit).toBe(50);
      }
    });

    it('[Falsification] D35-F15: 不正 tempId と未定義参照ノードを拒否する', () => {
      for (const badTempId of ['', '   ', 'a'.repeat(65), 'tmp 1', 'tmp/1', '一時1']) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'c-bad-temp',
          toolName: 'propose_create_node',
          rawArguments: { nodeKind: 'fact', tempId: badTempId, title: '事実' },
        });
        expect(res.ok, `Expected fail for tempId=${JSON.stringify(badTempId)}`).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe('tempId');
        }
      }

      const missingRef = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'c-missing-ref',
        toolName: 'propose_connect_edge',
        rawArguments: { fromNodeId: 'tmp-missing', toNodeId: 'N-1', edgeType: 'supports' },
        existingNodeIds: new Set(['N-1']),
      });
      expect(missingRef.ok).toBe(false);
      if (!missingRef.ok) expect(missingRef.error.code).toBe('NOT_FOUND');
    });

    it('[Falsification] D35-F16: planProposalBatchExecutionOrder は非配列・重複 proposalId・重複 tempId を遮断し空配列を安全返却', () => {
      const empty = aiConsultantToolEngine.planProposalBatchExecutionOrder([]);
      expect(empty.ok).toBe(true);
      if (empty.ok) expect(empty.value.orderedProposalIds).toEqual([]);

      const notArray = aiConsultantToolEngine.planProposalBatchExecutionOrder(
        null as unknown as readonly AiWriteProposal[],
      );
      expect(notArray.ok).toBe(false);
      if (!notArray.ok) expect(notArray.error.field).toBe('proposals');

      const dupProp = aiConsultantToolEngine.planProposalBatchExecutionOrder([
        {
          proposalId: 'p1',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 'A',
          payload: { kind: 'create-node', nodeKind: 'fact', title: 'A' },
        },
        {
          proposalId: 'p1',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 'B',
          payload: { kind: 'create-node', nodeKind: 'fact', title: 'B' },
        },
      ]);
      expect(dupProp.ok).toBe(false);
      if (!dupProp.ok) expect(dupProp.error.code).toBe('DUPLICATE_ENTITY');

      const dupTemp = aiConsultantToolEngine.planProposalBatchExecutionOrder([
        {
          proposalId: 'p1',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 'A',
          payload: { kind: 'create-node', nodeKind: 'fact', tempId: 'tmp-x', title: 'A' },
        },
        {
          proposalId: 'p2',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 'B',
          payload: { kind: 'create-node', nodeKind: 'claim', tempId: 'tmp-x', title: 'B' },
        },
      ]);
      expect(dupTemp.ok).toBe(false);
      if (!dupTemp.ok) {
        expect(dupTemp.error.code).toBe('DUPLICATE_ENTITY');
        expect(dupTemp.error.field).toBe('tempId');
      }
    });

    it('[Falsification] D35-F17: 範囲外/非整数 maxToolRounds を拒否する', () => {
      for (const bad of [0, -1, 21, 1.5, Number.NaN]) {
        const res = aiConsultantToolEngine.validateAiRuntimeSettings({
          isLocalEndpoint: false,
          maxToolRounds: bad,
        });
        expect(res.ok).toBe(false);
      }
    });

    it('[Falsification] D35-F18: computeComposerHeightPx は NaN/Infinity/極小ビューポートで安全値を返す', () => {
      expect(aiConsultantToolEngine.computeComposerHeightPx(Number.NaN)).toBe(72);
      expect(aiConsultantToolEngine.computeComposerHeightPx(Number.POSITIVE_INFINITY)).toBe(72);
      expect(aiConsultantToolEngine.computeComposerHeightPx(-50)).toBe(60);
      expect(aiConsultantToolEngine.computeComposerHeightPx(200, 80)).toBe(60);
    });

    it('[Falsification] D35-F19: 不正日付・不正金額・不正列挙・範囲外ページングを暗黙丸め込みせず拒否する', () => {
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'f1',
          toolName: 'propose_create_node',
          rawArguments: { nodeKind: 'fact', title: 'X', endDateYmd: '2026-02-30' },
        }).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'f2',
          toolName: 'propose_create_node',
          rawArguments: { nodeKind: 'fact', title: 'X', partySide: 'evil' },
        }).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'f3',
          toolName: 'propose_update_node',
          rawArguments: { targetNodeId: 'N-1', amountYen: -100, reason: 'bad' },
          existingNodeIds: new Set(['N-1']),
        }).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'f4',
          toolName: 'propose_update_node',
          rawArguments: { targetNodeId: 'N-1', amountYen: 12.5, reason: 'bad' },
          existingNodeIds: new Set(['N-1']),
        }).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'f5',
          toolName: 'case_list_nodes',
          rawArguments: { offset: -1, limit: 10 },
        }).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'f6',
          toolName: 'case_list_nodes',
          rawArguments: { limit: 501 },
        }).ok,
      ).toBe(false);
      expect(
        aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'f7',
          toolName: 'case_search',
          rawArguments: { query: 'x', limit: 201 },
        }).ok,
      ).toBe(false);
    });
  });

  describe('[v2.3] D-35 Rev.9: AIツール temporalExpression 対応・非捏造指針・tempId トポロジカル整列 (REQ-173)', () => {
    it('[Confirmation] D35-C01 / D35-C02 (v2.3): propose_create_node / propose_update_node スキーマとシステムプロンプトへ temporalExpression が定義される', () => {
      const tools = aiConsultantToolEngine.listToolDefinitions();
      const createTool = tools.find((t) => t.name === 'propose_create_node');
      const updateTool = tools.find((t) => t.name === 'propose_update_node');
      const createProps = (createTool?.parametersJsonSchema.properties ?? {}) as Record<
        string,
        { description?: string }
      >;
      const updateProps = (updateTool?.parametersJsonSchema.properties ?? {}) as Record<
        string,
        { description?: string }
      >;
      expect(createProps.temporalExpression).toBeDefined();
      expect((createProps.temporalExpression?.description ?? '').trim().length).toBeGreaterThan(0);
      expect(updateProps.temporalExpression).toBeDefined();
      expect((updateProps.temporalExpression?.description ?? '').trim().length).toBeGreaterThan(0);

      const promptRes = aiConsultantToolEngine.buildConsultantSystemPrompt({
        caseTitle: '敷金返還事件',
        disputeTypeLabel: '賃貸借',
        toolMode: 'native-tools',
        pseudonymizedSession: true,
      });
      expect(promptRes.ok).toBe(true);
      if (promptRes.ok) {
        expect(promptRes.value).toContain('temporalExpression');
        expect(promptRes.value).toContain('between');
        expect(promptRes.value).toContain('after');
      }
    });

    it('[Confirmation] D35-C03 / D35-C04 (v2.3): temporalExpression の create/update・未配置9種アンカー受理・tempId トポロジカル依存順整列が動作する', () => {
      const created = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v23-c1',
        toolName: 'propose_create_node',
        rawArguments: {
          nodeKind: 'fact',
          tempId: 'temp-b',
          title: '口頭での修繕約束',
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'entity', refId: 'temp-a' },
            upper: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
          },
        },
        pendingTempIds: new Set(['temp-a']),
      });
      expect(created.ok).toBe(true);
      if (created.ok && created.value.kind === 'write-proposal') {
        expect(created.value.proposal.payload.kind).toBe('create-node');
        if (created.value.proposal.payload.kind === 'create-node') {
          expect(created.value.proposal.payload.temporalExpression?.kind).toBe('between');
        }
      }

      const updated = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v23-c2',
        toolName: 'propose_update_node',
        rawArguments: {
          targetNodeId: 'N-1',
          temporalExpression: {
            kind: 'after',
            lower: { kind: 'entity', refId: 'MSG-20251001-0001' },
          },
          reason: '相対時期の明確化',
        },
        existingNodeIds: new Set(['N-1']),
      });
      expect(updated.ok).toBe(true);

      const plan = aiConsultantToolEngine.planProposalBatchExecutionOrder([
        {
          proposalId: 'P1',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: '後続出来事',
          payload: {
            kind: 'create-node',
            nodeKind: 'fact',
            tempId: 'temp-child',
            title: '後続出来事',
            temporalExpression: {
              kind: 'after',
              lower: { kind: 'entity', refId: 'temp-base' },
            },
          },
        },
        {
          proposalId: 'P2',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: '基準出来事',
          payload: {
            kind: 'create-node',
            nodeKind: 'fact',
            tempId: 'temp-base',
            title: '基準出来事',
          },
        },
      ]);
      expect(plan.ok).toBe(true);
      if (plan.ok) {
        expect(plan.value.orderedProposalIds).toEqual(['P2', 'P1']);
      }
    });

    it('[Falsification #2/#3/#6/#9] D35-F01 / D35-F02 / D35-F03 (v2.3): 不正 temporalExpression 拒否・E-原本保護・未配置アンカー非誤拒否・循環tempId安全終了を保証する', () => {
      const badCreateCases = [
        {
          nodeKind: 'fact',
          title: '未知kind',
          temporalExpression: { kind: 'circa', anchor: { kind: 'entity', refId: 'EVT-1' } },
        },
        {
          nodeKind: 'fact',
          title: '非実在日',
          temporalExpression: { kind: 'day', dateText: '2025-02-29' },
        },
        {
          nodeKind: 'fact',
          title: '逆転範囲',
          temporalExpression: {
            kind: 'between',
            lower: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
            upper: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
          },
        },
        {
          nodeKind: 'fact',
          tempId: 'temp-self',
          title: '自己参照tempId',
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'temp-self' } },
        },
      ];
      for (const rawArguments of badCreateCases) {
        const res = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'v23-f1',
          toolName: 'propose_create_node',
          rawArguments,
        });
        expect(res.ok, rawArguments.title).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe('temporalExpression');
        }
      }

      const selfUpdate = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v23-f-self-upd',
        toolName: 'propose_update_node',
        rawArguments: {
          targetNodeId: 'N-1',
          targetRefId: 'EVT-1',
          temporalExpression: { kind: 'before', upper: { kind: 'entity', refId: 'EVT-1' } },
          reason: '自己参照',
        },
        existingNodeIds: new Set(['N-1']),
      });
      expect(selfUpdate.ok).toBe(false);
      if (!selfUpdate.ok) {
        expect(selfUpdate.error.code).toBe('INVALID_INPUT');
        expect(selfUpdate.error.field).toBe('temporalExpression');
      }

      // E- 原本は依然 INVARIANT_VIOLATION
      const evidenceUpdate = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v23-f-ev',
        toolName: 'propose_update_node',
        rawArguments: {
          targetNodeId: 'E-001',
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-1' } },
          reason: '原本改変試行',
        },
        existingNodeIds: new Set(['E-001']),
        existingEvidenceIds: new Set(['E-001']),
      });
      expect(evidenceUpdate.ok).toBe(false);
      if (!evidenceUpdate.ok) expect(evidenceUpdate.error.code).toBe('INVARIANT_VIOLATION');

      // 未配置 AGR-001 参照は NOT_FOUND で誤拒否しない
      const unplacedAnchor = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'v23-f-unplaced',
        toolName: 'propose_create_node',
        rawArguments: {
          nodeKind: 'claim',
          title: '未配置アンカー参照主張',
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'AGR-001' } },
        },
        existingNodeIds: new Set(['NODE-1']),
      });
      expect(unplacedAnchor.ok).toBe(true);

      // 循環 tempId も無限ループせず決定論終了
      const cyclicPlan = aiConsultantToolEngine.planProposalBatchExecutionOrder([
        {
          proposalId: 'C1',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 't1',
          payload: {
            kind: 'create-node',
            nodeKind: 'fact',
            tempId: 't1',
            title: 't1',
            temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 't2' } },
          },
        },
        {
          proposalId: 'C2',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 't2',
          payload: {
            kind: 'create-node',
            nodeKind: 'fact',
            tempId: 't2',
            title: 't2',
            temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 't1' } },
          },
        },
      ]);
      expect(cyclicPlan.ok).toBe(true);
      if (cyclicPlan.ok) {
        expect(cyclicPlan.value.orderedProposalIds).toHaveLength(2);
      }
    });

    it('[White-Box Falsification] D35-WF01 (v2.3): ひし形 tempId DAG の厳密トポロジカル順序・非オブジェクト temporalExpression 拒否・targetRefId 省略時の targetNodeId 自己参照拒否を保証する', () => {
      const diamondPlan = aiConsultantToolEngine.planProposalBatchExecutionOrder([
        {
          proposalId: 'P-LEAF',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 'leaf',
          payload: {
            kind: 'create-node',
            nodeKind: 'fact',
            tempId: 'tmp-leaf',
            title: '末尾事象',
            temporalExpression: {
              kind: 'between',
              lower: { kind: 'entity', refId: 'tmp-left' },
              upper: { kind: 'entity', refId: 'tmp-right' },
            },
          },
        },
        {
          proposalId: 'P-RIGHT',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 'right',
          payload: {
            kind: 'create-node',
            nodeKind: 'fact',
            tempId: 'tmp-right',
            title: '右事象',
            temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'tmp-root' } },
          },
        },
        {
          proposalId: 'P-LEFT',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 'left',
          payload: {
            kind: 'create-node',
            nodeKind: 'fact',
            tempId: 'tmp-left',
            title: '左事象',
            temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'tmp-root' } },
          },
        },
        {
          proposalId: 'P-ROOT',
          toolName: 'propose_create_node',
          safetyTier: 'standard-graph',
          summary: 'root',
          payload: {
            kind: 'create-node',
            nodeKind: 'fact',
            tempId: 'tmp-root',
            title: '起点事象',
          },
        },
      ]);
      expect(diamondPlan.ok).toBe(true);
      if (diamondPlan.ok) {
        const order = diamondPlan.value.orderedProposalIds;
        expect(order.indexOf('P-ROOT')).toBeLessThan(order.indexOf('P-LEFT'));
        expect(order.indexOf('P-ROOT')).toBeLessThan(order.indexOf('P-RIGHT'));
        expect(order.indexOf('P-LEFT')).toBeLessThan(order.indexOf('P-LEAF'));
        expect(order.indexOf('P-RIGHT')).toBeLessThan(order.indexOf('P-LEAF'));
      }

      for (const badVal of ['2025-10-15', null, [], 123] as const) {
        const badCreate = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'wf-bad-create',
          toolName: 'propose_create_node',
          rawArguments: { nodeKind: 'fact', title: '不正型', temporalExpression: badVal },
        });
        expect(badCreate.ok, `create:${JSON.stringify(badVal)}`).toBe(false);
        if (!badCreate.ok) {
          expect(badCreate.error.code).toBe('INVALID_INPUT');
          expect(badCreate.error.field).toBe('temporalExpression');
        }

        const badUpdate = aiConsultantToolEngine.validateToolCallAndBuildProposal({
          callId: 'wf-bad-update',
          toolName: 'propose_update_node',
          rawArguments: {
            targetNodeId: 'N-1',
            temporalExpression: badVal,
            reason: '不正型更新',
          },
          existingNodeIds: new Set(['N-1']),
        });
        expect(badUpdate.ok, `update:${JSON.stringify(badVal)}`).toBe(false);
        if (!badUpdate.ok) {
          expect(badUpdate.error.code).toBe('INVALID_INPUT');
          expect(badUpdate.error.field).toBe('temporalExpression');
        }
      }

      const selfByNodeIdOnly = aiConsultantToolEngine.validateToolCallAndBuildProposal({
        callId: 'wf-self-nodeid',
        toolName: 'propose_update_node',
        rawArguments: {
          targetNodeId: 'EVT-SELF-ONLY',
          temporalExpression: {
            kind: 'around',
            anchor: { kind: 'entity', refId: 'EVT-SELF-ONLY' },
          },
          reason: 'targetRefId省略時の自己参照',
        },
        existingNodeIds: new Set(['EVT-SELF-ONLY']),
      });
      expect(selfByNodeIdOnly.ok).toBe(false);
      if (!selfByNodeIdOnly.ok) {
        expect(selfByNodeIdOnly.error.code).toBe('INVALID_INPUT');
        expect(selfByNodeIdOnly.error.field).toBe('temporalExpression');
      }
    });
  });
});
