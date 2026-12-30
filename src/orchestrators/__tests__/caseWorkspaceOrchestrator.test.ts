import { describe, expect, it, vi } from 'vitest';
import type { CryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient.contract';
import type { OfficePreviewAdapter } from '../../adapters/export/officePreviewAdapter.contract';
import type { BrowserOcrAndPdfInspectAdapter } from '../../adapters/media/browserOcrAndPdfInspectAdapter.contract';
import type { IndexedDbVaultStore } from '../../adapters/storage/indexedDbVaultStore.contract';
import { multiChatDiffEngine } from '../../domain/chat/multiChatDiffEngine';
import type { CascadeEnvelope, ClockPort, CsprngPort } from '../../domain/common/contracts';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import type { UnlockedKeyRing } from '../../domain/crypto/keyHierarchyEngine.contract';
import { documentRevisionEngine } from '../../domain/document/documentRevisionEngine';
import type { ReusableTemplateSpec } from '../../domain/document/documentRevisionEngine.contract';
import { evidenceIntegrityEngine } from '../../domain/evidence/evidenceIntegrityEngine';
import { redactionRecipeEngine } from '../../domain/evidence/redactionRecipeEngine';
import { unifiedIdAndBacklinkEngine } from '../../domain/identity/unifiedIdAndBacklinkEngine';
import { crossCaseMigrationPlanner } from '../../domain/migration/crossCaseMigrationPlanner';
import type { CaseReferenceSnapshot } from '../../domain/migration/crossCaseMigrationPlanner.contract';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import type { PseudonymRule } from '../../domain/privacy/pseudonymMappingEngine.contract';
import { vaultSearchIndexEngine } from '../../domain/search/vaultSearchIndexEngine';
import { createCaseWorkspaceOrchestrator } from '../caseWorkspaceOrchestrator';
import type {
  CaseTrashableEntityRecord,
  CaseWorkspaceSessionPort,
  TrashableEntityKind,
} from '../caseWorkspaceOrchestrator.contract';
import type { SyncAndPreservationOrchestrator } from '../syncAndPreservationOrchestrator.contract';
import type { WorkspaceUiFeedbackOrchestrator } from '../workspaceUiFeedbackOrchestrator.contract';

function createFixture(overrides?: {
  unlocked?: boolean;
  approved?: boolean;
  approvedActions?: Partial<
    Record<
      | 'erase-case'
      | 'permanently-delete-evidence'
      | 'permanently-delete-entity'
      | 'migrate-master-asset'
      | 'convert-doc-to-template'
      | 'deep-copy-case',
      boolean
    >
  >;
  caseRefs?: readonly CaseReferenceSnapshot[];
  persistFail?: boolean;
  globalTemplates?: readonly ReusableTemplateSpec[];
  omitGlobalTemplatesPort?: boolean;
  globalPseudonymRules?: readonly PseudonymRule[];
  casePseudonymRules?: readonly PseudonymRule[];
  caseRulesByCaseId?: Record<string, readonly PseudonymRule[]>;
  omitMigrationPorts?: boolean;
  trashableEntities?: readonly CaseTrashableEntityRecord[];
  omitTrashPorts?: boolean;
}) {
  let unlocked = overrides?.unlocked ?? true;
  const approved = overrides?.approved ?? true;
  const caseRefs = overrides?.caseRefs ?? [];
  const deleteChunkSpy = vi.fn(async () => ({ ok: true as const, value: undefined }));
  const savedTemplates: ReusableTemplateSpec[] = [...(overrides?.globalTemplates ?? [])];
  const saveGlobalTemplateSpy = vi.fn(async (template: ReusableTemplateSpec) => {
    savedTemplates.push(template);
    return { ok: true as const, value: undefined };
  });
  let currentGlobalRules: readonly PseudonymRule[] = overrides?.globalPseudonymRules ?? [];
  let currentCaseRules: readonly PseudonymRule[] = overrides?.casePseudonymRules ?? [
    {
      id: 'r-1',
      scope: 'case',
      sourceText: '山田太郎',
      replacementText: '甲氏',
      category: 'person',
    },
  ];
  const caseRulesMap: Record<string, readonly PseudonymRule[]> = {
    ...(overrides?.caseRulesByCaseId ?? {}),
  };
  const savePseudonymRuleMigrationSpy = vi.fn(
    async (
      _caseId: string,
      nextGlobalRules: readonly PseudonymRule[],
      nextCaseRules: readonly PseudonymRule[],
    ) => {
      currentGlobalRules = nextGlobalRules;
      currentCaseRules = nextCaseRules;
      return { ok: true as const, value: undefined };
    },
  );
  const saveCaseToCasePseudonymRuleMigrationSpy = vi.fn(
    async (
      sourceCaseId: string,
      targetCaseId: string,
      nextSourceCaseRules: readonly PseudonymRule[],
      nextTargetCaseRules: readonly PseudonymRule[],
    ) => {
      caseRulesMap[sourceCaseId] = nextSourceCaseRules;
      caseRulesMap[targetCaseId] = nextTargetCaseRules;
      return { ok: true as const, value: undefined };
    },
  );
  const trashableStore: CaseTrashableEntityRecord[] = [...(overrides?.trashableEntities ?? [])];
  const applyEntityTrashActionSpy = vi.fn(
    async (input: {
      readonly caseId: string;
      readonly entityKind: TrashableEntityKind;
      readonly entityId: string;
      readonly action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete';
      readonly changedAtIso: string;
    }) => {
      const idx = trashableStore.findIndex(
        (item) => item.entityKind === input.entityKind && item.entityId === input.entityId,
      );
      if (idx >= 0) {
        if (input.action === 'permanently-delete') {
          trashableStore.splice(idx, 1);
        } else {
          trashableStore[idx] = {
            ...trashableStore[idx],
            softDeleted: input.action === 'move-to-trash',
            deletedAtIso: input.action === 'move-to-trash' ? input.changedAtIso : null,
          };
        }
      }
      return { ok: true as const, value: undefined };
    },
  );
  const keyRing: UnlockedKeyRing = {
    mvk: new Uint8Array(32).fill(1),
    glk: new Uint8Array(32).fill(2),
    caseKeys: {},
  };

  const sessionPort: CaseWorkspaceSessionPort = {
    isUnlocked: () => unlocked,
    getTenantUid: () => (unlocked ? 'tenant-u1' : null),
    getUnlockedKeyRing: () => (unlocked ? keyRing : null),
    isConfirmationApproved: (action) => overrides?.approvedActions?.[action] ?? approved,
    getMergedPseudonymRules: () => {
      const merged = pseudonymMappingEngine.mergeRules(currentGlobalRules, currentCaseRules);
      return merged.ok ? merged.value : [...currentGlobalRules, ...currentCaseRules];
    },
    getCaseReferenceSnapshots: () => caseRefs,
    ...(overrides?.omitGlobalTemplatesPort
      ? {}
      : {
          getGlobalTemplates: () => savedTemplates,
          saveGlobalTemplate: saveGlobalTemplateSpy,
        }),
    ...(overrides?.omitMigrationPorts
      ? {}
      : {
          getGlobalPseudonymRules: () => currentGlobalRules,
          getCasePseudonymRules: (caseId: string) => caseRulesMap[caseId] ?? currentCaseRules,
          savePseudonymRuleMigration: savePseudonymRuleMigrationSpy,
          saveCaseToCasePseudonymRuleMigration: saveCaseToCasePseudonymRuleMigrationSpy,
        }),
    ...(overrides?.omitTrashPorts
      ? {}
      : {
          listCaseTrashableEntities: () => [...trashableStore],
          applyEntityTrashAction: applyEntityTrashActionSpy,
        }),
    deleteEncryptedChunk: deleteChunkSpy,
  };

  const cryptoWorker: CryptoWorkerClient = {
    deriveMvkAsync: vi.fn(async () => ({ ok: true as const, value: new Uint8Array(32).fill(9) })),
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
    decryptBytesAsync: vi.fn(async (envelope: CascadeEnvelope) => ({
      ok: true as const,
      value: new Uint8Array(Buffer.from(envelope.ciphertextBase64, 'base64')),
    })),
    computeDualHashAsync: vi.fn(async (data: Uint8Array) =>
      dualHashDigestEngine.computeDualHash(data),
    ),
    terminateWorker: vi.fn(),
  };

  const indexedDbStore: IndexedDbVaultStore = {
    putChunk: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getChunk: vi.fn(async () => ({ ok: true as const, value: null })),
    listKeysByPrefix: vi.fn(async () => ({ ok: true as const, value: [] })),
    deleteChunk: vi.fn(async () => ({ ok: true as const, value: undefined })),
    putEncryptedBlob: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getEncryptedBlob: vi.fn(async () => ({ ok: true as const, value: null })),
    deleteEncryptedBlob: vi.fn(async () => ({ ok: true as const, value: undefined })),
    putPublicLawCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getPublicLawCache: vi.fn(async () => ({ ok: true as const, value: null })),
    listPublicLawCache: vi.fn(async () => ({ ok: true as const, value: [] })),
    deletePublicLawCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    clearPublicLawCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    putEgovCacheEntry: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getEgovCacheEntry: vi.fn(async () => ({ ok: true as const, value: null })),
    listEgovCacheEntries: vi.fn(async () => ({ ok: true as const, value: [] })),
    deleteEgovCacheEntry: vi.fn(async () => ({ ok: true as const, value: undefined })),
    clearEgovCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    estimateStorageQuota: vi.fn(async () => ({
      ok: true as const,
      value: { usageBytes: 0, quotaBytes: 100_000_000 },
    })),
    clearAllLocalData: vi.fn(async () => ({ ok: true as const, value: undefined })),
  };

  const pdfInspect: BrowserOcrAndPdfInspectAdapter = {
    inspectPdf: vi.fn(async () => ({
      ok: true as const,
      value: {
        pageCount: 2,
        isPasswordProtected: false,
        hasEmbeddedTextLayer: true,
      },
    })),
    extractOcrText: vi.fn(async () => ({ ok: true as const, value: [] })),
    renderPdfPagePreview: vi.fn(async () => ({
      ok: true as const,
      value: {
        pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
        widthPx: 1200,
        heightPx: 1600,
      },
    })),
    rasterizePageWithRedactions: vi.fn(async () => ({
      ok: true as const,
      value: {
        pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
        widthPx: 1200,
        heightPx: 1600,
      },
    })),
    stitchImagesWithLayout: vi.fn(async () => ({
      ok: true as const,
      value: [
        {
          pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
          widthPx: 1200,
          heightPx: 1600,
        },
      ],
    })),
    rasterizePageWithLayout: vi.fn(async () => ({
      ok: true as const,
      value: [
        {
          pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
          widthPx: 1200,
          heightPx: 1600,
        },
      ],
    })),
    rasterizeTextSheetToPng: vi.fn(async () => ({
      ok: true as const,
      value: {
        pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
        widthPx: 1240,
        heightPx: 1754,
      },
    })),
    rasterizeTextSheetToPages: vi.fn(async () => ({
      ok: true as const,
      value: [
        {
          pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
          widthPx: 1240,
          heightPx: 1754,
        },
      ],
    })),
    rasterizeSvgToPng: vi.fn(async () => ({
      ok: true as const,
      value: {
        pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
        widthPx: 1200,
        heightPx: 720,
      },
    })),
  };

  const officePreview: OfficePreviewAdapter = {
    extractReadOnlyPreview: vi.fn(async () => ({
      ok: true as const,
      value: {
        kind: 'docx' as const,
        paragraphs: ['契約書本文'],
        truncated: false,
      },
    })),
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
    persistEncryptedChunk: vi.fn(async () =>
      overrides?.persistFail
        ? {
            ok: false as const,
            error: { code: 'EXTERNAL_IO_ERROR' as const, message: 'persist failed' },
          }
        : { ok: true as const, value: undefined },
    ),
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
        verifiedAtIso: '2026-04-01T10:00:00.000Z',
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
        fileName: 'backup.shokoban-vault',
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
    nowIso: () => '2026-04-01T10:00:00.000Z',
  };
  const csprng: CsprngPort = {
    randomBytes: (len: number) => new Uint8Array(len).fill(7),
  };

  const orchestrator = createCaseWorkspaceOrchestrator({
    dualHash: dualHashDigestEngine,
    migrationPlanner: crossCaseMigrationPlanner,
    idAndBacklink: unifiedIdAndBacklinkEngine,
    searchIndex: vaultSearchIndexEngine,
    evidenceIntegrity: evidenceIntegrityEngine,
    redactionRecipe: redactionRecipeEngine,
    documentRevision: documentRevisionEngine,
    chatDiff: multiChatDiffEngine,
    pseudonymEngine: pseudonymMappingEngine,
    cryptoWorker,
    indexedDbStore,
    pdfInspect,
    officePreview,
    syncOrchestrator,
    uiFeedback,
    sessionPort,
    clock,
    csprng,
  });

  return {
    orchestrator,
    cryptoWorker,
    indexedDbStore,
    sessionPort,
    syncOrchestrator,
    pdfInspect,
    officePreview,
    deleteChunkSpy,
    saveGlobalTemplateSpy,
    savePseudonymRuleMigrationSpy,
    applyEntityTrashActionSpy,
    trashableStore,
    savedTemplates,
    caseRulesMap,
    keyRing,
    setUnlocked: (v: boolean) => {
      unlocked = v;
    },
  };
}

describe('O-02 CaseWorkspaceOrchestrator (Phase 4 Red)', () => {
  it('O02-C01: creates case, switches active case, and cryptographically erases case key', async () => {
    const { orchestrator, syncOrchestrator } = createFixture();

    const created = await orchestrator.createCase({
      title: '未払請負代金請求事件',
      disputeType: 'unpaid-invoice',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const switched = await orchestrator.switchActiveCase(created.value.caseId);
    expect(switched.ok).toBe(true);
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalled();

    const erased = await orchestrator.cryptographicallyEraseCase(created.value.caseId);
    expect(erased.ok).toBe(true);

    const switchAfterErase = await orchestrator.switchActiveCase(created.value.caseId);
    expect(switchAfterErase.ok).toBe(false);
    if (!switchAfterErase.ok) {
      expect(switchAfterErase.error.code).toBe('NOT_FOUND');
    }
  });

  it('O02-C02: ingests original evidence, transitions trash state, updates redaction recipe, and previews Office doc', async () => {
    const { orchestrator, pdfInspect, officePreview, syncOrchestrator } = createFixture();
    const created = await orchestrator.createCase({
      title: '事案A',
      disputeType: 'unpaid-invoice',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await orchestrator.switchActiveCase(created.value.caseId);

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const ingested = await orchestrator.ingestOriginalEvidence({
      fileBytes: pdfBytes,
      fileName: 'contract.pdf',
      mimeType: 'application/pdf',
      title: '請負契約書（山田太郎署名）',
    });
    expect(ingested.ok).toBe(true);
    if (!ingested.ok) return;
    expect(ingested.value.evidenceId).toMatch(/^E-\d{3}$/);
    expect(ingested.value.isDuplicate).toBe(false);
    expect(pdfInspect.inspectPdf).toHaveBeenCalledTimes(1);
    expect(syncOrchestrator.persistEncryptedBlob).toHaveBeenCalled();

    const dupIngested = await orchestrator.ingestOriginalEvidence({
      fileBytes: pdfBytes,
      fileName: 'contract-copy.pdf',
      mimeType: 'application/pdf',
      title: '重複契約書',
    });
    expect(dupIngested.ok).toBe(true);
    if (dupIngested.ok) {
      expect(dupIngested.value.isDuplicate).toBe(true);
    }

    const recipeRes = await orchestrator.updateRedactionRecipe(ingested.value.evidenceId, {
      redactions: [
        {
          id: 'red-1',
          pageNumber: 1,
          x: 0.1,
          y: 0.1,
          width: 0.2,
          height: 0.05,
          reason: '個人情報保護',
        },
      ],
      highlights: [],
      stripExifOnExport: true,
      layoutMode: 'original',
    });
    expect(recipeRes.ok).toBe(true);

    expect(
      (await orchestrator.transitionEvidenceTrashState(ingested.value.evidenceId, 'move-to-trash'))
        .ok,
    ).toBe(true);
    expect(
      (
        await orchestrator.transitionEvidenceTrashState(
          ingested.value.evidenceId,
          'restore-from-trash',
        )
      ).ok,
    ).toBe(true);

    const docxIngested = await orchestrator.ingestOriginalEvidence({
      fileBytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      fileName: 'memo.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      title: '覚書',
    });
    expect(docxIngested.ok).toBe(true);
    if (!docxIngested.ok) return;
    const previewRes = await orchestrator.previewOfficeDocument(docxIngested.value.evidenceId);
    expect(previewRes.ok).toBe(true);
    expect(officePreview.extractReadOnlyPreview).toHaveBeenCalledTimes(1);
  });

  it('O02-C03: saves document revisions with monotonic version, promotes to E-, and imports chat transcript', async () => {
    const { orchestrator } = createFixture();
    const created = await orchestrator.createCase({ title: '事案B', disputeType: 'general' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await orchestrator.switchActiveCase(created.value.caseId);

    const rev1 = await orchestrator.saveDocumentRevision({
      documentId: 'DOC-001',
      payload: { kind: 'markdown', markdownBody: '主張ドラフト1 [[E-001]] 山田太郎' },
      summary: '初稿',
    });
    expect(rev1.ok).toBe(true);
    if (rev1.ok) {
      expect(rev1.value.version).toBe(1);
    }

    const rev2 = await orchestrator.saveDocumentRevision({
      documentId: 'DOC-001',
      payload: { kind: 'markdown', markdownBody: '主張ドラフト2 [[E-001]] 山田太郎' },
      summary: '第2版',
    });
    expect(rev2.ok).toBe(true);
    if (rev2.ok) {
      expect(rev2.value.version).toBe(2);
    }

    const promoted = await orchestrator.promoteDocumentToEvidence('DOC-001');
    expect(promoted.ok).toBe(true);
    if (promoted.ok) {
      expect(promoted.value.evidenceId).toMatch(/^E-\d{3}$/);
    }

    const chatRes = await orchestrator.importChatTranscript({
      rawText: '2026/03/01(日)\n10:00\t山田太郎\t明後日までに支払います。',
      platform: 'line',
      tzOffsetMinutes: 540,
    });
    expect(chatRes.ok).toBe(true);
    if (chatRes.ok) {
      expect(chatRes.value.newMessages.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('O02-C04: executes 4-phase master migration, backlink lookup, and isolated real-name vs pseudonym search', async () => {
    const { orchestrator, deleteChunkSpy } = createFixture();
    const created = await orchestrator.createCase({ title: '事案C', disputeType: 'general' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await orchestrator.switchActiveCase(created.value.caseId);

    await orchestrator.saveDocumentRevision({
      documentId: 'DOC-001',
      payload: { kind: 'markdown', markdownBody: '山田太郎から受領した書面 [[E-001]]' },
      summary: '初稿',
    });

    const realSearch = orchestrator.searchActiveCase('山田太郎', 'real-name');
    expect(realSearch.ok).toBe(true);
    if (realSearch.ok) {
      expect(realSearch.value.length).toBeGreaterThanOrEqual(1);
    }

    const pseudoSearch = orchestrator.searchActiveCase('甲氏', 'pseudonym');
    expect(pseudoSearch.ok).toBe(true);
    if (pseudoSearch.ok) {
      expect(pseudoSearch.value.length).toBeGreaterThanOrEqual(1);
    }

    const backlinks = orchestrator.getBacklinks('E-001');
    expect(backlinks.ok).toBe(true);
    if (backlinks.ok) {
      expect(backlinks.value.some((b) => b.sourceId === 'DOC-001')).toBe(true);
    }

    const migrateRes = await orchestrator.migrateMasterAsset({
      direction: 'global-to-case',
      mode: 'move',
      assetKind: 'actor',
      assetId: 'PER-001',
      targetCaseId: created.value.caseId,
    });
    expect(migrateRes.ok).toBe(true);
    expect(deleteChunkSpy).toHaveBeenCalledTimes(1);
  });

  it('O02-F01: rejects all workspace calls with AUTHORIZATION_DENIED when vault is locked without touching B-01 or O-03', async () => {
    const { orchestrator, cryptoWorker, syncOrchestrator } = createFixture({ unlocked: false });

    const createRes = await orchestrator.createCase({ title: 'Locked', disputeType: 'general' });
    expect(createRes.ok).toBe(false);
    if (!createRes.ok) {
      expect(createRes.error.code).toBe('AUTHORIZATION_DENIED');
    }

    const searchRes = orchestrator.searchActiveCase('test', 'real-name');
    expect(searchRes.ok).toBe(false);
    if (!searchRes.ok) {
      expect(searchRes.error.code).toBe('AUTHORIZATION_DENIED');
    }

    expect(cryptoWorker.encryptBytesAsync).toHaveBeenCalledTimes(0);
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
  });

  it('O02-F02: never deletes source during migrateMasterAsset when referenced by another case or write-target fails', async () => {
    const refFixture = createFixture({
      caseRefs: [{ caseId: 'case-other', caseTitle: '他事案', referencedAssetIds: ['PER-001'] }],
    });
    const created1 = await refFixture.orchestrator.createCase({
      title: '事案1',
      disputeType: 'general',
    });
    expect(created1.ok).toBe(true);
    if (!created1.ok) return;

    const blockedRes = await refFixture.orchestrator.migrateMasterAsset({
      direction: 'global-to-case',
      mode: 'move',
      assetKind: 'actor',
      assetId: 'PER-001',
      targetCaseId: created1.value.caseId,
    });
    expect(blockedRes.ok).toBe(false);
    if (!blockedRes.ok) {
      expect(blockedRes.error.code).toBe('REFERENCED_BY_OTHER_CASE');
    }
    expect(refFixture.deleteChunkSpy).toHaveBeenCalledTimes(0);

    const ioFailFixture = createFixture({ persistFail: false });
    const created2 = await ioFailFixture.orchestrator.createCase({
      title: '事案2',
      disputeType: 'general',
    });
    expect(created2.ok).toBe(true);
    if (!created2.ok) return;

    vi.mocked(ioFailFixture.syncOrchestrator.persistEncryptedChunk).mockResolvedValueOnce({
      ok: false,
      error: { code: 'EXTERNAL_IO_ERROR', message: 'write-target failed' },
    });

    const failedMigrate = await ioFailFixture.orchestrator.migrateMasterAsset({
      direction: 'global-to-case',
      mode: 'move',
      assetKind: 'actor',
      assetId: 'PER-001',
      targetCaseId: created2.value.caseId,
    });
    expect(failedMigrate.ok).toBe(false);
    if (!failedMigrate.ok) {
      expect(failedMigrate.error.code).toBe('EXTERNAL_IO_ERROR');
    }
    expect(ioFailFixture.deleteChunkSpy).toHaveBeenCalledTimes(0);
  });

  it('O02-F03: leaks zero real-name hits when searching in pseudonym displayMode', async () => {
    const { orchestrator } = createFixture();
    const created = await orchestrator.createCase({ title: '事案D', disputeType: 'general' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await orchestrator.switchActiveCase(created.value.caseId);

    await orchestrator.saveDocumentRevision({
      documentId: 'DOC-001',
      payload: { kind: 'markdown', markdownBody: '山田太郎の署名済み文書' },
      summary: '初稿',
    });

    const leakedSearch = orchestrator.searchActiveCase('山田太郎', 'pseudonym');
    expect(leakedSearch.ok).toBe(true);
    if (leakedSearch.ok) {
      expect(leakedSearch.value).toHaveLength(0);
    }
  });

  it('[Confirmation] Wave4 O02-C04: createDocumentFromTemplate は TPL-001 から DOC-NNN を採番・展開・CK暗号化保存し実名/仮名RAM検索と逆引きへ反映する', async () => {
    // Arrange
    const { orchestrator, syncOrchestrator } = createFixture({
      globalTemplates: [
        {
          templateId: 'TPL-001',
          kind: 'document-template',
          title: '催告書テンプレート',
          category: '内容証明',
          body: '{{party}}殿\n請求額 {{amount}}円\n証拠 [[E-001]]',
          updatedAtIso: '2026-04-01T00:00:00.000Z',
        },
      ],
    });
    const createdCase = await orchestrator.createCase({
      title: 'テンプレ作成事案',
      disputeType: 'unpaid-invoice',
    });
    expect(createdCase.ok).toBe(true);
    if (!createdCase.ok) return;
    await orchestrator.switchActiveCase(createdCase.value.caseId);

    // Act
    const created1 = await orchestrator.createDocumentFromTemplate({
      templateId: 'TPL-001',
      titleOverride: '山田太郎宛催告書',
      placeholderValues: { party: '山田太郎', amount: '500,000' },
    });
    const created2 = await orchestrator.createDocumentFromTemplate({
      templateId: 'TPL-001',
    });

    // Assert
    expect(created1.ok && created2.ok).toBe(true);
    if (!created1.ok || !created2.ok) return;
    expect(created1.value.documentId).toBe('DOC-001');
    expect(created2.value.documentId).toBe('DOC-002');
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalled();

    const realHits = orchestrator.searchActiveCase('山田太郎', 'real-name');
    const pseudoHits = orchestrator.searchActiveCase('甲氏', 'pseudonym');
    const backlinks = orchestrator.getBacklinks('E-001');
    expect(realHits.ok && pseudoHits.ok && backlinks.ok).toBe(true);
    if (realHits.ok && pseudoHits.ok && backlinks.ok) {
      expect(realHits.value.some((h) => h.id === 'DOC-001')).toBe(true);
      expect(pseudoHits.value.some((h) => h.id === 'DOC-001')).toBe(true);
      expect(backlinks.value.some((b) => b.sourceId === 'DOC-001')).toBe(true);
    }
  });

  it('[Confirmation] Wave4 O02-C05: convertDocumentToGlobalTemplate はタイトルと本文双方を仮名化し残存PII警告を結合・TPL-NNN連番採番・GLK(caseId:global)で永続化する', async () => {
    // Arrange
    const { orchestrator, cryptoWorker, syncOrchestrator, saveGlobalTemplateSpy, keyRing } =
      createFixture({
        globalTemplates: [
          {
            templateId: 'TPL-001',
            kind: 'document-template',
            title: '既存テンプレート',
            category: '一般',
            body: '既存本文',
            updatedAtIso: '2026-04-01T00:00:00.000Z',
          },
        ],
      });
    const createdCase = await orchestrator.createCase({
      title: '雛形化事案',
      disputeType: 'unpaid-invoice',
    });
    expect(createdCase.ok).toBe(true);
    if (!createdCase.ok) return;
    await orchestrator.switchActiveCase(createdCase.value.caseId);

    await orchestrator.saveDocumentRevision({
      documentId: 'DOC-001',
      payload: {
        kind: 'markdown',
        markdownBody: '山田太郎様\n連絡先 090-1234-5678 / 普通 1234567',
      },
      summary: '初稿',
    });
    vi.mocked(cryptoWorker.encryptBytesAsync).mockClear();
    vi.mocked(syncOrchestrator.persistEncryptedChunk).mockClear();

    // Act
    const sanitizedRes = await orchestrator.convertDocumentToGlobalTemplate({
      documentId: 'DOC-001',
      category: '催告・通知',
      titleOverride: '山田太郎宛催告書',
      sanitizeWithPseudonyms: true,
    });
    const rawRes = await orchestrator.convertDocumentToGlobalTemplate({
      documentId: 'DOC-001',
      category: '催告・通知',
      titleOverride: '山田太郎宛原案',
      sanitizeWithPseudonyms: false,
    });

    // Assert
    expect(sanitizedRes.ok).toBe(true);
    if (sanitizedRes.ok) {
      expect(sanitizedRes.value.templateId).toBe('TPL-002');
      expect(sanitizedRes.value.residualPiiWarnings.some((w) => w.kind === 'phone')).toBe(true);
    }
    expect(rawRes.ok).toBe(true);
    if (rawRes.ok) {
      expect(rawRes.value.templateId).toBe('TPL-003');
    }

    const firstSaved = saveGlobalTemplateSpy.mock.calls[0]?.[0];
    expect(firstSaved?.title).toBe('甲氏宛催告書');
    expect(firstSaved?.title).not.toContain('山田太郎');
    expect(firstSaved?.body).toContain('甲氏様');
    expect(firstSaved?.body).not.toContain('山田太郎');
    expect(firstSaved?.sourceDocumentId).toBe('DOC-001');
    expect(firstSaved?.sourceVersion).toBe(1);

    const secondSaved = saveGlobalTemplateSpy.mock.calls[1]?.[0];
    expect(secondSaved?.title).toBe('山田太郎宛原案');
    expect(secondSaved?.body).toContain('山田太郎様');

    expect(cryptoWorker.encryptBytesAsync).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      keyRing.glk,
      expect.objectContaining({
        scope: 'global',
        caseId: 'global',
        recordId: 'TPL-002',
      }),
    );
    expect(syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeRef: { scope: 'global' },
        chunkId: 'template-TPL-002',
      }),
    );
  });

  it('[Confirmation] Wave4 O02-C06: migratePseudonymRule は非人物PIIルールを move / independent-copy 双方向で再暗号化・D-04検証・永続化しRAM検索を更新する', async () => {
    // Arrange
    const { orchestrator, cryptoWorker, savePseudonymRuleMigrationSpy, keyRing } = createFixture({
      globalPseudonymRules: [
        {
          id: 'pii-bank-1',
          sourceText: 'みずほ銀行 新宿支店 1234567',
          replacementText: '【口座A】',
          category: 'bank-account',
          scope: 'global',
        },
      ],
      casePseudonymRules: [
        {
          id: 'pii-phone-1',
          sourceText: '090-1111-2222',
          replacementText: '【電話A】',
          category: 'phone',
          scope: 'case',
        },
      ],
    });
    const createdCase = await orchestrator.createCase({
      title: 'PII移設事案',
      disputeType: 'general',
    });
    expect(createdCase.ok).toBe(true);
    if (!createdCase.ok) return;
    await orchestrator.switchActiveCase(createdCase.value.caseId);
    await orchestrator.saveDocumentRevision({
      documentId: 'DOC-001',
      payload: {
        kind: 'markdown',
        markdownBody: '振込先: みずほ銀行 新宿支店 1234567 / 090-1111-2222',
      },
      summary: '初稿',
    });

    // Act 1: case-to-global move
    const moved = await orchestrator.migratePseudonymRule({
      direction: 'case-to-global',
      mode: 'move',
      ruleId: 'pii-phone-1',
      targetCaseId: createdCase.value.caseId,
    });

    // Act 2: global-to-case independent-copy
    const copied = await orchestrator.migratePseudonymRule({
      direction: 'global-to-case',
      mode: 'independent-copy',
      ruleId: 'pii-bank-1',
      targetCaseId: createdCase.value.caseId,
    });

    // Assert
    expect(moved.ok).toBe(true);
    if (moved.ok) {
      expect(moved.value.migratedRule.scope).toBe('global');
      expect(moved.value.nextCaseRules).toHaveLength(0);
      expect(moved.value.nextGlobalRules.some((r) => r.id === 'pii-phone-1')).toBe(true);
    }
    expect(copied.ok).toBe(true);
    if (copied.ok) {
      expect(copied.value.mode).toBe('independent-copy');
      expect(copied.value.migratedRule.id).toBe('pii-bank-1__copy_1');
      expect(copied.value.migratedRule.scope).toBe('case');
      expect(copied.value.nextGlobalRules.some((r) => r.id === 'pii-bank-1')).toBe(true);
    }
    expect(savePseudonymRuleMigrationSpy).toHaveBeenCalledTimes(2);
    expect(cryptoWorker.encryptBytesAsync).toHaveBeenCalledWith(
      expect.any(Uint8Array),
      keyRing.glk,
      expect.objectContaining({ scope: 'global', caseId: 'global' }),
    );
    const pseudoHits = orchestrator.searchActiveCase('【口座A】', 'pseudonym');
    expect(pseudoHits.ok).toBe(true);
    if (pseudoHits.ok) {
      expect(pseudoHits.value.some((h) => h.id === 'DOC-001')).toBe(true);
    }
  });

  it('[Falsification #9] Wave4 O02-F04: createDocumentFromTemplate はロック中・未存在TPL・getGlobalTemplates未提供を暗号化/永続化0回で拒否する', async () => {
    // Arrange
    const locked = createFixture({ unlocked: false });
    const missingTpl = createFixture({ globalTemplates: [] });
    const noPort = createFixture({ omitGlobalTemplatesPort: true });

    const c1 = await missingTpl.orchestrator.createCase({ title: '事案1', disputeType: 'general' });
    const c2 = await noPort.orchestrator.createCase({ title: '事案2', disputeType: 'general' });
    expect(c1.ok && c2.ok).toBe(true);
    if (!c1.ok || !c2.ok) return;
    await missingTpl.orchestrator.switchActiveCase(c1.value.caseId);
    await noPort.orchestrator.switchActiveCase(c2.value.caseId);
    vi.mocked(missingTpl.syncOrchestrator.persistEncryptedChunk).mockClear();
    vi.mocked(noPort.syncOrchestrator.persistEncryptedChunk).mockClear();

    // Act
    const lockedRes = await locked.orchestrator.createDocumentFromTemplate({
      templateId: 'TPL-001',
    });
    const missingRes = await missingTpl.orchestrator.createDocumentFromTemplate({
      templateId: 'TPL-999',
    });
    const noPortRes = await noPort.orchestrator.createDocumentFromTemplate({
      templateId: 'TPL-001',
    });

    // Assert
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(missingRes.ok).toBe(false);
    if (!missingRes.ok) expect(missingRes.error.code).toBe('NOT_FOUND');
    expect(noPortRes.ok).toBe(false);
    if (!noPortRes.ok) expect(noPortRes.error.code).toBe('NOT_FOUND');
    expect(locked.cryptoWorker.encryptBytesAsync).toHaveBeenCalledTimes(0);
    expect(missingTpl.syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
    expect(noPort.syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #9/#11] Wave4 O02-F05: convertDocumentToGlobalTemplate は未承認・未存在DOC・非Markdown文書を永続化0回で拒否する', async () => {
    // Arrange
    const unapproved = createFixture({
      approvedActions: { 'convert-doc-to-template': false },
    });
    const c1 = await unapproved.orchestrator.createCase({ title: '事案1', disputeType: 'general' });
    expect(c1.ok).toBe(true);
    if (!c1.ok) return;
    await unapproved.orchestrator.switchActiveCase(c1.value.caseId);
    await unapproved.orchestrator.saveDocumentRevision({
      documentId: 'DOC-001',
      payload: { kind: 'markdown', markdownBody: '本文' },
      summary: '初稿',
    });
    await unapproved.orchestrator.saveDocumentRevision({
      documentId: 'DOC-002',
      payload: {
        kind: 'external-link',
        externalUrl: 'https://docs.google.com/document/d/abc/edit',
      },
      summary: '外部リンク',
    });
    vi.mocked(unapproved.syncOrchestrator.persistEncryptedChunk).mockClear();

    const approved = createFixture();
    const c2 = await approved.orchestrator.createCase({ title: '事案2', disputeType: 'general' });
    expect(c2.ok).toBe(true);
    if (!c2.ok) return;
    await approved.orchestrator.switchActiveCase(c2.value.caseId);
    await approved.orchestrator.saveDocumentRevision({
      documentId: 'DOC-002',
      payload: {
        kind: 'external-link',
        externalUrl: 'https://docs.google.com/document/d/abc/edit',
      },
      summary: '外部リンク',
    });
    vi.mocked(approved.syncOrchestrator.persistEncryptedChunk).mockClear();

    // Act
    const deniedRes = await unapproved.orchestrator.convertDocumentToGlobalTemplate({
      documentId: 'DOC-001',
      category: '一般',
      sanitizeWithPseudonyms: true,
    });
    const missingDocRes = await approved.orchestrator.convertDocumentToGlobalTemplate({
      documentId: 'DOC-999',
      category: '一般',
      sanitizeWithPseudonyms: true,
    });
    const unsupportedRes = await approved.orchestrator.convertDocumentToGlobalTemplate({
      documentId: 'DOC-002',
      category: '一般',
      sanitizeWithPseudonyms: true,
    });

    // Assert
    expect(deniedRes.ok).toBe(false);
    if (!deniedRes.ok) expect(deniedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(missingDocRes.ok).toBe(false);
    if (!missingDocRes.ok) expect(missingDocRes.error.code).toBe('NOT_FOUND');
    expect(unsupportedRes.ok).toBe(false);
    if (!unsupportedRes.ok) expect(unsupportedRes.error.code).toBe('UNSUPPORTED_FORMAT');
    expect(unapproved.saveGlobalTemplateSpy).toHaveBeenCalledTimes(0);
    expect(approved.saveGlobalTemplateSpy).toHaveBeenCalledTimes(0);
    expect(unapproved.syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
    expect(approved.syncOrchestrator.persistEncryptedChunk).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #4/#7/#9] Wave4 O02-F06: migratePseudonymRule は未承認・必須ポート欠落・他事案参照中move・移設先重複を保存0回で拒否する', async () => {
    // Arrange
    const sharedRule: PseudonymRule = {
      id: 'pii-bank-1',
      sourceText: '1234567',
      replacementText: '【口座A】',
      category: 'bank-account',
      scope: 'global',
    };

    const deniedFx = createFixture({
      approvedActions: { 'migrate-master-asset': false },
      globalPseudonymRules: [sharedRule],
    });
    const cDenied = await deniedFx.orchestrator.createCase({
      title: '事案A',
      disputeType: 'general',
    });

    const missingPortsFx = createFixture({ omitMigrationPorts: true });
    const cNoPorts = await missingPortsFx.orchestrator.createCase({
      title: '事案B',
      disputeType: 'general',
    });

    const referencedFx = createFixture({
      globalPseudonymRules: [sharedRule],
      caseRefs: [{ caseId: 'case-other', caseTitle: '別事案', referencedAssetIds: ['pii-bank-1'] }],
    });
    const cRef = await referencedFx.orchestrator.createCase({
      title: '事案C',
      disputeType: 'general',
    });

    const dupFx = createFixture({
      globalPseudonymRules: [sharedRule],
      casePseudonymRules: [
        {
          id: 'pii-case-dup',
          sourceText: '1234567',
          replacementText: '【口座X】',
          category: 'bank-account',
          scope: 'case',
        },
      ],
    });
    const cDup = await dupFx.orchestrator.createCase({ title: '事案D', disputeType: 'general' });

    expect(cDenied.ok && cNoPorts.ok && cRef.ok && cDup.ok).toBe(true);
    if (!cDenied.ok || !cNoPorts.ok || !cRef.ok || !cDup.ok) return;

    // Act
    const deniedRes = await deniedFx.orchestrator.migratePseudonymRule({
      direction: 'global-to-case',
      mode: 'move',
      ruleId: 'pii-bank-1',
      targetCaseId: cDenied.value.caseId,
    });
    const noPortsRes = await missingPortsFx.orchestrator.migratePseudonymRule({
      direction: 'global-to-case',
      mode: 'move',
      ruleId: 'pii-bank-1',
      targetCaseId: cNoPorts.value.caseId,
    });
    const refBlockedRes = await referencedFx.orchestrator.migratePseudonymRule({
      direction: 'global-to-case',
      mode: 'move',
      ruleId: 'pii-bank-1',
      targetCaseId: cRef.value.caseId,
    });
    const dupBlockedRes = await dupFx.orchestrator.migratePseudonymRule({
      direction: 'global-to-case',
      mode: 'move',
      ruleId: 'pii-bank-1',
      targetCaseId: cDup.value.caseId,
    });

    // Assert
    expect(deniedRes.ok).toBe(false);
    if (!deniedRes.ok) expect(deniedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(noPortsRes.ok).toBe(false);
    if (!noPortsRes.ok) expect(noPortsRes.error.code).toBe('INVARIANT_VIOLATION');
    expect(refBlockedRes.ok).toBe(false);
    if (!refBlockedRes.ok) expect(refBlockedRes.error.code).toBe('REFERENCED_BY_OTHER_CASE');
    expect(dupBlockedRes.ok).toBe(false);
    if (!dupBlockedRes.ok) expect(dupBlockedRes.error.code).toBe('DUPLICATE_ENTITY');

    expect(deniedFx.savePseudonymRuleMigrationSpy).toHaveBeenCalledTimes(0);
    expect(referencedFx.savePseudonymRuleMigrationSpy).toHaveBeenCalledTimes(0);
    expect(dupFx.savePseudonymRuleMigrationSpy).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] Wave5 O02-C07: listTrashItems は内部証跡と外部多エンティティを重複排除統合し backlinkCount・deletedAtIso降順(null末尾)・entityId昇順で返す', async () => {
    // Arrange
    const { orchestrator, trashableStore } = createFixture({
      trashableEntities: [
        {
          entityKind: 'document',
          entityId: 'DOC-002',
          title: '削除済書面',
          softDeleted: true,
          deletedAtIso: '2026-04-02T09:00:00.000Z',
        },
        {
          entityKind: 'claim',
          entityId: 'CLM-001',
          title: '削除済主張',
          softDeleted: true,
          deletedAtIso: null,
        },
        {
          entityKind: 'deadline',
          entityId: 'DDL-20260501-001',
          title: '同日時期限B',
          softDeleted: true,
          deletedAtIso: '2026-04-01T10:00:00.000Z',
        },
        {
          entityKind: 'event',
          entityId: 'EVT-20260401-0001',
          title: 'アクティブ出来事',
          softDeleted: false,
          deletedAtIso: null,
        },
      ],
    });
    const created = await orchestrator.createCase({ title: 'ゴミ箱事案', disputeType: 'general' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await orchestrator.switchActiveCase(created.value.caseId);

    const ingested = await orchestrator.ingestOriginalEvidence({
      fileBytes: new Uint8Array([1, 2, 3]),
      fileName: 'contract.pdf',
      mimeType: 'application/pdf',
      title: '原本契約書',
    });
    expect(ingested.ok).toBe(true);
    if (!ingested.ok) return;

    await orchestrator.saveDocumentRevision({
      documentId: 'DOC-001',
      payload: { kind: 'markdown', markdownBody: `参照 [[${ingested.value.evidenceId}]]` },
      summary: '初稿',
    });
    await orchestrator.transitionEvidenceTrashState(ingested.value.evidenceId, 'move-to-trash');

    // セッション側にも同一 evidenceId を上書きタイトルで登録（重複排除＋セッション優先確認）
    trashableStore.push({
      entityKind: 'evidence',
      entityId: ingested.value.evidenceId,
      title: 'セッション優先タイトル',
      softDeleted: true,
      deletedAtIso: '2026-04-01T10:00:00.000Z',
    });

    // Act
    const listed = orchestrator.listTrashItems();

    // Assert
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.value.map((i) => `${i.entityKind}:${i.entityId}`)).toEqual([
      'document:DOC-002',
      'deadline:DDL-20260501-001',
      `evidence:${ingested.value.evidenceId}`,
      'claim:CLM-001',
    ]);
    const evItem = listed.value.find((i) => i.entityId === ingested.value.evidenceId);
    expect(evItem?.title).toBe('セッション優先タイトル');
    expect(evItem?.backlinkCount).toBeGreaterThanOrEqual(1);
  });

  it('[Confirmation] Wave5 O02-C08: transitionEntityTrashState は全主要エンティティの論理削除→冪等→復元→確認付完全消去を実行する', async () => {
    // Arrange
    const { orchestrator, applyEntityTrashActionSpy } = createFixture({
      trashableEntities: [
        {
          entityKind: 'claim',
          entityId: 'CLM-001',
          title: '未払報酬請求',
          softDeleted: false,
          deletedAtIso: null,
        },
        {
          entityKind: 'agreement',
          entityId: 'AGR-001',
          title: '業務委託契約',
          softDeleted: false,
          deletedAtIso: null,
        },
      ],
    });
    const created = await orchestrator.createCase({ title: '遷移事案', disputeType: 'general' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await orchestrator.switchActiveCase(created.value.caseId);

    // Act
    const toTrash = await orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: 'CLM-001',
      action: 'move-to-trash',
    });
    const idempotentTrash = await orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: 'CLM-001',
      action: 'move-to-trash',
    });
    const restored = await orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: 'CLM-001',
      action: 'restore-from-trash',
    });
    const idempotentRestore = await orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: 'CLM-001',
      action: 'restore-from-trash',
    });
    await orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: 'CLM-001',
      action: 'move-to-trash',
    });
    const purged = await orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: 'CLM-001',
      action: 'permanently-delete',
    });

    // Assert
    expect(
      toTrash.ok && idempotentTrash.ok && restored.ok && idempotentRestore.ok && purged.ok,
    ).toBe(true);
    expect(applyEntityTrashActionSpy).toHaveBeenCalled();
    const afterList = orchestrator.listTrashItems();
    expect(afterList.ok).toBe(true);
    if (afterList.ok) {
      expect(afterList.value.some((i) => i.entityId === 'CLM-001')).toBe(false);
    }
  });

  it('[Confirmation] Wave5 O02-C09: transitionEntityTrashState(evidence) は外部ゴミ箱フック未提供でも単独動作し permanently-delete-evidence 承認でも完全消去できる', async () => {
    // Arrange
    const { orchestrator } = createFixture({
      omitTrashPorts: true,
      approvedActions: {
        'permanently-delete-entity': false,
        'permanently-delete-evidence': true,
      },
    });
    const created = await orchestrator.createCase({
      title: '単独証跡事案',
      disputeType: 'general',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await orchestrator.switchActiveCase(created.value.caseId);

    const ingested = await orchestrator.ingestOriginalEvidence({
      fileBytes: new Uint8Array([9, 8, 7]),
      fileName: 'receipt.png',
      mimeType: 'image/png',
      title: '領収書',
    });
    expect(ingested.ok).toBe(true);
    if (!ingested.ok) return;

    // Act
    const trashed = await orchestrator.transitionEntityTrashState({
      entityKind: 'evidence',
      entityId: ingested.value.evidenceId,
      action: 'move-to-trash',
    });
    const purged = await orchestrator.transitionEntityTrashState({
      entityKind: 'evidence',
      entityId: ingested.value.evidenceId,
      action: 'permanently-delete',
    });

    // Assert
    expect(trashed.ok && purged.ok).toBe(true);
    const listed = orchestrator.listTrashItems();
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.value).toHaveLength(0);
    }
  });

  it('[Falsification #9] Wave5 O02-F07: listTrashItems / transitionEntityTrashState はロック中 AUTHORIZATION_DENIED・事案未選択 INVARIANT_VIOLATION を返す', async () => {
    // Arrange
    const lockedFx = createFixture({ unlocked: false });
    const noCaseFx = createFixture({ unlocked: true });

    // Act
    const lockedList = lockedFx.orchestrator.listTrashItems();
    const lockedTrans = await lockedFx.orchestrator.transitionEntityTrashState({
      entityKind: 'evidence',
      entityId: 'E-001',
      action: 'move-to-trash',
    });
    const noCaseList = noCaseFx.orchestrator.listTrashItems();
    const noCaseTrans = await noCaseFx.orchestrator.transitionEntityTrashState({
      entityKind: 'evidence',
      entityId: 'E-001',
      action: 'move-to-trash',
    });

    // Assert
    expect(lockedList.ok).toBe(false);
    if (!lockedList.ok) expect(lockedList.error.code).toBe('AUTHORIZATION_DENIED');
    expect(lockedTrans.ok).toBe(false);
    if (!lockedTrans.ok) expect(lockedTrans.error.code).toBe('AUTHORIZATION_DENIED');
    expect(noCaseList.ok).toBe(false);
    if (!noCaseList.ok) expect(noCaseList.error.code).toBe('INVARIANT_VIOLATION');
    expect(noCaseTrans.ok).toBe(false);
    if (!noCaseTrans.ok) expect(noCaseTrans.error.code).toBe('INVARIANT_VIOLATION');
  });

  it('[Falsification #1/#3/#9] Wave5 O02-F08: transitionEntityTrashState は不正引数 INVALID_INPUT・非evidenceフック欠落 INVARIANT_VIOLATION・不在ID NOT_FOUND を返す', async () => {
    // Arrange
    const noPortFx = createFixture({ omitTrashPorts: true });
    const c1 = await noPortFx.orchestrator.createCase({ title: 'A', disputeType: 'general' });
    if (!c1.ok) return;
    await noPortFx.orchestrator.switchActiveCase(c1.value.caseId);

    const withPortFx = createFixture({ trashableEntities: [] });
    const c2 = await withPortFx.orchestrator.createCase({ title: 'B', disputeType: 'general' });
    if (!c2.ok) return;
    await withPortFx.orchestrator.switchActiveCase(c2.value.caseId);

    // Act
    const badKind = await withPortFx.orchestrator.transitionEntityTrashState({
      entityKind: 'invalid-kind' as TrashableEntityKind,
      entityId: 'CLM-001',
      action: 'move-to-trash',
    });
    const blankId = await withPortFx.orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: '   ',
      action: 'move-to-trash',
    });
    const badAction = await withPortFx.orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: 'CLM-001',
      action: 'nuke' as 'move-to-trash',
    });
    const missingPort = await noPortFx.orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: 'CLM-001',
      action: 'move-to-trash',
    });
    const missingId = await withPortFx.orchestrator.transitionEntityTrashState({
      entityKind: 'claim',
      entityId: 'CLM-999',
      action: 'move-to-trash',
    });

    // Assert
    for (const bad of [badKind, blankId, badAction]) {
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.error.code).toBe('INVALID_INPUT');
    }
    expect(missingPort.ok).toBe(false);
    if (!missingPort.ok) expect(missingPort.error.code).toBe('INVARIANT_VIOLATION');
    expect(missingId.ok).toBe(false);
    if (!missingId.ok) expect(missingId.error.code).toBe('NOT_FOUND');
  });

  it('[Falsification #7/#9] Wave5 O02-F09: transitionEntityTrashState はアクティブ項目の直接完全消去(INVARIANT_VIOLATION)と未承認完全消去(AUTHORIZATION_DENIED)を物理削除0回で拒否する', async () => {
    // Arrange
    const fx = createFixture({
      approvedActions: {
        'permanently-delete-entity': false,
        'permanently-delete-evidence': false,
      },
      trashableEntities: [
        {
          entityKind: 'law',
          entityId: 'LAW-001',
          title: 'アクティブ法令',
          softDeleted: false,
          deletedAtIso: null,
        },
        {
          entityKind: 'law',
          entityId: 'LAW-002',
          title: 'ゴミ箱法令',
          softDeleted: true,
          deletedAtIso: '2026-04-01T10:00:00.000Z',
        },
      ],
    });
    const created = await fx.orchestrator.createCase({ title: '保護事案', disputeType: 'general' });
    if (!created.ok) return;
    await fx.orchestrator.switchActiveCase(created.value.caseId);

    // Act
    const activePurge = await fx.orchestrator.transitionEntityTrashState({
      entityKind: 'law',
      entityId: 'LAW-001',
      action: 'permanently-delete',
    });
    const unapprovedPurge = await fx.orchestrator.transitionEntityTrashState({
      entityKind: 'law',
      entityId: 'LAW-002',
      action: 'permanently-delete',
    });

    // Assert
    expect(activePurge.ok).toBe(false);
    if (!activePurge.ok) expect(activePurge.error.code).toBe('INVARIANT_VIOLATION');
    expect(unapprovedPurge.ok).toBe(false);
    if (!unapprovedPurge.ok) expect(unapprovedPurge.error.code).toBe('AUTHORIZATION_DENIED');
    expect(fx.applyEntityTrashActionSpy).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] O02-C06(v1.6): case-to-case 資産移設・事案間仮名ルール移設・AIプロンプト雛形保存＆適用を往復検証する', async () => {
    const fx = createFixture();
    const c1 = await fx.orchestrator.createCase({ title: '事案A', disputeType: 'general' });
    const c2 = await fx.orchestrator.createCase({ title: '事案B', disputeType: 'general' });
    expect(c1.ok && c2.ok).toBe(true);
    if (!c1.ok || !c2.ok) return;
    await fx.orchestrator.switchActiveCase(c1.value.caseId);
    fx.caseRulesMap[c1.value.caseId] = [
      {
        id: 'r-c2c-1',
        scope: 'case',
        sourceText: '佐藤一郎',
        replacementText: '当事者B',
        category: 'person',
      },
    ];
    fx.caseRulesMap[c2.value.caseId] = [];

    // 1. case-to-case master asset migration
    const assetMig = await fx.orchestrator.migrateMasterAsset({
      direction: 'case-to-case',
      mode: 'independent-copy',
      assetKind: 'law',
      assetId: 'LAW-001',
      sourceCaseId: c1.value.caseId,
      targetCaseId: c2.value.caseId,
    });
    expect(assetMig.ok).toBe(true);

    // 2. case-to-case pseudonym rule migration
    const ruleMig = await fx.orchestrator.migratePseudonymRuleBetweenCases?.({
      mode: 'independent-copy',
      ruleId: 'r-c2c-1',
      sourceCaseId: c1.value.caseId,
      targetCaseId: c2.value.caseId,
    });
    expect(ruleMig?.ok).toBe(true);
    if (ruleMig && ruleMig.ok) {
      expect(ruleMig.value.mode).toBe('independent-copy');
      expect(ruleMig.value.nextSourceCaseRules).toHaveLength(1);
      expect(ruleMig.value.nextTargetCaseRules).toHaveLength(1);
    }

    // 3. convertAiPromptToGlobalTemplate & applyGlobalAiPromptTemplate
    const savedPrompt = await fx.orchestrator.convertAiPromptToGlobalTemplate?.({
      title: '山田太郎の矛盾点確認プロンプト',
      category: '矛盾検証',
      promptBody: '山田太郎の {{targetTopic}} について時系列矛盾を抽出してください。',
      sanitizeWithPseudonyms: true,
    });
    expect(savedPrompt?.ok).toBe(true);
    if (!savedPrompt || !savedPrompt.ok) return;
    expect(savedPrompt.value.templateId).toMatch(/^TPL-\d{3}$/);

    const appliedPrompt = await fx.orchestrator.applyGlobalAiPromptTemplate?.({
      templateId: savedPrompt.value.templateId,
      placeholderValues: { targetTopic: '敷金返還' },
    });
    expect(appliedPrompt?.ok).toBe(true);
    if (appliedPrompt && appliedPrompt.ok) {
      expect(appliedPrompt.value.body).toContain('敷金返還');
      expect(appliedPrompt.value.body).not.toContain('山田太郎');
    }
  });

  it('[Falsification #1/#7/#9] O02-F06(v1.6): case-to-case 同一事案・未承認・文書テンプレートへの applyGlobalAiPromptTemplate 誤適用を拒否する', async () => {
    const fx = createFixture({
      globalTemplates: [
        {
          templateId: 'TPL-DOC-001',
          kind: 'document-template',
          title: '文書雛形',
          category: '書面',
          body: '文書本文',
          updatedAtIso: '2026-05-01T00:00:00.000Z',
        },
      ],
    });
    const c1 = await fx.orchestrator.createCase({ title: '事案A', disputeType: 'general' });
    if (!c1.ok) return;
    await fx.orchestrator.switchActiveCase(c1.value.caseId);

    const sameCaseAsset = await fx.orchestrator.migrateMasterAsset({
      direction: 'case-to-case',
      mode: 'move',
      assetKind: 'actor',
      assetId: 'ACT-001',
      sourceCaseId: c1.value.caseId,
      targetCaseId: c1.value.caseId,
    });
    expect(sameCaseAsset.ok).toBe(false);
    if (!sameCaseAsset.ok) expect(sameCaseAsset.error.code).toBe('INVALID_INPUT');

    const sameCaseRule = await fx.orchestrator.migratePseudonymRuleBetweenCases?.({
      mode: 'move',
      ruleId: 'r-1',
      sourceCaseId: c1.value.caseId,
      targetCaseId: c1.value.caseId,
    });
    expect(sameCaseRule?.ok).toBe(false);
    if (sameCaseRule && !sameCaseRule.ok) expect(sameCaseRule.error.code).toBe('INVALID_INPUT');

    const wrongKindApply = await fx.orchestrator.applyGlobalAiPromptTemplate?.({
      templateId: 'TPL-DOC-001',
    });
    expect(wrongKindApply?.ok).toBe(false);
    if (wrongKindApply && !wrongKindApply.ok) {
      expect(wrongKindApply.error.code).toBe('UNSUPPORTED_FORMAT');
    }
  });

  it('[Confirmation] O02-C07(v1.7): deepCopyCaseWorkspace は非アクティブ事案も対象に新独立CK発行・クラウド原本回収・二重ハッシュ検証・新AAD再暗号化・sharesリセット・完了後Zeroizeを貫通実行する', async () => {
    const fx = createFixture();
    const blob1Plain = new Uint8Array([10, 20, 30, 40]);
    const blob2Plain = new Uint8Array([50, 60, 70, 80, 90]);
    const h1 = dualHashDigestEngine.computeDualHash(blob1Plain);
    const h2 = dualHashDigestEngine.computeDualHash(blob2Plain);
    expect(h1.ok && h2.ok).toBe(true);
    if (!h1.ok || !h2.ok) return;

    const oldCaseKey = new Uint8Array(32).fill(0x41);
    const allocatedNewKey = new Uint8Array(32).fill(0x77);
    (fx.keyRing.caseKeys as Record<string, Uint8Array>)['case-src-inactive'] = oldCaseKey;

    const blob1Env: CascadeEnvelope = {
      suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
      saltBase64: 'c2FsdDE=',
      aesIvBase64: 'aXYx',
      xchachaNonceBase64: 'bm9uY2Ux',
      ciphertextBase64: Buffer.from(blob1Plain).toString('base64'),
      aadCanonical: 'tenant-u1|case|case-src-inactive|blob|E-001|1',
      blockSize: 256,
    };
    const blob2Env: CascadeEnvelope = {
      ...blob1Env,
      ciphertextBase64: Buffer.from(blob2Plain).toString('base64'),
      aadCanonical: 'tenant-u1|case|case-src-inactive|blob|DOC-001|1',
    };

    const localBlobStore = new Map<string, Uint8Array>([
      ['blob:case-src-inactive:E-001', new TextEncoder().encode(JSON.stringify(blob1Env))],
    ]);
    vi.mocked(fx.indexedDbStore.getEncryptedBlob).mockImplementation(async (blobId) => ({
      ok: true,
      value: localBlobStore.get(blobId) ?? null,
    }));
    vi.mocked(fx.indexedDbStore.putEncryptedBlob).mockImplementation(async (blobId, bytes) => {
      localBlobStore.set(blobId, bytes);
      return { ok: true, value: undefined };
    });

    const commitSpy = vi.fn(async () => ({ ok: true as const, value: undefined }));
    const fetchRemoteSpy = vi.fn(async (key: string) => ({
      ok: true as const,
      value: key === 'blob:case-src-inactive:DOC-001' ? blob2Env : null,
    }));
    const allocateKeySpy = vi.fn(async () => ({
      ok: true as const,
      value: { rawCaseKey: allocatedNewKey },
    }));

    const decryptedBuffers: Uint8Array[] = [];
    vi.mocked(fx.cryptoWorker.decryptBytesAsync).mockImplementation(async (env) => {
      const buf = new Uint8Array(Buffer.from(env.ciphertextBase64, 'base64'));
      decryptedBuffers.push(buf);
      return { ok: true, value: buf };
    });

    const srcPayload = new TextEncoder().encode(
      JSON.stringify({
        id: 'case-src-inactive',
        title: '元事案',
        shares: [{ shareId: 'sh-old-1' }],
      }),
    );

    const mutableSession = fx.sessionPort as unknown as Record<string, unknown>;
    mutableSession.getCaseDeepCopySource = vi.fn(async (caseId: string) =>
      caseId === 'case-src-inactive'
        ? {
            ok: true as const,
            value: {
              sourceCaseId: 'case-src-inactive',
              sourceCaseTitle: '元事案',
              existingCaseIds: ['case-src-inactive', 'case-other-active'],
              casePayloadBytes: srcPayload,
              blobs: [
                {
                  blobKey: 'blob:case-src-inactive:E-001',
                  assetKind: 'evidence' as const,
                  assetId: 'E-001',
                  expectedDigest: h1.value,
                  byteLength: blob1Plain.length,
                  isTrashed: false,
                },
                {
                  blobKey: 'blob:case-src-inactive:DOC-001',
                  assetKind: 'document' as const,
                  assetId: 'DOC-001',
                  expectedDigest: h2.value,
                  byteLength: blob2Plain.length,
                  isTrashed: false,
                },
              ],
            },
          }
        : { ok: false as const, error: { code: 'NOT_FOUND' as const, message: 'missing' } },
    );
    mutableSession.allocateAndWrapCaseKey = allocateKeySpy;
    mutableSession.rollbackAllocatedCaseKey = vi.fn(async () => ({
      ok: true as const,
      value: undefined,
    }));
    mutableSession.fetchRemoteEncryptedBlob = fetchRemoteSpy;
    mutableSession.commitDeepCopiedCase = commitSpy;

    // Notice active case is NOT switched to case-src-inactive — non-active case copy must work!
    const res = await fx.orchestrator.deepCopyCaseWorkspace?.({
      sourceCaseId: 'case-src-inactive',
      newTitle: '元事案（控訴審引継）',
    });

    expect(res?.ok).toBe(true);
    if (!res || !res.ok) return;

    expect(res.value.sourceCaseId).toBe('case-src-inactive');
    expect(res.value.newCaseId).not.toBe('case-src-inactive');
    expect(res.value.copiedBlobCount).toBe(2);
    expect(res.value.missingBlobKeys).toEqual([]);
    expect(allocateKeySpy).toHaveBeenCalledWith(res.value.newCaseId);
    expect(fetchRemoteSpy).toHaveBeenCalledWith('blob:case-src-inactive:DOC-001');
    expect(commitSpy).toHaveBeenCalledTimes(1);

    // Source blob must remain completely untouched
    expect(localBlobStore.has('blob:case-src-inactive:E-001')).toBe(true);
    // New key & decrypted plaintext buffers must be zeroized in finally
    expect(allocatedNewKey.every((b) => b === 0)).toBe(true);
    for (const buf of decryptedBuffers) {
      expect(buf.every((b) => b === 0)).toBe(true);
    }
  });

  it('[Falsification #7/#9/#11] O02-F07(v1.7): deepCopyCaseWorkspace は未承認・不在事案を拒否し、2個目のBlob改ざん検知時に1個目の新Blob削除＋rollbackAllocatedCaseKey＋複製元無傷＋Zeroizeを保証する', async () => {
    // 1. Unapproved confirmation
    const deniedFx = createFixture({ approvedActions: { 'deep-copy-case': false } });
    const deniedRes = await deniedFx.orchestrator.deepCopyCaseWorkspace?.({
      sourceCaseId: 'case-1',
      newTitle: 'コピー',
    });
    expect(deniedRes).toMatchObject({ ok: false, error: { code: 'AUTHORIZATION_DENIED' } });

    // 2. Rollback on 2nd blob hash mismatch
    const fx = createFixture();
    const okBytes = new Uint8Array([1, 2, 3]);
    const badBytes = new Uint8Array([9, 9, 9]);
    const okHash = dualHashDigestEngine.computeDualHash(okBytes);
    const expectedHash2 = dualHashDigestEngine.computeDualHash(new Uint8Array([4, 5, 6]));
    expect(okHash.ok && expectedHash2.ok).toBe(true);
    if (!okHash.ok || !expectedHash2.ok) return;

    (fx.keyRing.caseKeys as Record<string, Uint8Array>)['case-src'] = new Uint8Array(32).fill(0x22);
    const allocatedNewKey = new Uint8Array(32).fill(0x88);
    const env1: CascadeEnvelope = {
      suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
      saltBase64: 'c2FsdDE=',
      aesIvBase64: 'aXYx',
      xchachaNonceBase64: 'bm9uY2Ux',
      ciphertextBase64: Buffer.from(okBytes).toString('base64'),
      aadCanonical: 'tenant-u1|case|case-src|blob|E-001|1',
      blockSize: 256,
    };
    const env2Tampered: CascadeEnvelope = {
      ...env1,
      ciphertextBase64: Buffer.from(badBytes).toString('base64'),
      aadCanonical: 'tenant-u1|case|case-src|blob|E-002|1',
    };

    const writtenBlobs = new Map<string, Uint8Array>([
      ['blob:case-src:E-001', new TextEncoder().encode(JSON.stringify(env1))],
      ['blob:case-src:E-002', new TextEncoder().encode(JSON.stringify(env2Tampered))],
    ]);
    vi.mocked(fx.indexedDbStore.getEncryptedBlob).mockImplementation(async (blobId) => ({
      ok: true,
      value: writtenBlobs.get(blobId) ?? null,
    }));
    vi.mocked(fx.indexedDbStore.putEncryptedBlob).mockImplementation(async (blobId, bytes) => {
      writtenBlobs.set(blobId, bytes);
      return { ok: true, value: undefined };
    });
    vi.mocked(fx.indexedDbStore.deleteEncryptedBlob).mockImplementation(async (blobId) => {
      writtenBlobs.delete(blobId);
      return { ok: true, value: undefined };
    });

    const rollbackKeySpy = vi.fn(async () => ({ ok: true as const, value: undefined }));
    const commitSpy = vi.fn(async () => ({ ok: true as const, value: undefined }));
    const mutableSession = fx.sessionPort as unknown as Record<string, unknown>;
    mutableSession.getCaseDeepCopySource = vi.fn(async (caseId: string) =>
      caseId === 'case-src'
        ? {
            ok: true as const,
            value: {
              sourceCaseId: 'case-src',
              sourceCaseTitle: '元事案',
              existingCaseIds: ['case-src'],
              casePayloadBytes: new TextEncoder().encode(JSON.stringify({ id: 'case-src' })),
              blobs: [
                {
                  blobKey: 'blob:case-src:E-001',
                  assetKind: 'evidence' as const,
                  assetId: 'E-001',
                  expectedDigest: okHash.value,
                  byteLength: okBytes.length,
                },
                {
                  blobKey: 'blob:case-src:E-002',
                  assetKind: 'evidence' as const,
                  assetId: 'E-002',
                  expectedDigest: expectedHash2.value,
                  byteLength: 3,
                },
              ],
            },
          }
        : { ok: false as const, error: { code: 'NOT_FOUND' as const, message: 'missing' } },
    );
    mutableSession.allocateAndWrapCaseKey = vi.fn(async () => ({
      ok: true as const,
      value: { rawCaseKey: allocatedNewKey },
    }));
    mutableSession.rollbackAllocatedCaseKey = rollbackKeySpy;
    mutableSession.commitDeepCopiedCase = commitSpy;

    const missingRes = await fx.orchestrator.deepCopyCaseWorkspace?.({
      sourceCaseId: 'no-such-case',
      newTitle: 'コピー',
    });
    expect(missingRes).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });

    const failRes = await fx.orchestrator.deepCopyCaseWorkspace?.({
      sourceCaseId: 'case-src',
      newTitle: '失敗ロールバック確認',
    });
    expect(failRes?.ok).toBe(false);
    if (failRes && !failRes.ok) {
      expect(failRes.error.code).toBe('INVARIANT_VIOLATION');
    }

    // 1st cloned blob deleted, allocated key rolled back, commit never called, source untouched, key zeroized
    expect(fx.indexedDbStore.deleteEncryptedBlob).toHaveBeenCalledTimes(1);
    expect(rollbackKeySpy).toHaveBeenCalledTimes(1);
    expect(commitSpy).toHaveBeenCalledTimes(0);
    expect(writtenBlobs.has('blob:case-src:E-001')).toBe(true);
    expect(writtenBlobs.has('blob:case-src:E-002')).toBe(true);
    expect(writtenBlobs.size).toBe(2);
    expect(allocatedNewKey.every((b) => b === 0)).toBe(true);
  });

  it('[Confirmation] O02-C08 (v1.8 Rev.4 REQ-137): deepCopyCaseWorkspace は原本に evidence-blob(assetId)、Office文書に office-doc(blobKey) の正規AADを渡し旧 blob を1回も使わない', async () => {
    const fx = createFixture();
    const evPlain = new Uint8Array([10, 20, 30, 40]);
    const docPlain = new Uint8Array([50, 60, 70, 80, 90]);
    const evHash = dualHashDigestEngine.computeDualHash(evPlain);
    const docHash = dualHashDigestEngine.computeDualHash(docPlain);
    expect(evHash.ok && docHash.ok).toBe(true);
    if (!evHash.ok || !docHash.ok) return;

    (fx.keyRing.caseKeys as Record<string, Uint8Array>)['case-src-aad'] = new Uint8Array(32).fill(
      0x33,
    );
    const allocatedNewKey = new Uint8Array(32).fill(0x99);
    const evEnv: CascadeEnvelope = {
      suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
      saltBase64: 'c2FsdA==',
      aesIvBase64: 'aXY=',
      xchachaNonceBase64: 'bm9uY2U=',
      ciphertextBase64: Buffer.from(evPlain).toString('base64'),
      aadCanonical: 'tenant-u1|case|case-src-aad|evidence-blob|E-001|1',
      blockSize: 256,
    };
    const docEnv: CascadeEnvelope = {
      ...evEnv,
      ciphertextBase64: Buffer.from(docPlain).toString('base64'),
      aadCanonical: 'tenant-u1|case|case-src-aad|office-doc|office:case-src-aad:DOC-001:v1|1',
    };

    const blobStore = new Map<string, Uint8Array>([
      ['blob:case-src-aad:evidence:E-001', new TextEncoder().encode(JSON.stringify(evEnv))],
      ['office:case-src-aad:DOC-001:v1', new TextEncoder().encode(JSON.stringify(docEnv))],
    ]);
    vi.mocked(fx.indexedDbStore.getEncryptedBlob).mockImplementation(async (id) => ({
      ok: true,
      value: blobStore.get(id) ?? null,
    }));
    vi.mocked(fx.indexedDbStore.putEncryptedBlob).mockImplementation(async (id, bytes) => {
      blobStore.set(id, bytes);
      return { ok: true, value: undefined };
    });

    const seenDecryptAads: Array<{ recordType: string; recordId: string; caseId: string }> = [];
    const seenEncryptAads: Array<{ recordType: string; recordId: string; caseId: string }> = [];
    vi.mocked(fx.cryptoWorker.decryptBytesAsync).mockImplementation(async (env, _key, aad) => {
      seenDecryptAads.push({
        recordType: aad.recordType,
        recordId: aad.recordId,
        caseId: aad.caseId,
      });
      return { ok: true, value: new Uint8Array(Buffer.from(env.ciphertextBase64, 'base64')) };
    });
    vi.mocked(fx.cryptoWorker.encryptBytesAsync).mockImplementation(async (plain, _key, aad) => {
      seenEncryptAads.push({
        recordType: aad.recordType,
        recordId: aad.recordId,
        caseId: aad.caseId,
      });
      return {
        ok: true,
        value: {
          ...evEnv,
          ciphertextBase64: Buffer.from(plain).toString('base64'),
          aadCanonical: `${aad.tenantUid}|${aad.scope}|${aad.caseId}|${aad.recordType}|${aad.recordId}|${aad.keyVersion}`,
        },
      };
    });

    const mutableSession = fx.sessionPort as unknown as Record<string, unknown>;
    mutableSession.getCaseDeepCopySource = vi.fn(async () => ({
      ok: true as const,
      value: {
        sourceCaseId: 'case-src-aad',
        sourceCaseTitle: 'AAD整合事案',
        existingCaseIds: ['case-src-aad'],
        casePayloadBytes: new TextEncoder().encode(JSON.stringify({ id: 'case-src-aad' })),
        blobs: [
          {
            blobKey: 'blob:case-src-aad:evidence:E-001',
            assetKind: 'evidence' as const,
            assetId: 'E-001',
            expectedDigest: evHash.value,
            byteLength: evPlain.length,
          },
          {
            blobKey: 'office:case-src-aad:DOC-001:v1',
            assetKind: 'document' as const,
            assetId: 'DOC-001',
            expectedDigest: docHash.value,
            byteLength: docPlain.length,
          },
        ],
      },
    }));
    mutableSession.allocateAndWrapCaseKey = vi.fn(async () => ({
      ok: true as const,
      value: { rawCaseKey: allocatedNewKey },
    }));
    mutableSession.rollbackAllocatedCaseKey = vi.fn(async () => ({
      ok: true as const,
      value: undefined,
    }));
    mutableSession.commitDeepCopiedCase = vi.fn(async () => ({
      ok: true as const,
      value: undefined,
    }));

    const res = await fx.orchestrator.deepCopyCaseWorkspace?.({
      sourceCaseId: 'case-src-aad',
      newTitle: 'AAD整合コピー',
    });

    expect(res?.ok).toBe(true);
    if (!res || !res.ok) return;

    // Must use exact canonical recordType/recordId for both evidence & office-doc
    expect(seenDecryptAads).toEqual([
      { recordType: 'evidence-blob', recordId: 'E-001', caseId: 'case-src-aad' },
      {
        recordType: 'office-doc',
        recordId: 'office:case-src-aad:DOC-001:v1',
        caseId: 'case-src-aad',
      },
    ]);
    const blobEncrypts = seenEncryptAads.filter(
      (a) => a.recordType !== 'case' && a.recordType !== 'case-root',
    );
    expect(blobEncrypts).toHaveLength(2);
    expect(blobEncrypts[0]).toEqual({
      recordType: 'evidence-blob',
      recordId: 'E-001',
      caseId: res.value.newCaseId,
    });
    expect(blobEncrypts[1]?.recordType).toBe('office-doc');
    expect(blobEncrypts[1]?.caseId).toBe(res.value.newCaseId);
    expect(blobEncrypts[1]?.recordId).toContain(res.value.newCaseId);
    expect(seenDecryptAads.some((a) => a.recordType === 'blob')).toBe(false);
    expect(seenEncryptAads.some((a) => a.recordType === 'blob')).toBe(false);
    expect(allocatedNewKey.every((b) => b === 0)).toBe(true);
  });

  it('[Falsification #6/#7/#11] O02-F08 (v1.8 Rev.4 REQ-137): Office文書Blobの二重ハッシュ不一致時に先行原本Blob削除・rollbackAllocatedCaseKey・複製元無傷・Zeroizeかつ旧blob AAD 0回を保証する', async () => {
    const fx = createFixture();
    const evPlain = new Uint8Array([1, 2, 3]);
    const expectedDocHash = dualHashDigestEngine.computeDualHash(new Uint8Array([4, 5, 6]));
    const evHash = dualHashDigestEngine.computeDualHash(evPlain);
    expect(evHash.ok && expectedDocHash.ok).toBe(true);
    if (!evHash.ok || !expectedDocHash.ok) return;

    (fx.keyRing.caseKeys as Record<string, Uint8Array>)['case-office-fail'] = new Uint8Array(
      32,
    ).fill(0x44);
    const allocatedNewKey = new Uint8Array(32).fill(0x77);
    const seenRecordTypes: string[] = [];
    const evEnv: CascadeEnvelope = {
      suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
      saltBase64: 'c2FsdA==',
      aesIvBase64: 'aXY=',
      xchachaNonceBase64: 'bm9uY2U=',
      ciphertextBase64: Buffer.from(evPlain).toString('base64'),
      aadCanonical: 'aad-ev',
      blockSize: 256,
    };
    const tamperedDocEnv: CascadeEnvelope = {
      ...evEnv,
      ciphertextBase64: Buffer.from(new Uint8Array([9, 9, 9])).toString('base64'),
      aadCanonical: 'aad-doc',
    };
    const store = new Map<string, Uint8Array>([
      ['blob:case-office-fail:evidence:E-001', new TextEncoder().encode(JSON.stringify(evEnv))],
      [
        'office:case-office-fail:DOC-001:v1',
        new TextEncoder().encode(JSON.stringify(tamperedDocEnv)),
      ],
    ]);
    vi.mocked(fx.indexedDbStore.getEncryptedBlob).mockImplementation(async (id) => ({
      ok: true,
      value: store.get(id) ?? null,
    }));
    vi.mocked(fx.indexedDbStore.putEncryptedBlob).mockImplementation(async (id, b) => {
      store.set(id, b);
      return { ok: true, value: undefined };
    });
    vi.mocked(fx.indexedDbStore.deleteEncryptedBlob).mockImplementation(async (id) => {
      store.delete(id);
      return { ok: true, value: undefined };
    });
    vi.mocked(fx.cryptoWorker.decryptBytesAsync).mockImplementation(async (env, _k, aad) => {
      seenRecordTypes.push(aad.recordType);
      return { ok: true, value: new Uint8Array(Buffer.from(env.ciphertextBase64, 'base64')) };
    });

    const rollbackSpy = vi.fn(async () => ({ ok: true as const, value: undefined }));
    const mutableSession = fx.sessionPort as unknown as Record<string, unknown>;
    mutableSession.getCaseDeepCopySource = vi.fn(async () => ({
      ok: true as const,
      value: {
        sourceCaseId: 'case-office-fail',
        sourceCaseTitle: '失敗ロールバック',
        existingCaseIds: ['case-office-fail'],
        casePayloadBytes: new TextEncoder().encode('{}'),
        blobs: [
          {
            blobKey: 'blob:case-office-fail:evidence:E-001',
            assetKind: 'evidence' as const,
            assetId: 'E-001',
            expectedDigest: evHash.value,
            byteLength: evPlain.length,
          },
          {
            blobKey: 'office:case-office-fail:DOC-001:v1',
            assetKind: 'document' as const,
            assetId: 'DOC-001',
            expectedDigest: expectedDocHash.value,
            byteLength: 3,
          },
        ],
      },
    }));
    mutableSession.allocateAndWrapCaseKey = vi.fn(async () => ({
      ok: true as const,
      value: { rawCaseKey: allocatedNewKey },
    }));
    mutableSession.rollbackAllocatedCaseKey = rollbackSpy;
    mutableSession.commitDeepCopiedCase = vi.fn(async () => ({
      ok: true as const,
      value: undefined,
    }));

    const failRes = await fx.orchestrator.deepCopyCaseWorkspace?.({
      sourceCaseId: 'case-office-fail',
      newTitle: '失敗コピー',
    });
    expect(failRes?.ok).toBe(false);
    expect(seenRecordTypes).toEqual(['evidence-blob', 'office-doc']);
    expect(rollbackSpy).toHaveBeenCalledTimes(1);
    expect(fx.indexedDbStore.deleteEncryptedBlob).toHaveBeenCalledTimes(1);
    expect(store.size).toBe(2);
    expect(allocatedNewKey.every((b) => b === 0)).toBe(true);
  });

  it('[v1.9] O02-C09 / O02-C10 / O02-F09: context ゴミ箱対応と normalizeLegacyActorEdgesToAttributes 公開・ロック拒否', async () => {
    const fx = createFixture({
      trashableEntities: [
        {
          entityKind: 'context',
          entityId: 'CTX-001',
          title: '背景事情テスト',
          softDeleted: false,
          deletedAtIso: null,
        },
      ],
    });
    expect(typeof fx.orchestrator.normalizeLegacyActorEdgesToAttributes).toBe('function');

    const createdCase = await fx.orchestrator.createCase({
      title: '背景事情ゴミ箱テスト',
      disputeType: 'real-estate-lease-management',
    });
    expect(createdCase.ok).toBe(true);
    if (!createdCase.ok) return;
    await fx.orchestrator.switchActiveCase(createdCase.value.caseId);
    fx.sessionPort.listCaseTrashableEntities?.(createdCase.value.caseId);

    const trashRes = await fx.orchestrator.transitionEntityTrashState({
      entityKind: 'context',
      entityId: 'CTX-001',
      action: 'move-to-trash',
    });
    expect(trashRes.ok).toBe(true);

    const lockedFx = createFixture({ unlocked: false });
    const denied = await lockedFx.orchestrator.createCase({
      title: 'ロック中事案',
      disputeType: 'real-estate-lease-management',
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe('AUTHORIZATION_DENIED');
  });
});
