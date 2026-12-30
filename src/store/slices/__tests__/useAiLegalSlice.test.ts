/**
 * Phase 5: Red Tests — useAiLegalSlice 提案反映 / Undo 純粋状態変換 (REQ-094 Phase 9 NG差戻)
 *
 * 規約準拠:
 * - AAA パターン・1テスト1責務・Fixture 最小化。
 * - update-node 時に graphNodes.label と timelineEvents だけでなく、
 *   claims / actors / documents（非破壊バージョン追記）/ deadlines / agreements / transactions
 *   の更新と Undo 復元を Confirmation / Falsification 両面で検証する。
 * - 原本証跡（E-）不変ガードおよび未存在ノード拒否を維持検証する。
 */
import { describe, expect, it } from 'vitest';
import type { AiWriteProposal } from '../../../domain/ai/aiConsultantToolEngine.contract';
import { certifiedMailFormatter } from '../../../domain/output/certifiedMailFormatter';
import type { CaseRecord } from '../../contracts';
import {
  appendPendingUserMessageToSession,
  applyProposalToCaseRecord,
  archiveAndCreateNewAiSession,
  buildCaseReadSnapshot,
  deleteAiConsultantSession,
  ensureAiConsultantSessions,
  filterBatchApplicableProposalIds,
  resolveAiConsultantTurnInSession,
  shouldAutoApplyProposal,
  switchActiveAiSession,
  undoProposalOnCaseRecord,
} from '../useAiLegalSlice';

const BASE_NOW = '2026-05-01T10:00:00.000Z';
const UNDO_NOW = '2026-05-01T10:05:00.000Z';

function makeBaseCase(overrides: Partial<CaseRecord> = {}): CaseRecord {
  return {
    id: 'case_001',
    title: 'テスト事案',
    disputeType: 'loan',
    summary: '',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-04-01T00:00:00.000Z',
    updatedAtIso: '2026-04-01T00:00:00.000Z',
    revision: 1,
    actors: [
      {
        id: 'ACT-001',
        scope: 'case',
        caseId: 'case_001',
        kind: 'person',
        realName: '旧氏名',
        aliasName: '当事者A',
        roleLabel: '契約相手',
        chatAliases: [],
        notes: '旧メモ',
        createdAtIso: '2026-04-01T00:00:00.000Z',
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      },
    ],
    pseudonymRules: [],
    evidences: [
      {
        id: 'E-001',
        title: '原本契約書',
        category: 'contract',
        fileName: 'contract.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        hashes: { sha256: 'a'.repeat(64), sha512: 'b'.repeat(128) },
        storageProvider: 'indexeddb-local',
        ocrText: '原本テキスト',
        subAnchors: [],
        recipe: {
          evidenceId: 'E-001',
          stripExifOnExport: true,
          layoutMode: 'raw-a4-sequential',
          redactions: [],
          highlights: [],
        },
        recordedAtIso: '2026-04-01T00:00:00.000Z',
      },
    ],
    documents: [
      {
        id: 'DOC-001',
        title: '旧準備書面',
        docKind: 'markdown',
        content: '# 旧本文',
        versions: [
          {
            version: 1,
            savedAtIso: '2026-04-01T00:00:00.000Z',
            summary: '初版',
            content: '# 旧本文',
          },
        ],
        linkedRefs: [],
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      },
    ],
    messages: [],
    agreements: [
      {
        id: 'AGR-001',
        title: '旧契約名',
        startDateYmd: '2026-04-01',
        totalInstallments: 1,
        dueDayOfMonth: 25,
        amountYen: 100000,
        annualInterestRateBps: 300,
      },
    ],
    transactions: [
      {
        id: 'TX-20260401-0001',
        kind: 'one-time',
        actualDateYmd: '2026-04-01',
        recordedAtIso: '2026-04-01T00:00:00.000Z',
        amountYen: 50000,
        memo: '旧取引メモ',
      },
    ],
    allocations: [],
    timelineEvents: [
      {
        id: 'EVT-20260401-0001',
        title: '旧出来事',
        description: '旧出来事詳細',
        occurredAt: '2026-04-01',
        precision: 'date',
        recordedAtIso: '2026-04-01T00:00:00.000Z',
        timelineOrder: 'm0',
        involvedActorIds: [],
        linkedRefs: [],
        auditHistory: [],
      },
    ],
    deadlines: [
      {
        id: 'DDL-20260501-001',
        title: '旧期限名',
        dueDateYmd: '2026-05-01',
        category: 'notice-response',
      },
    ],
    claims: [
      {
        claimId: 'CLM-001',
        side: 'self-claim',
        title: '旧主張名',
        statement: '旧主張本文',
        admissionStatus: 'unknown',
        referenceDateYmd: '2026-04-01',
        linkedRefs: [],
        createdAtIso: '2026-04-01T00:00:00.000Z',
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      },
    ],
    graphNodes: [
      { id: 'n_ev', refId: 'E-001', type: 'evidence', label: '原本契約書', x: 0, y: 0 },
      { id: 'n_evt', refId: 'EVT-20260401-0001', type: 'fact', label: '旧出来事', x: 100, y: 0 },
      { id: 'n_clm', refId: 'CLM-001', type: 'claim', label: '旧主張名', x: 200, y: 0 },
      { id: 'n_act', refId: 'ACT-001', type: 'actor', label: '旧氏名', x: 300, y: 0 },
      { id: 'n_doc', refId: 'DOC-001', type: 'document', label: '旧準備書面', x: 400, y: 0 },
      {
        id: 'n_ddl',
        refId: 'DDL-20260501-001',
        type: 'deadline',
        label: '旧期限名',
        x: 500,
        y: 0,
      },
      { id: 'n_agr', refId: 'AGR-001', type: 'agreement', label: '旧契約名', x: 600, y: 0 },
      {
        id: 'n_tx',
        refId: 'TX-20260401-0001',
        type: 'transaction',
        label: '旧取引ラベル',
        x: 700,
        y: 0,
      },
    ],
    graphEdges: [],
    lawRefs: [],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
    ...overrides,
  };
}

function makeUpdateProposal(
  targetNodeId: string,
  targetRefId: string,
  title: string | undefined,
  description: string | undefined,
  reason = 'ヒアリング結果の反映',
): AiWriteProposal {
  return {
    proposalId: 'prop_001',
    toolName: 'propose_update_node',
    safetyTier: 'standard-graph',
    summary: 'ノード更新提案',
    payload: {
      kind: 'update-node',
      targetNodeId,
      targetRefId,
      ...(title !== undefined ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      reason,
    },
  };
}

describe('useAiLegalSlice applyProposalToCaseRecord / undoProposalOnCaseRecord (REQ-094)', () => {
  it('[Confirmation] fact (timelineEvent) の更新で auditHistory 追記と Undo 復元ができる', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal('n_evt', 'EVT-20260401-0001', '新出来事', '新出来事詳細');

    const applied = applyProposalToCaseRecord(base, proposal, BASE_NOW, 's1');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const updatedEvent = applied.value.nextCase.timelineEvents[0];
    expect(updatedEvent.title).toBe('新出来事');
    expect(updatedEvent.description).toBe('新出来事詳細');
    expect(updatedEvent.auditHistory).toHaveLength(2);
    expect(applied.value.nextCase.graphNodes.find((n) => n.id === 'n_evt')?.label).toBe('新出来事');

    const reverted = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
    expect(reverted.timelineEvents[0].title).toBe('旧出来事');
    expect(reverted.timelineEvents[0].description).toBe('旧出来事詳細');
    expect(reverted.graphNodes.find((n) => n.id === 'n_evt')?.label).toBe('旧出来事');
  });

  it('[Confirmation] claim の title / statement / updatedAtIso を更新し Undo で完全復元する', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal('n_clm', 'CLM-001', '新主張名', '新主張本文');

    const applied = applyProposalToCaseRecord(base, proposal, BASE_NOW, 's2');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const updatedClaim = applied.value.nextCase.claims?.[0];
    expect(updatedClaim?.title).toBe('新主張名');
    expect(updatedClaim?.statement).toBe('新主張本文');
    expect(updatedClaim?.updatedAtIso).toBe(BASE_NOW);
    expect(applied.value.nextCase.graphNodes.find((n) => n.id === 'n_clm')?.label).toBe('新主張名');

    const reverted = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
    expect(reverted.claims?.[0].title).toBe('旧主張名');
    expect(reverted.claims?.[0].statement).toBe('旧主張本文');
    expect(reverted.claims?.[0].updatedAtIso).toBe('2026-04-01T00:00:00.000Z');
    expect(reverted.graphNodes.find((n) => n.id === 'n_clm')?.label).toBe('旧主張名');
  });

  it('[Confirmation] actor の realName / notes / updatedAtIso を更新し Undo で完全復元する', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal('n_act', 'ACT-001', '新氏名', '新メモ');

    const applied = applyProposalToCaseRecord(base, proposal, BASE_NOW, 's3');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const updatedActor = applied.value.nextCase.actors[0];
    expect(updatedActor.realName).toBe('新氏名');
    expect(updatedActor.notes).toBe('新メモ');
    expect(updatedActor.updatedAtIso).toBe(BASE_NOW);
    expect(applied.value.nextCase.graphNodes.find((n) => n.id === 'n_act')?.label).toBe('新氏名');

    const reverted = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
    expect(reverted.actors[0].realName).toBe('旧氏名');
    expect(reverted.actors[0].notes).toBe('旧メモ');
    expect(reverted.actors[0].updatedAtIso).toBe('2026-04-01T00:00:00.000Z');
    expect(reverted.graphNodes.find((n) => n.id === 'n_act')?.label).toBe('旧氏名');
  });

  it('[Confirmation] document の title / content を非破壊バージョン追記で更新し Undo で本文とタイトルを復元する', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal('n_doc', 'DOC-001', '新準備書面', '# 追記済み本文');

    const applied = applyProposalToCaseRecord(base, proposal, BASE_NOW, 's4');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const updatedDoc = applied.value.nextCase.documents[0];
    expect(updatedDoc.title).toBe('新準備書面');
    expect(updatedDoc.content).toBe('# 追記済み本文');
    expect(updatedDoc.updatedAtIso).toBe(BASE_NOW);
    expect(updatedDoc.versions).toHaveLength(2);
    expect(updatedDoc.versions[1].version).toBe(2);
    expect(updatedDoc.versions[1].content).toBe('# 追記済み本文');
    expect(updatedDoc.versions[1].summary).toContain('AI提案反映');

    const reverted = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
    expect(reverted.documents[0].title).toBe('旧準備書面');
    expect(reverted.documents[0].content).toBe('# 旧本文');
    expect(reverted.documents[0].updatedAtIso).toBe('2026-04-01T00:00:00.000Z');
    expect(reverted.graphNodes.find((n) => n.id === 'n_doc')?.label).toBe('旧準備書面');
    expect(reverted.documents[0].versions.length).toBeGreaterThanOrEqual(2);
  });

  it('[Confirmation] deadline の title を更新し Undo で完全復元する', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal('n_ddl', 'DDL-20260501-001', '新期限名', undefined);

    const applied = applyProposalToCaseRecord(base, proposal, BASE_NOW, 's5');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    expect(applied.value.nextCase.deadlines[0].title).toBe('新期限名');
    expect(applied.value.nextCase.graphNodes.find((n) => n.id === 'n_ddl')?.label).toBe('新期限名');

    const reverted = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
    expect(reverted.deadlines[0].title).toBe('旧期限名');
    expect(reverted.graphNodes.find((n) => n.id === 'n_ddl')?.label).toBe('旧期限名');
  });

  it('[Confirmation] agreement の title を更新し Undo で完全復元する', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal('n_agr', 'AGR-001', '新契約名', undefined);

    const applied = applyProposalToCaseRecord(base, proposal, BASE_NOW, 's6');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    expect(applied.value.nextCase.agreements[0].title).toBe('新契約名');
    expect(applied.value.nextCase.graphNodes.find((n) => n.id === 'n_agr')?.label).toBe('新契約名');

    const reverted = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
    expect(reverted.agreements[0].title).toBe('旧契約名');
    expect(reverted.graphNodes.find((n) => n.id === 'n_agr')?.label).toBe('旧契約名');
  });

  it('[Confirmation] transaction の memo とラベルを更新し Undo で完全復元する', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal(
      'n_tx',
      'TX-20260401-0001',
      '新取引ラベル',
      '振込名義確認済み',
    );

    const applied = applyProposalToCaseRecord(base, proposal, BASE_NOW, 's7');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    expect(applied.value.nextCase.transactions[0].memo).toBe('振込名義確認済み');
    expect(applied.value.nextCase.graphNodes.find((n) => n.id === 'n_tx')?.label).toBe(
      '新取引ラベル',
    );

    const reverted = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
    expect(reverted.transactions[0].memo).toBe('旧取引メモ');
    expect(reverted.graphNodes.find((n) => n.id === 'n_tx')?.label).toBe('旧取引ラベル');
  });

  it('[Confirmation] title を省略して description のみ更新した場合、既存タイトルを保持する', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal('n_clm', 'CLM-001', undefined, '補足のみ更新');

    const applied = applyProposalToCaseRecord(base, proposal, BASE_NOW, 's8');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    expect(applied.value.nextCase.claims?.[0].title).toBe('旧主張名');
    expect(applied.value.nextCase.claims?.[0].statement).toBe('補足のみ更新');
    expect(applied.value.nextCase.graphNodes.find((n) => n.id === 'n_clm')?.label).toBe('旧主張名');
  });

  it('[Falsification] 原本証跡（E-）ノードへの更新提案は不変保全のため INVALID_INPUT で拒否する', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal('n_ev', 'E-001', '改ざんタイトル', '改ざん本文');

    const applied = applyProposalToCaseRecord(base, proposal, UNDO_NOW, 's9');
    expect(applied.ok).toBe(false);
    if (!applied.ok) {
      expect(applied.error.code).toBe('INVALID_INPUT');
    }
  });

  it('[Falsification] 存在しないノードIDへの更新提案は INVALID_INPUT で拒否する', () => {
    const base = makeBaseCase();
    const proposal = makeUpdateProposal('n_missing', 'CLM-999', '存在しない', 'テスト');

    const applied = applyProposalToCaseRecord(base, proposal, UNDO_NOW, 's10');
    expect(applied.ok).toBe(false);
    if (!applied.ok) {
      expect(applied.error.code).toBe('INVALID_INPUT');
    }
  });
});

describe('useAiLegalSlice v1.3 multi-session, immediate reflection, archive & compaction helpers (REQ-099 / REQ-100)', () => {
  it('[Confirmation] SLICE-C01: レガシー aiConsultantThread を無欠損で aiConsultantSessions[0] へ自動移行する', () => {
    const legacyCase = makeBaseCase({
      aiConsultantThread: [
        {
          id: 'legacy-1',
          role: 'user',
          content: '過去の相談内容',
          createdAtIso: '2026-04-01T09:00:00.000Z',
        },
        {
          id: 'legacy-2',
          role: 'assistant',
          content: '過去の回答内容',
          createdAtIso: '2026-04-01T09:01:00.000Z',
        },
      ],
    });

    const migrated = ensureAiConsultantSessions(legacyCase, BASE_NOW);
    expect(migrated.migrated).toBe(true);
    expect(migrated.sessions).toHaveLength(1);
    expect(migrated.activeSessionId).toBe(migrated.sessions[0]?.sessionId);
    expect(migrated.sessions[0]?.messages).toHaveLength(2);
    expect(migrated.sessions[0]?.messages[0]?.content).toBe('過去の相談内容');
    expect(migrated.sessions[0]?.messages[1]?.content).toBe('過去の回答内容');
  });

  it('[Confirmation] SLICE-C02: 送信直後に deliveryStatus=sending のユーザー発言を追記し、成功後に sent＋アシスタント応答を反映する', () => {
    const base = makeBaseCase();
    const pending = appendPendingUserMessageToSession(
      base,
      'msg_u1',
      '敷金の争点を整理して',
      BASE_NOW,
    );
    const activeId = pending.activeAiConsultantSessionId ?? '';
    const pendingSess = pending.aiConsultantSessions?.find((s) => s.sessionId === activeId);
    expect(pendingSess?.messages).toHaveLength(1);
    expect(pendingSess?.messages[0]).toMatchObject({
      id: 'msg_u1',
      role: 'user',
      content: '敷金の争点を整理して',
      deliveryStatus: 'sending',
    });

    const resolved = resolveAiConsultantTurnInSession(
      pending,
      'msg_u1',
      {
        ok: true,
        assistantMessage: {
          id: 'msg_a1',
          role: 'assistant',
          content: '争点を整理しました。',
          createdAtIso: UNDO_NOW,
          deliveryStatus: 'sent',
        },
      },
      UNDO_NOW,
    );
    const resolvedSess = resolved.aiConsultantSessions?.find((s) => s.sessionId === activeId);
    expect(resolvedSess?.messages).toHaveLength(2);
    expect(resolvedSess?.messages[0]?.deliveryStatus).toBe('sent');
    expect(resolvedSess?.messages[1]?.id).toBe('msg_a1');
  });

  it('[Confirmation] SLICE-C03: アーカイブ新規作成・Compaction引き継ぎ・切替再開・過去ログスナップショット3種が全セッションを参照する', () => {
    const started = appendPendingUserMessageToSession(
      makeBaseCase(),
      'msg_u1',
      '初回ヒアリング敷金トラブル',
      BASE_NOW,
    );
    const oldSessionId = started.activeAiConsultantSessionId ?? '';
    const archived = archiveAndCreateNewAiSession(started, 'sess_new', UNDO_NOW, {
      title: '引き継ぎ後の相談',
      handoffSummary: '前回は退去立会日の争点まで確認済',
      compactedFromSessionId: oldSessionId,
    });

    expect(archived.activeAiConsultantSessionId).toBe('sess_new');
    expect(archived.aiConsultantSessions).toHaveLength(2);
    expect(archived.aiConsultantSessions?.find((s) => s.sessionId === oldSessionId)?.archived).toBe(
      true,
    );
    const nextSess = archived.aiConsultantSessions?.find((s) => s.sessionId === 'sess_new');
    expect(nextSess?.handoffSummary).toBe('前回は退去立会日の争点まで確認済');
    expect(nextSess?.compactedFromSessionId).toBe(oldSessionId);

    const snapshot = buildCaseReadSnapshot(archived);
    expect(snapshot.listChatSessions?.(10)).toHaveLength(2);
    expect(snapshot.searchChatLogs?.('敷金トラブル', undefined, 10).length).toBeGreaterThan(0);
    const oldSlice = snapshot.getChatSessionMessages?.(oldSessionId, 0, 10);
    expect(oldSlice).toBeDefined();

    const resumed = switchActiveAiSession(archived, oldSessionId);
    expect(resumed.activeAiConsultantSessionId).toBe(oldSessionId);
  });

  it('[Falsification] SLICE-F01: 失敗時はユーザー発言が消滅せず deliveryStatus=failed + deliveryError で残り、アクティブ削除時は別セッションまたは新規空セッションへ退避する', () => {
    const pending = appendPendingUserMessageToSession(
      makeBaseCase(),
      'msg_u_fail',
      '失敗する質問',
      BASE_NOW,
    );
    const failed = resolveAiConsultantTurnInSession(
      pending,
      'msg_u_fail',
      { ok: false, errorMessage: '接続タイムアウト' },
      UNDO_NOW,
    );
    const sid1 = failed.activeAiConsultantSessionId ?? '';
    const failMsg = failed.aiConsultantSessions?.find((s) => s.sessionId === sid1)?.messages[0];
    expect(failMsg).toMatchObject({
      id: 'msg_u_fail',
      content: '失敗する質問',
      deliveryStatus: 'failed',
      deliveryError: '接続タイムアウト',
    });

    const withSecond = archiveAndCreateNewAiSession(failed, 'sess_2', UNDO_NOW);
    const afterDeleteActive = deleteAiConsultantSession(withSecond, 'sess_2', 'sess_fb', UNDO_NOW);
    expect(afterDeleteActive.aiConsultantSessions).toHaveLength(1);
    expect(afterDeleteActive.activeAiConsultantSessionId).toBe(sid1);

    const afterDeleteLast = deleteAiConsultantSession(
      afterDeleteActive,
      sid1,
      'sess_empty',
      UNDO_NOW,
    );
    expect(afterDeleteLast.aiConsultantSessions).toHaveLength(1);
    expect(afterDeleteLast.activeAiConsultantSessionId).toBe('sess_empty');
  });
});

describe('v1.4 (REQ-102 / REQ-103): 2段階安全策・6種Discriminated Union Undo・下書き分離', () => {
  it('[Confirmation] SLICE-C04: autoApply有効時でも explicit-approval-required は絶対に自動適用されない', () => {
    const standardProposal: AiWriteProposal = {
      proposalId: 'p-std',
      toolName: 'propose_create_node',
      safetyTier: 'standard-graph',
      summary: '事実ノード追加',
      payload: { kind: 'create-node', nodeKind: 'fact', title: '新事実' },
    };
    const explicitProposal: AiWriteProposal = {
      proposalId: 'p-exp',
      toolName: 'propose_select_court',
      safetyTier: 'explicit-approval-required',
      summary: '裁判所変更',
      payload: {
        kind: 'select-court',
        selection: { mode: 'preset', presetName: '東京地方裁判所' },
        resolvedCourt: {
          mode: 'preset',
          courtName: '東京地方裁判所',
          courtKind: 'district-main',
          prefecture: '東京都',
          postageHintYen: 6000,
          jurisdictionMemo: '',
          officialLookupUrl: 'https://www.courts.go.jp/tokyo/index.html',
          disclaimer: '弁護士法72条',
        },
        reason: '通常訴訟管轄',
      },
    };

    expect(shouldAutoApplyProposal(standardProposal, false)).toBe(false);
    expect(shouldAutoApplyProposal(standardProposal, true)).toBe(true);
    expect(shouldAutoApplyProposal(explicitProposal, false)).toBe(false);
    expect(shouldAutoApplyProposal(explicitProposal, true)).toBe(false);
  });

  it('[Confirmation] SLICE-C05 / SLICE-C06: 新設6種提案の適用・1クリックUndo完全復元・書面/e内容証明分離・原本E-不変を保証する', () => {
    const base = makeBaseCase({
      certifiedMailDraft: '旧書面ドラフト',
      pseudonymRules: [
        {
          id: 'rule-1',
          scope: 'case',
          realValue: '山田太郎',
          aliasValue: '旧仮名',
          category: 'person',
        },
      ],
    });
    const originalEvidenceHashes = base.evidences[0].hashes;

    // 1. update-case-meta
    const metaApplied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-meta',
        toolName: 'propose_update_case_meta',
        safetyTier: 'explicit-approval-required',
        summary: '事案メタ更新',
        payload: {
          kind: 'update-case-meta',
          title: '新タイトル',
          summary: '新要約',
          disputeType: 'unpaid-invoice',
          reason: '整理',
        },
      },
      BASE_NOW,
      'm1',
    );
    expect(metaApplied.ok).toBe(true);
    if (metaApplied.ok) {
      expect(metaApplied.value.nextCase.title).toBe('新タイトル');
      expect(metaApplied.value.nextCase.disputeType).toBe('unpaid-invoice');
      const undone = undoProposalOnCaseRecord(
        metaApplied.value.nextCase,
        metaApplied.value.undoRef,
      );
      expect(undone.title).toBe('テスト事案');
      expect(undone.disputeType).toBe('loan');
    }

    // 2. select-court
    const courtApplied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-court',
        toolName: 'propose_select_court',
        safetyTier: 'explicit-approval-required',
        summary: '裁判所変更',
        payload: {
          kind: 'select-court',
          selection: { mode: 'preset', presetName: '大阪地方裁判所' },
          resolvedCourt: {
            mode: 'preset',
            courtName: '大阪地方裁判所',
            courtKind: 'district-main',
            prefecture: '大阪府',
            postageHintYen: 6000,
            jurisdictionMemo: '本店所在地',
            officialLookupUrl: 'https://www.courts.go.jp/osaka/index.html',
            disclaimer: '弁護士法72条',
          },
          reason: '管轄変更',
        },
      },
      BASE_NOW,
      'c1',
    );
    expect(courtApplied.ok).toBe(true);
    if (courtApplied.ok) {
      expect(courtApplied.value.nextCase.targetCourtName).toBe('大阪地方裁判所');
      expect(courtApplied.value.nextCase.targetCourtKind).toBe('district-main');
      const undone = undoProposalOnCaseRecord(
        courtApplied.value.nextCase,
        courtApplied.value.undoRef,
      );
      expect(undone.targetCourtName).toBe('東京簡易裁判所');
    }

    // 3. draft-paper-certified-mail (must not touch eCertifiedMailDraft)
    const paperApplied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-paper',
        toolName: 'propose_draft_certified_mail',
        safetyTier: 'explicit-approval-required',
        summary: '書面ドラフト提案',
        payload: {
          kind: 'draft-paper-certified-mail',
          draftText: '新書面本文',
          maxCharsPerLine: 20,
          maxLinesPerPage: 26,
          totalPages: 1,
          totalCharacters: 5,
          warnings: [],
          reason: '催告案',
        },
      },
      BASE_NOW,
      'pm1',
    );
    expect(paperApplied.ok).toBe(true);
    if (paperApplied.ok) {
      expect(paperApplied.value.nextCase.certifiedMailDraft).toBe('新書面本文');
      expect(paperApplied.value.nextCase.eCertifiedMailDraft).toBeUndefined();
      const undone = undoProposalOnCaseRecord(
        paperApplied.value.nextCase,
        paperApplied.value.undoRef,
      );
      expect(undone.certifiedMailDraft).toBe('旧書面ドラフト');
    }

    // 4. draft-e-certified-mail (must not touch certifiedMailDraft)
    const defaults = certifiedMailFormatter.getDefaultECertifiedMailSettings();
    const draftInput = {
      ...defaults,
      title: '電子請求書',
      documentDateText: '令和8年5月1日',
      sender: { name: '山田太郎', address: '東京都' },
      recipient: { name: '佐藤花子', address: '大阪府' },
      bodyText: '返還を求めます。',
    };
    const planRes = certifiedMailFormatter.evaluateECertifiedMail(draftInput);
    if (planRes.ok) {
      const eMailApplied = applyProposalToCaseRecord(
        base,
        {
          proposalId: 'p-email',
          toolName: 'propose_draft_certified_mail',
          safetyTier: 'explicit-approval-required',
          summary: 'e内容証明ドラフト提案',
          payload: {
            kind: 'draft-e-certified-mail',
            draft: draftInput,
            compliancePlan: planRes.value,
            reason: '電子申請案',
          },
        },
        BASE_NOW,
        'em1',
      );
      expect(eMailApplied.ok).toBe(true);
      if (eMailApplied.ok) {
        expect(eMailApplied.value.nextCase.certifiedMailDraft).toBe('旧書面ドラフト');
        expect(eMailApplied.value.nextCase.eCertifiedMailDraft?.title).toBe('電子請求書');
        const undone = undoProposalOnCaseRecord(
          eMailApplied.value.nextCase,
          eMailApplied.value.undoRef,
        );
        expect(undone.eCertifiedMailDraft).toBeUndefined();
      }
    }

    // 5. upsert-pseudonym-rule
    const ruleApplied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-rule',
        toolName: 'propose_upsert_pseudonym_rule',
        safetyTier: 'explicit-approval-required',
        summary: '仮名ルール更新',
        payload: {
          kind: 'upsert-pseudonym-rule',
          realValue: '山田太郎',
          aliasValue: '新仮名',
          category: 'person',
          reason: '統一',
        },
      },
      BASE_NOW,
      'r1',
    );
    expect(ruleApplied.ok).toBe(true);
    if (ruleApplied.ok) {
      expect(ruleApplied.value.nextCase.pseudonymRules[0].aliasValue).toBe('新仮名');
      const undone = undoProposalOnCaseRecord(
        ruleApplied.value.nextCase,
        ruleApplied.value.undoRef,
      );
      expect(undone.pseudonymRules[0].aliasValue).toBe('旧仮名');
    }

    // 6. update-evidence-presentation-meta (original hashes untouched)
    const evMetaApplied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-ev',
        toolName: 'propose_update_evidence_presentation_meta',
        safetyTier: 'explicit-approval-required',
        summary: '証跡整理メタ更新',
        payload: {
          kind: 'update-evidence-presentation-meta',
          evidenceId: 'E-001',
          title: '整理後タイトル',
          groupKey: 'contracts',
          branchIndex: 2,
          reason: '枝番整理',
        },
      },
      BASE_NOW,
      'ev1',
    );
    expect(evMetaApplied.ok).toBe(true);
    if (evMetaApplied.ok) {
      expect(evMetaApplied.value.nextCase.evidences[0].title).toBe('整理後タイトル');
      expect(evMetaApplied.value.nextCase.evidences[0].groupKey).toBe('contracts');
      expect(evMetaApplied.value.nextCase.evidences[0].branchIndex).toBe(2);
      expect(evMetaApplied.value.nextCase.evidences[0].hashes).toEqual(originalEvidenceHashes);
      const undone = undoProposalOnCaseRecord(
        evMetaApplied.value.nextCase,
        evMetaApplied.value.undoRef,
      );
      expect(undone.evidences[0].title).toBe('原本契約書');
      expect(undone.evidences[0].hashes).toEqual(originalEvidenceHashes);
    }

    // Read snapshot exposes submission & settings without secrets
    const snap = buildCaseReadSnapshot(base);
    expect(snap.existingEvidenceIds?.has('E-001')).toBe(true);
    const subSettings = snap.getSubmissionAndSettings?.();
    expect(subSettings).toBeDefined();
    expect(JSON.stringify(subSettings)).not.toMatch(/apiKey|passcode|token|wrappedMvk/i);
  });

  it('[Confirmation] SLICE-C07: update-evidence-presentation-meta で groupKey: "" を指定すると groupKey がクリアされ Undo で復元される', () => {
    const baseRaw = makeBaseCase();
    const base = {
      ...baseRaw,
      evidences: baseRaw.evidences.map((ev, index) =>
        index === 0 ? { ...ev, groupKey: 'existing-group' } : ev,
      ),
    };

    const cleared = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-ev-clear',
        toolName: 'propose_update_evidence_presentation_meta',
        safetyTier: 'explicit-approval-required',
        summary: 'グループ解除',
        payload: {
          kind: 'update-evidence-presentation-meta',
          evidenceId: 'E-001',
          groupKey: '',
          reason: '単独証跡へ分離',
        },
      },
      BASE_NOW,
      'ev-clear',
    );
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.value.nextCase.evidences[0].groupKey).toBeUndefined();

    const undone = undoProposalOnCaseRecord(cleared.value.nextCase, cleared.value.undoRef);
    expect(undone.evidences[0].groupKey).toBe('existing-group');
  });

  it('[Falsification] SLICE-F02: filterBatchApplicableProposalIds は explicit-approval-required や既処理提案を一括適用対象から必ず除外する', () => {
    const entries = [
      {
        proposal: {
          proposalId: 'p-std-pending',
          toolName: 'propose_create_node' as const,
          safetyTier: 'standard-graph' as const,
          summary: '通常ノード',
          payload: { kind: 'create-node' as const, nodeKind: 'fact' as const, title: '事実' },
        },
        status: 'pending' as const,
      },
      {
        proposal: {
          proposalId: 'p-exp-pending',
          toolName: 'propose_update_case_meta' as const,
          safetyTier: 'explicit-approval-required' as const,
          summary: '事案メタ',
          payload: { kind: 'update-case-meta' as const, title: '新題名', reason: 'r' },
        },
        status: 'pending' as const,
      },
      {
        proposal: {
          proposalId: 'p-std-applied',
          toolName: 'propose_create_node' as const,
          safetyTier: 'standard-graph' as const,
          summary: '適用済み',
          payload: { kind: 'create-node' as const, nodeKind: 'fact' as const, title: '事実2' },
        },
        status: 'applied' as const,
      },
    ];

    const allowed = filterBatchApplicableProposalIds(entries, [
      'p-std-pending',
      'p-exp-pending',
      'p-std-applied',
      'p-missing',
    ]);
    expect(allowed).toEqual(['p-std-pending']);
  });
});

describe('v1.5 (REQ-108 / REQ-110): destructive-soft-delete 3段階安全策・全10ノード種別論理削除＆エッジ非破壊保持・1クリックUndo (SLICE-C07)', () => {
  it('[Confirmation] SLICE-C07a: destructive-soft-delete は autoApply:true 下でも自動適用されず、一括承認対象からも必ず除外される', () => {
    const softDeleteProposal: AiWriteProposal = {
      proposalId: 'p-soft-del',
      toolName: 'propose_soft_delete_node',
      safetyTier: 'destructive-soft-delete',
      summary: 'ノード論理削除',
      payload: {
        kind: 'soft-delete-node',
        targetNodeId: 'n_ev',
        targetRefId: 'E-001',
        reason: '重複ファイル整理',
      },
    };
    const disconnectProposal: AiWriteProposal = {
      proposalId: 'p-disc',
      toolName: 'propose_disconnect_edge',
      safetyTier: 'destructive-soft-delete',
      summary: 'エッジ解除',
      payload: {
        kind: 'disconnect-edge',
        fromNodeId: 'n_ev',
        toNodeId: 'n_evt',
        reason: '誤接続解除',
      },
    };

    expect(shouldAutoApplyProposal(softDeleteProposal, true)).toBe(false);
    expect(shouldAutoApplyProposal(disconnectProposal, true)).toBe(false);

    const allowed = filterBatchApplicableProposalIds(
      [
        {
          proposal: {
            proposalId: 'p-std',
            toolName: 'propose_create_node',
            safetyTier: 'standard-graph',
            summary: '通常',
            payload: { kind: 'create-node', nodeKind: 'fact', title: '事実' },
          },
          status: 'pending',
        },
        { proposal: softDeleteProposal, status: 'pending' },
        { proposal: disconnectProposal, status: 'pending' },
      ],
      ['p-std', 'p-soft-del', 'p-disc'],
    );
    expect(allowed).toEqual(['p-std']);
  });

  it('[Confirmation] SLICE-C07b: soft-delete-node は原本証跡 E- を含む全10ノード種別をゴミ箱へ論理削除（エッジ非破壊保持）し、1クリックUndoで完全復元する', () => {
    const base = makeBaseCase({
      messages: [
        {
          id: 'MSG-001',
          threadId: 'thread-1',
          platform: 'line',
          occurredAtIso: '2026-04-01T00:00:00.000Z',
          secondSeq: 0,
          senderRaw: '当事者A',
          body: 'メッセージ本文',
          fingerprint: 'fp-msg-001',
          status: 'active',
        },
      ],
      lawRefs: [
        {
          snapshot: {
            lawRefId: 'LAW-001',
            lawId: '129AC0000000089',
            lawNum: '明治二十九年法律第八十九号',
            lawTitle: '民法',
            articleNum: '415',
            articleCaption: '第四百十五条',
            paragraphs: ['債務不履行'],
            attribution: '出典：e-Gov法令検索',
          },
          scope: 'case',
          caseId: 'case_001',
          userMemo: '参考条文',
          linkedRefs: [],
          savedAtIso: '2026-04-01T00:00:00.000Z',
        },
      ],
      graphNodes: [
        ...makeBaseCase().graphNodes,
        { id: 'n_msg', refId: 'MSG-001', type: 'message', label: 'LINE発言', x: 800, y: 0 },
        { id: 'n_law', refId: 'LAW-001', type: 'law', label: '民法415条', x: 900, y: 0 },
      ],
      graphEdges: [
        {
          id: 'edge-keep-1',
          sourceId: 'n_ev',
          targetId: 'n_evt',
          type: 'supports',
          label: '裏付け',
          basisRefs: ['E-001'],
        },
      ],
    });

    const targets: readonly [string, string][] = [
      ['n_ev', 'E-001'],
      ['n_doc', 'DOC-001'],
      ['n_evt', 'EVT-20260401-0001'],
      ['n_clm', 'CLM-001'],
      ['n_act', 'ACT-001'],
      ['n_msg', 'MSG-001'],
      ['n_agr', 'AGR-001'],
      ['n_tx', 'TX-20260401-0001'],
      ['n_ddl', 'DDL-20260501-001'],
      ['n_law', 'LAW-001'],
    ];

    for (const [nodeId, refId] of targets) {
      const applied = applyProposalToCaseRecord(
        base,
        {
          proposalId: `p-del-${nodeId}`,
          toolName: 'propose_soft_delete_node',
          safetyTier: 'destructive-soft-delete',
          summary: '論理削除',
          payload: {
            kind: 'soft-delete-node',
            targetNodeId: nodeId,
            targetRefId: refId,
            reason: '整理のためゴミ箱へ移動',
          },
        },
        BASE_NOW,
        nodeId,
      );
      expect(applied.ok).toBe(true);
      if (!applied.ok) continue;

      const trashedNode = applied.value.nextCase.graphNodes.find((n) => n.id === nodeId);
      expect(trashedNode?.softDeleted).toBe(true);
      expect(trashedNode?.deletedAtIso).toBe(BASE_NOW);
      // Edges must be preserved non-destructively!
      expect(applied.value.nextCase.graphEdges).toHaveLength(1);
      expect(applied.value.nextCase.graphEdges[0]?.id).toBe('edge-keep-1');

      const undone = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
      const restoredNode = undone.graphNodes.find((n) => n.id === nodeId);
      expect(restoredNode?.softDeleted).toBeFalsy();
      expect(restoredNode?.deletedAtIso ?? null).toBeNull();
    }
  });

  it('[Confirmation] SLICE-C07c: disconnect-edge で指定エッジを解除し、1クリックUndoで完全復元する', () => {
    const base = makeBaseCase({
      graphEdges: [
        {
          id: 'edge-target',
          sourceId: 'n_ev',
          targetId: 'n_evt',
          type: 'supports',
          label: '裏付け',
          basisRefs: ['E-001'],
        },
      ],
    });

    const applied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-disc-1',
        toolName: 'propose_disconnect_edge',
        safetyTier: 'destructive-soft-delete',
        summary: '接続解除',
        payload: {
          kind: 'disconnect-edge',
          fromNodeId: 'n_ev',
          toNodeId: 'n_evt',
          edgeId: 'edge-target',
          reason: '誤接続の解除',
        },
      },
      BASE_NOW,
      'd1',
    );
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.value.nextCase.graphEdges).toHaveLength(0);

    const undone = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
    expect(undone.graphEdges).toHaveLength(1);
    expect(undone.graphEdges[0]).toEqual(base.graphEdges[0]);
  });
});

describe('v1.6 (REQ-112): 未設定(unset)分類のAI自動補完提案反映と1クリックUndoによる完全復元 (SLICE-C11)', () => {
  it('[Confirmation] SLICE-C11a: actor/transaction/deadline/agreement の unset 分類を update-node で補完し、Undo で unset へ完全復元する', () => {
    const base = makeBaseCase({
      actors: [
        {
          ...makeBaseCase().actors[0],
          kind: 'unset',
        },
      ],
      transactions: [
        {
          ...makeBaseCase().transactions[0],
          kind: 'unset',
        },
      ],
      deadlines: [
        {
          ...makeBaseCase().deadlines[0],
          category: 'unset',
        },
      ],
      agreements: [
        {
          ...makeBaseCase().agreements[0],
          scheduleType: 'unset',
        },
      ],
    });

    // 1. actorKind: unset -> 'attorney'
    const actApplied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-cls-act',
        toolName: 'propose_update_node',
        safetyTier: 'standard-graph',
        summary: '人物種別を弁護士へ自動分類',
        payload: {
          kind: 'update-node',
          targetNodeId: 'n_act',
          targetRefId: 'ACT-001',
          actorKind: 'professional',
          reason: '肩書から専門家と推定',
        },
      },
      BASE_NOW,
      'cls-act',
    );
    expect(actApplied.ok).toBe(true);
    if (actApplied.ok) {
      expect(actApplied.value.nextCase.actors[0].kind).toBe('professional');
      const undone = undoProposalOnCaseRecord(actApplied.value.nextCase, actApplied.value.undoRef);
      expect(undone.actors[0].kind).toBe('unset');
    }

    // 2. transactionKind: unset -> 'claim-billing'
    const txApplied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-cls-tx',
        toolName: 'propose_update_node',
        safetyTier: 'standard-graph',
        summary: '取引種別を請求へ自動分類',
        payload: {
          kind: 'update-node',
          targetNodeId: 'n_tx',
          targetRefId: 'TX-20260401-0001',
          transactionKind: 'claim-billing',
          reason: 'メモから請求と推定',
        },
      },
      BASE_NOW,
      'cls-tx',
    );
    expect(txApplied.ok).toBe(true);
    if (txApplied.ok) {
      expect(txApplied.value.nextCase.transactions[0].kind).toBe('claim-billing');
      const undone = undoProposalOnCaseRecord(txApplied.value.nextCase, txApplied.value.undoRef);
      expect(undone.transactions[0].kind).toBe('unset');
    }

    // 3. deadlineCategory: unset -> 'appeal'
    const ddlApplied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-cls-ddl',
        toolName: 'propose_update_node',
        safetyTier: 'standard-graph',
        summary: '期限種別を控訴期限へ自動分類',
        payload: {
          kind: 'update-node',
          targetNodeId: 'n_ddl',
          targetRefId: 'DDL-20260501-001',
          deadlineCategory: 'appeal',
          reason: '判決送達日から控訴期限と推定',
        },
      },
      BASE_NOW,
      'cls-ddl',
    );
    expect(ddlApplied.ok).toBe(true);
    if (ddlApplied.ok) {
      expect(ddlApplied.value.nextCase.deadlines[0].category).toBe('appeal');
      const undone = undoProposalOnCaseRecord(ddlApplied.value.nextCase, ddlApplied.value.undoRef);
      expect(undone.deadlines[0].category).toBe('unset');
    }

    // 4. scheduleType: unset -> 'milestone'
    const agrApplied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-cls-agr',
        toolName: 'propose_update_node',
        safetyTier: 'standard-graph',
        summary: '約定支払方式をマイルストーンへ自動分類',
        payload: {
          kind: 'update-node',
          targetNodeId: 'n_agr',
          targetRefId: 'AGR-001',
          scheduleType: 'milestone',
          reason: '検収条件より推定',
        },
      },
      BASE_NOW,
      'cls-agr',
    );
    expect(agrApplied.ok).toBe(true);
    if (agrApplied.ok) {
      expect(agrApplied.value.nextCase.agreements[0].scheduleType).toBe('milestone');
      const undone = undoProposalOnCaseRecord(agrApplied.value.nextCase, agrApplied.value.undoRef);
      expect(undone.agreements[0].scheduleType).toBe('unset');
    }
  });

  it('[Confirmation] SLICE-C11b: 証跡の category を unset -> medical-certificate へ更新（原本ハッシュ不変）し、Undo で unset へ復元する', () => {
    const raw = makeBaseCase();
    const base = {
      ...raw,
      evidences: raw.evidences.map((ev, i) =>
        i === 0 ? { ...ev, category: 'unset' as const } : ev,
      ),
    };
    const origHashes = base.evidences[0].hashes;

    const applied = applyProposalToCaseRecord(
      base,
      {
        proposalId: 'p-cls-ev',
        toolName: 'propose_update_evidence_presentation_meta',
        safetyTier: 'explicit-approval-required',
        summary: '証跡分類を医療記録へ補完',
        payload: {
          kind: 'update-evidence-presentation-meta',
          evidenceId: 'E-001',
          category: 'medical-certificate',
          reason: '診断書PDFのため自動分類',
        },
      },
      BASE_NOW,
      'cls-ev',
    );
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.value.nextCase.evidences[0].category).toBe('medical-certificate');
    expect(applied.value.nextCase.evidences[0].hashes).toEqual(origHashes);

    const undone = undoProposalOnCaseRecord(applied.value.nextCase, applied.value.undoRef);
    expect(undone.evidences[0].category).toBe('unset');
    expect(undone.evidences[0].hashes).toEqual(origHashes);
  });
});
