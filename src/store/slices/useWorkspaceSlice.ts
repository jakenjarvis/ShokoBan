/**
 * Vault Store Slice 4: Case Management, Evidence, Working Docs, Chat, Global Master Assets & Cross-Case Migration (O-02 + B-06 synced)
 * 所属抽象層: orchestrator (store/slices)
 */

import { useCallback } from 'react';
import { browserCsprng, defaultCryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient';
import { triggerBrowserDownload } from '../../adapters/export/browserDownload';
import { defaultCourtExportGenerator } from '../../adapters/export/courtExportGenerator';
import { indexedDbVaultStore } from '../../adapters/storage/indexedDbVaultStore';
import { multiChatDiffEngine } from '../../domain/chat/multiChatDiffEngine';
import type { ChatPlatformKind } from '../../domain/chat/multiChatDiffEngine.contract';
import type { Result as CommonResult } from '../../domain/common/contracts';
import type {
  CascadeEnvelope,
  ChatDiffResult,
  ChatPlatform,
  DataScope,
  DisputeTypeKey,
  GraphEdge,
  GraphNode,
  PresentationRecipe,
  PseudonymRule,
  Result,
  StorageProviderId,
} from '../../domain/contracts';
import { BLOB_BLOCK_SIZE_BYTES } from '../../domain/crypto/cascadeAeadCipher.contract';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import { documentRevisionEngine } from '../../domain/document/documentRevisionEngine';
import type {
  DocumentFormatKind,
  DocumentRecord,
  ReusableTemplateSpec,
} from '../../domain/document/documentRevisionEngine.contract';
import type { WorkspaceSheet } from '../../domain/graph/workspaceSheetEngine.contract';
import { unifiedIdAndBacklinkEngine } from '../../domain/identity/unifiedIdAndBacklinkEngine';
import { crossCaseMigrationPlanner } from '../../domain/migration/crossCaseMigrationPlanner';
import type {
  CaseReferenceSnapshot,
  MigratableAssetKind,
} from '../../domain/migration/crossCaseMigrationPlanner.contract';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import type { ResidualPiiWarning } from '../../domain/privacy/pseudonymMappingEngine.contract';
import { multiCloudStorageRouter } from '../../domain/sync/multiCloudStorageRouter';
import type {
  TrashableEntityKind,
  TrashItemSummary,
} from '../../orchestrators/caseWorkspaceOrchestrator.contract';
import type {
  CaseActorOverride,
  CaseAiPromptRecord,
  CaseRecord,
  EvidenceRecord,
  GlobalTemplateRecord,
  GlobalVaultPayload,
  SavedLawRecord,
  SubAnchorBookmark,
  VaultKeyHeader,
  WorkingDocumentRecord,
  WorkspaceDeepCopyOptions,
  WorkspaceDeepCopyOutcome,
} from '../contracts';
import type { SyncSliceResult } from './useSyncSlice';
import type { UiFeedbackSliceResult } from './useUiFeedbackSlice';
import {
  allocateNextTemplateId,
  applyPseudonymsCanonical,
  computeDualHashCanonical,
  createEmptyCase,
  DEFAULT_GLOBAL_TEMPLATES,
  DEFAULT_OFFLOAD_THRESHOLD_BYTES,
  decryptCascadeCompat,
  encryptCascadeCanonical,
  extractUnifiedRefsFromText,
  formatNextUnifiedId,
  fromCloudProviderId,
  fromD19Rule,
  IDB_KEY_CASE_PREFIX,
  IDB_KEY_HEADER,
  makeAad,
  toCloudProviderId,
  toD19Rule,
  toStoreError,
  toStoreResult,
  type VaultCoreBridge,
  wrapKeyCanonical,
  zeroizeBytes,
} from './vaultStoreTypes';

export interface WorkspaceSliceDeps {
  readonly bridge: VaultCoreBridge;
  readonly ui: UiFeedbackSliceResult;
  readonly sync: SyncSliceResult;
  readonly verifyVaultMasterPassphrase: (passphrase: string) => Promise<CommonResult<void>>;
}

export interface WorkspaceSliceResult {
  readonly selectCase: (caseId: string) => void;
  readonly createCase: (title: string, disputeType: DisputeTypeKey) => Promise<Result<CaseRecord>>;
  readonly deepCopyCaseWorkspace: (
    options: WorkspaceDeepCopyOptions,
  ) => Promise<Result<WorkspaceDeepCopyOutcome>>;
  readonly updateCaseMeta: (
    patch: Partial<
      Pick<
        CaseRecord,
        | 'title'
        | 'disputeType'
        | 'summary'
        | 'targetCourtName'
        | 'targetCourtKind'
        | 'targetCourtPrefecture'
        | 'targetCourtPostageHintYen'
        | 'targetCourtJurisdictionMemo'
        | 'targetCourtSource'
        | 'certifiedMailDraft'
        | 'eCertifiedMailDraft'
        | 'enforcementMemo'
        | 'hearingCheatSheet'
        | 'preferredStorageProvider'
      >
    >,
  ) => Promise<void>;
  readonly updateCaseWorkspaceSheets: (
    workspaceSheets: readonly WorkspaceSheet[],
    activeWorkspaceSheetId: string,
  ) => Promise<void>;
  readonly setCasePreferredStorageProvider: (
    caseId: string,
    provider: StorageProviderId | null,
  ) => Promise<void>;
  readonly cryptographicShredCase: (caseId: string) => Promise<Result<true>>;
  readonly ingestEvidenceFile: (params: {
    file: File;
    title: string;
    category: EvidenceRecord['category'];
    groupKey?: string;
    branchIndex?: number;
    ocrText?: string;
  }) => Promise<Result<{ evidence: EvidenceRecord; duplicateOfId?: string }>>;
  readonly updateEvidenceRecipe: (
    evidenceId: string,
    recipe: PresentationRecipe,
    ocrText?: string,
  ) => Promise<void>;
  readonly updateEvidenceMetadata: (
    evidenceId: string,
    patch: {
      readonly title?: string;
      readonly category?: EvidenceRecord['category'];
      readonly description?: string;
      readonly groupKey?: string;
      readonly branchIndex?: number;
      readonly involvedActorIds?: readonly string[];
      readonly linkedRefs?: readonly string[];
    },
  ) => Promise<Result<EvidenceRecord>>;
  readonly normalizeLegacyActorEdgesToAttributes: () => Promise<
    Result<{ readonly normalizedEntityCount: number; readonly removedEdgeCount: number }>
  >;
  readonly addSubAnchorToEvidence: (
    evidenceId: string,
    bookmark: Omit<SubAnchorBookmark, 'id'>,
  ) => Promise<void>;
  readonly getDecryptedEvidenceBytes: (
    evidenceId: string,
  ) => Promise<
    Result<{ readonly bytes: Uint8Array; readonly mimeType: string; readonly fileName: string }>
  >;
  readonly toggleSoftDeleteEvidence: (evidenceId: string, deleted: boolean) => Promise<void>;
  readonly listCaseTrashItems: () => readonly TrashItemSummary[];
  readonly transitionEntityTrashState: (params: {
    readonly entityKind: TrashableEntityKind;
    readonly entityId: string;
    readonly action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete';
  }) => Promise<
    Result<{
      readonly entityKind: TrashableEntityKind;
      readonly entityId: string;
      readonly impactedBacklinkIds: readonly string[];
    }>
  >;
  readonly softDeleteGraphNode: (
    nodeId: string,
  ) => Promise<CommonResult<{ readonly targetRefId: string; readonly entityKind: string | null }>>;
  readonly restoreTrashNode: (nodeId: string) => Promise<CommonResult<true>>;
  readonly permanentlyDeleteTrashItemWithPassphrase: (params: {
    readonly entityKind: TrashableEntityKind | 'message';
    readonly entityId: string;
    readonly passphrase: string;
  }) => Promise<CommonResult<{ readonly removedBlobEvidenceId?: string }>>;
  readonly createWorkingDoc: (params: {
    title: string;
    docKind: WorkingDocumentRecord['docKind'];
    content?: string;
    externalUrl?: string;
    officeFileName?: string;
    officePreviewText?: string;
  }) => Promise<WorkingDocumentRecord | null>;
  readonly updateWorkingDocContent: (
    docId: string,
    content: string,
    versionSummary?: string,
  ) => Promise<void>;
  readonly rollbackWorkingDocVersion: (
    docId: string,
    targetVersion: number,
  ) => Promise<Result<true>>;
  readonly importOfficeWorkingDoc: (
    file: File,
    previewText: string,
  ) => Promise<Result<WorkingDocumentRecord>>;
  readonly checkoutOfficeDoc: (docId: string) => Promise<Result<true>>;
  readonly checkinOfficeDoc: (
    docId: string,
    file: File,
    previewText: string,
    summary: string,
  ) => Promise<Result<{ changedFromPrevious: boolean }>>;
  readonly captureGoogleDocPdfSnapshot: (
    docId: string,
    pdfFile: File,
  ) => Promise<Result<EvidenceRecord>>;
  readonly promoteDocToImmutableEvidence: (docId: string) => Promise<Result<EvidenceRecord>>;
  readonly importChatLog: (
    rawText: string,
    platform: ChatPlatform,
    threadId: string,
    tzOffsetMinutes?: number,
  ) => Promise<Result<ChatDiffResult>>;
  readonly linkChatSenderToActor: (
    senderRawName: string,
    actorId: string,
  ) => Promise<Result<{ updatedMessageCount: number }>>;
  readonly ingestGlobalEvidenceFile: (params: {
    file: File;
    title: string;
    category: EvidenceRecord['category'];
    ocrText?: string;
  }) => Promise<Result<EvidenceRecord>>;
  readonly createGlobalWorkingDoc: (params: {
    title: string;
    content: string;
  }) => Promise<WorkingDocumentRecord | null>;
  readonly deleteGlobalWorkingDoc: (docId: string) => Promise<void>;
  readonly upsertGlobalTemplate: (
    tpl: Omit<GlobalTemplateRecord, 'id' | 'updatedAtIso'> & { id?: string },
  ) => Promise<void>;
  readonly deleteGlobalTemplate: (templateId: string) => Promise<void>;
  readonly createDocumentFromGlobalTemplate: (params: {
    readonly templateId: string;
    readonly titleOverride?: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }) => Promise<Result<WorkingDocumentRecord>>;
  readonly convertWorkingDocToGlobalTemplate: (params: {
    readonly docId: string;
    readonly category?: string;
    readonly titleOverride?: string;
    readonly sanitizeWithPseudonyms: boolean;
  }) => Promise<
    Result<{
      readonly template: GlobalTemplateRecord;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
    }>
  >;
  readonly upsertCaseAiPrompt: (
    prompt: Omit<CaseAiPromptRecord, 'id' | 'updatedAtIso'> & { id?: string },
    targetCaseId?: string,
  ) => Promise<void>;
  readonly deleteCaseAiPrompt: (promptId: string, targetCaseId?: string) => Promise<void>;
  readonly convertCaseAiPromptToGlobalTemplate: (params: {
    readonly promptId: string;
    readonly sourceCaseId?: string;
    readonly sanitizeWithPseudonyms: boolean;
  }) => Promise<Result<GlobalTemplateRecord>>;
  readonly applyGlobalAiPromptToCase: (params: {
    readonly templateId: string;
    readonly targetCaseId?: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }) => Promise<Result<CaseAiPromptRecord>>;
  readonly migrateAssetBidirectional: (params: {
    assetKind: Extract<MigratableAssetKind, 'evidence' | 'document' | 'law'>;
    direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
    assetId: string;
    mode: 'move' | 'independent-copy';
    sourceCaseId?: string;
    targetCaseId?: string;
  }) => Promise<Result<{ mode: 'move' | 'independent-copy'; targetAssetId: string }>>;
  readonly setCaseActorOverride: (
    actorId: string,
    override: { aliasNameOverride?: string; roleLabelOverride?: string } | null,
  ) => Promise<Result<true>>;
  readonly addPseudonymRule: (
    scope: DataScope,
    rule: Omit<PseudonymRule, 'id' | 'scope'>,
    targetCaseId?: string,
  ) => Promise<void>;
  readonly updatePseudonymRule: (
    scope: DataScope,
    ruleId: string,
    patch: { realValue?: string; aliasValue?: string; category?: PseudonymRule['category'] },
    targetCaseId?: string,
  ) => Promise<Result<true>>;
  readonly deletePseudonymRule: (
    scope: DataScope,
    ruleId: string,
    targetCaseId?: string,
  ) => Promise<void>;
  readonly migratePseudonymRuleBidirectional: (params: {
    readonly direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
    readonly mode: 'move' | 'independent-copy';
    readonly ruleId: string;
    readonly sourceCaseId?: string;
    readonly targetCaseId?: string;
  }) => Promise<
    Result<{ readonly mode: 'move' | 'independent-copy'; readonly targetRuleId: string }>
  >;
}

export type FullTrashEntityKind = TrashableEntityKind | 'message';

function mapGraphNodeTypeToTrashKind(nodeType: GraphNode['type']): FullTrashEntityKind | null {
  switch (nodeType) {
    case 'evidence':
      return 'evidence';
    case 'document':
      return 'document';
    case 'message':
      return 'message';
    case 'fact':
      return 'event';
    case 'actor':
      return 'actor';
    case 'agreement':
      return 'agreement';
    case 'transaction':
      return 'transaction';
    case 'claim':
      return 'claim';
    case 'deadline':
      return 'deadline';
    case 'law':
      return 'law';
    default:
      return null;
  }
}

function matchesLawRecordId(law: SavedLawRecord, targetId: string): boolean {
  return law.snapshot.lawRefId === targetId || law.snapshot.lawId === targetId;
}

function edgeTouchesNodeId(edge: GraphEdge, nodeIds: ReadonlySet<string>): boolean {
  const compat = edge as GraphEdge & {
    readonly fromNodeId?: string;
    readonly toNodeId?: string;
  };
  return (
    nodeIds.has(edge.sourceId) ||
    nodeIds.has(edge.targetId) ||
    (compat.fromNodeId !== undefined && nodeIds.has(compat.fromNodeId)) ||
    (compat.toNodeId !== undefined && nodeIds.has(compat.toNodeId))
  );
}

function setEntitySoftDeleteFlag(
  caseRec: CaseRecord,
  entityKind: FullTrashEntityKind | null,
  refId: string,
  softDeleted: boolean,
  deletedAtIso: string | null,
): CaseRecord {
  const patchFlag = <
    T extends { readonly softDeleted?: boolean; readonly deletedAtIso?: string | null },
  >(
    item: T,
  ): T => ({
    ...item,
    softDeleted,
    deletedAtIso,
  });

  switch (entityKind) {
    case 'evidence':
      return {
        ...caseRec,
        evidences: caseRec.evidences.map((e) => (e.id === refId ? patchFlag(e) : e)),
      };
    case 'document':
      return {
        ...caseRec,
        documents: caseRec.documents.map((d) => (d.id === refId ? patchFlag(d) : d)),
      };
    case 'message':
      return {
        ...caseRec,
        messages: caseRec.messages.map((m) => (m.id === refId ? patchFlag(m) : m)),
      };
    case 'event':
      return {
        ...caseRec,
        timelineEvents: caseRec.timelineEvents.map((ev) => (ev.id === refId ? patchFlag(ev) : ev)),
      };
    case 'actor':
      return {
        ...caseRec,
        actors: caseRec.actors.map((a) => (a.id === refId ? patchFlag(a) : a)),
      };
    case 'agreement':
      return {
        ...caseRec,
        agreements: caseRec.agreements.map((a) => (a.id === refId ? patchFlag(a) : a)),
      };
    case 'transaction':
      return {
        ...caseRec,
        transactions: caseRec.transactions.map((t) => (t.id === refId ? patchFlag(t) : t)),
      };
    case 'claim':
      return {
        ...caseRec,
        claims: (caseRec.claims ?? []).map((cl) =>
          cl.claimId === refId ? { ...cl, softDeleted } : cl,
        ),
      };
    case 'deadline':
      return {
        ...caseRec,
        deadlines: caseRec.deadlines.map((d) => (d.id === refId ? patchFlag(d) : d)),
      };
    case 'law':
      return {
        ...caseRec,
        lawRefs: caseRec.lawRefs.map((l) => (matchesLawRecordId(l, refId) ? patchFlag(l) : l)),
      };
    default:
      return caseRec;
  }
}

/**
 * REQ-110 / SLICE-C09a: 全10ノード種別（原本 E- 含む）をゴミ箱へ論理削除する純粋状態変換。
 * グラフエッジは復元性確保のため非破壊でそのまま保持する。
 */
export function softDeleteCaseNodeToTrash(
  caseRec: CaseRecord,
  nodeId: string,
  nowIso: string,
): CommonResult<{
  readonly nextCase: CaseRecord;
  readonly targetRefId: string;
  readonly entityKind: FullTrashEntityKind | null;
}> {
  const targetNode = caseRec.graphNodes.find((n) => n.id === nodeId);
  if (!targetNode) {
    return {
      ok: false,
      error: { code: 'NOT_FOUND', message: `対象ノード（${nodeId}）が見つかりません。` },
    };
  }
  const entityKind = mapGraphNodeTypeToTrashKind(targetNode.type);
  const withEntityFlag = setEntitySoftDeleteFlag(
    caseRec,
    entityKind,
    targetNode.refId,
    true,
    nowIso,
  );
  const nextCase: CaseRecord = {
    ...withEntityFlag,
    graphNodes: withEntityFlag.graphNodes.map((n) =>
      n.id === targetNode.id ? { ...n, softDeleted: true, deletedAtIso: nowIso } : n,
    ),
    // graphEdges は復元性確保のため非破壊保持
    graphEdges: caseRec.graphEdges,
  };
  return {
    ok: true,
    value: {
      nextCase,
      targetRefId: targetNode.refId,
      entityKind,
    },
  };
}

/**
 * REQ-110 / SLICE-C09a: ゴミ箱へ移動したノード（全10種別）を復元する純粋状態変換。
 */
export function restoreTrashNodeInCase(
  caseRec: CaseRecord,
  nodeId: string,
): CommonResult<CaseRecord> {
  const targetNode = caseRec.graphNodes.find((n) => n.id === nodeId || n.refId === nodeId);
  if (!targetNode) {
    return {
      ok: false,
      error: { code: 'NOT_FOUND', message: `復元対象ノード（${nodeId}）が見つかりません。` },
    };
  }
  const entityKind = mapGraphNodeTypeToTrashKind(targetNode.type);
  const withEntityRestored = setEntitySoftDeleteFlag(
    caseRec,
    entityKind,
    targetNode.refId,
    false,
    null,
  );
  return {
    ok: true,
    value: {
      ...withEntityRestored,
      graphNodes: withEntityRestored.graphNodes.map((n) =>
        n.id === targetNode.id ? { ...n, softDeleted: false, deletedAtIso: null } : n,
      ),
    },
  };
}

/**
 * REQ-110 / SLICE-C09b: ゴミ箱内データの完全消去。
 * マスターパスフレーズ検証（verifyPassphrase）に合格しない限り1バイトも削除しない。
 */
export async function permanentlyDeleteTrashItemWithVerification(params: {
  readonly caseRecord: CaseRecord;
  readonly entityKind: FullTrashEntityKind;
  readonly entityId: string;
  readonly passphrase: string;
  readonly verifyPassphrase: (passphrase: string) => Promise<CommonResult<void>>;
}): Promise<
  CommonResult<{ readonly nextCase: CaseRecord; readonly removedBlobEvidenceId?: string }>
> {
  const { caseRecord, entityKind, entityId, passphrase, verifyPassphrase } = params;
  const trimmedId = entityId.trim();
  if (!trimmedId) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', message: '完全消去対象のIDが空です。' },
    };
  }

  let exists = false;
  let isSoftDeleted = false;
  switch (entityKind) {
    case 'evidence': {
      const target = caseRecord.evidences.find((e) => e.id === trimmedId);
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
    case 'document': {
      const target = caseRecord.documents.find((d) => d.id === trimmedId);
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
    case 'message': {
      const target = caseRecord.messages.find((m) => m.id === trimmedId);
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
    case 'event': {
      const target = caseRecord.timelineEvents.find((e) => e.id === trimmedId);
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
    case 'actor': {
      const target = caseRecord.actors.find((a) => a.id === trimmedId);
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
    case 'agreement': {
      const target = caseRecord.agreements.find((a) => a.id === trimmedId);
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
    case 'transaction': {
      const target = caseRecord.transactions.find((t) => t.id === trimmedId);
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
    case 'claim': {
      const target = (caseRecord.claims ?? []).find((cl) => cl.claimId === trimmedId);
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
    case 'deadline': {
      const target = caseRecord.deadlines.find((d) => d.id === trimmedId);
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
    case 'law': {
      const target = caseRecord.lawRefs.find((l) => matchesLawRecordId(l, trimmedId));
      exists = Boolean(target);
      isSoftDeleted = Boolean(target?.softDeleted);
      break;
    }
  }

  const matchingNode = caseRecord.graphNodes.find(
    (n) => n.refId === trimmedId || n.id === trimmedId,
  );
  if (!exists && !matchingNode) {
    return {
      ok: false,
      error: { code: 'NOT_FOUND', message: `完全消去対象（${trimmedId}）が見つかりません。` },
    };
  }
  if (!isSoftDeleted && !matchingNode?.softDeleted) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: '通常状態のデータは直接完全消去できません。先にゴミ箱へ移動してください。',
      },
    };
  }

  if (!passphrase || passphrase.length === 0) {
    return {
      ok: false,
      error: {
        code: 'AUTHENTICATION_FAILED',
        message: '完全消去にはマスターパスフレーズによる本人確認が必要です。',
      },
    };
  }

  const authRes = await verifyPassphrase(passphrase);
  if (!authRes.ok) {
    return authRes;
  }

  const removedNodeIds = new Set<string>([trimmedId]);
  for (const node of caseRecord.graphNodes) {
    if (node.refId === trimmedId || node.id === trimmedId) {
      removedNodeIds.add(node.id);
    }
  }

  let nextCase: CaseRecord = {
    ...caseRecord,
    graphNodes: caseRecord.graphNodes.filter((n) => !removedNodeIds.has(n.id)),
    graphEdges: caseRecord.graphEdges.filter((e) => !edgeTouchesNodeId(e, removedNodeIds)),
  };

  switch (entityKind) {
    case 'evidence':
      nextCase = { ...nextCase, evidences: nextCase.evidences.filter((e) => e.id !== trimmedId) };
      break;
    case 'document':
      nextCase = { ...nextCase, documents: nextCase.documents.filter((d) => d.id !== trimmedId) };
      break;
    case 'message':
      nextCase = { ...nextCase, messages: nextCase.messages.filter((m) => m.id !== trimmedId) };
      break;
    case 'event':
      nextCase = {
        ...nextCase,
        timelineEvents: nextCase.timelineEvents.filter((e) => e.id !== trimmedId),
      };
      break;
    case 'actor':
      nextCase = { ...nextCase, actors: nextCase.actors.filter((a) => a.id !== trimmedId) };
      break;
    case 'agreement':
      nextCase = { ...nextCase, agreements: nextCase.agreements.filter((a) => a.id !== trimmedId) };
      break;
    case 'transaction':
      nextCase = {
        ...nextCase,
        transactions: nextCase.transactions.filter((t) => t.id !== trimmedId),
      };
      break;
    case 'claim':
      nextCase = {
        ...nextCase,
        claims: (nextCase.claims ?? []).filter((cl) => cl.claimId !== trimmedId),
      };
      break;
    case 'deadline':
      nextCase = { ...nextCase, deadlines: nextCase.deadlines.filter((d) => d.id !== trimmedId) };
      break;
    case 'law':
      nextCase = {
        ...nextCase,
        lawRefs: nextCase.lawRefs.filter((l) => !matchesLawRecordId(l, trimmedId)),
      };
      break;
  }

  return {
    ok: true,
    value: {
      nextCase,
      ...(entityKind === 'evidence' ? { removedBlobEvidenceId: trimmedId } : {}),
    },
  };
}

export function useWorkspaceSlice(deps: WorkspaceSliceDeps): WorkspaceSliceResult {
  const { bridge, ui, sync, verifyVaultMasterPassphrase } = deps;
  const {
    runtime,
    keyRingRef,
    globalDataRef,
    casesRef,
    header,
    setHeader,
    firebaseUser,
    globalData,
    setGlobalData,
    cases,
    setCases,
    activeCaseId,
    setActiveCaseId,
    activeCase,
  } = bridge;
  const { livePseudonymMode, mergedPseudonymRules, runTrackedTask, setNoticeBanner } = ui;
  const {
    persistGlobalEncrypted,
    persistCaseEncrypted,
    commitActiveCase,
    commitGlobalData,
    buildCurrentProviderQuotas,
    uploadEncryptedBlobToCloud,
    downloadEncryptedBlobFromCloud,
  } = sync;

  // ============================================================================
  // Case Management
  // ============================================================================

  const selectCase = useCallback(
    (caseId: string) => {
      setActiveCaseId(caseId);
    },
    [setActiveCaseId],
  );

  const createCase = useCallback(
    async (title: string, disputeType: DisputeTypeKey): Promise<Result<CaseRecord>> => {
      if (!header || !keyRingRef.current.mvk) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '金庫が解錠されていません。' },
        };
      }
      const trimmed = title.trim();
      if (!trimmed) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案名を入力してください。' },
        };
      }
      const mvk = keyRingRef.current.mvk;
      return runTrackedTask('新規事案（独立Case Key発行）を作成中', async (setPct) => {
        const nowIso = new Date().toISOString();
        const caseId = `case_${String(cases.length + 1).padStart(3, '0')}_${Date.now().toString(36).slice(-4)}`;
        const ck = defaultCryptoWorkerClient.generateRandomKey32();
        const wrapCk = wrapKeyCanonical(
          ck,
          mvk,
          makeAad(header.tenantUid, 'case', caseId, 'ck', caseId),
          browserCsprng,
        );
        if (!wrapCk.ok) return wrapCk;
        setPct(50);

        const newCase = createEmptyCase(caseId, trimmed, disputeType, nowIso);
        const nextHeader: VaultKeyHeader = {
          ...header,
          headerRevision: (header.headerRevision ?? 1) + 1,
          wrappedCaseKeysByMvk: { ...header.wrappedCaseKeysByMvk, [caseId]: wrapCk.value },
          updatedAtIso: nowIso,
        };
        keyRingRef.current.caseKeys.set(caseId, ck);
        await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, nextHeader);
        await persistCaseEncrypted(newCase, nextHeader);
        bridge.headerRef.current = nextHeader;
        casesRef.current = [...casesRef.current, newCase];
        setHeader(nextHeader);
        setCases((prev) => [...prev, newCase]);
        setActiveCaseId(caseId);
        void sync.pushEncryptedVaultKeyHeader('case-create', nextHeader);
        setPct(100);
        return { ok: true, value: newCase };
      });
    },
    [
      header,
      cases.length,
      casesRef,
      bridge.headerRef,
      keyRingRef,
      persistCaseEncrypted,
      sync,
      runTrackedTask,
      setHeader,
      setCases,
      setActiveCaseId,
    ],
  );

  const deepCopyCaseWorkspace = useCallback(
    async (options: WorkspaceDeepCopyOptions): Promise<Result<WorkspaceDeepCopyOutcome>> => {
      if (!header || !keyRingRef.current.mvk) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '金庫が解錠されていません。' },
        };
      }
      const sourceCase = casesRef.current.find((c) => c.id === options.sourceCaseId);
      if (!sourceCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'コピー元のワークスペースが見つかりません。' },
        };
      }
      const oldCaseKey = keyRingRef.current.caseKeys.get(sourceCase.id);
      if (!oldCaseKey) {
        return {
          ok: false,
          error: {
            code: 'CRYPTO_INVALID_KEY',
            message: 'コピー元ワークスペースの暗号鍵（CK）が見つかりません。',
          },
        };
      }
      const mvk = keyRingRef.current.mvk;
      const existingCaseIds = casesRef.current.map((c) => c.id);
      const randBytes = browserCsprng.getBytes(4);
      const randHex = Array.from(randBytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const newCaseId = `case_${String(casesRef.current.length + 1).padStart(3, '0')}_${randHex}`;

      const blobSources = [
        ...sourceCase.evidences
          .filter((ev) => Boolean(ev.storageBlobKey))
          .map((ev) => ({
            blobKey: ev.storageBlobKey as string,
            assetKind: 'evidence' as const,
            assetId: ev.id,
            expectedDigest: ev.hashes,
            byteLength: ev.sizeBytes,
            isTrashed: Boolean(ev.softDeleted),
          })),
        ...sourceCase.documents
          .filter((doc) => Boolean(doc.officeBlobKey))
          .map((doc) => ({
            blobKey: doc.officeBlobKey as string,
            assetKind: 'document' as const,
            assetId: doc.id,
            expectedDigest: doc.officeFileHash ?? {
              sha256: '0'.repeat(64),
              sha512: '0'.repeat(128),
            },
            byteLength: Math.max(0, doc.officeFileSizeBytes ?? 0),
            isTrashed: Boolean(doc.softDeleted),
          })),
      ];

      const planRes = crossCaseMigrationPlanner.planWorkspaceDeepCopy({
        sourceCaseId: sourceCase.id,
        sourceCaseTitle: sourceCase.title,
        newCaseId,
        newTitle: options.newTitle,
        existingCaseIds,
        includeTrash: options.includeTrash ?? false,
        includeAiChatHistory: options.includeAiChatHistory ?? true,
        blobs: blobSources,
      });
      if (!planRes.ok) {
        return toStoreResult(planRes);
      }
      const plan = planRes.value;

      return runTrackedTask(
        'ワークスペースと全原本ファイルを独立再暗号化コピー中',
        async (setPct) => {
          const newCaseKey = defaultCryptoWorkerClient.generateRandomKey32();
          const wrapCk = wrapKeyCanonical(
            newCaseKey,
            mvk,
            makeAad(header.tenantUid, 'case', newCaseId, 'ck', newCaseId),
            browserCsprng,
          );
          if (!wrapCk.ok) {
            zeroizeBytes(newCaseKey);
            return wrapCk;
          }

          const writtenBlobKeys: string[] = [];
          const blobKeyMap: Record<string, string> = {};
          const missingBlobKeys: string[] = [];
          const evidenceByBlobKey = new Map<string, EvidenceRecord>();
          for (const ev of sourceCase.evidences) {
            if (ev.storageBlobKey) evidenceByBlobKey.set(ev.storageBlobKey, ev);
          }

          const rollbackBlobs = async (): Promise<void> => {
            for (const key of writtenBlobKeys) {
              await indexedDbVaultStore.remove('blobs', key);
            }
            keyRingRef.current.caseKeys.delete(newCaseId);
            zeroizeBytes(newCaseKey);
          };

          const totalBlobs = Math.max(plan.blobSteps.length, 1);
          for (let i = 0; i < plan.blobSteps.length; i += 1) {
            const step = plan.blobSteps[i];
            if (!step) continue;
            setPct(((i + 1) / totalBlobs) * 80, i + 1, plan.blobSteps.length);

            let srcEnv: CascadeEnvelope | null = null;
            const localRes = await indexedDbVaultStore.get<CascadeEnvelope>(
              'blobs',
              step.sourceBlobKey,
            );
            if (localRes.ok && localRes.value) {
              srcEnv = localRes.value;
            }
            if (!srcEnv) {
              const ev = evidenceByBlobKey.get(step.sourceBlobKey);
              if (
                ev?.cloudFileRef &&
                ev.storageProvider &&
                ev.storageProvider !== 'indexeddb-local'
              ) {
                const remoteRes = await downloadEncryptedBlobFromCloud(
                  ev.storageProvider,
                  ev.cloudFileRef,
                );
                if (remoteRes.ok && remoteRes.value) {
                  srcEnv = remoteRes.value;
                }
              }
            }
            if (!srcEnv) {
              missingBlobKeys.push(step.sourceBlobKey);
              continue;
            }

            const decryptedRes = decryptCascadeCompat(
              srcEnv,
              oldCaseKey,
              makeAad(
                header.tenantUid,
                'case',
                sourceCase.id,
                step.sourceAad.recordType,
                step.sourceAad.recordId,
                step.sourceAad.keyVersion,
              ),
            );
            if (!decryptedRes.ok) {
              await rollbackBlobs();
              return decryptedRes;
            }

            const plainBytes = decryptedRes.value;
            try {
              const hasExpectedHash =
                step.expectedDigest.sha256.length > 0 &&
                step.expectedDigest.sha256 !== '0'.repeat(64);
              if (hasExpectedHash) {
                const actualHashRes = await computeDualHashCanonical(plainBytes);
                if (!actualHashRes.ok) {
                  await rollbackBlobs();
                  return actualHashRes;
                }
                const ok256 = dualHashDigestEngine.constantTimeEqualHex(
                  actualHashRes.value.sha256,
                  step.expectedDigest.sha256,
                );
                const ok512 = dualHashDigestEngine.constantTimeEqualHex(
                  actualHashRes.value.sha512,
                  step.expectedDigest.sha512,
                );
                if (!ok256 || !ok512) {
                  await rollbackBlobs();
                  return {
                    ok: false,
                    error: {
                      code: 'CRYPTO_AUTH_FAILED',
                      message: `原本ファイル（${step.assetId}）のハッシュ検証に失敗したため完全コピーを中止しました。`,
                    },
                  };
                }
              }

              const reencRes = encryptCascadeCanonical(
                plainBytes,
                newCaseKey,
                makeAad(
                  header.tenantUid,
                  'case',
                  newCaseId,
                  step.targetAad.recordType,
                  step.targetAad.recordId,
                  step.targetAad.keyVersion,
                ),
                browserCsprng,
              );
              if (!reencRes.ok) {
                await rollbackBlobs();
                return reencRes;
              }
              const putRes = await indexedDbVaultStore.set(
                'blobs',
                step.targetBlobKey,
                reencRes.value,
              );
              if (!putRes.ok) {
                await rollbackBlobs();
                return putRes;
              }
              writtenBlobKeys.push(step.targetBlobKey);
              blobKeyMap[step.sourceBlobKey] = step.targetBlobKey;
            } finally {
              zeroizeBytes(plainBytes);
            }
          }

          const copiedAtIso = new Date().toISOString();
          const keepItem = <T extends { readonly softDeleted?: boolean }>(item: T): boolean =>
            plan.includeTrash ? true : !item.softDeleted;

          const clonedEvidences = sourceCase.evidences.filter(keepItem).map((ev) => ({
            ...ev,
            caseId: newCaseId,
            storageBlobKey: ev.storageBlobKey
              ? (blobKeyMap[ev.storageBlobKey] ?? ev.storageBlobKey)
              : undefined,
            cloudFileRef: undefined,
            storageProvider: 'indexeddb-local' as const,
          }));
          const clonedDocuments = sourceCase.documents.filter(keepItem).map((doc) => ({
            ...doc,
            caseId: newCaseId,
            officeBlobKey: doc.officeBlobKey
              ? (blobKeyMap[doc.officeBlobKey] ?? doc.officeBlobKey)
              : undefined,
          }));

          // REQ-137: Prune soft-deleted graphNodes & incident graphEdges via D-04 when includeTrash is false
          const softDeletedRefIds: string[] = [];
          const collectDeleted = (
            items: readonly {
              readonly id?: string;
              readonly claimId?: string;
              readonly softDeleted?: boolean;
            }[],
          ) => {
            for (const item of items) {
              if (!item.softDeleted) continue;
              if (item.id) softDeletedRefIds.push(item.id);
              if (item.claimId) softDeletedRefIds.push(item.claimId);
            }
          };
          collectDeleted(sourceCase.evidences);
          collectDeleted(sourceCase.documents);
          collectDeleted(sourceCase.timelineEvents);
          collectDeleted(sourceCase.actors);
          collectDeleted(sourceCase.agreements);
          collectDeleted(sourceCase.transactions);
          collectDeleted(sourceCase.claims ?? []);
          collectDeleted(sourceCase.deadlines);
          collectDeleted(sourceCase.lawRefs);
          collectDeleted(sourceCase.messages);

          const filteredGraphRes = crossCaseMigrationPlanner.filterGraphForWorkspaceDeepCopy({
            includeTrash: plan.includeTrash,
            trashedEntityIds: softDeletedRefIds,
            nodes: sourceCase.graphNodes.map((n) => ({
              id: n.id,
              refId: n.refId,
            })),
            edges: sourceCase.graphEdges.map((e) => ({
              id: e.id,
              fromNodeId: e.sourceId,
              toNodeId: e.targetId,
            })),
          });
          const keptNodeIdSet = filteredGraphRes.ok
            ? new Set(filteredGraphRes.value.keptNodeIds)
            : null;
          const keptEdgeIdSet = filteredGraphRes.ok
            ? new Set(filteredGraphRes.value.keptEdgeIds)
            : null;
          const clonedGraphNodes = keptNodeIdSet
            ? sourceCase.graphNodes.filter((n) => keptNodeIdSet.has(n.id))
            : sourceCase.graphNodes;
          const clonedGraphEdges = keptEdgeIdSet
            ? sourceCase.graphEdges.filter((e) => keptEdgeIdSet.has(e.id))
            : sourceCase.graphEdges;

          const clonedCase: CaseRecord = {
            ...sourceCase,
            id: newCaseId,
            title: plan.newTitle,
            createdAtIso: copiedAtIso,
            updatedAtIso: copiedAtIso,
            revision: 1,
            evidences: clonedEvidences,
            documents: clonedDocuments,
            timelineEvents: sourceCase.timelineEvents.filter(keepItem),
            actors: sourceCase.actors.filter(keepItem),
            agreements: sourceCase.agreements.filter(keepItem),
            transactions: sourceCase.transactions.filter(keepItem),
            claims: (sourceCase.claims ?? []).filter(keepItem),
            deadlines: sourceCase.deadlines.filter(keepItem),
            lawRefs: sourceCase.lawRefs.filter(keepItem),
            messages: sourceCase.messages.filter(keepItem),
            graphNodes: clonedGraphNodes,
            graphEdges: clonedGraphEdges,
            shares: [],
            aiConsultantSessions: plan.includeAiChatHistory
              ? sourceCase.aiConsultantSessions
              : undefined,
            activeAiConsultantSessionId: plan.includeAiChatHistory
              ? sourceCase.activeAiConsultantSessionId
              : undefined,
            aiConsultantThread: plan.includeAiChatHistory ? sourceCase.aiConsultantThread : [],
            copiedFromCaseId: sourceCase.id,
            copiedAtIso,
          };

          const nextHeader: VaultKeyHeader = {
            ...header,
            headerRevision: (header.headerRevision ?? 1) + 1,
            wrappedCaseKeysByMvk: { ...header.wrappedCaseKeysByMvk, [newCaseId]: wrapCk.value },
            updatedAtIso: copiedAtIso,
          };
          keyRingRef.current.caseKeys.set(newCaseId, newCaseKey);
          await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, nextHeader);
          await persistCaseEncrypted(clonedCase, nextHeader);
          bridge.headerRef.current = nextHeader;
          casesRef.current = [...casesRef.current, clonedCase];
          setHeader(nextHeader);
          setCases((prev) => [...prev, clonedCase]);
          void sync.pushEncryptedVaultKeyHeader('case-deep-copy', nextHeader);
          setPct(100);

          setNoticeBanner({
            tone: 'info',
            message:
              missingBlobKeys.length > 0
                ? `ワークスペース「${plan.newTitle}」を完全コピーしました（原本 ${writtenBlobKeys.length} 件・未回収 ${missingBlobKeys.length} 件）。`
                : `ワークスペース「${plan.newTitle}」を完全コピーしました（全 ${writtenBlobKeys.length} 件の原本ファイルを独立再暗号化済）。`,
          });

          return {
            ok: true,
            value: {
              newCaseId,
              sourceCaseId: sourceCase.id,
              newTitle: plan.newTitle,
              copiedAtIso,
              copiedBlobCount: writtenBlobKeys.length,
              missingBlobKeys,
              estimatedAddedBytes: plan.estimatedAddedBytes,
            },
          };
        },
      );
    },
    [
      header,
      casesRef,
      bridge.headerRef,
      keyRingRef,
      downloadEncryptedBlobFromCloud,
      persistCaseEncrypted,
      sync,
      runTrackedTask,
      setHeader,
      setCases,
      setNoticeBanner,
    ],
  );

  const updateCaseMeta = useCallback(
    async (
      patch: Partial<
        Pick<
          CaseRecord,
          | 'title'
          | 'disputeType'
          | 'summary'
          | 'targetCourtName'
          | 'targetCourtKind'
          | 'targetCourtPrefecture'
          | 'targetCourtPostageHintYen'
          | 'targetCourtJurisdictionMemo'
          | 'targetCourtSource'
          | 'certifiedMailDraft'
          | 'eCertifiedMailDraft'
          | 'enforcementMemo'
          | 'hearingCheatSheet'
          | 'preferredStorageProvider'
        >
      >,
    ) => {
      await commitActiveCase((c) => ({ ...c, ...patch }), '事案基本情報を暗号化保存中');
    },
    [commitActiveCase],
  );

  const updateCaseWorkspaceSheets = useCallback(
    async (workspaceSheets: readonly WorkspaceSheet[], activeWorkspaceSheetId: string) => {
      await commitActiveCase(
        (c) => ({
          ...c,
          workspaceSheets: [...workspaceSheets],
          activeWorkspaceSheetId,
        }),
        'ワークスペースのシート構成を暗号化保存中',
      );
    },
    [commitActiveCase],
  );

  const setCasePreferredStorageProvider = useCallback(
    async (caseId: string, provider: StorageProviderId | null) => {
      if (!header) return;
      const target = casesRef.current.find((c) => c.id === caseId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      const updated: CaseRecord = {
        ...target,
        preferredStorageProvider: provider ?? undefined,
        updatedAtIso: nowIso,
        revision: target.revision + 1,
      };
      setCases((prev) => prev.map((c) => (c.id === caseId ? updated : c)));
      await persistCaseEncrypted(updated, header);
      setNoticeBanner({
        tone: 'info',
        message: provider
          ? `事案の優先クラウド保存先を「${provider}」へ上書き設定しました（残量不足時は自動的に他クラウドへフェイルオーバーします）。`
          : '事案の優先クラウド保存先を全体既定の優先順へ戻しました。',
      });
    },
    [header, casesRef, setCases, persistCaseEncrypted, setNoticeBanner],
  );

  const cryptographicShredCase = useCallback(
    async (caseId: string): Promise<Result<true>> => {
      if (!header) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: '金庫が未初期化です。' } };
      }
      if (cases.length <= 1) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '最後の1事案は暗号学的シュレッディングできません。',
          },
        };
      }
      return runTrackedTask(
        '対象事案のCase Key破棄および暗号化領域を完全消去中',
        async (setPct) => {
          const ck = keyRingRef.current.caseKeys.get(caseId);
          if (ck) {
            zeroizeBytes(ck);
            keyRingRef.current.caseKeys.delete(caseId);
          }
          const nextWrapped = { ...header.wrappedCaseKeysByMvk };
          delete nextWrapped[caseId];
          const existingShredded = header.shreddedCaseIds ?? [];
          const nextShredded = existingShredded.includes(caseId)
            ? existingShredded
            : [...existingShredded, caseId];
          const nextHeader: VaultKeyHeader = {
            ...header,
            headerRevision: (header.headerRevision ?? 1) + 1,
            shreddedCaseIds: nextShredded,
            wrappedCaseKeysByMvk: nextWrapped,
            updatedAtIso: new Date().toISOString(),
          };
          await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, nextHeader);
          await indexedDbVaultStore.remove('kv', `${IDB_KEY_CASE_PREFIX}${caseId}`);
          setPct(60);

          const target = cases.find((c) => c.id === caseId);
          if (target) {
            for (const ev of target.evidences) {
              if (ev.storageBlobKey) {
                await indexedDbVaultStore.remove('blobs', ev.storageBlobKey);
              }
            }
            for (const doc of target.documents) {
              if (doc.officeBlobKey) {
                await indexedDbVaultStore.remove('blobs', doc.officeBlobKey);
              }
            }
          }
          if (
            (header.operationMode === 'owner-firebase' ||
              header.operationMode === 'byo-firebase') &&
            firebaseUser
          ) {
            let remoteDeleteFailed = false;
            try {
              await runtime.b06Firebase.deleteCaseChunks(firebaseUser.uid, caseId);
            } catch {
              remoteDeleteFailed = true;
            }
            void remoteDeleteFailed;
          }
          const remaining = cases.filter((c) => c.id !== caseId);
          bridge.headerRef.current = nextHeader;
          casesRef.current = remaining;
          setHeader(nextHeader);
          setCases(remaining);
          if (activeCaseId === caseId) setActiveCaseId(remaining[0]?.id ?? '');
          void sync.pushEncryptedVaultKeyHeader('case-shred', nextHeader);
          setPct(100);
          setNoticeBanner({
            tone: 'info',
            message:
              '事案の独立暗号鍵（Case Key）を破棄し、復元不能化（暗号学的シュレッディング）を完了しました。',
          });
          return { ok: true, value: true };
        },
      );
    },
    [
      header,
      cases,
      casesRef,
      bridge.headerRef,
      activeCaseId,
      firebaseUser,
      keyRingRef,
      runtime,
      sync,
      runTrackedTask,
      setHeader,
      setCases,
      setActiveCaseId,
      setNoticeBanner,
    ],
  );

  // ============================================================================
  // Module 1: Evidence Ingestion, Non-Destructive Recipe & Decryption
  // ============================================================================

  const ingestEvidenceFile = useCallback(
    async (params: {
      file: File;
      title: string;
      category: EvidenceRecord['category'];
      groupKey?: string;
      branchIndex?: number;
      ocrText?: string;
    }): Promise<Result<{ evidence: EvidenceRecord; duplicateOfId?: string }>> => {
      if (!header || !activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象事案が選択されていません。' },
        };
      }
      const ck = keyRingRef.current.caseKeys.get(activeCase.id);
      if (!ck) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '事案鍵が取得できません。' },
        };
      }

      return runTrackedTask(
        `${params.file.name} のハッシュ検証・暗号化保全を実行中`,
        async (setPct) => {
          const bytes = new Uint8Array(await params.file.arrayBuffer());
          setPct(25);
          const hashRes = await defaultCryptoWorkerClient.computeDualHashAsync(bytes);
          if (!hashRes.ok) return hashRes;

          const matchedDuplicate = activeCase.evidences.find((e) =>
            dualHashDigestEngine.constantTimeEqualHex(e.hashes.sha256, hashRes.value.sha256),
          );
          const dup = {
            isDuplicate: Boolean(matchedDuplicate),
            matchedEvidenceId: matchedDuplicate?.id,
          };

          let isPasswordProtectedPdf = false;
          if (
            params.file.type === 'application/pdf' ||
            params.file.name.toLowerCase().endsWith('.pdf')
          ) {
            isPasswordProtectedPdf =
              await defaultCourtExportGenerator.detectPdfPasswordProtected(bytes);
          }
          setPct(50);

          const nextIdRes = formatNextUnifiedId(
            'E',
            activeCase.evidences.map((e) => e.id),
          );
          if (!nextIdRes.ok) return nextIdRes;
          const evidenceId = nextIdRes.value;

          const blobKey = `blob_${activeCase.id}_${evidenceId}`;
          const blobAad = makeAad(
            header.tenantUid,
            'case',
            activeCase.id,
            'evidence-blob',
            evidenceId,
            1,
          );
          const encBlob = encryptCascadeCanonical(
            bytes,
            ck,
            blobAad,
            browserCsprng,
            BLOB_BLOCK_SIZE_BYTES,
          );
          if (!encBlob.ok) return encBlob;
          await indexedDbVaultStore.set('blobs', blobKey, encBlob.value);
          setPct(70);

          let resolvedProvider: StorageProviderId = 'indexeddb-local';
          let resolvedCloudRef: string | undefined;
          const threshold =
            globalDataRef.current.largeBinaryOffloadThresholdBytes ??
            DEFAULT_OFFLOAD_THRESHOLD_BYTES;
          if (header.operationMode !== 'local' && bytes.byteLength >= threshold) {
            const preferredCloudProvider = activeCase.preferredStorageProvider
              ? toCloudProviderId(activeCase.preferredStorageProvider)
              : undefined;
            const routeRes = multiCloudStorageRouter.selectRoute(
              bytes.byteLength,
              buildCurrentProviderQuotas(),
              preferredCloudProvider,
            );
            if (routeRes.ok) {
              const candidates = [routeRes.value.primaryProvider, ...routeRes.value.fallbackChain]
                .map(fromCloudProviderId)
                .filter((p) => p !== 'indexeddb-local');
              for (const candidate of candidates) {
                const uploaded = await uploadEncryptedBlobToCloud(
                  candidate,
                  blobKey,
                  encBlob.value,
                );
                if (uploaded.ok) {
                  resolvedProvider = candidate;
                  resolvedCloudRef = uploaded.value.cloudFileRef;
                  break;
                }
              }
            }
          }
          setPct(85);

          const record: EvidenceRecord = {
            id: evidenceId,
            title: params.title.trim() || params.file.name,
            category: params.category,
            fileName: params.file.name,
            mimeType: params.file.type || 'application/octet-stream',
            sizeBytes: bytes.byteLength,
            hashes: hashRes.value,
            storageProvider: resolvedProvider,
            storageBlobKey: blobKey,
            cloudFileRef: resolvedCloudRef,
            isPasswordProtectedPdf,
            groupKey: params.groupKey?.trim() || undefined,
            branchIndex: params.branchIndex,
            ocrText: params.ocrText ?? '',
            subAnchors: [],
            recipe: {
              evidenceId,
              stripExifOnExport: true,
              layoutMode: 'raw-a4-sequential',
              redactions: [],
              highlights: [],
            },
            recordedAtIso: new Date().toISOString(),
          };

          await commitActiveCase((c) => ({ ...c, evidences: [...c.evidences, record] }));
          setPct(100);
          if (isPasswordProtectedPdf) {
            setNoticeBanner({
              tone: 'warn',
              message: `${evidenceId} はパスワード保護PDFです。原本として保全しましたが、提出PDF加工前にロック解除版をご用意ください。`,
            });
          } else if (dup.isDuplicate) {
            setNoticeBanner({
              tone: 'warn',
              message: `同一ハッシュのファイルが既に ${dup.matchedEvidenceId} として登録済みですが、新規 ${evidenceId} としても記録しました。`,
            });
          } else if (resolvedProvider !== 'indexeddb-local') {
            setNoticeBanner({
              tone: 'info',
              message: `${evidenceId} の大容量暗号化バイナリを ${resolvedProvider} へ自動分離保存しました（Firestore無料枠保護）。`,
            });
          }
          return { ok: true, value: { evidence: record, duplicateOfId: dup.matchedEvidenceId } };
        },
      );
    },
    [
      header,
      activeCase,
      keyRingRef,
      globalDataRef,
      commitActiveCase,
      runTrackedTask,
      buildCurrentProviderQuotas,
      uploadEncryptedBlobToCloud,
      setNoticeBanner,
    ],
  );

  const updateEvidenceRecipe = useCallback(
    async (evidenceId: string, recipe: PresentationRecipe, ocrText?: string) => {
      await commitActiveCase(
        (c) => ({
          ...c,
          evidences: c.evidences.map((e) =>
            e.id === evidenceId
              ? { ...e, recipe, ocrText: ocrText !== undefined ? ocrText : e.ocrText }
              : e,
          ),
        }),
        `${evidenceId} の非破壊加工レシピを暗号化保存中`,
      );
    },
    [commitActiveCase],
  );

  const getDecryptedEvidenceBytes = useCallback(
    async (
      evidenceId: string,
    ): Promise<
      Result<{ readonly bytes: Uint8Array; readonly mimeType: string; readonly fileName: string }>
    > => {
      if (!header || !activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象事案が選択されていません。' },
        };
      }
      const ev = activeCase.evidences.find((e) => e.id === evidenceId);
      if (!ev) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: `証跡 ${evidenceId} が見つかりません。` },
        };
      }
      const ck = keyRingRef.current.caseKeys.get(activeCase.id);
      if (!ck) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '事案鍵が取得できません。' },
        };
      }
      let envelope: CascadeEnvelope | undefined;
      if (ev.storageBlobKey) {
        const blobRes = await indexedDbVaultStore.get<CascadeEnvelope>('blobs', ev.storageBlobKey);
        if (blobRes.ok && blobRes.value) {
          envelope = blobRes.value;
        }
      }
      if (!envelope && ev.storageProvider !== 'indexeddb-local' && ev.cloudFileRef) {
        const remoteRes = await downloadEncryptedBlobFromCloud(ev.storageProvider, ev.cloudFileRef);
        if (!remoteRes.ok) {
          return remoteRes;
        }
        envelope = remoteRes.value;
        if (ev.storageBlobKey) {
          await indexedDbVaultStore.set('blobs', ev.storageBlobKey, envelope);
        }
      }
      if (!envelope) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: `${evidenceId} の暗号化バイナリがローカルにもクラウドにも見つかりません。`,
          },
        };
      }
      const aad = makeAad(header.tenantUid, 'case', activeCase.id, 'evidence-blob', ev.id, 1);
      const decRes = decryptCascadeCompat(envelope, ck, aad);
      if (!decRes.ok) return decRes;
      return {
        ok: true,
        value: {
          bytes: decRes.value,
          mimeType: ev.mimeType,
          fileName: ev.fileName,
        },
      };
    },
    [header, activeCase, keyRingRef, downloadEncryptedBlobFromCloud],
  );

  const addSubAnchorToEvidence = useCallback(
    async (evidenceId: string, bookmark: Omit<SubAnchorBookmark, 'id'>) => {
      await commitActiveCase(
        (c) => ({
          ...c,
          evidences: c.evidences.map((e) =>
            e.id === evidenceId
              ? {
                  ...e,
                  subAnchors: [
                    ...e.subAnchors,
                    { ...bookmark, id: `sa_${Date.now().toString(36)}` },
                  ],
                }
              : e,
          ),
        }),
        `${evidenceId} へサブアンカーを保存中`,
      );
    },
    [commitActiveCase],
  );

  // ============================================================================
  // Backlink Impact & Trash Lifecycle
  // ============================================================================

  const computeImpactedBacklinkIdsForCase = useCallback(
    (targetCase: CaseRecord, entityId: string): readonly string[] => {
      const impacted = new Set<string>();
      for (const doc of targetCase.documents) {
        if (doc.softDeleted || doc.id === entityId) continue;
        if (
          doc.linkedRefs.some((r) => r.startsWith(entityId)) ||
          extractUnifiedRefsFromText(doc.content).some((r) => r.baseId === entityId)
        ) {
          impacted.add(doc.id);
        }
      }
      for (const ev of targetCase.timelineEvents) {
        if (ev.softDeleted || ev.id === entityId) continue;
        if (
          ev.linkedRefs.some((r) => r.startsWith(entityId)) ||
          ev.involvedActorIds.includes(entityId) ||
          extractUnifiedRefsFromText(ev.description).some((r) => r.baseId === entityId)
        ) {
          impacted.add(ev.id);
        }
      }
      for (const tx of targetCase.transactions) {
        if (tx.softDeleted || tx.id === entityId) continue;
        if (
          tx.agreementId === entityId ||
          tx.payerActorId === entityId ||
          tx.payeeActorId === entityId ||
          tx.evidenceRef?.startsWith(entityId) ||
          tx.messageRef?.startsWith(entityId)
        ) {
          impacted.add(tx.id);
        }
      }
      for (const agr of targetCase.agreements) {
        if (agr.softDeleted || agr.id === entityId) continue;
        if (
          agr.payerActorId === entityId ||
          agr.payeeActorId === entityId ||
          agr.basisEvidenceId === entityId
        ) {
          impacted.add(agr.id);
        }
      }
      for (const clm of targetCase.claims ?? []) {
        if (clm.softDeleted || clm.claimId === entityId) continue;
        if (clm.linkedRefs.some((r) => r.startsWith(entityId))) {
          impacted.add(clm.claimId);
        }
      }
      for (const ddl of targetCase.deadlines) {
        if (ddl.softDeleted || ddl.id === entityId) continue;
        if (ddl.originEventId === entityId || ddl.lawRef?.startsWith(entityId)) {
          impacted.add(ddl.id);
        }
      }
      for (const edge of targetCase.graphEdges) {
        if (
          edge.sourceId === entityId ||
          edge.targetId === entityId ||
          edge.basisRefs.some((r) => r.startsWith(entityId))
        ) {
          impacted.add(edge.id);
        }
      }
      return [...impacted];
    },
    [],
  );

  const listCaseTrashItems = useCallback((): readonly TrashItemSummary[] => {
    if (!activeCase) return [];
    const items: TrashItemSummary[] = [];
    const pushItem = (
      entityKind: TrashableEntityKind,
      entityId: string,
      title: string,
      deletedAtIso: string | null | undefined,
    ) => {
      items.push({
        entityKind,
        entityId,
        title,
        deletedAtIso: deletedAtIso ?? null,
        backlinkCount: computeImpactedBacklinkIdsForCase(activeCase, entityId).length,
      });
    };

    for (const ev of activeCase.evidences) {
      if (ev.softDeleted) pushItem('evidence', ev.id, ev.title, ev.deletedAtIso);
    }
    for (const doc of activeCase.documents) {
      if (doc.softDeleted) pushItem('document', doc.id, doc.title, doc.deletedAtIso);
    }
    for (const evt of activeCase.timelineEvents) {
      if (evt.softDeleted) pushItem('event', evt.id, evt.title, evt.deletedAtIso);
    }
    for (const act of activeCase.actors) {
      if (act.softDeleted) {
        pushItem(
          'actor',
          act.id,
          livePseudonymMode ? act.aliasName : `${act.realName} (${act.aliasName})`,
          act.deletedAtIso,
        );
      }
    }
    for (const agr of activeCase.agreements) {
      if (agr.softDeleted) pushItem('agreement', agr.id, agr.title, agr.deletedAtIso);
    }
    for (const tx of activeCase.transactions) {
      if (tx.softDeleted) {
        pushItem(
          'transaction',
          tx.id,
          `¥${tx.amountYen.toLocaleString()} ${tx.memo ?? tx.kind}`.trim(),
          tx.deletedAtIso,
        );
      }
    }
    for (const clm of activeCase.claims ?? []) {
      if (clm.softDeleted) pushItem('claim', clm.claimId, clm.title, clm.updatedAtIso);
    }
    for (const ddl of activeCase.deadlines) {
      if (ddl.softDeleted) pushItem('deadline', ddl.id, ddl.title, ddl.deletedAtIso);
    }
    for (const law of activeCase.lawRefs) {
      if (law.softDeleted) {
        pushItem(
          'law',
          law.snapshot.lawRefId,
          `${law.snapshot.lawTitle} ${law.snapshot.articleNum}`,
          law.deletedAtIso,
        );
      }
    }

    items.sort((left, right) => {
      if (left.deletedAtIso !== null && right.deletedAtIso === null) return -1;
      if (left.deletedAtIso === null && right.deletedAtIso !== null) return 1;
      if (
        left.deletedAtIso !== null &&
        right.deletedAtIso !== null &&
        left.deletedAtIso !== right.deletedAtIso
      ) {
        return right.deletedAtIso.localeCompare(left.deletedAtIso);
      }
      return left.entityId.localeCompare(right.entityId);
    });
    return items;
  }, [activeCase, livePseudonymMode, computeImpactedBacklinkIdsForCase]);

  const transitionEntityTrashState = useCallback(
    async (params: {
      readonly entityKind: TrashableEntityKind;
      readonly entityId: string;
      readonly action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete';
    }): Promise<
      Result<{
        readonly entityKind: TrashableEntityKind;
        readonly entityId: string;
        readonly impactedBacklinkIds: readonly string[];
      }>
    > => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'アクティブ事案が選択されていません。' },
        };
      }
      const entityId = params.entityId.trim();
      if (!entityId) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象エンティティIDが空です。' },
        };
      }

      const findEntityState = (
        c: CaseRecord,
      ): { readonly exists: boolean; readonly softDeleted: boolean; readonly blobKey?: string } => {
        switch (params.entityKind) {
          case 'evidence': {
            const target = c.evidences.find((e) => e.id === entityId);
            return {
              exists: Boolean(target),
              softDeleted: Boolean(target?.softDeleted),
              blobKey: target?.storageBlobKey,
            };
          }
          case 'document': {
            const target = c.documents.find((d) => d.id === entityId);
            return {
              exists: Boolean(target),
              softDeleted: Boolean(target?.softDeleted),
              blobKey: target?.officeBlobKey,
            };
          }
          case 'event': {
            const target = c.timelineEvents.find((e) => e.id === entityId);
            return { exists: Boolean(target), softDeleted: Boolean(target?.softDeleted) };
          }
          case 'actor': {
            const target = c.actors.find((a) => a.id === entityId);
            return { exists: Boolean(target), softDeleted: Boolean(target?.softDeleted) };
          }
          case 'agreement': {
            const target = c.agreements.find((a) => a.id === entityId);
            return { exists: Boolean(target), softDeleted: Boolean(target?.softDeleted) };
          }
          case 'transaction': {
            const target = c.transactions.find((t) => t.id === entityId);
            return { exists: Boolean(target), softDeleted: Boolean(target?.softDeleted) };
          }
          case 'claim': {
            const target = (c.claims ?? []).find((cl) => cl.claimId === entityId);
            return { exists: Boolean(target), softDeleted: Boolean(target?.softDeleted) };
          }
          case 'deadline': {
            const target = c.deadlines.find((d) => d.id === entityId);
            return { exists: Boolean(target), softDeleted: Boolean(target?.softDeleted) };
          }
          case 'law': {
            const target = c.lawRefs.find((l) => l.snapshot.lawRefId === entityId);
            return { exists: Boolean(target), softDeleted: Boolean(target?.softDeleted) };
          }
          case 'context': {
            const target = (c.contexts ?? []).find((ctx) => ctx.id === entityId);
            return { exists: Boolean(target), softDeleted: Boolean(target?.softDeleted) };
          }
        }
      };

      const state = findEntityState(activeCase);
      if (!state.exists) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: `${entityId} が見つかりません。` },
        };
      }
      if (params.action === 'permanently-delete' && !state.softDeleted) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '通常状態のデータは直接完全消去できません。先にゴミ箱へ移動してください。',
          },
        };
      }

      const impactedBacklinkIds = computeImpactedBacklinkIdsForCase(activeCase, entityId);
      const nowIso = new Date().toISOString();

      if (params.action === 'move-to-trash' && state.softDeleted) {
        return {
          ok: true,
          value: { entityKind: params.entityKind, entityId, impactedBacklinkIds },
        };
      }
      if (params.action === 'restore-from-trash' && !state.softDeleted) {
        return {
          ok: true,
          value: { entityKind: params.entityKind, entityId, impactedBacklinkIds },
        };
      }

      const taskLabel =
        params.action === 'move-to-trash'
          ? `${entityId} をゴミ箱へ移動中`
          : params.action === 'restore-from-trash'
            ? `${entityId} をゴミ箱から復元中`
            : `${entityId} を完全消去中`;

      const applyFlag = <
        T extends { readonly softDeleted?: boolean; readonly deletedAtIso?: string | null },
      >(
        item: T,
      ): T => ({
        ...item,
        softDeleted: params.action === 'move-to-trash',
        deletedAtIso: params.action === 'move-to-trash' ? nowIso : null,
      });

      await commitActiveCase((c) => {
        const syncGraphNodes = (base: CaseRecord): CaseRecord => {
          if (params.action === 'permanently-delete') {
            const removedNodeIds = new Set<string>([entityId]);
            for (const n of base.graphNodes) {
              if (n.refId === entityId || n.id === entityId) removedNodeIds.add(n.id);
            }
            return {
              ...base,
              graphNodes: base.graphNodes.filter((n) => !removedNodeIds.has(n.id)),
              graphEdges: base.graphEdges.filter((e) => !edgeTouchesNodeId(e, removedNodeIds)),
            };
          }
          return {
            ...base,
            graphNodes: base.graphNodes.map((n) =>
              n.refId === entityId
                ? {
                    ...n,
                    softDeleted: params.action === 'move-to-trash',
                    deletedAtIso: params.action === 'move-to-trash' ? nowIso : null,
                  }
                : n,
            ),
          };
        };

        switch (params.entityKind) {
          case 'evidence':
            return syncGraphNodes({
              ...c,
              evidences:
                params.action === 'permanently-delete'
                  ? c.evidences.filter((e) => e.id !== entityId)
                  : c.evidences.map((e) => (e.id === entityId ? applyFlag(e) : e)),
            });
          case 'document':
            return syncGraphNodes({
              ...c,
              documents:
                params.action === 'permanently-delete'
                  ? c.documents.filter((d) => d.id !== entityId)
                  : c.documents.map((d) => (d.id === entityId ? applyFlag(d) : d)),
            });
          case 'event':
            return syncGraphNodes({
              ...c,
              timelineEvents:
                params.action === 'permanently-delete'
                  ? c.timelineEvents.filter((e) => e.id !== entityId)
                  : c.timelineEvents.map((e) => (e.id === entityId ? applyFlag(e) : e)),
            });
          case 'actor':
            return syncGraphNodes({
              ...c,
              actors:
                params.action === 'permanently-delete'
                  ? c.actors.filter((a) => a.id !== entityId)
                  : c.actors.map((a) => (a.id === entityId ? applyFlag(a) : a)),
            });
          case 'agreement':
            return syncGraphNodes({
              ...c,
              agreements:
                params.action === 'permanently-delete'
                  ? c.agreements.filter((a) => a.id !== entityId)
                  : c.agreements.map((a) => (a.id === entityId ? applyFlag(a) : a)),
            });
          case 'transaction':
            return syncGraphNodes({
              ...c,
              transactions:
                params.action === 'permanently-delete'
                  ? c.transactions.filter((t) => t.id !== entityId)
                  : c.transactions.map((t) => (t.id === entityId ? applyFlag(t) : t)),
            });
          case 'claim':
            return syncGraphNodes({
              ...c,
              claims:
                params.action === 'permanently-delete'
                  ? (c.claims ?? []).filter((cl) => cl.claimId !== entityId)
                  : (c.claims ?? []).map((cl) =>
                      cl.claimId === entityId
                        ? {
                            ...cl,
                            softDeleted: params.action === 'move-to-trash',
                            updatedAtIso: nowIso,
                          }
                        : cl,
                    ),
            });
          case 'deadline':
            return syncGraphNodes({
              ...c,
              deadlines:
                params.action === 'permanently-delete'
                  ? c.deadlines.filter((d) => d.id !== entityId)
                  : c.deadlines.map((d) => (d.id === entityId ? applyFlag(d) : d)),
            });
          case 'law':
            return syncGraphNodes({
              ...c,
              lawRefs:
                params.action === 'permanently-delete'
                  ? c.lawRefs.filter((l) => !matchesLawRecordId(l, entityId))
                  : c.lawRefs.map((l) => (matchesLawRecordId(l, entityId) ? applyFlag(l) : l)),
            });
          case 'context':
            return syncGraphNodes({
              ...c,
              contexts:
                params.action === 'permanently-delete'
                  ? (c.contexts ?? []).filter((ctx) => ctx.id !== entityId)
                  : (c.contexts ?? []).map((ctx) => (ctx.id === entityId ? applyFlag(ctx) : ctx)),
            });
        }
      }, taskLabel);

      if (params.action === 'permanently-delete' && state.blobKey) {
        await indexedDbVaultStore.remove('blobs', state.blobKey);
      }

      return {
        ok: true,
        value: { entityKind: params.entityKind, entityId, impactedBacklinkIds },
      };
    },
    [activeCase, commitActiveCase, computeImpactedBacklinkIdsForCase],
  );

  const softDeleteGraphNode = useCallback(
    async (
      nodeId: string,
    ): Promise<
      CommonResult<{ readonly targetRefId: string; readonly entityKind: string | null }>
    > => {
      const currentCase = casesRef.current.find((c) => c.id === (activeCase?.id ?? ''));
      if (!currentCase) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: 'アクティブな事案が選択されていません。' },
        };
      }
      const nowIso = new Date().toISOString();
      const res = softDeleteCaseNodeToTrash(currentCase, nodeId, nowIso);
      if (!res.ok) return res;
      await commitActiveCase((c) => {
        const applied = softDeleteCaseNodeToTrash(c, nodeId, nowIso);
        return applied.ok ? applied.value.nextCase : c;
      }, `${res.value.targetRefId} をゴミ箱へ移動中`);
      setNoticeBanner({
        tone: 'info',
        message: `${res.value.targetRefId} をゴミ箱へ移動しました（関連エッジは非破壊保持されています）。「ゴミ箱」からいつでも復元できます。`,
      });
      return {
        ok: true,
        value: { targetRefId: res.value.targetRefId, entityKind: res.value.entityKind },
      };
    },
    [activeCase?.id, casesRef, commitActiveCase, setNoticeBanner],
  );

  const restoreTrashNode = useCallback(
    async (nodeId: string): Promise<CommonResult<true>> => {
      const currentCase = casesRef.current.find((c) => c.id === (activeCase?.id ?? ''));
      if (!currentCase) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: 'アクティブな事案が選択されていません。' },
        };
      }
      const res = restoreTrashNodeInCase(currentCase, nodeId);
      if (!res.ok) return res;
      await commitActiveCase((c) => {
        const applied = restoreTrashNodeInCase(c, nodeId);
        return applied.ok ? applied.value : c;
      }, 'ゴミ箱からノードを復元中');
      setNoticeBanner({
        tone: 'info',
        message: 'ゴミ箱からノードをキャンバスへ復元しました。',
      });
      return { ok: true, value: true };
    },
    [activeCase?.id, casesRef, commitActiveCase, setNoticeBanner],
  );

  const permanentlyDeleteTrashItemWithPassphrase = useCallback(
    async (params: {
      readonly entityKind: FullTrashEntityKind;
      readonly entityId: string;
      readonly passphrase: string;
    }): Promise<CommonResult<{ readonly removedBlobEvidenceId?: string }>> => {
      const currentCase = casesRef.current.find((c) => c.id === (activeCase?.id ?? ''));
      if (!currentCase) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: 'アクティブな事案が選択されていません。' },
        };
      }
      const evBlobKey =
        params.entityKind === 'evidence'
          ? currentCase.evidences.find((e) => e.id === params.entityId)?.storageBlobKey
          : params.entityKind === 'document'
            ? currentCase.documents.find((d) => d.id === params.entityId)?.officeBlobKey
            : undefined;

      const res = await permanentlyDeleteTrashItemWithVerification({
        caseRecord: currentCase,
        entityKind: params.entityKind,
        entityId: params.entityId,
        passphrase: params.passphrase,
        verifyPassphrase: verifyVaultMasterPassphrase,
      });
      if (!res.ok) return res;

      await commitActiveCase(() => res.value.nextCase, `${params.entityId} を完全消去中`);
      if (evBlobKey) {
        await indexedDbVaultStore.remove('blobs', evBlobKey);
      }
      setNoticeBanner({
        tone: 'info',
        message: `${params.entityId} をマスターパスフレーズ確認の上で完全消去しました。`,
      });
      return {
        ok: true,
        value: {
          ...(res.value.removedBlobEvidenceId !== undefined
            ? { removedBlobEvidenceId: res.value.removedBlobEvidenceId }
            : {}),
        },
      };
    },
    [activeCase?.id, casesRef, verifyVaultMasterPassphrase, commitActiveCase, setNoticeBanner],
  );

  const toggleSoftDeleteEvidence = useCallback(
    async (evidenceId: string, deleted: boolean) => {
      await transitionEntityTrashState({
        entityKind: 'evidence',
        entityId: evidenceId,
        action: deleted ? 'move-to-trash' : 'restore-from-trash',
      });
    },
    [transitionEntityTrashState],
  );

  // ============================================================================
  // Working Documents & Office Checkout / Checkin
  // ============================================================================

  const createWorkingDoc = useCallback(
    async (params: {
      title: string;
      docKind: WorkingDocumentRecord['docKind'];
      content?: string;
      externalUrl?: string;
      officeFileName?: string;
      officePreviewText?: string;
    }): Promise<WorkingDocumentRecord | null> => {
      if (!activeCase) return null;
      const idRes = formatNextUnifiedId(
        'DOC',
        activeCase.documents.map((d) => d.id),
      );
      if (!idRes.ok) return null;
      const nowIso = new Date().toISOString();
      const body = params.content ?? `# ${params.title}\n\n`;
      const doc: WorkingDocumentRecord = {
        id: idRes.value,
        title: params.title.trim() || '無題ドキュメント',
        docKind: params.docKind,
        content: body,
        externalUrl: params.externalUrl,
        officeFileName: params.officeFileName,
        officePreviewText: params.officePreviewText,
        versions: [{ version: 1, savedAtIso: nowIso, summary: '新規作成', content: body }],
        linkedRefs: extractUnifiedRefsFromText(body).map((r) => r.baseId),
        updatedAtIso: nowIso,
      };
      await commitActiveCase(
        (c) => ({ ...c, documents: [...c.documents, doc] }),
        `${doc.id} を作成中`,
      );
      return doc;
    },
    [activeCase, commitActiveCase],
  );

  const updateWorkingDocContent = useCallback(
    async (docId: string, content: string, versionSummary?: string) => {
      const nowIso = new Date().toISOString();
      const refs = Array.from(new Set(extractUnifiedRefsFromText(content).map((r) => r.baseId)));
      await commitActiveCase((c) => ({
        ...c,
        documents: c.documents.map((d) => {
          if (d.id !== docId) return d;
          const nextVersions = versionSummary
            ? [
                ...d.versions,
                {
                  version: d.versions.length + 1,
                  savedAtIso: nowIso,
                  summary: versionSummary,
                  content,
                },
              ]
            : d.versions;
          return { ...d, content, linkedRefs: refs, versions: nextVersions, updatedAtIso: nowIso };
        }),
      }));
    },
    [commitActiveCase],
  );

  const rollbackWorkingDocVersion = useCallback(
    async (docId: string, targetVersion: number): Promise<Result<true>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const targetDoc = activeCase.documents.find((d) => d.id === docId);
      if (!targetDoc) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の文書が見つかりません。' },
        };
      }
      const targetSnap = targetDoc.versions.find((v) => v.version === targetVersion);
      if (!targetSnap) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: `版 v${targetVersion} が存在しません。` },
        };
      }
      const nowIso = new Date().toISOString();
      const encoder = new TextEncoder();
      const revisions = targetDoc.versions.map((v) => {
        const hashRes = computeDualHashCanonical(encoder.encode(v.content));
        return {
          version: v.version,
          savedAtIso: v.savedAtIso,
          contentDigest: hashRes.ok
            ? hashRes.value
            : { sha256: '0'.repeat(64), sha512: '0'.repeat(128) },
          summary: v.summary,
          payload: { kind: 'markdown' as const, markdownBody: v.content },
        };
      });
      const d09Record: DocumentRecord = {
        documentId: targetDoc.id,
        title: targetDoc.title,
        format: 'markdown-canvas',
        currentVersion: targetDoc.versions.length,
        checkedOutAtIso: null,
        revisions,
      };
      const rolled = documentRevisionEngine.rollbackToVersion(d09Record, targetVersion, nowIso);
      if (!rolled.ok) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: rolled.error.message },
        };
      }
      await updateWorkingDocContent(
        docId,
        targetSnap.content,
        `v${targetVersion} へ非破壊巻き戻し（旧版保持）`,
      );
      setNoticeBanner({
        tone: 'info',
        message: `${docId} を v${targetVersion} の内容へ非破壊巻き戻ししました（全過去版は保持されています）。`,
      });
      return { ok: true, value: true };
    },
    [activeCase, updateWorkingDocContent, setNoticeBanner],
  );

  const importOfficeWorkingDoc = useCallback(
    async (file: File, previewText: string): Promise<Result<WorkingDocumentRecord>> => {
      if (!header || !activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const ck = keyRingRef.current.caseKeys.get(activeCase.id);
      if (!ck) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '事案鍵が取得できません。' },
        };
      }
      return runTrackedTask(`${file.name} を暗号化 Office 文書として取込中`, async (setPct) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        setPct(30);
        const hashRes = await defaultCryptoWorkerClient.computeDualHashAsync(bytes);
        if (!hashRes.ok) return hashRes;
        const idRes = formatNextUnifiedId(
          'DOC',
          activeCase.documents.map((d) => d.id),
        );
        if (!idRes.ok) return idRes;
        const docId = idRes.value;
        const blobKey = `office_${activeCase.id}_${docId}_v1`;
        const aad = makeAad(header.tenantUid, 'case', activeCase.id, 'office-doc', blobKey, 1);
        const enc = encryptCascadeCanonical(bytes, ck, aad, browserCsprng, BLOB_BLOCK_SIZE_BYTES);
        if (!enc.ok) return enc;
        await indexedDbVaultStore.set('blobs', blobKey, enc.value);
        setPct(75);
        const nowIso = new Date().toISOString();
        const body = `# ${file.name} 抽出テキスト（読取専用プレビュー）\n\n\`\`\`\n${previewText.slice(0, 6000)}\n\`\`\`\n`;
        const doc: WorkingDocumentRecord = {
          id: docId,
          title: file.name,
          docKind: 'office-checkout',
          content: body,
          officeFileName: file.name,
          officePreviewText: previewText,
          officeBlobKey: blobKey,
          officeMimeType: file.type || 'application/octet-stream',
          officeFileHash: hashRes.value,
          officeFileSizeBytes: bytes.byteLength,
          officeCheckedOutAtIso: null,
          versions: [
            {
              version: 1,
              savedAtIso: nowIso,
              summary: `初回取込 (SHA-256: ${hashRes.value.sha256.slice(0, 12)}…)`,
              content: body,
            },
          ],
          linkedRefs: [],
          updatedAtIso: nowIso,
        };
        await commitActiveCase((c) => ({ ...c, documents: [...c.documents, doc] }));
        setPct(100);
        return { ok: true, value: doc };
      });
    },
    [header, activeCase, keyRingRef, commitActiveCase, runTrackedTask],
  );

  const checkoutOfficeDoc = useCallback(
    async (docId: string): Promise<Result<true>> => {
      if (!header || !activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const doc = activeCase.documents.find((d) => d.id === docId);
      if (doc?.docKind !== 'office-checkout' || !doc.officeBlobKey) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'チェックアウト対象の暗号化 Office 文書が見つかりません。',
          },
        };
      }
      const ck = keyRingRef.current.caseKeys.get(activeCase.id);
      if (!ck) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '事案鍵が取得できません。' },
        };
      }
      const format: DocumentFormatKind = doc.officeFileName?.toLowerCase().endsWith('.xlsx')
        ? 'office-xlsx'
        : 'office-docx';
      const nowIso = new Date().toISOString();
      const d09Check = documentRevisionEngine.markOfficeCheckedOut(
        {
          documentId: doc.id,
          title: doc.title,
          format,
          currentVersion: doc.versions.length,
          checkedOutAtIso: doc.officeCheckedOutAtIso ?? null,
          revisions: [],
        },
        nowIso,
      );
      if (!d09Check.ok) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: d09Check.error.message } };
      }

      const blobRes = await indexedDbVaultStore.get<CascadeEnvelope>('blobs', doc.officeBlobKey);
      if (!blobRes.ok || !blobRes.value) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Office 暗号化バイナリが見つかりません。' },
        };
      }
      const aad = makeAad(
        header.tenantUid,
        'case',
        activeCase.id,
        'office-doc',
        doc.officeBlobKey,
        1,
      );
      const dec = decryptCascadeCompat(blobRes.value, ck, aad);
      if (!dec.ok) return dec;

      triggerBrowserDownload(
        dec.value,
        doc.officeFileName ?? `${doc.id}.docx`,
        doc.officeMimeType ?? 'application/octet-stream',
      );

      await commitActiveCase(
        (c) => ({
          ...c,
          documents: c.documents.map((d) =>
            d.id === docId ? { ...d, officeCheckedOutAtIso: nowIso, updatedAtIso: nowIso } : d,
          ),
        }),
        `${docId} をチェックアウト中`,
      );
      setNoticeBanner({
        tone: 'info',
        message: `${docId}（${doc.officeFileName}）を復号ダウンロードしてチェックアウトしました。編集後は再暗号化チェックインを実行してください。`,
      });
      return { ok: true, value: true };
    },
    [header, activeCase, keyRingRef, commitActiveCase, setNoticeBanner],
  );

  const checkinOfficeDoc = useCallback(
    async (
      docId: string,
      file: File,
      previewText: string,
      summary: string,
    ): Promise<Result<{ changedFromPrevious: boolean }>> => {
      if (!header || !activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const doc = activeCase.documents.find((d) => d.id === docId);
      if (doc?.docKind !== 'office-checkout') {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'チェックイン対象の Office 文書が見つかりません。',
          },
        };
      }
      const ck = keyRingRef.current.caseKeys.get(activeCase.id);
      if (!ck) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '事案鍵が取得できません。' },
        };
      }

      return runTrackedTask(`${docId} を再暗号化チェックイン中`, async (setPct) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        setPct(30);
        const hashRes = await defaultCryptoWorkerClient.computeDualHashAsync(bytes);
        if (!hashRes.ok) return hashRes;

        const nextVer = doc.versions.length + 1;
        const nextBlobKey = `office_${activeCase.id}_${doc.id}_v${nextVer}`;
        const nowIso = new Date().toISOString();
        const format: DocumentFormatKind = (doc.officeFileName ?? file.name)
          .toLowerCase()
          .endsWith('.xlsx')
          ? 'office-xlsx'
          : 'office-docx';
        const prevDigest = doc.officeFileHash ?? {
          sha256: '0'.repeat(64),
          sha512: '0'.repeat(128),
        };
        const d09Checkin = documentRevisionEngine.validateAndApplyOfficeCheckin(
          {
            documentId: doc.id,
            title: doc.title,
            format,
            currentVersion: doc.versions.length,
            checkedOutAtIso: doc.officeCheckedOutAtIso ?? null,
            revisions: [
              {
                version: doc.versions.length,
                savedAtIso: doc.updatedAtIso,
                contentDigest: prevDigest,
                summary: doc.versions[doc.versions.length - 1]?.summary ?? '前版',
                payload: { kind: 'office-blob', blobRef: doc.officeBlobKey ?? 'v1' },
              },
            ],
          },
          {
            newDigest: hashRes.value,
            newBlobRef: nextBlobKey,
            summary: summary.trim() || `v${nextVer} チェックイン`,
            checkedInAtIso: nowIso,
          },
        );
        if (!d09Checkin.ok) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: d09Checkin.error.message },
          };
        }

        const aad = makeAad(header.tenantUid, 'case', activeCase.id, 'office-doc', nextBlobKey, 1);
        const enc = encryptCascadeCanonical(bytes, ck, aad, browserCsprng, BLOB_BLOCK_SIZE_BYTES);
        if (!enc.ok) return enc;
        await indexedDbVaultStore.set('blobs', nextBlobKey, enc.value);
        setPct(80);

        const nextBody = `# ${file.name} 抽出テキスト（v${nextVer} チェックイン済）\n\n\`\`\`\n${previewText.slice(0, 6000)}\n\`\`\`\n`;
        await commitActiveCase((c) => ({
          ...c,
          documents: c.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  officeFileName: file.name,
                  officePreviewText: previewText,
                  officeBlobKey: nextBlobKey,
                  officeMimeType: file.type || d.officeMimeType,
                  officeFileHash: hashRes.value,
                  officeFileSizeBytes: bytes.byteLength,
                  officeCheckedOutAtIso: null,
                  content: nextBody,
                  versions: [
                    ...d.versions,
                    {
                      version: nextVer,
                      savedAtIso: nowIso,
                      summary: `${summary.trim() || 'チェックイン'} (SHA-256: ${hashRes.value.sha256.slice(0, 12)}…)`,
                      content: nextBody,
                    },
                  ],
                  updatedAtIso: nowIso,
                }
              : d,
          ),
        }));
        setPct(100);
        setNoticeBanner({
          tone: 'info',
          message: d09Checkin.value.changedFromPrevious
            ? `${docId} を v${nextVer} として再暗号化チェックインしました（旧版バイナリは履歴保全済）。`
            : `${docId} をチェックインしました（前版からハッシュ差分なし・チェックアウト解除）。`,
        });
        return { ok: true, value: { changedFromPrevious: d09Checkin.value.changedFromPrevious } };
      });
    },
    [header, activeCase, keyRingRef, commitActiveCase, runTrackedTask, setNoticeBanner],
  );

  const captureGoogleDocPdfSnapshot = useCallback(
    async (docId: string, pdfFile: File): Promise<Result<EvidenceRecord>> => {
      if (!activeCase || !header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const doc = activeCase.documents.find((d) => d.id === docId);
      if (doc?.docKind !== 'google-doc-link') {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Google Docs / Sheets リンク文書が見つかりません。',
          },
        };
      }
      const nowIso = new Date().toISOString();
      const res = await ingestEvidenceFile({
        file: pdfFile,
        title: `${doc.title}（Google Docs/Sheets PDFスナップショット ${nowIso.slice(0, 10)}）`,
        category: 'notice',
        ocrText: `Google Docs/Sheets PDFスナップショット原本保全\n元文書ID: ${doc.id}\n出典URL: ${doc.externalUrl ?? '未設定'}\n取得日時(UTC): ${nowIso}`,
      });
      if (!res.ok) return res;
      const snapshotEv: EvidenceRecord = { ...res.value.evidence, sourceDocId: doc.id };
      await commitActiveCase((c) => ({
        ...c,
        evidences: c.evidences.map((e) => (e.id === snapshotEv.id ? snapshotEv : e)),
        documents: c.documents.map((d) =>
          d.id === doc.id
            ? {
                ...d,
                snapshotEvidenceIds: [...(d.snapshotEvidenceIds ?? []), snapshotEv.id],
                updatedAtIso: nowIso,
              }
            : d,
        ),
      }));
      setNoticeBanner({
        tone: 'info',
        message: `${doc.id} の PDF スナップショットを不変原本 ${snapshotEv.id} として二重ハッシュ保全しました。`,
      });
      return { ok: true, value: snapshotEv };
    },
    [activeCase, header, ingestEvidenceFile, commitActiveCase, setNoticeBanner],
  );

  const promoteDocToImmutableEvidence = useCallback(
    async (docId: string): Promise<Result<EvidenceRecord>> => {
      if (!activeCase || !header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const doc = activeCase.documents.find((d) => d.id === docId);
      if (!doc) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の作成文書が見つかりません。' },
        };
      }
      const bytes = new TextEncoder().encode(doc.content);
      const file = new File([bytes], `${doc.id}_${doc.title}.md`, { type: 'text/markdown' });
      const res = await ingestEvidenceFile({
        file,
        title: `${doc.title}（提出固定スナップショット）`,
        category: 'notice',
        ocrText: doc.content,
      });
      if (!res.ok) return res;
      const promoted: EvidenceRecord = { ...res.value.evidence, sourceDocId: doc.id };
      await commitActiveCase((c) => ({
        ...c,
        evidences: c.evidences.map((e) => (e.id === promoted.id ? promoted : e)),
      }));
      return { ok: true, value: promoted };
    },
    [activeCase, header, ingestEvidenceFile, commitActiveCase],
  );

  // ============================================================================
  // Chat Import & Sender-to-Actor Linking
  // ============================================================================

  const linkChatSenderToActor = useCallback(
    async (
      senderRawName: string,
      actorId: string,
    ): Promise<Result<{ updatedMessageCount: number }>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const trimmedSender = senderRawName.trim();
      if (!trimmedSender || !actorId.trim()) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '発言者名と紐づけ先人物 ID を指定してください。',
          },
        };
      }
      const globalActor = globalData.actors.find((a) => a.id === actorId);
      const caseActor = activeCase.actors.find((a) => a.id === actorId);
      if (!globalActor && !caseActor) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: `人物マスタ ${actorId} が見つかりません。` },
        };
      }

      let updatedMessageCount = 0;
      const nowIso = new Date().toISOString();

      await commitActiveCase((c) => ({
        ...c,
        actors: caseActor
          ? c.actors.map((a) =>
              a.id === actorId
                ? {
                    ...a,
                    chatAliases: Array.from(new Set([...a.chatAliases, trimmedSender])),
                    updatedAtIso: nowIso,
                  }
                : a,
            )
          : c.actors,
        messages: c.messages.map((m) => {
          if (m.senderRaw.trim() === trimmedSender) {
            updatedMessageCount += 1;
            return { ...m, actorId };
          }
          return m;
        }),
      }));

      if (globalActor && !globalActor.chatAliases.includes(trimmedSender)) {
        await commitGlobalData((g) => ({
          ...g,
          actors: g.actors.map((a) =>
            a.id === actorId
              ? {
                  ...a,
                  chatAliases: Array.from(new Set([...a.chatAliases, trimmedSender])),
                  updatedAtIso: nowIso,
                }
              : a,
          ),
        }));
      }

      setNoticeBanner({
        tone: 'info',
        message: `発言者「${trimmedSender}」を ${actorId} へ名寄せ紐づけしました（対象発言 ${updatedMessageCount} 件）。`,
      });
      return { ok: true, value: { updatedMessageCount } };
    },
    [activeCase, globalData.actors, commitActiveCase, commitGlobalData, setNoticeBanner],
  );

  const importChatLog = useCallback(
    async (
      rawText: string,
      platform: ChatPlatform,
      threadId: string,
      tzOffsetMinutes = 540,
    ): Promise<Result<ChatDiffResult>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      return runTrackedTask('チャットログ解析および重複・改変差分を抽出中', async (setPct) => {
        const d11Platform: ChatPlatformKind = platform === 'csv' ? 'generic-csv' : platform;
        const parsed = multiChatDiffEngine.parseTranscript(rawText, d11Platform, tzOffsetMinutes);
        if (!parsed.ok) return { ok: false, error: toStoreError(parsed.error) };
        setPct(45);

        const existingThreadMsgs = activeCase.messages
          .filter((m) => m.threadId === threadId)
          .map((m) => ({
            messageId: m.id,
            occurredAtIso: m.occurredAtIso,
            sameSecondOrdinal: m.secondSeq,
            senderRawName: m.senderRaw,
            bodyText: m.body,
            contentFingerprint: m.fingerprint,
          }));

        const knownActors = [...globalData.actors, ...activeCase.actors]
          .filter((a) => !a.softDeleted)
          .map((a) => ({
            actorId: a.id,
            namesAndAliases: [a.realName, a.aliasName, ...a.chatAliases].filter(
              (s) => s.trim().length > 0,
            ),
          }));

        const diffRes = multiChatDiffEngine.diffAgainstExisting(
          existingThreadMsgs,
          parsed.value,
          knownActors,
        );
        if (!diffRes.ok) return { ok: false, error: toStoreError(diffRes.error) };
        setPct(75);

        const allocatedIds = activeCase.messages.map((m) => m.id);
        const addedRecords: CaseRecord['messages'][number][] = [];
        for (const incoming of diffRes.value.newMessages) {
          const dateYmd = incoming.occurredAtIso.slice(0, 10).replace(/-/g, '');
          const idRes = unifiedIdAndBacklinkEngine.allocateNextId(
            'message',
            allocatedIds,
            /^\d{8}$/.test(dateYmd) ? dateYmd : undefined,
          );
          if (!idRes.ok) return { ok: false, error: toStoreError(idRes.error) };
          allocatedIds.push(idRes.value);
          addedRecords.push({
            id: idRes.value,
            threadId,
            platform: d11Platform,
            occurredAtIso: incoming.occurredAtIso,
            secondSeq: incoming.sameSecondOrdinal,
            senderRaw: incoming.senderRawName,
            body: incoming.bodyText,
            fingerprint: incoming.contentFingerprint,
            status: 'active',
          });
        }

        const editedMap = new Map(
          diffRes.value.tamperedCandidates.map((e) => [e.existingMessageId, e.incomingText]),
        );
        const missingSet = new Set(diffRes.value.deletedCandidates.map((d) => d.existingMessageId));

        await commitActiveCase((c) => ({
          ...c,
          messages: [
            ...c.messages.map((m) => {
              if (editedMap.has(m.id)) return { ...m, status: 'edited' as const };
              if (missingSet.has(m.id)) return { ...m, status: 'missing-in-latest' as const };
              return m;
            }),
            ...addedRecords,
          ],
        }));
        setPct(100);

        const discoveredSenders = Array.from(
          new Set(parsed.value.map((m) => m.senderRawName).filter((s) => s.trim().length > 0)),
        );
        const mappedResult: ChatDiffResult = {
          added: addedRecords,
          skippedDuplicatesCount: diffRes.value.skippedDuplicateCount,
          edited: diffRes.value.tamperedCandidates.map((t) => ({
            existingId: t.existingMessageId,
            previousBody: t.beforeText,
            newBody: t.incomingText,
          })),
          missingFromUploadIds: diffRes.value.deletedCandidates.map((d) => d.existingMessageId),
          discoveredSenders,
          aliasSuggestions: diffRes.value.aliasSuggestions,
        };
        return { ok: true, value: mappedResult };
      });
    },
    [activeCase, globalData.actors, commitActiveCase, runTrackedTask],
  );

  // ============================================================================
  // Global Master Assets (GLK), Templates & Cross-Case Bidirectional Migration
  // ============================================================================

  const ingestGlobalEvidenceFile = useCallback(
    async (params: {
      file: File;
      title: string;
      category: EvidenceRecord['category'];
      ocrText?: string;
    }): Promise<Result<EvidenceRecord>> => {
      if (!header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '金庫が解錠されていません。' },
        };
      }
      const glk = keyRingRef.current.glk;
      if (!glk) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '共通マスタ鍵（GLK）が取得できません。' },
        };
      }
      return runTrackedTask(
        `共通基礎証跡 ${params.file.name} を GLK で暗号化保全中`,
        async (setPct) => {
          const bytes = new Uint8Array(await params.file.arrayBuffer());
          setPct(30);
          const hashRes = await defaultCryptoWorkerClient.computeDualHashAsync(bytes);
          if (!hashRes.ok) return hashRes;
          const allEvidenceIds = [
            ...(globalData.evidences ?? []).map((e) => e.id),
            ...cases.flatMap((c) => c.evidences.map((e) => e.id)),
          ];
          const nextIdRes = formatNextUnifiedId('E', allEvidenceIds);
          if (!nextIdRes.ok) return nextIdRes;
          const evidenceId = nextIdRes.value;
          const blobKey = `blob_GLOBAL_${evidenceId}`;
          const aad = makeAad(header.tenantUid, 'global', 'GLOBAL', 'evidence-blob', evidenceId, 1);
          const encBlob = encryptCascadeCanonical(
            bytes,
            glk,
            aad,
            browserCsprng,
            BLOB_BLOCK_SIZE_BYTES,
          );
          if (!encBlob.ok) return encBlob;
          await indexedDbVaultStore.set('blobs', blobKey, encBlob.value);
          setPct(80);
          const record: EvidenceRecord = {
            id: evidenceId,
            title: params.title.trim() || params.file.name,
            category: params.category,
            fileName: params.file.name,
            mimeType: params.file.type || 'application/octet-stream',
            sizeBytes: bytes.byteLength,
            hashes: hashRes.value,
            storageProvider: 'indexeddb-local',
            storageBlobKey: blobKey,
            ocrText: params.ocrText ?? '',
            subAnchors: [],
            recipe: {
              evidenceId,
              stripExifOnExport: true,
              layoutMode: 'raw-a4-sequential',
              redactions: [],
              highlights: [],
            },
            recordedAtIso: new Date().toISOString(),
          };
          await commitGlobalData((g) => ({
            ...g,
            evidences: [...(g.evidences ?? []), record],
          }));
          setPct(100);
          setNoticeBanner({
            tone: 'info',
            message: `共通基礎証跡 ${evidenceId} を GLK 領域へ二重ハッシュ保全しました。`,
          });
          return { ok: true, value: record };
        },
      );
    },
    [
      header,
      globalData.evidences,
      cases,
      keyRingRef,
      commitGlobalData,
      runTrackedTask,
      setNoticeBanner,
    ],
  );

  const createGlobalWorkingDoc = useCallback(
    async (params: { title: string; content: string }): Promise<WorkingDocumentRecord | null> => {
      const allDocIds = [
        ...(globalData.documents ?? []).map((d) => d.id),
        ...cases.flatMap((c) => c.documents.map((d) => d.id)),
      ];
      const idRes = formatNextUnifiedId('DOC', allDocIds);
      if (!idRes.ok) return null;
      const nowIso = new Date().toISOString();
      const doc: WorkingDocumentRecord = {
        id: idRes.value,
        title: params.title.trim() || '共通基礎文書',
        docKind: 'markdown',
        content: params.content,
        versions: [
          { version: 1, savedAtIso: nowIso, summary: '共通マスタ登録', content: params.content },
        ],
        linkedRefs: extractUnifiedRefsFromText(params.content).map((r) => r.baseId),
        updatedAtIso: nowIso,
      };
      await commitGlobalData(
        (g) => ({ ...g, documents: [...(g.documents ?? []), doc] }),
        `共通基礎文書 ${doc.id} を暗号化保存中`,
      );
      return doc;
    },
    [globalData.documents, cases, commitGlobalData],
  );

  const deleteGlobalWorkingDoc = useCallback(
    async (docId: string) => {
      await commitGlobalData((g) => ({
        ...g,
        documents: (g.documents ?? []).filter((d) => d.id !== docId),
      }));
    },
    [commitGlobalData],
  );

  const upsertGlobalTemplate = useCallback(
    async (tpl: Omit<GlobalTemplateRecord, 'id' | 'updatedAtIso'> & { id?: string }) => {
      const nowIso = new Date().toISOString();
      await commitGlobalData((g) => {
        const list = g.templates ?? [...DEFAULT_GLOBAL_TEMPLATES];
        const nextId = tpl.id ?? `TPL-${String(list.length + 1).padStart(3, '0')}`;
        const record: GlobalTemplateRecord = {
          id: nextId,
          kind: tpl.kind,
          title: tpl.title.trim(),
          category: tpl.category.trim() || '一般',
          body: tpl.body,
          updatedAtIso: nowIso,
        };
        const exists = list.some((t) => t.id === nextId);
        return {
          ...g,
          templates: exists ? list.map((t) => (t.id === nextId ? record : t)) : [...list, record],
        };
      }, '共通テンプレートを暗号化保存中');
    },
    [commitGlobalData],
  );

  const deleteGlobalTemplate = useCallback(
    async (templateId: string) => {
      await commitGlobalData((g) => ({
        ...g,
        templates: (g.templates ?? [...DEFAULT_GLOBAL_TEMPLATES]).filter(
          (t) => t.id !== templateId,
        ),
      }));
    },
    [commitGlobalData],
  );

  const createDocumentFromGlobalTemplate = useCallback(
    async (params: {
      readonly templateId: string;
      readonly titleOverride?: string;
      readonly placeholderValues?: Readonly<Record<string, string>>;
    }): Promise<Result<WorkingDocumentRecord>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const templates = globalData.templates ?? [...DEFAULT_GLOBAL_TEMPLATES];
      const tpl = templates.find((t) => t.id === params.templateId);
      if (!tpl) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '指定された共通テンプレートが見つかりません。' },
        };
      }
      const nextIdRes = formatNextUnifiedId(
        'DOC',
        activeCase.documents.map((d) => d.id),
      );
      if (!nextIdRes.ok) return nextIdRes;

      const nowIso = new Date().toISOString();
      const d09Tpl: ReusableTemplateSpec = {
        templateId: tpl.id,
        kind: 'document-template',
        title: tpl.title,
        category: tpl.category,
        body: tpl.body,
        sourceDocumentId: tpl.sourceDocumentId,
        sourceVersion: tpl.sourceVersion,
        updatedAtIso: tpl.updatedAtIso,
      };
      const built = documentRevisionEngine.buildDocumentFromTemplate({
        template: d09Tpl,
        allocatedDocumentId: nextIdRes.value,
        createdAtIso: nowIso,
        titleOverride: params.titleOverride,
        placeholderValues: params.placeholderValues,
      });
      if (!built.ok) return toStoreResult(built);

      const firstRev = built.value.revisions[0];
      const markdownBody =
        firstRev?.payload.kind === 'markdown' ? firstRev.payload.markdownBody : tpl.body;
      const doc: WorkingDocumentRecord = {
        id: built.value.documentId,
        title: built.value.title,
        docKind: 'markdown',
        content: markdownBody,
        versions: [
          {
            version: 1,
            savedAtIso: nowIso,
            summary: firstRev?.summary ?? `テンプレート ${tpl.id} から作成`,
            content: markdownBody,
          },
        ],
        linkedRefs: extractUnifiedRefsFromText(markdownBody).map((r) => r.baseId),
        updatedAtIso: nowIso,
      };
      await commitActiveCase(
        (c) => ({ ...c, documents: [...c.documents, doc] }),
        `テンプレート ${tpl.id} から ${doc.id} を作成中`,
      );
      setNoticeBanner({
        tone: 'info',
        message: `共通テンプレート ${tpl.id} から事案文書 ${doc.id} を作成しました。`,
      });
      return { ok: true, value: doc };
    },
    [activeCase, globalData.templates, commitActiveCase, setNoticeBanner],
  );

  const convertWorkingDocToGlobalTemplate = useCallback(
    async (params: {
      readonly docId: string;
      readonly category?: string;
      readonly titleOverride?: string;
      readonly sanitizeWithPseudonyms: boolean;
    }): Promise<
      Result<{
        readonly template: GlobalTemplateRecord;
        readonly residualPiiWarnings: readonly ResidualPiiWarning[];
      }>
    > => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const doc = activeCase.documents.find((d) => d.id === params.docId);
      if (!doc) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の作成文書が見つかりません。' },
        };
      }
      if (doc.docKind !== 'markdown') {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '共通テンプレートへの雛形化は Markdown 作成文書のみ対応しています。',
          },
        };
      }

      const rawTitle = params.titleOverride?.trim() || doc.title;
      const sanitizedTitle = params.sanitizeWithPseudonyms
        ? applyPseudonymsCanonical(rawTitle, mergedPseudonymRules).outputText
        : rawTitle;
      const sanitizedBody = params.sanitizeWithPseudonyms
        ? applyPseudonymsCanonical(doc.content, mergedPseudonymRules).outputText
        : doc.content;

      const encoder = new TextEncoder();
      const bodyHash = computeDualHashCanonical(encoder.encode(sanitizedBody));
      const nowIso = new Date().toISOString();
      const existingTemplates = globalData.templates ?? [...DEFAULT_GLOBAL_TEMPLATES];
      const nextTemplateId = allocateNextTemplateId(existingTemplates.map((t) => t.id));
      const currentVersion = Math.max(1, doc.versions.length);

      const d09Doc: DocumentRecord = {
        documentId: doc.id,
        title: sanitizedTitle,
        format: 'markdown-canvas',
        currentVersion,
        checkedOutAtIso: null,
        revisions: [
          {
            version: currentVersion,
            savedAtIso: doc.updatedAtIso || nowIso,
            contentDigest: bodyHash.ok
              ? bodyHash.value
              : { sha256: '0'.repeat(64), sha512: '0'.repeat(128) },
            summary: '共通テンプレート化ソース',
            payload: { kind: 'markdown', markdownBody: sanitizedBody },
          },
        ],
      };

      const builtRes = documentRevisionEngine.buildTemplateFromDocument({
        doc: d09Doc,
        allocatedTemplateId: nextTemplateId,
        category: params.category?.trim() || '事案雛形',
        createdAtIso: nowIso,
        titleOverride: sanitizedTitle,
        sanitizedMarkdownBody: sanitizedBody,
      });
      if (!builtRes.ok) return toStoreResult(builtRes);

      const residualWarnings = pseudonymMappingEngine.detectResidualPii(
        `${builtRes.value.title}\n${builtRes.value.body}`,
      );

      const nextTemplate: GlobalTemplateRecord = {
        id: builtRes.value.templateId,
        kind: 'document-template',
        title: builtRes.value.title,
        category: builtRes.value.category,
        body: builtRes.value.body,
        sourceDocumentId: builtRes.value.sourceDocumentId,
        sourceVersion: builtRes.value.sourceVersion,
        updatedAtIso: nowIso,
      };

      await commitGlobalData(
        (g) => ({
          ...g,
          templates: [...(g.templates ?? [...DEFAULT_GLOBAL_TEMPLATES]), nextTemplate],
        }),
        `${doc.id} を共通テンプレート ${nextTemplate.id} へ雛形化中`,
      );
      setNoticeBanner({
        tone: residualWarnings.length > 0 ? 'warn' : 'info',
        message:
          residualWarnings.length > 0
            ? `共通テンプレート ${nextTemplate.id} を登録しましたが、残存個人情報の可能性がある箇所が ${residualWarnings.length} 件検知されました。内容をご確認ください。`
            : `文書 ${doc.id} を共通テンプレート ${nextTemplate.id} として GLK へ登録しました。`,
      });
      return {
        ok: true,
        value: { template: nextTemplate, residualPiiWarnings: residualWarnings },
      };
    },
    [activeCase, globalData.templates, mergedPseudonymRules, commitGlobalData, setNoticeBanner],
  );

  const upsertCaseAiPrompt = useCallback(
    async (
      prompt: Omit<CaseAiPromptRecord, 'id' | 'updatedAtIso'> & { id?: string },
      targetCaseId?: string,
    ) => {
      const caseId = targetCaseId ?? activeCase?.id;
      const target = casesRef.current.find((c) => c.id === caseId);
      if (!target || !header) return;
      const nowIso = new Date().toISOString();
      const existing = target.aiPrompts ?? [];
      const nextId = prompt.id ?? `AIP-${String(existing.length + 1).padStart(3, '0')}`;
      const record: CaseAiPromptRecord = {
        id: nextId,
        title: prompt.title.trim() || '無題プロンプト',
        category: prompt.category.trim() || 'AI指示集',
        body: prompt.body,
        ...(prompt.sourceTemplateId ? { sourceTemplateId: prompt.sourceTemplateId } : {}),
        updatedAtIso: nowIso,
      };
      const exists = existing.some((p) => p.id === nextId);
      const nextCase: CaseRecord = {
        ...target,
        aiPrompts: exists
          ? existing.map((p) => (p.id === nextId ? record : p))
          : [...existing, record],
        updatedAtIso: nowIso,
        revision: target.revision + 1,
      };
      setCases((prev) => prev.map((c) => (c.id === nextCase.id ? nextCase : c)));
      await persistCaseEncrypted(nextCase, header);
    },
    [activeCase?.id, casesRef, header, setCases, persistCaseEncrypted],
  );

  const deleteCaseAiPrompt = useCallback(
    async (promptId: string, targetCaseId?: string) => {
      const caseId = targetCaseId ?? activeCase?.id;
      const target = casesRef.current.find((c) => c.id === caseId);
      if (!target || !header) return;
      const nextCase: CaseRecord = {
        ...target,
        aiPrompts: (target.aiPrompts ?? []).filter((p) => p.id !== promptId),
        updatedAtIso: new Date().toISOString(),
        revision: target.revision + 1,
      };
      setCases((prev) => prev.map((c) => (c.id === nextCase.id ? nextCase : c)));
      await persistCaseEncrypted(nextCase, header);
    },
    [activeCase?.id, casesRef, header, setCases, persistCaseEncrypted],
  );

  const convertCaseAiPromptToGlobalTemplate = useCallback(
    async (params: {
      readonly promptId: string;
      readonly sourceCaseId?: string;
      readonly sanitizeWithPseudonyms: boolean;
    }): Promise<Result<GlobalTemplateRecord>> => {
      const caseId = params.sourceCaseId ?? activeCase?.id;
      const target = casesRef.current.find((c) => c.id === caseId);
      const src = target?.aiPrompts?.find((p) => p.id === params.promptId);
      if (!target || !src) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の事案AIプロンプトが見つかりません。' },
        };
      }
      const rules = [...globalDataRef.current.pseudonymRules, ...target.pseudonymRules];
      const title = params.sanitizeWithPseudonyms
        ? applyPseudonymsCanonical(src.title, rules).outputText
        : src.title;
      const body = params.sanitizeWithPseudonyms
        ? applyPseudonymsCanonical(src.body, rules).outputText
        : src.body;
      const existing = globalDataRef.current.templates ?? [...DEFAULT_GLOBAL_TEMPLATES];
      const nextId = allocateNextTemplateId(existing.map((t) => t.id));
      const nowIso = new Date().toISOString();
      const built = documentRevisionEngine.buildTemplateFromAiPrompt({
        allocatedTemplateId: nextId,
        title,
        category: src.category || 'AI指示集',
        promptBody: body,
        createdAtIso: nowIso,
      });
      if (!built.ok) return toStoreResult(built);
      const record: GlobalTemplateRecord = {
        id: built.value.templateId,
        kind: 'ai-prompt',
        title: built.value.title,
        category: built.value.category,
        body: built.value.body,
        updatedAtIso: nowIso,
      };
      await commitGlobalData(
        (g) => ({ ...g, templates: [...(g.templates ?? [...DEFAULT_GLOBAL_TEMPLATES]), record] }),
        `AIプロンプトを共通テンプレート ${record.id} へ登録中`,
      );
      return { ok: true, value: record };
    },
    [activeCase?.id, casesRef, globalDataRef, commitGlobalData],
  );

  const applyGlobalAiPromptToCase = useCallback(
    async (params: {
      readonly templateId: string;
      readonly targetCaseId?: string;
      readonly placeholderValues?: Readonly<Record<string, string>>;
    }): Promise<Result<CaseAiPromptRecord>> => {
      const caseId = params.targetCaseId ?? activeCase?.id;
      const target = casesRef.current.find((c) => c.id === caseId);
      if (!target || !header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象ワークスペースが見つかりません。' },
        };
      }
      const templates = globalDataRef.current.templates ?? [...DEFAULT_GLOBAL_TEMPLATES];
      const tpl = templates.find((t) => t.id === params.templateId);
      if (!tpl) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '指定された共通テンプレートが見つかりません。' },
        };
      }
      const applied = documentRevisionEngine.applyAiPromptTemplate({
        template: {
          templateId: tpl.id,
          kind: 'ai-prompt',
          title: tpl.title,
          category: tpl.category,
          body: tpl.body,
          updatedAtIso: tpl.updatedAtIso,
        },
        placeholderValues: params.placeholderValues ?? { caseSummary: target.title },
      });
      if (!applied.ok) return toStoreResult(applied);
      const nowIso = new Date().toISOString();
      const existing = target.aiPrompts ?? [];
      const nextId = `AIP-${String(existing.length + 1).padStart(3, '0')}`;
      const record: CaseAiPromptRecord = {
        id: nextId,
        title: applied.value.title,
        category: tpl.category,
        body: applied.value.body,
        sourceTemplateId: tpl.id,
        updatedAtIso: nowIso,
      };
      const nextCase: CaseRecord = {
        ...target,
        aiPrompts: [...existing, record],
        updatedAtIso: nowIso,
        revision: target.revision + 1,
      };
      setCases((prev) => prev.map((c) => (c.id === nextCase.id ? nextCase : c)));
      await persistCaseEncrypted(nextCase, header);
      return { ok: true, value: record };
    },
    [activeCase?.id, casesRef, globalDataRef, header, setCases, persistCaseEncrypted],
  );

  const migrateAssetBidirectional = useCallback(
    async (params: {
      assetKind: Extract<MigratableAssetKind, 'evidence' | 'document' | 'law'>;
      direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
      assetId: string;
      mode: 'move' | 'independent-copy';
      sourceCaseId?: string;
      targetCaseId?: string;
    }): Promise<Result<{ mode: 'move' | 'independent-copy'; targetAssetId: string }>> => {
      if (!header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '金庫が解錠されていません。' },
        };
      }
      const sourceCase =
        params.direction === 'global-to-case'
          ? null
          : (casesRef.current.find((c) => c.id === (params.sourceCaseId ?? activeCase?.id)) ??
            null);
      const targetCase =
        params.direction === 'case-to-global'
          ? null
          : (casesRef.current.find((c) => c.id === (params.targetCaseId ?? activeCase?.id)) ??
            null);
      if (params.direction !== 'global-to-case' && !sourceCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '移動元ワークスペースが選択されていません。' },
        };
      }
      if (params.direction !== 'case-to-global' && !targetCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '移動先ワークスペースが選択されていません。' },
        };
      }
      if (params.direction === 'case-to-case' && sourceCase?.id === targetCase?.id) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '同一ワークスペース間では移設できません。' },
        };
      }
      const glk = keyRingRef.current.glk;
      const srcCk = sourceCase ? keyRingRef.current.caseKeys.get(sourceCase.id) : null;
      const dstCk = targetCase ? keyRingRef.current.caseKeys.get(targetCase.id) : null;
      if (
        (params.direction !== 'case-to-case' && !glk) ||
        (sourceCase && !srcCk) ||
        (targetCase && !dstCk)
      ) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '必要な暗号鍵が取得できません。' },
        };
      }

      const allCaseSnapshots: CaseReferenceSnapshot[] = cases.map((c) => {
        const refIds = new Set<string>();
        for (const d of c.documents) {
          for (const r of d.linkedRefs) refIds.add(r);
          for (const r of extractUnifiedRefsFromText(d.content)) refIds.add(r.baseId);
        }
        for (const ev of c.timelineEvents) {
          if (ev.softDeleted) continue;
          for (const r of ev.linkedRefs) refIds.add(r.split(/[#@]/)[0] ?? r);
        }
        for (const tx of c.transactions) {
          if (tx.evidenceRef) refIds.add(tx.evidenceRef.split(/[#@]/)[0] ?? tx.evidenceRef);
        }
        for (const ddl of c.deadlines) {
          if (ddl.lawRef) refIds.add(ddl.lawRef.split(/[#@]/)[0] ?? ddl.lawRef);
        }
        for (const edge of c.graphEdges) {
          for (const r of edge.basisRefs) refIds.add(r.split(/[#@]/)[0] ?? r);
        }
        return {
          caseId: c.id,
          caseTitle: c.title,
          referencedAssetIds: [...refIds],
        };
      });

      const encoder = new TextEncoder();

      if (params.assetKind === 'evidence') {
        const sourceList =
          params.direction === 'global-to-case'
            ? (globalData.evidences ?? [])
            : (sourceCase?.evidences ?? []);
        const srcEv = sourceList.find((e) => e.id === params.assetId);
        if (!srcEv) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: `証跡 ${params.assetId} が見つかりません。` },
          };
        }
        const planRes = crossCaseMigrationPlanner.planMigration(
          params.direction === 'case-to-case'
            ? {
                direction: 'case-to-case',
                mode: params.mode,
                assetKind: 'evidence',
                assetId: srcEv.id,
                sourceCaseId: sourceCase?.id ?? '',
                targetCaseId: targetCase?.id ?? '',
                expectedSourceDigest: srcEv.hashes,
                allCases: allCaseSnapshots,
              }
            : {
                direction: params.direction,
                mode: params.mode,
                assetKind: 'evidence',
                assetId: srcEv.id,
                targetCaseId: targetCase?.id ?? sourceCase?.id ?? '',
                expectedSourceDigest: srcEv.hashes,
                allCases: allCaseSnapshots,
              },
        );
        if (!planRes.ok) {
          return {
            ok: false,
            error: {
              code:
                planRes.error.code === 'REFERENCED_BY_OTHER_CASE'
                  ? 'MIGRATION_REFERENCED_BY_OTHER_CASES'
                  : 'INVALID_INPUT',
              message: planRes.error.message,
              details: planRes.error.details,
            },
          };
        }

        return runTrackedTask(`${srcEv.id} の2フェーズ再暗号化移設を実行中`, async (setPct) => {
          const allIds = [
            ...(globalData.evidences ?? []).map((e) => e.id),
            ...cases.flatMap((c) => c.evidences.map((e) => e.id)),
          ];
          const targetId =
            params.mode === 'independent-copy'
              ? (() => {
                  const nextId = formatNextUnifiedId('E', allIds);
                  return nextId.ok ? nextId.value : `${srcEv.id}-COPY`;
                })()
              : srcEv.id;

          let nextBlobKey = srcEv.storageBlobKey;
          let reencryptedDigest = srcEv.hashes;

          if (srcEv.storageBlobKey) {
            const oldEnvRes = await indexedDbVaultStore.get<CascadeEnvelope>(
              'blobs',
              srcEv.storageBlobKey,
            );
            if (oldEnvRes.ok && oldEnvRes.value) {
              const srcKey = (params.direction === 'global-to-case' ? glk : srcCk)!;
              const srcAad = makeAad(
                header.tenantUid,
                params.direction === 'global-to-case' ? 'global' : 'case',
                params.direction === 'global-to-case' ? 'GLOBAL' : (sourceCase?.id ?? 'GLOBAL'),
                'evidence-blob',
                srcEv.id,
                1,
              );
              const decRes = decryptCascadeCompat(oldEnvRes.value, srcKey, srcAad);
              if (!decRes.ok) return decRes;
              setPct(45);
              const verifyHash = await defaultCryptoWorkerClient.computeDualHashAsync(decRes.value);
              if (!verifyHash.ok) return verifyHash;
              reencryptedDigest = verifyHash.value;

              const commitCheck = crossCaseMigrationPlanner.verifyReencryptedCommit(
                planRes.value,
                reencryptedDigest,
              );
              if (!commitCheck.ok) {
                return {
                  ok: false,
                  error: { code: 'INVALID_INPUT', message: commitCheck.error.message },
                };
              }

              const dstKey = (params.direction === 'case-to-global' ? glk : dstCk)!;
              nextBlobKey =
                params.direction === 'case-to-global'
                  ? `blob_GLOBAL_${targetId}`
                  : `blob_${targetCase?.id ?? 'CASE'}_${targetId}`;
              const dstAad = makeAad(
                header.tenantUid,
                params.direction === 'case-to-global' ? 'global' : 'case',
                params.direction === 'case-to-global' ? 'GLOBAL' : (targetCase?.id ?? 'GLOBAL'),
                'evidence-blob',
                targetId,
                1,
              );
              const encRes = encryptCascadeCanonical(
                decRes.value,
                dstKey,
                dstAad,
                browserCsprng,
                1024,
              );
              if (!encRes.ok) return encRes;
              await indexedDbVaultStore.set('blobs', nextBlobKey, encRes.value);
            }
          } else {
            const commitCheck = crossCaseMigrationPlanner.verifyReencryptedCommit(
              planRes.value,
              reencryptedDigest,
            );
            if (!commitCheck.ok) {
              return {
                ok: false,
                error: { code: 'INVALID_INPUT', message: commitCheck.error.message },
              };
            }
          }

          setPct(75);
          const migratedEv: EvidenceRecord = {
            ...srcEv,
            id: targetId,
            storageBlobKey: nextBlobKey,
            recipe: { ...srcEv.recipe, evidenceId: targetId },
          };

          const nextGlobalEvidences =
            params.direction === 'case-to-global'
              ? [...(globalData.evidences ?? []).filter((e) => e.id !== targetId), migratedEv]
              : params.direction === 'global-to-case' && params.mode === 'move'
                ? (globalData.evidences ?? []).filter((e) => e.id !== srcEv.id)
                : (globalData.evidences ?? []);

          const nextCases = cases.map((c) => {
            if (targetCase && c.id === targetCase.id) {
              return {
                ...c,
                evidences: [...c.evidences.filter((e) => e.id !== targetId), migratedEv],
                revision: c.revision + 1,
              };
            }
            if (sourceCase && c.id === sourceCase.id && params.mode === 'move') {
              return {
                ...c,
                evidences: c.evidences.filter((e) => e.id !== srcEv.id),
                revision: c.revision + 1,
              };
            }
            return c;
          });

          if (params.direction !== 'case-to-case') {
            const nextGlobal: GlobalVaultPayload = {
              ...globalData,
              evidences: nextGlobalEvidences,
              revision: globalData.revision + 1,
            };
            setGlobalData(nextGlobal);
            await persistGlobalEncrypted(nextGlobal, header);
          }
          setCases(nextCases);
          if (sourceCase) {
            const updatedSource = nextCases.find((c) => c.id === sourceCase.id);
            if (updatedSource) await persistCaseEncrypted(updatedSource, header);
          }
          if (targetCase) {
            const updatedTarget = nextCases.find((c) => c.id === targetCase.id);
            if (updatedTarget) await persistCaseEncrypted(updatedTarget, header);
          }

          if (
            params.mode === 'move' &&
            srcEv.storageBlobKey &&
            srcEv.storageBlobKey !== nextBlobKey
          ) {
            await indexedDbVaultStore.remove('blobs', srcEv.storageBlobKey);
          }

          setPct(100);
          setNoticeBanner({
            tone: 'info',
            message: `証跡 ${srcEv.id} を再暗号化${params.mode === 'move' ? '移動' : '独立コピー'}しました（ID: ${targetId}）。`,
          });
          return { ok: true, value: { mode: params.mode, targetAssetId: targetId } };
        });
      }

      if (params.assetKind === 'document') {
        const sourceList =
          params.direction === 'global-to-case'
            ? (globalData.documents ?? [])
            : (sourceCase?.documents ?? []);
        const srcDoc = sourceList.find((d) => d.id === params.assetId);
        if (!srcDoc) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: `文書 ${params.assetId} が見つかりません。` },
          };
        }
        const digestRes = computeDualHashCanonical(encoder.encode(JSON.stringify(srcDoc)));
        if (!digestRes.ok) return digestRes;
        const planRes = crossCaseMigrationPlanner.planMigration(
          params.direction === 'case-to-case'
            ? {
                direction: 'case-to-case',
                mode: params.mode,
                assetKind: 'document',
                assetId: srcDoc.id,
                sourceCaseId: sourceCase?.id ?? '',
                targetCaseId: targetCase?.id ?? '',
                expectedSourceDigest: digestRes.value,
                allCases: allCaseSnapshots,
              }
            : {
                direction: params.direction,
                mode: params.mode,
                assetKind: 'document',
                assetId: srcDoc.id,
                targetCaseId: targetCase?.id ?? sourceCase?.id ?? '',
                expectedSourceDigest: digestRes.value,
                allCases: allCaseSnapshots,
              },
        );
        if (!planRes.ok) {
          return {
            ok: false,
            error: {
              code:
                planRes.error.code === 'REFERENCED_BY_OTHER_CASE'
                  ? 'MIGRATION_REFERENCED_BY_OTHER_CASES'
                  : 'INVALID_INPUT',
              message: planRes.error.message,
              details: planRes.error.details,
            },
          };
        }
        const verifyCommit = crossCaseMigrationPlanner.verifyReencryptedCommit(
          planRes.value,
          digestRes.value,
        );
        if (!verifyCommit.ok) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: verifyCommit.error.message },
          };
        }
        const allDocIds = [
          ...(globalData.documents ?? []).map((d) => d.id),
          ...cases.flatMap((c) => c.documents.map((d) => d.id)),
        ];
        const targetId =
          params.mode === 'independent-copy'
            ? (() => {
                const nextId = formatNextUnifiedId('DOC', allDocIds);
                return nextId.ok ? nextId.value : `${srcDoc.id}-COPY`;
              })()
            : srcDoc.id;
        const migratedDoc: WorkingDocumentRecord = {
          ...srcDoc,
          id: targetId,
          updatedAtIso: new Date().toISOString(),
        };
        const nextGlobalDocs =
          params.direction === 'case-to-global'
            ? [...(globalData.documents ?? []).filter((d) => d.id !== targetId), migratedDoc]
            : params.direction === 'global-to-case' && params.mode === 'move'
              ? (globalData.documents ?? []).filter((d) => d.id !== srcDoc.id)
              : (globalData.documents ?? []);
        const nextCases = cases.map((c) => {
          if (targetCase && c.id === targetCase.id) {
            return {
              ...c,
              documents: [...c.documents.filter((d) => d.id !== targetId), migratedDoc],
              revision: c.revision + 1,
            };
          }
          if (sourceCase && c.id === sourceCase.id && params.mode === 'move') {
            return {
              ...c,
              documents: c.documents.filter((d) => d.id !== srcDoc.id),
              revision: c.revision + 1,
            };
          }
          return c;
        });
        if (params.direction !== 'case-to-case') {
          const nextGlobal: GlobalVaultPayload = {
            ...globalData,
            documents: nextGlobalDocs,
            revision: globalData.revision + 1,
          };
          setGlobalData(nextGlobal);
          await persistGlobalEncrypted(nextGlobal, header);
        }
        setCases(nextCases);
        if (sourceCase) {
          const updatedSource = nextCases.find((c) => c.id === sourceCase.id);
          if (updatedSource) await persistCaseEncrypted(updatedSource, header);
        }
        if (targetCase) {
          const updatedTarget = nextCases.find((c) => c.id === targetCase.id);
          if (updatedTarget) await persistCaseEncrypted(updatedTarget, header);
        }
        setNoticeBanner({
          tone: 'info',
          message: `文書 ${srcDoc.id} を${params.mode === 'move' ? '移動' : '独立コピー'}しました（ID: ${targetId}）。`,
        });
        return { ok: true, value: { mode: params.mode, targetAssetId: targetId } };
      }

      const sourceLawList =
        params.direction === 'global-to-case'
          ? globalData.lawBookmarks
          : (sourceCase?.lawRefs ?? []);
      const srcLaw = sourceLawList.find((l) => l.snapshot.lawRefId === params.assetId);
      if (!srcLaw) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: `法令 ${params.assetId} が見つかりません。` },
        };
      }
      const lawDigest = computeDualHashCanonical(encoder.encode(JSON.stringify(srcLaw)));
      if (!lawDigest.ok) return lawDigest;
      const lawPlan = crossCaseMigrationPlanner.planMigration(
        params.direction === 'case-to-case'
          ? {
              direction: 'case-to-case',
              mode: params.mode,
              assetKind: 'law',
              assetId: srcLaw.snapshot.lawRefId,
              sourceCaseId: sourceCase?.id ?? '',
              targetCaseId: targetCase?.id ?? '',
              expectedSourceDigest: lawDigest.value,
              allCases: allCaseSnapshots,
            }
          : {
              direction: params.direction,
              mode: params.mode,
              assetKind: 'law',
              assetId: srcLaw.snapshot.lawRefId,
              targetCaseId: targetCase?.id ?? sourceCase?.id ?? '',
              expectedSourceDigest: lawDigest.value,
              allCases: allCaseSnapshots,
            },
      );
      if (!lawPlan.ok) {
        return {
          ok: false,
          error: {
            code:
              lawPlan.error.code === 'REFERENCED_BY_OTHER_CASE'
                ? 'MIGRATION_REFERENCED_BY_OTHER_CASES'
                : 'INVALID_INPUT',
            message: lawPlan.error.message,
            details: lawPlan.error.details,
          },
        };
      }
      const lawCommit = crossCaseMigrationPlanner.verifyReencryptedCommit(
        lawPlan.value,
        lawDigest.value,
      );
      if (!lawCommit.ok) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: lawCommit.error.message } };
      }
      const allLawIds = [
        ...globalData.lawBookmarks.map((l) => l.snapshot.lawRefId),
        ...cases.flatMap((c) => c.lawRefs.map((l) => l.snapshot.lawRefId)),
      ];
      const targetLawId =
        params.mode === 'independent-copy'
          ? (() => {
              const nextId = formatNextUnifiedId('LAW', allLawIds);
              return nextId.ok ? nextId.value : `${srcLaw.snapshot.lawRefId}-COPY`;
            })()
          : srcLaw.snapshot.lawRefId;
      const migratedLaw: SavedLawRecord = {
        ...srcLaw,
        scope: params.direction === 'case-to-global' ? 'global' : 'case',
        caseId: params.direction === 'case-to-global' ? undefined : targetCase?.id,
        snapshot: { ...srcLaw.snapshot, lawRefId: targetLawId },
      };
      const nextGlobalLaws =
        params.direction === 'case-to-global'
          ? [
              ...globalData.lawBookmarks.filter((l) => l.snapshot.lawRefId !== targetLawId),
              migratedLaw,
            ]
          : params.direction === 'global-to-case' && params.mode === 'move'
            ? globalData.lawBookmarks.filter(
                (l) => l.snapshot.lawRefId !== srcLaw.snapshot.lawRefId,
              )
            : globalData.lawBookmarks;
      const nextCases = cases.map((c) => {
        if (targetCase && c.id === targetCase.id) {
          return {
            ...c,
            lawRefs: [...c.lawRefs.filter((l) => l.snapshot.lawRefId !== targetLawId), migratedLaw],
            revision: c.revision + 1,
          };
        }
        if (sourceCase && c.id === sourceCase.id && params.mode === 'move') {
          return {
            ...c,
            lawRefs: c.lawRefs.filter((l) => l.snapshot.lawRefId !== srcLaw.snapshot.lawRefId),
            revision: c.revision + 1,
          };
        }
        return c;
      });
      if (params.direction !== 'case-to-case') {
        const nextGlobal: GlobalVaultPayload = {
          ...globalData,
          lawBookmarks: nextGlobalLaws,
          revision: globalData.revision + 1,
        };
        setGlobalData(nextGlobal);
        await persistGlobalEncrypted(nextGlobal, header);
      }
      setCases(nextCases);
      if (sourceCase) {
        const updatedSource = nextCases.find((c) => c.id === sourceCase.id);
        if (updatedSource) await persistCaseEncrypted(updatedSource, header);
      }
      if (targetCase) {
        const updatedTarget = nextCases.find((c) => c.id === targetCase.id);
        if (updatedTarget) await persistCaseEncrypted(updatedTarget, header);
      }
      setNoticeBanner({
        tone: 'info',
        message: `法令 ${srcLaw.snapshot.lawRefId} を${params.mode === 'move' ? '移動' : '独立コピー'}しました（ID: ${targetLawId}）。`,
      });
      return { ok: true, value: { mode: params.mode, targetAssetId: targetLawId } };
    },
    [
      header,
      activeCase,
      globalData,
      cases,
      casesRef,
      keyRingRef,
      setGlobalData,
      setCases,
      persistGlobalEncrypted,
      persistCaseEncrypted,
      runTrackedTask,
      setNoticeBanner,
    ],
  );

  const setCaseActorOverride = useCallback(
    async (
      actorId: string,
      override: { aliasNameOverride?: string; roleLabelOverride?: string } | null,
    ): Promise<Result<true>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const globalActor = globalData.actors.find((a) => a.id === actorId);
      if (!globalActor) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: `共通人物マスタ ${actorId} が見つかりません。` },
        };
      }
      const nowIso = new Date().toISOString();
      if (!override) {
        await commitActiveCase((c) => {
          const nextOverrides: Record<string, CaseActorOverride> = { ...(c.actorOverrides ?? {}) };
          delete nextOverrides[actorId];
          return { ...c, actorOverrides: nextOverrides };
        }, `${actorId} の事案別上書きを解除中`);
        return { ok: true, value: true };
      }
      const resolved = pseudonymMappingEngine.resolveActorCaseOverride({
        actorId: globalActor.id,
        realName: globalActor.realName,
        globalAliasName: globalActor.aliasName,
        globalRoleLabel: globalActor.roleLabel,
        caseAliasNameOverride: override.aliasNameOverride,
        caseRoleLabelOverride: override.roleLabelOverride,
      });
      if (!resolved.ok) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: resolved.error.message } };
      }
      await commitActiveCase((c) => {
        const nextOverrides: Record<string, CaseActorOverride> = { ...(c.actorOverrides ?? {}) };
        if (!resolved.value.hasAliasOverride && !resolved.value.hasRoleOverride) {
          delete nextOverrides[actorId];
        } else {
          nextOverrides[actorId] = {
            actorId,
            aliasNameOverride: resolved.value.hasAliasOverride
              ? resolved.value.effectiveAliasName
              : undefined,
            roleLabelOverride: resolved.value.hasRoleOverride
              ? resolved.value.effectiveRoleLabel
              : undefined,
            updatedAtIso: nowIso,
          };
        }
        return { ...c, actorOverrides: nextOverrides };
      }, `${actorId} の事案別仮名・役割上書きを暗号化保存中`);
      return { ok: true, value: true };
    },
    [activeCase, globalData.actors, commitActiveCase],
  );

  // ============================================================================
  // Pseudonym Rules CRUD & Bidirectional Migration
  // ============================================================================

  const addPseudonymRule = useCallback(
    async (scope: DataScope, rule: Omit<PseudonymRule, 'id' | 'scope'>, targetCaseId?: string) => {
      const next: PseudonymRule = { ...rule, id: `pr_${Date.now().toString(36)}`, scope };
      if (scope === 'global') {
        await commitGlobalData((g) => ({ ...g, pseudonymRules: [...g.pseudonymRules, next] }));
        return;
      }
      const caseId = targetCaseId ?? activeCase?.id;
      const target = casesRef.current.find((c) => c.id === caseId);
      if (!target || !header) return;
      const nextCase: CaseRecord = {
        ...target,
        pseudonymRules: [...target.pseudonymRules, next],
        updatedAtIso: new Date().toISOString(),
        revision: target.revision + 1,
      };
      setCases((prev) => prev.map((c) => (c.id === nextCase.id ? nextCase : c)));
      await persistCaseEncrypted(nextCase, header);
    },
    [activeCase?.id, casesRef, header, commitGlobalData, setCases, persistCaseEncrypted],
  );

  const updatePseudonymRule = useCallback(
    async (
      scope: DataScope,
      ruleId: string,
      patch: { realValue?: string; aliasValue?: string; category?: PseudonymRule['category'] },
      targetCaseId?: string,
    ): Promise<Result<true>> => {
      const patchD19 = {
        ...(patch.realValue !== undefined ? { sourceText: patch.realValue } : {}),
        ...(patch.aliasValue !== undefined ? { replacementText: patch.aliasValue } : {}),
        ...(patch.category !== undefined
          ? {
              category: patch.category === 'bank' ? ('bank-account' as const) : patch.category,
            }
          : {}),
      };
      if (scope === 'global') {
        const res = pseudonymMappingEngine.updateRuleInList(
          globalDataRef.current.pseudonymRules.map(toD19Rule),
          ruleId,
          patchD19,
        );
        if (!res.ok) return toStoreResult(res);
        await commitGlobalData((g) => ({
          ...g,
          pseudonymRules: res.value.map(fromD19Rule),
        }));
        return { ok: true, value: true };
      }
      const caseId = targetCaseId ?? activeCase?.id;
      const target = casesRef.current.find((c) => c.id === caseId);
      if (!target || !header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象ワークスペースが見つかりません。' },
        };
      }
      const res = pseudonymMappingEngine.updateRuleInList(
        target.pseudonymRules.map(toD19Rule),
        ruleId,
        patchD19,
      );
      if (!res.ok) return toStoreResult(res);
      const nextCase: CaseRecord = {
        ...target,
        pseudonymRules: res.value.map(fromD19Rule),
        updatedAtIso: new Date().toISOString(),
        revision: target.revision + 1,
      };
      setCases((prev) => prev.map((c) => (c.id === nextCase.id ? nextCase : c)));
      await persistCaseEncrypted(nextCase, header);
      return { ok: true, value: true };
    },
    [
      activeCase?.id,
      casesRef,
      globalDataRef,
      header,
      commitGlobalData,
      setCases,
      persistCaseEncrypted,
    ],
  );

  const deletePseudonymRule = useCallback(
    async (scope: DataScope, ruleId: string, targetCaseId?: string) => {
      if (scope === 'global') {
        await commitGlobalData((g) => ({
          ...g,
          pseudonymRules: g.pseudonymRules.filter((r) => r.id !== ruleId),
        }));
        return;
      }
      const caseId = targetCaseId ?? activeCase?.id;
      const target = casesRef.current.find((c) => c.id === caseId);
      if (!target || !header) return;
      const nextCase: CaseRecord = {
        ...target,
        pseudonymRules: target.pseudonymRules.filter((r) => r.id !== ruleId),
        updatedAtIso: new Date().toISOString(),
        revision: target.revision + 1,
      };
      setCases((prev) => prev.map((c) => (c.id === nextCase.id ? nextCase : c)));
      await persistCaseEncrypted(nextCase, header);
    },
    [activeCase?.id, casesRef, header, commitGlobalData, setCases, persistCaseEncrypted],
  );

  const migratePseudonymRuleBidirectional = useCallback(
    async (params: {
      readonly direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
      readonly mode: 'move' | 'independent-copy';
      readonly ruleId: string;
      readonly sourceCaseId?: string;
      readonly targetCaseId?: string;
    }): Promise<
      Result<{ readonly mode: 'move' | 'independent-copy'; readonly targetRuleId: string }>
    > => {
      if (!header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '金庫が解錠されていません。' },
        };
      }

      if (params.direction === 'case-to-case') {
        const srcCase = casesRef.current.find(
          (c) => c.id === (params.sourceCaseId ?? activeCase?.id),
        );
        const dstCase = casesRef.current.find((c) => c.id === params.targetCaseId);
        if (!srcCase || !dstCase) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: '移動元または移動先ワークスペースが見つかりません。',
            },
          };
        }
        const existingIds = new Set<string>([
          ...globalDataRef.current.pseudonymRules.map((r) => r.id),
          ...casesRef.current.flatMap((c) => c.pseudonymRules.map((r) => r.id)),
        ]);
        let seq = 1;
        while (existingIds.has(`${params.ruleId}__copy_${seq}`)) seq += 1;
        const c2cRes = pseudonymMappingEngine.applyCaseToCaseRuleMigration(
          params.mode === 'independent-copy'
            ? {
                mode: 'independent-copy',
                ruleId: params.ruleId,
                sourceCaseRules: srcCase.pseudonymRules.map(toD19Rule),
                targetCaseRules: dstCase.pseudonymRules.map(toD19Rule),
                allocatedCopyRuleId: `${params.ruleId}__copy_${seq}`,
              }
            : {
                mode: 'move',
                ruleId: params.ruleId,
                sourceCaseRules: srcCase.pseudonymRules.map(toD19Rule),
                targetCaseRules: dstCase.pseudonymRules.map(toD19Rule),
              },
        );
        if (!c2cRes.ok) return toStoreResult(c2cRes);
        const nowIso = new Date().toISOString();
        const nextSrc: CaseRecord = {
          ...srcCase,
          pseudonymRules: c2cRes.value.nextSourceCaseRules.map(fromD19Rule),
          updatedAtIso: nowIso,
          revision: srcCase.revision + 1,
        };
        const nextDst: CaseRecord = {
          ...dstCase,
          pseudonymRules: c2cRes.value.nextTargetCaseRules.map(fromD19Rule),
          updatedAtIso: nowIso,
          revision: dstCase.revision + 1,
        };
        setCases((prev) =>
          prev.map((c) => (c.id === nextSrc.id ? nextSrc : c.id === nextDst.id ? nextDst : c)),
        );
        await persistCaseEncrypted(nextSrc, header);
        await persistCaseEncrypted(nextDst, header);
        setNoticeBanner({
          tone: 'info',
          message: `仮名ルールを「${dstCase.title}」へ${params.mode === 'move' ? '移動' : '独立コピー'}しました。`,
        });
        return {
          ok: true,
          value: { mode: params.mode, targetRuleId: c2cRes.value.migratedRule.id },
        };
      }

      const targetCaseId =
        params.direction === 'case-to-global'
          ? (params.sourceCaseId ?? params.targetCaseId ?? activeCase?.id)
          : (params.targetCaseId ?? activeCase?.id);
      const targetCase = casesRef.current.find((c) => c.id === targetCaseId);
      if (!targetCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象ワークスペースが見つかりません。' },
        };
      }

      const sourceRule =
        params.direction === 'global-to-case'
          ? globalDataRef.current.pseudonymRules.find((r) => r.id === params.ruleId)
          : targetCase.pseudonymRules.find((r) => r.id === params.ruleId);
      if (!sourceRule) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '移設対象の仮名ルールが見つかりません。' },
        };
      }

      const allCaseSnapshots: CaseReferenceSnapshot[] = casesRef.current.map((c) => {
        const refIds = new Set<string>();
        const needle = sourceRule.realValue.trim();
        if (c.pseudonymRules.some((r) => r.id === params.ruleId)) {
          refIds.add(params.ruleId);
        }
        if (needle.length >= 2) {
          const haystack = [
            c.title,
            c.summary,
            ...c.evidences.map((e) => `${e.title}\n${e.ocrText}`),
            ...c.documents.map((d) => `${d.title}\n${d.content}`),
            ...c.timelineEvents.map((t) => `${t.title}\n${t.description}`),
            ...c.messages.map((m) => m.body),
          ].join('\n');
          if (haystack.includes(needle)) {
            refIds.add(params.ruleId);
          }
        }
        return {
          caseId: c.id,
          caseTitle: c.title,
          referencedAssetIds: [...refIds],
        };
      });

      const ruleDigestRes = computeDualHashCanonical(
        new TextEncoder().encode(JSON.stringify(sourceRule)),
      );
      if (!ruleDigestRes.ok) {
        return ruleDigestRes;
      }

      const planRes = crossCaseMigrationPlanner.planMigration({
        direction: params.direction,
        mode: params.mode,
        assetKind: 'pii-rule',
        assetId: params.ruleId,
        targetCaseId: targetCase.id,
        expectedSourceDigest: ruleDigestRes.value,
        allCases: allCaseSnapshots,
      });
      if (!planRes.ok) {
        return toStoreResult(planRes);
      }

      const d19GlobalRules = globalDataRef.current.pseudonymRules.map(toD19Rule);
      const d19CaseRules = targetCase.pseudonymRules.map(toD19Rule);
      const computeNextCopyId = (): string => {
        const existingIds = new Set<string>([
          ...globalDataRef.current.pseudonymRules.map((r) => r.id),
          ...targetCase.pseudonymRules.map((r) => r.id),
        ]);
        let seq = 1;
        while (existingIds.has(`${params.ruleId}__copy_${seq}`)) {
          seq += 1;
        }
        return `${params.ruleId}__copy_${seq}`;
      };
      const migratedRes =
        params.mode === 'independent-copy'
          ? pseudonymMappingEngine.applyRuleScopeMigration({
              direction: params.direction,
              mode: 'independent-copy',
              ruleId: params.ruleId,
              allocatedCopyRuleId: computeNextCopyId(),
              globalRules: d19GlobalRules,
              caseRules: d19CaseRules,
            })
          : pseudonymMappingEngine.applyRuleScopeMigration({
              direction: params.direction,
              mode: 'move',
              ruleId: params.ruleId,
              globalRules: d19GlobalRules,
              caseRules: d19CaseRules,
            });
      if (!migratedRes.ok) {
        return toStoreResult(migratedRes);
      }

      const nextGlobalRules = migratedRes.value.nextGlobalRules.map(fromD19Rule);
      const nextCaseRules = migratedRes.value.nextCaseRules.map(fromD19Rule);

      const nextGlobal: GlobalVaultPayload = {
        ...globalDataRef.current,
        pseudonymRules: nextGlobalRules,
        revision: globalDataRef.current.revision + 1,
      };
      const nowIso = new Date().toISOString();
      const nextCase: CaseRecord = {
        ...targetCase,
        pseudonymRules: nextCaseRules,
        updatedAtIso: nowIso,
        revision: targetCase.revision + 1,
      };

      setGlobalData(nextGlobal);
      setCases((prev) => prev.map((c) => (c.id === nextCase.id ? nextCase : c)));
      await persistGlobalEncrypted(nextGlobal, header);
      await persistCaseEncrypted(nextCase, header);

      const targetRuleId = migratedRes.value.migratedRule.id;
      setNoticeBanner({
        tone: 'info',
        message:
          params.direction === 'case-to-global'
            ? params.mode === 'move'
              ? '仮名ルールを共通辞書へ移動しました。'
              : '仮名ルールを共通辞書へ独立コピーしました。'
            : params.mode === 'move'
              ? `仮名ルールを「${targetCase.title}」へ移動しました。`
              : `仮名ルールを「${targetCase.title}」へ独立コピーしました。`,
      });
      return { ok: true, value: { mode: params.mode, targetRuleId } };
    },
    [
      header,
      activeCase,
      casesRef,
      globalDataRef,
      setGlobalData,
      setCases,
      persistGlobalEncrypted,
      persistCaseEncrypted,
      setNoticeBanner,
    ],
  );

  const updateEvidenceMetadata = useCallback(
    async (
      evidenceId: string,
      patch: {
        readonly title?: string;
        readonly category?: EvidenceRecord['category'];
        readonly description?: string;
        readonly groupKey?: string;
        readonly branchIndex?: number;
        readonly involvedActorIds?: readonly string[];
        readonly linkedRefs?: readonly string[];
      },
    ): Promise<Result<EvidenceRecord>> => {
      if (!activeCase) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
        };
      }
      const target = activeCase.evidences.find((e) => e.id === evidenceId);
      if (!target) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '対象の原本証跡 (E-) が見つかりません。' },
        };
      }
      const updated: EvidenceRecord = {
        ...target,
        ...(patch.title !== undefined && patch.title.trim().length > 0
          ? { title: patch.title.trim() }
          : {}),
        ...(patch.category !== undefined ? { category: patch.category } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.groupKey !== undefined ? { groupKey: patch.groupKey || undefined } : {}),
        ...(patch.branchIndex !== undefined ? { branchIndex: patch.branchIndex } : {}),
        ...(patch.involvedActorIds !== undefined
          ? { involvedActorIds: [...patch.involvedActorIds] }
          : {}),
        ...(patch.linkedRefs !== undefined ? { linkedRefs: [...patch.linkedRefs] } : {}),
      };
      await commitActiveCase(
        (c) => ({
          ...c,
          evidences: c.evidences.map((e) => (e.id === evidenceId ? updated : e)),
          graphNodes: c.graphNodes.map((n) =>
            n.refId === evidenceId ? { ...n, label: updated.title } : n,
          ),
        }),
        `${evidenceId} の補足メタデータを保存中`,
      );
      return { ok: true, value: updated };
    },
    [activeCase, commitActiveCase],
  );

  const normalizeLegacyActorEdgesToAttributes = useCallback(async (): Promise<
    Result<{ readonly normalizedEntityCount: number; readonly removedEdgeCount: number }>
  > => {
    if (!activeCase) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '事案が選択されていません。' },
      };
    }
    const actorNodeById = new Map(
      activeCase.graphNodes.filter((n) => n.type === 'actor').map((n) => [n.id, n.refId]),
    );
    const nodeById = new Map(activeCase.graphNodes.map((n) => [n.id, n]));
    const actorsToAddByRefId = new Map<string, Set<string>>();
    const removedEdgeIds = new Set<string>();

    for (const edge of activeCase.graphEdges) {
      const srcActorRef = actorNodeById.get(edge.sourceId);
      const tgtActorRef = actorNodeById.get(edge.targetId);
      if (srcActorRef && !tgtActorRef) {
        const other = nodeById.get(edge.targetId);
        if (other) {
          const set = actorsToAddByRefId.get(other.refId) ?? new Set<string>();
          set.add(srcActorRef);
          actorsToAddByRefId.set(other.refId, set);
          removedEdgeIds.add(edge.id);
        }
      } else if (tgtActorRef && !srcActorRef) {
        const other = nodeById.get(edge.sourceId);
        if (other) {
          const set = actorsToAddByRefId.get(other.refId) ?? new Set<string>();
          set.add(tgtActorRef);
          actorsToAddByRefId.set(other.refId, set);
          removedEdgeIds.add(edge.id);
        }
      }
    }

    if (removedEdgeIds.size === 0) {
      return { ok: true, value: { normalizedEntityCount: 0, removedEdgeCount: 0 } };
    }

    const mergeIds = (
      existing: readonly string[] | undefined,
      refId: string,
    ): readonly string[] => {
      const add = actorsToAddByRefId.get(refId);
      if (!add || add.size === 0) return existing ?? [];
      return Array.from(new Set([...(existing ?? []), ...add]));
    };

    await commitActiveCase(
      (c) => ({
        ...c,
        timelineEvents: c.timelineEvents.map((e) =>
          actorsToAddByRefId.has(e.id)
            ? { ...e, involvedActorIds: [...mergeIds(e.involvedActorIds, e.id)] }
            : e,
        ),
        contexts: (c.contexts ?? []).map((ctx) =>
          actorsToAddByRefId.has(ctx.id)
            ? { ...ctx, involvedActorIds: [...mergeIds(ctx.involvedActorIds, ctx.id)] }
            : ctx,
        ),
        claims: (c.claims ?? []).map((clm) =>
          actorsToAddByRefId.has(clm.claimId)
            ? { ...clm, involvedActorIds: [...mergeIds(clm.involvedActorIds, clm.claimId)] }
            : clm,
        ),
        evidences: c.evidences.map((ev) =>
          actorsToAddByRefId.has(ev.id)
            ? { ...ev, involvedActorIds: [...mergeIds(ev.involvedActorIds, ev.id)] }
            : ev,
        ),
        documents: c.documents.map((doc) =>
          actorsToAddByRefId.has(doc.id)
            ? { ...doc, involvedActorIds: [...mergeIds(doc.involvedActorIds, doc.id)] }
            : doc,
        ),
        messages: c.messages.map((m) =>
          actorsToAddByRefId.has(m.id)
            ? { ...m, involvedActorIds: [...mergeIds(m.involvedActorIds, m.id)] }
            : m,
        ),
        deadlines: c.deadlines.map((d) =>
          actorsToAddByRefId.has(d.id)
            ? { ...d, involvedActorIds: [...mergeIds(d.involvedActorIds, d.id)] }
            : d,
        ),
        agreements: c.agreements.map((a) =>
          actorsToAddByRefId.has(a.id)
            ? { ...a, involvedActorIds: [...mergeIds(a.involvedActorIds, a.id)] }
            : a,
        ),
        transactions: c.transactions.map((t) =>
          actorsToAddByRefId.has(t.id)
            ? { ...t, involvedActorIds: [...mergeIds(t.involvedActorIds, t.id)] }
            : t,
        ),
        lawRefs: c.lawRefs.map((l) =>
          actorsToAddByRefId.has(l.snapshot.lawRefId)
            ? {
                ...l,
                involvedActorIds: [...mergeIds(l.involvedActorIds, l.snapshot.lawRefId)],
              }
            : l,
        ),
        graphEdges: c.graphEdges.filter((e) => !removedEdgeIds.has(e.id)),
      }),
      `人物接続エッジ ${removedEdgeIds.size} 本を関与者属性へ正規化中`,
    );

    setNoticeBanner({
      tone: 'info',
      message: `人物接続エッジ ${removedEdgeIds.size} 本を ${actorsToAddByRefId.size} 件の関与者属性（案A）へ整理しました。`,
    });
    return {
      ok: true,
      value: {
        normalizedEntityCount: actorsToAddByRefId.size,
        removedEdgeCount: removedEdgeIds.size,
      },
    };
  }, [activeCase, commitActiveCase, setNoticeBanner]);

  return {
    selectCase,
    createCase,
    deepCopyCaseWorkspace,
    updateCaseMeta,
    updateCaseWorkspaceSheets,
    setCasePreferredStorageProvider,
    cryptographicShredCase,
    ingestEvidenceFile,
    updateEvidenceRecipe,
    updateEvidenceMetadata,
    normalizeLegacyActorEdgesToAttributes,
    addSubAnchorToEvidence,
    getDecryptedEvidenceBytes,
    toggleSoftDeleteEvidence,
    listCaseTrashItems,
    transitionEntityTrashState,
    softDeleteGraphNode,
    restoreTrashNode,
    permanentlyDeleteTrashItemWithPassphrase,
    createWorkingDoc,
    updateWorkingDocContent,
    rollbackWorkingDocVersion,
    importOfficeWorkingDoc,
    checkoutOfficeDoc,
    checkinOfficeDoc,
    captureGoogleDocPdfSnapshot,
    promoteDocToImmutableEvidence,
    importChatLog,
    linkChatSenderToActor,
    ingestGlobalEvidenceFile,
    createGlobalWorkingDoc,
    deleteGlobalWorkingDoc,
    upsertGlobalTemplate,
    deleteGlobalTemplate,
    createDocumentFromGlobalTemplate,
    convertWorkingDocToGlobalTemplate,
    upsertCaseAiPrompt,
    deleteCaseAiPrompt,
    convertCaseAiPromptToGlobalTemplate,
    applyGlobalAiPromptToCase,
    migrateAssetBidirectional,
    setCaseActorOverride,
    addPseudonymRule,
    updatePseudonymRule,
    deletePseudonymRule,
    migratePseudonymRuleBidirectional,
  };
}
