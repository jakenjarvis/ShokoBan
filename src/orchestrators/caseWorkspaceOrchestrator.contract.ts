/**
 * IF契約: O-02 CaseWorkspaceOrchestrator (Rev.4)
 * 参照IF定義書: docs/interfaces/O02-case-workspace-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 * Rev.4 (REQ-137): deepCopyCaseWorkspace は D-04 の step.sourceAad / step.targetAad
 * （'evidence-blob' + assetId / 'office-doc' + blobKey）および filterGraphForWorkspaceDeepCopy を必須使用する。
 */

import type { CryptoWorkerClient } from '../adapters/crypto/cryptoWorkerClient.contract';
import type {
  B13OfficePreviewResult,
  OfficePreviewAdapter,
} from '../adapters/export/officePreviewAdapter.contract';
import type { BrowserOcrAndPdfInspectAdapter } from '../adapters/media/browserOcrAndPdfInspectAdapter.contract';
import type { IndexedDbVaultStore } from '../adapters/storage/indexedDbVaultStore.contract';
import type {
  ChatDiffReport,
  ChatPlatformKind,
  MultiChatDiffEngine,
} from '../domain/chat/multiChatDiffEngine.contract';
import type {
  CascadeEnvelope,
  ClockPort,
  CsprngPort,
  DualHashDigest,
  NameDisplayMode,
  Result,
} from '../domain/common/contracts';
import type { DualHashDigestEngine } from '../domain/crypto/dualHashDigestEngine.contract';
import type { UnlockedKeyRing } from '../domain/crypto/keyHierarchyEngine.contract';
import type {
  DocumentRevisionEngine,
  DocumentRevisionPayload,
  ReusableTemplateSpec,
} from '../domain/document/documentRevisionEngine.contract';
import type { EvidenceIntegrityEngine } from '../domain/evidence/evidenceIntegrityEngine.contract';
import type {
  NonDestructiveRecipe,
  RedactionRecipeEngine,
} from '../domain/evidence/redactionRecipeEngine.contract';
import type {
  BacklinkEntry,
  UnifiedIdAndBacklinkEngine,
} from '../domain/identity/unifiedIdAndBacklinkEngine.contract';
import type { DisputeTypeKey } from '../domain/legal/disputeProcedureGuideEngine.contract';
import type {
  CaseReferenceSnapshot,
  CrossCaseMigrationPlanner,
  MigratableAssetKind,
  MigrationMode,
} from '../domain/migration/crossCaseMigrationPlanner.contract';
import type {
  CaseToCasePseudonymRuleMigrationOutcome,
  PseudonymMappingEngine,
  PseudonymRule,
  PseudonymRuleMigrationOutcome,
  ResidualPiiWarning,
} from '../domain/privacy/pseudonymMappingEngine.contract';
import type {
  SearchHit,
  VaultSearchIndexEngine,
} from '../domain/search/vaultSearchIndexEngine.contract';
import type { SyncAndPreservationOrchestrator } from './syncAndPreservationOrchestrator.contract';
import type { WorkspaceUiFeedbackOrchestrator } from './workspaceUiFeedbackOrchestrator.contract';

export type OfficePreviewResult = B13OfficePreviewResult;

export type TrashableEntityKind =
  | 'evidence'
  | 'document'
  | 'event'
  | 'context'
  | 'actor'
  | 'agreement'
  | 'transaction'
  | 'claim'
  | 'deadline'
  | 'law';

export interface TrashItemSummary {
  readonly entityKind: TrashableEntityKind;
  readonly entityId: string;
  readonly title: string;
  readonly deletedAtIso: string | null;
  readonly backlinkCount: number;
}

export interface CaseTrashableEntityRecord {
  readonly entityKind: TrashableEntityKind;
  readonly entityId: string;
  readonly title: string;
  readonly softDeleted: boolean;
  readonly deletedAtIso: string | null;
}

export interface DeepCopyCaseWorkspaceInput {
  readonly sourceCaseId: string;
  readonly newTitle: string;
  readonly includeTrash?: boolean;
  readonly includeAiChatHistory?: boolean;
}

export interface DeepCopyCaseWorkspaceOutcome {
  readonly newCaseId: string;
  readonly sourceCaseId: string;
  readonly newTitle: string;
  readonly copiedAtIso: string;
  readonly copiedBlobCount: number;
  readonly missingBlobKeys: readonly string[];
  readonly estimatedAddedBytes: number;
}

export interface CaseDeepCopyBlobSource {
  readonly blobKey: string;
  readonly assetKind: 'evidence' | 'document';
  readonly assetId: string;
  readonly expectedDigest: DualHashDigest;
  readonly byteLength: number;
  readonly isTrashed?: boolean;
}

export interface CaseDeepCopySourceSnapshot {
  readonly sourceCaseId: string;
  readonly sourceCaseTitle: string;
  readonly existingCaseIds: readonly string[];
  readonly casePayloadBytes: Uint8Array;
  readonly blobs: readonly CaseDeepCopyBlobSource[];
}

export interface CaseWorkspaceSessionPort {
  isUnlocked(): boolean;
  getTenantUid(): string | null;
  getUnlockedKeyRing(): UnlockedKeyRing | null;
  isConfirmationApproved(
    action:
      | 'erase-case'
      | 'permanently-delete-evidence'
      | 'permanently-delete-entity'
      | 'migrate-master-asset'
      | 'convert-doc-to-template'
      | 'deep-copy-case',
  ): boolean;
  getMergedPseudonymRules(caseId: string): readonly PseudonymRule[];
  getCaseReferenceSnapshots(): readonly CaseReferenceSnapshot[];
  getGlobalTemplates?(): readonly ReusableTemplateSpec[];
  saveGlobalTemplate?(template: ReusableTemplateSpec): Promise<Result<void>>;
  getGlobalPseudonymRules?(): readonly PseudonymRule[];
  getCasePseudonymRules?(caseId: string): readonly PseudonymRule[];
  savePseudonymRuleMigration?(
    caseId: string,
    nextGlobalRules: readonly PseudonymRule[],
    nextCaseRules: readonly PseudonymRule[],
  ): Promise<Result<void>>;
  saveCaseToCasePseudonymRuleMigration?(
    sourceCaseId: string,
    targetCaseId: string,
    nextSourceCaseRules: readonly PseudonymRule[],
    nextTargetCaseRules: readonly PseudonymRule[],
  ): Promise<Result<void>>;
  listCaseTrashableEntities?(caseId: string): readonly CaseTrashableEntityRecord[];
  applyEntityTrashAction?(input: {
    readonly caseId: string;
    readonly entityKind: TrashableEntityKind;
    readonly entityId: string;
    readonly action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete';
    readonly changedAtIso: string;
  }): Promise<Result<void>>;
  deleteEncryptedChunk?(input: {
    readonly scope: 'global' | 'case';
    readonly caseId: string;
    readonly chunkId: string;
  }): Promise<Result<void>>;
  getCaseDeepCopySource?(caseId: string): Promise<Result<CaseDeepCopySourceSnapshot>>;
  allocateAndWrapCaseKey?(newCaseId: string): Promise<Result<{ readonly rawCaseKey: Uint8Array }>>;
  rollbackAllocatedCaseKey?(newCaseId: string): Promise<Result<void>>;
  fetchRemoteEncryptedBlob?(blobKey: string): Promise<Result<CascadeEnvelope | null>>;
  commitDeepCopiedCase?(input: {
    readonly sourceCaseId: string;
    readonly newCaseId: string;
    readonly newTitle: string;
    readonly copiedAtIso: string;
    readonly includeTrash: boolean;
    readonly includeAiChatHistory: boolean;
    readonly blobKeyMap: Readonly<Record<string, string>>;
    readonly encryptedCaseEnvelope: CascadeEnvelope;
  }): Promise<Result<void>>;
}

export interface CaseWorkspaceOrchestratorDeps {
  readonly dualHash: DualHashDigestEngine;
  readonly migrationPlanner: CrossCaseMigrationPlanner;
  readonly idAndBacklink: UnifiedIdAndBacklinkEngine;
  readonly searchIndex: VaultSearchIndexEngine;
  readonly evidenceIntegrity: EvidenceIntegrityEngine;
  readonly redactionRecipe: RedactionRecipeEngine;
  readonly documentRevision: DocumentRevisionEngine;
  readonly chatDiff: MultiChatDiffEngine;
  readonly pseudonymEngine: PseudonymMappingEngine;
  readonly cryptoWorker: CryptoWorkerClient;
  readonly indexedDbStore: IndexedDbVaultStore;
  readonly pdfInspect: BrowserOcrAndPdfInspectAdapter;
  readonly officePreview: OfficePreviewAdapter;
  readonly syncOrchestrator: SyncAndPreservationOrchestrator;
  readonly uiFeedback: WorkspaceUiFeedbackOrchestrator;
  readonly sessionPort: CaseWorkspaceSessionPort;
  readonly clock: ClockPort;
  readonly csprng: CsprngPort;
}

export type O02MigrateMasterAssetInput =
  | {
      readonly direction: 'global-to-case' | 'case-to-global';
      readonly mode: MigrationMode;
      readonly assetKind: MigratableAssetKind;
      readonly assetId: string;
      readonly targetCaseId: string;
    }
  | {
      readonly direction: 'case-to-case';
      readonly mode: MigrationMode;
      readonly assetKind: MigratableAssetKind;
      readonly assetId: string;
      readonly sourceCaseId: string;
      readonly targetCaseId: string;
    };

export interface CaseWorkspaceOrchestrator {
  createCase(input: {
    readonly title: string;
    readonly disputeType: DisputeTypeKey;
  }): Promise<Result<{ readonly caseId: string }>>;
  deepCopyCaseWorkspace?(
    input: DeepCopyCaseWorkspaceInput,
  ): Promise<Result<DeepCopyCaseWorkspaceOutcome>>;
  switchActiveCase(caseId: string): Promise<Result<void>>;
  cryptographicallyEraseCase(caseId: string): Promise<Result<void>>;
  ingestOriginalEvidence(input: {
    readonly fileBytes: Uint8Array;
    readonly fileName: string;
    readonly mimeType: string;
    readonly title: string;
    readonly groupKey?: string;
  }): Promise<
    Result<{
      readonly evidenceId: string;
      readonly isDuplicate: boolean;
      readonly isPasswordProtectedPdf: boolean;
    }>
  >;
  transitionEvidenceTrashState(
    evidenceId: string,
    action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete',
  ): Promise<Result<void>>;
  listTrashItems(): Result<readonly TrashItemSummary[]>;
  transitionEntityTrashState(input: {
    readonly entityKind: TrashableEntityKind;
    readonly entityId: string;
    readonly action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete';
  }): Promise<
    Result<{
      readonly entityKind: TrashableEntityKind;
      readonly entityId: string;
      readonly impactedBacklinkIds: readonly string[];
    }>
  >;
  updateRedactionRecipe(evidenceId: string, recipe: NonDestructiveRecipe): Promise<Result<void>>;
  previewOfficeDocument(evidenceIdOrDocumentId: string): Promise<Result<OfficePreviewResult>>;
  saveDocumentRevision(input: {
    readonly documentId: string;
    readonly payload: DocumentRevisionPayload;
    readonly summary: string;
  }): Promise<Result<{ readonly version: number }>>;
  promoteDocumentToEvidence(documentId: string): Promise<Result<{ readonly evidenceId: string }>>;
  createDocumentFromTemplate(input: {
    readonly templateId: string;
    readonly titleOverride?: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }): Promise<Result<{ readonly documentId: string }>>;
  convertDocumentToGlobalTemplate(input: {
    readonly documentId: string;
    readonly category: string;
    readonly titleOverride?: string;
    readonly sanitizeWithPseudonyms: boolean;
  }): Promise<
    Result<{
      readonly templateId: string;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
    }>
  >;
  convertAiPromptToGlobalTemplate?(input: {
    readonly title: string;
    readonly category: string;
    readonly promptBody: string;
    readonly sanitizeWithPseudonyms: boolean;
  }): Promise<
    Result<{
      readonly templateId: string;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
    }>
  >;
  applyGlobalAiPromptTemplate?(input: {
    readonly templateId: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }): Promise<Result<{ readonly title: string; readonly category: string; readonly body: string }>>;
  importChatTranscript(input: {
    readonly rawText: string;
    readonly platform: ChatPlatformKind;
    readonly tzOffsetMinutes: number;
  }): Promise<Result<ChatDiffReport>>;
  migrateMasterAsset(input: O02MigrateMasterAssetInput): Promise<Result<void>>;
  migratePseudonymRule(input: {
    readonly direction: 'global-to-case' | 'case-to-global';
    readonly mode: MigrationMode;
    readonly ruleId: string;
    readonly targetCaseId: string;
  }): Promise<Result<PseudonymRuleMigrationOutcome>>;
  migratePseudonymRuleBetweenCases?(input: {
    readonly mode: MigrationMode;
    readonly ruleId: string;
    readonly sourceCaseId: string;
    readonly targetCaseId: string;
  }): Promise<Result<CaseToCasePseudonymRuleMigrationOutcome>>;
  searchActiveCase(query: string, displayMode: NameDisplayMode): Result<readonly SearchHit[]>;
  getBacklinks(entityId: string): Result<readonly BacklinkEntry[]>;
  /** REQ-146: 案A 人物ノード接続エッジを各エンティティの involvedActorIds 属性へ1クリック正規化する */
  normalizeLegacyActorEdgesToAttributes?(
    caseId: string,
  ): Promise<Result<{ readonly normalizedEntityCount: number; readonly removedEdgeCount: number }>>;
}
