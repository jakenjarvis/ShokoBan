/**
 * v2.0 (REQ-161, REQ-162) useAiLegalSlice バグ修正 6 点・tempId 一括解決・単一トランザクション＆バッチ Undo テスト（Phase 5 Red）
 * 対象ケース: SLICE-AI-C01..C04, SLICE-AI-F01..F02
 */
import { describe, expect, it } from 'vitest';
import type { AiWriteProposal } from '../../domain/ai/aiConsultantToolEngine.contract';
import type { CaseRecord } from '../contracts';
import {
  applyProposalsBatchToCaseRecord,
  applyProposalToCaseRecord,
  buildCaseReadSnapshot,
  undoProposalOnCaseRecord,
  undoProposalsBatchOnCaseRecord,
} from '../slices/useAiLegalSlice';

function makeEmptyCase(): CaseRecord {
  return {
    id: 'case-v20',
    title: 'v2.0検証事案',
    disputeType: 'real-estate-lease-management',
    summary: '初期',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-04-01T00:00:00.000Z',
    updatedAtIso: '2026-04-01T00:00:00.000Z',
    revision: 1,
    actors: [],
    pseudonymRules: [],
    evidences: [],
    documents: [],
    messages: [],
    agreements: [],
    transactions: [],
    allocations: [],
    timelineEvents: [],
    contexts: [],
    deadlines: [],
    claims: [],
    graphNodes: [],
    graphEdges: [],
    lawRefs: [],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
  };
}

describe('v2.0 useAiLegalSlice バグ修正 ＆ 単一トランザクションバッチ処理 (REQ-161, REQ-162)', () => {
  it('SLICE-AI-C01: deadlineCategory/scheduleType/transactionKind/involvedActorIds/補完項目を保存しロスレス Undo する', () => {
    let cur = makeEmptyCase();

    const deadlineProp: AiWriteProposal = {
      proposalId: 'p-ddl',
      toolName: 'propose_create_node',
      safetyTier: 'standard-graph',
      summary: '時効期限',
      payload: {
        kind: 'create-node',
        nodeKind: 'deadline',
        title: '損害賠償時効',
        dueDateYmd: '2029-04-01',
        deadlineCategory: 'statute-of-limitations',
      },
    };
    const r1 = applyProposalToCaseRecord(cur, deadlineProp, '2026-05-01T00:00:00.000Z');
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    cur = r1.value.nextCase;
    expect(cur.deadlines[0]?.category).toBe('statute-of-limitations');

    const agrProp: AiWriteProposal = {
      proposalId: 'p-agr',
      toolName: 'propose_create_node',
      safetyTier: 'standard-graph',
      summary: '定期支払合意',
      payload: {
        kind: 'create-node',
        nodeKind: 'agreement',
        title: '月額賃料合意',
        scheduleType: 'monthly-recurring',
        endDateYmd: '2027-03-31',
        amountYen: 120000,
      },
    };
    const r2 = applyProposalToCaseRecord(cur, agrProp, '2026-05-01T00:00:00.000Z');
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    cur = r2.value.nextCase;
    expect(cur.agreements[0]?.scheduleType).toBe('monthly-recurring');
    expect(cur.agreements[0]?.maturityDateYmd).toBe('2027-03-31');

    const txProp: AiWriteProposal = {
      proposalId: 'p-tx',
      toolName: 'propose_create_node',
      safetyTier: 'standard-graph',
      summary: '実績支払',
      payload: {
        kind: 'create-node',
        nodeKind: 'transaction',
        title: '修繕費支払',
        transactionKind: 'actual-payment',
        amountYen: 50000,
      },
    };
    const r3 = applyProposalToCaseRecord(cur, txProp, '2026-05-01T00:00:00.000Z');
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    cur = r3.value.nextCase;
    expect(cur.transactions[0]?.kind).toBe('actual-payment');

    // actor + fact + document + law-node with tempId/involvedActorIds/endDateYmd/partySide
    const actorRes = applyProposalToCaseRecord(
      cur,
      {
        proposalId: 'p-act',
        toolName: 'propose_create_node',
        safetyTier: 'standard-graph',
        summary: '人物',
        payload: {
          kind: 'create-node',
          nodeKind: 'actor',
          tempId: 'tmp-a-single',
          title: '貸主A',
          roleLabel: '貸主',
          partySide: 'opponent',
        },
      },
      '2026-05-01T00:00:00.000Z',
    );
    expect(actorRes.ok).toBe(true);
    if (!actorRes.ok) return;
    cur = actorRes.value.nextCase;
    const actId = cur.actors[0]!.id;

    const docRes = applyProposalToCaseRecord(
      cur,
      {
        proposalId: 'p-doc',
        toolName: 'propose_create_node',
        safetyTier: 'standard-graph',
        summary: '作成文書',
        payload: {
          kind: 'create-node',
          nodeKind: 'document',
          tempId: 'tmp-doc-1',
          title: '修繕要求書案',
          description: '# 内容',
          involvedActorIds: [actId],
        },
      },
      '2026-05-01T00:00:00.000Z',
    );
    expect(docRes.ok).toBe(true);
    if (!docRes.ok) return;
    cur = docRes.value.nextCase;
    expect(cur.documents[0]?.involvedActorIds).toEqual([actId]);
    expect(
      docRes.value.undoRef && 'resolvedTempId' in docRes.value.undoRef
        ? docRes.value.undoRef.resolvedTempId
        : undefined,
    ).toBe('tmp-doc-1');

    const lawRes = applyProposalToCaseRecord(
      cur,
      {
        proposalId: 'p-law',
        toolName: 'propose_create_node',
        safetyTier: 'standard-graph',
        summary: '条文',
        payload: {
          kind: 'create-law-node',
          nodeKind: 'law',
          tempId: 'tmp-law-1',
          title: '民法606条',
          lawId: '129AC0000000089',
          lawNum: '明治二十九年法律第八十九号',
          lawTitle: '民法',
          lawOfficialAttribution: '出典：e-Gov法令検索（民法）',
          description: '賃貸人の修繕義務',
        },
      },
      '2026-05-01T00:00:00.000Z',
    );
    expect(lawRes.ok).toBe(true);
    if (!lawRes.ok) return;
    cur = lawRes.value.nextCase;
    expect(
      lawRes.value.undoRef && 'resolvedTempId' in lawRes.value.undoRef
        ? lawRes.value.undoRef.resolvedTempId
        : undefined,
    ).toBe('tmp-law-1');

    const agrNodeId = cur.graphNodes.find((n) => n.type === 'agreement')!.id;
    const updAgrRes = applyProposalToCaseRecord(
      cur,
      {
        proposalId: 'p-upd-agr',
        toolName: 'propose_update_node',
        safetyTier: 'standard-graph',
        summary: '合意終了日更新',
        payload: {
          kind: 'update-node',
          targetNodeId: agrNodeId,
          endDateYmd: '2028-03-31',
          reason: '更新合意',
        },
      },
      '2026-05-02T00:00:00.000Z',
    );
    expect(updAgrRes.ok).toBe(true);
    if (!updAgrRes.ok) return;
    expect(updAgrRes.value.nextCase.agreements[0]?.maturityDateYmd).toBe('2028-03-31');
    const undoneAgr = undoProposalOnCaseRecord(
      updAgrRes.value.nextCase,
      {
        proposal: {
          proposalId: 'p-upd-agr',
          toolName: 'propose_update_node',
          safetyTier: 'standard-graph',
          summary: '合意終了日更新',
          payload: {
            kind: 'update-node',
            targetNodeId: agrNodeId,
            endDateYmd: '2028-03-31',
            reason: '更新合意',
          },
        },
        status: 'applied',
        undoRef: updAgrRes.value.undoRef,
      },
      '2026-05-03T00:00:00.000Z',
    );
    expect(undoneAgr.ok).toBe(true);
    if (!undoneAgr.ok) return;
    expect(undoneAgr.value.agreements[0]?.maturityDateYmd).toBe('2027-03-31');
    cur = undoneAgr.value;

    const factRes = applyProposalToCaseRecord(
      cur,
      {
        proposalId: 'p-fact',
        toolName: 'propose_create_node',
        safetyTier: 'standard-graph',
        summary: '漏水継続',
        payload: {
          kind: 'create-node',
          nodeKind: 'fact',
          title: '漏水継続',
          occurredAt: '2026-04-01',
          endDateYmd: '2026-04-10',
          partySide: 'self',
          involvedActorIds: [actId],
        },
      },
      '2026-05-01T00:00:00.000Z',
    );
    expect(factRes.ok).toBe(true);
    if (!factRes.ok) return;
    cur = factRes.value.nextCase;
    const factNodeId = cur.graphNodes.find((n) => n.type === 'fact')!.id;
    expect(cur.timelineEvents[0]?.involvedActorIds).toEqual([actId]);
    expect(cur.timelineEvents[0]?.endDateYmd).toBe('2026-04-10');
    expect(cur.timelineEvents[0]?.partySide).toBe('self');

    // update-node & lossless undo
    const updRes = applyProposalToCaseRecord(
      cur,
      {
        proposalId: 'p-upd',
        toolName: 'propose_update_node',
        safetyTier: 'standard-graph',
        summary: '更新',
        payload: {
          kind: 'update-node',
          targetNodeId: factNodeId,
          occurredAt: '2026-04-02',
          endDateYmd: '2026-04-20',
          partySide: 'third-party',
          involvedActorIds: [],
          reason: '補正',
        },
      },
      '2026-05-02T00:00:00.000Z',
    );
    expect(updRes.ok).toBe(true);
    if (!updRes.ok) return;
    const updated = updRes.value.nextCase;
    expect(updated.timelineEvents[0]?.occurredAt).toBe('2026-04-02');
    expect(updated.timelineEvents[0]?.endDateYmd).toBe('2026-04-20');
    expect(updated.timelineEvents[0]?.partySide).toBe('third-party');
    expect(updated.timelineEvents[0]?.involvedActorIds).toEqual([]);

    const undone = undoProposalOnCaseRecord(
      updated,
      {
        proposal: {
          proposalId: 'p-upd',
          toolName: 'propose_update_node',
          safetyTier: 'standard-graph',
          summary: '更新',
          payload: {
            kind: 'update-node',
            targetNodeId: factNodeId,
            occurredAt: '2026-04-02',
            endDateYmd: '2026-04-20',
            partySide: 'third-party',
            involvedActorIds: [],
            reason: '補正',
          },
        },
        status: 'applied',
        undoRef: updRes.value.undoRef,
      },
      '2026-05-03T00:00:00.000Z',
    );
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.value.timelineEvents[0]?.occurredAt).toBe('2026-04-01');
    expect(undone.value.timelineEvents[0]?.endDateYmd).toBe('2026-04-10');
    expect(undone.value.timelineEvents[0]?.partySide).toBe('self');
    expect(undone.value.timelineEvents[0]?.involvedActorIds).toEqual([actId]);
  });

  it('SLICE-AI-C02 / C03 / F01 / F02: 逆順入力の tempId トポロジカル一括適用（法令・update-node tempActorId含む）・安全ティア隔離・元LLM順配列の逆トポロジカルバッチ Undo', () => {
    const base = makeEmptyCase();
    const proposals: AiWriteProposal[] = [
      {
        proposalId: 'p-edge-law',
        toolName: 'propose_connect_edge',
        safetyTier: 'standard-graph',
        summary: '法令根拠接続',
        payload: {
          kind: 'connect-edge',
          fromNodeId: 'tmp-l1',
          toNodeId: 'tmp-c1',
          edgeType: 'supports',
        },
      },
      {
        proposalId: 'p-edge',
        toolName: 'propose_connect_edge',
        safetyTier: 'standard-graph',
        summary: '接続',
        payload: {
          kind: 'connect-edge',
          fromNodeId: 'tmp-f1',
          toNodeId: 'tmp-c1',
          edgeType: 'supports',
        },
      },
      {
        proposalId: 'p-upd-fact',
        toolName: 'propose_update_node',
        safetyTier: 'standard-graph',
        summary: '事実の関与人物補完',
        payload: {
          kind: 'update-node',
          targetNodeId: 'tmp-f1',
          involvedActorIds: ['tmp-a1'],
          reason: '人物紐付',
        },
      },
      {
        proposalId: 'p-fact',
        toolName: 'propose_create_node',
        safetyTier: 'standard-graph',
        summary: '事実',
        payload: {
          kind: 'create-node',
          nodeKind: 'fact',
          tempId: 'tmp-f1',
          title: '漏水発生',
          involvedActorIds: ['tmp-a1'],
        },
      },
      {
        proposalId: 'p-claim',
        toolName: 'propose_create_node',
        safetyTier: 'standard-graph',
        summary: '主張',
        payload: {
          kind: 'create-node',
          nodeKind: 'claim',
          tempId: 'tmp-c1',
          title: '修繕請求',
          connectToNodeId: 'tmp-f1',
          connectEdgeType: 'causes',
        },
      },
      {
        proposalId: 'p-law',
        toolName: 'propose_create_node',
        safetyTier: 'standard-graph',
        summary: '法令',
        payload: {
          kind: 'create-law-node',
          nodeKind: 'law',
          tempId: 'tmp-l1',
          title: '民法606条',
          lawId: '129AC0000000089',
          lawNum: '明治二十九年法律第八十九号',
          lawTitle: '民法',
          lawOfficialAttribution: '出典：e-Gov法令検索（民法）',
          description: '修繕義務',
        },
      },
      {
        proposalId: 'p-actor',
        toolName: 'propose_create_node',
        safetyTier: 'standard-graph',
        summary: '人物',
        payload: {
          kind: 'create-node',
          nodeKind: 'actor',
          tempId: 'tmp-a1',
          title: '賃貸人A',
        },
      },
      {
        proposalId: 'p-del',
        toolName: 'propose_soft_delete_node',
        safetyTier: 'destructive-soft-delete',
        summary: '危険削除',
        payload: { kind: 'soft-delete-node', targetNodeId: 'non-existent', reason: '誤混入テスト' },
      },
    ];

    const batchRes = applyProposalsBatchToCaseRecord(base, proposals, '2026-05-01T00:00:00.000Z');
    expect(batchRes.ok).toBe(true);
    if (!batchRes.ok) return;
    expect(batchRes.value.appliedCount).toBe(7);
    expect(batchRes.value.skippedCount).toBe(1);
    const createdActor = batchRes.value.nextCase.actors[0];
    const createdFact = batchRes.value.nextCase.timelineEvents[0];
    expect(createdActor).toBeDefined();
    expect(createdFact?.involvedActorIds).toEqual([createdActor!.id]);
    expect(
      batchRes.value.nextCase.graphEdges.every(
        (e) => !e.sourceId.startsWith('tmp-') && !e.targetId.startsWith('tmp-'),
      ),
    ).toBe(true);
    expect(batchRes.value.nextCase.lawRefs).toHaveLength(1);

    // Reverse batch undo given RAW LLM order (actor FIRST, edge LAST -> naive reverse deletes actor before update/edge!)
    const byId = new Map(batchRes.value.appliedRecords.map((r) => [r.proposal.proposalId, r]));
    const rawOrderRecords = [
      byId.get('p-actor')!,
      byId.get('p-law')!,
      byId.get('p-claim')!,
      byId.get('p-fact')!,
      byId.get('p-upd-fact')!,
      byId.get('p-edge')!,
      byId.get('p-edge-law')!,
    ];
    const undoneRes = undoProposalsBatchOnCaseRecord(
      batchRes.value.nextCase,
      rawOrderRecords,
      '2026-05-02T00:00:00.000Z',
    );
    expect(undoneRes.ok).toBe(true);
    if (!undoneRes.ok) return;
    expect(undoneRes.value.nextCase.graphEdges).toHaveLength(0);
    expect(undoneRes.value.nextCase.graphNodes).toHaveLength(0);
    expect(undoneRes.value.nextCase.actors).toHaveLength(0);
    expect(undoneRes.value.nextCase.lawRefs).toHaveLength(0);

    // Dangling tempId single edge is rejected safely
    const dangling = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-bad',
        toolName: 'propose_connect_edge',
        safetyTier: 'standard-graph',
        summary: '不正',
        payload: {
          kind: 'connect-edge',
          fromNodeId: 'tmp-ghost',
          toNodeId: 'tmp-ghost2',
          edgeType: 'supports',
        },
      },
      '2026-05-01T00:00:00.000Z',
    );
    expect(dangling.ok).toBe(false);
  });

  it('SLICE-AI-C04: buildCaseReadSnapshot は旧 120/25 件ハード上限を撤廃し existingEdges を完全供給する', () => {
    const base = makeEmptyCase();
    const graphNodes = Array.from({ length: 250 }, (_, i) => ({
      id: `N-${i}`,
      refId: `EVT-${i}`,
      type: 'fact' as const,
      label: `契約記録${i}`,
      x: i * 10,
      y: 0,
    }));
    const timelineEvents = Array.from({ length: 250 }, (_, i) => ({
      id: `EVT-${i}`,
      title: `契約記録${i}`,
      description: '詳細',
      occurredAt: '2026-01-01',
      precision: 'date' as const,
      recordedAtIso: '2026-01-01T00:00:00.000Z',
      timelineOrder: String(i + 1).padStart(4, '0'),
      involvedActorIds: [],
      linkedRefs: [],
      auditHistory: [],
    }));
    const bigCase: CaseRecord = {
      ...base,
      graphNodes,
      timelineEvents,
      graphEdges: [
        {
          id: 'E-1',
          sourceId: 'N-0',
          targetId: 'N-1',
          type: 'supports',
          label: '裏付け',
          basisRefs: [],
        },
      ],
    };

    const snap = buildCaseReadSnapshot(bigCase, 'real-name');
    expect(snap.listNodes(undefined, { offset: 0, limit: 250 })).toHaveLength(250);
    expect(snap.searchCase('契約', 80)).toHaveLength(80);
    expect(snap.existingEdges).toHaveLength(1);
    expect(snap.existingEdges?.[0]?.edgeType).toBe('supports');
  });
});
