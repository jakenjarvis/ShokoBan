import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import type { CryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient.contract';
import type { CourtPdfExportAdapter } from '../../adapters/export/courtPdfExportAdapter.contract';
import type { ECertifiedMailDocxAdapter } from '../../adapters/export/eCertifiedMailDocxAdapter.contract';
import type { MintsZipExportAdapter } from '../../adapters/export/mintsZipExportAdapter.contract';
import type { OfflineShareHtmlBuilder } from '../../adapters/export/offlineShareHtmlBuilder.contract';
import type { PaymentExcelExportAdapter } from '../../adapters/export/paymentExcelExportAdapter.contract';
import type { FirebaseVaultGateway } from '../../adapters/firebase/firebaseVaultGateway.contract';
import type { BrowserOcrAndPdfInspectAdapter } from '../../adapters/media/browserOcrAndPdfInspectAdapter.contract';
import type { IndexedDbVaultStore } from '../../adapters/storage/indexedDbVaultStore.contract';
import type {
  CascadeEnvelope,
  ClockPort,
  CsprngPort,
  OperationMode,
} from '../../domain/common/contracts';
import { redactionRecipeEngine } from '../../domain/evidence/redactionRecipeEngine';
import { contractPaymentLedgerEngine } from '../../domain/finance/contractPaymentLedgerEngine';
import { statutoryClaimCalculator } from '../../domain/finance/statutoryClaimCalculator';
import { orgAndRelationChartEngine } from '../../domain/graph/orgAndRelationChartEngine';
import { certifiedMailFormatter } from '../../domain/output/certifiedMailFormatter';
import { exhibitNumberingAndBriefEngine } from '../../domain/output/exhibitNumberingAndBriefEngine';
import { mintsSubmissionPlanner } from '../../domain/output/mintsSubmissionPlanner';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import { scopedSharePolicyEngine } from '../../domain/share/scopedSharePolicyEngine';
import { createSubmissionAndShareOrchestrator } from '../submissionAndShareOrchestrator';
import type {
  SubmissionAndShareContextPort,
  SubmissionCaseDataset,
} from '../submissionAndShareOrchestrator.contract';
import type { WorkspaceUiFeedbackOrchestrator } from '../workspaceUiFeedbackOrchestrator.contract';

function createFixture(options?: {
  mode?: OperationMode;
  vaultUnlocked?: boolean;
  passwordProtectedPdf?: boolean;
  mintsPdfError?: 'SIZE_LIMIT_EXCEEDED' | 'PASSWORD_PROTECTED_PDF';
  datasetOverrides?: Partial<SubmissionCaseDataset>;
  eCertifiedMailDocxExport?: ECertifiedMailDocxAdapter;
}) {
  const mode: OperationMode = options?.mode ?? 'mode-c2-owner-firebase';
  const baseDataset: SubmissionCaseDataset = {
    caseId: 'case-1',
    caseTitle: '山田太郎 報酬請求事件',
    exhibits: [
      {
        sourceItem: {
          evidenceId: 'E-001',
          title: '山田太郎との請負契約書',
          groupKey: 'contract',
          sha256: 'a'.repeat(64),
          lastVerifiedAtIso: '2026-04-01T09:00:00.000Z',
          processingSummary: '1ページ目を黒塗り処理',
          basisLawIds: ['LAW-001'],
          hasUnredactedImage: false,
        },
        auditHistorySummary: '2026-04-01 初回登録',
        fileBytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
        fileName: 'contract.pdf',
        mimeType: 'application/pdf',
        pageCount: 2,
        isPasswordProtectedPdf: options?.passwordProtectedPdf ?? false,
        recipe: {
          redactions: [
            {
              id: 'red-1',
              pageNumber: 1,
              x: 0.1,
              y: 0.2,
              width: 0.3,
              height: 0.05,
              reason: '個人情報黒塗り',
            },
          ],
          highlights: [],
          stripExifOnExport: true,
          layoutMode: 'original',
        },
        ocrTextByPage: { 2: '山田太郎の署名欄あり' },
      },
    ],
    documentsById: {
      'DOC-001': {
        title: '催告書',
        text: '山田太郎殿\n未払報酬金50万円を本書面到達後7日以内にお支払いください。',
      },
    },
    scheduledTransactions: [
      {
        txId: 'SCH-001',
        agreementId: 'AGR-001',
        installmentIndex: 1,
        dueDateYmd: '2026-01-31',
        expectedAmountYen: 500_000,
      },
    ],
    actualTransactions: [
      {
        txId: 'TX-001',
        actualDateYmd: '2026-02-05',
        amountYen: 200_000,
        kind: 'partial-payment',
      },
    ],
    allocations: [{ scheduledTxId: 'SCH-001', actualTxId: 'TX-001', allocatedYen: 200_000 }],
    annualInterestRateBps: 300,
    actors: [
      {
        actorId: 'PER-001',
        displayName: '山田太郎',
        kind: 'person',
        roleTitle: '相手方代表',
      },
    ],
    relations: [],
    pseudonymRules: [
      {
        id: 'r-1',
        scope: 'case',
        sourceText: '山田太郎',
        replacementText: '甲氏',
        category: 'person',
      },
    ],
    courtName: '東京簡易裁判所',
    postageHintYen: 6400,
    postageBreakdownNote: '500円×8枚＋100円×24枚',
    originalChecklistItems: ['請負契約書原本'],
    multiPartyRows: [
      {
        role: 'defendant',
        name: '山田太郎',
        postalCode: '100-0001',
        address: '東京都千代田区千代田1-1',
      },
    ],
  };
  const dataset: SubmissionCaseDataset = {
    ...baseDataset,
    ...options?.datasetOverrides,
  };

  let lastEncryptedKeyCopy: Uint8Array | null = null;
  const cryptoWorker: CryptoWorkerClient = {
    deriveMvkAsync: vi.fn(async () => ({ ok: true as const, value: new Uint8Array(32).fill(3) })),
    encryptBytesAsync: vi.fn(async (plaintext: Uint8Array, key: Uint8Array, aad) => {
      lastEncryptedKeyCopy = new Uint8Array(key);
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

  const firebaseGateway: FirebaseVaultGateway = {
    connectDefaultOrByo: vi.fn(async () => ({
      ok: true as const,
      value: { projectId: 'proj', isByo: false },
    })),
    testConnection: vi.fn(async () => ({ ok: true as const, value: { reachable: true } })),
    subscribeAuthState: vi.fn(() => ({ ok: true as const, value: () => undefined })),
    signInWithGoogle: vi.fn(async () => ({
      ok: true as const,
      value: { uid: 'u1', emailVerified: true },
    })),
    signOut: vi.fn(async () => ({ ok: true as const, value: undefined })),
    readOrClaimOwnerLock: vi.fn(async () => ({
      ok: true as const,
      value: {
        state: { initialized: true, ownerUid: 'u1', allowPublicSignup: false },
        isAuthorizedTenant: true,
      },
    })),
    writeEncryptedChunk: vi.fn(async () => ({ ok: true as const, value: undefined })),
    readEncryptedChunk: vi.fn(async () => ({ ok: true as const, value: null })),
    subscribeGlobalChunks: vi.fn(() => ({ ok: true as const, value: () => undefined })),
    subscribeEncryptedChunks: vi.fn(() => ({ ok: true as const, value: () => undefined })),
    deleteCaseChunks: vi.fn(async () => ({ ok: true as const, value: { deletedCount: 0 } })),
    createScopedShare: vi.fn(async () => ({ ok: true as const, value: undefined })),
    fetchAndIncrementScopedShare: vi.fn(async () => ({
      ok: false as const,
      error: { code: 'NOT_FOUND' as const, message: 'not found' },
    })),
    revokeScopedShare: vi.fn(async () => ({ ok: true as const, value: undefined })),
  };

  const pdfInspect: BrowserOcrAndPdfInspectAdapter = {
    inspectPdf: vi.fn(async () => ({
      ok: true as const,
      value: {
        pageCount: 2,
        isPasswordProtected: options?.passwordProtectedPdf ?? false,
        hasEmbeddedTextLayer: true,
      },
    })),
    extractOcrText: vi.fn(async () => ({ ok: true as const, value: [] })),
    renderPdfPagePreview: vi.fn(async () => ({
      ok: true as const,
      value: {
        pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        widthPx: 1240,
        heightPx: 1754,
      },
    })),
    rasterizePageWithRedactions: vi.fn(async () => ({
      ok: true as const,
      value: {
        pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x07]),
        widthPx: 1200,
        heightPx: 1600,
      },
    })),
    rasterizePageWithLayout: vi.fn(async () => ({
      ok: true as const,
      value: [
        {
          pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]),
          widthPx: 1240,
          heightPx: 1754,
        },
      ],
    })),
    stitchImagesWithLayout: vi.fn(async () => ({
      ok: true as const,
      value: [
        {
          pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x09]),
          widthPx: 1240,
          heightPx: 1754,
        },
      ],
    })),
    rasterizeTextSheetToPng: vi.fn(async () => ({
      ok: true as const,
      value: {
        pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        widthPx: 1240,
        heightPx: 1754,
      },
    })),
    rasterizeTextSheetToPages: vi.fn(async () => ({
      ok: true as const,
      value: [
        {
          pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          widthPx: 1240,
          heightPx: 1754,
        },
      ],
    })),
    rasterizeSvgToPng: vi.fn(async () => ({
      ok: true as const,
      value: {
        pngBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        widthPx: 1200,
        heightPx: 720,
      },
    })),
  };

  const mintsSanitizedPdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
  const courtPdfExport: CourtPdfExportAdapter = {
    generateSubmissionPdf: vi.fn(async () => ({
      ok: true as const,
      value: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    })),
    generateMintsExhibitPdf: vi.fn(async () => {
      if (options?.mintsPdfError) {
        return {
          ok: false as const,
          error: { code: options.mintsPdfError, message: 'mints conversion failed' },
        };
      }
      return {
        ok: true as const,
        value: mintsSanitizedPdfBytes,
      };
    }),
    generateChartPdf: vi.fn(async () => ({
      ok: true as const,
      value: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    })),
    generatePaymentStatementPdf: vi.fn(async () => ({
      ok: true as const,
      value: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    })),
  };

  const paymentExcelExport: PaymentExcelExportAdapter = {
    generateWorkbookBytes: vi.fn(async () => ({
      ok: true as const,
      value: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
    })),
  };

  const mintsZipExport: MintsZipExportAdapter = {
    generateBatchZips: vi.fn(async () => ({
      ok: true as const,
      value: [
        {
          batchIndex: 1,
          archiveFileName: 'mints-batch-01.zip',
          zipBytes: new Uint8Array([0x50, 0x4b]),
          entryCount: 1,
        },
      ],
    })),
  };

  const offlineShareHtmlBuilder: OfflineShareHtmlBuilder = {
    buildSelfContainedHtml: vi.fn(() => ({
      ok: true as const,
      value: '<!DOCTYPE html><html><body>offline-share</body></html>',
    })),
    buildOfflineShareZip: vi.fn(async () => ({
      ok: true as const,
      value: {
        archiveFileName: 'shokoban-offline-share.zip',
        zipBytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      },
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

  const context: SubmissionAndShareContextPort = {
    isVaultUnlocked: () => options?.vaultUnlocked ?? true,
    getOperationMode: () => mode,
    getTenantUid: () => 'u1',
    getAppBaseUrl: () => 'https://shokoban.example.app',
    isConfirmationApproved: () => true,
    getCaseDataset: (caseId: string) => (caseId === 'case-1' ? dataset : null),
  };

  const clock: ClockPort = {
    nowEpochMs: () => Date.parse('2026-04-01T12:00:00.000Z'),
    nowIso: () => '2026-04-01T12:00:00.000Z',
  };
  const csprng: CsprngPort = {
    randomBytes: (len: number) => new Uint8Array(len).fill(5),
  };

  const orchestrator = createSubmissionAndShareOrchestrator({
    redactionRecipe: redactionRecipeEngine,
    ledgerEngine: contractPaymentLedgerEngine,
    claimCalculator: statutoryClaimCalculator,
    orgChartEngine: orgAndRelationChartEngine,
    pseudonymEngine: pseudonymMappingEngine,
    exhibitEngine: exhibitNumberingAndBriefEngine,
    certifiedMailFormatter,
    mintsPlanner: mintsSubmissionPlanner,
    sharePolicy: scopedSharePolicyEngine,
    cryptoWorker,
    indexedDbStore,
    firebaseGateway,
    pdfInspect,
    courtPdfExport,
    paymentExcelExport,
    mintsZipExport,
    offlineShareHtmlBuilder,
    ...(options?.eCertifiedMailDocxExport
      ? { eCertifiedMailDocxExport: options.eCertifiedMailDocxExport }
      : {}),
    uiFeedback,
    context,
    clock,
    csprng,
  });

  return {
    orchestrator,
    cryptoWorker,
    getLastEncryptedKeyCopy: () => lastEncryptedKeyCopy,
    pdfInspect,
    courtPdfExport,
    paymentExcelExport,
    mintsZipExport,
    firebaseGateway,
    offlineShareHtmlBuilder,
    uiFeedback,
    mintsSanitizedPdfBytes,
  };
}

describe('O-06 SubmissionAndShareOrchestrator (Phase 4 Red)', () => {
  it('O06-C01: rasterizes redacted page via B-09 burn-in mode and preserves full EvidenceDescriptionRow metadata for B-10', async () => {
    const { orchestrator, pdfInspect, courtPdfExport } = createFixture();
    const res = await orchestrator.exportSubmissionPdf({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'real-name',
      copyKind: 'original-sei',
    });

    expect(res.ok).toBe(true);
    expect(pdfInspect.rasterizePageWithLayout).toHaveBeenCalledTimes(1);
    const pdfCall = vi.mocked(courtPdfExport.generateSubmissionPdf).mock.calls[0]?.[0];
    expect(pdfCall).toBeDefined();
    expect(pdfCall?.exhibitPages).toHaveLength(1);
    expect(pdfCall?.exhibitPages[0]?.pages).toHaveLength(2);
    expect(pdfCall?.exhibitPages[0]?.pages[0]?.processingMode).toBe(
      'rasterize-burn-in-no-text-layer',
    );
    expect(pdfCall?.exhibitPages[0]?.pages[1]?.processingMode).toBe(
      'preserve-with-transparent-ocr-layer',
    );
    expect(pdfCall?.evidenceDescriptionRows[0]?.basisLawIds).toEqual(['LAW-001']);
    expect(pdfCall?.evidenceDescriptionRows[0]?.auditHistorySummary).toBe('2026-04-01 初回登録');
  });

  it('O06-C02: runs Excel, mints ZIP, certified mail, org chart, and presentation deck outputs with pseudonym masking and O-05 progress', async () => {
    const { orchestrator, uiFeedback } = createFixture();

    const excelRes = await orchestrator.exportPaymentExcel({
      caseId: 'case-1',
      asOfDateYmd: '2026-04-01',
      displayMode: 'pseudonym',
    });
    expect(excelRes.ok).toBe(true);

    const mintsRes = await orchestrator.exportMintsZipBatches({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'pseudonym',
    });
    expect(mintsRes.ok).toBe(true);

    const mailRes = await orchestrator.exportCertifiedMail({
      caseId: 'case-1',
      documentId: 'DOC-001',
      options: { maxCharsPerLine: 26, maxLinesPerPage: 20 },
      displayMode: 'pseudonym',
    });
    expect(mailRes.ok).toBe(true);
    if (mailRes.ok) {
      expect(mailRes.value.textUtf8).not.toContain('山田太郎');
      expect(mailRes.value.textUtf8).toContain('甲氏');
    }

    const chartRes = await orchestrator.exportOrgOrRelationChart({
      caseId: 'case-1',
      format: 'svg',
      displayMode: 'pseudonym',
    });
    expect(chartRes.ok).toBe(true);
    if (chartRes.ok) {
      const svgText = new TextDecoder().decode(chartRes.value.bytes);
      expect(svgText).not.toContain('山田太郎');
    }

    const deckRes = await orchestrator.buildPresentationDeck({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'pseudonym',
    });
    expect(deckRes.ok).toBe(true);
    if (deckRes.ok) {
      expect(deckRes.value.slideMarkdown).not.toContain('山田太郎');
    }

    expect(vi.mocked(uiFeedback.beginTask).mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it('O06-C03: creates and revokes firestore-link (#key= fragment) in Mode C and builds offline-html with zero B-06 calls in Mode A', async () => {
    const modeC = createFixture({ mode: 'mode-c2-owner-firebase' });
    const onlineShare = await modeC.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: '弁護士相談用パッケージ',
      mode: 'firestore-link',
      permission: 'view-only',
      maxViews: 3,
      expiresInDays: 7,
      position: 'neutral',
      displayMode: 'pseudonym',
    });
    expect(onlineShare.ok).toBe(true);
    if (onlineShare.ok && onlineShare.value.mode === 'firestore-link') {
      expect(onlineShare.value.shareUrlWithFragment).toContain('#key=');
      expect(onlineShare.value.shareUrlWithFragment).not.toContain('?key=');
      const revokeRes = await modeC.orchestrator.revokeScopedShare(onlineShare.value.shareId);
      expect(revokeRes.ok).toBe(true);
      expect(modeC.firebaseGateway.revokeScopedShare).toHaveBeenCalledWith(
        onlineShare.value.shareId,
      );
    }

    const modeA = createFixture({ mode: 'mode-a-local' });
    const offlineShare = await modeA.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: 'オフライン共有',
      mode: 'offline-html',
      permission: 'download-allowed',
      maxViews: 5,
      expiresInDays: 7,
      position: 'neutral',
      displayMode: 'pseudonym',
    });
    expect(offlineShare.ok).toBe(true);
    if (offlineShare.ok) {
      expect(offlineShare.value.mode).toBe('offline-html');
    }
    expect(modeA.firebaseGateway.createScopedShare).toHaveBeenCalledTimes(0);
  });

  it('O06-F01: blocks firestore-link share creation in Mode A/B with AUTHORIZATION_DENIED and zero B-06 calls', async () => {
    const modeA = createFixture({ mode: 'mode-a-local' });
    const resA = await modeA.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: '禁止リンク',
      mode: 'firestore-link',
      permission: 'view-only',
      maxViews: 1,
      expiresInDays: 3,
      position: 'neutral',
      displayMode: 'pseudonym',
    });
    expect(resA.ok).toBe(false);
    if (!resA.ok) {
      expect(resA.error.code).toBe('AUTHORIZATION_DENIED');
    }
    expect(modeA.firebaseGateway.createScopedShare).toHaveBeenCalledTimes(0);

    const modeB = createFixture({ mode: 'mode-b-byo-cloud' });
    const resB = await modeB.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: '禁止リンクB',
      mode: 'firestore-link',
      permission: 'view-only',
      maxViews: 1,
      expiresInDays: 3,
      position: 'neutral',
      displayMode: 'pseudonym',
    });
    expect(resB.ok).toBe(false);
    if (!resB.ok) {
      expect(resB.error.code).toBe('AUTHORIZATION_DENIED');
    }
    expect(modeB.firebaseGateway.createScopedShare).toHaveBeenCalledTimes(0);
  });

  it('O06-F02: blocks password-protected PDF submission export with PASSWORD_PROTECTED_PDF', async () => {
    const { orchestrator } = createFixture({ passwordProtectedPdf: true });

    const pdfRes = await orchestrator.exportSubmissionPdf({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'real-name',
      copyKind: 'original-sei',
    });
    expect(pdfRes.ok).toBe(false);
    if (!pdfRes.ok) {
      expect(pdfRes.error.code).toBe('PASSWORD_PROTECTED_PDF');
    }

    const mintsRes = await orchestrator.exportMintsZipBatches({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'real-name',
    });
    expect(mintsRes.ok).toBe(false);
    if (!mintsRes.ok) {
      expect(mintsRes.error.code).toBe('PASSWORD_PROTECTED_PDF');
    }
  });

  it('O06-C04: derives deterministic passcode-bound encryption key via D-29.buildPasscodeBindingSalt and embeds pseudonymized watermarkText in encrypted payload', async () => {
    const modeC = createFixture({ mode: 'mode-c2-owner-firebase' });
    const res = await modeC.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: '弁護士相談用パッケージ',
      mode: 'firestore-link',
      permission: 'view-only',
      maxViews: 3,
      expiresInDays: 7,
      position: 'neutral',
      displayMode: 'pseudonym',
      passcode: 'second-channel-9981',
      watermarkText: '山田太郎 弁護士限定',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const baseKey = new Uint8Array(32).fill(5);
    const saltRes = scopedSharePolicyEngine.buildPasscodeBindingSalt(res.value.shareId);
    expect(saltRes.ok).toBe(true);
    if (!saltRes.ok) return;
    const expectedBound = scopedSharePolicyEngine.derivePasscodeBoundKey(
      baseKey,
      'second-channel-9981',
      saltRes.value,
    );
    expect(expectedBound.ok).toBe(true);
    if (!expectedBound.ok) return;

    const usedKey = modeC.getLastEncryptedKeyCopy();
    expect(usedKey).not.toBeNull();
    expect(Array.from(usedKey ?? [])).toEqual(Array.from(expectedBound.value));
    expect(Array.from(usedKey ?? [])).not.toEqual(Array.from(baseKey));

    const encryptArgs = vi.mocked(modeC.cryptoWorker.encryptBytesAsync).mock.calls[0];
    const encryptedPayloadJson = JSON.parse(new TextDecoder().decode(encryptArgs?.[0])) as {
      watermarkText?: string;
    };
    expect(encryptedPayloadJson.watermarkText).toBe('甲氏 弁護士限定');
    expect(encryptedPayloadJson.watermarkText).not.toContain('山田太郎');
  });

  it('O06-F03: rejects watermarkText exceeding 120 chars with INVALID_INPUT without invoking crypto or Firestore', async () => {
    const modeC = createFixture({ mode: 'mode-c2-owner-firebase' });
    const res = await modeC.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: '弁護士相談用パッケージ',
      mode: 'firestore-link',
      permission: 'view-only',
      maxViews: 3,
      expiresInDays: 7,
      position: 'neutral',
      displayMode: 'real-name',
      watermarkText: '透'.repeat(121),
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('INVALID_INPUT');
    }
    expect(modeC.cryptoWorker.encryptBytesAsync).toHaveBeenCalledTimes(0);
    expect(modeC.firebaseGateway.createScopedShare).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] O06-C05: exportSubmissionPdf は表紙必須項目・D-08 redactionDetails・B-09 rasterizePageWithLayout・PDF原本MIME/index を欠落なく B-10 へ引き渡す', async () => {
    // Arrange
    const fixture = createFixture();

    // Act
    const res = await fixture.orchestrator.exportSubmissionPdf({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'real-name',
      copyKind: 'original-sei',
    });

    // Assert
    expect(res.ok).toBe(true);
    expect(fixture.pdfInspect.rasterizePageWithLayout).toHaveBeenCalledTimes(1);
    const pdfArg = vi.mocked(fixture.courtPdfExport.generateSubmissionPdf).mock.calls[0]?.[0];
    expect(pdfArg?.courtName).toBe('東京簡易裁判所');
    expect(pdfArg?.postageHintYen).toBe(6400);
    expect(pdfArg?.postageBreakdownNote).toBe('500円×8枚＋100円×24枚');
    expect(pdfArg?.originalChecklistItems).toEqual(['請負契約書原本']);
    expect(pdfArg?.evidenceDescriptionRows[0]?.redactionDetails).toEqual([
      {
        pageNumber: 1,
        reason: '個人情報黒塗り',
        basisLawIds: [],
      },
    ]);
    const page2 = pdfArg?.exhibitPages[0]?.pages[1];
    expect(page2?.processingMode).toBe('preserve-with-transparent-ocr-layer');
    if (page2?.processingMode === 'preserve-with-transparent-ocr-layer') {
      expect(page2.sourceMimeType).toBe('application/pdf');
      expect(page2.sourcePdfPageIndex).toBe(1);
    }
  });

  it('[Confirmation] O06-C06: exportMintsZipBatches は生原本を直接ZIP格納せず全証跡を B-10.generateMintsExhibitPdf 経由で変換し、実当事者CSVを仮名化出力する', async () => {
    // Arrange
    const fixture = createFixture();

    // Act
    const res = await fixture.orchestrator.exportMintsZipBatches({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'pseudonym',
    });

    // Assert
    expect(res.ok).toBe(true);
    expect(fixture.courtPdfExport.generateMintsExhibitPdf).toHaveBeenCalledTimes(1);
    const zipArg = vi.mocked(fixture.mintsZipExport.generateBatchZips).mock.calls[0]?.[0];
    expect(zipArg?.entries).toHaveLength(1);
    expect(Array.from(zipArg?.entries[0]?.bytes ?? [])).toEqual(
      Array.from(fixture.mintsSanitizedPdfBytes),
    );
    expect(zipArg?.multiPartyCsvText).toContain('100-0001');
    expect(zipArg?.multiPartyCsvText).toContain('甲氏');
    expect(zipArg?.multiPartyCsvText).not.toContain('山田太郎');
  });

  it('[Falsification #6/#8/#11] O06-F04: mints PDF 変換が失敗した場合は生原本へフォールバックせず即エラー終了し B-12 を1回も呼ばない', async () => {
    // Arrange
    const fixture = createFixture({ mintsPdfError: 'SIZE_LIMIT_EXCEEDED' });

    // Act
    const res = await fixture.orchestrator.exportMintsZipBatches({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'real-name',
    });

    // Assert
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('SIZE_LIMIT_EXCEEDED');
    expect(fixture.mintsZipExport.generateBatchZips).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] Wave6 O06-C07: exportSubmissionPdf は PDF黒塗り焼込に加え、同一groupKey連続の combined-reference-with-warning 画像群を B-09.stitchImagesWithLayout で1グループ連結焼込し重複なしwarningsを返す', async () => {
    // Arrange
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fixture = createFixture({
      datasetOverrides: {
        exhibits: [
          {
            sourceItem: {
              evidenceId: 'E-010',
              title: 'LINEスクショ1',
              groupKey: 'line-thread-1',
              sha256: '1'.repeat(64),
              lastVerifiedAtIso: '2026-04-01T09:00:00.000Z',
              processingSummary: '参考結合',
              basisLawIds: [],
              hasUnredactedImage: false,
            },
            fileBytes: pngBytes,
            fileName: 'line1.png',
            mimeType: 'image/png',
            pageCount: 1,
            isPasswordProtectedPdf: false,
            recipe: {
              redactions: [],
              highlights: [],
              stripExifOnExport: true,
              layoutMode: 'combined-reference-with-warning',
            },
          },
          {
            sourceItem: {
              evidenceId: 'E-011',
              title: 'LINEスクショ2',
              groupKey: 'line-thread-1',
              sha256: '2'.repeat(64),
              lastVerifiedAtIso: '2026-04-01T09:00:00.000Z',
              processingSummary: '参考結合',
              basisLawIds: [],
              hasUnredactedImage: false,
            },
            fileBytes: pngBytes,
            fileName: 'line2.png',
            mimeType: 'image/png',
            pageCount: 1,
            isPasswordProtectedPdf: false,
            recipe: {
              redactions: [],
              highlights: [],
              stripExifOnExport: true,
              layoutMode: 'combined-reference-with-warning',
            },
          },
        ],
      },
    });

    // Act
    const res = await fixture.orchestrator.exportSubmissionPdf({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'real-name',
      copyKind: 'original-sei',
    });

    // Assert
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(fixture.pdfInspect.stitchImagesWithLayout).toHaveBeenCalledTimes(1);
    const stitchInput = vi.mocked(fixture.pdfInspect.stitchImagesWithLayout).mock.calls[0]?.[0];
    expect(stitchInput?.items).toHaveLength(2);
    expect(res.value.warnings.some((w) => w.includes('参考結合') || w.includes('結合'))).toBe(true);
    expect(new Set(res.value.warnings).size).toBe(res.value.warnings.length);
  });

  it('[Confirmation] Wave6 O06-C08: createScopedShare (all-safe) は黒塗り付画像/PDFを事前焼込変換・変換後SHA-256整合・非許可音声スキップし、認証済ペイロードへ permission と attachments を格納する', async () => {
    // Arrange
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const audioBytes = new Uint8Array([0x49, 0x44, 0x33, 0x03]);
    const fixture = createFixture({
      mode: 'mode-c2-owner-firebase',
      datasetOverrides: {
        exhibits: [
          {
            sourceItem: {
              evidenceId: 'E-001',
              title: '黒塗り付画像',
              groupKey: 'g1',
              sha256: '1'.repeat(64),
              lastVerifiedAtIso: '2026-04-01T09:00:00.000Z',
              processingSummary: '黒塗りあり',
              basisLawIds: [],
              hasUnredactedImage: false,
            },
            fileBytes: pngBytes,
            fileName: 'img.jpg',
            mimeType: 'image/jpeg',
            pageCount: 1,
            isPasswordProtectedPdf: false,
            recipe: {
              redactions: [
                {
                  id: 'r1',
                  pageNumber: 1,
                  x: 0.1,
                  y: 0.1,
                  width: 0.2,
                  height: 0.1,
                  reason: '個人情報',
                },
              ],
              highlights: [],
              stripExifOnExport: true,
              layoutMode: 'original',
            },
          },
          {
            sourceItem: {
              evidenceId: 'E-002',
              title: '黒塗り付PDF',
              groupKey: 'g2',
              sha256: '2'.repeat(64),
              lastVerifiedAtIso: '2026-04-01T09:00:00.000Z',
              processingSummary: '黒塗りPDF',
              basisLawIds: [],
              hasUnredactedImage: false,
            },
            fileBytes: pdfBytes,
            fileName: 'doc.pdf',
            mimeType: 'application/pdf',
            pageCount: 1,
            isPasswordProtectedPdf: false,
            recipe: {
              redactions: [
                {
                  id: 'r2',
                  pageNumber: 1,
                  x: 0.2,
                  y: 0.2,
                  width: 0.3,
                  height: 0.1,
                  reason: '口座番号',
                },
              ],
              highlights: [],
              stripExifOnExport: true,
              layoutMode: 'original',
            },
          },
          {
            sourceItem: {
              evidenceId: 'E-003',
              title: '通話録音',
              groupKey: 'g3',
              sha256: '3'.repeat(64),
              lastVerifiedAtIso: '2026-04-01T09:00:00.000Z',
              processingSummary: '原本',
              basisLawIds: [],
              hasUnredactedImage: false,
            },
            fileBytes: audioBytes,
            fileName: 'call.mp3',
            mimeType: 'audio/mpeg',
            pageCount: 1,
            isPasswordProtectedPdf: false,
            recipe: {
              redactions: [],
              highlights: [],
              stripExifOnExport: true,
              layoutMode: 'original',
            },
          },
        ],
      },
    });
    const convertedHash = 'f'.repeat(64);
    vi.mocked(fixture.cryptoWorker.computeDualHashAsync).mockResolvedValue({
      ok: true,
      value: { sha256: convertedHash, sha512: 'e'.repeat(128) },
    });

    // Act
    const res = await fixture.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: '弁護士共有',
      mode: 'firestore-link',
      permission: 'view-only',
      maxViews: 5,
      expiresInDays: 7,
      position: 'plaintiff',
      displayMode: 'real-name',
      attachmentSelection: { mode: 'all-safe' },
    });

    // Assert
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(fixture.pdfInspect.rasterizePageWithRedactions).toHaveBeenCalled();
    expect(fixture.courtPdfExport.generateMintsExhibitPdf).toHaveBeenCalled();
    expect(fixture.cryptoWorker.computeDualHashAsync).toHaveBeenCalled();
    const encryptedBytes = vi.mocked(fixture.cryptoWorker.encryptBytesAsync).mock.calls[0]?.[0];
    const innerPayload = JSON.parse(new TextDecoder().decode(encryptedBytes)) as {
      permission?: string;
      attachments?: Array<{
        evidenceId: string;
        mimeType: string;
        sha256: string;
        redactedForShare: boolean;
      }>;
    };
    expect(innerPayload.permission).toBe('view-only');
    expect(innerPayload.attachments?.map((a) => a.evidenceId)).toEqual(['E-001', 'E-002']);
    expect(innerPayload.attachments?.[0]?.mimeType).toBe('image/png');
    expect(innerPayload.attachments?.[0]?.redactedForShare).toBe(true);
    expect(innerPayload.attachments?.[0]?.sha256).toBe(convertedHash);
    expect(innerPayload.attachments?.[1]?.mimeType).toBe('application/pdf');
    expect(innerPayload.attachments?.[1]?.redactedForShare).toBe(true);
    expect(innerPayload.attachments?.[1]?.sha256).toBe(convertedHash);
  });

  it('[Confirmation] Wave6 O06-C09: createScopedShare は selected / none の添付選択に従い、offline-html は 15MiB 上限まで受理する', async () => {
    // Arrange
    const largeImageBytes = new Uint8Array(400_000); // > 350 KiB Firestore cap, < 15 MiB offline cap
    const fixture = createFixture({
      mode: 'mode-a-local',
      datasetOverrides: {
        exhibits: [
          {
            sourceItem: {
              evidenceId: 'E-001',
              title: '大画像原本',
              groupKey: 'g1',
              sha256: '1'.repeat(64),
              lastVerifiedAtIso: '2026-04-01T09:00:00.000Z',
              processingSummary: '原本',
              basisLawIds: [],
              hasUnredactedImage: false,
            },
            fileBytes: largeImageBytes,
            fileName: 'big.png',
            mimeType: 'image/png',
            pageCount: 1,
            isPasswordProtectedPdf: false,
            recipe: {
              redactions: [],
              highlights: [],
              stripExifOnExport: true,
              layoutMode: 'original',
            },
          },
        ],
      },
    });

    // Act
    const selectedRes = await fixture.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: 'オフライン共有',
      mode: 'offline-html',
      permission: 'download-allowed',
      maxViews: 5,
      expiresInDays: 7,
      position: 'neutral',
      displayMode: 'real-name',
      attachmentSelection: { mode: 'selected', evidenceIds: ['E-001'] },
    });
    const noneRes = await fixture.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: '添付なし共有',
      mode: 'offline-html',
      permission: 'view-only',
      maxViews: 5,
      expiresInDays: 7,
      position: 'neutral',
      displayMode: 'real-name',
      attachmentSelection: { mode: 'none' },
    });

    // Assert
    expect(selectedRes.ok && noneRes.ok).toBe(true);
    const firstPayload = JSON.parse(
      new TextDecoder().decode(
        vi.mocked(fixture.cryptoWorker.encryptBytesAsync).mock.calls[0]?.[0],
      ),
    ) as { attachments?: Array<{ evidenceId: string }> };
    const secondPayload = JSON.parse(
      new TextDecoder().decode(
        vi.mocked(fixture.cryptoWorker.encryptBytesAsync).mock.calls[1]?.[0],
      ),
    ) as { attachments?: Array<{ evidenceId: string }> };
    expect(firstPayload.attachments?.map((a) => a.evidenceId)).toEqual(['E-001']);
    expect(secondPayload.attachments).toEqual([]);
  });

  it('[Falsification #1/#4/#9] Wave6 O06-F05: createScopedShare (selected) の空配列・重複ID・未存在IDは暗号化0回で拒否する', async () => {
    // Arrange
    const fixture = createFixture({ mode: 'mode-c2-owner-firebase' });
    const baseInput = {
      caseId: 'case-1',
      title: '共有',
      mode: 'firestore-link' as const,
      permission: 'view-only' as const,
      maxViews: 5,
      expiresInDays: 7,
      position: 'neutral' as const,
      displayMode: 'real-name' as const,
    };

    // Act
    const emptySelected = await fixture.orchestrator.createScopedShare({
      ...baseInput,
      attachmentSelection: { mode: 'selected', evidenceIds: [] },
    });
    const dupSelected = await fixture.orchestrator.createScopedShare({
      ...baseInput,
      attachmentSelection: { mode: 'selected', evidenceIds: ['E-001', 'E-001'] },
    });
    const missingSelected = await fixture.orchestrator.createScopedShare({
      ...baseInput,
      attachmentSelection: { mode: 'selected', evidenceIds: ['E-999'] },
    });

    // Assert
    expect(emptySelected.ok).toBe(false);
    if (!emptySelected.ok) expect(emptySelected.error.code).toBe('INVALID_INPUT');
    expect(dupSelected.ok).toBe(false);
    if (!dupSelected.ok) expect(dupSelected.error.code).toBe('DUPLICATE_ENTITY');
    expect(missingSelected.ok).toBe(false);
    if (!missingSelected.ok) expect(missingSelected.error.code).toBe('NOT_FOUND');
    expect(fixture.cryptoWorker.encryptBytesAsync).toHaveBeenCalledTimes(0);
    expect(fixture.firebaseGateway.createScopedShare).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #2/#10/#11] Wave6 O06-F06: firestore-link で添付合計が 358,400バイトを1バイト超過した場合は SIZE_LIMIT_EXCEEDED で暗号化・送信0回拒否する', async () => {
    // Arrange
    const fixture = createFixture({
      mode: 'mode-c2-owner-firebase',
      datasetOverrides: {
        exhibits: [
          {
            sourceItem: {
              evidenceId: 'E-001',
              title: '上限超過画像',
              groupKey: 'g1',
              sha256: '1'.repeat(64),
              lastVerifiedAtIso: '2026-04-01T09:00:00.000Z',
              processingSummary: '原本',
              basisLawIds: [],
              hasUnredactedImage: false,
            },
            fileBytes: new Uint8Array(358_401),
            fileName: 'over.png',
            mimeType: 'image/png',
            pageCount: 1,
            isPasswordProtectedPdf: false,
            recipe: {
              redactions: [],
              highlights: [],
              stripExifOnExport: true,
              layoutMode: 'original',
            },
          },
        ],
      },
    });

    // Act
    const res = await fixture.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: '上限超過共有',
      mode: 'firestore-link',
      permission: 'view-only',
      maxViews: 5,
      expiresInDays: 7,
      position: 'neutral',
      displayMode: 'real-name',
      attachmentSelection: { mode: 'all-safe' },
    });

    // Assert
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('SIZE_LIMIT_EXCEEDED');
    expect(fixture.cryptoWorker.encryptBytesAsync).toHaveBeenCalledTimes(0);
    expect(fixture.firebaseGateway.createScopedShare).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #6/#7/#11] Wave6 O06-F07: 共有黒塗り変換失敗およびスクショ参考結合失敗時は生原本へフォールバックせず即中断する', async () => {
    // Arrange
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fixture = createFixture({
      mode: 'mode-c2-owner-firebase',
      datasetOverrides: {
        exhibits: [
          {
            sourceItem: {
              evidenceId: 'E-001',
              title: '黒塗り付スクショ',
              groupKey: 'line-g',
              sha256: '1'.repeat(64),
              lastVerifiedAtIso: '2026-04-01T09:00:00.000Z',
              processingSummary: '黒塗りあり',
              basisLawIds: [],
              hasUnredactedImage: false,
            },
            fileBytes: pngBytes,
            fileName: 'line.png',
            mimeType: 'image/png',
            pageCount: 1,
            isPasswordProtectedPdf: false,
            recipe: {
              redactions: [
                {
                  id: 'r1',
                  pageNumber: 1,
                  x: 0.1,
                  y: 0.1,
                  width: 0.2,
                  height: 0.1,
                  reason: '個人情報',
                },
              ],
              highlights: [],
              stripExifOnExport: true,
              layoutMode: 'combined-reference-with-warning',
            },
          },
        ],
      },
    });
    vi.mocked(fixture.pdfInspect.rasterizePageWithRedactions).mockResolvedValueOnce({
      ok: false,
      error: { code: 'EXTERNAL_IO_ERROR', message: 'redaction rasterize failed' },
    });
    vi.mocked(fixture.pdfInspect.stitchImagesWithLayout).mockResolvedValueOnce({
      ok: false,
      error: { code: 'EXTERNAL_IO_ERROR', message: 'stitch failed' },
    });

    // Act
    const shareRes = await fixture.orchestrator.createScopedShare({
      caseId: 'case-1',
      title: '黒塗り失敗テスト',
      mode: 'firestore-link',
      permission: 'view-only',
      maxViews: 5,
      expiresInDays: 7,
      position: 'neutral',
      displayMode: 'real-name',
      attachmentSelection: { mode: 'all-safe' },
    });
    const pdfRes = await fixture.orchestrator.exportSubmissionPdf({
      caseId: 'case-1',
      position: 'plaintiff',
      displayMode: 'real-name',
      copyKind: 'original-sei',
    });

    // Assert
    expect(shareRes.ok).toBe(false);
    if (!shareRes.ok) expect(shareRes.error.code).toBe('EXTERNAL_IO_ERROR');
    expect(fixture.cryptoWorker.encryptBytesAsync).toHaveBeenCalledTimes(0);
    expect(fixture.firebaseGateway.createScopedShare).toHaveBeenCalledTimes(0);

    expect(pdfRes.ok).toBe(false);
    if (!pdfRes.ok) expect(pdfRes.error.code).toBe('EXTERNAL_IO_ERROR');
    expect(fixture.courtPdfExport.generateSubmissionPdf).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] O06-C06: exportECertifiedMailDocx が実名/仮名両モードで D-24 検証→B-15 .docx 生成→O-05 進捗管理し、仮名モードで実名ゼロリークを保証する', async () => {
    const generateDocxSpy = vi.fn(async ({ plan, fileNameBase }) => {
      const zip = new JSZip();
      zip.file('[Content_Types].xml', '<Types/>');
      zip.file('word/document.xml', `<document>${plan.paragraphs.join('\n')}</document>`);
      const bytes = await zip.generateAsync({ type: 'uint8array' });
      return {
        ok: true as const,
        value: {
          fileName: `${fileNameBase ?? 'e-certified-mail'}.docx`,
          docxBytes: bytes,
          mimeType:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document' as const,
          estimatedPages: plan.estimatedPages,
        },
      };
    });
    const fixture = createFixture({
      eCertifiedMailDocxExport: { generateDocx: generateDocxSpy },
    });
    const defaults = certifiedMailFormatter.getDefaultECertifiedMailSettings();
    const draft = {
      ...defaults,
      title: '山田太郎 殿 支払請求書',
      documentDateText: '令和8年5月1日',
      sender: { name: '佐藤花子', address: '東京都港区1-1-1' },
      recipient: { name: '山田太郎', address: '大阪府大阪市北区1-1-1' },
      bodyText: '山田太郎に対し金50万円の支払いを求めます。',
    };

    const realRes = await fixture.orchestrator.exportECertifiedMailDocx({
      caseId: 'case-1',
      draft,
      displayMode: 'real-name',
      fileNameBase: 'notice-real',
    });
    const pseudoRes = await fixture.orchestrator.exportECertifiedMailDocx({
      caseId: 'case-1',
      draft,
      displayMode: 'pseudonym',
      fileNameBase: 'notice-pseudo',
    });

    expect(realRes.ok && pseudoRes.ok).toBe(true);
    expect(generateDocxSpy).toHaveBeenCalledTimes(2);
    expect(fixture.uiFeedback.runTrackedTask).toHaveBeenCalled();

    if (realRes.ok) {
      expect(realRes.value.docx.fileName).toBe('notice-real.docx');
      const realZip = await JSZip.loadAsync(realRes.value.docx.docxBytes);
      const realXml = (await realZip.file('word/document.xml')?.async('string')) ?? '';
      expect(realXml).toContain('山田太郎');
    }
    if (pseudoRes.ok) {
      const pseudoZip = await JSZip.loadAsync(pseudoRes.value.docx.docxBytes);
      const pseudoXml = (await pseudoZip.file('word/document.xml')?.async('string')) ?? '';
      expect(pseudoXml).not.toContain('山田太郎');
      expect(pseudoXml).toContain('甲氏');
    }
  });

  it('[Falsification] O06-F05: exportECertifiedMailDocx は非準拠計画で B-15 未呼出 INVARIANT_VIOLATION、金庫ロックで AUTHORIZATION_DENIED、不正入力で INVALID_INPUT を返す', async () => {
    const generateDocxSpy = vi.fn();
    const fixture = createFixture({
      eCertifiedMailDocxExport: { generateDocx: generateDocxSpy },
    });
    const lockedFixture = createFixture({
      vaultUnlocked: false,
      eCertifiedMailDocxExport: { generateDocx: generateDocxSpy },
    });
    const defaults = certifiedMailFormatter.getDefaultECertifiedMailSettings();

    const nonCompliant = await fixture.orchestrator.exportECertifiedMailDocx({
      caseId: 'case-1',
      draft: {
        ...defaults,
        marginsMm: { ...defaults.marginsMm, topMm: 10 }, // stamp < 70 & normal < 15
        title: '催告書',
        sender: { name: 'A', address: '東京' },
        recipient: { name: 'B', address: '大阪' },
        bodyText: '請求します。',
      },
      displayMode: 'real-name',
    });
    const lockedRes = await lockedFixture.orchestrator.exportECertifiedMailDocx({
      caseId: 'case-1',
      draft: {
        ...defaults,
        title: '催告書',
        sender: { name: 'A', address: '東京' },
        recipient: { name: 'B', address: '大阪' },
        bodyText: '請求します。',
      },
      displayMode: 'real-name',
    });
    const badDisplayMode = await fixture.orchestrator.exportECertifiedMailDocx({
      caseId: 'case-1',
      draft: {
        ...defaults,
        title: '催告書',
        sender: { name: 'A', address: '東京' },
        recipient: { name: 'B', address: '大阪' },
        bodyText: '請求します。',
      },
      displayMode: 'invalid-mode' as unknown as 'real-name',
    });
    const missingAdapterFixture = createFixture();
    const noAdapterRes = await missingAdapterFixture.orchestrator.exportECertifiedMailDocx({
      caseId: 'case-1',
      draft: {
        ...defaults,
        title: '催告書',
        sender: { name: 'A', address: '東京' },
        recipient: { name: 'B', address: '大阪' },
        bodyText: '請求します。',
      },
      displayMode: 'real-name',
    });

    const malformedDraftNull = await fixture.orchestrator.exportECertifiedMailDocx({
      caseId: 'case-1',
      draft: null as unknown as typeof defaults & {
        title: string;
        sender: { name: string; address: string };
        recipient: { name: string; address: string };
        bodyText: string;
      },
      displayMode: 'real-name',
    });
    const malformedDraftSender = await fixture.orchestrator.exportECertifiedMailDocx({
      caseId: 'case-1',
      draft: {
        ...defaults,
        title: '催告書',
        sender: null as unknown as { name: string; address: string },
        recipient: { name: 'B', address: '大阪' },
        bodyText: '請求します。',
      },
      displayMode: 'pseudonym',
    });

    expect(nonCompliant.ok).toBe(false);
    if (!nonCompliant.ok) {
      expect(nonCompliant.error.code).toBe('INVARIANT_VIOLATION');
      expect(nonCompliant.error.details).toMatchObject({
        issues: expect.any(Array),
        estimatedPages: expect.any(Number),
      });
    }
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');
    expect(badDisplayMode.ok).toBe(false);
    if (!badDisplayMode.ok) expect(badDisplayMode.error.code).toBe('INVALID_INPUT');
    expect(noAdapterRes.ok).toBe(false);
    if (!noAdapterRes.ok) expect(noAdapterRes.error.code).toBe('INVARIANT_VIOLATION');
    expect(malformedDraftNull.ok).toBe(false);
    if (!malformedDraftNull.ok) expect(malformedDraftNull.error.code).toBe('INVALID_INPUT');
    expect(malformedDraftSender.ok).toBe(false);
    if (!malformedDraftSender.ok) expect(malformedDraftSender.error.code).toBe('INVALID_INPUT');
    expect(generateDocxSpy).toHaveBeenCalledTimes(0);
  });
});
