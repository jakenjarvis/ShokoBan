/**
 * ライブオーケストレータ構成ルート実装: VaultOrchestratorRuntime
 * 参照契約: src/store/runtime/vaultOrchestratorRuntime.contract.ts
 * 参照文書: docs/ARCHITECTURE_LAYERS.md §2, docs/interfaces/A01-client-bootstrap-error-boundary.md
 * 所属抽象層: orchestrator (store-runtime)
 *
 * 全7正規オーケストレータ（O-01〜O-07）・正規境界アダプタ（B-01〜B-14）・純粋ドメイン部品（D-01〜D-34）を
 * 単一の依存性注入コンポジションルートとしてライブ接続する。
 */
import { createB08ByoAiClient } from '../../adapters/ai/b08ByoAiClient';
import { createB01CryptoWorkerClient } from '../../adapters/crypto/b01CryptoWorkerClient';
import { createB07EgovLawApiClient } from '../../adapters/egov/b07EgovLawApiClient';
import { createB13OfficePreviewAdapter } from '../../adapters/export/b13OfficePreviewAdapter';
import { b14OfflineShareHtmlBuilder } from '../../adapters/export/b14OfflineShareHtmlBuilder';
import { courtPdfExportAdapter } from '../../adapters/export/courtPdfExportAdapter';
import { eCertifiedMailDocxAdapter } from '../../adapters/export/eCertifiedMailDocxAdapter';
import { mintsZipExportAdapter } from '../../adapters/export/mintsZipExportAdapter';
import { paymentExcelExportAdapter } from '../../adapters/export/paymentExcelExportAdapter';
import { createBrowserFirebaseSdkPort } from '../../adapters/firebase/browserFirebaseSdkPort';
import { createFirebaseVaultGateway } from '../../adapters/firebase/firebaseVaultGateway';
import { defaultBrowserOcrAndPdfInspectAdapter } from '../../adapters/media/browserOcrAndPdfInspectAdapter';
import { defaultB02IndexedDbVaultStore } from '../../adapters/storage/b02IndexedDbVaultStore';
import { createB03GoogleDriveClient } from '../../adapters/storage/b03GoogleDriveClient';
import { createB04DropboxClient } from '../../adapters/storage/b04DropboxClient';
import { createB05R2SigV4Client } from '../../adapters/storage/b05R2SigV4Client';
import { vaultBackupSerializer } from '../../domain/backup/vaultBackupSerializer';
import { multiChatDiffEngine } from '../../domain/chat/multiChatDiffEngine';
import type { ClockPort, CsprngPort, OperationMode } from '../../domain/common/contracts';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import { keyHierarchyEngine } from '../../domain/crypto/keyHierarchyEngine';
import type { UnlockedKeyRing } from '../../domain/crypto/keyHierarchyEngine.contract';
import { documentRevisionEngine } from '../../domain/document/documentRevisionEngine';
import { markdownCanvasDiffEngine } from '../../domain/document/markdownCanvasDiffEngine';
import { evidenceIntegrityEngine } from '../../domain/evidence/evidenceIntegrityEngine';
import { redactionRecipeEngine } from '../../domain/evidence/redactionRecipeEngine';
import { contractPaymentLedgerEngine } from '../../domain/finance/contractPaymentLedgerEngine';
import { statutoryClaimCalculator } from '../../domain/finance/statutoryClaimCalculator';
import { factEvidenceGraphEngine } from '../../domain/graph/factEvidenceGraphEngine';
import { orgAndRelationChartEngine } from '../../domain/graph/orgAndRelationChartEngine';
import { unifiedIdAndBacklinkEngine } from '../../domain/identity/unifiedIdAndBacklinkEngine';
import { disputeProcedureGuideEngine } from '../../domain/legal/disputeProcedureGuideEngine';
import { egovLawParser } from '../../domain/legal/egovLawParser';
import { crossCaseMigrationPlanner } from '../../domain/migration/crossCaseMigrationPlanner';
import { certifiedMailFormatter } from '../../domain/output/certifiedMailFormatter';
import { exhibitNumberingAndBriefEngine } from '../../domain/output/exhibitNumberingAndBriefEngine';
import { mintsSubmissionPlanner } from '../../domain/output/mintsSubmissionPlanner';
import { liveLeakGuardPolicy } from '../../domain/privacy/liveLeakGuardPolicy';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import { vaultSearchIndexEngine } from '../../domain/search/vaultSearchIndexEngine';
import { relayUrlSecurityPolicy } from '../../domain/security/relayUrlSecurityPolicy';
import { scopedSharePolicyEngine } from '../../domain/share/scopedSharePolicyEngine';
import { multiCloudStorageRouter } from '../../domain/sync/multiCloudStorageRouter';
import { syncConflictResolver } from '../../domain/sync/syncConflictResolver';
import { immutableAuditTrailEngine } from '../../domain/timeline/immutableAuditTrailEngine';
import { legalDeadlineEngine } from '../../domain/timeline/legalDeadlineEngine';
import { multiScaleTimelineEngine } from '../../domain/timeline/multiScaleTimelineEngine';
import { createAiAndLegalGuidanceOrchestrator } from '../../orchestrators/aiAndLegalGuidanceOrchestrator';
import type { AiAndLegalContextPort } from '../../orchestrators/aiAndLegalGuidanceOrchestrator.contract';
import { createCaseAnalysisAndLedgerOrchestrator } from '../../orchestrators/caseAnalysisAndLedgerOrchestrator';
import type { CaseAnalysisContextPort } from '../../orchestrators/caseAnalysisAndLedgerOrchestrator.contract';
import { createCaseWorkspaceOrchestrator } from '../../orchestrators/caseWorkspaceOrchestrator';
import type { CaseWorkspaceSessionPort } from '../../orchestrators/caseWorkspaceOrchestrator.contract';
import { createSubmissionAndShareOrchestrator } from '../../orchestrators/submissionAndShareOrchestrator';
import type { SubmissionAndShareContextPort } from '../../orchestrators/submissionAndShareOrchestrator.contract';
import { createSyncAndPreservationOrchestrator } from '../../orchestrators/syncAndPreservationOrchestrator';
import type { SyncAndPreservationContextPort } from '../../orchestrators/syncAndPreservationOrchestrator.contract';
import { createVaultSessionOrchestrator } from '../../orchestrators/vaultSessionOrchestrator';
import { createWorkspaceUiFeedbackOrchestrator } from '../../orchestrators/workspaceUiFeedbackOrchestrator';
import type {
  VaultOrchestratorBundle,
  VaultOrchestratorContextPorts,
  VaultOrchestratorRuntimeFactory,
  VaultOrchestratorRuntimePorts,
} from './vaultOrchestratorRuntime.contract';

function createDefaultClock(): ClockPort {
  return {
    nowEpochMs: () => Date.now(),
    nowIso: () => new Date().toISOString(),
  };
}

function createDefaultCsprng(): CsprngPort {
  return {
    randomBytes(length: number): Uint8Array {
      const bytes = new Uint8Array(length);
      globalThis.crypto.getRandomValues(bytes);
      return bytes;
    },
  };
}

function createSafeDefaultContextPorts(
  initialMode: OperationMode,
  getActiveKeyRing: () => UnlockedKeyRing | null,
  getSessionState: () => { readonly status: string; readonly tenantUid: string | null },
): VaultOrchestratorContextPorts {
  const defaultWorkspace: CaseWorkspaceSessionPort = {
    isUnlocked: () => getSessionState().status === 'unlocked',
    getTenantUid: () => getSessionState().tenantUid,
    getUnlockedKeyRing: () => getActiveKeyRing(),
    isConfirmationApproved: () => false,
    getMergedPseudonymRules: () => [],
    getCaseReferenceSnapshots: () => [],
  };

  const defaultSync: SyncAndPreservationContextPort = {
    getOperationMode: () => initialMode,
    getTenantUid: () => getSessionState().tenantUid,
    isOnline: () => true,
    isConfirmationApproved: () => false,
    getCaseEvidenceIntegrityRecords: () => [],
    loadOriginalEvidenceBytes: async () => ({
      ok: false,
      error: { code: 'NOT_FOUND', message: '原本証拠バイト列プロバイダが未接続です。' },
    }),
    listReferencedBlobIds: () => [],
  };

  const defaultAiLegal: AiAndLegalContextPort = {
    isVaultUnlocked: () => getSessionState().status === 'unlocked',
    getCaseSnapshot: () => null,
    getAiProfile: () => null,
    isExternalAiSendApproved: () => false,
    isOnline: () => true,
  };

  const defaultSubmissionShare: SubmissionAndShareContextPort = {
    isVaultUnlocked: () => getSessionState().status === 'unlocked',
    getOperationMode: () => initialMode,
    getTenantUid: () => getSessionState().tenantUid,
    getAppBaseUrl: () => 'https://shokoban.local',
    isConfirmationApproved: () => false,
    getCaseDataset: () => null,
  };

  const defaultAnalysisLedger: CaseAnalysisContextPort = {
    isVaultUnlocked: () => getSessionState().status === 'unlocked',
    getTenantUid: () => getSessionState().tenantUid,
    getUnlockedKeyRing: () => getActiveKeyRing(),
    getCaseSnapshot: () => null,
    updateCaseSnapshot: () => {
      // Safe no-op until a reactive React slice binds a live state port
    },
  };

  return {
    workspace: defaultWorkspace,
    sync: defaultSync,
    aiLegal: defaultAiLegal,
    submissionShare: defaultSubmissionShare,
    analysisLedger: defaultAnalysisLedger,
  };
}

export const createVaultOrchestratorRuntime: VaultOrchestratorRuntimeFactory = (
  ports: VaultOrchestratorRuntimePorts = {},
): VaultOrchestratorBundle => {
  const clock = ports.clock ?? createDefaultClock();
  const csprng = ports.csprng ?? createDefaultCsprng();
  const initialMode: OperationMode = ports.initialMode ?? 'mode-a-local';

  // Firebase Gateway resolution precedence:
  // 1. ports.firebaseGateway > 2. ports.firebaseSdk > 3. createBrowserFirebaseSdkPort()
  const b06Firebase =
    ports.firebaseGateway ??
    createFirebaseVaultGateway({
      sdk: ports.firebaseSdk ?? createBrowserFirebaseSdkPort(),
      clock,
    });

  const cryptoWorker = ports.cryptoWorker ?? createB01CryptoWorkerClient();
  const indexedDbStore = ports.idbStore ?? defaultB02IndexedDbVaultStore;
  const googleDriveClient = ports.driveClient ?? createB03GoogleDriveClient();
  const dropboxClient = ports.dropboxClient ?? createB04DropboxClient();
  const r2Client = ports.r2Client ?? createB05R2SigV4Client();
  const egovApiClient = ports.egovClient ?? createB07EgovLawApiClient();
  const byoAiClient = ports.aiClient ?? createB08ByoAiClient();
  const pdfInspect = ports.ocrAdapter ?? defaultBrowserOcrAndPdfInspectAdapter;
  const courtPdfExport = ports.pdfAdapter ?? courtPdfExportAdapter;
  const paymentExcelExport = ports.excelAdapter ?? paymentExcelExportAdapter;
  const mintsZipExport = ports.zipAdapter ?? mintsZipExportAdapter;
  const officePreview = ports.officeAdapter ?? createB13OfficePreviewAdapter();
  const offlineShareHtmlBuilder = ports.offlineShareBuilder ?? b14OfflineShareHtmlBuilder;

  // O-05: UI Feedback & Live Leak Guard
  const o05UiFeedback = createWorkspaceUiFeedbackOrchestrator({
    liveLeakGuardPolicy,
    vaultConfigPolicy,
    initialFontSize: ports.initialFontSize,
  });

  let activeKeyRing: UnlockedKeyRing | null = null;

  // O-01: Vault Session & E2EE Lifecycle
  const o01Session = createVaultSessionOrchestrator({
    keyHierarchy: keyHierarchyEngine,
    vaultConfigPolicy,
    cryptoWorker,
    indexedDbStore,
    firebaseGateway: b06Firebase,
    uiFeedback: o05UiFeedback,
    clock,
    csprng,
    initialOperationMode: initialMode,
    initialAutoLockMinutes: ports.initialAutoLockMinutes,
    onKeyRingChanged: (nextKeyRing) => {
      activeKeyRing = nextKeyRing;
    },
  });

  const defaults = createSafeDefaultContextPorts(
    initialMode,
    () => activeKeyRing,
    () => {
      const state = o01Session.getState();
      return {
        status: state.status,
        tenantUid: 'tenantUid' in state ? state.tenantUid : null,
      };
    },
  );

  // Live mutable context delegates (enables bindContextPorts without recreating orchestrators)
  const liveContexts: {
    workspace: CaseWorkspaceSessionPort;
    sync: SyncAndPreservationContextPort;
    aiLegal: AiAndLegalContextPort;
    submissionShare: SubmissionAndShareContextPort;
    analysisLedger: CaseAnalysisContextPort;
  } = {
    workspace: ports.contextPorts?.workspace ?? defaults.workspace,
    sync: ports.contextPorts?.sync ?? defaults.sync,
    aiLegal: ports.contextPorts?.aiLegal ?? defaults.aiLegal,
    submissionShare: ports.contextPorts?.submissionShare ?? defaults.submissionShare,
    analysisLedger: ports.contextPorts?.analysisLedger ?? defaults.analysisLedger,
  };

  const workspaceProxy: CaseWorkspaceSessionPort = {
    isUnlocked: () => liveContexts.workspace.isUnlocked(),
    getTenantUid: () => liveContexts.workspace.getTenantUid(),
    getUnlockedKeyRing: () => liveContexts.workspace.getUnlockedKeyRing(),
    isConfirmationApproved: (action) => liveContexts.workspace.isConfirmationApproved(action),
    getMergedPseudonymRules: (caseId) => liveContexts.workspace.getMergedPseudonymRules(caseId),
    getCaseReferenceSnapshots: () => liveContexts.workspace.getCaseReferenceSnapshots(),
    getGlobalTemplates: () => liveContexts.workspace.getGlobalTemplates?.() ?? [],
    saveGlobalTemplate: (template) =>
      liveContexts.workspace.saveGlobalTemplate
        ? liveContexts.workspace.saveGlobalTemplate(template)
        : Promise.resolve({ ok: true, value: undefined }),
    getGlobalPseudonymRules: () => liveContexts.workspace.getGlobalPseudonymRules?.() ?? [],
    getCasePseudonymRules: (caseId) => liveContexts.workspace.getCasePseudonymRules?.(caseId) ?? [],
    savePseudonymRuleMigration: (caseId, nextGlobal, nextCase) =>
      liveContexts.workspace.savePseudonymRuleMigration
        ? liveContexts.workspace.savePseudonymRuleMigration(caseId, nextGlobal, nextCase)
        : Promise.resolve({ ok: true, value: undefined }),
    listCaseTrashableEntities: (caseId) =>
      liveContexts.workspace.listCaseTrashableEntities?.(caseId) ?? [],
    applyEntityTrashAction: (input) =>
      liveContexts.workspace.applyEntityTrashAction
        ? liveContexts.workspace.applyEntityTrashAction(input)
        : Promise.resolve({ ok: true, value: undefined }),
    deleteEncryptedChunk: (input) =>
      liveContexts.workspace.deleteEncryptedChunk
        ? liveContexts.workspace.deleteEncryptedChunk(input)
        : Promise.resolve({ ok: true, value: undefined }),
  };

  const syncProxy: SyncAndPreservationContextPort = {
    getOperationMode: () => liveContexts.sync.getOperationMode(),
    getTenantUid: () => liveContexts.sync.getTenantUid(),
    isOnline: () => liveContexts.sync.isOnline?.() ?? true,
    isConfirmationApproved: (action) => liveContexts.sync.isConfirmationApproved(action),
    getCaseEvidenceIntegrityRecords: (caseId) =>
      liveContexts.sync.getCaseEvidenceIntegrityRecords(caseId),
    loadOriginalEvidenceBytes: (evidenceId, caseId) =>
      liveContexts.sync.loadOriginalEvidenceBytes(evidenceId, caseId),
    listReferencedBlobIds: () => liveContexts.sync.listReferencedBlobIds(),
    getCasePreferredProvider: (caseId) => liveContexts.sync.getCasePreferredProvider?.(caseId),
    listRemoteChunks: () =>
      liveContexts.sync.listRemoteChunks
        ? liveContexts.sync.listRemoteChunks()
        : Promise.resolve({ ok: true, value: [] }),
    pushRemoteChunk: (input) =>
      liveContexts.sync.pushRemoteChunk
        ? liveContexts.sync.pushRemoteChunk(input)
        : Promise.resolve({
            ok: false,
            error: { code: 'EXTERNAL_IO_ERROR', message: 'リモート同期プッシュが未接続です。' },
          }),
    listProviderBlobs: (provider) =>
      liveContexts.sync.listProviderBlobs
        ? liveContexts.sync.listProviderBlobs(provider)
        : Promise.resolve({ ok: true, value: [] }),
    deleteProviderBlob: (provider, blobId) =>
      liveContexts.sync.deleteProviderBlob
        ? liveContexts.sync.deleteProviderBlob(provider, blobId)
        : Promise.resolve({ ok: true, value: undefined }),
    putProviderBlob: (provider, blobId, encryptedBytes) =>
      liveContexts.sync.putProviderBlob
        ? liveContexts.sync.putProviderBlob(provider, blobId, encryptedBytes)
        : Promise.resolve({ ok: true, value: undefined }),
    getProviderQuotas: () =>
      liveContexts.sync.getProviderQuotas
        ? liveContexts.sync.getProviderQuotas()
        : Promise.resolve({ ok: true, value: [] }),
    updateEvidenceLastVerifiedAt: (caseId, verifiedAtIso, passedIds) =>
      liveContexts.sync.updateEvidenceLastVerifiedAt
        ? liveContexts.sync.updateEvidenceLastVerifiedAt(caseId, verifiedAtIso, passedIds)
        : Promise.resolve({ ok: true, value: undefined }),
    exportAllEncryptedBlobs: () =>
      liveContexts.sync.exportAllEncryptedBlobs
        ? liveContexts.sync.exportAllEncryptedBlobs()
        : Promise.resolve({ ok: true, value: {} }),
    restoreEncryptedBlobs: (blobs) =>
      liveContexts.sync.restoreEncryptedBlobs
        ? liveContexts.sync.restoreEncryptedBlobs(blobs)
        : Promise.resolve({ ok: true, value: undefined }),
  };

  const aiLegalProxy: AiAndLegalContextPort = {
    isVaultUnlocked: () => liveContexts.aiLegal.isVaultUnlocked(),
    getCaseSnapshot: (caseId) => liveContexts.aiLegal.getCaseSnapshot(caseId),
    getAiProfile: (profileId) => liveContexts.aiLegal.getAiProfile(profileId),
    isExternalAiSendApproved: (profileId) =>
      liveContexts.aiLegal.isExternalAiSendApproved(profileId),
    isOnline: () => liveContexts.aiLegal.isOnline(),
  };

  const submissionShareProxy: SubmissionAndShareContextPort = {
    isVaultUnlocked: () => liveContexts.submissionShare.isVaultUnlocked(),
    getOperationMode: () => liveContexts.submissionShare.getOperationMode(),
    getTenantUid: () => liveContexts.submissionShare.getTenantUid(),
    getAppBaseUrl: () => liveContexts.submissionShare.getAppBaseUrl(),
    isConfirmationApproved: (action) => liveContexts.submissionShare.isConfirmationApproved(action),
    getCaseDataset: (caseId) => liveContexts.submissionShare.getCaseDataset(caseId),
  };

  const analysisLedgerProxy: CaseAnalysisContextPort = {
    isVaultUnlocked: () => liveContexts.analysisLedger.isVaultUnlocked(),
    getTenantUid: () => liveContexts.analysisLedger.getTenantUid(),
    getUnlockedKeyRing: () => liveContexts.analysisLedger.getUnlockedKeyRing(),
    getCaseSnapshot: (caseId) => liveContexts.analysisLedger.getCaseSnapshot(caseId),
    updateCaseSnapshot: (caseId, updated) =>
      liveContexts.analysisLedger.updateCaseSnapshot(caseId, updated),
  };

  // O-03: Sync, Multi-Cloud & Evidence Integrity Preservation
  const o03Sync = createSyncAndPreservationOrchestrator({
    dualHash: dualHashDigestEngine,
    evidenceIntegrity: evidenceIntegrityEngine,
    storageRouter: multiCloudStorageRouter,
    conflictResolver: syncConflictResolver,
    backupSerializer: vaultBackupSerializer,
    cryptoWorker,
    indexedDbStore,
    googleDriveClient,
    dropboxClient,
    r2Client,
    firebaseGateway: b06Firebase,
    uiFeedback: o05UiFeedback,
    context: syncProxy,
    clock,
  });

  // O-02: Case Workspace, Evidence, Redaction, Documents, Templates & Migration
  const o02Workspace = createCaseWorkspaceOrchestrator({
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
    syncOrchestrator: o03Sync,
    uiFeedback: o05UiFeedback,
    sessionPort: workspaceProxy,
    clock,
    csprng,
  });

  // O-04: BYO-AI, Canvas Diff & e-Gov Legal Guidance
  const o04AiLegal = createAiAndLegalGuidanceOrchestrator({
    canvasDiffEngine: markdownCanvasDiffEngine,
    pseudonymEngine: pseudonymMappingEngine,
    egovLawParser,
    disputeGuide: disputeProcedureGuideEngine,
    certifiedMailFormatter,
    relaySecurity: relayUrlSecurityPolicy,
    indexedDbStore,
    egovApiClient,
    byoAiClient,
    uiFeedback: o05UiFeedback,
    context: aiLegalProxy,
    clock,
  });

  // O-06: Court Submission Exports & Scoped Share
  const o06SubmissionShare = createSubmissionAndShareOrchestrator({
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
    firebaseGateway: b06Firebase,
    pdfInspect,
    courtPdfExport,
    paymentExcelExport,
    mintsZipExport,
    eCertifiedMailDocxExport: eCertifiedMailDocxAdapter,
    offlineShareHtmlBuilder,
    uiFeedback: o05UiFeedback,
    context: submissionShareProxy,
    clock,
    csprng,
  });

  // O-07: Timeline, Claims, Graph, Org Chart & Financial Ledger
  const o07AnalysisLedger = createCaseAnalysisAndLedgerOrchestrator({
    idAndBacklink: unifiedIdAndBacklinkEngine,
    ledgerEngine: contractPaymentLedgerEngine,
    claimCalculator: statutoryClaimCalculator,
    timelineEngine: multiScaleTimelineEngine,
    auditTrailEngine: immutableAuditTrailEngine,
    deadlineEngine: legalDeadlineEngine,
    factGraphEngine: factEvidenceGraphEngine,
    orgChartEngine: orgAndRelationChartEngine,
    cryptoWorker,
    syncOrchestrator: o03Sync,
    uiFeedback: o05UiFeedback,
    context: analysisLedgerProxy,
    clock,
  });

  return {
    o01Session,
    o02Workspace,
    o03Sync,
    o04AiLegal,
    o05UiFeedback,
    o06SubmissionShare,
    o07AnalysisLedger,
    b06Firebase,
    bindContextPorts(partial: Partial<VaultOrchestratorContextPorts>): void {
      if (partial.workspace) {
        liveContexts.workspace = partial.workspace;
      }
      if (partial.sync) {
        liveContexts.sync = partial.sync;
      }
      if (partial.aiLegal) {
        liveContexts.aiLegal = partial.aiLegal;
      }
      if (partial.submissionShare) {
        liveContexts.submissionShare = partial.submissionShare;
      }
      if (partial.analysisLedger) {
        liveContexts.analysisLedger = partial.analysisLedger;
      }
    },
    dispose(): void {
      let disposeErrors = 0;
      try {
        o01Session.lockVaultImmediately();
      } catch {
        disposeErrors += 1;
      }
      try {
        cryptoWorker.terminateWorker();
      } catch {
        disposeErrors += 1;
      }
      void disposeErrors;
    },
  };
};
