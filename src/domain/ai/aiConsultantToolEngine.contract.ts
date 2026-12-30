/**
 * IF契約 D-35: AiConsultantToolEngine (Rev.9)
 * 参照IF定義書: docs/interfaces/D35-ai-consultant-tool-engine.md
 * 所属抽象層: pure-logic-boundary (domain-ai)
 * Rev.9 (REQ-173):
 * - `propose_create_node` / `propose_update_node` に任意の統一日時表現 `temporalExpression?: TemporalExpression` を追加し、
 *   日時不明の事実に対して架空日付を捏造せず `between` / `after` / `before` / `around` で誠実に記録する指針をシステムプロンプト・ツールスキーマへ統一反映。
 */
import type {
  ContextCategory,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  NameDisplayMode,
  Result,
  TemporalExpression,
} from '../common/contracts';
import type { GraphEdgeKind } from '../config/workspaceFlowAndWindowPolicy.contract';
import type { PaymentScheduleType } from '../finance/contractPaymentLedgerEngine.contract';
import type {
  DisputeTypeKey,
  JapaneseCourtKind,
  ResolvedSummaryCourtSpec,
  SummaryCourtSelectionInput,
} from '../legal/disputeProcedureGuideEngine.contract';
import type {
  ECertifiedMailDocumentPlan,
  ECertifiedMailDraftInput,
} from '../output/certifiedMailFormatter.contract';
import type { PseudonymRuleCategory } from '../privacy/pseudonymMappingEngine.contract';
import type { LegalDeadlineCategory } from '../timeline/legalDeadlineEngine.contract';

export type AiConsultantReadToolName =
  | 'case_get_summary'
  | 'case_list_nodes'
  | 'case_list_edges'
  | 'case_get_node_detail'
  | 'case_search'
  | 'case_get_submission_and_settings'
  | 'court_search_presets'
  | 'egov_search_laws_by_title'
  | 'egov_search_law_keyword'
  | 'egov_get_law_articles'
  | 'egov_get_law_revisions'
  | 'chat_list_sessions'
  | 'chat_search_logs'
  | 'chat_get_session_messages'
  | 'app_search_help'
  | 'app_get_help_topic';

export type AiConsultantWriteToolName =
  | 'propose_create_node'
  | 'propose_update_node'
  | 'propose_connect_edge'
  | 'propose_update_edge'
  | 'propose_update_case_meta'
  | 'propose_select_court'
  | 'propose_draft_certified_mail'
  | 'propose_upsert_pseudonym_rule'
  | 'propose_update_evidence_presentation_meta'
  | 'propose_soft_delete_node'
  | 'propose_disconnect_edge';

export type AiConsultantToolName = AiConsultantReadToolName | AiConsultantWriteToolName;

export type AiProposalSafetyTier =
  | 'standard-graph'
  | 'explicit-approval-required'
  | 'destructive-soft-delete';

export type AiToolCallMode = 'auto' | 'native-tools' | 'json-fallback';

export type AiProviderWireKind = 'openai-compatible' | 'ollama-local' | 'anthropic' | 'gemini';

export type AiConsultantToolCategory =
  | 'case-read'
  | 'court-read'
  | 'egov-read'
  | 'chat-read'
  | 'help-read'
  | 'graph-write'
  | 'case-output-write'
  | 'destructive-write';

export type ShokobanHelpCategory =
  | 'navigation-workspace'
  | 'canvas-nodes'
  | 'evidence-documents'
  | 'finance-payments'
  | 'output-share'
  | 'ai-settings-help'
  | 'sync-backup'
  | 'vault-security-trash'
  | 'privacy-pseudonym'
  | 'troubleshooting';

export interface ShokobanHelpTopic {
  readonly topicId: string;
  readonly category: ShokobanHelpCategory;
  readonly title: string;
  readonly summary: string;
  readonly screenPath: string;
  readonly keywords: readonly string[];
  readonly steps: readonly string[];
  readonly prerequisites?: readonly string[];
  readonly limitations?: readonly string[];
}

export interface ShokobanHelpSearchHit {
  readonly topicId: string;
  readonly category: ShokobanHelpCategory;
  readonly title: string;
  readonly screenPath: string;
  readonly summary: string;
  readonly score: number;
}

export interface AiRuntimeSettingsInput {
  readonly isLocalEndpoint: boolean;
  readonly timeoutSeconds?: number;
  readonly temperature?: number;
  readonly maxTokens?: number | null;
  readonly toolCallMode?: AiToolCallMode;
  readonly maxToolRounds?: number;
  readonly contextWindowMessages?: number;
  readonly customSystemNote?: string;
}

export interface ResolvedAiRuntimeSettings {
  readonly timeoutSeconds: number;
  readonly timeoutMs: number;
  readonly temperature: number;
  readonly maxTokens: number | null;
  readonly toolCallMode: AiToolCallMode;
  readonly maxToolRounds: number;
  readonly contextWindowMessages: number;
  readonly customSystemNote: string;
}

export type AiCaseMetaDisputeType = DisputeTypeKey;

export type AiPseudonymRuleCategory = PseudonymRuleCategory;

export type AiActorKind =
  | 'unset'
  | 'person'
  | 'organization'
  | 'department'
  | 'public-agency'
  | 'professional'
  | 'account-anonymous'
  | 'other';

export type AiEvidenceCategory =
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

export type AiTransactionKind =
  | 'unset'
  | 'scheduled'
  | 'actual-payment'
  | 'partial'
  | 'unpaid'
  | 'one-time'
  | 'refund'
  | 'claim-billing'
  | 'deposit-security'
  | 'expense-cost'
  | 'offset'
  | 'other';

export const AI_FORBIDDEN_SECURITY_DOMAINS = [
  'original-evidence-binary-or-deletion',
  'byo-ai-profile-credentials-and-routing',
  'vault-security-crypto-and-recovery',
  'cloud-storage-firebase-auth-and-sync',
  'trash-permanent-and-irreversible-deletion',
  'scoped-share-issuance-and-revocation',
] as const;

export type AiHearingPresetId =
  | 'initial-hearing'
  | 'missing-evidence-audit'
  | 'deep-dive-selected-node';

export interface AiHearingPresetDescriptor {
  readonly id: AiHearingPresetId;
  readonly label: string;
  readonly description: string;
  readonly starterUserMessage: string;
  readonly promptDirective: string;
}

export interface AiConsultantToolDefinition {
  readonly name: AiConsultantToolName;
  readonly accessKind: 'read' | 'write-proposal';
  readonly category?: AiConsultantToolCategory;
  readonly description: string;
  readonly whenToCall?: string;
  readonly usageNotes?: readonly string[];
  readonly parametersJsonSchema: Readonly<Record<string, unknown>>;
}

export interface NormalizedOpenAiEndpoint {
  readonly normalizedBaseUrl: string;
  readonly modelsUrl: string;
  readonly chatCompletionsUrl: string;
  readonly missingV1Likely: boolean;
  readonly suggestedV1BaseUrl?: string;
}

export type AiConnectionFailureCause =
  | 'missing-v1-path'
  | 'cors-blocked'
  | 'mixed-content-blocked'
  | 'auth-failed'
  | 'model-not-found'
  | 'timeout'
  | 'network-unreachable'
  | 'invalid-response';

export interface AiConnectionFailureInput {
  readonly endpointUrl: string;
  readonly isLocalEndpoint: boolean;
  readonly currentPageProtocol?: 'https:' | 'http:';
  readonly httpStatus?: number;
  readonly timedOut?: boolean;
  readonly timeoutSeconds?: number;
  readonly networkError?: boolean;
  readonly invalidJson?: boolean;
  readonly modelNotFoundInList?: boolean;
  readonly missingV1Likely?: boolean;
  readonly suggestedV1BaseUrl?: string;
}

export interface AiConnectionDiagnostic {
  readonly cause: AiConnectionFailureCause;
  readonly summary: string;
  readonly remediationSteps: readonly string[];
}

export type AiCreatableNonLawNodeKind =
  | 'fact'
  | 'context'
  | 'claim'
  | 'actor'
  | 'deadline'
  | 'agreement'
  | 'transaction'
  | 'document';

export type AiCreatableNodeKind = AiCreatableNonLawNodeKind | 'law';

export type AiPartySide = 'self' | 'opponent' | 'third-party' | 'neutral';

export type AiWriteProposalPayload =
  | {
      readonly kind: 'create-node';
      readonly nodeKind: AiCreatableNonLawNodeKind;
      readonly tempId?: string;
      readonly title: string;
      readonly description?: string;
      readonly occurredAt?: string;
      /** REQ-173: 日時不明時の相対・範囲日時表現（between / after / before / around / 暦日 5 種 / unknown） */
      readonly temporalExpression?: TemporalExpression;
      readonly endDateYmd?: string;
      readonly partySide?: AiPartySide;
      readonly contextCategory?: ContextCategory;
      readonly periodNote?: string;
      readonly involvedActorIds?: readonly string[];
      readonly claimSide?: 'self-claim' | 'opponent-allegation' | 'neutral';
      readonly actorKind?: AiActorKind;
      readonly roleLabel?: string;
      readonly dueDateYmd?: string;
      readonly deadlineCategory?: LegalDeadlineCategory;
      readonly scheduleType?: PaymentScheduleType;
      readonly transactionKind?: AiTransactionKind;
      readonly amountYen?: number;
      readonly connectToNodeId?: string;
      readonly connectEdgeType?: GraphEdgeKind;
    }
  | {
      readonly kind: 'create-law-node';
      readonly nodeKind: 'law';
      readonly tempId?: string;
      readonly title: string;
      readonly lawId: string;
      readonly lawNum: string;
      readonly lawTitle: string;
      readonly lawOfficialAttribution: string;
      readonly lawRevisionId?: string;
      readonly lawArticleNum?: string;
      readonly excerpt?: string;
      readonly description?: string;
      readonly involvedActorIds?: readonly string[];
      readonly connectToNodeId?: string;
      readonly connectEdgeType?: GraphEdgeKind;
    }
  | {
      readonly kind: 'update-node';
      readonly targetNodeId: string;
      readonly targetRefId?: string;
      readonly title?: string;
      readonly description?: string;
      readonly occurredAt?: string;
      /** REQ-173: 日時不明時の相対・範囲日時表現の更新 */
      readonly temporalExpression?: TemporalExpression;
      readonly endDateYmd?: string;
      readonly partySide?: AiPartySide;
      readonly dueDateYmd?: string;
      readonly amountYen?: number;
      readonly roleLabel?: string;
      readonly contextCategory?: ContextCategory;
      readonly periodNote?: string;
      readonly claimSide?: 'self-claim' | 'opponent-allegation' | 'neutral';
      readonly involvedActorIds?: readonly string[];
      readonly actorKind?: AiActorKind;
      readonly transactionKind?: AiTransactionKind;
      readonly deadlineCategory?: LegalDeadlineCategory;
      readonly scheduleType?: PaymentScheduleType;
      readonly reason: string;
    }
  | {
      readonly kind: 'connect-edge';
      readonly fromNodeId: string;
      readonly toNodeId: string;
      readonly edgeType: GraphEdgeKind;
      readonly label?: string;
      readonly direction?: GraphEdgeDirection;
      readonly anchorMode?: GraphEdgeAnchorMode;
    }
  | {
      readonly kind: 'update-edge';
      readonly edgeId: string;
      readonly edgeType?: GraphEdgeKind;
      readonly label?: string;
      readonly direction?: GraphEdgeDirection;
      readonly anchorMode?: GraphEdgeAnchorMode;
      readonly flipDirection?: boolean;
      readonly reason: string;
    }
  | {
      readonly kind: 'update-case-meta';
      readonly title?: string;
      readonly summary?: string;
      readonly disputeType?: AiCaseMetaDisputeType;
      readonly hearingCheatSheet?: string;
      readonly enforcementMemo?: string;
      readonly reason: string;
    }
  | {
      readonly kind: 'select-court';
      readonly selection: SummaryCourtSelectionInput;
      readonly resolvedCourt: ResolvedSummaryCourtSpec;
      readonly reason: string;
    }
  | {
      readonly kind: 'draft-paper-certified-mail';
      readonly draftText: string;
      readonly maxCharsPerLine: number;
      readonly maxLinesPerPage: number;
      readonly totalPages: number;
      readonly totalCharacters: number;
      readonly warnings: readonly string[];
      readonly reason: string;
    }
  | {
      readonly kind: 'draft-e-certified-mail';
      readonly draft: ECertifiedMailDraftInput;
      readonly compliancePlan: ECertifiedMailDocumentPlan;
      readonly reason: string;
    }
  | {
      readonly kind: 'upsert-pseudonym-rule';
      readonly realValue: string;
      readonly aliasValue: string;
      readonly category: AiPseudonymRuleCategory;
      readonly reason: string;
    }
  | {
      readonly kind: 'update-evidence-presentation-meta';
      readonly evidenceId: string;
      readonly title?: string;
      readonly category?: AiEvidenceCategory;
      readonly groupKey?: string;
      readonly branchIndex?: number;
      readonly reason: string;
    }
  | {
      readonly kind: 'soft-delete-node';
      readonly targetNodeId: string;
      readonly targetRefId?: string;
      readonly reason: string;
    }
  | {
      readonly kind: 'disconnect-edge';
      readonly edgeId?: string;
      readonly fromNodeId: string;
      readonly toNodeId: string;
      readonly edgeType?: GraphEdgeKind;
      readonly reason: string;
    };

export interface AiWriteProposal {
  readonly proposalId: string;
  readonly toolName: AiConsultantWriteToolName;
  readonly safetyTier: AiProposalSafetyTier;
  readonly summary: string;
  readonly payload: AiWriteProposalPayload;
}

export type ValidatedAiReadToolCall =
  | {
      readonly toolName: 'case_get_summary';
      readonly args: Readonly<Record<string, never>>;
    }
  | {
      readonly toolName: 'case_list_nodes';
      readonly args: {
        readonly nodeKind?: string;
        readonly offset: number;
        readonly limit: number;
      };
    }
  | {
      readonly toolName: 'case_list_edges';
      readonly args: {
        readonly nodeId?: string;
        readonly edgeType?: GraphEdgeKind;
        readonly limit: number;
      };
    }
  | {
      readonly toolName: 'case_get_node_detail';
      readonly args: { readonly nodeOrRefId: string };
    }
  | {
      readonly toolName: 'case_search';
      readonly args: {
        readonly query: string;
        readonly limit: number;
      };
    }
  | {
      readonly toolName: 'case_get_submission_and_settings';
      readonly args: Readonly<Record<string, never>>;
    }
  | {
      readonly toolName: 'court_search_presets';
      readonly args: {
        readonly query?: string;
        readonly kind?: JapaneseCourtKind | 'all';
        readonly prefecture?: string;
        readonly limit: number;
      };
    }
  | {
      readonly toolName: 'egov_search_laws_by_title';
      readonly args: { readonly keyword: string; readonly limit: number };
    }
  | {
      readonly toolName: 'egov_search_law_keyword';
      readonly args: { readonly keyword: string; readonly limit: number };
    }
  | {
      readonly toolName: 'egov_get_law_articles';
      readonly args: {
        readonly lawId: string;
        readonly articleNums?: readonly string[];
        readonly keyword?: string;
        readonly maxArticles: number;
      };
    }
  | {
      readonly toolName: 'egov_get_law_revisions';
      readonly args: { readonly lawId: string };
    }
  | {
      readonly toolName: 'chat_list_sessions';
      readonly args: { readonly limit: number };
    }
  | {
      readonly toolName: 'chat_search_logs';
      readonly args: {
        readonly query: string;
        readonly sessionId?: string;
        readonly limit: number;
      };
    }
  | {
      readonly toolName: 'chat_get_session_messages';
      readonly args: {
        readonly sessionId?: string;
        readonly offset: number;
        readonly limit: number;
      };
    }
  | {
      readonly toolName: 'app_search_help';
      readonly args: {
        readonly query: string;
        readonly category?: ShokobanHelpCategory;
        readonly limit: number;
      };
    }
  | {
      readonly toolName: 'app_get_help_topic';
      readonly args: {
        readonly topicId: string;
      };
    };

export type ValidatedAiToolInvocation =
  | ({
      readonly kind: 'read';
      readonly callId: string;
    } & ValidatedAiReadToolCall)
  | {
      readonly kind: 'write-proposal';
      readonly callId: string;
      readonly proposal: AiWriteProposal;
    };

export type SessionLengthState = 'normal' | 'recommend-compaction';

export interface AiSessionVerifiedLawContextInput {
  readonly lawId: string;
  readonly lawTitle: string;
  readonly lawNum: string;
  readonly articleNum?: string;
  readonly excerpt: string;
}

export interface ConsultantSystemPromptInput {
  readonly caseTitle: string;
  readonly disputeTypeLabel: string;
  readonly toolMode: 'native-tools' | 'json-fallback';
  readonly presetId?: AiHearingPresetId;
  readonly selectedNodeSummary?: string;
  readonly pseudonymizedSession: boolean;
  readonly handoffSummary?: string;
  readonly sessionLengthState?: SessionLengthState;
  readonly verifiedLawContexts?: readonly AiSessionVerifiedLawContextInput[];
  readonly customSystemNote?: string;
}

export interface ExistingEdgeTupleInput {
  readonly edgeId?: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly edgeType: GraphEdgeKind;
  readonly label?: string;
}

export interface DeterministicToolSynthesisInput {
  readonly userPrompt: string;
  readonly executedToolSummaries: readonly {
    readonly toolName: AiConsultantToolName;
    readonly summary: string;
  }[];
  readonly proposals: readonly AiWriteProposal[];
  readonly truncatedByTokenLimit?: boolean;
  readonly reachedMaxToolRounds?: boolean;
}

export interface ParsedFallbackToolCall {
  readonly name: string;
  readonly arguments: unknown;
}

export interface FallbackToolCallParseResult {
  readonly visibleText: string;
  readonly toolCalls: readonly ParsedFallbackToolCall[];
}

export interface AiConsultantLogMessageInput {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly createdAtIso: string;
  readonly deliveryStatus?: 'sending' | 'sent' | 'failed';
  readonly toolNames?: readonly string[];
  readonly proposalSummaries?: readonly string[];
  readonly egovVerifiedLawIds?: readonly string[];
}

export interface AiConsultantSessionSummaryInput {
  readonly sessionId: string;
  readonly title: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly archived: boolean;
  readonly handoffSummary?: string;
  readonly profileLabel?: string;
  readonly messages: readonly AiConsultantLogMessageInput[];
}

export interface SessionLengthStatus {
  readonly messageCount: number;
  readonly totalChars: number;
  readonly messageThreshold: number;
  readonly charThreshold: number;
  readonly exceedsMessageThreshold: boolean;
  readonly exceedsCharThreshold: boolean;
  readonly shouldRecommendCompaction: boolean;
  readonly state: SessionLengthState;
  readonly recommendationText?: string;
}

export interface CompactionSummaryInput {
  readonly caseTitle: string;
  readonly sessionTitle: string;
  readonly previousHandoffSummary?: string;
  readonly messages: readonly AiConsultantLogMessageInput[];
}

export interface ChatSessionListEntry {
  readonly sessionId: string;
  readonly title: string;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly archived: boolean;
  readonly messageCount: number;
  readonly totalChars: number;
  readonly hasHandoffSummary: boolean;
  readonly previewText: string;
}

export interface ChatLogSearchHit {
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly messageId: string;
  readonly messageIndex: number;
  readonly role: 'user' | 'assistant';
  readonly createdAtIso: string;
  readonly snippet: string;
}

export interface ChatSessionMessageSlice {
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly totalMessages: number;
  readonly offset: number;
  readonly limit: number;
  readonly hasMore: boolean;
  readonly handoffSummary?: string;
  readonly messages: readonly {
    readonly index: number;
    readonly id: string;
    readonly role: 'user' | 'assistant';
    readonly content: string;
    readonly createdAtIso: string;
    readonly toolNames?: readonly string[];
    readonly proposalSummaries?: readonly string[];
    readonly egovVerifiedLawIds?: readonly string[];
  }[];
}

export const AI_CONSULTANT_PANEL_DEFAULT_WIDTH_PX = 400 as const;
export const AI_CONSULTANT_PANEL_MIN_WIDTH_PX = 340 as const;
export const AI_CONSULTANT_PANEL_MAX_WIDTH_PX = 680 as const;
export const AI_COMPOSER_DEFAULT_HEIGHT_PX = 72 as const;
export const AI_COMPOSER_MIN_HEIGHT_PX = 60 as const;
export const AI_COMPOSER_MAX_HEIGHT_PX = 420 as const;
export const AI_PROPOSAL_GROUPING_THRESHOLD = 6 as const;
export const MAX_CONSULTANT_TOOL_ROUNDS = 8 as const;
export const AI_CONSULTANT_SESSION_WARN_MESSAGES = 24 as const;
export const AI_CONSULTANT_SESSION_WARN_CHARS = 12_000 as const;

export const AI_LOCAL_TIMEOUT_DEFAULT_SECONDS = 300 as const;
export const AI_CLOUD_TIMEOUT_DEFAULT_SECONDS = 120 as const;
export const AI_LOCAL_TIMEOUT_SECONDS_BOUNDS = {
  min: 15,
  max: 1800,
  presets: [60, 180, 300, 600, 900, 1800] as const,
} as const;
export const AI_CLOUD_TIMEOUT_SECONDS_BOUNDS = {
  min: 15,
  max: 600,
  presets: [30, 60, 120, 180, 300, 600] as const,
} as const;
export const AI_TEMPERATURE_BOUNDS = {
  min: 0,
  max: 2,
  defaultValue: 0.2,
} as const;
export const AI_MAX_TOKENS_BOUNDS = {
  min: 256,
  max: 32768,
} as const;
export const AI_MAX_TOOL_ROUNDS_BOUNDS = {
  min: 1,
  max: 20,
  defaultValue: 8,
} as const;
export const AI_CONTEXT_WINDOW_MESSAGES_BOUNDS = {
  min: 4,
  max: 50,
  defaultValue: 20,
} as const;
export const AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS = 1000 as const;
export const AI_MAX_SOFT_DELETE_PROPOSALS_PER_TURN = 3 as const;
export const AI_LIVE_TOOL_ACTIVITY_KEYWORD_MAX_CHARS = 24 as const;
export const AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT = 5 as const;
export const AI_CASE_LIST_NODES_LIMIT_BOUNDS = {
  min: 1,
  max: 500,
  defaultValue: 200,
} as const;
export const AI_CASE_SEARCH_LIMIT_BOUNDS = {
  min: 1,
  max: 200,
  defaultValue: 50,
} as const;
/** REQ-153: LLM へ渡す1ツール結果の最大文字数上限（全文は金庫外 e-Gov キャッシュへ保持） */
export const AI_TOOL_RESULT_MAX_CHARS_FOR_LLM = 4_000 as const;
/** REQ-151: 同一ペア間で文言違いの重複追加を抑止し propose_update_edge へ誘導する構造エッジ種別 */
export const STRUCTURAL_SINGLETON_EDGE_KINDS: readonly GraphEdgeKind[] = [
  'timeline-next',
  'hierarchy',
  'involves',
] as const;

export type AiToolActivityPhase = 'started' | 'completed' | 'rejected';

export interface FormattedLiveToolActivity {
  readonly displayMessage: string;
  readonly keyword?: string;
}

export interface AiConsultantLiveToolActivity {
  readonly callId: string;
  readonly toolName: AiConsultantToolName;
  readonly phase: AiToolActivityPhase;
  readonly displayMessage: string;
  readonly keyword?: string;
  readonly round: number;
}

export interface ProposalBatchExecutionPlan {
  readonly orderedProposalIds: readonly string[];
  readonly standardProposalIds: readonly string[];
  readonly explicitApprovalProposalIds: readonly string[];
  readonly destructiveProposalIds: readonly string[];
  readonly tempIdCreators: Readonly<Record<string, string>>;
}

export interface AiConsultantToolEngine {
  listToolDefinitions(): readonly AiConsultantToolDefinition[];
  listHearingPresets(): readonly AiHearingPresetDescriptor[];
  normalizeOpenAiEndpointUrl(rawUrl: string): Result<NormalizedOpenAiEndpoint>;
  diagnoseConnectionFailure(input: AiConnectionFailureInput): AiConnectionDiagnostic;
  validateAiRuntimeSettings(input: AiRuntimeSettingsInput): Result<ResolvedAiRuntimeSettings>;
  resolveEffectiveToolCallMode(input: {
    readonly provider: AiProviderWireKind;
    readonly configuredMode: AiToolCallMode;
    readonly forceJsonFallback?: boolean;
  }): 'native-tools' | 'json-fallback';
  listShokobanHelpTopics(): readonly ShokobanHelpTopic[];
  searchShokobanHelpTopics(input: {
    readonly query: string;
    readonly category?: ShokobanHelpCategory;
    readonly limit?: number;
  }): Result<readonly ShokobanHelpSearchHit[]>;
  getShokobanHelpTopic(topicId: string): Result<ShokobanHelpTopic>;
  buildConsultantSystemPrompt(input: ConsultantSystemPromptInput): Result<string>;
  parseFallbackToolCalls(assistantText: string): Result<FallbackToolCallParseResult>;
  validateToolCallAndBuildProposal(input: {
    readonly callId: string;
    readonly toolName: string;
    readonly rawArguments: unknown;
    readonly existingNodeIds?: ReadonlySet<string>;
    readonly existingEvidenceIds?: ReadonlySet<string>;
    readonly existingEdges?: readonly ExistingEdgeTupleInput[];
    readonly pendingTempIds?: ReadonlySet<string>;
    readonly pendingTempActorIds?: ReadonlySet<string>;
  }): Result<ValidatedAiToolInvocation>;
  planProposalBatchExecutionOrder(
    proposals: readonly AiWriteProposal[],
  ): Result<ProposalBatchExecutionPlan>;
  trimToolResultForLlmContext(
    rawResultText: string,
    maxChars?: number,
  ): {
    readonly text: string;
    readonly truncated: boolean;
    readonly originalLength: number;
  };
  buildDeterministicToolSynthesisFallback(input: DeterministicToolSynthesisInput): string;
  computePanelWidth(requestedPx: number): number;
  computeComposerHeightPx(requestedPx: number, maxViewportHeightPx?: number): number;
  evaluateSessionLengthStatus(
    messages: readonly Pick<AiConsultantLogMessageInput, 'content' | 'deliveryStatus'>[],
  ): Result<SessionLengthStatus>;
  buildCompactionPrompt(input: CompactionSummaryInput): Result<string>;
  buildDeterministicCompactionSummary(input: CompactionSummaryInput): Result<string>;
  summarizeChatSessions(
    sessions: readonly AiConsultantSessionSummaryInput[],
    limit?: number,
  ): Result<readonly ChatSessionListEntry[]>;
  searchChatSessionLogs(input: {
    readonly sessions: readonly AiConsultantSessionSummaryInput[];
    readonly query: string;
    readonly sessionId?: string;
    readonly limit?: number;
  }): Result<readonly ChatLogSearchHit[]>;
  sliceChatSessionMessages(input: {
    readonly session: AiConsultantSessionSummaryInput;
    readonly offset?: number;
    readonly limit?: number;
  }): Result<ChatSessionMessageSlice>;
  formatSessionLogsAsMarkdown(input: {
    readonly caseTitle: string;
    readonly session: AiConsultantSessionSummaryInput;
    readonly displayMode?: NameDisplayMode;
  }): Result<string>;
  formatLiveToolActivityMessage(input: {
    readonly toolName: AiConsultantToolName;
    readonly rawArguments?: unknown;
    readonly phase: AiToolActivityPhase;
  }): FormattedLiveToolActivity;
}
