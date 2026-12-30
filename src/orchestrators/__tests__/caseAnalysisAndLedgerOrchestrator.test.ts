import { describe, expect, it, vi } from 'vitest';
import type { CryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient.contract';
import type { CascadeEnvelope, ClockPort } from '../../domain/common/contracts';
import type { UnlockedKeyRing } from '../../domain/crypto/keyHierarchyEngine.contract';
import { contractPaymentLedgerEngine } from '../../domain/finance/contractPaymentLedgerEngine';
import { statutoryClaimCalculator } from '../../domain/finance/statutoryClaimCalculator';
import { factEvidenceGraphEngine } from '../../domain/graph/factEvidenceGraphEngine';
import { orgAndRelationChartEngine } from '../../domain/graph/orgAndRelationChartEngine';
import { unifiedIdAndBacklinkEngine } from '../../domain/identity/unifiedIdAndBacklinkEngine';
import { immutableAuditTrailEngine } from '../../domain/timeline/immutableAuditTrailEngine';
import { legalDeadlineEngine } from '../../domain/timeline/legalDeadlineEngine';
import { multiScaleTimelineEngine } from '../../domain/timeline/multiScaleTimelineEngine';
import { createCaseAnalysisAndLedgerOrchestrator } from '../caseAnalysisAndLedgerOrchestrator';
import type {
  CaseAnalysisContextPort,
  CaseAnalysisStateSnapshot,
} from '../caseAnalysisAndLedgerOrchestrator.contract';
import type { SyncAndPreservationOrchestrator } from '../syncAndPreservationOrchestrator.contract';
import type { WorkspaceUiFeedbackOrchestrator } from '../workspaceUiFeedbackOrchestrator.contract';

function createFixture(options?: { unlocked?: boolean }) {
  const unlocked = options?.unlocked ?? true;
  const snapshots = new Map<string, CaseAnalysisStateSnapshot>([
    [
      'case-1',
      {
        caseId: 'case-1',
        events: [
          {
            eventId: 'EVT-001',
            occurredAt: '2026-01-10',
            precision: 'day',
            lexoRank: 'a',
            title: '請負契約締結',
            description: '契約書 [[E-001]] を締結',
            linkedIds: ['E-001'],
            auditHistory: [],
          },
          {
            eventId: 'EVT-002',
            occurredAt: '2026-03-01',
            precision: 'day',
            lexoRank: 'z',
            title: '催告書送付',
            description: '支払催告を実施',
            linkedIds: ['DOC-001'],
            auditHistory: [],
          },
        ],
        deadlines: [
          {
            deadlineId: 'DL-001',
            title: '消滅時効',
            category: 'statute-of-limitations',
            dueDateYmd: '2026-04-05',
            triggerEntityId: 'EVT-001',
            basisLawId: 'LAW-001',
            completed: false,
          },
        ],
        graphNodes: [
          {
            id: 'CLM-001',
            entityKind: 'claim',
            label: '未払報酬請求権',
            verificationFlags: [],
          },
          {
            id: 'EVT-001',
            entityKind: 'event',
            label: '契約締結',
            verificationFlags: [],
          },
        ],
        graphEdges: [
          {
            edgeId: 'EDGE-1',
            fromId: 'EVT-001',
            toId: 'CLM-001',
            kind: 'supports',
          },
        ],
        actors: [
          {
            actorId: 'ORG-001',
            displayName: '株式会社サンプル',
            kind: 'organization',
            roleTitle: '相手方法人',
          },
          {
            actorId: 'PER-001',
            displayName: '担当者A',
            kind: 'person',
            roleTitle: '担当者',
          },
        ],
        relations: [
          {
            relationId: 'REL-001',
            fromActorId: 'ORG-001',
            toActorId: 'PER-001',
            relationType: 'belongs-to',
            basisEntityIds: [],
          },
        ],
        agreements: [],
        scheduledTransactions: [],
        actualTransactions: [],
        allocations: [],
      },
    ],
  ]);

  const keyRing: UnlockedKeyRing = {
    mvk: new Uint8Array(32).fill(1),
    glk: new Uint8Array(32).fill(2),
    caseKeys: { 'case-1': new Uint8Array(32).fill(3) },
  };

  const context: CaseAnalysisContextPort = {
    isVaultUnlocked: () => unlocked,
    getTenantUid: () => (unlocked ? 'u1' : null),
    getUnlockedKeyRing: () => (unlocked ? keyRing : null),
    getCaseSnapshot: (caseId: string) => snapshots.get(caseId) ?? null,
    updateCaseSnapshot: (caseId: string, updated: CaseAnalysisStateSnapshot) => {
      snapshots.set(caseId, updated);
    },
  };

  const cryptoWorker: CryptoWorkerClient = {
    deriveMvkAsync: vi.fn(async () => ({ ok: true as const, value: new Uint8Array(32).fill(1) })),
    encryptBytesAsync: vi.fn(async (plaintext: Uint8Array, _key: Uint8Array, aad) => {
      const envelope: CascadeEnvelope = {
        suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
        saltBase64: 'c2FsdDEyMzQ1Njc4OTAxMjM0NTY=',
        aesIvBase64: 'YWVzSXYxMjM0NTY3OA==',
        xchachaNonceBase64: 'eGNoYWNoYU5vbmNlMTIzNDU2Nzg5MDEyMzQ=',
        ciphertextBase64: Buffer.from(plaintext).toString('base64'),
        aadCanonical: `${aad.tenantUid}|${aad.scope}|${aad.caseId}|${aad.recordType}|${aad.recordId}|${aad.keyVersion}`,
        blockSize: 256,
      };
      return { ok: true as const, value: envelope };
    }),
    decryptBytesAsync: vi.fn(async () => ({ ok: true as const, value: new Uint8Array() })),
    computeDualHashAsync: vi.fn(async () => ({
      ok: true as const,
      value: { sha256: 'a'.repeat(64), sha512: 'b'.repeat(128) },
    })),
    terminateWorker: vi.fn(),
  };

  const syncOrchestrator: SyncAndPreservationOrchestrator = {
    getSyncStatus: vi.fn(() => ({
      lifecycle: 'idle' as const,
      lastSyncedAtIso: null,
      lastErrorCode: null,
      unresolvedConflictCount: 0,
      pendingOfflineQueueCount: 0,
      providerQuotas: [],
    })),
    refreshProviderQuotas: vi.fn(async () => ({ ok: true as const, value: [] })),
    persistEncryptedChunk: vi.fn(async () => ({ ok: true as const, value: undefined })),
    persistEncryptedBlob: vi.fn(async () => ({
      ok: true as const,
      value: { storedProvider: 'indexeddb' as const },
    })),
    getOfflineQueue: vi.fn(() => []),
    flushOfflineQueue: vi.fn(async () => ({
      ok: true as const,
      value: { flushedCount: 0, failedCount: 0, remainingCount: 0, skippedOffline: false },
    })),
    synchronizeNow: vi.fn(async () => ({
      ok: true as const,
      value: { pushedCount: 0, pulledCount: 0, conflictCount: 0 },
    })),
    listPendingConflicts: vi.fn(() => []),
    resolvePendingConflict: vi.fn(async () => ({
      ok: false as const,
      error: { code: 'NOT_FOUND' as const, message: 'not found' },
    })),
    runBatchOriginalHashReverification: vi.fn(async () => ({
      ok: true as const,
      value: {
        verifiedAtIso: '2026-04-01T12:00:00.000Z',
        totalCount: 0,
        passedIds: [],
        corruptedIds: [],
        missingIds: [],
        allIntact: true,
      },
    })),
    exportFullEncryptedBackup: vi.fn(async () => ({
      ok: true as const,
      value: {
        fileName: 'b.shokoban-vault',
        containerBytes: new Uint8Array(),
        formatVersion: '1.0.0' as const,
        bundledCaseCount: 0,
        bundledBlobCount: 0,
        missingBlobKeys: [],
        totalBytes: 0,
        compatibilityWarnings: [],
      },
    })),
    restoreFullEncryptedBackup: vi.fn(async () => ({
      ok: true as const,
      value: {
        detectedFormatVersion: '1.0.0' as const,
        restoredCaseCount: 0,
        restoredBlobCount: 0,
      },
    })),
    migrateBetweenClouds: vi.fn(async () => ({
      ok: true as const,
      value: { migratedCount: 0 },
    })),
    cleanupOrphanBlobs: vi.fn(async () => ({
      ok: true as const,
      value: { orphanIds: [], deletedCount: 0 },
    })),
  };

  const uiFeedback: WorkspaceUiFeedbackOrchestrator = {
    getState: vi.fn(() => ({
      displayMode: 'real-name' as const,
      fontSize: 'medium-16' as const,
      rootFontPx: 16 as const,
      theme: 'system' as const,
      activeTasks: [],
      pendingConfirmDialog: null,
      safeDocumentTitle: '証拠番',
      temporarilyRevealedEvidenceIds: [],
      quickActionSheetOpen: false,
      pendingQuickAction: null,
    })),
    setNameDisplayMode: vi.fn(),
    evaluateThumbnailShield: vi.fn(() => ({
      mustBlur: false,
      reason: null,
    })),
    revealThumbnailTemporarily: vi.fn(),
    setFontSize: vi.fn(() => ({ ok: true as const, value: undefined })),
    setTheme: vi.fn(),
    beginTask: vi.fn(),
    updateTaskProgress: vi.fn(),
    finishTask: vi.fn(),
    runTrackedTask: vi.fn(async (_rawLabel, executor) => executor(() => undefined)),
    dismissFinishedTasks: vi.fn(),
    requestConfirmation: vi.fn(),
    dismissConfirmation: vi.fn(),
    listQuickActions: vi.fn(() => []),
    openQuickActionSheet: vi.fn(),
    closeQuickActionSheet: vi.fn(),
    triggerQuickAction: vi.fn(),
    consumePendingQuickAction: vi.fn(() => null),
  };

  const clock: ClockPort = {
    nowEpochMs: () => 1_700_000_000_000,
    nowIso: () => '2026-04-01T12:00:00.000Z',
  };

  const orchestrator = createCaseAnalysisAndLedgerOrchestrator({
    idAndBacklink: unifiedIdAndBacklinkEngine,
    ledgerEngine: contractPaymentLedgerEngine,
    claimCalculator: statutoryClaimCalculator,
    timelineEngine: multiScaleTimelineEngine,
    auditTrailEngine: immutableAuditTrailEngine,
    deadlineEngine: legalDeadlineEngine,
    factGraphEngine: factEvidenceGraphEngine,
    orgChartEngine: orgAndRelationChartEngine,
    cryptoWorker,
    syncOrchestrator,
    uiFeedback,
    context,
    clock,
  });

  return { orchestrator, snapshots, cryptoWorker, syncOrchestrator };
}

describe('O-07 CaseAnalysisAndLedgerOrchestrator (Phase 4 Red)', () => {
  it('O07-C01: creates/edits events with immutable audit history, inserts unknown-date event with estimated range, and builds unified timeline', async () => {
    const { orchestrator, syncOrchestrator } = createFixture();

    const edited = await orchestrator.upsertEventWithAudit({
      caseId: 'case-1',
      eventId: 'EVT-001',
      occurredAt: '2026-01-10',
      precision: 'day',
      title: '請負契約締結（改訂確認済）',
      description: '契約書 [[E-001]] を締結',
      editReason: '原本表紙記載に合わせて標題を補正',
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.value.auditEntry.diffs.length).toBeGreaterThanOrEqual(1);
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalled();

    const unknownInserted = await orchestrator.insertUnknownDateEvent({
      caseId: 'case-1',
      prevEventId: 'EVT-001',
      nextEventId: 'EVT-002',
      title: '口頭での追加発注合意',
      description: '時期不詳だが契約後・催告前',
    });
    expect(unknownInserted.ok).toBe(true);
    if (!unknownInserted.ok) return;
    expect(unknownInserted.value.estimatedRange.earliestBound).toBe('2026-01-10');
    expect(unknownInserted.value.estimatedRange.latestBound).toBe('2026-03-01');

    const timeline = orchestrator.buildUnifiedTimeline('case-1');
    expect(timeline.ok).toBe(true);
    if (timeline.ok) {
      expect(timeline.value).toHaveLength(4);
      expect(timeline.value[1]?.id).toBe(unknownInserted.value.eventId);
      expect(timeline.value[3]?.id).toBe('DL-001');
    }
  });

  it('O07-C02: evaluates case deadlines, fact-evidence graph audit, and org/relation chart audit', () => {
    const { orchestrator } = createFixture();

    const deadlines = orchestrator.evaluateCaseDeadlines('case-1', '2026-04-01');
    expect(deadlines.ok).toBe(true);
    if (deadlines.ok) {
      expect(deadlines.value[0]?.urgency).toBe('critical-7d');
    }

    const graph = orchestrator.buildFactEvidenceGraph('case-1');
    expect(graph.ok).toBe(true);
    if (graph.ok) {
      expect(graph.value.audit.orphanClaimIds).toContain('CLM-001');
    }

    const org = orchestrator.buildOrgOrRelationChart('case-1');
    expect(org.ok).toBe(true);
    if (org.ok) {
      expect(org.value.audit.unsubstantiatedRelationIds).toContain('REL-001');
    }
  });

  it('O07-C03: expands agreement schedules, reconciles M:N actual transactions, and computes integer-yen damages and fees', async () => {
    const { orchestrator, snapshots, cryptoWorker, syncOrchestrator } = createFixture();

    const expanded = await orchestrator.registerAgreementAndExpandSchedule('case-1', {
      agreementId: 'AGR-001',
      startDateYmd: '2026-01-31',
      installmentCount: 3,
      monthlyDueDay: 31,
      amountYenPerInstallment: 200_000,
    });
    expect(expanded.ok).toBe(true);
    if (!expanded.ok) return;
    expect(expanded.value.scheduledCount).toBe(3);
    expect(cryptoWorker.encryptBytesAsync).toHaveBeenCalled();
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalled();

    const firstScheduledTxId = snapshots.get('case-1')?.scheduledTransactions[0]?.txId;
    expect(firstScheduledTxId).toBeDefined();
    if (!firstScheduledTxId) return;

    const reconciled = await orchestrator.recordActualTransactionAndReconcile(
      'case-1',
      {
        txId: 'TX-001',
        actualDateYmd: '2026-02-01',
        amountYen: 150_000,
        kind: 'partial-payment',
      },
      [{ scheduledTxId: firstScheduledTxId, actualTxId: 'TX-001', allocatedYen: 150_000 }],
    );
    expect(reconciled.ok).toBe(true);
    if (reconciled.ok) {
      expect(reconciled.value.reconciledRows[0]?.unpaidAmountYen).toBe(50_000);
    }

    const simulated = orchestrator.simulateDelayDamagesAndFees({
      caseId: 'case-1',
      delayInput: {
        principalYen: 600_000,
        annualRateBps: 300,
        dueDateYmd: '2026-01-31',
        asOfDateYmd: '2026-04-01',
        leapYearMode: 'fixed-365',
      },
      claimAmountYen: 600_000,
    });
    expect(simulated.ok).toBe(true);
    if (simulated.ok) {
      expect(Number.isInteger(simulated.value.delayDamages.delayDamagesYen)).toBe(true);
      expect(simulated.value.smallClaimsEvaluation.exceedsCap).toBe(false);
      expect(simulated.value.stampFeeYen).toBe(6_000);
    }
  });

  it('O07-F01: guards locked vault and missing caseId with AUTHORIZATION_DENIED / NOT_FOUND and zero persistence', async () => {
    const locked = createFixture({ unlocked: false });
    const lockedRes = locked.orchestrator.buildUnifiedTimeline('case-1');
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) {
      expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');
    }
    expect(locked.syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);

    const unlocked = createFixture({ unlocked: true });
    const missingRes = unlocked.orchestrator.buildUnifiedTimeline('case-missing');
    expect(missingRes.ok).toBe(false);
    if (!missingRes.ok) {
      expect(missingRes.error.code).toBe('NOT_FOUND');
    }
  });

  it('O07-F02: rejects empty editReason or no-diff edit via D-15 INVALID_INPUT without mutating event or audit history', async () => {
    const { orchestrator, snapshots, syncOrchestrator } = createFixture();
    const beforeSnapshot = snapshots.get('case-1');
    const beforeHistoryLen = beforeSnapshot?.events[0]?.auditHistory.length ?? 0;

    const emptyReason = await orchestrator.upsertEventWithAudit({
      caseId: 'case-1',
      eventId: 'EVT-001',
      occurredAt: '2026-01-10',
      precision: 'day',
      title: '変更あり標題',
      description: '契約書 [[E-001]] を締結',
      editReason: '   ',
    });
    expect(emptyReason.ok).toBe(false);
    if (!emptyReason.ok) {
      expect(emptyReason.error.code).toBe('INVALID_INPUT');
    }

    const noDiff = await orchestrator.upsertEventWithAudit({
      caseId: 'case-1',
      eventId: 'EVT-001',
      occurredAt: '2026-01-10',
      precision: 'day',
      title: '請負契約締結',
      description: '契約書 [[E-001]] を締結',
      editReason: '理由はあるが差分なし',
    });
    expect(noDiff.ok).toBe(false);
    if (!noDiff.ok) {
      expect(noDiff.error.code).toBe('INVALID_INPUT');
    }

    expect(snapshots.get('case-1')?.events[0]?.auditHistory.length).toBe(beforeHistoryLen);
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] O07-C04: buildUnifiedTimelineWithRanges projects all 6 entity kinds (EVT/MSG second precision/AGR/TX scheduled+actual/DDL/REL 4 period variants)', () => {
    // Arrange
    const { orchestrator, snapshots } = createFixture();
    const base = snapshots.get('case-1');
    expect(base).toBeDefined();
    if (!base) return;

    snapshots.set('case-1', {
      ...base,
      messages: [
        {
          messageId: 'MSG-20260201-0001',
          occurredAtIso: '2026-02-01T09:15:37.000Z',
          recordedAtIso: '2026-02-01T10:00:00.000Z',
          senderRawName: '担当者A',
          actorId: 'PER-001',
          bodySummary: '支払期日の確認',
        },
      ],
      agreements: [
        {
          agreementId: 'AGR-001',
          startDateYmd: '2026-01-15',
          installmentCount: 2,
          monthlyDueDay: 25,
          amountYenPerInstallment: 100_000,
        },
      ],
      scheduledTransactions: [
        {
          txId: 'TX-SCH-001',
          agreementId: 'AGR-001',
          installmentIndex: 1,
          dueDateYmd: '2026-01-25',
          expectedAmountYen: 100_000,
        },
      ],
      actualTransactions: [
        {
          txId: 'TX-ACT-001',
          actualDateYmd: '2026-01-26',
          amountYen: 100_000,
          kind: 'actual-payment',
        },
      ],
      relations: [
        {
          relationId: 'REL-BOTH',
          fromActorId: 'ORG-001',
          toActorId: 'PER-001',
          relationType: '営業部長',
          validFromYmd: '2025-10-01',
          validToYmd: '2026-03-31',
          basisEntityIds: ['E-001'],
        },
        {
          relationId: 'REL-FROM',
          fromActorId: 'ORG-001',
          toActorId: 'PER-001',
          relationType: '顧問',
          validFromYmd: '2026-04-01',
          basisEntityIds: ['E-001'],
        },
        {
          relationId: 'REL-TO',
          fromActorId: 'ORG-001',
          toActorId: 'PER-001',
          relationType: '旧代表',
          validToYmd: '2025-09-30',
          basisEntityIds: ['E-001'],
        },
        {
          relationId: 'REL-NONE',
          fromActorId: 'ORG-001',
          toActorId: 'PER-001',
          relationType: '期間不明関係',
          basisEntityIds: [],
        },
      ],
    });

    // Act
    const projected = orchestrator.buildUnifiedTimelineWithRanges('case-1');

    // Assert
    expect(projected.ok).toBe(true);
    if (projected.ok) {
      const ids = projected.value.map((entry) => entry.item.id);
      expect(ids).toContain('EVT-001');
      expect(ids).toContain('MSG-20260201-0001');
      expect(ids).toContain('AGR-001');
      expect(ids).toContain('TX-SCH-001');
      expect(ids).toContain('TX-ACT-001');
      expect(ids).toContain('DL-001');
      expect(ids).toContain('REL-BOTH');
      expect(ids).toContain('REL-FROM');
      expect(ids).toContain('REL-TO');
      expect(ids).not.toContain('REL-NONE');

      const msgEntry = projected.value.find((e) => e.item.id === 'MSG-20260201-0001');
      expect(msgEntry?.item.precision).toBe('second');
      expect(msgEntry?.item.occurredAt).toBe('2026-02-01T09:15:37.000Z');

      const relBoth = projected.value.find((e) => e.item.id === 'REL-BOTH');
      expect(relBoth?.item.entityKind).toBe('relation');
      expect(relBoth?.item.title).toContain('2025-10-01〜2026-03-31');
    }
  });

  it('[Confirmation] O07-C05: insertUnknownDateEvent succeeds even when known anchors have non-monotonic lexoRank and keeps anchor ordering after earlier event addition', async () => {
    // Arrange: EVT-LATE-ADDED (earlier date) has larger lexoRank than EVT-LATER (later date)
    const { orchestrator, snapshots } = createFixture();
    const base = snapshots.get('case-1');
    expect(base).toBeDefined();
    if (!base) return;
    snapshots.set('case-1', {
      ...base,
      deadlines: [],
      events: [
        {
          eventId: 'EVT-LATER',
          occurredAt: '2026-02-01',
          precision: 'day',
          lexoRank: 'a',
          title: '後の出来事',
          description: '',
          linkedIds: [],
          auditHistory: [],
        },
        {
          eventId: 'EVT-LATE-ADDED',
          occurredAt: '2026-01-05',
          precision: 'day',
          lexoRank: 'z',
          title: '後から追加された前の出来事',
          description: '',
          linkedIds: [],
          auditHistory: [],
        },
      ],
    });

    // Act
    const inserted = await orchestrator.insertUnknownDateEvent({
      caseId: 'case-1',
      prevEventId: 'EVT-LATE-ADDED',
      nextEventId: 'EVT-LATER',
      title: '間の時期不明出来事',
      description: '非単調ランク間への挿入',
    });
    expect(inserted.ok).toBe(true);
    if (!inserted.ok) return;

    // Add an even earlier dated event afterwards
    const earliest = await orchestrator.upsertEventWithAudit({
      caseId: 'case-1',
      occurredAt: '2025-12-01',
      precision: 'day',
      title: 'さらに過去の出来事',
      description: '後発追加',
      editReason: '初回登録',
    });
    expect(earliest.ok).toBe(true);
    if (!earliest.ok) return;

    const timeline = orchestrator.buildUnifiedTimelineWithRanges('case-1');

    // Assert
    expect(timeline.ok).toBe(true);
    if (timeline.ok) {
      expect(timeline.value.map((entry) => entry.item.id)).toEqual([
        earliest.value.eventId,
        'EVT-LATE-ADDED',
        inserted.value.eventId,
        'EVT-LATER',
      ]);
      expect(timeline.value[2]?.estimatedRange?.earliestBound).toBe('2026-01-05');
      expect(timeline.value[2]?.estimatedRange?.latestBound).toBe('2026-02-01');
    }
  });

  it('[Confirmation] O07-C06: upsertClaim allocates CLM- ID, persists encrypted chunk, syncs FactGraphNode while preserving verificationFlags, and evaluates admissions', async () => {
    // Arrange
    const { orchestrator, snapshots, syncOrchestrator } = createFixture();
    const base = snapshots.get('case-1');
    expect(base).toBeDefined();
    if (!base) return;
    snapshots.set('case-1', {
      ...base,
      claims: [
        {
          claimId: 'CLM-001',
          side: 'self-claim',
          title: '未払報酬請求権',
          statement: '契約に基づく報酬50万円を請求する。',
          admissionStatus: 'pending',
          referenceDateYmd: '2026-01-10',
          linkedRefs: ['E-001'],
          createdAtIso: '2026-01-10T00:00:00.000Z',
          updatedAtIso: '2026-01-10T00:00:00.000Z',
        },
      ],
      graphNodes: [
        {
          id: 'CLM-001',
          entityKind: 'claim',
          label: '未払報酬請求権',
          verificationFlags: [{ flagId: 'flg-1', severity: 'warning', note: '既存AI確認フラグ' }],
        },
        ...base.graphNodes.slice(1),
      ],
    });

    // Act 1: Create new opponent claim (auto-allocated CLM-002)
    const created = await orchestrator.upsertClaim({
      caseId: 'case-1',
      side: 'opponent-allegation',
      title: '成果物瑕疵の主張',
      statement: '相手方は成果物に瑕疵があると主張している。',
      admissionStatus: 'denied',
      referenceDateYmd: '2026-03-15',
      linkedRefs: [],
      rebuttalNote: '検収完了メール E-002 で反証予定',
    });

    // Act 2: Update existing CLM-001 (must preserve verificationFlags)
    const updated = await orchestrator.upsertClaim({
      caseId: 'case-1',
      claimId: 'CLM-001',
      side: 'self-claim',
      title: '未払報酬請求権（改訂）',
      statement: '契約書 E-001 に基づく報酬50万円を請求する。',
      admissionStatus: 'admitted',
      referenceDateYmd: '2026-01-10',
      linkedRefs: ['E-001'],
    });

    const evaluated = orchestrator.evaluateClaimsAndAdmissions('case-1');

    // Assert
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.value.claim.claimId).toBe('CLM-002');
      expect(created.value.summary.unbackedClaimIds).toContain('CLM-002');
      expect(created.value.summary.disputedClaimIds).toContain('CLM-002');
    }
    expect(updated.ok).toBe(true);
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalled();

    const updatedSnapshot = snapshots.get('case-1');
    const clm1Node = updatedSnapshot?.graphNodes.find((n) => n.id === 'CLM-001');
    const clm2Node = updatedSnapshot?.graphNodes.find((n) => n.id === 'CLM-002');
    expect(clm1Node?.label).toBe('未払報酬請求権（改訂）');
    expect(clm1Node?.verificationFlags).toHaveLength(1);
    expect(clm2Node?.entityKind).toBe('claim');

    expect(evaluated.ok).toBe(true);
    if (evaluated.ok) {
      expect(evaluated.value.claims).toHaveLength(2);
      expect(evaluated.value.summary.admittedCount).toBe(1);
      expect(evaluated.value.summary.deniedCount).toBe(1);
    }
  });

  it('[Confirmation] O07-C07: buildActorDossier aggregates EVT/MSG/E/AGR/TX/DOC/CLM via D-18 with deduplicated IDs', () => {
    // Arrange
    const { orchestrator, snapshots } = createFixture();
    const base = snapshots.get('case-1');
    expect(base).toBeDefined();
    if (!base) return;
    snapshots.set('case-1', {
      ...base,
      events: [
        {
          eventId: 'EVT-001',
          occurredAt: '2026-01-10',
          precision: 'day',
          lexoRank: 'a',
          title: '契約締結',
          description: '',
          linkedIds: ['PER-001'],
          actorIds: ['PER-001'],
          auditHistory: [],
        },
      ],
      messages: [
        {
          messageId: 'MSG-20260201-0001',
          occurredAtIso: '2026-02-01T10:00:00.000Z',
          recordedAtIso: '2026-02-01T10:00:00.000Z',
          senderRawName: '担当者A',
          actorId: 'PER-001',
          bodySummary: '承知しました',
        },
      ],
      actorLinkedEntities: [
        { entityKind: 'evidence', entityId: 'E-001', actorIds: ['PER-001'] },
        { entityKind: 'agreement', entityId: 'AGR-001', actorIds: ['PER-001', 'ORG-001'] },
        { entityKind: 'transaction', entityId: 'TX-001', actorIds: ['PER-001'] },
        { entityKind: 'document', entityId: 'DOC-001', actorIds: ['PER-001'] },
      ],
    });

    // Act
    const dossier = orchestrator.buildActorDossier('case-1', 'PER-001');

    // Assert
    expect(dossier.ok).toBe(true);
    if (dossier.ok) {
      expect(dossier.value.actor.actorId).toBe('PER-001');
      expect(dossier.value.relatedRelations).toHaveLength(1);
      expect(dossier.value.linkedEntityIdsByKind.event).toEqual(['EVT-001']);
      expect(dossier.value.linkedEntityIdsByKind.message).toEqual(['MSG-20260201-0001']);
      expect(dossier.value.linkedEntityIdsByKind.evidence).toEqual(['E-001']);
      expect(dossier.value.linkedEntityIdsByKind.agreement).toEqual(['AGR-001']);
      expect(dossier.value.linkedEntityIdsByKind.transaction).toEqual(['TX-001']);
      expect(dossier.value.linkedEntityIdsByKind.document).toEqual(['DOC-001']);
      expect(dossier.value.linkedCounts.agreement).toBe(1);
      expect(dossier.value.linkedCounts.document).toBe(1);
    }
  });

  it('[Falsification #1/#3/#9] O07-F03: upsertClaim rejects locked vault, missing case, missing/softDeleted claimId, and invalid referenceDateYmd with zero persistence', async () => {
    // Arrange
    const locked = createFixture({ unlocked: false });
    const lockedRes = await locked.orchestrator.upsertClaim({
      caseId: 'case-1',
      side: 'self-claim',
      title: 'ロック中主張',
      statement: '本文',
      admissionStatus: 'pending',
      referenceDateYmd: null,
      linkedRefs: [],
    });
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(locked.syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);

    const { orchestrator, snapshots, syncOrchestrator } = createFixture();
    const base = snapshots.get('case-1');
    expect(base).toBeDefined();
    if (!base) return;
    snapshots.set('case-1', {
      ...base,
      claims: [
        {
          claimId: 'CLM-009',
          side: 'self-claim',
          title: '論理削除済',
          statement: '本文',
          admissionStatus: 'pending',
          referenceDateYmd: null,
          linkedRefs: [],
          createdAtIso: '2026-01-01T00:00:00.000Z',
          updatedAtIso: '2026-01-01T00:00:00.000Z',
          softDeleted: true,
        },
      ],
    });

    // Act
    const missingClaim = await orchestrator.upsertClaim({
      caseId: 'case-1',
      claimId: 'CLM-999',
      side: 'self-claim',
      title: '存在しない主張更新',
      statement: '本文',
      admissionStatus: 'pending',
      referenceDateYmd: null,
      linkedRefs: [],
    });
    const softDeletedUpdate = await orchestrator.upsertClaim({
      caseId: 'case-1',
      claimId: 'CLM-009',
      side: 'self-claim',
      title: '論理削除済更新試行',
      statement: '本文',
      admissionStatus: 'pending',
      referenceDateYmd: null,
      linkedRefs: [],
    });
    const invalidDate = await orchestrator.upsertClaim({
      caseId: 'case-1',
      side: 'self-claim',
      title: '不正基準日',
      statement: '本文',
      admissionStatus: 'pending',
      referenceDateYmd: '2026-02-30',
      linkedRefs: [],
    });

    // Assert
    expect(missingClaim.ok).toBe(false);
    if (!missingClaim.ok) expect(missingClaim.error.code).toBe('NOT_FOUND');
    expect(softDeletedUpdate.ok).toBe(false);
    if (!softDeletedUpdate.ok) expect(softDeletedUpdate.error.code).toBe('NOT_FOUND');
    expect(invalidDate.ok).toBe(false);
    if (!invalidDate.ok) expect(invalidDate.error.code).toBe('INVALID_INPUT');
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #4/#9] O07-F04: buildActorDossier rejects locked vault, missing case, and unknown actorId, while deduplicating repeated links', () => {
    // Arrange
    const locked = createFixture({ unlocked: false });
    const lockedRes = locked.orchestrator.buildActorDossier('case-1', 'PER-001');
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');

    const { orchestrator, snapshots } = createFixture();
    const missingCase = orchestrator.buildActorDossier('case-missing', 'PER-001');
    expect(missingCase.ok).toBe(false);
    if (!missingCase.ok) expect(missingCase.error.code).toBe('NOT_FOUND');

    const missingActor = orchestrator.buildActorDossier('case-1', 'ACT-999');
    expect(missingActor.ok).toBe(false);
    if (!missingActor.ok) expect(missingActor.error.code).toBe('NOT_FOUND');

    const base = snapshots.get('case-1');
    expect(base).toBeDefined();
    if (!base) return;
    snapshots.set('case-1', {
      ...base,
      actorLinkedEntities: [
        { entityKind: 'document', entityId: 'DOC-001', actorIds: ['PER-001'] },
        { entityKind: 'document', entityId: 'DOC-001', actorIds: ['PER-001'] },
      ],
    });

    // Act
    const dedup = orchestrator.buildActorDossier('case-1', 'PER-001');

    // Assert
    expect(dedup.ok).toBe(true);
    if (dedup.ok) {
      expect(dedup.value.linkedEntityIdsByKind.document).toEqual(['DOC-001']);
      expect(dedup.value.linkedCounts.document).toBe(1);
    }
  });

  it('[Confirmation] O07-C08: importPassbookStatementAndRecordTransactions parses BOM/quoted CSV, audits balance, allocates non-colliding TX IDs, persists under CK, and updates actorLinkedEntities', async () => {
    // Arrange
    const { orchestrator, snapshots, syncOrchestrator } = createFixture();
    const base = snapshots.get('case-1');
    expect(base).toBeDefined();
    if (!base) return;
    snapshots.set('case-1', {
      ...base,
      actors: [
        { actorId: 'ACT-001', kind: 'person', displayName: '支払者太郎', parentOrgActorId: null },
        { actorId: 'ACT-002', kind: 'person', displayName: '受取者花子', parentOrgActorId: null },
      ],
      agreements: [
        {
          agreementId: 'AGR-001',
          startDateYmd: '2026-04-01',
          installmentCount: 2,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
        },
      ],
      scheduledTransactions: [
        {
          txId: 'TX-20260425-0001',
          agreementId: 'AGR-001',
          installmentIndex: 1,
          dueDateYmd: '2026-04-25',
          expectedAmountYen: 50000,
        },
      ],
    });

    const bankCsv = [
      '\uFEFF日付,摘要,入金額,出金額,残高',
      '2026-04-25,"フリコミ, ヤマダ","50,000","0","150,000"',
      '2026-04-25,"ツイカフリコミ","10,000","0","160,000"',
    ].join('\n');

    // Act
    const imported = await orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-1',
      rawStatementText: bankCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
      sourceEvidenceId: 'E-005',
      agreementId: 'AGR-001',
      payerActorId: 'ACT-001',
      payeeActorId: 'ACT-002',
    });

    // Assert
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.audit.balanced).toBe(true);
    expect(imported.value.audit.discrepancyRowIndexes).toEqual([]);
    expect(imported.value.recordedTransactions).toHaveLength(2);
    expect(imported.value.recordedTransactions.map((tx) => tx.txId)).toEqual([
      'TX-20260425-0002',
      'TX-20260425-0003',
    ]);
    expect(imported.value.recordedTransactions[0]?.evidenceSubAnchor).toBe('E-005#row1');
    expect(imported.value.recordedTransactions[0]?.memo).toBe('フリコミ, ヤマダ');
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(1);

    const dossier = orchestrator.buildActorDossier('case-1', 'ACT-001');
    expect(dossier.ok).toBe(true);
    if (dossier.ok) {
      expect(dossier.value.linkedEntityIdsByKind.transaction).toEqual([
        'TX-20260425-0002',
        'TX-20260425-0003',
      ]);
    }
  });

  it('[Confirmation] O07-C09: importPassbookStatementAndRecordTransactions allows discrepancy import when discrepancyPolicy is explicitly allow-with-user-confirmation', async () => {
    // Arrange
    const { orchestrator, syncOrchestrator } = createFixture();
    const brokenCsv = [
      '日付,摘要,入金額,出金額,残高',
      '2026-04-25,振込1,50000,0,150000',
      '2026-04-28,振込2,30000,0,200000',
    ].join('\n');

    // Act
    const imported = await orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-1',
      rawStatementText: brokenCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
      discrepancyPolicy: 'allow-with-user-confirmation',
    });

    // Assert
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.audit.balanced).toBe(false);
    expect(imported.value.audit.discrepancyRowIndexes).toEqual([2]);
    expect(imported.value.recordedTransactions).toHaveLength(2);
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(1);
  });

  it('[Falsification #7/#9] O07-F05: importPassbookStatementAndRecordTransactions rejects balance discrepancy by default and explicit reject with details and zero persistence', async () => {
    // Arrange
    const { orchestrator, snapshots, syncOrchestrator } = createFixture();
    const brokenCsv = [
      '日付,摘要,入金額,出金額,残高',
      '2026-04-25,振込1,50000,0,150000',
      '2026-04-28,抜粋抜け疑い,30000,0,200000',
    ].join('\n');

    // Act
    const defaultRes = await orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-1',
      rawStatementText: brokenCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
    });
    const explicitReject = await orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-1',
      rawStatementText: brokenCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
      discrepancyPolicy: 'reject',
    });

    // Assert
    for (const res of [defaultRes, explicitReject]) {
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVARIANT_VIOLATION');
        expect(res.error.details).toEqual({
          discrepancyRowIndexes: [2],
          parsedRowCount: 2,
        });
      }
    }
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
    expect(snapshots.get('case-1')?.actualTransactions).toHaveLength(0);
  });

  it('[Falsification #1/#3/#9] O07-F06: importPassbookStatementAndRecordTransactions rejects locked vault, missing case/agreement/actor, invalid sourceEvidenceId, and preserves snapshot on persist failure', async () => {
    // Arrange
    const validCsv = '日付,摘要,入金額,出金額,残高\n2026-04-25,振込,50000,0,150000';
    const locked = createFixture({ unlocked: false });

    const lockedRes = await locked.orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-1',
      rawStatementText: validCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
    });
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');

    const { orchestrator, snapshots, syncOrchestrator } = createFixture();
    const missingCase = await orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-missing',
      rawStatementText: validCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
    });
    const missingAgr = await orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-1',
      rawStatementText: validCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
      agreementId: 'AGR-999',
    });
    const missingActor = await orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-1',
      rawStatementText: validCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
      payerActorId: 'ACT-999',
    });
    const badEvidenceId = await orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-1',
      rawStatementText: validCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
      sourceEvidenceId: 'BAD-ID',
    });

    expect(missingCase.ok).toBe(false);
    if (!missingCase.ok) expect(missingCase.error.code).toBe('NOT_FOUND');
    expect(missingAgr.ok).toBe(false);
    if (!missingAgr.ok) expect(missingAgr.error.code).toBe('NOT_FOUND');
    expect(missingActor.ok).toBe(false);
    if (!missingActor.ok) expect(missingActor.error.code).toBe('NOT_FOUND');
    expect(badEvidenceId.ok).toBe(false);
    if (!badEvidenceId.ok) expect(badEvidenceId.error.code).toBe('INVALID_INPUT');
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);

    // Act: persistence failure must not mutate snapshot
    vi.mocked(syncOrchestrator.persistEncryptedChunk).mockResolvedValueOnce({
      ok: false,
      error: { code: 'EXTERNAL_IO_ERROR', message: 'storage down' },
    });
    const persistFailed = await orchestrator.importPassbookStatementAndRecordTransactions({
      caseId: 'case-1',
      rawStatementText: validCsv,
      openingBalanceYen: 100000,
      direction: 'deposits-only',
    });
    expect(persistFailed.ok).toBe(false);
    if (!persistFailed.ok) expect(persistFailed.error.code).toBe('EXTERNAL_IO_ERROR');
    expect(snapshots.get('case-1')?.actualTransactions).toHaveLength(0);
  });

  it('[v1.9] O07-C08 / O07-F08: upsertContext / updateFactGraphEdge / updateMessageMetadata の契約検証', async () => {
    const { orchestrator } = createFixture();
    expect(typeof orchestrator.upsertContext).toBe('function');
    expect(typeof orchestrator.updateFactGraphEdge).toBe('function');
    expect(typeof orchestrator.updateMessageMetadata).toBe('function');

    const badCtx = await orchestrator.upsertContext?.({
      caseId: 'case-1',
      title: '   ',
      description: '空タイトル拒否',
      category: 'property-condition',
    });
    expect(badCtx?.ok).toBe(false);
    if (badCtx && !badCtx.ok) expect(badCtx.error.code).toBe('INVALID_INPUT');

    const createdCtx = await orchestrator.upsertContext?.({
      caseId: 'case-1',
      title: '築30年木造物件',
      description: '配管老朽化',
      category: 'property-condition',
    });
    expect(createdCtx?.ok).toBe(true);
    if (createdCtx?.ok) {
      expect(createdCtx.value.context.contextId).toMatch(/^CTX-\d{3}$/);
    }
  });

  describe('[v2.2] REQ-167 #3/#4/#9: registerLegalDeadline / toggleNodeAiFlagResolved / ACT-エッジ更新＆監査', () => {
    it('[Confirmation] O07-C12: registerLegalDeadline が実採番 ID の LegalDeadlineRecord を返却し事案台帳と暗号化チャンクへ永続化する', async () => {
      const { orchestrator, snapshots, syncOrchestrator } = createFixture();
      expect(typeof orchestrator.registerLegalDeadline).toBe('function');

      const res = await orchestrator.registerLegalDeadline?.({
        caseId: 'case-1',
        title: '内容証明の回答期限',
        dueDateYmd: '2026-04-20',
        category: 'notice-response',
        description: '到達から14日以内',
        lawRef: '民法606条',
      });

      expect(res?.ok).toBe(true);
      if (!res?.ok) return;
      expect(res.value.deadline.deadlineId).toMatch(/^DDL-\d{8}-\d{3}$/);
      expect(res.value.deadline.title).toBe('内容証明の回答期限');
      expect(res.value.deadline.dueDateYmd).toBe('2026-04-20');
      const stored = snapshots
        .get('case-1')
        ?.deadlines.find((d) => d.deadlineId === res.value.deadline.deadlineId);
      expect(stored).toBeDefined();
      expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalled();
    });

    it('[Confirmation] O07-C13: toggleNodeAiFlagResolved が対象フラグの resolved 状態を永続トグルする', async () => {
      const { orchestrator, snapshots, syncOrchestrator } = createFixture();
      const base = snapshots.get('case-1');
      expect(base).toBeDefined();
      if (!base) return;
      snapshots.set('case-1', {
        ...base,
        graphNodes: [
          {
            id: 'CLM-001',
            entityKind: 'claim',
            label: '未払報酬請求権',
            verificationFlags: [
              { flagId: 'flg-1', severity: 'warning', note: '裏付け証跡を確認してください' },
            ],
          },
          ...base.graphNodes.slice(1),
        ],
      });

      expect(typeof orchestrator.toggleNodeAiFlagResolved).toBe('function');
      const first = await orchestrator.toggleNodeAiFlagResolved?.({
        caseId: 'case-1',
        nodeId: 'CLM-001',
        flagId: 'flg-1',
      });
      expect(first?.ok).toBe(true);
      if (first?.ok) expect(first.value.resolved).toBe(true);

      const second = await orchestrator.toggleNodeAiFlagResolved?.({
        caseId: 'case-1',
        nodeId: 'CLM-001',
        flagId: 'flg-1',
      });
      expect(second?.ok).toBe(true);
      if (second?.ok) expect(second.value.resolved).toBe(false);
      expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(2);
    });

    it('[Confirmation] O07-C14: buildFactEvidenceGraph と updateFactGraphEdge が既知人物 ACT-↔ACT- 関係線をダングリング誤検知せず端点・期間・根拠を更新できる', async () => {
      const { orchestrator, snapshots } = createFixture();
      const base = snapshots.get('case-1');
      expect(base).toBeDefined();
      if (!base) return;
      snapshots.set('case-1', {
        ...base,
        actors: [
          { actorId: 'ACT-001', kind: 'organization', displayName: '本社', parentOrgActorId: null },
          {
            actorId: 'ACT-002',
            kind: 'person',
            displayName: '担当者A',
            parentOrgActorId: 'ACT-001',
          },
          {
            actorId: 'ACT-003',
            kind: 'person',
            displayName: '担当者B',
            parentOrgActorId: 'ACT-001',
          },
        ],
        graphEdges: [
          ...base.graphEdges,
          {
            edgeId: 'edge-act-1',
            fromId: 'ACT-001',
            toId: 'ACT-002',
            kind: 'hierarchy',
            label: '指揮命令',
          },
        ],
      });

      const audited = orchestrator.buildFactEvidenceGraph('case-1');
      expect(audited.ok).toBe(true);
      if (audited.ok) {
        expect(audited.value.audit.danglingEdgeIds).not.toContain('edge-act-1');
      }

      const updated = await orchestrator.updateFactGraphEdge?.({
        caseId: 'case-1',
        edgeId: 'edge-act-1',
        patch: {
          toId: 'ACT-003',
          periodLabel: '2025/04〜2026/03',
          basisRefs: ['E-001'],
        },
      });
      expect(updated?.ok).toBe(true);
      if (updated?.ok) {
        const target = updated.value.edges.find((e) => e.edgeId === 'edge-act-1');
        expect(target?.toId).toBe('ACT-003');
        expect(target?.periodLabel).toBe('2025/04〜2026/03');
        expect(target?.basisRefs).toEqual(['E-001']);
      }
    });

    it('[Falsification #1/#6/#7] O07-F07: registerLegalDeadline・toggleNodeAiFlagResolved がロック状態・不存在ID・空タイトル/不正日付を型安全 Result で拒否する', async () => {
      const locked = createFixture({ unlocked: false });
      const lockedDdl = await locked.orchestrator.registerLegalDeadline?.({
        caseId: 'case-1',
        title: '期限',
        dueDateYmd: '2026-05-01',
        category: 'notice-response',
      });
      expect(lockedDdl?.ok).toBe(false);
      if (lockedDdl && !lockedDdl.ok) expect(lockedDdl.error.code).toBe('AUTHORIZATION_DENIED');

      const lockedFlag = await locked.orchestrator.toggleNodeAiFlagResolved?.({
        caseId: 'case-1',
        nodeId: 'CLM-001',
        flagId: 'flg-1',
      });
      expect(lockedFlag?.ok).toBe(false);
      if (lockedFlag && !lockedFlag.ok) expect(lockedFlag.error.code).toBe('AUTHORIZATION_DENIED');

      const { orchestrator, syncOrchestrator } = createFixture();
      const badTitle = await orchestrator.registerLegalDeadline?.({
        caseId: 'case-1',
        title: '   ',
        dueDateYmd: '2026-05-01',
        category: 'notice-response',
      });
      expect(badTitle?.ok).toBe(false);
      if (badTitle && !badTitle.ok) expect(badTitle.error.code).toBe('INVALID_INPUT');

      const badDate = await orchestrator.registerLegalDeadline?.({
        caseId: 'case-1',
        title: '不正日',
        dueDateYmd: '2026-02-30',
        category: 'notice-response',
      });
      expect(badDate?.ok).toBe(false);
      if (badDate && !badDate.ok) expect(badDate.error.code).toBe('INVALID_INPUT');

      const missingFlag = await orchestrator.toggleNodeAiFlagResolved?.({
        caseId: 'case-1',
        nodeId: 'NO-SUCH-NODE',
        flagId: 'flg-1',
      });
      expect(missingFlag?.ok).toBe(false);
      if (missingFlag && !missingFlag.ok) expect(missingFlag.error.code).toBe('NOT_FOUND');
      expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
    });
  });

  describe('[v2.3] O-07 Rev.6: 全9種統一日時表現更新 ＆ 時系列エッジ2種双方向同期 (REQ-170, REQ-171, REQ-173)', () => {
    it('[Confirmation] O07-C01 / O07-C02 (v2.3): updateEntityTemporalExpression が全9種を保存し、EVT監査・後方互換アンカー・配置済timeline-next単一トランザクション同期・案A未配置保護を行う', async () => {
      const { orchestrator, snapshots, syncOrchestrator } = createFixture();
      const base = snapshots.get('case-1')!;
      snapshots.set('case-1', {
        ...base,
        contexts: [
          {
            contextId: 'CTX-001',
            title: '物件前提',
            description: '築30年',
            category: 'property-condition',
            actorIds: [],
            evidenceIds: [],
            createdAtIso: '2026-01-01T00:00:00Z',
            updatedAtIso: '2026-01-01T00:00:00Z',
          },
        ],
        claims: [
          {
            claimId: 'CLM-001',
            side: 'self-claim',
            title: '修繕請求',
            statement: '本文',
            admissionStatus: 'pending',
            referenceDateYmd: null,
            linkedRefs: [],
            createdAtIso: '2026-01-01T00:00:00Z',
            updatedAtIso: '2026-01-01T00:00:00Z',
          },
        ],
        messages: [
          {
            messageId: 'MSG-20260115-0001',
            occurredAtIso: '2026-01-15T09:00:00Z',
            recordedAtIso: '2026-01-15T09:00:00Z',
            senderRawName: '相手方原本送信者',
            bodySummary: '原本本文は絶対不変',
          },
        ],
        agreements: [
          {
            agreementId: 'AGR-001',
            startDateYmd: '2026-01-01',
            installmentCount: 1,
            monthlyDueDay: 25,
            amountYenPerInstallment: 100000,
          },
        ],
        actualTransactions: [
          {
            txId: 'TX-001',
            actualDateYmd: '2026-01-25',
            amountYen: 100000,
            kind: 'actual-payment',
            memo: '振込',
          },
        ],
        graphNodes: [
          ...base.graphNodes,
          { id: 'EVT-002', entityKind: 'event', label: '催告書送付', verificationFlags: [] },
        ],
      });

      expect(typeof orchestrator.updateEntityTemporalExpression).toBe('function');
      const resEvt = await orchestrator.updateEntityTemporalExpression?.({
        caseId: 'case-1',
        entityRefId: 'EVT-002',
        temporalExpression: {
          kind: 'between',
          lower: { kind: 'entity', refId: 'EVT-001' },
          upper: { kind: 'entity', refId: 'MSG-20260115-0001' },
        },
        editReason: '範囲時期の特定',
      });
      expect(resEvt?.ok).toBe(true);
      if (!resEvt?.ok) return;

      const updatedSnap = snapshots.get('case-1')!;
      const evt2 = updatedSnap.events.find((e) => e.eventId === 'EVT-002');
      expect(evt2?.temporalExpression).toEqual({
        kind: 'between',
        lower: { kind: 'entity', refId: 'EVT-001' },
        upper: { kind: 'entity', refId: 'MSG-20260115-0001' },
      });
      expect(evt2?.anchorPrevEventId).toBe('EVT-001');
      expect(evt2?.anchorNextEventId).toBeNull();
      expect(evt2?.auditHistory.length).toBeGreaterThanOrEqual(1);
      // 配置済 EVT-001 → EVT-002 のみ timeline-next が追加され、未配置 MSG は graphNodes へ追加されない
      expect(
        updatedSnap.graphEdges.some(
          (e) => e.fromId === 'EVT-001' && e.toId === 'EVT-002' && e.kind === 'timeline-next',
        ),
      ).toBe(true);
      expect(updatedSnap.graphNodes.some((n) => n.id === 'MSG-20260115-0001')).toBe(false);
      expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(1);

      // 残り全種（CTX/CLM/DDL/AGR/TX/MSG/E/DOC）すべて保存でき、MSG 原本は不変
      for (const refId of [
        'CTX-001',
        'CLM-001',
        'DL-001',
        'AGR-001',
        'TX-001',
        'MSG-20260115-0001',
        'E-001',
        'DOC-001',
      ]) {
        const r = await orchestrator.updateEntityTemporalExpression?.({
          caseId: 'case-1',
          entityRefId: refId,
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-001' } },
        });
        expect(r?.ok, refId).toBe(true);
      }
      const msgAfter = snapshots
        .get('case-1')
        ?.messages?.find((m) => m.messageId === 'MSG-20260115-0001');
      expect(msgAfter?.occurredAtIso).toBe('2026-01-15T09:00:00Z');
      expect(msgAfter?.senderRawName).toBe('相手方原本送信者');
      expect(msgAfter?.bodySummary).toBe('原本本文は絶対不変');
    });

    it('[Confirmation] O07-C03 / O07-C04 / O07-C05 / O07-C06 (v2.3): causes・supports保護および updateFactGraphEdge による双方向単一トランザクション同期を保証する', async () => {
      const { orchestrator, snapshots } = createFixture();
      const base = snapshots.get('case-1')!;
      snapshots.set('case-1', {
        ...base,
        events: [
          ...base.events,
          {
            eventId: 'EVT-003',
            occurredAt: null,
            precision: 'unknown',
            temporalExpression: {
              kind: 'between',
              lower: { kind: 'entity', refId: 'EVT-001' },
              upper: { kind: 'entity', refId: 'EVT-002' },
            },
            lexoRank: 'm',
            title: '中間出来事',
            description: '',
            linkedIds: [],
            auditHistory: [],
          },
        ],
        graphNodes: [
          ...base.graphNodes,
          { id: 'EVT-002', entityKind: 'event', label: '催告', verificationFlags: [] },
          { id: 'EVT-003', entityKind: 'event', label: '中間', verificationFlags: [] },
        ],
        graphEdges: [
          { edgeId: 'edge-tn', fromId: 'EVT-001', toId: 'EVT-003', kind: 'timeline-next' },
          { edgeId: 'edge-causes', fromId: 'EVT-003', toId: 'EVT-002', kind: 'causes' },
          { edgeId: 'edge-supports', fromId: 'EVT-001', toId: 'EVT-003', kind: 'supports' },
        ],
      });

      // O07-C03: EVT-003 を暦日確定へ変更 → timeline-next のみ削除、causes と supports は保護
      const fixedRes = await orchestrator.updateEntityTemporalExpression?.({
        caseId: 'case-1',
        entityRefId: 'EVT-003',
        temporalExpression: { kind: 'day', dateText: '2026-02-01' },
      });
      expect(fixedRes?.ok).toBe(true);
      const edgesAfterFixed = snapshots.get('case-1')?.graphEdges ?? [];
      expect(edgesAfterFixed.some((e) => e.edgeId === 'edge-tn')).toBe(false);
      expect(edgesAfterFixed.some((e) => e.edgeId === 'edge-causes')).toBe(true);
      expect(edgesAfterFixed.some((e) => e.edgeId === 'edge-supports')).toBe(true);

      // O07-C04 & O07-C06: 非時系列(supports→contradicts)更新では日時不変、supports→timeline-next で終点 CLM-001 が after(EVT-001) へ同期
      const snapNow = snapshots.get('case-1')!;
      snapshots.set('case-1', {
        ...snapNow,
        claims: [
          {
            claimId: 'CLM-001',
            side: 'self-claim',
            title: '未払請求',
            statement: '',
            admissionStatus: 'pending',
            referenceDateYmd: null,
            linkedRefs: [],
            createdAtIso: '2026-01-01T00:00:00Z',
            updatedAtIso: '2026-01-01T00:00:00Z',
          },
        ],
        graphEdges: [
          ...snapNow.graphEdges,
          { edgeId: 'edge-nt', fromId: 'EVT-001', toId: 'CLM-001', kind: 'supports' },
        ],
      });

      const ntUpdated = await orchestrator.updateFactGraphEdge?.({
        caseId: 'case-1',
        edgeId: 'edge-nt',
        patch: { kind: 'contradicts' },
      });
      expect(ntUpdated?.ok).toBe(true);
      expect(snapshots.get('case-1')?.temporalExpressionsByRefId?.['CLM-001']).toBeUndefined();

      const promoted = await orchestrator.updateFactGraphEdge?.({
        caseId: 'case-1',
        edgeId: 'edge-nt',
        patch: { kind: 'timeline-next' },
      });
      expect(promoted?.ok).toBe(true);
      expect(snapshots.get('case-1')?.temporalExpressionsByRefId?.['CLM-001']).toEqual({
        kind: 'after',
        lower: { kind: 'entity', refId: 'EVT-001' },
      });

      // O07-C05: timeline-next → supports 降格で CLM-001 は unknown へ戻る
      const demoted = await orchestrator.updateFactGraphEdge?.({
        caseId: 'case-1',
        edgeId: 'edge-nt',
        patch: { kind: 'supports' },
      });
      expect(demoted?.ok).toBe(true);
      expect(snapshots.get('case-1')?.temporalExpressionsByRefId?.['CLM-001']).toEqual({
        kind: 'unknown',
      });
    });

    it('[Falsification #6/#7/#8/#9] O07-F01 / O07-F02 / O07-F03 / O07-F04 (v2.3): ロック・不在・不正入力時の無変更ロールバックおよび原本/causes/非時系列保護を保証する', async () => {
      const locked = createFixture({ unlocked: false });
      const lockedRes = await locked.orchestrator.updateEntityTemporalExpression?.({
        caseId: 'case-1',
        entityRefId: 'EVT-001',
        temporalExpression: { kind: 'unknown' },
      });
      expect(lockedRes?.ok).toBe(false);
      if (lockedRes && !lockedRes.ok) expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');

      const { orchestrator, snapshots, syncOrchestrator } = createFixture();
      const beforeJson = JSON.stringify(snapshots.get('case-1'));

      const missingCase = await orchestrator.updateEntityTemporalExpression?.({
        caseId: 'case-missing',
        entityRefId: 'EVT-001',
        temporalExpression: { kind: 'unknown' },
      });
      expect(missingCase?.ok).toBe(false);
      if (missingCase && !missingCase.ok) expect(missingCase.error.code).toBe('NOT_FOUND');

      const missingEntity = await orchestrator.updateEntityTemporalExpression?.({
        caseId: 'case-1',
        entityRefId: 'EVT-99999999-9999',
        temporalExpression: { kind: 'unknown' },
      });
      expect(missingEntity?.ok).toBe(false);
      if (missingEntity && !missingEntity.ok) expect(missingEntity.error.code).toBe('NOT_FOUND');

      for (const badExpr of [
        { kind: 'after', lower: { kind: 'entity', refId: 'EVT-001' } } as const,
        { kind: 'day', dateText: '2025-02-29' } as const,
        {
          kind: 'between',
          lower: { kind: 'date', dateText: '2025-10-30', precision: 'day' },
          upper: { kind: 'date', dateText: '2025-10-15', precision: 'day' },
        } as const,
      ]) {
        const res = await orchestrator.updateEntityTemporalExpression?.({
          caseId: 'case-1',
          entityRefId: 'EVT-001',
          temporalExpression: badExpr,
        });
        expect(res?.ok).toBe(false);
        if (res && !res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }

      expect(JSON.stringify(snapshots.get('case-1'))).toBe(beforeJson);
      expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
    });

    it('[White-Box Falsification] O07-WF01 (v2.3): 非時系列対象(ACT-/LAW-)への updateEntityTemporalExpression を INVALID_INPUT で無変更拒否し、E-/MSG- 原本フィールドの不変性を再検証する', async () => {
      const { orchestrator, snapshots, syncOrchestrator } = createFixture();
      const base = snapshots.get('case-1')!;
      snapshots.set('case-1', {
        ...base,
        actors: [
          ...base.actors,
          {
            actorId: 'ACT-001',
            displayName: '相手方管理会社',
            kind: 'organization',
            roleTitle: '貸主代理',
          },
        ],
        messages: [
          {
            messageId: 'MSG-20260120-0001',
            occurredAtIso: '2026-01-20T12:00:00Z',
            recordedAtIso: '2026-01-20T12:05:00Z',
            senderRawName: '不変送信者',
            bodySummary: '不変本文テキスト',
          },
        ],
      });
      const beforeJson = JSON.stringify(snapshots.get('case-1'));

      for (const nonTimelineRefId of ['ACT-001', 'LAW-001']) {
        const denied = await orchestrator.updateEntityTemporalExpression?.({
          caseId: 'case-1',
          entityRefId: nonTimelineRefId,
          temporalExpression: { kind: 'after', lower: { kind: 'entity', refId: 'EVT-001' } },
        });
        expect(denied?.ok, nonTimelineRefId).toBe(false);
        if (denied && !denied.ok) expect(denied.error.code).toBe('INVALID_INPUT');
      }
      expect(JSON.stringify(snapshots.get('case-1'))).toBe(beforeJson);
      expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);

      // E-001 と MSG-20260120-0001 は temporalExpression のみ更新し原本フィールドを一切変更しない
      const eventsBefore = JSON.stringify(snapshots.get('case-1')?.events);
      const evRes = await orchestrator.updateEntityTemporalExpression?.({
        caseId: 'case-1',
        entityRefId: 'E-001',
        temporalExpression: {
          kind: 'between',
          lower: { kind: 'date', dateText: '2026-01-05', precision: 'day' },
          upper: { kind: 'entity', refId: 'EVT-001' },
        },
      });
      expect(evRes?.ok).toBe(true);
      expect(snapshots.get('case-1')?.temporalExpressionsByRefId?.['E-001']).toEqual({
        kind: 'between',
        lower: { kind: 'date', dateText: '2026-01-05', precision: 'day' },
        upper: { kind: 'entity', refId: 'EVT-001' },
      });
      expect(JSON.stringify(snapshots.get('case-1')?.events)).toBe(eventsBefore);

      const msgRes = await orchestrator.updateEntityTemporalExpression?.({
        caseId: 'case-1',
        entityRefId: 'MSG-20260120-0001',
        temporalExpression: { kind: 'before', upper: { kind: 'entity', refId: 'EVT-001' } },
      });
      expect(msgRes?.ok).toBe(true);
      const msgAfter = snapshots
        .get('case-1')
        ?.messages?.find((m) => m.messageId === 'MSG-20260120-0001');
      expect(msgAfter?.occurredAtIso).toBe('2026-01-20T12:00:00Z');
      expect(msgAfter?.recordedAtIso).toBe('2026-01-20T12:05:00Z');
      expect(msgAfter?.senderRawName).toBe('不変送信者');
      expect(msgAfter?.bodySummary).toBe('不変本文テキスト');
    });
  });
});
