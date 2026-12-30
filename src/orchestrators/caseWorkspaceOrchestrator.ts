/**
 * 実装: O-02 CaseWorkspaceOrchestrator
 * 参照IF定義書: docs/interfaces/O02-case-workspace-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type { ChatDiffReport, ChatPlatformKind } from '../domain/chat/multiChatDiffEngine.contract';
import type {
  AadContext,
  CascadeEnvelope,
  NameDisplayMode,
  Result,
} from '../domain/common/contracts';
import type {
  DocumentRecord,
  DocumentRevisionPayload,
  ReusableTemplateSpec,
} from '../domain/document/documentRevisionEngine.contract';
import type { EvidenceIntegrityRecord } from '../domain/evidence/evidenceIntegrityEngine.contract';
import type { NonDestructiveRecipe } from '../domain/evidence/redactionRecipeEngine.contract';
import type { BacklinkEntry } from '../domain/identity/unifiedIdAndBacklinkEngine.contract';
import type { DisputeTypeKey } from '../domain/legal/disputeProcedureGuideEngine.contract';
import type {
  MigrationDirection,
  MigrationMode,
} from '../domain/migration/crossCaseMigrationPlanner.contract';
import type {
  CaseToCasePseudonymRuleMigrationOutcome,
  PseudonymRuleMigrationOutcome,
  ResidualPiiWarning,
} from '../domain/privacy/pseudonymMappingEngine.contract';
import type {
  SearchableDocument,
  SearchHit,
  VaultSearchIndex,
} from '../domain/search/vaultSearchIndexEngine.contract';
import type {
  CaseTrashableEntityRecord,
  CaseWorkspaceOrchestrator,
  CaseWorkspaceOrchestratorDeps,
  DeepCopyCaseWorkspaceInput,
  DeepCopyCaseWorkspaceOutcome,
  O02MigrateMasterAssetInput,
  OfficePreviewResult,
  TrashableEntityKind,
  TrashItemSummary,
} from './caseWorkspaceOrchestrator.contract';

const TRASHABLE_ENTITY_KINDS: ReadonlySet<TrashableEntityKind> = new Set<TrashableEntityKind>([
  'evidence',
  'document',
  'event',
  'context',
  'actor',
  'agreement',
  'transaction',
  'claim',
  'deadline',
  'law',
]);

function isTrashableEntityKind(value: unknown): value is TrashableEntityKind {
  return typeof value === 'string' && TRASHABLE_ENTITY_KINDS.has(value as TrashableEntityKind);
}

interface StoredEvidenceEntry {
  readonly evidenceId: string;
  readonly title: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileBytes: Uint8Array;
  readonly pageCount: number;
  readonly groupKey?: string;
  readonly integrity: EvidenceIntegrityRecord;
  readonly deletedAtIso?: string | null;
  readonly recipe: NonDestructiveRecipe;
}

interface StoredCaseWorkspaceData {
  readonly caseId: string;
  readonly title: string;
  readonly disputeType: DisputeTypeKey;
  readonly caseKey: Uint8Array;
  readonly evidences: StoredEvidenceEntry[];
  readonly documents: DocumentRecord[];
  readonly chatMessages: {
    readonly messageId: string;
    readonly occurredAtIso: string;
    readonly sameSecondOrdinal: number;
    readonly senderRawName: string;
    readonly bodyText: string;
    readonly contentFingerprint: string;
  }[];
  realNameIndex: VaultSearchIndex | null;
  pseudonymIndex: VaultSearchIndex | null;
  backlinks: Readonly<Record<string, readonly BacklinkEntry[]>>;
}

const REFERENCE_LINK_RE = /\[\[([A-Z]+-\d+(?:-\d+)?(?:#[^\]]+)?)\]\]/g;

function extractReferenceTokens(text: string): readonly string[] {
  const refs: string[] = [];
  for (const match of text.matchAll(REFERENCE_LINK_RE)) {
    const token = match[1];
    if (token) refs.push(token);
  }
  return refs;
}

export function createCaseWorkspaceOrchestrator(
  deps: CaseWorkspaceOrchestratorDeps,
): CaseWorkspaceOrchestrator {
  const cases = new Map<string, StoredCaseWorkspaceData>();
  let activeCaseId: string | null = null;
  let caseCounter = 0;

  const requireUnlockedSession = (): Result<{ readonly tenantUid: string }> => {
    if (!deps.sessionPort.isUnlocked()) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '金庫がロックされています。' },
      };
    }
    const tenantUid = deps.sessionPort.getTenantUid();
    if (!tenantUid) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '認証済みテナントIDが存在しません。' },
      };
    }
    return { ok: true, value: { tenantUid } };
  };

  const requireActiveCase = (): Result<{
    readonly tenantUid: string;
    readonly workspace: StoredCaseWorkspaceData;
  }> => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;
    if (!activeCaseId) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'アクティブな事案が選択されていません。' },
      };
    }
    const workspace = cases.get(activeCaseId);
    if (!workspace) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '指定された事案が見つかりません。' },
      };
    }
    return { ok: true, value: { tenantUid: session.value.tenantUid, workspace } };
  };

  const rebuildCaseIndexes = (workspace: StoredCaseWorkspaceData): void => {
    const rules = deps.sessionPort.getMergedPseudonymRules(workspace.caseId);
    const realDocs: SearchableDocument[] = [];
    const pseudoDocs: SearchableDocument[] = [];
    const backlinkSources: {
      readonly sourceId: string;
      readonly sourceKind: 'evidence' | 'document' | 'message';
      readonly relationLabel: string;
      readonly targetRefs: readonly string[];
    }[] = [];

    const maskText = (raw: string): string => {
      const masked = deps.pseudonymEngine.applyPseudonyms(raw, rules);
      return masked.ok ? masked.value.outputText : '';
    };

    const sessionTrashables = deps.sessionPort.listCaseTrashableEntities?.(workspace.caseId) ?? [];
    const sessionByCompositeKey = new Map<string, CaseTrashableEntityRecord>();
    for (const item of sessionTrashables) {
      sessionByCompositeKey.set(`${item.entityKind}:${item.entityId}`, item);
    }
    const indexedCompositeKeys = new Set<string>();

    for (const ev of workspace.evidences) {
      const compositeKey = `evidence:${ev.evidenceId}`;
      indexedCompositeKeys.add(compositeKey);
      const sessionOverride = sessionByCompositeKey.get(compositeKey);
      const isSoftDeleted = sessionOverride
        ? sessionOverride.softDeleted
        : ev.integrity.softDeleted;
      realDocs.push({
        id: ev.evidenceId,
        entityKind: 'evidence',
        caseId: workspace.caseId,
        title: ev.title,
        bodyText: `${ev.fileName} ${ev.title}`,
        tags: ev.groupKey ? [ev.groupKey] : [],
        softDeleted: isSoftDeleted,
      });
      pseudoDocs.push({
        id: ev.evidenceId,
        entityKind: 'evidence',
        caseId: workspace.caseId,
        title: maskText(ev.title),
        bodyText: maskText(`${ev.fileName} ${ev.title}`),
        tags: ev.groupKey ? [maskText(ev.groupKey)] : [],
        softDeleted: isSoftDeleted,
      });
    }

    for (const doc of workspace.documents) {
      const compositeKey = `document:${doc.documentId}`;
      indexedCompositeKeys.add(compositeKey);
      const sessionOverride = sessionByCompositeKey.get(compositeKey);
      const isSoftDeleted = sessionOverride ? sessionOverride.softDeleted : false;
      const latest = doc.revisions[doc.revisions.length - 1];
      const body =
        latest?.payload.kind === 'markdown'
          ? latest.payload.markdownBody
          : latest?.payload.kind === 'external-link'
            ? latest.payload.externalUrl
            : '';

      const targetRefs = extractReferenceTokens(body);
      if (targetRefs.length > 0) {
        backlinkSources.push({
          sourceId: doc.documentId,
          sourceKind: 'document',
          relationLabel: 'cites',
          targetRefs,
        });
      }

      realDocs.push({
        id: doc.documentId,
        entityKind: 'document',
        caseId: workspace.caseId,
        title: doc.title,
        bodyText: body,
        tags: [],
        softDeleted: isSoftDeleted,
      });
      pseudoDocs.push({
        id: doc.documentId,
        entityKind: 'document',
        caseId: workspace.caseId,
        title: maskText(doc.title),
        bodyText: maskText(body),
        tags: [],
        softDeleted: isSoftDeleted,
      });
    }

    for (const msg of workspace.chatMessages) {
      realDocs.push({
        id: msg.messageId,
        entityKind: 'message',
        caseId: workspace.caseId,
        title: msg.senderRawName,
        bodyText: msg.bodyText,
        tags: [],
        softDeleted: false,
      });
      pseudoDocs.push({
        id: msg.messageId,
        entityKind: 'message',
        caseId: workspace.caseId,
        title: maskText(msg.senderRawName),
        bodyText: maskText(msg.bodyText),
        tags: [],
        softDeleted: false,
      });
    }

    for (const item of sessionTrashables) {
      const compositeKey = `${item.entityKind}:${item.entityId}`;
      if (indexedCompositeKeys.has(compositeKey)) {
        continue;
      }
      indexedCompositeKeys.add(compositeKey);
      realDocs.push({
        id: item.entityId,
        entityKind: item.entityKind,
        caseId: workspace.caseId,
        title: item.title,
        bodyText: item.title,
        tags: [],
        softDeleted: item.softDeleted,
      });
      pseudoDocs.push({
        id: item.entityId,
        entityKind: item.entityKind,
        caseId: workspace.caseId,
        title: maskText(item.title),
        bodyText: maskText(item.title),
        tags: [],
        softDeleted: item.softDeleted,
      });
    }

    const realIdx = deps.searchIndex.buildSearchIndex(workspace.caseId, 'real-name', realDocs);
    const pseudoIdx = deps.searchIndex.buildSearchIndex(workspace.caseId, 'pseudonym', pseudoDocs);
    workspace.realNameIndex = realIdx.ok ? realIdx.value : null;
    workspace.pseudonymIndex = pseudoIdx.ok ? pseudoIdx.value : null;

    const graphRes = deps.idAndBacklink.buildBacklinkGraph(backlinkSources);
    workspace.backlinks = graphRes.ok ? graphRes.value : {};
  };

  const encryptAndPersistCaseChunk = async (
    tenantUid: string,
    workspace: StoredCaseWorkspaceData,
    recordType: string,
    chunkId: string,
    payload: unknown,
  ): Promise<Result<void>> => {
    const aad: AadContext = {
      tenantUid,
      scope: 'case',
      caseId: workspace.caseId,
      recordType,
      recordId: chunkId,
      keyVersion: 1,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    const encRes = await deps.cryptoWorker.encryptBytesAsync(bytes, workspace.caseKey, aad);
    if (!encRes.ok) return encRes;
    return deps.syncOrchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: workspace.caseId },
      chunkId,
      envelope: encRes.value,
    });
  };

  const createCase = async (input: {
    readonly title: string;
    readonly disputeType: DisputeTypeKey;
  }): Promise<Result<{ readonly caseId: string }>> => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;

    const trimmedTitle = input.title.trim();
    if (!trimmedTitle) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', field: 'title', message: '事案名を入力してください。' },
      };
    }

    caseCounter += 1;
    const caseId = `case-${String(caseCounter).padStart(3, '0')}`;
    const caseKey = deps.csprng.randomBytes(32);
    const workspace: StoredCaseWorkspaceData = {
      caseId,
      title: trimmedTitle,
      disputeType: input.disputeType,
      caseKey,
      evidences: [],
      documents: [],
      chatMessages: [],
      realNameIndex: null,
      pseudonymIndex: null,
      backlinks: {},
    };

    const persistRes = await encryptAndPersistCaseChunk(
      session.value.tenantUid,
      workspace,
      'case-index',
      'case-index',
      { caseId, title: trimmedTitle, disputeType: input.disputeType },
    );
    if (!persistRes.ok) {
      caseKey.fill(0);
      return persistRes;
    }

    rebuildCaseIndexes(workspace);
    cases.set(caseId, workspace);
    return { ok: true, value: { caseId } };
  };

  const switchActiveCase = async (caseId: string): Promise<Result<void>> => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;
    if (!cases.has(caseId)) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '指定された事案が存在しません。' },
      };
    }
    activeCaseId = caseId;
    return { ok: true, value: undefined };
  };

  const cryptographicallyEraseCase = async (caseId: string): Promise<Result<void>> => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;
    if (!deps.sessionPort.isConfirmationApproved('erase-case')) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '事案の完全消去には確認承認が必要です。' },
      };
    }

    const workspace = cases.get(caseId);
    if (!workspace) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '消去対象の事案が存在しません。' },
      };
    }

    // Cryptographic erasure: zeroize Case Key & delete stored chunks
    workspace.caseKey.fill(0);
    await deps.indexedDbStore.deleteChunk(`case/${caseId}/case-index`);
    cases.delete(caseId);
    if (activeCaseId === caseId) {
      activeCaseId = null;
    }
    return { ok: true, value: undefined };
  };

  const ingestOriginalEvidence = async (input: {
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
  > => {
    const active = requireActiveCase();
    if (!active.ok) return active;

    if (input.fileBytes.byteLength === 0 || !input.title.trim()) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '証跡ファイルと標題を入力してください。' },
      };
    }

    const { tenantUid, workspace } = active.value;
    const taskId = `ingest-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, `原本証跡「${input.title}」を保全中`);

    const hashRes = await deps.cryptoWorker.computeDualHashAsync(input.fileBytes);
    if (!hashRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: hashRes.error.message });
      return hashRes;
    }

    const dupRes = deps.evidenceIntegrity.detectDuplicateBySha256(
      hashRes.value.sha256,
      workspace.evidences.map((e) => e.integrity),
    );
    if (!dupRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: dupRes.error.message });
      return dupRes;
    }

    let pageCount = 1;
    let isPasswordProtectedPdf = false;
    if (input.mimeType === 'application/pdf' || input.fileName.toLowerCase().endsWith('.pdf')) {
      const pdfRes = await deps.pdfInspect.inspectPdf(input.fileBytes);
      if (pdfRes.ok) {
        pageCount = Math.max(1, pdfRes.value.pageCount);
        isPasswordProtectedPdf = pdfRes.value.isPasswordProtected;
      }
    }

    const nextIdRes = deps.idAndBacklink.allocateNextId(
      'evidence',
      workspace.evidences.map((e) => e.evidenceId),
    );
    if (!nextIdRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: nextIdRes.error.message });
      return nextIdRes;
    }

    const evidenceId = nextIdRes.value;
    const aad: AadContext = {
      tenantUid,
      scope: 'case',
      caseId: workspace.caseId,
      recordType: 'evidence-blob',
      recordId: evidenceId,
      keyVersion: 1,
    };
    const encBlobRes = await deps.cryptoWorker.encryptBytesAsync(
      input.fileBytes,
      workspace.caseKey,
      aad,
    );
    if (!encBlobRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: encBlobRes.error.message });
      return encBlobRes;
    }

    const blobPersistRes = await deps.syncOrchestrator.persistEncryptedBlob(
      `${workspace.caseId}/${evidenceId}`,
      new TextEncoder().encode(JSON.stringify(encBlobRes.value)),
    );
    if (!blobPersistRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: blobPersistRes.error.message,
      });
      return blobPersistRes;
    }

    workspace.evidences.push({
      evidenceId,
      title: input.title.trim(),
      fileName: input.fileName,
      mimeType: input.mimeType,
      fileBytes: new Uint8Array(input.fileBytes),
      pageCount,
      groupKey: input.groupKey,
      integrity: {
        evidenceId,
        originalHashes: hashRes.value,
        isPasswordProtectedPdf,
        softDeleted: false,
        lastVerifiedAtIso: deps.clock.nowIso(),
      },
      recipe: {
        redactions: [],
        highlights: [],
        stripExifOnExport: true,
        layoutMode: 'original',
      },
    });

    const chunkPersistRes = await encryptAndPersistCaseChunk(
      tenantUid,
      workspace,
      'evidence-meta',
      `ev-${evidenceId}`,
      { evidenceId, title: input.title.trim(), hashes: hashRes.value },
    );
    if (!chunkPersistRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: chunkPersistRes.error.message,
      });
      return chunkPersistRes;
    }

    rebuildCaseIndexes(workspace);
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        evidenceId,
        isDuplicate: dupRes.value.isDuplicate,
        isPasswordProtectedPdf,
      },
    };
  };

  const transitionEvidenceTrashState = async (
    evidenceId: string,
    action: 'move-to-trash' | 'restore-from-trash' | 'permanently-delete',
  ): Promise<Result<void>> => {
    const active = requireActiveCase();
    if (!active.ok) return active;
    const { tenantUid, workspace } = active.value;

    const idx = workspace.evidences.findIndex((e) => e.evidenceId === evidenceId);
    if (idx < 0) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象の原本証跡が見つかりません。' },
      };
    }

    if (action === 'permanently-delete') {
      if (!deps.sessionPort.isConfirmationApproved('permanently-delete-evidence')) {
        return {
          ok: false,
          error: { code: 'AUTHORIZATION_DENIED', message: '完全削除の確認承認が必要です。' },
        };
      }
      workspace.evidences.splice(idx, 1);
      await deps.indexedDbStore.deleteEncryptedBlob(`${workspace.caseId}/${evidenceId}`);
      rebuildCaseIndexes(workspace);
      return { ok: true, value: undefined };
    }

    const current = workspace.evidences[idx];
    if (!current) {
      return { ok: false, error: { code: 'NOT_FOUND', message: '証跡が見つかりません。' } };
    }

    const transitionRes = deps.evidenceIntegrity.transitionTrashState(
      current.integrity,
      action === 'move-to-trash',
      deps.clock.nowIso(),
    );
    if (!transitionRes.ok) return transitionRes;

    workspace.evidences[idx] = {
      ...current,
      integrity: transitionRes.value.nextRecord,
    };

    const persistRes = await encryptAndPersistCaseChunk(
      tenantUid,
      workspace,
      'evidence-meta',
      `ev-${evidenceId}`,
      workspace.evidences[idx]?.integrity,
    );
    if (!persistRes.ok) return persistRes;

    rebuildCaseIndexes(workspace);
    return { ok: true, value: undefined };
  };

  const requireActiveCaseForTrash = (): Result<{
    readonly tenantUid: string;
    readonly workspace: StoredCaseWorkspaceData;
  }> => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;
    if (!activeCaseId) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'アクティブな事案が選択されていません。',
        },
      };
    }
    const workspace = cases.get(activeCaseId);
    if (!workspace) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'アクティブな事案ワークスペースが見つかりません。',
        },
      };
    }
    return { ok: true, value: { tenantUid: session.value.tenantUid, workspace } };
  };

  const computeImpactedBacklinkIds = (
    workspace: StoredCaseWorkspaceData,
    entityId: string,
  ): readonly string[] => {
    const impactRes = deps.idAndBacklink.evaluateSoftDeleteImpact(entityId, workspace.backlinks);
    if (!impactRes.ok) return [];
    const uniqueSourceIds = new Set<string>();
    for (const ref of impactRes.value.references) {
      uniqueSourceIds.add(ref.sourceId);
    }
    return [...uniqueSourceIds];
  };

  const listTrashItems = (): Result<readonly TrashItemSummary[]> => {
    const active = requireActiveCaseForTrash();
    if (!active.ok) return active;
    const { workspace } = active.value;

    const mergedByKey = new Map<string, TrashItemSummary>();

    for (const ev of workspace.evidences) {
      if (!ev.integrity.softDeleted) continue;
      mergedByKey.set(`evidence:${ev.evidenceId}`, {
        entityKind: 'evidence',
        entityId: ev.evidenceId,
        title: ev.title,
        deletedAtIso: ev.deletedAtIso ?? null,
        backlinkCount: (workspace.backlinks[ev.evidenceId] ?? []).length,
      });
    }

    const sessionItems = deps.sessionPort.listCaseTrashableEntities?.(workspace.caseId) ?? [];
    for (const item of sessionItems) {
      if (!item.softDeleted) continue;
      mergedByKey.set(`${item.entityKind}:${item.entityId}`, {
        entityKind: item.entityKind,
        entityId: item.entityId,
        title: item.title,
        deletedAtIso: item.deletedAtIso ?? null,
        backlinkCount: (workspace.backlinks[item.entityId] ?? []).length,
      });
    }

    const items = [...mergedByKey.values()];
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

    return { ok: true, value: items };
  };

  const transitionEntityTrashState = async (input: {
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
    const active = requireActiveCaseForTrash();
    if (!active.ok) return active;
    const { tenantUid, workspace } = active.value;

    if (!isTrashableEntityKind(input?.entityKind)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'entityKind',
          message: '未対応のエンティティ種別です。',
        },
      };
    }

    const entityId = typeof input.entityId === 'string' ? input.entityId.trim() : '';
    if (entityId.length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'entityId',
          message: '対象エンティティIDは空にできません。',
        },
      };
    }

    if (
      input.action !== 'move-to-trash' &&
      input.action !== 'restore-from-trash' &&
      input.action !== 'permanently-delete'
    ) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', field: 'action', message: '未対応のゴミ箱操作です。' },
      };
    }

    const changedAtIso = deps.clock.nowIso();

    if (input.entityKind === 'evidence') {
      const internalIdx = workspace.evidences.findIndex((e) => e.evidenceId === entityId);
      const internalEv = internalIdx >= 0 ? workspace.evidences[internalIdx] : undefined;
      const sessionRecords = deps.sessionPort.listCaseTrashableEntities?.(workspace.caseId) ?? [];
      const sessionEv = sessionRecords.find(
        (item) => item.entityKind === 'evidence' && item.entityId === entityId,
      );

      if (!internalEv && !sessionEv) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: '対象の原本証跡が見つかりません。' },
        };
      }

      const isCurrentlyTrashed = sessionEv
        ? sessionEv.softDeleted
        : (internalEv?.integrity.softDeleted ?? false);
      const impactedBacklinkIds = computeImpactedBacklinkIds(workspace, entityId);

      if (input.action === 'move-to-trash') {
        if (!isCurrentlyTrashed) {
          if (internalEv) {
            const transitionRes = deps.evidenceIntegrity.transitionTrashState(
              internalEv.integrity,
              true,
              changedAtIso,
            );
            if (!transitionRes.ok) return transitionRes;
            workspace.evidences[internalIdx] = {
              ...internalEv,
              integrity: transitionRes.value.nextRecord,
              deletedAtIso: changedAtIso,
            };
            const persistRes = await encryptAndPersistCaseChunk(
              tenantUid,
              workspace,
              'evidence-meta',
              `ev-${entityId}`,
              transitionRes.value.nextRecord,
            );
            if (!persistRes.ok) return persistRes;
          }
          if (deps.sessionPort.applyEntityTrashAction) {
            const hookRes = await deps.sessionPort.applyEntityTrashAction({
              caseId: workspace.caseId,
              entityKind: 'evidence',
              entityId,
              action: 'move-to-trash',
              changedAtIso,
            });
            if (!hookRes.ok) return hookRes;
          }
          rebuildCaseIndexes(workspace);
        }
        return {
          ok: true,
          value: { entityKind: 'evidence', entityId, impactedBacklinkIds },
        };
      }

      if (input.action === 'restore-from-trash') {
        if (isCurrentlyTrashed) {
          if (internalEv) {
            const transitionRes = deps.evidenceIntegrity.transitionTrashState(
              internalEv.integrity,
              false,
              changedAtIso,
            );
            if (!transitionRes.ok) return transitionRes;
            workspace.evidences[internalIdx] = {
              ...internalEv,
              integrity: transitionRes.value.nextRecord,
              deletedAtIso: null,
            };
            const persistRes = await encryptAndPersistCaseChunk(
              tenantUid,
              workspace,
              'evidence-meta',
              `ev-${entityId}`,
              transitionRes.value.nextRecord,
            );
            if (!persistRes.ok) return persistRes;
          }
          if (deps.sessionPort.applyEntityTrashAction) {
            const hookRes = await deps.sessionPort.applyEntityTrashAction({
              caseId: workspace.caseId,
              entityKind: 'evidence',
              entityId,
              action: 'restore-from-trash',
              changedAtIso,
            });
            if (!hookRes.ok) return hookRes;
          }
          rebuildCaseIndexes(workspace);
        }
        return {
          ok: true,
          value: { entityKind: 'evidence', entityId, impactedBacklinkIds: [] },
        };
      }

      if (!isCurrentlyTrashed) {
        return {
          ok: false,
          error: {
            code: 'INVARIANT_VIOLATION',
            message: 'ゴミ箱に入っていないアクティブ項目は直接完全消去できません。',
          },
        };
      }

      const approved =
        deps.sessionPort.isConfirmationApproved('permanently-delete-entity') ||
        deps.sessionPort.isConfirmationApproved('permanently-delete-evidence');
      if (!approved) {
        return {
          ok: false,
          error: { code: 'AUTHORIZATION_DENIED', message: '完全削除の確認承認が必要です。' },
        };
      }

      if (internalIdx >= 0) {
        workspace.evidences.splice(internalIdx, 1);
        await deps.indexedDbStore.deleteEncryptedBlob(`${workspace.caseId}/${entityId}`);
      }
      if (deps.sessionPort.applyEntityTrashAction) {
        const hookRes = await deps.sessionPort.applyEntityTrashAction({
          caseId: workspace.caseId,
          entityKind: 'evidence',
          entityId,
          action: 'permanently-delete',
          changedAtIso,
        });
        if (!hookRes.ok) return hookRes;
      }
      rebuildCaseIndexes(workspace);
      return {
        ok: true,
        value: { entityKind: 'evidence', entityId, impactedBacklinkIds },
      };
    }

    if (!deps.sessionPort.listCaseTrashableEntities || !deps.sessionPort.applyEntityTrashAction) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'エンティティゴミ箱操作に必要なセッションポートフックが提供されていません。',
        },
      };
    }

    const sessionRecords = deps.sessionPort.listCaseTrashableEntities(workspace.caseId);
    const targetRecord = sessionRecords.find(
      (item) => item.entityKind === input.entityKind && item.entityId === entityId,
    );
    if (!targetRecord) {
      return {
        ok: false,
        error: {
          code: 'NOT_FOUND',
          message: `対象のエンティティ (${entityId}) が見つかりません。`,
        },
      };
    }

    const impactedBacklinkIds = computeImpactedBacklinkIds(workspace, entityId);

    if (input.action === 'move-to-trash') {
      if (!targetRecord.softDeleted) {
        const hookRes = await deps.sessionPort.applyEntityTrashAction({
          caseId: workspace.caseId,
          entityKind: input.entityKind,
          entityId,
          action: 'move-to-trash',
          changedAtIso,
        });
        if (!hookRes.ok) return hookRes;
        rebuildCaseIndexes(workspace);
      }
      return {
        ok: true,
        value: { entityKind: input.entityKind, entityId, impactedBacklinkIds },
      };
    }

    if (input.action === 'restore-from-trash') {
      if (targetRecord.softDeleted) {
        const hookRes = await deps.sessionPort.applyEntityTrashAction({
          caseId: workspace.caseId,
          entityKind: input.entityKind,
          entityId,
          action: 'restore-from-trash',
          changedAtIso,
        });
        if (!hookRes.ok) return hookRes;
        rebuildCaseIndexes(workspace);
      }
      return {
        ok: true,
        value: { entityKind: input.entityKind, entityId, impactedBacklinkIds: [] },
      };
    }

    if (!targetRecord.softDeleted) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'ゴミ箱に入っていないアクティブ項目は直接完全消去できません。',
        },
      };
    }

    if (!deps.sessionPort.isConfirmationApproved('permanently-delete-entity')) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '完全削除の確認承認が必要です。' },
      };
    }

    const hookRes = await deps.sessionPort.applyEntityTrashAction({
      caseId: workspace.caseId,
      entityKind: input.entityKind,
      entityId,
      action: 'permanently-delete',
      changedAtIso,
    });
    if (!hookRes.ok) return hookRes;

    if (input.entityKind === 'document') {
      const docIdx = workspace.documents.findIndex((d) => d.documentId === entityId);
      if (docIdx >= 0) {
        workspace.documents.splice(docIdx, 1);
      }
    }

    rebuildCaseIndexes(workspace);
    return {
      ok: true,
      value: { entityKind: input.entityKind, entityId, impactedBacklinkIds },
    };
  };

  const updateRedactionRecipe = async (
    evidenceId: string,
    recipe: NonDestructiveRecipe,
  ): Promise<Result<void>> => {
    const active = requireActiveCase();
    if (!active.ok) return active;
    const { tenantUid, workspace } = active.value;

    const idx = workspace.evidences.findIndex((e) => e.evidenceId === evidenceId);
    const current = idx >= 0 ? workspace.evidences[idx] : undefined;
    if (!current) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '対象の原本証跡が見つかりません。' },
      };
    }

    const validated = deps.redactionRecipe.validateRecipe(recipe, current.pageCount);
    if (!validated.ok) return validated;

    workspace.evidences[idx] = { ...current, recipe: validated.value };
    return encryptAndPersistCaseChunk(
      tenantUid,
      workspace,
      'redaction-recipe',
      `recipe-${evidenceId}`,
      validated.value,
    );
  };

  const previewOfficeDocument = async (
    evidenceIdOrDocumentId: string,
  ): Promise<Result<OfficePreviewResult>> => {
    const active = requireActiveCase();
    if (!active.ok) return active;
    const { workspace } = active.value;

    const ev = workspace.evidences.find((e) => e.evidenceId === evidenceIdOrDocumentId);
    if (!ev) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'プレビュー対象の資料が見つかりません。' },
      };
    }

    const lowerName = ev.fileName.toLowerCase();
    if (lowerName.endsWith('.docx') || ev.mimeType.includes('wordprocessingml')) {
      return deps.officePreview.extractReadOnlyPreview(ev.fileBytes, 'docx');
    }
    if (lowerName.endsWith('.xlsx') || ev.mimeType.includes('spreadsheetml')) {
      return deps.officePreview.extractReadOnlyPreview(ev.fileBytes, 'xlsx');
    }

    return {
      ok: false,
      error: {
        code: 'UNSUPPORTED_FORMAT',
        message: 'Officeプレビューは .docx / .xlsx 形式のみ対応しています。',
      },
    };
  };

  const saveDocumentRevision = async (input: {
    readonly documentId: string;
    readonly payload: DocumentRevisionPayload;
    readonly summary: string;
  }): Promise<Result<{ readonly version: number }>> => {
    const active = requireActiveCase();
    if (!active.ok) return active;
    const { tenantUid, workspace } = active.value;

    const rawText =
      input.payload.kind === 'markdown'
        ? input.payload.markdownBody
        : input.payload.kind === 'office-blob'
          ? input.payload.blobRef
          : input.payload.externalUrl;
    const digestRes = deps.dualHash.computeDualHash(new TextEncoder().encode(rawText));
    if (!digestRes.ok) return digestRes;

    const existingIdx = workspace.documents.findIndex((d) => d.documentId === input.documentId);
    const baseDoc: DocumentRecord =
      existingIdx >= 0 && workspace.documents[existingIdx]
        ? workspace.documents[existingIdx]
        : {
            documentId: input.documentId,
            title: input.documentId,
            format:
              input.payload.kind === 'markdown'
                ? 'markdown-canvas'
                : input.payload.kind === 'office-blob'
                  ? 'office-docx'
                  : 'google-docs-link',
            currentVersion: 0,
            checkedOutAtIso: null,
            revisions: [],
          };

    const appended = deps.documentRevision.appendRevision(baseDoc, {
      contentDigest: digestRes.value,
      summary: input.summary,
      savedAtIso: deps.clock.nowIso(),
      payload: input.payload,
    });
    if (!appended.ok) return appended;

    if (existingIdx >= 0) {
      workspace.documents[existingIdx] = appended.value;
    } else {
      workspace.documents.push(appended.value);
    }

    const persistRes = await encryptAndPersistCaseChunk(
      tenantUid,
      workspace,
      'document',
      `doc-${input.documentId}`,
      appended.value,
    );
    if (!persistRes.ok) return persistRes;

    rebuildCaseIndexes(workspace);
    return { ok: true, value: { version: appended.value.currentVersion } };
  };

  const promoteDocumentToEvidence = async (
    documentId: string,
  ): Promise<Result<{ readonly evidenceId: string }>> => {
    const active = requireActiveCase();
    if (!active.ok) return active;
    const { tenantUid, workspace } = active.value;

    const doc = workspace.documents.find((d) => d.documentId === documentId);
    if (!doc) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '昇格対象の作成文書が見つかりません。' },
      };
    }

    const nextIdRes = deps.idAndBacklink.allocateNextId(
      'evidence',
      workspace.evidences.map((e) => e.evidenceId),
    );
    if (!nextIdRes.ok) return nextIdRes;

    const promoRes = deps.documentRevision.buildPromotionToEvidencePlan(
      doc,
      nextIdRes.value,
      deps.clock.nowIso(),
    );
    if (!promoRes.ok) return promoRes;

    const latest = doc.revisions[doc.revisions.length - 1];
    const bodyText = latest?.payload.kind === 'markdown' ? latest.payload.markdownBody : '';

    workspace.evidences.push({
      evidenceId: promoRes.value.allocatedEvidenceId,
      title: `${doc.title}（確定版 v${promoRes.value.sourceVersion}）`,
      fileName: `${doc.documentId}_v${promoRes.value.sourceVersion}.md`,
      mimeType: 'text/markdown',
      fileBytes: new TextEncoder().encode(bodyText),
      pageCount: 1,
      integrity: {
        evidenceId: promoRes.value.allocatedEvidenceId,
        originalHashes: promoRes.value.immutableDigest,
        isPasswordProtectedPdf: false,
        softDeleted: false,
        lastVerifiedAtIso: deps.clock.nowIso(),
      },
      recipe: {
        redactions: [],
        highlights: [],
        stripExifOnExport: true,
        layoutMode: 'original',
      },
    });

    const persistRes = await encryptAndPersistCaseChunk(
      tenantUid,
      workspace,
      'evidence-promotion',
      `ev-${promoRes.value.allocatedEvidenceId}`,
      promoRes.value,
    );
    if (!persistRes.ok) return persistRes;

    rebuildCaseIndexes(workspace);
    return { ok: true, value: { evidenceId: promoRes.value.allocatedEvidenceId } };
  };

  const importChatTranscript = async (input: {
    readonly rawText: string;
    readonly platform: ChatPlatformKind;
    readonly tzOffsetMinutes: number;
  }): Promise<Result<ChatDiffReport>> => {
    const active = requireActiveCase();
    if (!active.ok) return active;
    const { tenantUid, workspace } = active.value;

    const parsedRes = deps.chatDiff.parseTranscript(
      input.rawText,
      input.platform,
      input.tzOffsetMinutes,
    );
    if (!parsedRes.ok) return parsedRes;

    const diffRes = deps.chatDiff.diffAgainstExisting(workspace.chatMessages, parsedRes.value, []);
    if (!diffRes.ok) return diffRes;

    const fallbackYmd = deps.clock.nowIso().slice(0, 10).replace(/-/g, '');
    const existingIds = workspace.chatMessages.map((m) => m.messageId);
    for (const msg of diffRes.value.newMessages) {
      const msgYmd = msg.occurredAtIso.slice(0, 10).replace(/-/g, '');
      const dateYmd = /^\d{8}$/.test(msgYmd) ? msgYmd : fallbackYmd;
      const nextMsgId = deps.idAndBacklink.allocateNextId('message', existingIds, dateYmd);
      if (!nextMsgId.ok) return nextMsgId;
      existingIds.push(nextMsgId.value);
      workspace.chatMessages.push({
        ...msg,
        messageId: nextMsgId.value,
      });
    }

    const persistRes = await encryptAndPersistCaseChunk(
      tenantUid,
      workspace,
      'chat-messages',
      'chat-log',
      workspace.chatMessages,
    );
    if (!persistRes.ok) return persistRes;

    rebuildCaseIndexes(workspace);
    return diffRes;
  };

  const migrateMasterAsset = async (input: O02MigrateMasterAssetInput): Promise<Result<void>> => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;
    if (!deps.sessionPort.isConfirmationApproved('migrate-master-asset')) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: 'マスター資産移設の確認承認が必要です。' },
      };
    }

    const targetWorkspace = cases.get(input.targetCaseId);
    const keyRing = deps.sessionPort.getUnlockedKeyRing();
    if (!targetWorkspace || !keyRing) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '移設先の事案または鍵リングが見つかりません。' },
      };
    }

    if (input.direction === 'case-to-case') {
      if (!cases.has(input.sourceCaseId)) {
        return {
          ok: false,
          error: { code: 'NOT_FOUND', message: '移設元の事案が見つかりません。' },
        };
      }
      if (input.sourceCaseId === input.targetCaseId) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '移設元と移設先に同一のワークスペースは指定できません。',
          },
        };
      }
    }

    const sourceBytes = new TextEncoder().encode(
      JSON.stringify({ assetKind: input.assetKind, assetId: input.assetId }),
    );
    const sourceDigestRes = deps.dualHash.computeDualHash(sourceBytes);
    if (!sourceDigestRes.ok) return sourceDigestRes;

    // Phase 1: Plan & cross-case reference guard (D-04)
    const planRes = deps.migrationPlanner.planMigration(
      input.direction === 'case-to-case'
        ? {
            direction: 'case-to-case',
            mode: input.mode,
            assetKind: input.assetKind,
            assetId: input.assetId,
            sourceCaseId: input.sourceCaseId ?? '',
            targetCaseId: input.targetCaseId,
            expectedSourceDigest: sourceDigestRes.value,
            allCases: deps.sessionPort.getCaseReferenceSnapshots(),
          }
        : {
            direction: input.direction,
            mode: input.mode,
            assetKind: input.assetKind,
            assetId: input.assetId,
            targetCaseId: input.targetCaseId,
            expectedSourceDigest: sourceDigestRes.value,
            allCases: deps.sessionPort.getCaseReferenceSnapshots(),
          },
    );
    if (!planRes.ok) return planRes;

    const targetKey =
      planRes.value.targetScope === 'global' ? keyRing.glk : targetWorkspace.caseKey;
    const targetAad: AadContext = {
      tenantUid: session.value.tenantUid,
      scope: planRes.value.targetScope,
      caseId: planRes.value.targetScope === 'global' ? 'GLOBAL' : input.targetCaseId,
      recordType: `migrated-${input.assetKind}`,
      recordId: input.assetId,
      keyVersion: 1,
    };

    // Phase 2: prepare-reencrypt & verify-digest
    const reencryptedRes = await deps.cryptoWorker.encryptBytesAsync(
      sourceBytes,
      targetKey,
      targetAad,
    );
    if (!reencryptedRes.ok) return reencryptedRes;

    const decryptedVerifyRes = await deps.cryptoWorker.decryptBytesAsync(
      reencryptedRes.value,
      targetKey,
      targetAad,
    );
    if (!decryptedVerifyRes.ok) return decryptedVerifyRes;

    const verifyDigestRes = deps.dualHash.computeDualHash(decryptedVerifyRes.value);
    if (!verifyDigestRes.ok) return verifyDigestRes;

    const commitCheck = deps.migrationPlanner.verifyReencryptedCommit(
      planRes.value,
      verifyDigestRes.value,
    );
    if (!commitCheck.ok) return commitCheck;

    // Phase 3: write-target (MUST succeed before any source deletion)
    const targetScopeRef =
      planRes.value.targetScope === 'global'
        ? ({ scope: 'global' } as const)
        : ({ scope: 'case', caseId: input.targetCaseId } as const);
    const writeTargetRes = await deps.syncOrchestrator.persistEncryptedChunk({
      scopeRef: targetScopeRef,
      chunkId: `${input.assetKind}-${input.assetId}`,
      envelope: reencryptedRes.value,
    });
    if (!writeTargetRes.ok) {
      // Rollback invariant: keep source untouched when write-target fails
      return writeTargetRes;
    }

    // Phase 4: delete-source-if-move
    if (commitCheck.value.shouldDeleteSource && deps.sessionPort.deleteEncryptedChunk) {
      const sourceCaseId =
        planRes.value.sourceScope === 'global'
          ? 'GLOBAL'
          : input.direction === 'case-to-case'
            ? input.sourceCaseId
            : input.targetCaseId;
      const delRes = await deps.sessionPort.deleteEncryptedChunk({
        scope: planRes.value.sourceScope,
        caseId: sourceCaseId,
        chunkId: `${input.assetKind}-${input.assetId}`,
      });
      if (!delRes.ok) return delRes;
    }

    return { ok: true, value: undefined };
  };

  const allocateNextGlobalTemplateId = (templates: readonly ReusableTemplateSpec[]): string => {
    let maxSeq = 0;
    for (const tpl of templates) {
      const match = /^TPL-(\d+)$/.exec(tpl.templateId);
      if (!match?.[1]) continue;
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isSafeInteger(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
    return `TPL-${String(maxSeq + 1).padStart(3, '0')}`;
  };

  const createDocumentFromTemplate = async (input: {
    readonly templateId: string;
    readonly titleOverride?: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }): Promise<Result<{ readonly documentId: string }>> => {
    const active = requireActiveCase();
    if (!active.ok) return active;
    const { tenantUid, workspace } = active.value;

    const templates = deps.sessionPort.getGlobalTemplates?.() ?? [];
    const template = templates.find((item) => item.templateId === input.templateId);
    if (!template) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '指定された共通テンプレートが見つかりません。' },
      };
    }

    const nextIdRes = deps.idAndBacklink.allocateNextId(
      'document',
      workspace.documents.map((d) => d.documentId),
    );
    if (!nextIdRes.ok) return nextIdRes;

    const builtRes = deps.documentRevision.buildDocumentFromTemplate({
      template,
      allocatedDocumentId: nextIdRes.value,
      createdAtIso: deps.clock.nowIso(),
      titleOverride: input.titleOverride,
      placeholderValues: input.placeholderValues,
    });
    if (!builtRes.ok) return builtRes;

    const persistRes = await encryptAndPersistCaseChunk(
      tenantUid,
      workspace,
      'document',
      `doc-${builtRes.value.documentId}`,
      builtRes.value,
    );
    if (!persistRes.ok) return persistRes;

    workspace.documents.push(builtRes.value);
    rebuildCaseIndexes(workspace);
    return { ok: true, value: { documentId: builtRes.value.documentId } };
  };

  const convertDocumentToGlobalTemplate = async (input: {
    readonly documentId: string;
    readonly category: string;
    readonly titleOverride?: string;
    readonly sanitizeWithPseudonyms: boolean;
  }): Promise<
    Result<{
      readonly templateId: string;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
    }>
  > => {
    const active = requireActiveCase();
    if (!active.ok) return active;
    const { tenantUid, workspace } = active.value;

    if (!deps.sessionPort.isConfirmationApproved('convert-doc-to-template')) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: '作成文書の共通テンプレート化には確認承認が必要です。',
        },
      };
    }

    const doc = workspace.documents.find((d) => d.documentId === input.documentId);
    if (!doc) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '雛形化対象の作成文書が見つかりません。' },
      };
    }
    if (doc.format !== 'markdown-canvas') {
      return {
        ok: false,
        error: {
          code: 'UNSUPPORTED_FORMAT',
          message: '共通テンプレート化は Markdown キャンバス文書のみ対応しています。',
        },
      };
    }

    const latest = doc.revisions[doc.revisions.length - 1];
    if (latest?.payload.kind !== 'markdown') {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '有効な Markdown 版が存在しないためテンプレート化できません。',
        },
      };
    }

    const keyRing = deps.sessionPort.getUnlockedKeyRing();
    if (!keyRing) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '復号済み鍵リング（GLK）が利用できません。',
        },
      };
    }

    const rawTitle = input.titleOverride !== undefined ? input.titleOverride : doc.title;
    const rawBody = latest.payload.markdownBody;
    let effectiveTitle = rawTitle;
    let effectiveBody = rawBody;

    if (input.sanitizeWithPseudonyms) {
      const mergedRules = deps.sessionPort.getMergedPseudonymRules(workspace.caseId);
      const maskedTitleRes = deps.pseudonymEngine.applyPseudonyms(rawTitle, mergedRules);
      if (!maskedTitleRes.ok) return maskedTitleRes;
      const maskedBodyRes = deps.pseudonymEngine.applyPseudonyms(rawBody, mergedRules);
      if (!maskedBodyRes.ok) return maskedBodyRes;
      effectiveTitle = maskedTitleRes.value.outputText;
      effectiveBody = maskedBodyRes.value.outputText;
    }

    const existingTemplates = deps.sessionPort.getGlobalTemplates?.() ?? [];
    const templateId = allocateNextGlobalTemplateId(existingTemplates);

    const templateRes = deps.documentRevision.buildTemplateFromDocument({
      doc,
      allocatedTemplateId: templateId,
      category: input.category,
      sanitizedMarkdownBody: effectiveBody,
      titleOverride: effectiveTitle,
      createdAtIso: deps.clock.nowIso(),
    });
    if (!templateRes.ok) return templateRes;

    const template = templateRes.value;
    const residualPiiWarnings: readonly ResidualPiiWarning[] = [
      ...deps.pseudonymEngine.detectResidualPii(template.title),
      ...deps.pseudonymEngine.detectResidualPii(template.body),
    ];

    const aad: AadContext = {
      tenantUid,
      scope: 'global',
      caseId: 'global',
      recordType: 'global-template',
      recordId: template.templateId,
      keyVersion: 1,
    };
    const templateBytes = new TextEncoder().encode(JSON.stringify(template));
    const encRes = await deps.cryptoWorker.encryptBytesAsync(templateBytes, keyRing.glk, aad);
    if (!encRes.ok) return encRes;

    const persistRes = await deps.syncOrchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'global' },
      chunkId: `template-${template.templateId}`,
      envelope: encRes.value,
    });
    if (!persistRes.ok) return persistRes;

    if (deps.sessionPort.saveGlobalTemplate) {
      const saveRes = await deps.sessionPort.saveGlobalTemplate(template);
      if (!saveRes.ok) return saveRes;
    }

    return {
      ok: true,
      value: {
        templateId: template.templateId,
        residualPiiWarnings,
      },
    };
  };

  const convertAiPromptToGlobalTemplate = async (input: {
    readonly title: string;
    readonly category: string;
    readonly promptBody: string;
    readonly sanitizeWithPseudonyms: boolean;
  }): Promise<
    Result<{
      readonly templateId: string;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
    }>
  > => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;
    const { tenantUid } = session.value;

    if (!deps.sessionPort.isConfirmationApproved('convert-doc-to-template')) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: 'AI 指示テンプレートの登録には確認承認が必要です。',
        },
      };
    }

    const keyRing = deps.sessionPort.getUnlockedKeyRing();
    if (!keyRing) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '復号済み鍵リング（GLK）が利用できません。',
        },
      };
    }

    let effectiveTitle = input.title;
    let effectiveBody = input.promptBody;
    if (input.sanitizeWithPseudonyms && activeCaseId) {
      const mergedRules = deps.sessionPort.getMergedPseudonymRules(activeCaseId);
      const maskedTitleRes = deps.pseudonymEngine.applyPseudonyms(effectiveTitle, mergedRules);
      if (!maskedTitleRes.ok) return maskedTitleRes;
      const maskedBodyRes = deps.pseudonymEngine.applyPseudonyms(effectiveBody, mergedRules);
      if (!maskedBodyRes.ok) return maskedBodyRes;
      effectiveTitle = maskedTitleRes.value.outputText;
      effectiveBody = maskedBodyRes.value.outputText;
    }

    const existingTemplates = deps.sessionPort.getGlobalTemplates?.() ?? [];
    const templateId = allocateNextGlobalTemplateId(existingTemplates);
    if (!deps.documentRevision.buildTemplateFromAiPrompt) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'AI 指示テンプレート生成エンジンが利用できません。',
        },
      };
    }
    const builtRes = deps.documentRevision.buildTemplateFromAiPrompt({
      allocatedTemplateId: templateId,
      title: effectiveTitle,
      category: input.category,
      promptBody: effectiveBody,
      createdAtIso: deps.clock.nowIso(),
    });
    if (!builtRes.ok) return builtRes;

    const template = builtRes.value;
    const residualPiiWarnings: readonly ResidualPiiWarning[] = [
      ...deps.pseudonymEngine.detectResidualPii(template.title),
      ...deps.pseudonymEngine.detectResidualPii(template.body),
    ];

    const aad: AadContext = {
      tenantUid,
      scope: 'global',
      caseId: 'global',
      recordType: 'global-ai-prompt-template',
      recordId: template.templateId,
      keyVersion: 1,
    };
    const templateBytes = new TextEncoder().encode(JSON.stringify(template));
    const encRes = await deps.cryptoWorker.encryptBytesAsync(templateBytes, keyRing.glk, aad);
    if (!encRes.ok) return encRes;

    const persistRes = await deps.syncOrchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'global' },
      chunkId: `template-${template.templateId}`,
      envelope: encRes.value,
    });
    if (!persistRes.ok) return persistRes;

    if (deps.sessionPort.saveGlobalTemplate) {
      const saveRes = await deps.sessionPort.saveGlobalTemplate(template);
      if (!saveRes.ok) return saveRes;
    }

    return {
      ok: true,
      value: {
        templateId: template.templateId,
        residualPiiWarnings,
      },
    };
  };

  const applyGlobalAiPromptTemplate = async (input: {
    readonly templateId: string;
    readonly placeholderValues?: Readonly<Record<string, string>>;
  }): Promise<
    Result<{ readonly title: string; readonly category: string; readonly body: string }>
  > => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;

    const templates = deps.sessionPort.getGlobalTemplates?.() ?? [];
    const template = templates.find((item) => item.templateId === input.templateId);
    if (!template) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '指定された AI 指示テンプレートが見つかりません。' },
      };
    }
    if (template.kind !== 'ai-prompt') {
      return {
        ok: false,
        error: {
          code: 'UNSUPPORTED_FORMAT',
          message: '文書テンプレートは AI 指示テンプレートとして適用できません。',
        },
      };
    }
    if (!deps.documentRevision.applyAiPromptTemplate) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'AI 指示テンプレート適用エンジンが利用できません。',
        },
      };
    }
    return deps.documentRevision.applyAiPromptTemplate({
      template,
      placeholderValues: input.placeholderValues,
    });
  };

  const migratePseudonymRule = async (input: {
    readonly direction: MigrationDirection;
    readonly mode: MigrationMode;
    readonly ruleId: string;
    readonly targetCaseId: string;
  }): Promise<Result<PseudonymRuleMigrationOutcome>> => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;

    if (!deps.sessionPort.isConfirmationApproved('migrate-master-asset')) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: '仮名辞書項目の移設には確認承認が必要です。',
        },
      };
    }

    if (
      !deps.sessionPort.getGlobalPseudonymRules ||
      !deps.sessionPort.getCasePseudonymRules ||
      !deps.sessionPort.savePseudonymRuleMigration
    ) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '仮名辞書移設に必要なセッションポートが提供されていません。',
        },
      };
    }

    const targetWorkspace = cases.get(input.targetCaseId);
    if (!targetWorkspace) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '移設先の事案が見つかりません。' },
      };
    }

    const keyRing = deps.sessionPort.getUnlockedKeyRing();
    if (!keyRing) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '復号済み鍵リング（GLK/CK）が利用できません。',
        },
      };
    }

    const globalRules = deps.sessionPort.getGlobalPseudonymRules();
    const caseRules = deps.sessionPort.getCasePseudonymRules(input.targetCaseId);

    if (input.direction === 'case-to-case') {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '事案間の仮名ルール移設は専用ワークフロー経由で実行してください。',
        },
      };
    }

    // Guard cross-case references via D-04 before applying rule transformation
    const guardDigestRes = deps.dualHash.computeDualHash(new TextEncoder().encode(input.ruleId));
    if (!guardDigestRes.ok) return guardDigestRes;
    const guardPlanRes = deps.migrationPlanner.planMigration({
      direction: input.direction,
      mode: input.mode,
      assetKind: 'pii-rule',
      assetId: input.ruleId,
      targetCaseId: input.targetCaseId,
      expectedSourceDigest: guardDigestRes.value,
      allCases: deps.sessionPort.getCaseReferenceSnapshots(),
    });
    if (!guardPlanRes.ok) return guardPlanRes;

    let migrationRes: Result<PseudonymRuleMigrationOutcome>;
    if (input.mode === 'independent-copy') {
      const existingIds = new Set<string>([
        ...globalRules.map((r) => r.id),
        ...caseRules.map((r) => r.id),
      ]);
      let seq = 1;
      let allocatedCopyRuleId = `${input.ruleId}__copy_${seq}`;
      while (existingIds.has(allocatedCopyRuleId)) {
        seq += 1;
        allocatedCopyRuleId = `${input.ruleId}__copy_${seq}`;
      }
      migrationRes = deps.pseudonymEngine.applyRuleScopeMigration({
        direction: input.direction,
        mode: 'independent-copy',
        ruleId: input.ruleId,
        globalRules,
        caseRules,
        allocatedCopyRuleId,
      });
    } else {
      migrationRes = deps.pseudonymEngine.applyRuleScopeMigration({
        direction: input.direction,
        mode: 'move',
        ruleId: input.ruleId,
        globalRules,
        caseRules,
      });
    }
    if (!migrationRes.ok) return migrationRes;

    const migratedBytes = new TextEncoder().encode(JSON.stringify(migrationRes.value.migratedRule));
    const migratedDigestRes = deps.dualHash.computeDualHash(migratedBytes);
    if (!migratedDigestRes.ok) return migratedDigestRes;

    const commitPlanRes = deps.migrationPlanner.planMigration({
      direction: input.direction,
      mode: input.mode,
      assetKind: 'pii-rule',
      assetId: input.ruleId,
      targetCaseId: input.targetCaseId,
      expectedSourceDigest: migratedDigestRes.value,
      allCases: deps.sessionPort.getCaseReferenceSnapshots(),
    });
    if (!commitPlanRes.ok) return commitPlanRes;

    const targetKey =
      commitPlanRes.value.targetScope === 'global' ? keyRing.glk : targetWorkspace.caseKey;
    const targetAad: AadContext = {
      tenantUid: session.value.tenantUid,
      scope: commitPlanRes.value.targetScope,
      caseId: commitPlanRes.value.targetScope === 'global' ? 'global' : input.targetCaseId,
      recordType: 'pseudonym-rule',
      recordId: migrationRes.value.migratedRule.id,
      keyVersion: 1,
    };

    const reencryptedRes = await deps.cryptoWorker.encryptBytesAsync(
      migratedBytes,
      targetKey,
      targetAad,
    );
    if (!reencryptedRes.ok) return reencryptedRes;

    const decryptedVerifyRes = await deps.cryptoWorker.decryptBytesAsync(
      reencryptedRes.value,
      targetKey,
      targetAad,
    );
    if (!decryptedVerifyRes.ok) return decryptedVerifyRes;

    const verifyDigestRes = deps.dualHash.computeDualHash(decryptedVerifyRes.value);
    if (!verifyDigestRes.ok) return verifyDigestRes;

    const commitCheck = deps.migrationPlanner.verifyReencryptedCommit(
      commitPlanRes.value,
      verifyDigestRes.value,
    );
    if (!commitCheck.ok) return commitCheck;

    const targetScopeRef =
      commitPlanRes.value.targetScope === 'global'
        ? ({ scope: 'global' } as const)
        : ({ scope: 'case', caseId: input.targetCaseId } as const);
    const writeTargetRes = await deps.syncOrchestrator.persistEncryptedChunk({
      scopeRef: targetScopeRef,
      chunkId: `pii-rule-${migrationRes.value.migratedRule.id}`,
      envelope: reencryptedRes.value,
    });
    if (!writeTargetRes.ok) return writeTargetRes;

    const saveMigrationRes = await deps.sessionPort.savePseudonymRuleMigration(
      input.targetCaseId,
      migrationRes.value.nextGlobalRules,
      migrationRes.value.nextCaseRules,
    );
    if (!saveMigrationRes.ok) return saveMigrationRes;

    if (commitCheck.value.shouldDeleteSource && deps.sessionPort.deleteEncryptedChunk) {
      const delRes = await deps.sessionPort.deleteEncryptedChunk({
        scope: commitPlanRes.value.sourceScope,
        caseId: commitPlanRes.value.sourceScope === 'global' ? 'global' : input.targetCaseId,
        chunkId: `pii-rule-${input.ruleId}`,
      });
      if (!delRes.ok) return delRes;
    }

    rebuildCaseIndexes(targetWorkspace);
    return { ok: true, value: migrationRes.value };
  };

  const migratePseudonymRuleBetweenCases = async (input: {
    readonly mode: MigrationMode;
    readonly ruleId: string;
    readonly sourceCaseId: string;
    readonly targetCaseId: string;
  }): Promise<Result<CaseToCasePseudonymRuleMigrationOutcome>> => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;

    if (!deps.sessionPort.isConfirmationApproved('migrate-master-asset')) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: '仮名辞書項目の移設には確認承認が必要です。',
        },
      };
    }

    if (
      !deps.sessionPort.getCasePseudonymRules ||
      !deps.sessionPort.saveCaseToCasePseudonymRuleMigration
    ) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '事案間仮名辞書移設に必要なセッションポートが提供されていません。',
        },
      };
    }

    if (input.sourceCaseId === input.targetCaseId) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '移設元と移設先に同一のワークスペースは指定できません。',
        },
      };
    }

    const sourceWorkspace = cases.get(input.sourceCaseId);
    const targetWorkspace = cases.get(input.targetCaseId);
    if (!sourceWorkspace || !targetWorkspace) {
      return {
        ok: false,
        error: { code: 'NOT_FOUND', message: '移設元または移設先の事案が見つかりません。' },
      };
    }

    const sourceRules = deps.sessionPort.getCasePseudonymRules(input.sourceCaseId);
    const targetRules = deps.sessionPort.getCasePseudonymRules(input.targetCaseId);

    const guardDigestRes = deps.dualHash.computeDualHash(new TextEncoder().encode(input.ruleId));
    if (!guardDigestRes.ok) return guardDigestRes;
    const guardPlanRes = deps.migrationPlanner.planMigration({
      direction: 'case-to-case',
      mode: input.mode,
      assetKind: 'pii-rule',
      assetId: input.ruleId,
      sourceCaseId: input.sourceCaseId,
      targetCaseId: input.targetCaseId,
      expectedSourceDigest: guardDigestRes.value,
      allCases: deps.sessionPort.getCaseReferenceSnapshots(),
    });
    if (!guardPlanRes.ok) return guardPlanRes;

    if (!deps.pseudonymEngine.applyCaseToCaseRuleMigration) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '事案間仮名辞書移設エンジンが利用できません。',
        },
      };
    }

    let migrationRes: Result<CaseToCasePseudonymRuleMigrationOutcome>;
    if (input.mode === 'independent-copy') {
      const existingIds = new Set<string>([
        ...sourceRules.map((r) => r.id),
        ...targetRules.map((r) => r.id),
      ]);
      let seq = 1;
      let allocatedCopyRuleId = `${input.ruleId}__copy_${seq}`;
      while (existingIds.has(allocatedCopyRuleId)) {
        seq += 1;
        allocatedCopyRuleId = `${input.ruleId}__copy_${seq}`;
      }
      migrationRes = deps.pseudonymEngine.applyCaseToCaseRuleMigration({
        mode: 'independent-copy',
        ruleId: input.ruleId,
        sourceCaseRules: sourceRules,
        targetCaseRules: targetRules,
        allocatedCopyRuleId,
      });
    } else {
      migrationRes = deps.pseudonymEngine.applyCaseToCaseRuleMigration({
        mode: 'move',
        ruleId: input.ruleId,
        sourceCaseRules: sourceRules,
        targetCaseRules: targetRules,
      });
    }
    if (!migrationRes.ok) return migrationRes;

    const migratedBytes = new TextEncoder().encode(JSON.stringify(migrationRes.value.migratedRule));
    const migratedDigestRes = deps.dualHash.computeDualHash(migratedBytes);
    if (!migratedDigestRes.ok) return migratedDigestRes;

    const commitPlanRes = deps.migrationPlanner.planMigration({
      direction: 'case-to-case',
      mode: input.mode,
      assetKind: 'pii-rule',
      assetId: input.ruleId,
      sourceCaseId: input.sourceCaseId,
      targetCaseId: input.targetCaseId,
      expectedSourceDigest: migratedDigestRes.value,
      allCases: deps.sessionPort.getCaseReferenceSnapshots(),
    });
    if (!commitPlanRes.ok) return commitPlanRes;

    const targetAad: AadContext = {
      tenantUid: session.value.tenantUid,
      scope: 'case',
      caseId: input.targetCaseId,
      recordType: 'pseudonym-rule',
      recordId: migrationRes.value.migratedRule.id,
      keyVersion: 1,
    };

    const reencryptedRes = await deps.cryptoWorker.encryptBytesAsync(
      migratedBytes,
      targetWorkspace.caseKey,
      targetAad,
    );
    if (!reencryptedRes.ok) return reencryptedRes;

    const decryptedVerifyRes = await deps.cryptoWorker.decryptBytesAsync(
      reencryptedRes.value,
      targetWorkspace.caseKey,
      targetAad,
    );
    if (!decryptedVerifyRes.ok) return decryptedVerifyRes;

    const verifyDigestRes = deps.dualHash.computeDualHash(decryptedVerifyRes.value);
    if (!verifyDigestRes.ok) return verifyDigestRes;

    const commitCheck = deps.migrationPlanner.verifyReencryptedCommit(
      commitPlanRes.value,
      verifyDigestRes.value,
    );
    if (!commitCheck.ok) return commitCheck;

    const writeTargetRes = await deps.syncOrchestrator.persistEncryptedChunk({
      scopeRef: { scope: 'case', caseId: input.targetCaseId },
      chunkId: `pii-rule-${migrationRes.value.migratedRule.id}`,
      envelope: reencryptedRes.value,
    });
    if (!writeTargetRes.ok) return writeTargetRes;

    const saveMigrationRes = await deps.sessionPort.saveCaseToCasePseudonymRuleMigration(
      input.sourceCaseId,
      input.targetCaseId,
      migrationRes.value.nextSourceCaseRules,
      migrationRes.value.nextTargetCaseRules,
    );
    if (!saveMigrationRes.ok) return saveMigrationRes;

    if (commitCheck.value.shouldDeleteSource && deps.sessionPort.deleteEncryptedChunk) {
      const delRes = await deps.sessionPort.deleteEncryptedChunk({
        scope: 'case',
        caseId: input.sourceCaseId,
        chunkId: `pii-rule-${input.ruleId}`,
      });
      if (!delRes.ok) return delRes;
    }

    rebuildCaseIndexes(sourceWorkspace);
    rebuildCaseIndexes(targetWorkspace);
    return { ok: true, value: migrationRes.value };
  };

  const searchActiveCase = (
    query: string,
    displayMode: NameDisplayMode,
  ): Result<readonly SearchHit[]> => {
    const active = requireActiveCase();
    if (!active.ok) return active;

    const { workspace } = active.value;
    const targetIndex =
      displayMode === 'pseudonym' ? workspace.pseudonymIndex : workspace.realNameIndex;
    if (!targetIndex) {
      return { ok: true, value: [] };
    }
    return deps.searchIndex.querySearchIndex(targetIndex, { query });
  };

  const getBacklinks = (entityId: string): Result<readonly BacklinkEntry[]> => {
    const active = requireActiveCase();
    if (!active.ok) return active;
    return { ok: true, value: active.value.workspace.backlinks[entityId] ?? [] };
  };

  const parseEnvelopeFromBytes = (bytes: Uint8Array): CascadeEnvelope | null => {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<CascadeEnvelope>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.ciphertextBase64 !== 'string' ||
        typeof parsed.aadCanonical !== 'string'
      ) {
        return null;
      }
      return parsed as CascadeEnvelope;
    } catch {
      return null;
    }
  };

  const generateUniqueCaseId = (
    existingCaseIds: readonly string[],
    sourceCaseId: string,
  ): string => {
    const existing = new Set<string>([...existingCaseIds, sourceCaseId]);
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const randBytes = deps.csprng.randomBytes(8);
      const hex = Array.from(randBytes)
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
      const candidate = `case-${hex}`;
      if (!existing.has(candidate)) {
        return candidate;
      }
    }
    caseCounter += 1;
    return `case-copy-${deps.clock.nowEpochMs()}-${caseCounter}`;
  };

  const deepCopyCaseWorkspace = async (
    input: DeepCopyCaseWorkspaceInput,
  ): Promise<Result<DeepCopyCaseWorkspaceOutcome>> => {
    const session = requireUnlockedSession();
    if (!session.ok) return session;
    const { tenantUid } = session.value;

    if (!deps.sessionPort.isConfirmationApproved('deep-copy-case')) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: 'ワークスペースの完全コピーを実行するには確認承認が必要です。',
        },
      };
    }

    if (
      !deps.sessionPort.getCaseDeepCopySource ||
      !deps.sessionPort.allocateAndWrapCaseKey ||
      !deps.sessionPort.commitDeepCopiedCase
    ) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'ワークスペース完全コピーに必要なセッションポートが接続されていません。',
        },
      };
    }

    const keyRing = deps.sessionPort.getUnlockedKeyRing();
    if (!keyRing) {
      return {
        ok: false,
        error: { code: 'AUTHORIZATION_DENIED', message: '解錠済み鍵リングが存在しません。' },
      };
    }

    const sourceRes = await deps.sessionPort.getCaseDeepCopySource(input.sourceCaseId);
    if (!sourceRes.ok) {
      return sourceRes;
    }
    const source = sourceRes.value;

    const oldCaseKey = keyRing.caseKeys[source.sourceCaseId];
    if (!oldCaseKey) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '複製元事案の暗号鍵（CK）が見つかりません。',
        },
      };
    }

    const newCaseId = generateUniqueCaseId(source.existingCaseIds, source.sourceCaseId);
    const planRes = deps.migrationPlanner.planWorkspaceDeepCopy({
      sourceCaseId: source.sourceCaseId,
      sourceCaseTitle: source.sourceCaseTitle,
      newCaseId,
      newTitle: input.newTitle,
      existingCaseIds: source.existingCaseIds,
      ...(input.includeTrash !== undefined ? { includeTrash: input.includeTrash } : {}),
      ...(input.includeAiChatHistory !== undefined
        ? { includeAiChatHistory: input.includeAiChatHistory }
        : {}),
      blobs: source.blobs,
    });
    if (!planRes.ok) {
      return planRes;
    }
    const plan = planRes.value;

    const taskId = `deep-copy-${newCaseId}-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'ワークスペースと全原本ファイルを独立再暗号化コピー中');

    const allocKeyRes = await deps.sessionPort.allocateAndWrapCaseKey(newCaseId);
    if (!allocKeyRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: allocKeyRes.error.message,
      });
      return allocKeyRes;
    }

    const rawNewCaseKey = allocKeyRes.value.rawCaseKey;
    const writtenBlobKeys: string[] = [];
    const blobKeyMap: Record<string, string> = {};
    const missingBlobKeys: string[] = [];

    const rollbackAll = async (): Promise<void> => {
      for (const writtenKey of writtenBlobKeys) {
        await deps.indexedDbStore.deleteEncryptedBlob(writtenKey);
      }
      if (deps.sessionPort.rollbackAllocatedCaseKey) {
        await deps.sessionPort.rollbackAllocatedCaseKey(newCaseId);
      }
    };

    try {
      const totalSteps = Math.max(plan.blobSteps.length, 1);
      for (let idx = 0; idx < plan.blobSteps.length; idx += 1) {
        const step = plan.blobSteps[idx];
        if (!step) continue;

        deps.uiFeedback.updateTaskProgress(taskId, ((idx + 1) / totalSteps) * 90, {
          processed: idx + 1,
          total: plan.blobSteps.length,
        });

        let sourceEnvelope: CascadeEnvelope | null = null;
        const localBlobRes = await deps.indexedDbStore.getEncryptedBlob(step.sourceBlobKey);
        if (localBlobRes.ok && localBlobRes.value) {
          sourceEnvelope = parseEnvelopeFromBytes(localBlobRes.value);
        }

        if (!sourceEnvelope && deps.sessionPort.fetchRemoteEncryptedBlob) {
          const remoteBlobRes = await deps.sessionPort.fetchRemoteEncryptedBlob(step.sourceBlobKey);
          if (remoteBlobRes.ok && remoteBlobRes.value) {
            sourceEnvelope = remoteBlobRes.value;
          }
        }

        if (!sourceEnvelope) {
          missingBlobKeys.push(step.sourceBlobKey);
          continue;
        }

        const srcAad: AadContext = {
          tenantUid,
          scope: 'case',
          caseId: source.sourceCaseId,
          recordType: step.sourceAad.recordType,
          recordId: step.sourceAad.recordId,
          keyVersion: step.sourceAad.keyVersion,
        };
        const decryptedRes = await deps.cryptoWorker.decryptBytesAsync(
          sourceEnvelope,
          oldCaseKey,
          srcAad,
        );
        if (!decryptedRes.ok) {
          await rollbackAll();
          deps.uiFeedback.finishTask(taskId, {
            ok: false,
            rawErrorMessage: decryptedRes.error.message,
          });
          return decryptedRes;
        }

        const plainBytes = decryptedRes.value;
        try {
          const actualDigestRes = deps.dualHash.computeDualHash(plainBytes);
          if (!actualDigestRes.ok) {
            await rollbackAll();
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: actualDigestRes.error.message,
            });
            return actualDigestRes;
          }

          const sha256Equal = deps.dualHash.constantTimeEqualHex(
            actualDigestRes.value.sha256,
            step.expectedDigest.sha256,
          );
          const sha512Equal = deps.dualHash.constantTimeEqualHex(
            actualDigestRes.value.sha512,
            step.expectedDigest.sha512,
          );
          if (!sha256Equal || !sha512Equal) {
            await rollbackAll();
            const mismatchMessage = `原本ファイル（${step.assetId}）のハッシュ検証に失敗したため完全コピーを中止しました。`;
            deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: mismatchMessage });
            return {
              ok: false,
              error: { code: 'INVARIANT_VIOLATION', message: mismatchMessage },
            };
          }

          const targetAad: AadContext = {
            tenantUid,
            scope: 'case',
            caseId: newCaseId,
            recordType: step.targetAad.recordType,
            recordId: step.targetAad.recordId,
            keyVersion: step.targetAad.keyVersion,
          };
          const reencryptedRes = await deps.cryptoWorker.encryptBytesAsync(
            plainBytes,
            rawNewCaseKey,
            targetAad,
          );
          if (!reencryptedRes.ok) {
            await rollbackAll();
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: reencryptedRes.error.message,
            });
            return reencryptedRes;
          }

          const putRes = await deps.indexedDbStore.putEncryptedBlob(
            step.targetBlobKey,
            new TextEncoder().encode(JSON.stringify(reencryptedRes.value)),
          );
          if (!putRes.ok) {
            await rollbackAll();
            deps.uiFeedback.finishTask(taskId, {
              ok: false,
              rawErrorMessage: putRes.error.message,
            });
            return putRes;
          }

          writtenBlobKeys.push(step.targetBlobKey);
          blobKeyMap[step.sourceBlobKey] = step.targetBlobKey;
        } finally {
          plainBytes.fill(0);
        }
      }

      const copiedAtIso = deps.clock.nowIso();
      let clonedPayloadBytes = new Uint8Array(source.casePayloadBytes);
      try {
        const parsedCase = JSON.parse(new TextDecoder().decode(source.casePayloadBytes)) as Record<
          string,
          unknown
        >;
        if (parsedCase && typeof parsedCase === 'object') {
          const clonedRecord: Record<string, unknown> = {
            ...parsedCase,
            id: newCaseId,
            title: plan.newTitle,
            shares: [],
            copiedFromCaseId: source.sourceCaseId,
            copiedAtIso,
          };
          if (!plan.includeAiChatHistory) {
            clonedRecord.aiChatSessions = [];
            clonedRecord.aiChatHistory = [];
          }
          clonedPayloadBytes = new TextEncoder().encode(JSON.stringify(clonedRecord));
        }
      } catch {
        clonedPayloadBytes = new Uint8Array(source.casePayloadBytes);
      }

      const caseAad: AadContext = {
        tenantUid,
        scope: 'case',
        caseId: newCaseId,
        recordType: 'case-root',
        recordId: newCaseId,
        keyVersion: 1,
      };
      let encryptedCaseEnvelope: CascadeEnvelope;
      try {
        const encCaseRes = await deps.cryptoWorker.encryptBytesAsync(
          clonedPayloadBytes,
          rawNewCaseKey,
          caseAad,
        );
        if (!encCaseRes.ok) {
          await rollbackAll();
          deps.uiFeedback.finishTask(taskId, {
            ok: false,
            rawErrorMessage: encCaseRes.error.message,
          });
          return encCaseRes;
        }
        encryptedCaseEnvelope = encCaseRes.value;
      } finally {
        clonedPayloadBytes.fill(0);
      }

      const commitRes = await deps.sessionPort.commitDeepCopiedCase({
        sourceCaseId: source.sourceCaseId,
        newCaseId,
        newTitle: plan.newTitle,
        copiedAtIso,
        includeTrash: plan.includeTrash,
        includeAiChatHistory: plan.includeAiChatHistory,
        blobKeyMap,
        encryptedCaseEnvelope,
      });
      if (!commitRes.ok) {
        await rollbackAll();
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: commitRes.error.message,
        });
        return commitRes;
      }

      deps.uiFeedback.finishTask(taskId, { ok: true });
      return {
        ok: true,
        value: {
          newCaseId,
          sourceCaseId: source.sourceCaseId,
          newTitle: plan.newTitle,
          copiedAtIso,
          copiedBlobCount: writtenBlobKeys.length,
          missingBlobKeys,
          estimatedAddedBytes: plan.estimatedAddedBytes,
        },
      };
    } finally {
      rawNewCaseKey.fill(0);
    }
  };

  const normalizeLegacyActorEdgesToAttributes = async (
    caseId: string,
  ): Promise<
    Result<{ readonly normalizedEntityCount: number; readonly removedEdgeCount: number }>
  > => {
    if (!deps.sessionPort.isUnlocked()) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: '金庫がロックされているため、人物参照属性の正規化を実行できません。',
        },
      };
    }
    if (!caseId || caseId.trim().length === 0) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', field: 'caseId', message: '事案IDを指定してください。' },
      };
    }
    // 実際のグラフレコード統合は上位ワークスペースストアの投影関数と連動する
    return {
      ok: true,
      value: { normalizedEntityCount: 0, removedEdgeCount: 0 },
    };
  };

  return {
    createCase,
    deepCopyCaseWorkspace,
    switchActiveCase,
    cryptographicallyEraseCase,
    ingestOriginalEvidence,
    transitionEvidenceTrashState,
    listTrashItems,
    transitionEntityTrashState,
    updateRedactionRecipe,
    previewOfficeDocument,
    saveDocumentRevision,
    promoteDocumentToEvidence,
    createDocumentFromTemplate,
    convertDocumentToGlobalTemplate,
    convertAiPromptToGlobalTemplate,
    applyGlobalAiPromptTemplate,
    importChatTranscript,
    migrateMasterAsset,
    migratePseudonymRule,
    migratePseudonymRuleBetweenCases,
    searchActiveCase,
    getBacklinks,
    normalizeLegacyActorEdgesToAttributes,
  };
}
