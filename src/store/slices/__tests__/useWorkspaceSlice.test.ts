/**
 * Phase 5 (Red) テスト: useWorkspaceSlice 全10ノード種別ゴミ箱移動・復元＆パスフレーズ認証必須の完全消去 (REQ-110 / SLICE-C09)
 * SSOT: docs/TEST_DESIGN.md §29.2 (SLICE-C09)
 */
import { describe, expect, it, vi } from 'vitest';
import type { CaseRecord } from '../../contracts';
import {
  permanentlyDeleteTrashItemWithVerification,
  restoreTrashNodeInCase,
  softDeleteCaseNodeToTrash,
} from '../useWorkspaceSlice';

const NOW_ISO = '2026-05-01T12:00:00.000Z';

function createFullNodeCase(): CaseRecord {
  return {
    id: 'case_trash_1',
    title: '削除テスト事案',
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
        caseId: 'case_trash_1',
        kind: 'person',
        realName: '山田太郎',
        aliasName: '甲氏',
        roleLabel: '契約相手',
        chatAliases: [],
        notes: 'メモ',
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
        sizeBytes: 2048,
        hashes: { sha256: 'a'.repeat(64), sha512: 'b'.repeat(128) },
        storageProvider: 'indexeddb-local',
        ocrText: '契約書本文',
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
        title: '準備書面',
        docKind: 'markdown',
        content: '# 本文',
        versions: [],
        linkedRefs: [],
        updatedAtIso: '2026-04-01T00:00:00.000Z',
      },
    ],
    messages: [
      {
        id: 'MSG-001',
        threadId: 'thread-1',
        platform: 'line',
        occurredAtIso: '2026-04-01T00:00:00.000Z',
        secondSeq: 0,
        senderRaw: '山田太郎',
        body: '返済します',
        fingerprint: 'fp-msg-001',
        status: 'active',
      },
    ],
    agreements: [
      {
        id: 'AGR-001',
        title: '金銭消費貸借契約',
        startDateYmd: '2026-04-01',
        totalInstallments: 1,
        dueDayOfMonth: 25,
        amountYen: 100000,
        annualInterestRateBps: 300,
      },
    ],
    transactions: [
      {
        id: 'TX-001',
        kind: 'one-time',
        actualDateYmd: '2026-04-02',
        recordedAtIso: '2026-04-02T00:00:00.000Z',
        amountYen: 50000,
        memo: '一部返済',
      },
    ],
    allocations: [],
    timelineEvents: [
      {
        id: 'EVT-001',
        title: '契約締結',
        description: '契約締結日',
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
        id: 'DDL-001',
        title: '消滅時効期限',
        dueDateYmd: '2031-04-01',
        category: 'statute-of-limitations',
      },
    ],
    claims: [
      {
        claimId: 'CLM-001',
        side: 'self-claim',
        title: '残金返還請求',
        statement: '残金5万円の返還を求める',
        admissionStatus: 'unknown',
        referenceDateYmd: '2026-04-05',
        linkedRefs: [],
        createdAtIso: '2026-04-05T00:00:00.000Z',
        updatedAtIso: '2026-04-05T00:00:00.000Z',
      },
    ],
    lawRefs: [
      {
        snapshot: {
          lawRefId: 'LAW-001',
          lawId: '129AC0000000089',
          lawNum: '明治二十九年法律第八十九号',
          lawTitle: '民法',
          articleNum: '587',
          articleCaption: '第五百八十七条',
          paragraphs: ['消費貸借'],
          attribution: '出典：e-Gov法令検索',
        },
        scope: 'case',
        caseId: 'case_trash_1',
        userMemo: 'メモ',
        linkedRefs: [],
        savedAtIso: '2026-04-01T00:00:00.000Z',
      },
    ],
    graphNodes: [
      { id: 'n_ev', refId: 'E-001', type: 'evidence', label: '原本契約書', x: 0, y: 0 },
      { id: 'n_doc', refId: 'DOC-001', type: 'document', label: '準備書面', x: 100, y: 0 },
      { id: 'n_evt', refId: 'EVT-001', type: 'fact', label: '契約締結', x: 200, y: 0 },
      { id: 'n_clm', refId: 'CLM-001', type: 'claim', label: '残金返還請求', x: 300, y: 0 },
      { id: 'n_act', refId: 'ACT-001', type: 'actor', label: '山田太郎', x: 400, y: 0 },
      { id: 'n_msg', refId: 'MSG-001', type: 'message', label: 'LINE発言', x: 500, y: 0 },
      { id: 'n_agr', refId: 'AGR-001', type: 'agreement', label: '金銭消費貸借契約', x: 600, y: 0 },
      { id: 'n_tx', refId: 'TX-001', type: 'transaction', label: '一部返済', x: 700, y: 0 },
      { id: 'n_ddl', refId: 'DDL-001', type: 'deadline', label: '消滅時効期限', x: 800, y: 0 },
      { id: 'n_law', refId: 'LAW-001', type: 'law', label: '民法587条', x: 900, y: 0 },
    ],
    graphEdges: [
      {
        id: 'edge-1',
        sourceId: 'n_ev',
        targetId: 'n_evt',
        type: 'supports',
        label: '裏付け',
        basisRefs: ['E-001'],
      },
    ],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
  };
}

describe('useWorkspaceSlice v1.5 (REQ-110): 全10ノード種別ゴミ箱移動・復元＆パスフレーズ認証必須完全消去 (SLICE-C09)', () => {
  it('[Confirmation] SLICE-C09a: 人間操作で原本 E- を含む全10ノード種別をゴミ箱へ論理削除（エッジ非破壊保持）し、復元できる', () => {
    const base = createFullNodeCase();
    const nodeIds = base.graphNodes.map((n) => n.id);
    expect(nodeIds).toHaveLength(10);

    for (const nodeId of nodeIds) {
      const deletedRes = softDeleteCaseNodeToTrash(base, nodeId, NOW_ISO);
      expect(deletedRes.ok).toBe(true);
      if (!deletedRes.ok) continue;

      const node = deletedRes.value.nextCase.graphNodes.find((n) => n.id === nodeId);
      expect(node?.softDeleted).toBe(true);
      expect(node?.deletedAtIso).toBe(NOW_ISO);
      // Edges must be preserved non-destructively!
      expect(deletedRes.value.nextCase.graphEdges).toEqual(base.graphEdges);

      const restoredRes = restoreTrashNodeInCase(deletedRes.value.nextCase, nodeId);
      expect(restoredRes.ok).toBe(true);
      if (!restoredRes.ok) continue;
      const restoredNode = restoredRes.value.graphNodes.find((n) => n.id === nodeId);
      expect(restoredNode?.softDeleted).toBeFalsy();
      expect(restoredNode?.deletedAtIso ?? null).toBeNull();
    }
  });

  it('[Confirmation] SLICE-C09b: 完全消去は verifyMasterPassphrase 失敗時に1バイトも削除せずエラーを返し、認証成功時のみ完全削除する', async () => {
    const base = createFullNodeCase();
    const trashedRes = softDeleteCaseNodeToTrash(base, 'n_ev', NOW_ISO);
    expect(trashedRes.ok).toBe(true);
    if (!trashedRes.ok) return;
    const trashedCase = trashedRes.value.nextCase;

    // 1. Passphrase verification failure -> refuses without removing anything
    const verifyFail = vi.fn(async () => ({
      ok: false as const,
      error: { code: 'AUTHENTICATION_FAILED' as const, message: 'invalid passphrase' },
    }));
    const failedDel = await permanentlyDeleteTrashItemWithVerification({
      caseRecord: trashedCase,
      entityKind: 'evidence',
      entityId: 'E-001',
      passphrase: 'wrong-pass',
      verifyPassphrase: verifyFail,
    });
    expect(failedDel.ok).toBe(false);
    if (!failedDel.ok) expect(failedDel.error.code).toBe('AUTHENTICATION_FAILED');
    expect(trashedCase.evidences).toHaveLength(1);

    // 2. Passphrase verification success -> permanently removes target evidence & its graph node/edges
    const verifyOk = vi.fn(async () => ({ ok: true as const, value: undefined }));
    const okDel = await permanentlyDeleteTrashItemWithVerification({
      caseRecord: trashedCase,
      entityKind: 'evidence',
      entityId: 'E-001',
      passphrase: 'correct-pass',
      verifyPassphrase: verifyOk,
    });
    expect(okDel.ok).toBe(true);
    if (!okDel.ok) return;
    expect(okDel.value.nextCase.evidences).toHaveLength(0);
    expect(okDel.value.nextCase.graphNodes.some((n) => n.refId === 'E-001')).toBe(false);
    expect(okDel.value.removedBlobEvidenceId).toBe('E-001');
  });
});

describe('useWorkspaceSlice v1.6 (REQ-120 / REQ-128): 5大横断管理ハブ・事案間移設・口座メモ保持 (SLICE-C12)', () => {
  it('[Confirmation] SLICE-C12: 全5カテゴリの横断移設（global<->case / case-to-case）と口座メモ保持を純粋ロジックで成立させる', async () => {
    const { pseudonymMappingEngine } = await import(
      '../../../domain/privacy/pseudonymMappingEngine'
    );
    const { actorMigrationPlanner } = await import('../../services/actorMigrationPlanner');
    const { crossCaseMigrationPlanner } = await import(
      '../../../domain/migration/crossCaseMigrationPlanner'
    );

    // 1. Pseudonym rules: case-to-case move & independent-copy
    const c2cRule = pseudonymMappingEngine.applyCaseToCaseRuleMigration({
      mode: 'independent-copy',
      ruleId: 'r-1',
      allocatedCopyRuleId: 'r-1-copy',
      sourceCaseRules: [
        {
          id: 'r-1',
          scope: 'case',
          sourceText: '山田太郎',
          replacementText: '甲氏',
          category: 'person',
        },
      ],
      targetCaseRules: [],
    });
    expect(c2cRule.ok).toBe(true);
    if (c2cRule.ok) {
      expect(c2cRule.value.nextSourceCaseRules).toHaveLength(1);
      expect(c2cRule.value.nextTargetCaseRules).toHaveLength(1);
    }

    // 2. Actors: case-to-case with bankAccountMemo preserved
    const rawCaseA = createFullNodeCase();
    const caseA: CaseRecord = {
      ...rawCaseA,
      actors: rawCaseA.actors.map((actor, idx) =>
        idx === 0 ? { ...actor, bankAccountMemo: '三菱UFJ銀行 渋谷支店 普通 7654321' } : actor,
      ),
    };
    const caseB: CaseRecord = {
      ...createFullNodeCase(),
      id: 'case_trash_2',
      title: '別事案B',
      actors: [],
    };
    const actorC2C = actorMigrationPlanner.planAndApplyMigration({
      direction: 'case-to-case',
      mode: 'independent-copy',
      actorId: 'ACT-001',
      sourceCaseId: 'case_trash_1',
      targetCaseId: 'case_trash_2',
      globalActors: [],
      cases: [caseA, caseB],
      nowIso: NOW_ISO,
    });
    expect(actorC2C.ok).toBe(true);
    if (actorC2C.ok) {
      expect(actorC2C.value.nextCases[1].actors[0]?.bankAccountMemo).toBe(
        '三菱UFJ銀行 渋谷支店 普通 7654321',
      );
    }

    // 3. Laws / Assets / Templates case-to-case & global-to-case planning
    const sampleDigest = {
      sha256: 'a'.repeat(64),
      sha512: 'b'.repeat(128),
      byteLength: 128,
    } as const;
    for (const assetKind of ['law', 'evidence', 'template'] as const) {
      const plan = crossCaseMigrationPlanner.planMigration({
        direction: 'case-to-case',
        mode: 'independent-copy',
        assetKind,
        assetId: `ID-${assetKind}`,
        sourceCaseId: 'case_trash_1',
        targetCaseId: 'case_trash_2',
        expectedSourceDigest: sampleDigest,
        allCases: [],
      });
      expect(plan.ok).toBe(true);
      if (plan.ok) {
        expect(plan.value.sourceScope).toBe('case');
        expect(plan.value.targetScope).toBe('case');
      }
    }
  });

  it('[Falsification #1/#5] SLICE-F01 (v1.8 REQ-137): deepCopyCaseWorkspace ソース構築で Office 文書に実ハッシュ・サイズを渡し、ゴミ箱除外時にグラフを剪定し、重複 caseAiPrompts を持たない', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const sliceSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/store/slices/useWorkspaceSlice.ts'),
      'utf8',
    );
    const contractsSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/store/contracts.ts'),
      'utf8',
    );

    // 1. Must NOT pass empty sha256/sha512 placeholders or legacy 'blob' AAD during deep copy
    expect(sliceSource).not.toMatch(/expectedDigest:\s*\{\s*sha256:\s*''/);
    expect(sliceSource).not.toContain("'blob'");
    // 2. Must filter graphNodes & graphEdges via D-04.filterGraphForWorkspaceDeepCopy
    expect(sliceSource).toContain('filterGraphForWorkspaceDeepCopy');
    // 3. Must synchronously update casesRef.current / headerRef.current after deep copy
    expect(sliceSource).toMatch(/casesRef\.current\s*=/);
    expect(sliceSource).toMatch(/headerRef\.current\s*=/);
    // 4. CaseRecord must not contain duplicate unused caseAiPrompts
    expect(contractsSource).not.toMatch(/\bcaseAiPrompts\??:/);
  });
});
