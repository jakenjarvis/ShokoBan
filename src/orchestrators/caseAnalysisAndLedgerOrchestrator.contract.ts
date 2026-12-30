/**
 * IF契約: O-07 CaseAnalysisAndLedgerOrchestrator (Rev.6)
 * 参照IF定義書: docs/interfaces/O07-case-analysis-and-ledger-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 * Rev.5 (REQ-167): 法的期限登録（registerLegalDeadline: Result<LegalDeadlineRecord>）、
 * ノードAI検証フラグ解決状態のE2EE永続化（toggleNodeAiFlagResolved）、および
 * 案A人物関係線（ACT-↔ACT-）の監査/編集整合（knownActorIds / periodLabel / basisRefs / 端点編集）を追加。
 * Rev.6 (REQ-170, REQ-171, REQ-173): 全 9 種エンティティの統一日時表現（temporalExpression）更新
 * （updateEntityTemporalExpression）および時系列関連エッジ 2 種（timeline-next / causes）との
 * 単一トランザクション双方向同期（非時系列 10 種エッジ・causes・確定暦日・未配置ノード案A保護）を追加。
 */

import type { CryptoWorkerClient } from '../adapters/crypto/cryptoWorkerClient.contract';
import type {
  ClockPort,
  ContextCategory,
  DatePrecision,
  EntityKind,
  Result,
  TemporalExpression,
} from '../domain/common/contracts';
import type { UnlockedKeyRing } from '../domain/crypto/keyHierarchyEngine.contract';
import type {
  ActualTransaction,
  ContractPaymentLedgerEngine,
  MnAllocation,
  PassbookImportDirection,
  PassbookStatementRow,
  PaymentAgreementSpec,
  ReconciledScheduleRow,
  ScheduledTransaction,
} from '../domain/finance/contractPaymentLedgerEngine.contract';
import type {
  DelayDamagesInput,
  DelayDamagesResult,
  SmallClaimsCapEvaluation,
  StatutoryClaimCalculator,
} from '../domain/finance/statutoryClaimCalculator.contract';
import type {
  ClaimAdmissionStatus,
  ClaimPleadingSummary,
  ClaimRecord,
  ClaimSide,
  FactEvidenceGraphEngine,
  FactGraphAudit,
  FactGraphEdge,
  FactGraphEdgePatch,
  FactGraphNode,
} from '../domain/graph/factEvidenceGraphEngine.contract';
import type {
  ActorNodeRecord,
  ActorRelationRecord,
  OrgAndRelationAudit,
  OrgAndRelationChartEngine,
} from '../domain/graph/orgAndRelationChartEngine.contract';
import type { UnifiedIdAndBacklinkEngine } from '../domain/identity/unifiedIdAndBacklinkEngine.contract';
import type {
  ImmutableAuditEntry,
  ImmutableAuditTrailEngine,
} from '../domain/timeline/immutableAuditTrailEngine.contract';
import type {
  EvaluatedDeadline,
  LegalDeadlineEngine,
  LegalDeadlineRecord,
} from '../domain/timeline/legalDeadlineEngine.contract';
import type {
  EstimatedDateRange,
  MultiScaleTimelineEngine,
  ProjectedTimelineEntry,
  TimelineProjectionItem,
} from '../domain/timeline/multiScaleTimelineEngine.contract';
import type { SyncAndPreservationOrchestrator } from './syncAndPreservationOrchestrator.contract';
import type { WorkspaceUiFeedbackOrchestrator } from './workspaceUiFeedbackOrchestrator.contract';

export interface StoredCaseEventRecord {
  readonly eventId: string;
  readonly occurredAt: string | null;
  readonly precision: DatePrecision;
  readonly temporalExpression?: TemporalExpression;
  readonly lexoRank: string;
  readonly title: string;
  readonly description: string;
  readonly linkedIds: readonly string[];
  readonly actorIds?: readonly string[];
  readonly anchorPrevEventId?: string | null;
  readonly anchorNextEventId?: string | null;
  readonly estimatedRange?: EstimatedDateRange;
  readonly auditHistory: readonly ImmutableAuditEntry[];
}

export interface StoredCaseMessageSummary {
  readonly messageId: string;
  readonly occurredAtIso: string;
  readonly recordedAtIso: string;
  readonly senderRawName: string;
  readonly actorId?: string;
  readonly bodySummary: string;
  readonly temporalExpression?: TemporalExpression;
}

export interface StoredActorEntityLink {
  readonly entityKind: EntityKind;
  readonly entityId: string;
  readonly actorIds: readonly string[];
}

export interface StoredCaseContextRecord {
  readonly contextId: string;
  readonly title: string;
  readonly description: string;
  readonly category: ContextCategory;
  readonly periodNote?: string;
  readonly temporalExpression?: TemporalExpression;
  readonly actorIds: readonly string[];
  readonly evidenceIds: readonly string[];
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly softDeleted?: boolean;
}

export interface CaseAnalysisStateSnapshot {
  readonly caseId: string;
  readonly events: readonly StoredCaseEventRecord[];
  readonly contexts?: readonly StoredCaseContextRecord[];
  readonly deadlines: readonly LegalDeadlineRecord[];
  readonly claims?: readonly ClaimRecord[];
  readonly messages?: readonly StoredCaseMessageSummary[];
  readonly actorLinkedEntities?: readonly StoredActorEntityLink[];
  readonly graphNodes: readonly FactGraphNode[];
  readonly graphEdges: readonly FactGraphEdge[];
  readonly actors: readonly ActorNodeRecord[];
  readonly relations: readonly ActorRelationRecord[];
  readonly agreements: readonly PaymentAgreementSpec[];
  readonly scheduledTransactions: readonly ScheduledTransaction[];
  readonly actualTransactions: readonly ActualTransaction[];
  readonly allocations: readonly MnAllocation[];
  /** REQ-170: E-/DOC- 等を含む全 9 種エンティティの統一日時表現（refId 索引・任意） */
  readonly temporalExpressionsByRefId?: Readonly<Record<string, TemporalExpression>>;
}

export interface CaseAnalysisContextPort {
  isVaultUnlocked(): boolean;
  getTenantUid(): string | null;
  getUnlockedKeyRing(): UnlockedKeyRing | null;
  getCaseSnapshot(caseId: string): CaseAnalysisStateSnapshot | null;
  updateCaseSnapshot(caseId: string, updated: CaseAnalysisStateSnapshot): void;
}

export interface CaseAnalysisAndLedgerOrchestratorDeps {
  readonly idAndBacklink: UnifiedIdAndBacklinkEngine;
  readonly ledgerEngine: ContractPaymentLedgerEngine;
  readonly claimCalculator: StatutoryClaimCalculator;
  readonly timelineEngine: MultiScaleTimelineEngine;
  readonly auditTrailEngine: ImmutableAuditTrailEngine;
  readonly deadlineEngine: LegalDeadlineEngine;
  readonly factGraphEngine: FactEvidenceGraphEngine;
  readonly orgChartEngine: OrgAndRelationChartEngine;
  readonly cryptoWorker: CryptoWorkerClient;
  readonly syncOrchestrator: SyncAndPreservationOrchestrator;
  readonly uiFeedback: WorkspaceUiFeedbackOrchestrator;
  readonly context: CaseAnalysisContextPort;
  readonly clock: ClockPort;
}

export type PassbookDiscrepancyPolicy = 'reject' | 'allow-with-user-confirmation';

export interface PassbookStatementImportInput {
  readonly caseId: string;
  readonly rawStatementText: string;
  readonly openingBalanceYen: number;
  readonly direction: PassbookImportDirection;
  readonly sourceEvidenceId?: string;
  readonly agreementId?: string;
  readonly payerActorId?: string;
  readonly payeeActorId?: string;
  readonly depositKind?: ActualTransaction['kind'];
  readonly withdrawalKind?: ActualTransaction['kind'];
  readonly discrepancyPolicy?: PassbookDiscrepancyPolicy;
}

export interface PassbookStatementImportResult {
  readonly parsedRows: readonly PassbookStatementRow[];
  readonly audit: {
    readonly balanced: boolean;
    readonly discrepancyRowIndexes: readonly number[];
  };
  readonly recordedTransactions: readonly ActualTransaction[];
}

export interface CaseAnalysisAndLedgerOrchestrator {
  upsertEventWithAudit(input: {
    readonly caseId: string;
    readonly eventId?: string;
    readonly occurredAt: string | null;
    readonly precision: DatePrecision;
    readonly temporalExpression?: TemporalExpression;
    readonly title: string;
    readonly description: string;
    readonly editReason: string;
  }): Promise<Result<{ readonly eventId: string; readonly auditEntry: ImmutableAuditEntry }>>;
  insertUnknownDateEvent(input: {
    readonly caseId: string;
    readonly prevEventId: string | null;
    readonly nextEventId: string | null;
    readonly title: string;
    readonly description: string;
  }): Promise<Result<{ readonly eventId: string; readonly estimatedRange: EstimatedDateRange }>>;
  buildUnifiedTimeline(caseId: string): Result<readonly TimelineProjectionItem[]>;
  buildUnifiedTimelineWithRanges(caseId: string): Result<readonly ProjectedTimelineEntry[]>;
  evaluateCaseDeadlines(caseId: string, todayYmd: string): Result<readonly EvaluatedDeadline[]>;
  upsertClaim(input: {
    readonly caseId: string;
    readonly claimId?: string;
    readonly side: ClaimSide;
    readonly title: string;
    readonly statement: string;
    readonly admissionStatus: ClaimAdmissionStatus;
    readonly referenceDateYmd: string | null;
    readonly temporalExpression?: TemporalExpression;
    readonly linkedRefs: readonly string[];
    readonly rebuttalNote?: string;
  }): Promise<Result<{ readonly claim: ClaimRecord; readonly summary: ClaimPleadingSummary }>>;
  evaluateClaimsAndAdmissions(caseId: string): Result<{
    readonly claims: readonly ClaimRecord[];
    readonly summary: ClaimPleadingSummary;
  }>;
  upsertContext?(input: {
    readonly caseId: string;
    readonly contextId?: string;
    readonly title: string;
    readonly description: string;
    readonly category: ContextCategory;
    readonly periodNote?: string;
    readonly temporalExpression?: TemporalExpression;
    readonly actorIds?: readonly string[];
    readonly evidenceIds?: readonly string[];
  }): Promise<Result<{ readonly context: StoredCaseContextRecord }>>;
  updateFactGraphEdge?(input: {
    readonly caseId: string;
    readonly edgeId: string;
    readonly patch: FactGraphEdgePatch;
  }): Promise<Result<{ readonly edges: readonly FactGraphEdge[] }>>;
  /** REQ-167 #4: ノードに付与された AI 検証フラグの解決済/未解決状態を事案 CK 暗号化で永続化する */
  toggleNodeAiFlagResolved?(input: {
    readonly caseId: string;
    readonly nodeId: string;
    readonly flagId: string;
  }): Promise<
    Result<{ readonly nodeId: string; readonly flagId: string; readonly resolved: boolean }>
  >;
  /** REQ-167 #3: 法的期限（DDL-）を採番・検証して CK 暗号化永続化し、採番済実IDレコードを返却する */
  registerLegalDeadline?(input: {
    readonly caseId: string;
    readonly title: string;
    readonly dueDateYmd: string;
    readonly category: LegalDeadlineRecord['category'];
    readonly temporalExpression?: TemporalExpression;
    readonly description?: string;
    readonly lawRef?: string;
    readonly originEventId?: string;
    readonly involvedActorIds?: readonly string[];
  }): Promise<Result<{ readonly deadline: LegalDeadlineRecord }>>;
  /** REQ-145 / REQ-170: MSG- の原本発言日時・送信元・元本文・改変検知ハッシュを絶対不変のまま非破壊メタ（整理用 temporalExpression 含む）のみ更新する */
  updateMessageMetadata?(input: {
    readonly caseId: string;
    readonly messageId: string;
    readonly title?: string;
    readonly memo?: string;
    readonly temporalExpression?: TemporalExpression;
    readonly involvedActorIds?: readonly string[];
    readonly linkedRefs?: readonly string[];
  }): Promise<Result<{ readonly messageId: string }>>;
  /**
   * REQ-170 / REQ-171: 任意の対象エンティティ（EVT/CTX/CLM/DDL/AGR/TX/MSG/E/DOC）の統一日時表現を検証・更新し、
   * 両端が graphNodes に配置済の場合のみ D-14.planTemporalToEdgeSync で timeline-next エッジを単一トランザクション同期する。
   */
  updateEntityTemporalExpression?(input: {
    readonly caseId: string;
    readonly entityRefId: string;
    readonly temporalExpression: TemporalExpression;
    readonly editReason?: string;
  }): Promise<
    Result<{
      readonly entityRefId: string;
      readonly temporalExpression: TemporalExpression;
      readonly edges: readonly FactGraphEdge[];
    }>
  >;
  buildFactEvidenceGraph(caseId: string): Result<{
    readonly nodes: readonly FactGraphNode[];
    readonly edges: readonly FactGraphEdge[];
    readonly audit: FactGraphAudit;
  }>;
  buildOrgOrRelationChart(caseId: string): Result<{
    readonly actors: readonly ActorNodeRecord[];
    readonly relations: readonly ActorRelationRecord[];
    readonly audit: OrgAndRelationAudit;
  }>;
  buildActorDossier(
    caseId: string,
    actorId: string,
  ): Result<{
    readonly actor: ActorNodeRecord;
    readonly relatedRelations: readonly ActorRelationRecord[];
    readonly linkedEntityIdsByKind: Readonly<Record<EntityKind, readonly string[]>>;
    readonly linkedCounts: Readonly<Record<EntityKind, number>>;
  }>;
  registerAgreementAndExpandSchedule(
    caseId: string,
    spec: PaymentAgreementSpec,
  ): Promise<Result<{ readonly scheduledCount: number }>>;
  recordActualTransactionAndReconcile(
    caseId: string,
    tx: ActualTransaction,
    allocations: readonly MnAllocation[],
  ): Promise<Result<{ readonly reconciledRows: readonly ReconciledScheduleRow[] }>>;
  importPassbookStatementAndRecordTransactions(
    input: PassbookStatementImportInput,
  ): Promise<Result<PassbookStatementImportResult>>;
  simulateDelayDamagesAndFees(input: {
    readonly caseId: string;
    readonly delayInput: DelayDamagesInput;
    readonly claimAmountYen: number;
  }): Result<{
    readonly delayDamages: DelayDamagesResult;
    readonly smallClaimsEvaluation: SmallClaimsCapEvaluation;
    readonly stampFeeYen: number;
  }>;
}
