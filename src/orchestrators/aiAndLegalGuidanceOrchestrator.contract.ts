/**
 * IF契約: O-04 AiAndLegalGuidanceOrchestrator (Rev.9)
 * 参照IF定義書: docs/interfaces/O04-ai-and-legal-guidance-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 * Rev.9 (REQ-161):
 * - `D-35.resolveEffectiveToolCallMode` により非 OpenAI 互換プロバイダ（`gemini`/`anthropic`/`ollama-local`）で初回ターンから `json-fallback` へ自動整合。
 * - `caseReadSnapshot.existingEdges` を `D-35.validateToolCallAndBuildProposal` へ確実伝播し重複エッジ抑止を実稼働化。
 * - 同一ターン並列ツール呼び出し群の `tempId` 先行収集により、新規人物の `involvedActorIds` 紐づけおよび新規ノード間エッジ接続を検証受理。
 * - `reachedMaxToolRounds` を `executedRounds >= runtime.maxToolRounds` で正確に判定し、`case_list_nodes`（offset/limit 既定 200・最大 500）・`case_search`（limit 既定 50・最大 200）の総件数・切り詰めフラグを返却。
 */

import type {
  ByoAiClient,
  ByoAiConnectionTestReport,
  ByoAiInlineImageInput,
  ByoAiProfile,
} from '../adapters/ai/byoAiClient.contract';
import type { EgovLawApiClient } from '../adapters/egov/egovLawApiClient.contract';
import type {
  EgovCacheEntryKind,
  EgovCacheEntryRecord,
  IndexedDbVaultStore,
} from '../adapters/storage/indexedDbVaultStore.contract';
import type {
  AiConsultantLiveToolActivity,
  AiConsultantLogMessageInput,
  AiConsultantToolEngine,
  AiConsultantToolName,
  AiHearingPresetId,
  AiSessionVerifiedLawContextInput,
  AiWriteProposal,
  ExistingEdgeTupleInput,
  SessionLengthState,
} from '../domain/ai/aiConsultantToolEngine.contract';
import type { ClockPort, Result } from '../domain/common/contracts';
import type {
  CanvasDiffHunk,
  CanvasVisualDiffLine,
  CitationValidationReport,
  MarkdownCanvasDiffEngine,
} from '../domain/document/markdownCanvasDiffEngine.contract';
import type {
  ChecklistItemEvaluation,
  DisputeProcedureGuideEngine,
  DisputeTypeKey,
} from '../domain/legal/disputeProcedureGuideEngine.contract';
import type {
  EgovKeywordSearchHit,
  EgovLawParser,
  EgovLawSearchHit,
  LawRevisionSummary,
  NormalizedLawDocument,
} from '../domain/legal/egovLawParser.contract';
import type { CertifiedMailFormatter } from '../domain/output/certifiedMailFormatter.contract';
import type {
  PseudonymMappingEngine,
  PseudonymRule,
  ResidualPiiWarning,
} from '../domain/privacy/pseudonymMappingEngine.contract';
import type { RelayUrlSecurityPolicy } from '../domain/security/relayUrlSecurityPolicy.contract';
import type { WorkspaceUiFeedbackOrchestrator } from './workspaceUiFeedbackOrchestrator.contract';

export type CanonicalAiInsightMode =
  | 'timeline-contradiction'
  | 'missing-evidence'
  | 'contract-clause-risk'
  | 'uncollected-and-limitation-risk'
  | 'opponent-complaint-issues'
  | 'audio-transcript-draft'
  | 'lawyer-consultation-questions'
  | 'fact-vs-speculation'
  | 'objective-rewrite';

export type AiAnalysisTaskKind =
  | CanonicalAiInsightMode
  | 'risk-and-contradiction'
  | 'law-plain-explanation';

export interface AiInsightModeDescriptor {
  readonly mode: CanonicalAiInsightMode;
  readonly order: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  readonly label: string;
  readonly description: string;
  readonly systemPromptDirective: string;
}

export interface CanvasConversationTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly createdAtIso: string;
}

export type ByoAiAnalysisOutcome =
  | {
      readonly kind: 'completed';
      readonly restoredText: string;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
    }
  | {
      readonly kind: 'masked-prompt-fallback';
      readonly maskedPromptForCopy: string;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
    };

export type ByoAiOcrImageRedactionState = 'redacted-burn-in' | 'unredacted-original';

export type ByoAiOcrSource =
  | {
      readonly sourceKind: 'text-only';
      readonly localDraftText: string;
    }
  | {
      readonly sourceKind: 'image-only';
      readonly inlineImage: ByoAiInlineImageInput;
      readonly imageRedactionState: ByoAiOcrImageRedactionState;
    }
  | {
      readonly sourceKind: 'image-and-text';
      readonly localDraftText: string;
      readonly inlineImage: ByoAiInlineImageInput;
      readonly imageRedactionState: ByoAiOcrImageRedactionState;
    };

export interface ByoAiOcrInput {
  readonly caseId: string;
  readonly evidenceId: string;
  readonly source: ByoAiOcrSource;
  readonly profileId?: string;
  readonly signal?: AbortSignal;
}

export type ByoAiOcrOutcome =
  | {
      readonly kind: 'completed';
      readonly restoredText: string;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
      readonly imagePrivacyWarnings: readonly string[];
    }
  | {
      readonly kind: 'masked-prompt-fallback';
      readonly maskedPromptForCopy: string;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
      readonly imagePrivacyWarnings: readonly string[];
    };

export interface AiAndLegalCaseSnapshot {
  readonly caseId: string;
  readonly disputeType: DisputeTypeKey;
  readonly existingEvidenceCategories: readonly string[];
  readonly existingEntityIds: ReadonlySet<string>;
  readonly pseudonymRules: readonly PseudonymRule[];
  readonly documentsById: Readonly<Record<string, string>>;
}

export interface AiAndLegalContextPort {
  isVaultUnlocked(): boolean;
  getCaseSnapshot(caseId: string): AiAndLegalCaseSnapshot | null;
  getAiProfile(profileId?: string): ByoAiProfile | null;
  isExternalAiSendApproved(profileId: string): boolean;
  isOnline(): boolean;
}

export interface AiConsultantToolExecutionTrace {
  readonly callId: string;
  readonly toolName: AiConsultantToolName;
  readonly status: 'executed' | 'proposed' | 'rejected';
  readonly summary: string;
}

export interface AiConsultantHistoryMessage {
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly createdAtIso: string;
}

export interface AiConsultantCaseReadSnapshot {
  readonly caseTitle: string;
  readonly disputeTypeLabel: string;
  readonly summaryJson: Readonly<Record<string, unknown>>;
  readonly listNodes: (
    nodeKind?: string,
    options?: { readonly offset?: number; readonly limit?: number },
  ) => readonly Readonly<Record<string, unknown>>[];
  readonly listEdges?: (filter?: {
    readonly nodeId?: string;
    readonly edgeType?: string;
    readonly limit?: number;
  }) => readonly Readonly<Record<string, unknown>>[];
  readonly getNodeDetail: (nodeOrRefId: string) => Readonly<Record<string, unknown>> | null;
  readonly searchCase: (
    query: string,
    limit?: number,
  ) => readonly Readonly<Record<string, unknown>>[];
  readonly existingNodeIds: ReadonlySet<string>;
  readonly existingEvidenceIds?: ReadonlySet<string>;
  readonly existingEdges?: readonly ExistingEdgeTupleInput[];
  readonly getSubmissionAndSettings?: () => Readonly<Record<string, unknown>>;
  readonly listChatSessions?: (limit: number) => readonly Readonly<Record<string, unknown>>[];
  readonly searchChatLogs?: (
    query: string,
    sessionId: string | undefined,
    limit: number,
  ) => readonly Readonly<Record<string, unknown>>[];
  readonly getChatSessionMessages?: (
    sessionId: string | undefined,
    offset: number,
    limit: number,
  ) => Readonly<Record<string, unknown>> | null;
}

export interface AiConsultantTurnInput {
  readonly caseId: string;
  readonly userMessage: string;
  readonly conversationHistory?: readonly AiConsultantHistoryMessage[];
  readonly profileId?: string;
  readonly presetId?: AiHearingPresetId;
  readonly selectedNodeSummary?: string;
  readonly pseudonymizeBeforeSend?: boolean;
  readonly forceJsonFallback?: boolean;
  readonly handoffSummary?: string;
  readonly sessionLengthState?: SessionLengthState;
  readonly verifiedLawContexts?: readonly AiSessionVerifiedLawContextInput[];
  readonly caseReadSnapshot?: AiConsultantCaseReadSnapshot;
  readonly onToolActivity?: (activity: AiConsultantLiveToolActivity) => void;
  readonly signal?: AbortSignal;
}

export interface AiConsultantTurnOutcome {
  readonly assistantText: string;
  readonly toolTrace: readonly AiConsultantToolExecutionTrace[];
  readonly pendingProposals: readonly AiWriteProposal[];
  readonly residualPiiWarnings: readonly ResidualPiiWarning[];
  readonly pseudonymized: boolean;
  readonly usedFallbackProtocol: boolean;
  readonly effectiveToolMode?: 'native-tools' | 'json-fallback';
  readonly usedDeterministicSynthesisFallback?: boolean;
  readonly egovVerifiedLawIds: readonly string[];
  readonly verifiedLawContexts?: readonly AiSessionVerifiedLawContextInput[];
  readonly updatedHistory: readonly AiConsultantHistoryMessage[];
}

export interface CompactAiConsultantSessionInput {
  readonly caseId: string;
  readonly sessionTitle: string;
  readonly messages: readonly AiConsultantLogMessageInput[];
  readonly previousHandoffSummary?: string;
  readonly profileId?: string;
  readonly pseudonymizeBeforeSend?: boolean;
  readonly signal?: AbortSignal;
}

export interface CompactAiConsultantSessionOutcome {
  readonly summary: string;
  readonly method: 'llm' | 'deterministic-fallback';
  readonly residualPiiWarnings: readonly ResidualPiiWarning[];
  readonly pseudonymized: boolean;
  readonly fallbackReason?: string;
}

export interface AiAndLegalGuidanceOrchestratorDeps {
  readonly canvasDiffEngine: MarkdownCanvasDiffEngine;
  readonly pseudonymEngine: PseudonymMappingEngine;
  readonly egovLawParser: EgovLawParser;
  readonly disputeGuide: DisputeProcedureGuideEngine;
  readonly certifiedMailFormatter?: CertifiedMailFormatter;
  readonly relaySecurity: RelayUrlSecurityPolicy;
  readonly aiConsultantToolEngine?: AiConsultantToolEngine;
  readonly indexedDbStore: IndexedDbVaultStore;
  readonly egovApiClient: EgovLawApiClient;
  readonly byoAiClient: ByoAiClient;
  readonly uiFeedback: WorkspaceUiFeedbackOrchestrator;
  readonly context: AiAndLegalContextPort;
  readonly clock: ClockPort;
}

export interface AiAndLegalGuidanceOrchestrator {
  evaluateOfflineDisputeChecklist(caseId: string): Result<{
    readonly items: readonly ChecklistItemEvaluation[];
    readonly missingRequiredCount: number;
    readonly disclaimer: string;
  }>;
  listCanonicalAiInsightModes(): readonly AiInsightModeDescriptor[];
  searchEgovLaws(
    keyword: string,
    options?: { readonly limit?: number; readonly forceRefresh?: boolean },
  ): Promise<
    Result<{
      readonly hits: readonly EgovLawSearchHit[];
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  >;
  searchEgovLawKeyword(
    keyword: string,
    options?: { readonly limit?: number; readonly forceRefresh?: boolean },
  ): Promise<
    Result<{
      readonly hits: readonly EgovKeywordSearchHit[];
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  >;
  fetchEgovLawDocument(
    lawId: string,
    options?: { readonly forceRefresh?: boolean },
  ): Promise<
    Result<{
      readonly document: NormalizedLawDocument;
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  >;
  fetchEgovLawRevisions(
    lawId: string,
    options?: { readonly forceRefresh?: boolean },
  ): Promise<
    Result<{
      readonly revisions: readonly LawRevisionSummary[];
      readonly fromOfflineCache: boolean;
      readonly cachedAtIso?: string;
      readonly isStale?: boolean;
    }>
  >;
  listEgovCacheEntries(kind?: EgovCacheEntryKind): Promise<Result<readonly EgovCacheEntryRecord[]>>;
  deleteEgovCacheEntry(cacheKey: string): Promise<Result<void>>;
  clearEgovCache(): Promise<Result<void>>;
  testByoAiProfileConnection(input: {
    readonly profile: ByoAiProfile;
    readonly currentPageProtocol?: 'https:' | 'http:';
    readonly probeTools?: boolean;
    readonly signal?: AbortSignal;
  }): Promise<Result<ByoAiConnectionTestReport>>;
  runAiConsultantTurn(input: AiConsultantTurnInput): Promise<Result<AiConsultantTurnOutcome>>;
  compactAiConsultantSession(
    input: CompactAiConsultantSessionInput,
  ): Promise<Result<CompactAiConsultantSessionOutcome>>;
  runByoAiAnalysis(input: {
    readonly caseId: string;
    readonly taskKind: AiAnalysisTaskKind;
    readonly sourceText: string;
    readonly profileId?: string;
    readonly signal?: AbortSignal;
  }): Promise<Result<ByoAiAnalysisOutcome>>;
  runByoAiOcr(input: ByoAiOcrInput): Promise<Result<ByoAiOcrOutcome>>;
  proposeCanvasDiffWithAi(input: {
    readonly caseId: string;
    readonly documentId: string;
    readonly instruction: string;
    readonly profileId: string;
    readonly conversationHistory?: readonly CanvasConversationTurn[];
    readonly signal?: AbortSignal;
  }): Promise<
    Result<{
      readonly hunks: readonly CanvasDiffHunk[];
      readonly visualDiffLines: readonly CanvasVisualDiffLine[];
      readonly proposedMarkdown: string;
      readonly citationValidation: CitationValidationReport;
      readonly residualPiiWarnings: readonly ResidualPiiWarning[];
      readonly updatedConversationHistory: readonly CanvasConversationTurn[];
    }>
  >;
}
