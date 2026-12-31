/**
 * 証拠番（ShokoBan）Phase 1 & 2 確定ボールト・オーケストレーション契約（SSOT）
 *
 * 部品名: VaultOrchestrationContract
 * 単一責務（1文）: 暗号化金庫内の全データモデル（共通マスタ／事案別データ／進捗タスク／
 *                 ゴミ箱／共有リンク／BYO-AI・クラウド設定）の不変条件と状態遷移契約を定義する。
 * 非責務: 暗号アルゴリズム詳細、UI描画、直接DOM操作。
 */

import type { R2Config, RegisteredAiProfile } from '../adapters/contracts';
import type { AiWriteProposal } from '../domain/ai/aiConsultantToolEngine.contract';
import type { CanonicalVaultBackupBundle } from '../domain/backup/vaultBackupSerializer.contract';
import type {
  DataFormatSemVer,
  DomainErrorCode,
  TemporalExpression,
} from '../domain/common/contracts';
import type {
  BackgroundLockPolicy,
  ReauthTimeoutPreset,
} from '../domain/config/vaultConfigPolicy.contract';
import type {
  Argon2Params,
  CascadeEnvelope,
  ChatMessageRecord,
  ContextCategory,
  ContextRecord,
  DataScope,
  DisputeTypeKey,
  DualHashDigest,
  FinancialTransaction,
  FontSizeScale,
  GraphEdge,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  GraphNode,
  LawArticleSnapshot,
  LegalDeadline,
  OperationMode,
  OutputPosition,
  PartySide,
  PaymentAgreement,
  PaymentAllocation,
  PresentationRecipe,
  PseudonymRule,
  Result,
  StorageProviderId,
  TimelineEvent,
  TransactionKind,
  WrappedKeyRecord,
} from '../domain/contracts';
import type { PaymentScheduleType } from '../domain/finance/contractPaymentLedgerEngine.contract';
import type {
  ClaimAdmissionStatus,
  ClaimPleadingSummary,
  ClaimRecord,
  ClaimSide,
} from '../domain/graph/factEvidenceGraphEngine.contract';
import type { WorkspaceSheet } from '../domain/graph/workspaceSheetEngine.contract';
import type { ResolvedCourtKind } from '../domain/legal/disputeProcedureGuideEngine.contract';
import type {
  ECertifiedMailMarginsMm,
  ECertifiedMailOrientation,
  ECertifiedMailStampMarginEdge,
} from '../domain/output/certifiedMailFormatter.contract';
import type { LegalDeadlineCategory } from '../domain/timeline/legalDeadlineEngine.contract';

export type {
  ClaimAdmissionStatus,
  ClaimPleadingSummary,
  ClaimRecord,
  ClaimSide,
  ContextCategory,
  ContextRecord,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  WorkspaceSheet,
};

// ============================================================================
// 人物・組織マスタ（共通 GLK / 事案別 CK 双方向移設対応）
// ============================================================================

export type ActorKind =
  | 'unset'
  | 'person'
  | 'organization'
  | 'department'
  | 'public-agency'
  | 'professional'
  | 'account-anonymous'
  | 'other';

export interface ActorRecord {
  readonly id: string; // ACT-001
  readonly scope: DataScope;
  readonly caseId?: string; // scope === 'case' のとき必須
  readonly kind: ActorKind;
  readonly realName: string;
  readonly aliasName: string;
  readonly roleLabel: string; // 立場ニュートラルな役割（契約相手・賃貸人・担当者・目撃者等）
  readonly organizationName?: string;
  readonly parentActorId?: string;
  readonly contactMemo?: string;
  readonly bankAccountMemo?: string; // 金融機関・口座種別・名義メモ（仮名保護対象）
  readonly postalCode?: string;
  readonly address?: string;
  readonly litigationRole?: 'plaintiff' | 'defendant' | 'third-party';
  readonly partySide?: PartySide;
  readonly chatAliases: readonly string[];
  readonly notes: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

// ============================================================================
// 原本証跡 (E-...) ＆ 作成文書 (DOC-...)
// ============================================================================

export interface SubAnchorBookmark {
  readonly id: string;
  readonly anchor: string; // @02:14-02:48 | #p3 | #row12
  readonly summary: string;
  readonly excerpt: string;
  readonly linkedRefs: readonly string[];
}

export type EvidenceCategory =
  | 'unset'
  | 'contract'
  | 'bank-passbook'
  | 'receipt-invoice'
  | 'chat-export'
  | 'sns-web'
  | 'call-log'
  | 'photo-video'
  | 'audio'
  | 'notice'
  | 'medical-certificate'
  | 'work-record'
  | 'official-certificate'
  | 'memo-diary'
  | 'other';

export interface EvidenceRecord {
  readonly id: string; // E-001
  readonly title: string;
  readonly category: EvidenceCategory;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly hashes: DualHashDigest;
  readonly storageProvider: StorageProviderId;
  readonly storageBlobKey?: string;
  readonly cloudFileRef?: string;
  readonly isPasswordProtectedPdf?: boolean;
  readonly groupKey?: string; // 枝番グループ
  readonly branchIndex?: number;
  readonly ocrText: string;
  readonly subAnchors: readonly SubAnchorBookmark[];
  readonly recipe: PresentationRecipe;
  readonly recordedAtIso: string;
  readonly lastVerifiedAtIso?: string | null;
  readonly sourceDocId?: string; // DOC-... から不変証跡へ昇格した場合の元ID
  readonly description?: string;
  /** REQ-170: 原本日時（recordedAtIso）・ハッシュを 1 バイトも改変せず保持する任意の時系列整理メタデータ */
  readonly temporalExpression?: TemporalExpression;
  readonly involvedActorIds?: readonly string[];
  readonly linkedRefs?: readonly string[];
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export interface MarkdownVersionSnapshot {
  readonly version: number;
  readonly savedAtIso: string;
  readonly summary: string;
  readonly content: string;
}

export interface WorkingDocumentRecord {
  readonly id: string; // DOC-001
  readonly title: string;
  readonly docKind: 'markdown' | 'office-checkout' | 'google-doc-link';
  readonly content: string;
  readonly externalUrl?: string;
  readonly officeFileName?: string;
  readonly officePreviewText?: string;
  readonly officeBlobKey?: string;
  readonly officeMimeType?: string;
  readonly officeFileSizeBytes?: number;
  readonly officeFileHash?: DualHashDigest;
  readonly officeCheckedOutAtIso?: string | null;
  readonly snapshotEvidenceIds?: readonly string[];
  readonly versions: readonly MarkdownVersionSnapshot[];
  readonly linkedRefs: readonly string[];
  readonly involvedActorIds?: readonly string[];
  /** REQ-170: 統一日時表現（任意・未設定時は updatedAtIso 等を自動解釈） */
  readonly temporalExpression?: TemporalExpression;
  readonly updatedAtIso: string;
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export interface GlobalTemplateRecord {
  readonly id: string; // TPL-001
  readonly kind: 'document-template' | 'ai-prompt';
  readonly title: string;
  readonly category: string;
  readonly body: string;
  readonly sourceDocumentId?: string;
  readonly sourceVersion?: number;
  readonly updatedAtIso: string;
}

export interface CaseAiPromptRecord {
  readonly id: string; // PRM-001
  readonly title: string;
  readonly category: string;
  readonly body: string;
  readonly sourceTemplateId?: string;
  readonly updatedAtIso: string;
}

export interface CaseActorOverride {
  readonly actorId: string;
  readonly aliasNameOverride?: string;
  readonly roleLabelOverride?: string;
  readonly updatedAtIso: string;
}

// ============================================================================
// 法令スナップショット・AIメモ・共有リンク
// ============================================================================

export interface SavedLawRecord {
  readonly snapshot: LawArticleSnapshot;
  readonly scope: DataScope;
  readonly caseId?: string;
  readonly userMemo: string;
  readonly aiExplanation?: string;
  readonly linkedRefs: readonly string[];
  readonly involvedActorIds?: readonly string[];
  readonly savedAtIso: string;
  readonly softDeleted?: boolean;
  readonly deletedAtIso?: string | null;
}

export interface ScopedShareRecord {
  readonly shareId: string;
  readonly caseId: string;
  readonly title: string;
  readonly permission: 'view-only' | 'download-allowed';
  readonly maxViews: number;
  readonly viewCount: number;
  readonly expiresAtIso: string;
  readonly revoked: boolean;
  readonly shareUrlWithFragment?: string; // 作成直後のコピー用（永続化しない）
  readonly createdAtIso: string;
}

// ============================================================================
// 事案データ本体（事案独立 Case Key (CK) 単位で暗号化）
// ============================================================================

export type AiConsultantProposalStatus = 'pending' | 'applied' | 'rejected' | 'undone';

export interface ECertifiedMailDraftRecord {
  readonly orientation: ECertifiedMailOrientation;
  readonly fontSizePt: number;
  readonly marginsMm: ECertifiedMailMarginsMm;
  readonly stampMarginEdge: ECertifiedMailStampMarginEdge;
  readonly title: string;
  readonly documentDateText: string;
  readonly senderName: string;
  readonly senderAddress: string;
  readonly recipientName: string;
  readonly recipientAddress: string;
  readonly bodyText: string;
  readonly updatedAtIso: string;
}

export interface AiConsultantLegacyGraphUndoRef {
  readonly undoKind?: 'graph-legacy';
  readonly createdNodeId?: string;
  readonly createdEdgeId?: string;
  readonly createdEntityKind?: string;
  readonly createdEntityId?: string;
  readonly previousNodeTitle?: string;
  readonly previousNodeSummary?: string;
  readonly updatedNodeId?: string;
  readonly updatedEntityKind?:
    | 'fact'
    | 'context'
    | 'claim'
    | 'actor'
    | 'document'
    | 'deadline'
    | 'agreement'
    | 'transaction';
  readonly updatedEntityId?: string;
  readonly previousEntityTitle?: string;
  readonly previousEntityBody?: string;
  readonly previousContextCategory?: ContextCategory;
  readonly previousActorKind?: ActorKind;
  readonly previousTransactionKind?: TransactionKind;
  readonly previousDeadlineCategory?: LegalDeadlineCategory;
  readonly previousScheduleType?: PaymentScheduleType;
  readonly previousInvolvedActorIds?: readonly string[];
  readonly previousOccurredAt?: string | null;
  readonly previousTemporalExpression?: TemporalExpression;
  readonly previousEndDateYmd?: string;
  readonly previousDueDateYmd?: string;
  readonly previousAmountYen?: number;
  readonly previousRoleLabel?: string;
  readonly previousPartySide?: PartySide;
  readonly previousPeriodNote?: string;
  readonly previousClaimSide?: ClaimSide;
  readonly resolvedTempId?: string;
  readonly previousUpdatedAtIso?: string;
}

export type AiConsultantAppliedUndoRef =
  | AiConsultantLegacyGraphUndoRef
  | {
      readonly undoKind: 'update-case-meta';
      readonly previousCaseMeta: {
        readonly title: string;
        readonly summary: string;
        readonly disputeType: DisputeTypeKey;
        readonly hearingCheatSheet: string;
        readonly enforcementMemo: string;
      };
    }
  | {
      readonly undoKind: 'select-court';
      readonly previousCourtSelection: {
        readonly targetCourtName: string;
        readonly targetCourtKind?: ResolvedCourtKind;
        readonly targetCourtPrefecture?: string;
        readonly targetCourtPostageHintYen?: number;
        readonly targetCourtJurisdictionMemo?: string;
        readonly targetCourtSource?: 'preset' | 'manual';
      };
    }
  | {
      readonly undoKind: 'draft-paper-certified-mail';
      readonly previousCertifiedMailDraft: string | undefined;
    }
  | {
      readonly undoKind: 'draft-e-certified-mail';
      readonly previousECertifiedMailDraft: ECertifiedMailDraftRecord | undefined;
    }
  | {
      readonly undoKind: 'upsert-pseudonym-rule';
      readonly previousPseudonymRules: readonly PseudonymRule[];
    }
  | {
      readonly undoKind: 'update-evidence-presentation-meta';
      readonly previousEvidenceMeta: {
        readonly evidenceId: string;
        readonly title: string;
        readonly category?: EvidenceCategory;
        readonly groupKey?: string;
        readonly branchIndex?: number;
      };
    }
  | {
      readonly undoKind: 'soft-delete-node';
      readonly targetNodeId: string;
      readonly targetRefId: string;
      readonly entityKind:
        | 'evidence'
        | 'document'
        | 'message'
        | 'event'
        | 'context'
        | 'actor'
        | 'agreement'
        | 'transaction'
        | 'claim'
        | 'deadline'
        | 'law'
        | null;
    }
  | {
      readonly undoKind: 'disconnect-edge';
      readonly removedEdge: GraphEdge;
    }
  | {
      readonly undoKind: 'update-edge';
      readonly previousEdge: GraphEdge;
    };

export interface AiConsultantProposalRecord {
  readonly proposal: AiWriteProposal;
  readonly status: AiConsultantProposalStatus;
  readonly appliedAtIso?: string;
  readonly undoRef?: AiConsultantAppliedUndoRef;
}

export type AiConsultantMessageDeliveryStatus = 'sending' | 'sent' | 'failed';

export interface AiConsultantThreadMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly createdAtIso: string;
  readonly deliveryStatus?: AiConsultantMessageDeliveryStatus;
  readonly deliveryError?: string;
  readonly toolTrace?: readonly {
    readonly callId: string;
    readonly toolName: string;
    readonly status: 'executed' | 'proposed' | 'rejected';
    readonly summary: string;
  }[];
  readonly proposals?: readonly AiConsultantProposalRecord[];
  readonly egovVerifiedLawIds?: readonly string[];
  readonly residualPiiWarningCount?: number;
  readonly pseudonymized?: boolean;
}

export interface AiSessionVerifiedLawContext {
  readonly lawId: string;
  readonly lawTitle: string;
  readonly lawNum: string;
  readonly articleNum?: string;
  readonly articleCaption?: string;
  readonly excerpt: string;
  readonly verifiedAtIso: string;
}

export interface AiConsultantSessionRecord {
  readonly sessionId: string;
  readonly title: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly archived: boolean;
  readonly handoffSummary?: string;
  readonly compactedFromSessionId?: string;
  readonly profileLabel?: string;
  readonly verifiedLawContexts?: readonly AiSessionVerifiedLawContext[];
  readonly messages: readonly AiConsultantThreadMessage[];
}

export interface CaseRecord {
  readonly id: string;
  readonly title: string;
  readonly disputeType: DisputeTypeKey;
  readonly summary: string;
  readonly targetCourtName: string;
  readonly targetCourtKind?: ResolvedCourtKind;
  readonly targetCourtPrefecture?: string;
  readonly targetCourtPostageHintYen?: number;
  readonly targetCourtJurisdictionMemo?: string;
  readonly targetCourtSource?: 'preset' | 'manual';
  readonly certifiedMailDraft?: string;
  readonly eCertifiedMailDraft?: ECertifiedMailDraftRecord;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly revision: number;
  readonly actors: readonly ActorRecord[];
  readonly pseudonymRules: readonly PseudonymRule[];
  readonly evidences: readonly EvidenceRecord[];
  readonly documents: readonly WorkingDocumentRecord[];
  readonly messages: readonly ChatMessageRecord[];
  readonly agreements: readonly PaymentAgreement[];
  readonly transactions: readonly FinancialTransaction[];
  readonly allocations: readonly PaymentAllocation[];
  readonly timelineEvents: readonly TimelineEvent[];
  readonly contexts?: readonly ContextRecord[];
  readonly deadlines: readonly LegalDeadline[];
  readonly claims?: readonly ClaimRecord[];
  readonly aiPrompts?: readonly CaseAiPromptRecord[];
  readonly graphNodes: readonly GraphNode[];
  readonly graphEdges: readonly GraphEdge[];
  readonly lawRefs: readonly SavedLawRecord[];
  readonly shares: readonly ScopedShareRecord[];
  readonly aiConsultantThread?: readonly AiConsultantThreadMessage[];
  readonly aiConsultantSessions?: readonly AiConsultantSessionRecord[];
  readonly activeAiConsultantSessionId?: string | null;
  readonly enforcementMemo: string;
  readonly hearingCheatSheet: string;
  readonly actorOverrides?: Readonly<Record<string, CaseActorOverride>>;
  readonly preferredStorageProvider?: StorageProviderId;
  readonly copiedFromCaseId?: string;
  readonly copiedAtIso?: string;
  /** REQ-183: Excel/draw.io 型マルチシート一覧（任意・未設定旧データは無破壊で初期関係マップ1枚へ正規化） */
  readonly workspaceSheets?: readonly WorkspaceSheet[];
  readonly activeWorkspaceSheetId?: string | null;
}

// ============================================================================
// 共通マスタ＆設定（GLK 単位で暗号化）
// ============================================================================

export interface SyncConflictEntry {
  readonly id: string;
  readonly scope: DataScope;
  readonly caseId: string;
  readonly chunkId: string;
  readonly localRevision: number;
  readonly remoteRevision: number;
  readonly detectedAtIso: string;
  readonly conflictBackupChunkId: string;
  readonly summary: string;
  readonly resolved: boolean;
  readonly remoteEnvelope?: CascadeEnvelope;
  readonly provider?: StorageProviderId;
  readonly remoteObjectRef?: string;
}

export interface OfflineSyncQueueRecord {
  readonly chunkKey: string;
  readonly scope: DataScope;
  readonly caseId: string;
  readonly chunkId: string;
  readonly revision: number;
  readonly queuedAtIso: string;
  readonly retryCount: number;
  readonly lastErrorCode?: DomainErrorCode | null;
  readonly lastErrorMessage?: string;
}

export interface CloudSyncStatusSnapshot {
  readonly lifecycle: 'idle' | 'syncing' | 'conflict-pending' | 'error';
  readonly lastSyncedAtIso: string | null;
  readonly activeFirestoreLiveSync: boolean;
  readonly activeEtagPolling: boolean;
  readonly lastRemoteEtags: Readonly<Record<string, string>>;
  readonly lastErrorMessage: string | null;
  readonly isOnline?: boolean;
  readonly pendingOfflineQueueCount?: number;
}

export interface GlobalVaultPayload {
  readonly revision: number;
  readonly actors: readonly ActorRecord[];
  readonly pseudonymRules: readonly PseudonymRule[];
  readonly lawBookmarks: readonly SavedLawRecord[];
  readonly evidences?: readonly EvidenceRecord[];
  readonly documents?: readonly WorkingDocumentRecord[];
  readonly templates?: readonly GlobalTemplateRecord[];
  readonly aiProfiles: readonly RegisteredAiProfile[];
  readonly activeAiProfileId: string;
  readonly r2Config?: R2Config;
  readonly googleDriveByoClientId?: string;
  readonly dropboxByoClientId?: string;
  readonly dropboxAccessTokenMemo?: string;
  readonly byoFirebaseConfigJson?: string;
  readonly cloudProviderPriority?: readonly StorageProviderId[];
  readonly largeBinaryOffloadThresholdBytes?: number;
  readonly autoEtagSyncEnabled?: boolean;
  readonly autoEtagSyncIntervalSec?: number;
  readonly autoLockMinutes: number;
  readonly backgroundLockPolicy?: BackgroundLockPolicy;
  readonly reauthTimeoutPreset?: ReauthTimeoutPreset;
  readonly fontSize: FontSizeScale;
  readonly darkMode: boolean;
  readonly defaultOutputPosition: OutputPosition;
}

// ============================================================================
// 金庫ヘッダー（パスフレーズ＋リカバリーキーのラップ情報のみ・平文ゼロ）
// ============================================================================

export interface VaultKeyHeader {
  readonly version: 1;
  readonly tenantUid: string;
  readonly operationMode: OperationMode;
  readonly argon2Params: Argon2Params;
  readonly wrappedMvkByKek: WrappedKeyRecord;
  readonly wrappedMvkByRecovery: WrappedKeyRecord;
  readonly wrappedGlkByMvk: WrappedKeyRecord;
  readonly wrappedCaseKeysByMvk: Readonly<Record<string, WrappedKeyRecord>>;
  /** REQ-139: 暗号学的完全消去（shred）済み事案IDの Tombstone リスト（同期マージは和集合・Tombstone-Wins） */
  readonly shreddedCaseIds?: readonly string[];
  /** REQ-139: 鍵ヘッダーの単調増加リビジョン（未設定の既存ヘッダーは 1 として扱う） */
  readonly headerRevision?: number;
  /** REQ-139: パスフレーズ／Argon2id 再設定世代（未設定の既存ヘッダーは 1 として扱う） */
  readonly kdfGeneration?: number;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface VaultBackupBundlePreview {
  readonly formatVersion: DataFormatSemVer;
  readonly exportedAtIso: string;
  readonly caseCount: number;
  readonly blobCount: number;
  readonly totalEncryptedBlobBytes: number;
  readonly missingBlobCount: number;
  readonly missingBlobKeys: readonly string[];
}

export interface VaultBackupExportResult {
  readonly fileName: string;
  readonly containerBytes: Uint8Array;
  readonly formatVersion: DataFormatSemVer;
  readonly caseCount: number;
  readonly blobCount: number;
  readonly missingBlobKeys: readonly string[];
  readonly totalBytes: number;
  readonly compatibilityWarnings: readonly string[];
}

export interface VaultBackupImportResult {
  readonly detectedFormatVersion: DataFormatSemVer;
  readonly restoredCaseCount: number;
  readonly restoredBlobCount: number;
}

export interface WorkspaceDeepCopyOptions {
  readonly sourceCaseId: string;
  readonly newTitle: string;
  readonly includeTrash?: boolean;
  readonly includeAiChatHistory?: boolean;
}

export interface WorkspaceDeepCopyOutcome {
  readonly newCaseId: string;
  readonly sourceCaseId: string;
  readonly newTitle: string;
  readonly copiedAtIso: string;
  readonly copiedBlobCount: number;
  readonly missingBlobKeys: readonly string[];
  readonly estimatedAddedBytes: number;
}

// ============================================================================
// 常時可視バックグラウンド進捗タスク（5大実名漏洩ガード連携）
// ============================================================================

export interface BackgroundTaskProgress {
  readonly id: string;
  readonly rawLabel: string;
  readonly percent: number; // 0..100
  readonly currentCount?: number;
  readonly totalCount?: number;
  readonly status: 'running' | 'done' | 'error';
  readonly errorDetail?: string;
}

// ============================================================================
// 純粋オーケストレーション補助関数の契約（Phase 3 Redテスト対象）
// ============================================================================

export interface BidirectionalActorMigrationOutcome {
  readonly nextGlobalActors: readonly ActorRecord[];
  readonly nextCases: readonly CaseRecord[];
  readonly mode: 'moved' | 'copied' | 'copied-due-to-shared-refs';
  readonly blockingCaseIds: readonly string[];
  readonly targetActorId: string;
}

export interface VaultStateHelpersContract {
  findCasesReferencingGlobalActor(actorId: string, cases: readonly CaseRecord[]): readonly string[];
  executeBidirectionalActorMigration(params: {
    readonly direction: 'case-to-global' | 'global-to-case' | 'case-to-case';
    readonly actorId: string;
    readonly sourceCaseId: string;
    readonly targetCaseId: string;
    readonly globalActors: readonly ActorRecord[];
    readonly cases: readonly CaseRecord[];
    readonly nowIso: string;
    readonly mode?: 'move' | 'independent-copy';
    readonly forceCopyIfShared?: boolean;
  }): Result<BidirectionalActorMigrationOutcome>;
  sanitizeBackgroundTaskLabel(
    task: BackgroundTaskProgress,
    pseudonymMode: boolean,
    mergedRules: readonly PseudonymRule[],
  ): string;
  validateCanonicalBackupBundle(raw: unknown): Result<CanonicalVaultBackupBundle<VaultKeyHeader>>;
}

export interface AnalysisLedgerActionsContract {
  readonly addLegalDeadline: (params: Omit<LegalDeadline, 'id'>) => Promise<Result<LegalDeadline>>;
  readonly toggleNodeAiFlagResolved: (
    nodeId: string,
    flagId: string,
  ) => Promise<
    Result<{ readonly nodeId: string; readonly flagId: string; readonly resolved: boolean }>
  >;
  readonly updateEntityTemporalExpression: (input: {
    readonly entityRefId: string;
    readonly temporalExpression: TemporalExpression;
    readonly editReason?: string;
  }) => Promise<
    Result<{
      readonly entityRefId: string;
      readonly temporalExpression: TemporalExpression;
    }>
  >;
}

export const DEFAULT_AI_PROFILES: readonly RegisteredAiProfile[] = [
  {
    id: 'ai-browser-rules',
    label: 'ブラウザ内ルール監査エンジン（オフライン・無料・API不要）',
    kind: 'browser-local-rules',
    baseUrl: 'local://rules',
    model: 'shokoban-objective-audit-v1',
  },
  {
    id: 'ai-local-ollama',
    label: 'ローカルLLM（Ollama / LM Studio — http://localhost:11434/v1）',
    kind: 'local-openai',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
  },
];

export const DEFAULT_GLOBAL_TEMPLATES: readonly GlobalTemplateRecord[] = [
  {
    id: 'TPL-001',
    kind: 'document-template',
    title: '事実経過書（立場ニュートラル標準雛形）',
    category: '経緯書',
    body: '# 事実経過書\n\n## 1. 事案の概要\n- 発生時期：\n- 関係当事者：\n\n## 2. 時系列の事実関係\n- YYYY/MM/DD：[EVT-...] 出来事の内容（根拠：[E-001]）\n\n## 3. 金銭・契約の経過\n- 契約内容：[AGR-001]\n- 支払実績・未払残高：[TX-...]\n',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'TPL-002',
    kind: 'document-template',
    title: '催告書・通知書ドラフト雛形',
    category: '通知書',
    body: '# 通知書\n\n令和〇年〇月〇日\n\n相手方氏名 殿\n\n通知人氏名\n\n## 請求の趣旨\n本書面到達後14日以内に、未払残金〇〇円を下記口座へお振り込みください。\n\n## 根拠資料\n- [E-001] 契約書\n- [TX-...] 支払履歴\n',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'TPL-003',
    kind: 'ai-prompt',
    title: '客観的事実リライト指示（感情語・憶測除去）',
    category: 'AI指示集',
    body: '以下の文章から感情的表現・主観的評価・憶測を取り除き、「日時・行為者・具体的事実・根拠ID」のみで構成された客観的記述へ改稿案を作成してください。法的助言は行わず表現整理に限定してください。',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
];

export function createInitialGlobalPayload(): GlobalVaultPayload {
  return {
    revision: 1,
    actors: [],
    pseudonymRules: [],
    lawBookmarks: [],
    evidences: [],
    documents: [],
    templates: [...DEFAULT_GLOBAL_TEMPLATES],
    aiProfiles: [...DEFAULT_AI_PROFILES],
    activeAiProfileId: 'ai-browser-rules',
    autoLockMinutes: 15,
    backgroundLockPolicy: '5m',
    reauthTimeoutPreset: 'always',
    fontSize: 'md',
    darkMode: false,
    defaultOutputPosition: 'neutral',
  };
}
