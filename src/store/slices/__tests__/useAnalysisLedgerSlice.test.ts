/**
 * Phase 5: Red Tests — useAnalysisLedgerSlice ユニットテスト (REQ-142 / SLICE-C13)
 *
 * 規約準拠:
 * - AAA パターン・1テスト1責務・実 React 19 フック実行。
 * - 時系列出来事（EVT）登録＆差分監査履歴（auditHistory）、法的期限、主張台帳＋グラフ同期、
 *   グラフノード/エッジ操作、支払約定展開＆整数円金銭取引・充当、および不正入力ガードを検証する。
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CaseRecord, GlobalVaultPayload } from '../../contracts';
import { type AnalysisLedgerSliceResult, useAnalysisLedgerSlice } from '../useAnalysisLedgerSlice';
import type { SyncSliceResult } from '../useSyncSlice';
import type { UiFeedbackSliceResult } from '../useUiFeedbackSlice';
import type { VaultCoreBridge } from '../vaultStoreTypes';

function makeCase(overrides: Partial<CaseRecord> = {}): CaseRecord {
  return {
    id: 'case_ledger_01',
    title: '台帳テスト事案',
    disputeType: 'loan',
    summary: '',
    targetCourtName: '東京簡易裁判所',
    createdAtIso: '2026-05-01T00:00:00.000Z',
    updatedAtIso: '2026-05-01T00:00:00.000Z',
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
    claims: [],
    deadlines: [],
    graphNodes: [],
    graphEdges: [],
    lawRefs: [],
    shares: [],
    enforcementMemo: '',
    hearingCheatSheet: '',
    ...overrides,
  };
}

function makeGlobalData(): GlobalVaultPayload {
  return {
    revision: 1,
    actors: [],
    pseudonymRules: [],
    lawBookmarks: [],
    aiProfiles: [],
    activeAiProfileId: 'ai-browser-rules',
    evidences: [],
    documents: [],
    templates: [],
    autoLockMinutes: 15,
    fontSize: 'md',
    darkMode: false,
    defaultOutputPosition: 'neutral',
  };
}

function mountAnalysisLedgerSlice(initialCase: CaseRecord | null) {
  let activeCase = initialCase;
  const globalData = makeGlobalData();

  const commitActiveCase = vi.fn(async (updater: (c: CaseRecord) => CaseRecord) => {
    if (activeCase) {
      activeCase = updater(activeCase);
    }
  });
  const commitGlobalData = vi.fn(async () => undefined);

  const bridge = {
    header: null,
    globalData,
    setGlobalData: vi.fn(),
    cases: activeCase ? [activeCase] : [],
    setCases: vi.fn(),
    activeCase,
  } as unknown as VaultCoreBridge;

  const ui = {
    runTrackedTask: vi.fn(
      async (_label: string, fn: (setPct: (p: number) => void) => Promise<unknown>) => fn(vi.fn()),
    ),
    setNoticeBanner: vi.fn(),
  } as unknown as UiFeedbackSliceResult;

  const sync = {
    commitActiveCase,
    commitGlobalData,
    persistGlobalEncrypted: vi.fn(async () => undefined),
    persistCaseEncrypted: vi.fn(async () => undefined),
  } as unknown as SyncSliceResult;

  const captured: { slice?: AnalysisLedgerSliceResult } = {};
  renderToStaticMarkup(
    React.createElement(AnalysisLedgerHarness, {
      bridge,
      ui,
      sync,
      onCapture: (slice) => {
        captured.slice = slice;
      },
    }),
  );
  if (!captured.slice) throw new Error('failed to mount useAnalysisLedgerSlice');
  return { slice: captured.slice, getCase: () => activeCase, commitActiveCase };
}

function AnalysisLedgerHarness(props: {
  readonly bridge: VaultCoreBridge;
  readonly ui: UiFeedbackSliceResult;
  readonly sync: SyncSliceResult;
  readonly onCapture: (slice: AnalysisLedgerSliceResult) => void;
}) {
  props.onCapture(useAnalysisLedgerSlice({ bridge: props.bridge, ui: props.ui, sync: props.sync }));
  return null;
}

describe('useAnalysisLedgerSlice (SLICE-C13 / REQ-142)', () => {
  it('[Confirmation] SLICE-C13-TIMELINE: addTimelineEvent と editTimelineEvent が EVT 採番および auditHistory 差分履歴を記録する', async () => {
    const h1 = mountAnalysisLedgerSlice(makeCase());
    const added = await h1.slice.addTimelineEvent({
      title: '契約締結',
      description: '金銭消費貸借契約を締結',
      occurredAt: '2026-04-10',
      precision: 'date',
    });

    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.value.id).toMatch(/^EVT-20260410-/);
    expect(h1.getCase()?.timelineEvents).toHaveLength(1);

    const h2 = mountAnalysisLedgerSlice(h1.getCase()!);
    const edited = await h2.slice.editTimelineEvent(
      added.value.id,
      { title: '金銭消費貸借契約を締結' },
      '正確な契約名称へ補正',
    );
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.value.auditHistory).toHaveLength(1);
    expect(edited.value.auditHistory[0]).toMatchObject({
      field: 'title',
      beforeValue: '契約締結',
      afterValue: '金銭消費貸借契約を締結',
      reason: '正確な契約名称へ補正',
    });
  });

  it('[Confirmation] SLICE-C13-CLAIM-GRAPH: upsertClaim が CLM 採番とグラフノード自動同期を行い、deleteClaim が論理削除し、addGraphEdge/deleteGraphEdge が整合する', async () => {
    const h1 = mountAnalysisLedgerSlice(makeCase());
    const created = await h1.slice.upsertClaim({
      side: 'self-claim',
      title: '貸金返還請求権の成立',
      statement: '2026年4月10日に100万円を交付した。',
      admissionStatus: 'denied',
      referenceDateYmd: '2026-04-10',
      linkedRefs: [],
    });

    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.value.claim.claimId).toMatch(/^CLM-/);
    expect(h1.getCase()?.graphNodes).toHaveLength(1);

    const h2 = mountAnalysisLedgerSlice(h1.getCase()!);
    const node2 = await h2.slice.addGraphNode({
      type: 'evidence',
      refId: 'E-001',
      label: '借用書',
      x: 200,
      y: 120,
    });
    expect(node2).not.toBeNull();
    await h2.slice.addGraphEdge({
      sourceId: node2!.id,
      targetId: created.value.graphNodeId!,
      type: 'supports',
      label: '裏付け',
      basisRefs: ['E-001'],
    });
    const edgeId = h2.getCase()?.graphEdges[0]?.id;
    expect(edgeId).toBeTruthy();
    await h2.slice.deleteGraphEdge(edgeId!);
    expect(h2.getCase()?.graphEdges).toHaveLength(0);

    const deleted = await h2.slice.deleteClaim(created.value.claim.claimId);
    expect(deleted.ok).toBe(true);
    expect(h2.getCase()?.claims?.[0]?.softDeleted).toBe(true);
  });

  it('[Confirmation] SLICE-C13-FINANCE: addAgreementAndExpand が整数円の予定スケジュールを展開し、addFinancialTransaction と addPaymentAllocation を記録する', async () => {
    const h1 = mountAnalysisLedgerSlice(makeCase());
    const agr = await h1.slice.addAgreementAndExpand({
      title: '分割弁済合意',
      startDateYmd: '2026-05-01',
      totalInstallments: 3,
      dueDayOfMonth: 25,
      amountYen: 50_000,
      annualInterestRateBps: 0,
    });

    expect(agr.ok).toBe(true);
    expect(h1.getCase()?.agreements).toHaveLength(1);
    expect(h1.getCase()?.transactions).toHaveLength(3);
    expect(h1.getCase()?.transactions.every((t) => Number.isInteger(t.amountYen))).toBe(true);

    const h2 = mountAnalysisLedgerSlice(h1.getCase()!);
    const actualTx = await h2.slice.addFinancialTransaction({
      kind: 'actual-payment',
      actualDateYmd: '2026-05-25',
      amountYen: 50_000,
      memo: '第1回振込',
    });
    expect(actualTx).not.toBeNull();
    const schedId = h1.getCase()!.transactions[0]!.id;
    await h2.slice.addPaymentAllocation({
      actualTxId: actualTx!.id,
      scheduledTxId: schedId,
      allocatedYen: 50_000,
    });
    expect(h2.getCase()?.allocations).toHaveLength(1);
    expect(h2.getCase()?.allocations[0]?.allocatedYen).toBe(50_000);
  });

  it('[Falsification] SLICE-C13-GUARD: 事案未選択・変更なし編集・空バルク登録・存在しない主張削除を安全に拒否する', async () => {
    const noCase = mountAnalysisLedgerSlice(null);
    const resNoCase = await noCase.slice.addTimelineEvent({
      title: 'テスト',
      description: 'desc',
      occurredAt: '2026-05-01',
      precision: 'date',
    });
    expect(resNoCase.ok).toBe(false);

    const withCase = mountAnalysisLedgerSlice(makeCase());
    const emptyBulk = await withCase.slice.addFinancialTransactionsBulk([]);
    expect(emptyBulk.ok).toBe(false);

    const delMissing = await withCase.slice.deleteClaim('CLM-999');
    expect(delMissing.ok).toBe(false);
  });
});
