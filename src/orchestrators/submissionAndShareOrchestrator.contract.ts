/**
 * IF契約: O-06 SubmissionAndShareOrchestrator (Rev.2)
 * 参照IF定義書: docs/interfaces/O06-submission-and-share-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type { CryptoWorkerClient } from '../adapters/crypto/cryptoWorkerClient.contract';
import type { CourtPdfExportAdapter } from '../adapters/export/courtPdfExportAdapter.contract';
import type {
  ECertifiedMailDocxAdapter,
  ECertifiedMailDocxOutput,
} from '../adapters/export/eCertifiedMailDocxAdapter.contract';
import type {
  MintsZipBatchOutput,
  MintsZipExportAdapter,
} from '../adapters/export/mintsZipExportAdapter.contract';
import type { OfflineShareHtmlBuilder } from '../adapters/export/offlineShareHtmlBuilder.contract';
import type { PaymentExcelExportAdapter } from '../adapters/export/paymentExcelExportAdapter.contract';
import type { FirebaseVaultGateway } from '../adapters/firebase/firebaseVaultGateway.contract';
import type { BrowserOcrAndPdfInspectAdapter } from '../adapters/media/browserOcrAndPdfInspectAdapter.contract';
import type { IndexedDbVaultStore } from '../adapters/storage/indexedDbVaultStore.contract';
import type {
  ClockPort,
  CopyKind,
  CsprngPort,
  NameDisplayMode,
  OperationMode,
  OutputPosition,
  Result,
} from '../domain/common/contracts';
import type {
  NonDestructiveRecipe,
  RedactionRecipeEngine,
} from '../domain/evidence/redactionRecipeEngine.contract';
import type {
  ActualTransaction,
  ContractPaymentLedgerEngine,
  MnAllocation,
  ScheduledTransaction,
} from '../domain/finance/contractPaymentLedgerEngine.contract';
import type { StatutoryClaimCalculator } from '../domain/finance/statutoryClaimCalculator.contract';
import type {
  ActorNodeRecord,
  ActorRelationRecord,
  OrgAndRelationChartEngine,
} from '../domain/graph/orgAndRelationChartEngine.contract';
import type {
  CertifiedMailFormatOptions,
  CertifiedMailFormattedResult,
  CertifiedMailFormatter,
  ECertifiedMailDocumentPlan,
  ECertifiedMailDraftInput,
} from '../domain/output/certifiedMailFormatter.contract';
import type {
  ExhibitNumberingAndBriefEngine,
  ExhibitSourceItem,
} from '../domain/output/exhibitNumberingAndBriefEngine.contract';
import type {
  MintsCandidateFile,
  MintsSubmissionPlanner,
  MultiPartyCsvRow,
} from '../domain/output/mintsSubmissionPlanner.contract';
import type {
  PseudonymMappingEngine,
  PseudonymRule,
} from '../domain/privacy/pseudonymMappingEngine.contract';
import type {
  ScopedSharePolicyEngine,
  ShareDeliveryMode,
  SharePermissionMode,
} from '../domain/share/scopedSharePolicyEngine.contract';
import type { WorkspaceUiFeedbackOrchestrator } from './workspaceUiFeedbackOrchestrator.contract';

export type ScopedShareCreatedResult =
  | {
      readonly mode: 'firestore-link';
      readonly shareId: string;
      readonly shareUrlWithFragment: string;
      readonly oneTimeKeyWords: readonly string[];
    }
  | {
      readonly mode: 'offline-html';
      readonly shareId: string;
      readonly fileName: string;
      readonly offlineHtml: string;
      readonly oneTimeKeyWords: readonly string[];
    };

export type ShareAttachmentSelection =
  | { readonly mode: 'none' }
  | { readonly mode: 'all-safe' }
  | { readonly mode: 'selected'; readonly evidenceIds: readonly string[] };

export interface SubmissionEvidenceBundleItem {
  readonly sourceItem: ExhibitSourceItem;
  readonly fileBytes: Uint8Array;
  readonly fileName: string;
  readonly mimeType: string;
  readonly pageCount: number;
  readonly isPasswordProtectedPdf: boolean;
  readonly recipe: NonDestructiveRecipe;
  readonly ocrTextByPage?: Readonly<Record<number, string>>;
  readonly auditHistorySummary?: string;
}

export interface SubmissionCaseDataset {
  readonly caseId: string;
  readonly caseTitle: string;
  readonly exhibits: readonly SubmissionEvidenceBundleItem[];
  readonly documentsById: Readonly<
    Record<string, { readonly title: string; readonly text: string }>
  >;
  readonly scheduledTransactions: readonly ScheduledTransaction[];
  readonly actualTransactions: readonly ActualTransaction[];
  readonly allocations: readonly MnAllocation[];
  readonly annualInterestRateBps: number;
  readonly actors: readonly ActorNodeRecord[];
  readonly relations: readonly ActorRelationRecord[];
  readonly pseudonymRules: readonly PseudonymRule[];
  readonly mintsCandidates?: readonly MintsCandidateFile[];
  readonly courtName?: string;
  readonly postageHintYen?: number;
  readonly postageBreakdownNote?: string;
  readonly originalChecklistItems?: readonly string[];
  readonly multiPartyRows?: readonly MultiPartyCsvRow[];
}

export interface SubmissionAndShareContextPort {
  isVaultUnlocked(): boolean;
  getOperationMode(): OperationMode;
  getTenantUid(): string | null;
  getAppBaseUrl(): string;
  isConfirmationApproved(action: 'create-share' | 'real-name-export'): boolean;
  getCaseDataset(caseId: string): SubmissionCaseDataset | null;
}

export interface SubmissionAndShareOrchestratorDeps {
  readonly redactionRecipe: RedactionRecipeEngine;
  readonly ledgerEngine: ContractPaymentLedgerEngine;
  readonly claimCalculator: StatutoryClaimCalculator;
  readonly orgChartEngine: OrgAndRelationChartEngine;
  readonly pseudonymEngine: PseudonymMappingEngine;
  readonly exhibitEngine: ExhibitNumberingAndBriefEngine;
  readonly certifiedMailFormatter: CertifiedMailFormatter;
  readonly mintsPlanner: MintsSubmissionPlanner;
  readonly sharePolicy: ScopedSharePolicyEngine;
  readonly cryptoWorker: CryptoWorkerClient;
  readonly indexedDbStore: IndexedDbVaultStore;
  readonly firebaseGateway: FirebaseVaultGateway;
  readonly pdfInspect: BrowserOcrAndPdfInspectAdapter;
  readonly courtPdfExport: CourtPdfExportAdapter;
  readonly paymentExcelExport: PaymentExcelExportAdapter;
  readonly mintsZipExport: MintsZipExportAdapter;
  readonly offlineShareHtmlBuilder: OfflineShareHtmlBuilder;
  readonly eCertifiedMailDocxExport?: ECertifiedMailDocxAdapter;
  readonly uiFeedback: WorkspaceUiFeedbackOrchestrator;
  readonly context: SubmissionAndShareContextPort;
  readonly clock: ClockPort;
  readonly csprng: CsprngPort;
}

export interface SubmissionAndShareOrchestrator {
  exportSubmissionPdf(input: {
    readonly caseId: string;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
    readonly copyKind: CopyKind;
  }): Promise<
    Result<{
      readonly fileName: string;
      readonly bytes: Uint8Array;
      readonly warnings: readonly string[];
    }>
  >;
  exportPaymentExcel(input: {
    readonly caseId: string;
    readonly asOfDateYmd: string;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly fileName: string; readonly bytes: Uint8Array }>>;
  exportMintsZipBatches(input: {
    readonly caseId: string;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<readonly MintsZipBatchOutput[]>>;
  exportCertifiedMail(input: {
    readonly caseId: string;
    readonly documentId: string;
    readonly options: CertifiedMailFormatOptions;
    readonly displayMode: NameDisplayMode;
  }): Promise<
    Result<{
      readonly formatted: CertifiedMailFormattedResult;
      readonly fileName: string;
      readonly textUtf8: string;
    }>
  >;
  exportECertifiedMailDocx(input: {
    readonly caseId: string;
    readonly draft: ECertifiedMailDraftInput;
    readonly displayMode: NameDisplayMode;
    readonly fileNameBase?: string;
  }): Promise<
    Result<{
      readonly plan: ECertifiedMailDocumentPlan;
      readonly docx: ECertifiedMailDocxOutput;
    }>
  >;
  exportOrgOrRelationChart(input: {
    readonly caseId: string;
    readonly format: 'svg' | 'png';
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly fileName: string; readonly bytes: Uint8Array }>>;
  buildPresentationDeck(input: {
    readonly caseId: string;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
  }): Promise<Result<{ readonly slideMarkdown: string }>>;
  createScopedShare(input: {
    readonly caseId: string;
    readonly title: string;
    readonly mode: ShareDeliveryMode;
    readonly permission: SharePermissionMode;
    readonly maxViews: number;
    readonly expiresInDays: number;
    readonly position: OutputPosition;
    readonly displayMode: NameDisplayMode;
    readonly passcode?: string;
    readonly watermarkText?: string;
    readonly attachmentSelection?: ShareAttachmentSelection;
  }): Promise<Result<ScopedShareCreatedResult>>;
  revokeScopedShare(shareId: string): Promise<Result<void>>;
}
