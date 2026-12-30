/**
 * 実装 D-35: AiConsultantToolEngine
 * 参照IF定義書: docs/interfaces/D35-ai-consultant-tool-engine.md
 * 所属抽象層: pure-logic-boundary (domain-ai)
 */
import type {
  ContextCategory,
  DomainErrorCode,
  GraphEdgeAnchorMode,
  GraphEdgeDirection,
  NameDisplayMode,
  Result,
  TemporalExpression,
} from '../common/contracts';
import type { GraphEdgeKind } from '../config/workspaceFlowAndWindowPolicy.contract';
import type { PaymentScheduleType } from '../finance/contractPaymentLedgerEngine.contract';
import { disputeProcedureGuideEngine } from '../legal/disputeProcedureGuideEngine';
import {
  CANONICAL_DISPUTE_TYPE_CATALOG,
  type JapaneseCourtKind,
  type ResolvedCourtKind,
  type SummaryCourtSelectionInput,
} from '../legal/disputeProcedureGuideEngine.contract';
import { certifiedMailFormatter } from '../output/certifiedMailFormatter';
import type {
  ECertifiedMailDraftInput,
  ECertifiedMailOrientation,
  ECertifiedMailStampMarginEdge,
} from '../output/certifiedMailFormatter.contract';
import type { LegalDeadlineCategory } from '../timeline/legalDeadlineEngine.contract';
import { multiScaleTimelineEngine } from '../timeline/multiScaleTimelineEngine';
import type {
  AiActorKind,
  AiCaseMetaDisputeType,
  AiConnectionDiagnostic,
  AiConnectionFailureInput,
  AiConsultantLogMessageInput,
  AiConsultantSessionSummaryInput,
  AiConsultantToolDefinition,
  AiConsultantToolEngine,
  AiConsultantToolName,
  AiCreatableNonLawNodeKind,
  AiEvidenceCategory,
  AiHearingPresetDescriptor,
  AiProviderWireKind,
  AiPseudonymRuleCategory,
  AiRuntimeSettingsInput,
  AiToolActivityPhase,
  AiToolCallMode,
  AiTransactionKind,
  AiWriteProposal,
  ChatLogSearchHit,
  ChatSessionListEntry,
  ChatSessionMessageSlice,
  CompactionSummaryInput,
  ConsultantSystemPromptInput,
  DeterministicToolSynthesisInput,
  ExistingEdgeTupleInput,
  FallbackToolCallParseResult,
  FormattedLiveToolActivity,
  NormalizedOpenAiEndpoint,
  ParsedFallbackToolCall,
  ProposalBatchExecutionPlan,
  ResolvedAiRuntimeSettings,
  SessionLengthStatus,
  ShokobanHelpCategory,
  ShokobanHelpSearchHit,
  ShokobanHelpTopic,
  ValidatedAiToolInvocation,
} from './aiConsultantToolEngine.contract';
import {
  AI_CASE_LIST_NODES_LIMIT_BOUNDS,
  AI_CASE_SEARCH_LIMIT_BOUNDS,
  AI_CLOUD_TIMEOUT_DEFAULT_SECONDS,
  AI_CLOUD_TIMEOUT_SECONDS_BOUNDS,
  AI_COMPOSER_DEFAULT_HEIGHT_PX,
  AI_COMPOSER_MAX_HEIGHT_PX,
  AI_COMPOSER_MIN_HEIGHT_PX,
  AI_CONSULTANT_PANEL_DEFAULT_WIDTH_PX,
  AI_CONSULTANT_PANEL_MAX_WIDTH_PX,
  AI_CONSULTANT_PANEL_MIN_WIDTH_PX,
  AI_CONSULTANT_SESSION_WARN_CHARS,
  AI_CONSULTANT_SESSION_WARN_MESSAGES,
  AI_CONTEXT_WINDOW_MESSAGES_BOUNDS,
  AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS,
  AI_LIVE_TOOL_ACTIVITY_KEYWORD_MAX_CHARS,
  AI_LOCAL_TIMEOUT_DEFAULT_SECONDS,
  AI_LOCAL_TIMEOUT_SECONDS_BOUNDS,
  AI_MAX_TOKENS_BOUNDS,
  AI_MAX_TOOL_ROUNDS_BOUNDS,
  AI_TEMPERATURE_BOUNDS,
  AI_TOOL_RESULT_MAX_CHARS_FOR_LLM,
  STRUCTURAL_SINGLETON_EDGE_KINDS,
} from './aiConsultantToolEngine.contract';
import { SHOKOBAN_HELP_CATEGORIES, SHOKOBAN_HELP_TOPICS } from './shokobanHelpKnowledgeBase';

const LAW_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;
const TEMP_ID_RE = /^[A-Za-z0-9_.:-]+$/;
const TEMP_ID_MAX_LEN = 64;
const PARTY_SIDE_ENUM = ['self', 'opponent', 'third-party', 'neutral'] as const;
const ALLOWED_PARTY_SIDES = new Set<string>(PARTY_SIDE_ENUM);
const EVIDENCE_REF_RE = /^E-\d+/i;
const EVIDENCE_NODE_ID_RE = /^node-e-/i;
const LOCAL_COMMON_LLM_PORTS = new Set(['11434', '1234', '8080', '8000', '5000', '3000']);
const ALLOWED_NON_LAW_NODE_KINDS = new Set<AiCreatableNonLawNodeKind>([
  'fact',
  'context',
  'claim',
  'actor',
  'deadline',
  'agreement',
  'transaction',
  'document',
]);
const ALLOWED_CONTEXT_CATEGORIES = new Set<ContextCategory>([
  'unset',
  'property-condition',
  'contract-premise',
  'ongoing-state',
  'relationship-background',
  'other',
]);
const ALLOWED_EDGE_DIRECTIONS = new Set<GraphEdgeDirection>([
  'directed',
  'bidirectional',
  'undirected',
]);
const ALLOWED_EDGE_ANCHOR_MODES = new Set<GraphEdgeAnchorMode>([
  'auto',
  'border-port',
  'center-clipped',
]);
const STRUCTURAL_SINGLETON_SET = new Set<GraphEdgeKind>(STRUCTURAL_SINGLETON_EDGE_KINDS);
const EDGE_KIND_ENUM: readonly GraphEdgeKind[] = [
  'unset',
  'supports',
  'contradicts',
  'money-flow',
  'legal-basis',
  'hierarchy',
  'causes',
  'timeline-next',
  'communication',
  'affiliated',
  'involves',
  'relation',
];
const ALLOWED_EDGE_KINDS = new Set<GraphEdgeKind>(EDGE_KIND_ENUM);
const ALLOWED_CLAIM_SIDES = new Set(['self-claim', 'opponent-allegation', 'neutral']);
const ACTOR_KIND_ENUM: readonly AiActorKind[] = [
  'unset',
  'person',
  'organization',
  'department',
  'public-agency',
  'professional',
  'account-anonymous',
  'other',
];
const ALLOWED_ACTOR_KINDS = new Set<AiActorKind>(ACTOR_KIND_ENUM);
const DISPUTE_TYPE_ENUM: readonly AiCaseMetaDisputeType[] = CANONICAL_DISPUTE_TYPE_CATALOG.map(
  (entry) => entry.value,
);
const ALLOWED_DISPUTE_TYPES = new Set<AiCaseMetaDisputeType>(DISPUTE_TYPE_ENUM);
const EVIDENCE_CATEGORY_ENUM: readonly AiEvidenceCategory[] = [
  'unset',
  'contract',
  'bank-passbook',
  'receipt-invoice',
  'chat-export',
  'sns-web',
  'call-log',
  'photo-video',
  'audio',
  'notice',
  'medical-certificate',
  'work-record',
  'official-certificate',
  'memo-diary',
  'other',
];
const ALLOWED_EVIDENCE_CATEGORIES = new Set<AiEvidenceCategory>(EVIDENCE_CATEGORY_ENUM);
const TRANSACTION_KIND_ENUM: readonly AiTransactionKind[] = [
  'unset',
  'scheduled',
  'actual-payment',
  'partial',
  'unpaid',
  'one-time',
  'refund',
  'claim-billing',
  'deposit-security',
  'expense-cost',
  'offset',
  'other',
];
const ALLOWED_TRANSACTION_KINDS = new Set<AiTransactionKind>(TRANSACTION_KIND_ENUM);
const DEADLINE_CATEGORY_ENUM: readonly LegalDeadlineCategory[] = [
  'unset',
  'statute-of-limitations',
  'exclusion-period',
  'appeal',
  'submission',
  'submission-due',
  'court-date',
  'court-hearing',
  'notice-response',
  'cooling-off',
  'contract-cancellation',
  'payment-due',
  'other',
];
const ALLOWED_DEADLINE_CATEGORIES = new Set<LegalDeadlineCategory>(DEADLINE_CATEGORY_ENUM);
const SCHEDULE_TYPE_ENUM: readonly PaymentScheduleType[] = [
  'unset',
  'installment',
  'lump-sum',
  'monthly-recurring',
  'milestone',
  'on-demand',
  'other',
];
const ALLOWED_SCHEDULE_TYPES = new Set<PaymentScheduleType>(SCHEDULE_TYPE_ENUM);
const ALLOWED_COURT_KINDS = new Set<JapaneseCourtKind | 'all'>([
  'all',
  'summary',
  'district-main',
  'district-branch',
  'high',
]);
const ALLOWED_RESOLVED_COURT_KINDS = new Set<ResolvedCourtKind>([
  'summary',
  'district-main',
  'district-branch',
  'high',
  'other',
]);
const PSEUDONYM_CATEGORY_ENUM: readonly AiPseudonymRuleCategory[] = [
  'unset',
  'person',
  'org',
  'address',
  'phone',
  'email',
  'bank',
  'bank-account',
  'account-id',
  'property-vehicle',
  'case-ref',
  'other',
];
const ALLOWED_PSEUDONYM_CATEGORIES = new Set<AiPseudonymRuleCategory>(PSEUDONYM_CATEGORY_ENUM);
const FORBIDDEN_EVIDENCE_META_KEYS = new Set([
  'fileBytes',
  'bytes',
  'hashes',
  'sha256',
  'sha512',
  'recipe',
  'redactions',
  'highlights',
  'softDeleted',
  'deletedAtIso',
  'delete',
  'storageBlobKey',
  'fileName',
  'mimeType',
  'sizeBytes',
  'ocrText',
]);
const EVIDENCE_ID_STRICT_RE = /^E-\d{3,}$/;
const FORBIDDEN_SOFT_DELETE_IRREVERSIBLE_KEYS = new Set([
  'permanent',
  'hardDelete',
  'shred',
  'bypassTrash',
  'deleteForever',
  'purge',
  'irreversible',
]);
const ALLOWED_TOOL_CALL_MODES = new Set<AiToolCallMode>(['auto', 'native-tools', 'json-fallback']);
const FORBIDDEN_SECURITY_TOOL_NAME_RE =
  /^(delete_|remove_|wipe_|destroy_|purge_|revoke_|modify_evidence)|byo|ai_profile|ai_provider|llm_profile|api_key|passphrase|reauth|recovery|vault|crypto|argon2|shred|cloud|sync|firebase|r2|dropbox|gdrive|google_drive|storage_config|trash|permanent|share|evidence|delete_case/i;
const JSON_FENCE_RE = /```(?:json)?\s*([\s\S]*?)```/gi;

const HEARING_PRESETS: readonly AiHearingPresetDescriptor[] = [
  {
    id: 'initial-hearing',
    label: '最初から状況を聞き取る',
    description: '1回1〜2問ずつ段階的に質問し、事実・登場人物・不足資料・関連法令を整理します。',
    starterUserMessage:
      '事案の状況を最初から整理したいです。まず確認すべきことを1〜2問ずつ質問しながら聞き取ってください。',
    promptDirective:
      '利用者の負担を抑えるため、1回の返答では必ず1〜2問に絞って具体的にヒアリングしてください。回答から明確になった事実は `propose_create_node` 等で段階的にノード提案してください。',
  },
  {
    id: 'missing-evidence-audit',
    label: '不足証拠・弱点を洗い出す',
    description: '現在の主張・出来事・契約に対して客観証跡の不足箇所を点検します。',
    starterUserMessage:
      '現在の事案データを `case_get_summary` や `case_list_nodes` で確認し、立証不足になりやすい点と集めるべき一般的資料を洗い出してください。',
    promptDirective:
      'まず `case_get_summary` と `case_list_nodes` で現状を把握したうえで、客観資料の裏付けが薄い論点と一般的な確認候補資料を整理し、必要なら関連する現行法令を e-Gov ツールで確認してください。',
  },
  {
    id: 'deep-dive-selected-node',
    label: '選択中ノードを深掘り整理',
    description: '選択しているノードの周辺関係・日付・根拠証跡・関連条文を集中的に確認します。',
    starterUserMessage:
      '選択中のノードについて詳細を確認し、不足している情報や関連付けるべきノード・法令を深掘りしてください。',
    promptDirective:
      '選択中ノードのIDがあれば `case_get_node_detail` で詳細とリンク関係を確認し、追加確認が必要な事実・接続提案・根拠法令の調査を行ってください。',
  },
];

const TOOL_DEFINITIONS: readonly AiConsultantToolDefinition[] = [
  {
    name: 'case_get_summary',
    accessKind: 'read',
    category: 'case-read',
    description: '事案の概要・登録件数・不足チェック項目・切迫期限の要約を取得します。',
    whenToCall: '相談の初回や全体把握・不足資料洗い出しの最初に呼び出します。',
    usageNotes: [
      '引数不要。返却される既存ノード数を確認し、必要に応じて case_list_nodes をページング取得します。',
    ],
    parametersJsonSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'case_list_nodes',
    accessKind: 'read',
    category: 'case-read',
    description: '指定種別（省略時は全種別）のノード概要一覧をページング取得します。',
    whenToCall: '既存ノードの ID・統一 ID・重複有無を確認したいときに呼び出します。',
    usageNotes: [
      'nodeKind 未指定で全種別を取得。件数が多い場合は offset / limit で分割取得してください。',
    ],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        nodeKind: {
          type: 'string',
          description:
            '絞り込むノード種別（fact / context / claim / actor / deadline / agreement / transaction / document / law / evidence / message）。省略時は全種別。',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          default: 0,
          description:
            '取得開始位置（0始まり整数）。続きを取得するときは前回 offset + 取得件数を指定。',
        },
        limit: {
          type: 'integer',
          minimum: AI_CASE_LIST_NODES_LIMIT_BOUNDS.min,
          maximum: AI_CASE_LIST_NODES_LIMIT_BOUNDS.max,
          default: AI_CASE_LIST_NODES_LIMIT_BOUNDS.defaultValue,
          description: '1回の最大取得件数（1〜500、既定 200）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'case_list_edges',
    accessKind: 'read',
    category: 'case-read',
    description: '既存のエッジ（関連線）一覧を edgeId・種別・ラベル・方向つきで取得します。',
    whenToCall:
      '新規接続（propose_connect_edge）の重複防止や既存関係の修正・切断前に呼び出します。',
    usageNotes: ['同一ペア・同種エッジの更新には propose_update_edge を使用してください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        nodeId: { type: 'string', description: '接続元または接続先で絞り込むノード ID。' },
        edgeType: {
          type: 'string',
          enum: [...EDGE_KIND_ENUM],
          description: '絞り込む関連線種別（12種列挙）。',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          default: 100,
          description: '最大取得件数（1〜200、既定 100）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'case_get_node_detail',
    accessKind: 'read',
    category: 'case-read',
    description: '指定したノード ID または統一 ID（例: EVT-001）の詳細・接続情報を取得します。',
    whenToCall:
      '特定ノードの原文・日付・関与者・接続先を確認して更新や紐付けを行う前に呼び出します。',
    usageNotes: ['nodeId または統一 ID（EVT-001 等）のどちらでも指定可能です。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        nodeOrRefId: {
          type: 'string',
          description: '対象ノードの内部 ID または統一 ID（例: EVT-001, ACT-001, E-001）。',
        },
      },
      required: ['nodeOrRefId'],
      additionalProperties: false,
    },
  },
  {
    name: 'case_search',
    accessKind: 'read',
    category: 'case-read',
    description: '事案内のテキストを横断キーワード検索します。',
    whenToCall: '既存ノードに同様の出来事・主張・証跡が登録済みか確認するときに呼び出します。',
    usageNotes: ['固有名詞・日付・金額・契約条項など短いキーワードで検索すると漏れが減ります。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '検索キーワード（空白のみ不可）。' },
        limit: {
          type: 'integer',
          minimum: AI_CASE_SEARCH_LIMIT_BOUNDS.min,
          maximum: AI_CASE_SEARCH_LIMIT_BOUNDS.max,
          default: AI_CASE_SEARCH_LIMIT_BOUNDS.defaultValue,
          description: '最大返却件数（1〜200、既定 50）。',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'case_get_submission_and_settings',
    accessKind: 'read',
    category: 'case-read',
    description:
      '提出先裁判所・書面/e内容証明下書き・仮名辞書ルール・証跡整理メタ等の秘密非含有設定スナップショットを取得します。',
    whenToCall:
      '裁判所選択・内容証明起案・仮名ルール更新・証跡整理メタ変更の前に現状を確認するときに呼び出します。',
    usageNotes: ['API キー・暗号鍵・平文パスワード等の秘密情報は含まれません。'],
    parametersJsonSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'court_search_presets',
    accessKind: 'read',
    category: 'court-read',
    description:
      '全国裁判所プリセット（全705庁）を種別・都道府県・市区町村キーワードで検索します。',
    whenToCall:
      '提出先裁判所を提案（propose_select_court）する前に正確な庁名を確認するために呼び出します。',
    usageNotes: ['推測した庁名を使わず、必ず検索結果の正式名称を指定してください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '庁名・市区町村等の検索キーワード。' },
        kind: {
          type: 'string',
          enum: ['all', 'summary', 'district-main', 'district-branch', 'high'],
          description: '裁判所種別フィルタ（既定 all）。',
        },
        prefecture: { type: 'string', description: '都道府県名フィルタ（例: 東京都）。' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          default: 20,
          description: '最大返却件数（1〜50、既定 20）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'egov_search_laws_by_title',
    accessKind: 'read',
    category: 'egov-read',
    description: 'e-Gov 法令 API v2（/api/2/laws）で法令名検索し現行/廃止区分を取得します。',
    whenToCall: '法令名から公式 lawId・法令番号・現行/廃止区分を確認するときに呼び出します。',
    usageNotes: ['law ノード作成前に必須。廃止済法令は現行法として引用禁止です。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        keyword: { type: 'string', description: '法令名検索キーワード（例: 民法、借地借家法）。' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 20,
          default: 8,
          description: '最大返却件数（1〜20、既定 8）。',
        },
      },
      required: ['keyword'],
      additionalProperties: false,
    },
  },
  {
    name: 'egov_search_law_keyword',
    accessKind: 'read',
    category: 'egov-read',
    description: 'e-Gov 法令 API v2（/api/2/keyword）で現行法令の条文本文を横断検索します。',
    whenToCall: '根拠法令が未特定の状態で関連条文を横断探索するときに呼び出します。',
    usageNotes: ['返却される lawId を用いて egov_get_law_articles で原文を確認してください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        keyword: { type: 'string', description: '条文本文検索キーワード（例: 修繕義務、敷金）。' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 20,
          default: 8,
          description: '最大返却件数（1〜20、既定 8）。',
        },
      },
      required: ['keyword'],
      additionalProperties: false,
    },
  },
  {
    name: 'egov_get_law_articles',
    accessKind: 'read',
    category: 'egov-read',
    description:
      'e-Gov 法令 API v2（/api/2/law_data）から指定条番号または条文内キーワードでピンポイント抽出します。',
    whenToCall: '条番号と条文原文を 100% 検証して引用・law ノード提案するときに呼び出します。',
    usageNotes: [
      '事前記憶で条番号・本文を創作せず、必ず本ツールで取得した原文を使用してください。',
    ],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        lawId: { type: 'string', description: 'e-Gov 公式 lawId。' },
        articleNums: {
          type: 'array',
          items: { type: 'string' },
          description: '抽出対象の条番号配列（例: ["606", "611"]）。',
        },
        keyword: { type: 'string', description: '条文内の絞り込みキーワード。' },
        maxArticles: {
          type: 'integer',
          minimum: 1,
          maximum: 20,
          default: 5,
          description: '最大抽出条数（1〜20、既定 5）。',
        },
      },
      required: ['lawId'],
      additionalProperties: false,
    },
  },
  {
    name: 'egov_get_law_revisions',
    accessKind: 'read',
    category: 'egov-read',
    description: 'e-Gov 法令 API v2（/api/2/law_revisions）で改正履歴・施行/廃止状況を確認します。',
    whenToCall: '契約日や出来事時点と現行法との改正差・施行状況を確認するときに呼び出します。',
    usageNotes: ['事案発生日当時の施行版との差異が問題になり得る場合に併用してください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        lawId: { type: 'string', description: '改正履歴を取得する e-Gov 公式 lawId。' },
      },
      required: ['lawId'],
      additionalProperties: false,
    },
  },
  {
    name: 'chat_list_sessions',
    accessKind: 'read',
    category: 'chat-read',
    description:
      'この事案に保管された AI 相談セッション一覧（件数・更新日時・引き継ぎ要約有無）を取得します。',
    whenToCall: '過去の相談セッションに記録された経緯や合意事項を辿るときに呼び出します。',
    usageNotes: [
      'セッション ID を特定後に chat_get_session_messages または chat_search_logs を併用します。',
    ],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          default: 10,
          description: '取得するセッション数上限（1〜50、既定 10）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'chat_search_logs',
    accessKind: 'read',
    category: 'chat-read',
    description: '過去を含む全 AI 相談ログおよび引き継ぎ要約・提案履歴をキーワード横断検索します。',
    whenToCall: '過去セッションの発言や修正指示をキーワードで探すときに呼び出します。',
    usageNotes: ['クラウド送信時は結果も自動仮名化されます。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '検索キーワード。' },
        sessionId: {
          type: 'string',
          description: '検索対象を限定するセッション ID（省略時は全セッション）。',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 30,
          default: 10,
          description: '最大ヒット件数（1〜30、既定 10）。',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'chat_get_session_messages',
    accessKind: 'read',
    category: 'chat-read',
    description: '指定セッション（省略時は現在セッション）の過去発言をオフセット指定で取得します。',
    whenToCall: '文脈の前後関係や過去の発言原文（レベル A 対象）を確認するときに呼び出します。',
    usageNotes: ['offset / limit で分割取得してください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        sessionId: {
          type: 'string',
          description: '対象セッション ID（省略時は現在のセッション）。',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          default: 0,
          description: '取得開始位置（0始まり）。',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          default: 20,
          description: '最大取得発言数（1〜50、既定 20）。',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'app_search_help',
    accessKind: 'read',
    category: 'help-read',
    description:
      '証拠番の公式操作ヘルプ・機能仕様ナレッジベースをキーワード・カテゴリで検索します（操作質問の回答前に必ず呼び出してください）。',
    whenToCall: '証拠番の画面位置・ボタン名・機能可否・手順を案内する前に必須で呼び出します。',
    usageNotes: ['推測で画面名や手順を作らず、該当がない場合は正直に未記載と伝えてください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '操作・機能に関する検索キーワード。' },
        category: {
          type: 'string',
          enum: [
            'navigation-workspace',
            'canvas-nodes',
            'evidence-documents',
            'finance-payments',
            'output-share',
            'ai-settings-help',
            'sync-backup',
            'vault-security-trash',
            'privacy-pseudonym',
            'troubleshooting',
          ],
          description: '絞り込むヘルプカテゴリ（省略時は全カテゴリ）。',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 20,
          default: 5,
          description: '最大ヒット件数（1〜20、既定 5）。',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'app_get_help_topic',
    accessKind: 'read',
    category: 'help-read',
    description:
      '指定した公式操作ヘルプトピックIDの画面パス・操作手順・制約事項の詳細を取得します。',
    whenToCall:
      'app_search_help で特定したトピックの正確な手順・前提・制約を取得するときに呼び出します。',
    usageNotes: ['topicId は app_search_help の返却値を使用してください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: '公式操作ヘルプトピック ID。' },
      },
      required: ['topicId'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_create_node',
    accessKind: 'write-proposal',
    category: 'graph-write',
    description:
      '1要素＝1ノード原則で新規ノード追加を提案します（law は e-Gov 確認済み出典4項目必須、原本証跡 E- は作成禁止）。',
    whenToCall:
      '出来事・前提・主張・人物・期限・契約・取引・文書・法令を事案グラフへ追加するときに呼び出します。',
    usageNotes: [
      '1つの出来事・主張・契約・人物につき必ず1ノードに分割してください。',
      '同一ターン内で相互接続する場合は tempId（半角英数と _ . : - のみ、64文字以内）を付与してください。',
    ],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        nodeKind: {
          type: 'string',
          enum: [
            'fact',
            'context',
            'claim',
            'actor',
            'deadline',
            'agreement',
            'transaction',
            'document',
            'law',
          ],
          description: 'ノード種別（9種）。原本証跡 E- は作成不可。',
        },
        tempId: {
          type: 'string',
          description:
            '同一ターン内で他ノードやエッジから相互参照する仮 ID（例: tmp-actor-1、英数と _.:- のみ最大64文字）。',
        },
        title: {
          type: 'string',
          description:
            '短い要約タイトル（レベル B：一目で内容が判別できる簡潔表現、目安10〜30文字）。',
        },
        description: {
          type: 'string',
          description:
            '詳細本文（発言・引用・条文はレベル A で 100% 原文維持、概要整理はレベル C。未確認箇所は [未確認／要確認] を付記）。',
        },
        occurredAt: {
          type: 'string',
          description:
            '開始日・発生日（YYYY-MM-DD または YYYY-MM-DDTHH:mm）。複数日付がある場合は最古の実体発生日を採用。',
        },
        temporalExpression: {
          type: 'object',
          description:
            '統一日時表現（暦日5種または相対範囲4種 between/after/before/around または unknown）。日時不明時に推測日付を入れず誠実に前後・範囲を指定する。',
          properties: {
            kind: {
              type: 'string',
              enum: [
                'second',
                'minute',
                'day',
                'month',
                'year',
                'between',
                'after',
                'before',
                'around',
                'unknown',
              ],
              description: '日時表現の種別。',
            },
            dateText: {
              type: 'string',
              description: '暦日5種の日時文字列（YYYY / YYYY-MM / YYYY-MM-DD 等）。',
            },
            lower: {
              type: 'object',
              description: 'between / after の下限境界（date または entity）。',
            },
            upper: {
              type: 'object',
              description: 'between / before の上限境界（date または entity）。',
            },
            anchor: {
              type: 'object',
              description: 'around の基準境界（date または entity）。',
            },
            note: {
              type: 'string',
              description: '日時表現に関する補足メモ。',
            },
          },
          required: ['kind'],
        },
        endDateYmd: {
          type: 'string',
          description:
            '終了日（YYYY-MM-DD）。期間バー表示（契約期間・継続状態・長期対応）に使用。継続中は省略。',
        },
        partySide: {
          type: 'string',
          enum: [...PARTY_SIDE_ENUM],
          description:
            '左右対比タイムライン・陣営表現用の立場区分（self / opponent / third-party / neutral）。',
        },
        contextCategory: {
          type: 'string',
          enum: [
            'unset',
            'property-condition',
            'contract-premise',
            'ongoing-state',
            'relationship-background',
            'other',
          ],
          description: '前提・背景・状態（context）の分類カテゴリ。',
        },
        periodNote: {
          type: 'string',
          description: '日付1点に固定できない期間の補足表記（例: 2024年春〜継続中）。',
        },
        involvedActorIds: {
          type: 'array',
          items: { type: 'string' },
          description: '関与人物・組織の既存ノード ID または同一ターン内の actor tempId 配列。',
        },
        claimSide: {
          type: 'string',
          enum: ['self-claim', 'opponent-allegation', 'neutral'],
          description: '主張（claim）の立場区分（当方 / 相手方 / 中立）。',
        },
        actorKind: {
          type: 'string',
          enum: [...ACTOR_KIND_ENUM],
          description: '人物・組織（actor）の種別区分。',
        },
        roleLabel: {
          type: 'string',
          description: '人物・組織の役割肩書き（例: 貸主代理、修繕課担当、点検業者）。',
        },
        dueDateYmd: {
          type: 'string',
          description: '法的期限（deadline）の期日（YYYY-MM-DD）。',
        },
        deadlineCategory: {
          type: 'string',
          enum: [...DEADLINE_CATEGORY_ENUM],
          description: '法的期限の種別カテゴリ。',
        },
        scheduleType: {
          type: 'string',
          enum: [...SCHEDULE_TYPE_ENUM],
          description: '支払予定種別（一括・分割等）。',
        },
        transactionKind: {
          type: 'string',
          enum: [...TRANSACTION_KIND_ENUM],
          description: '金銭取引（transaction）の種別。',
        },
        amountYen: {
          type: 'integer',
          minimum: 0,
          description: '金額（0以上の整数・円単位。小数や負数は不可）。',
        },
        lawId: { type: 'string', description: 'e-Gov 公式 lawId（law 種別で必須）。' },
        lawNum: { type: 'string', description: 'e-Gov 法令番号（law 種別で必須）。' },
        lawTitle: { type: 'string', description: 'e-Gov 正式法令名（law 種別で必須）。' },
        lawOfficialAttribution: {
          type: 'string',
          description: 'e-Gov 公式出典表記（law 種別で必須）。',
        },
        lawRevisionId: { type: 'string', description: 'e-Gov 改正版 ID（任意）。' },
        lawArticleNum: { type: 'string', description: '引用対象条番号（例: 第606条）。' },
        excerpt: { type: 'string', description: '条文原文の抜粋（レベル A：100% 原文維持）。' },
        connectToNodeId: {
          type: 'string',
          description: '作成と同時に結線する既存ノード ID または同一ターン内 tempId。',
        },
        connectEdgeType: {
          type: 'string',
          enum: [...EDGE_KIND_ENUM],
          description: 'connectToNodeId 指定時の関連線種別。',
        },
      },
      required: ['nodeKind', 'title'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_update_node',
    accessKind: 'write-proposal',
    category: 'graph-write',
    description:
      '既存ノードの非破壊更新や未分類項目の自動分類を提案します（原本証跡 E- は更新禁止）。',
    whenToCall:
      '既存ノードの日付・終了日・立場・金額・役割・本文・分類を補正するときに呼び出します。',
    usageNotes: ['原本証跡（E-）には使用不可。変更する項目と reason（理由）を指定してください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        targetNodeId: { type: 'string', description: '更新対象ノードの内部 ID（必須）。' },
        targetRefId: { type: 'string', description: '更新対象ノードの統一 ID（任意、E- 不可）。' },
        title: { type: 'string', description: '更新後の要約タイトル（レベル B）。' },
        description: { type: 'string', description: '更新後の詳細本文（レベル A/C 準拠）。' },
        occurredAt: { type: 'string', description: '更新後の発生日・開始日（YYYY-MM-DD 等）。' },
        temporalExpression: {
          type: 'object',
          description:
            '更新後の統一日時表現（暦日5種または相対範囲4種 between/after/before/around または unknown）。',
          properties: {
            kind: {
              type: 'string',
              enum: [
                'second',
                'minute',
                'day',
                'month',
                'year',
                'between',
                'after',
                'before',
                'around',
                'unknown',
              ],
              description: '日時表現の種別。',
            },
            dateText: {
              type: 'string',
              description: '暦日5種の日時文字列（YYYY / YYYY-MM / YYYY-MM-DD 等）。',
            },
            lower: {
              type: 'object',
              description: 'between / after の下限境界（date または entity）。',
            },
            upper: {
              type: 'object',
              description: 'between / before の上限境界（date または entity）。',
            },
            anchor: {
              type: 'object',
              description: 'around の基準境界（date または entity）。',
            },
            note: {
              type: 'string',
              description: '日時表現に関する補足メモ。',
            },
          },
          required: ['kind'],
        },
        endDateYmd: { type: 'string', description: '更新後の終了日（YYYY-MM-DD）。' },
        partySide: {
          type: 'string',
          enum: [...PARTY_SIDE_ENUM],
          description: '更新後の立場区分（self / opponent / third-party / neutral）。',
        },
        dueDateYmd: { type: 'string', description: '更新後の法的期限日（YYYY-MM-DD）。' },
        amountYen: {
          type: 'integer',
          minimum: 0,
          description: '更新後の金額（0以上の整数・円）。',
        },
        roleLabel: { type: 'string', description: '更新後の役割肩書き。' },
        contextCategory: { type: 'string', description: '更新後の前提・背景カテゴリ。' },
        periodNote: { type: 'string', description: '更新後の期間補足メモ。' },
        claimSide: {
          type: 'string',
          enum: ['self-claim', 'opponent-allegation', 'neutral'],
          description: '更新後の主張立場区分。',
        },
        involvedActorIds: {
          type: 'array',
          items: { type: 'string' },
          description: '更新後の関与人物 ID 配列。',
        },
        actorKind: {
          type: 'string',
          enum: [...ACTOR_KIND_ENUM],
          description: '更新後の人物種別。',
        },
        transactionKind: {
          type: 'string',
          enum: [...TRANSACTION_KIND_ENUM],
          description: '更新後の金銭取引種別。',
        },
        deadlineCategory: {
          type: 'string',
          enum: [...DEADLINE_CATEGORY_ENUM],
          description: '更新後の期限カテゴリ。',
        },
        scheduleType: {
          type: 'string',
          enum: [...SCHEDULE_TYPE_ENUM],
          description: '更新後の支払予定種別。',
        },
        reason: { type: 'string', description: '更新理由の説明（必須）。' },
      },
      required: ['targetNodeId', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_connect_edge',
    accessKind: 'write-proposal',
    category: 'graph-write',
    description:
      '既存ノードまたは同一ターン内 tempId ノード間のエッジ接続を提案します（自己ループ・完全重複禁止）。',
    whenToCall:
      '事実・主張・証跡・契約・取引・人物・法令の論理関係や時系列関係を結線するときに呼び出します。',
    usageNotes: [
      '事前確認に case_list_edges を呼び出し、既存関係のラベル変更には propose_update_edge を使います。',
    ],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        fromNodeId: { type: 'string', description: '接続元ノード ID または同一ターン内 tempId。' },
        toNodeId: { type: 'string', description: '接続先ノード ID または同一ターン内 tempId。' },
        edgeType: {
          type: 'string',
          enum: [...EDGE_KIND_ENUM],
          description: '関連線種別（12種）。',
        },
        label: { type: 'string', description: '線上に表示する短い関係ラベル（任意）。' },
        direction: {
          type: 'string',
          enum: ['directed', 'bidirectional', 'undirected'],
          description: '矢印の向き（片方向 / 双方向 / 無方向）。',
        },
        anchorMode: {
          type: 'string',
          enum: ['auto', 'border-port', 'center-clipped'],
          description: '線の接続位置方式（既定 auto）。',
        },
      },
      required: ['fromNodeId', 'toNodeId', 'edgeType'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_update_edge',
    accessKind: 'write-proposal',
    category: 'graph-write',
    description: '既存エッジの種別・ラベル・矢印方向・アンカー方式・向き反転の更新を提案します。',
    whenToCall: '既存の関連線の意味・ラベル・向きを修正するときに呼び出します。',
    usageNotes: ['edgeId は case_list_edges の返却値を使用してください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        edgeId: { type: 'string', description: '更新対象の既存エッジ ID（必須）。' },
        edgeType: {
          type: 'string',
          enum: [...EDGE_KIND_ENUM],
          description: '変更後の関連線種別。',
        },
        label: { type: 'string', description: '変更後のラベル文言。' },
        direction: {
          type: 'string',
          enum: ['directed', 'bidirectional', 'undirected'],
          description: '変更後の矢印方向。',
        },
        anchorMode: {
          type: 'string',
          enum: ['auto', 'border-port', 'center-clipped'],
          description: '変更後のアンカー方式。',
        },
        flipDirection: { type: 'boolean', description: 'true で接続元と接続先を反転。' },
        reason: { type: 'string', description: '更新理由（必須）。' },
      },
      required: ['edgeId', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_update_case_meta',
    accessKind: 'write-proposal',
    category: 'case-output-write',
    description:
      '事案基本メタ（タイトル・概要・21類型・期日カンペ・執行メモ）の更新を提案します（明示承認必須）。',
    whenToCall: '事案タイトル・全体概要・紛争類型等を更新するときに呼び出します。',
    usageNotes: ['disputeType は正本 21 類型から選択。一括登録とは独立して個別承認が必要です。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '変更後の事案タイトル。' },
        summary: { type: 'string', description: '変更後の事案概要（レベル C）。' },
        disputeType: {
          type: 'string',
          enum: [...DISPUTE_TYPE_ENUM],
          description: '紛争類型（正本 21 類型）。',
        },
        hearingCheatSheet: { type: 'string', description: '期日確認メモ（カンペ）。' },
        enforcementMemo: { type: 'string', description: '履行確保・執行関連メモ。' },
        reason: { type: 'string', description: '更新理由（必須）。' },
      },
      required: ['reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_select_court',
    accessKind: 'write-proposal',
    category: 'case-output-write',
    description:
      '提出先裁判所（全705庁プリセットまたは手入力）の選択を提案します（明示承認必須）。',
    whenToCall: '管轄候補の裁判所を事案設定へ登録提案するときに呼び出します。',
    usageNotes: ['mode="preset" のときは court_search_presets で得た正式名称を使用してください。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['preset', 'manual'],
          description: '選択方式（preset / manual）。',
        },
        presetName: { type: 'string', description: 'mode=preset 時の正式裁判所名。' },
        postageOverrideYen: {
          type: 'integer',
          minimum: 0,
          description: '郵券目安の上書き金額（整数円）。',
        },
        courtName: { type: 'string', description: 'mode=manual 時の裁判所名。' },
        courtKind: {
          type: 'string',
          enum: ['summary', 'district-main', 'district-branch', 'high', 'other'],
          description: 'mode=manual 時の裁判所種別。',
        },
        prefecture: { type: 'string', description: '都道府県名。' },
        postageHintYen: { type: 'integer', minimum: 0, description: '郵券目安（整数円）。' },
        jurisdictionMemo: { type: 'string', description: '管轄選定のメモ（任意）。' },
        reason: { type: 'string', description: '選択理由（必須）。' },
      },
      required: ['mode', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_draft_certified_mail',
    accessKind: 'write-proposal',
    category: 'case-output-write',
    description: '書面内容証明またはe内容証明の下書き案を提案します（channel分離・明示承認必須）。',
    whenToCall: '通知書・内容証明郵便の下書き案を作成提案するときに呼び出します。',
    usageNotes: ['事実記載はレベル A に基づき改変しないこと。最終確認・送付は利用者が行います。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        channel: {
          type: 'string',
          enum: ['paper', 'e-naiyoshoumei'],
          description: '書面方式（paper / e-naiyoshoumei）。',
        },
        draftText: { type: 'string', description: '書面本文ドラフト（paper 等）。' },
        maxCharsPerLine: { type: 'integer', minimum: 1, description: '1行あたりの最大文字数。' },
        maxLinesPerPage: { type: 'integer', minimum: 1, description: '1ページあたりの最大行数。' },
        orientation: {
          type: 'string',
          enum: ['a4-portrait-horizontal', 'a4-landscape-vertical'],
          description: '用紙向き・書字方向。',
        },
        fontSizePt: {
          type: 'number',
          minimum: 10.5,
          maximum: 145,
          description: 'フォントサイズ（pt）。',
        },
        marginsMm: { type: 'object', description: '余白設定オブジェクト（mm）。' },
        stampMarginEdge: {
          type: 'string',
          enum: ['top', 'bottom', 'left', 'right'],
          description: '契印・消印用余白の辺。',
        },
        title: { type: 'string', description: '表題（例: 通知書）。' },
        documentDateText: { type: 'string', description: '文書日付表記。' },
        sender: { type: 'object', description: '差出人情報オブジェクト。' },
        recipient: { type: 'object', description: '受取人情報オブジェクト。' },
        bodyText: { type: 'string', description: 'e内容証明本文テキスト。' },
        reason: { type: 'string', description: '起案理由（必須）。' },
      },
      required: ['channel', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_upsert_pseudonym_rule',
    accessKind: 'write-proposal',
    category: 'case-output-write',
    description: '仮名辞書ルールの追加・更新を提案します（明示承認必須・即時反映なし）。',
    whenToCall: '新しい固有名詞や実名を仮名トークンへ置換登録したいときに呼び出します。',
    usageNotes: ['個人情報は利用者の明示承認があるまで辞書へ反映されません。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        realValue: { type: 'string', description: '置換対象の実名・固有名詞。' },
        aliasValue: { type: 'string', description: '置換後の仮名表記（例: 貸主A）。' },
        category: {
          type: 'string',
          enum: [...PSEUDONYM_CATEGORY_ENUM],
          description: '仮名カテゴリ。',
        },
        reason: { type: 'string', description: '追加・更新理由（必須）。' },
      },
      required: ['realValue', 'aliasValue', 'category', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_update_evidence_presentation_meta',
    accessKind: 'write-proposal',
    category: 'case-output-write',
    description:
      '証跡の整理用表示メタ（表示名・分類カテゴリ・グループ・枝番）のみ更新を提案します（原本・黒塗り・削除は厳禁）。',
    whenToCall: '登録済みの原本証跡（E-）の表示名や分類カテゴリを整理提案するときに呼び出します。',
    usageNotes: ['原本バイト・ハッシュ・黒塗り状態は一切変更しません。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        evidenceId: { type: 'string', description: '対象証跡 ID（必須）。' },
        title: { type: 'string', description: '表示用タイトル。' },
        category: {
          type: 'string',
          enum: [...EVIDENCE_CATEGORY_ENUM],
          description: '証跡カテゴリ。',
        },
        groupKey: { type: 'string', description: '整理グループキー（例: 甲第1号証）。' },
        branchIndex: { type: 'integer', minimum: 1, description: '枝番（1以上の整数）。' },
        reason: { type: 'string', description: '変更理由（必須）。' },
      },
      required: ['evidenceId', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_soft_delete_node',
    accessKind: 'write-proposal',
    category: 'destructive-write',
    description:
      '指定ノードをゴミ箱へ可逆移動（論理削除）する提案を作成します（原本証跡E-もゴミ箱移動のみ可・完全消去は厳禁・個別承認必須）。',
    whenToCall: '明らかな重複ノードや誤登録ノードを片付けるときにのみ呼び出します。',
    usageNotes: ['1ターンあたり最大3件。一括反映からは常に隔離され個別承認が必須です。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        targetNodeId: { type: 'string', description: 'ゴミ箱へ移動するノード ID（必須）。' },
        targetRefId: { type: 'string', description: '対象ノードの統一 ID（任意）。' },
        reason: { type: 'string', description: '移動理由（必須）。' },
      },
      required: ['targetNodeId', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_disconnect_edge',
    accessKind: 'write-proposal',
    category: 'destructive-write',
    description:
      'ノード間の関連線（エッジ）を切断する提案を作成します（自己ループ禁止・個別承認必須）。',
    whenToCall: '誤った関連線や不要になった結線を切断するときに呼び出します。',
    usageNotes: ['一括反映からは常に隔離され個別承認が必須です。'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        edgeId: { type: 'string', description: '切断対象の既存エッジ ID（任意・推奨）。' },
        fromNodeId: { type: 'string', description: '接続元ノード ID（必須）。' },
        toNodeId: { type: 'string', description: '接続先ノード ID（必須）。' },
        edgeType: {
          type: 'string',
          enum: [...EDGE_KIND_ENUM],
          description: '切断対象の関連線種別（任意）。',
        },
        reason: { type: 'string', description: '切断理由（必須）。' },
      },
      required: ['fromNodeId', 'toNodeId', 'reason'],
      additionalProperties: false,
    },
  },
];

const REGISTERED_TOOL_NAMES: ReadonlySet<string> = new Set(TOOL_DEFINITIONS.map((t) => t.name));

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string, field?: string): Result<T> {
  return { ok: false, error: field ? { code, field, message } : { code, message } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isLocalhostHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]' || lower === '::1';
}

function safeJsonParse(raw: string): unknown {
  return JSON.parse(raw, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  });
}

function isEvidenceIdentifier(value: string | null): boolean {
  if (!value) return false;
  return EVIDENCE_REF_RE.test(value) || EVIDENCE_NODE_ID_RE.test(value);
}

function parseBoundedInt(
  rawValue: unknown,
  defaultValue: number,
  minValue: number,
  maxValue: number,
  field: string,
): Result<number> {
  if (rawValue === undefined || rawValue === null) {
    return ok(defaultValue);
  }
  if (
    typeof rawValue !== 'number' ||
    !Number.isInteger(rawValue) ||
    rawValue < minValue ||
    rawValue > maxValue
  ) {
    return err(
      'INVALID_INPUT',
      `${field} は ${minValue}〜${maxValue} の整数で指定してください。`,
      field,
    );
  }
  return ok(rawValue);
}

function normalizeRawToolArgs(rawArguments: unknown): Result<Record<string, unknown>> {
  if (rawArguments === undefined || rawArguments === null) {
    return ok({});
  }
  if (typeof rawArguments === 'string') {
    const trimmed = rawArguments.trim();
    if (trimmed.length === 0) return ok({});
    try {
      const parsed = safeJsonParse(trimmed);
      if (!isRecord(parsed)) {
        return err('INVALID_INPUT', 'ツール引数は JSON オブジェクトである必要があります。');
      }
      return ok(parsed);
    } catch {
      return err('INVALID_INPUT', 'ツール引数の JSON 解析に失敗しました。');
    }
  }
  if (!isRecord(rawArguments)) {
    return err('INVALID_INPUT', 'ツール引数はオブジェクトである必要があります。');
  }
  return ok(rawArguments);
}

function extractFallbackCallsFromParsed(parsed: unknown): readonly ParsedFallbackToolCall[] {
  if (!isRecord(parsed)) return [];
  if (Array.isArray(parsed.tool_calls)) {
    const calls: ParsedFallbackToolCall[] = [];
    for (const item of parsed.tool_calls) {
      if (!isRecord(item)) return [];
      const name = readNonEmptyString(item.name);
      if (!name) return [];
      calls.push({ name, arguments: item.arguments ?? {} });
    }
    return calls;
  }
  if (isRecord(parsed.tool_call)) {
    const name = readNonEmptyString(parsed.tool_call.name);
    if (!name) return [];
    return [{ name, arguments: parsed.tool_call.arguments ?? {} }];
  }
  return [];
}

function parseOptionalTempId(raw: unknown): Result<string | undefined> {
  if (raw === undefined || raw === null) {
    return ok(undefined);
  }
  if (typeof raw !== 'string') {
    return err('INVALID_INPUT', 'tempId は文字列で指定してください。', 'tempId');
  }
  if (raw.length === 0 || raw.trim().length === 0 || raw !== raw.trim()) {
    return err('INVALID_INPUT', 'tempId は空文字や前後空白を含められません。', 'tempId');
  }
  if (raw.length > TEMP_ID_MAX_LEN || !TEMP_ID_RE.test(raw)) {
    return err(
      'INVALID_INPUT',
      'tempId は半角英数字と _ . : - のみで 64 文字以内にしてください。',
      'tempId',
    );
  }
  return ok(raw);
}

function isStrictValidYmd(raw: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return false;
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function validateOptionalYmd(raw: unknown, field: string): Result<string | undefined> {
  if (raw === undefined || raw === null) return ok(undefined);
  const text = readNonEmptyString(raw);
  if (!text || !isStrictValidYmd(text)) {
    return err('INVALID_INPUT', `${field} は有効な YYYY-MM-DD 形式で指定してください。`, field);
  }
  return ok(text);
}

function validateOptionalPartySide(
  raw: unknown,
): Result<'self' | 'opponent' | 'third-party' | 'neutral' | undefined> {
  if (raw === undefined || raw === null) return ok(undefined);
  const text = readNonEmptyString(raw);
  if (!text || !ALLOWED_PARTY_SIDES.has(text)) {
    return err(
      'INVALID_INPUT',
      'partySide は self / opponent / third-party / neutral のいずれかで指定してください。',
      'partySide',
    );
  }
  return ok(text as 'self' | 'opponent' | 'third-party' | 'neutral');
}

function hasKnownNodeRef(
  nodeId: string,
  existingNodeIds?: ReadonlySet<string>,
  pendingTempIds?: ReadonlySet<string>,
): boolean {
  if (pendingTempIds?.has(nodeId)) return true;
  if (!existingNodeIds) return true;
  return existingNodeIds.has(nodeId);
}

function validateCreateNodeProposal(
  callId: string,
  args: Record<string, unknown>,
  existingNodeIds?: ReadonlySet<string>,
  pendingTempIds?: ReadonlySet<string>,
  pendingTempActorIds?: ReadonlySet<string>,
): Result<ValidatedAiToolInvocation> {
  const nodeKind = readNonEmptyString(args.nodeKind);
  if (nodeKind === 'evidence') {
    return err('INVARIANT_VIOLATION', '原本証跡（evidence / E-）は AI から作成できません。');
  }

  const tempIdRes = parseOptionalTempId(args.tempId);
  if (!tempIdRes.ok) return tempIdRes;
  const tempId = tempIdRes.value;

  const title = readNonEmptyString(args.title);
  if (!title) {
    return err('INVALID_INPUT', 'title は必須です。', 'title');
  }

  const connectToNodeId = readNonEmptyString(args.connectToNodeId) ?? undefined;
  const connectEdgeTypeRaw = readNonEmptyString(args.connectEdgeType) ?? undefined;
  if (connectEdgeTypeRaw && !ALLOWED_EDGE_KINDS.has(connectEdgeTypeRaw as GraphEdgeKind)) {
    return err('INVALID_INPUT', 'connectEdgeType が不正です。', 'connectEdgeType');
  }
  const connectEdgeType = connectEdgeTypeRaw as GraphEdgeKind | undefined;

  if (connectToNodeId && !hasKnownNodeRef(connectToNodeId, existingNodeIds, pendingTempIds)) {
    return err(
      'NOT_FOUND',
      `接続先ノード（${connectToNodeId}）が存在しません。`,
      'connectToNodeId',
    );
  }

  const description = readNonEmptyString(args.description) ?? undefined;

  if (nodeKind === 'law') {
    const lawId = readNonEmptyString(args.lawId);
    const lawNum = readNonEmptyString(args.lawNum);
    const lawTitle = readNonEmptyString(args.lawTitle);
    const lawOfficialAttribution = readNonEmptyString(args.lawOfficialAttribution);
    if (!lawId || !LAW_ID_RE.test(lawId)) {
      return err(
        'INVALID_INPUT',
        'law ノード作成時は e-Gov 確認済みの有効な lawId が必須です。',
        'lawId',
      );
    }
    if (!lawNum || !lawTitle || !lawOfficialAttribution) {
      return err(
        'INVALID_INPUT',
        'law ノード作成時は lawNum / lawTitle / lawOfficialAttribution すべて必須です。',
      );
    }
    const lawRevisionId = readNonEmptyString(args.lawRevisionId) ?? undefined;
    const lawArticleNum = readNonEmptyString(args.lawArticleNum) ?? undefined;
    const excerpt = readNonEmptyString(args.excerpt) ?? undefined;
    const proposal: AiWriteProposal = {
      proposalId: `prop-${callId}`,
      toolName: 'propose_create_node',
      safetyTier: 'standard-graph',
      summary: `法令ノード追加: ${title}`,
      payload: {
        kind: 'create-law-node',
        nodeKind: 'law',
        ...(tempId ? { tempId } : {}),
        title,
        lawId,
        lawNum,
        lawTitle,
        lawOfficialAttribution,
        ...(lawRevisionId ? { lawRevisionId } : {}),
        ...(lawArticleNum ? { lawArticleNum } : {}),
        ...(excerpt ? { excerpt } : {}),
        ...(description ? { description } : {}),
        ...(connectToNodeId ? { connectToNodeId } : {}),
        ...(connectEdgeType ? { connectEdgeType } : {}),
      },
    };
    return ok({ kind: 'write-proposal', callId, proposal });
  }

  if (!nodeKind || !ALLOWED_NON_LAW_NODE_KINDS.has(nodeKind as AiCreatableNonLawNodeKind)) {
    return err('INVALID_INPUT', '未対応の nodeKind です。', 'nodeKind');
  }

  if (args.amountYen !== undefined) {
    if (
      typeof args.amountYen !== 'number' ||
      !Number.isInteger(args.amountYen) ||
      args.amountYen < 0
    ) {
      return err(
        'INVALID_INPUT',
        'amountYen は 0 以上の整数（円）で指定してください。',
        'amountYen',
      );
    }
  }

  const endDateRes = validateOptionalYmd(args.endDateYmd, 'endDateYmd');
  if (!endDateRes.ok) return endDateRes;
  const endDateYmd = endDateRes.value;

  const dueDateRes = validateOptionalYmd(args.dueDateYmd, 'dueDateYmd');
  if (!dueDateRes.ok) return dueDateRes;
  const dueDateYmd = dueDateRes.value;

  const partySideRes = validateOptionalPartySide(args.partySide);
  if (!partySideRes.ok) return partySideRes;
  const partySide = partySideRes.value;

  const claimSideRaw = readNonEmptyString(args.claimSide) ?? undefined;
  if (claimSideRaw && !ALLOWED_CLAIM_SIDES.has(claimSideRaw)) {
    return err('INVALID_INPUT', 'claimSide が不正です。', 'claimSide');
  }
  const actorKindRaw = readNonEmptyString(args.actorKind) ?? undefined;
  if (actorKindRaw && !ALLOWED_ACTOR_KINDS.has(actorKindRaw as AiActorKind)) {
    return err('INVALID_INPUT', 'actorKind が不正です。', 'actorKind');
  }
  const deadlineCategoryRaw = readNonEmptyString(args.deadlineCategory) ?? undefined;
  if (
    deadlineCategoryRaw &&
    !ALLOWED_DEADLINE_CATEGORIES.has(deadlineCategoryRaw as LegalDeadlineCategory)
  ) {
    return err('INVALID_INPUT', 'deadlineCategory が不正です。', 'deadlineCategory');
  }
  const scheduleTypeRaw = readNonEmptyString(args.scheduleType) ?? undefined;
  if (scheduleTypeRaw && !ALLOWED_SCHEDULE_TYPES.has(scheduleTypeRaw as PaymentScheduleType)) {
    return err('INVALID_INPUT', 'scheduleType が不正です。', 'scheduleType');
  }
  const transactionKindRaw = readNonEmptyString(args.transactionKind) ?? undefined;
  if (
    transactionKindRaw &&
    !ALLOWED_TRANSACTION_KINDS.has(transactionKindRaw as AiTransactionKind)
  ) {
    return err('INVALID_INPUT', 'transactionKind が不正です。', 'transactionKind');
  }

  const contextCategoryRaw = readNonEmptyString(args.contextCategory) ?? undefined;
  if (
    contextCategoryRaw &&
    !ALLOWED_CONTEXT_CATEGORIES.has(contextCategoryRaw as ContextCategory)
  ) {
    return err('INVALID_INPUT', 'contextCategory が不正です。', 'contextCategory');
  }
  const periodNote = readNonEmptyString(args.periodNote) ?? undefined;
  const involvedActorIds = Array.isArray(args.involvedActorIds)
    ? args.involvedActorIds
        .map((id) => readNonEmptyString(id))
        .filter((id): id is string => id !== null)
    : undefined;
  if (involvedActorIds && involvedActorIds.length > 0 && pendingTempActorIds) {
    for (const aid of involvedActorIds) {
      if (
        !pendingTempActorIds.has(aid) &&
        !pendingTempIds?.has(aid) &&
        existingNodeIds &&
        !existingNodeIds.has(aid)
      ) {
        return err('NOT_FOUND', `関与人物ノード（${aid}）が存在しません。`, 'involvedActorIds');
      }
    }
  }

  let temporalExpression: TemporalExpression | undefined;
  if (args.temporalExpression !== undefined) {
    if (
      typeof args.temporalExpression !== 'object' ||
      args.temporalExpression === null ||
      Array.isArray(args.temporalExpression)
    ) {
      return err(
        'INVALID_INPUT',
        'temporalExpression はオブジェクト形式で指定してください。',
        'temporalExpression',
      );
    }
    const validTempRes = multiScaleTimelineEngine.validateTemporalExpression?.(
      args.temporalExpression as TemporalExpression,
      tempId ?? null,
    );
    if (!validTempRes || !validTempRes.ok) {
      return err(
        'INVALID_INPUT',
        validTempRes ? validTempRes.error.message : '日時表現の検証に失敗しました。',
        'temporalExpression',
      );
    }
    temporalExpression = validTempRes.value;
  }

  const occurredAt = readNonEmptyString(args.occurredAt) ?? undefined;
  const roleLabel = readNonEmptyString(args.roleLabel) ?? undefined;
  const amountYen = typeof args.amountYen === 'number' ? args.amountYen : undefined;

  const proposal: AiWriteProposal = {
    proposalId: `prop-${callId}`,
    toolName: 'propose_create_node',
    safetyTier: 'standard-graph',
    summary: `ノード追加（${nodeKind}）: ${title}`,
    payload: {
      kind: 'create-node',
      nodeKind: nodeKind as AiCreatableNonLawNodeKind,
      ...(tempId ? { tempId } : {}),
      title,
      ...(description ? { description } : {}),
      ...(occurredAt ? { occurredAt } : {}),
      ...(temporalExpression ? { temporalExpression } : {}),
      ...(endDateYmd ? { endDateYmd } : {}),
      ...(partySide ? { partySide } : {}),
      ...(contextCategoryRaw ? { contextCategory: contextCategoryRaw as ContextCategory } : {}),
      ...(periodNote ? { periodNote } : {}),
      ...(involvedActorIds && involvedActorIds.length > 0 ? { involvedActorIds } : {}),
      ...(claimSideRaw
        ? { claimSide: claimSideRaw as 'self-claim' | 'opponent-allegation' | 'neutral' }
        : {}),
      ...(actorKindRaw ? { actorKind: actorKindRaw as AiActorKind } : {}),
      ...(roleLabel ? { roleLabel } : {}),
      ...(dueDateYmd ? { dueDateYmd } : {}),
      ...(deadlineCategoryRaw
        ? { deadlineCategory: deadlineCategoryRaw as LegalDeadlineCategory }
        : {}),
      ...(scheduleTypeRaw ? { scheduleType: scheduleTypeRaw as PaymentScheduleType } : {}),
      ...(transactionKindRaw ? { transactionKind: transactionKindRaw as AiTransactionKind } : {}),
      ...(amountYen !== undefined ? { amountYen } : {}),
      ...(connectToNodeId ? { connectToNodeId } : {}),
      ...(connectEdgeType ? { connectEdgeType } : {}),
    },
  };
  return ok({ kind: 'write-proposal', callId, proposal });
}

function validateUpdateNodeProposal(
  callId: string,
  args: Record<string, unknown>,
  existingNodeIds?: ReadonlySet<string>,
  pendingTempIds?: ReadonlySet<string>,
): Result<ValidatedAiToolInvocation> {
  const targetNodeId = readNonEmptyString(args.targetNodeId);
  const targetRefId = readNonEmptyString(args.targetRefId);
  if (isEvidenceIdentifier(targetNodeId) || isEvidenceIdentifier(targetRefId)) {
    return err('INVARIANT_VIOLATION', '原本証跡（E-）の更新・改変は許可されていません。');
  }
  if (!targetNodeId) {
    return err('INVALID_INPUT', 'targetNodeId は必須です。', 'targetNodeId');
  }

  const reason = readNonEmptyString(args.reason);
  if (!reason) {
    return err('INVALID_INPUT', 'reason（更新理由）は必須です。', 'reason');
  }

  const title = readNonEmptyString(args.title) ?? undefined;
  const description = readNonEmptyString(args.description) ?? undefined;
  const occurredAt = readNonEmptyString(args.occurredAt) ?? undefined;
  const endDateRes = validateOptionalYmd(args.endDateYmd, 'endDateYmd');
  if (!endDateRes.ok) return endDateRes;
  const endDateYmd = endDateRes.value;
  const dueDateRes = validateOptionalYmd(args.dueDateYmd, 'dueDateYmd');
  if (!dueDateRes.ok) return dueDateRes;
  const dueDateYmd = dueDateRes.value;
  const partySideRes = validateOptionalPartySide(args.partySide);
  if (!partySideRes.ok) return partySideRes;
  const partySide = partySideRes.value;
  let amountYen: number | undefined;
  if (args.amountYen !== undefined) {
    if (
      typeof args.amountYen !== 'number' ||
      !Number.isInteger(args.amountYen) ||
      args.amountYen < 0
    ) {
      return err(
        'INVALID_INPUT',
        'amountYen は 0 以上の整数（円）で指定してください。',
        'amountYen',
      );
    }
    amountYen = args.amountYen;
  }
  const roleLabel = readNonEmptyString(args.roleLabel) ?? undefined;
  const periodNote = readNonEmptyString(args.periodNote) ?? undefined;
  const contextCategoryRaw = readNonEmptyString(args.contextCategory) ?? undefined;
  if (
    contextCategoryRaw &&
    !ALLOWED_CONTEXT_CATEGORIES.has(contextCategoryRaw as ContextCategory)
  ) {
    return err('INVALID_INPUT', 'contextCategory が不正です。', 'contextCategory');
  }
  const claimSideRaw = readNonEmptyString(args.claimSide) ?? undefined;
  if (claimSideRaw && !ALLOWED_CLAIM_SIDES.has(claimSideRaw)) {
    return err('INVALID_INPUT', 'claimSide が不正です。', 'claimSide');
  }
  const involvedActorIds = Array.isArray(args.involvedActorIds)
    ? args.involvedActorIds
        .map((id) => readNonEmptyString(id))
        .filter((id): id is string => id !== null)
    : undefined;
  const actorKindRaw = readNonEmptyString(args.actorKind) ?? undefined;
  if (actorKindRaw && !ALLOWED_ACTOR_KINDS.has(actorKindRaw as AiActorKind)) {
    return err('INVALID_INPUT', 'actorKind が不正です。', 'actorKind');
  }
  const transactionKindRaw = readNonEmptyString(args.transactionKind) ?? undefined;
  if (
    transactionKindRaw &&
    !ALLOWED_TRANSACTION_KINDS.has(transactionKindRaw as AiTransactionKind)
  ) {
    return err('INVALID_INPUT', 'transactionKind が不正です。', 'transactionKind');
  }
  const deadlineCategoryRaw = readNonEmptyString(args.deadlineCategory) ?? undefined;
  if (
    deadlineCategoryRaw &&
    !ALLOWED_DEADLINE_CATEGORIES.has(deadlineCategoryRaw as LegalDeadlineCategory)
  ) {
    return err('INVALID_INPUT', 'deadlineCategory が不正です。', 'deadlineCategory');
  }
  const scheduleTypeRaw = readNonEmptyString(args.scheduleType) ?? undefined;
  if (scheduleTypeRaw && !ALLOWED_SCHEDULE_TYPES.has(scheduleTypeRaw as PaymentScheduleType)) {
    return err('INVALID_INPUT', 'scheduleType が不正です。', 'scheduleType');
  }

  let temporalExpression: TemporalExpression | undefined;
  if (args.temporalExpression !== undefined) {
    if (
      typeof args.temporalExpression !== 'object' ||
      args.temporalExpression === null ||
      Array.isArray(args.temporalExpression)
    ) {
      return err(
        'INVALID_INPUT',
        'temporalExpression はオブジェクト形式で指定してください。',
        'temporalExpression',
      );
    }
    const candidateExpr = args.temporalExpression as TemporalExpression;
    const checkNodeSelf = multiScaleTimelineEngine.validateTemporalExpression?.(
      candidateExpr,
      targetNodeId,
    );
    if (!checkNodeSelf || !checkNodeSelf.ok) {
      return err(
        'INVALID_INPUT',
        checkNodeSelf ? checkNodeSelf.error.message : '日時表現の検証に失敗しました。',
        'temporalExpression',
      );
    }
    if (targetRefId) {
      const checkRefSelf = multiScaleTimelineEngine.validateTemporalExpression?.(
        candidateExpr,
        targetRefId,
      );
      if (!checkRefSelf || !checkRefSelf.ok) {
        return err(
          'INVALID_INPUT',
          checkRefSelf ? checkRefSelf.error.message : '日時表現の検証に失敗しました。',
          'temporalExpression',
        );
      }
    }
    temporalExpression = checkNodeSelf.value;
  }

  if (
    !title &&
    !description &&
    !occurredAt &&
    !temporalExpression &&
    !endDateYmd &&
    !dueDateYmd &&
    !partySide &&
    amountYen === undefined &&
    !roleLabel &&
    !periodNote &&
    !contextCategoryRaw &&
    !claimSideRaw &&
    involvedActorIds === undefined &&
    !actorKindRaw &&
    !transactionKindRaw &&
    !deadlineCategoryRaw &&
    !scheduleTypeRaw
  ) {
    return err(
      'INVALID_INPUT',
      '更新内容（title / description / temporalExpression / 分類項目のいずれか）を指定してください。',
    );
  }

  if (!hasKnownNodeRef(targetNodeId, existingNodeIds, pendingTempIds)) {
    return err('NOT_FOUND', `更新対象ノード（${targetNodeId}）が存在しません。`, 'targetNodeId');
  }

  const proposal: AiWriteProposal = {
    proposalId: `prop-${callId}`,
    toolName: 'propose_update_node',
    safetyTier: 'standard-graph',
    summary: `ノード更新（${targetNodeId}）: ${title ?? '項目更新'}`,
    payload: {
      kind: 'update-node',
      targetNodeId,
      ...(targetRefId ? { targetRefId } : {}),
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(occurredAt ? { occurredAt } : {}),
      ...(temporalExpression ? { temporalExpression } : {}),
      ...(endDateYmd ? { endDateYmd } : {}),
      ...(dueDateYmd ? { dueDateYmd } : {}),
      ...(partySide ? { partySide } : {}),
      ...(amountYen !== undefined ? { amountYen } : {}),
      ...(roleLabel ? { roleLabel } : {}),
      ...(periodNote ? { periodNote } : {}),
      ...(contextCategoryRaw ? { contextCategory: contextCategoryRaw as ContextCategory } : {}),
      ...(claimSideRaw
        ? { claimSide: claimSideRaw as 'self-claim' | 'opponent-allegation' | 'neutral' }
        : {}),
      ...(involvedActorIds !== undefined ? { involvedActorIds } : {}),
      ...(actorKindRaw ? { actorKind: actorKindRaw as AiActorKind } : {}),
      ...(transactionKindRaw ? { transactionKind: transactionKindRaw as AiTransactionKind } : {}),
      ...(deadlineCategoryRaw
        ? { deadlineCategory: deadlineCategoryRaw as LegalDeadlineCategory }
        : {}),
      ...(scheduleTypeRaw ? { scheduleType: scheduleTypeRaw as PaymentScheduleType } : {}),
      reason,
    },
  };
  return ok({ kind: 'write-proposal', callId, proposal });
}

function validateConnectEdgeProposal(
  callId: string,
  args: Record<string, unknown>,
  existingNodeIds?: ReadonlySet<string>,
  existingEdges?: readonly ExistingEdgeTupleInput[],
  pendingTempIds?: ReadonlySet<string>,
): Result<ValidatedAiToolInvocation> {
  const fromNodeId = readNonEmptyString(args.fromNodeId);
  const toNodeId = readNonEmptyString(args.toNodeId);
  const edgeType = readNonEmptyString(args.edgeType);

  if (!fromNodeId || !toNodeId) {
    return err('INVALID_INPUT', 'fromNodeId と toNodeId は必須です。');
  }
  if (fromNodeId === toNodeId) {
    return err('INVALID_INPUT', '同一ノードへの自己ループエッジは接続できません。');
  }
  if (!edgeType || !ALLOWED_EDGE_KINDS.has(edgeType as GraphEdgeKind)) {
    return err('INVALID_INPUT', 'edgeType が不正です。', 'edgeType');
  }

  if (!hasKnownNodeRef(fromNodeId, existingNodeIds, pendingTempIds)) {
    return err('NOT_FOUND', `接続元ノード（${fromNodeId}）が存在しません。`, 'fromNodeId');
  }
  if (!hasKnownNodeRef(toNodeId, existingNodeIds, pendingTempIds)) {
    return err('NOT_FOUND', `接続先ノード（${toNodeId}）が存在しません。`, 'toNodeId');
  }

  const label = readNonEmptyString(args.label) ?? undefined;
  const directionRaw = readNonEmptyString(args.direction) ?? undefined;
  if (directionRaw && !ALLOWED_EDGE_DIRECTIONS.has(directionRaw as GraphEdgeDirection)) {
    return err('INVALID_INPUT', 'direction が不正です。', 'direction');
  }
  const anchorModeRaw = readNonEmptyString(args.anchorMode) ?? undefined;
  if (anchorModeRaw && !ALLOWED_EDGE_ANCHOR_MODES.has(anchorModeRaw as GraphEdgeAnchorMode)) {
    return err('INVALID_INPUT', 'anchorMode が不正です。', 'anchorMode');
  }

  if (existingEdges && existingEdges.length > 0) {
    const normLabel = (label ?? '').normalize('NFKC').trim().toLowerCase();
    const isStructural = STRUCTURAL_SINGLETON_SET.has(edgeType as GraphEdgeKind);
    const dup = existingEdges.find((e) => {
      if (e.fromNodeId !== fromNodeId || e.toNodeId !== toNodeId || e.edgeType !== edgeType) {
        return false;
      }
      if (isStructural) return true;
      return (e.label ?? '').normalize('NFKC').trim().toLowerCase() === normLabel;
    });
    if (dup) {
      return err(
        'DUPLICATE_ENTITY',
        `同じ関連線（${dup.edgeId ?? `${fromNodeId}→${toNodeId}`}）が既に存在します。更新する場合は propose_update_edge を使用してください。`,
        'edgeType',
      );
    }
  }

  const proposal: AiWriteProposal = {
    proposalId: `prop-${callId}`,
    toolName: 'propose_connect_edge',
    safetyTier: 'standard-graph',
    summary: `エッジ接続: ${fromNodeId} → ${toNodeId} (${edgeType})`,
    payload: {
      kind: 'connect-edge',
      fromNodeId,
      toNodeId,
      edgeType: edgeType as GraphEdgeKind,
      ...(label ? { label } : {}),
      ...(directionRaw ? { direction: directionRaw as GraphEdgeDirection } : {}),
      ...(anchorModeRaw ? { anchorMode: anchorModeRaw as GraphEdgeAnchorMode } : {}),
    },
  };
  return ok({ kind: 'write-proposal', callId, proposal });
}

function validateUpdateEdgeProposal(
  callId: string,
  args: Record<string, unknown>,
  existingEdges?: readonly ExistingEdgeTupleInput[],
): Result<ValidatedAiToolInvocation> {
  const edgeId = readNonEmptyString(args.edgeId);
  const reason = readNonEmptyString(args.reason);
  if (!edgeId) {
    return err('INVALID_INPUT', 'edgeId は必須です。', 'edgeId');
  }
  if (!reason) {
    return err('INVALID_INPUT', 'reason（更新理由）は必須です。', 'reason');
  }
  if (
    existingEdges &&
    existingEdges.length > 0 &&
    !existingEdges.some((e) => e.edgeId === edgeId)
  ) {
    return err('NOT_FOUND', `対象エッジ（${edgeId}）が存在しません。`, 'edgeId');
  }
  const edgeTypeRaw = readNonEmptyString(args.edgeType) ?? undefined;
  if (edgeTypeRaw && !ALLOWED_EDGE_KINDS.has(edgeTypeRaw as GraphEdgeKind)) {
    return err('INVALID_INPUT', 'edgeType が不正です。', 'edgeType');
  }
  const label = typeof args.label === 'string' ? args.label.trim() : undefined;
  const directionRaw = readNonEmptyString(args.direction) ?? undefined;
  if (directionRaw && !ALLOWED_EDGE_DIRECTIONS.has(directionRaw as GraphEdgeDirection)) {
    return err('INVALID_INPUT', 'direction が不正です。', 'direction');
  }
  const anchorModeRaw = readNonEmptyString(args.anchorMode) ?? undefined;
  if (anchorModeRaw && !ALLOWED_EDGE_ANCHOR_MODES.has(anchorModeRaw as GraphEdgeAnchorMode)) {
    return err('INVALID_INPUT', 'anchorMode が不正です。', 'anchorMode');
  }
  const flipDirection = typeof args.flipDirection === 'boolean' ? args.flipDirection : undefined;
  if (
    edgeTypeRaw === undefined &&
    label === undefined &&
    directionRaw === undefined &&
    anchorModeRaw === undefined &&
    flipDirection === undefined
  ) {
    return err('INVALID_INPUT', '更新するエッジ属性を1つ以上指定してください。');
  }

  return ok({
    kind: 'write-proposal',
    callId,
    proposal: {
      proposalId: `prop-${callId}`,
      toolName: 'propose_update_edge',
      safetyTier: 'standard-graph',
      summary: `エッジ更新（${edgeId}）`,
      payload: {
        kind: 'update-edge',
        edgeId,
        ...(edgeTypeRaw ? { edgeType: edgeTypeRaw as GraphEdgeKind } : {}),
        ...(label !== undefined ? { label } : {}),
        ...(directionRaw ? { direction: directionRaw as GraphEdgeDirection } : {}),
        ...(anchorModeRaw ? { anchorMode: anchorModeRaw as GraphEdgeAnchorMode } : {}),
        ...(flipDirection !== undefined ? { flipDirection } : {}),
        reason,
      },
    },
  });
}

function validateUpdateCaseMetaProposal(
  callId: string,
  args: Record<string, unknown>,
): Result<ValidatedAiToolInvocation> {
  const reason = readNonEmptyString(args.reason);
  if (!reason) {
    return err('INVALID_INPUT', 'reason（変更理由）は必須です。', 'reason');
  }

  let title: string | undefined;
  if (args.title !== undefined) {
    const parsedTitle = readNonEmptyString(args.title);
    if (!parsedTitle) {
      return err('INVALID_INPUT', 'title は空文字にできません。', 'title');
    }
    title = parsedTitle;
  }

  let summary: string | undefined;
  if (args.summary !== undefined) {
    if (typeof args.summary !== 'string') {
      return err('INVALID_INPUT', 'summary は文字列で指定してください。', 'summary');
    }
    summary = args.summary.trim();
  }

  let hearingCheatSheet: string | undefined;
  if (args.hearingCheatSheet !== undefined) {
    if (typeof args.hearingCheatSheet !== 'string') {
      return err(
        'INVALID_INPUT',
        'hearingCheatSheet は文字列で指定してください。',
        'hearingCheatSheet',
      );
    }
    hearingCheatSheet = args.hearingCheatSheet.trim();
  }

  let enforcementMemo: string | undefined;
  if (args.enforcementMemo !== undefined) {
    if (typeof args.enforcementMemo !== 'string') {
      return err(
        'INVALID_INPUT',
        'enforcementMemo は文字列で指定してください。',
        'enforcementMemo',
      );
    }
    enforcementMemo = args.enforcementMemo.trim();
  }

  let disputeType: AiCaseMetaDisputeType | undefined;
  if (args.disputeType !== undefined) {
    const disputeTypeRaw = readNonEmptyString(args.disputeType);
    if (!disputeTypeRaw || !ALLOWED_DISPUTE_TYPES.has(disputeTypeRaw as AiCaseMetaDisputeType)) {
      return err('INVALID_INPUT', 'disputeType が不正です。', 'disputeType');
    }
    disputeType = disputeTypeRaw as AiCaseMetaDisputeType;
  }

  if (
    title === undefined &&
    summary === undefined &&
    disputeType === undefined &&
    hearingCheatSheet === undefined &&
    enforcementMemo === undefined
  ) {
    return err('INVALID_INPUT', '更新対象のメタ項目を少なくとも1つ指定してください。');
  }

  return ok({
    kind: 'write-proposal',
    callId,
    proposal: {
      proposalId: `prop-${callId}`,
      toolName: 'propose_update_case_meta',
      safetyTier: 'explicit-approval-required',
      summary: `事案メタ更新提案: ${title ?? disputeType ?? '項目更新'}`,
      payload: {
        kind: 'update-case-meta',
        ...(title !== undefined ? { title } : {}),
        ...(summary !== undefined ? { summary } : {}),
        ...(disputeType !== undefined ? { disputeType } : {}),
        ...(hearingCheatSheet !== undefined ? { hearingCheatSheet } : {}),
        ...(enforcementMemo !== undefined ? { enforcementMemo } : {}),
        reason,
      },
    },
  });
}

function validateSelectCourtProposal(
  callId: string,
  args: Record<string, unknown>,
): Result<ValidatedAiToolInvocation> {
  const reason = readNonEmptyString(args.reason);
  if (!reason) {
    return err('INVALID_INPUT', 'reason（選択理由）は必須です。', 'reason');
  }
  const mode = readNonEmptyString(args.mode);
  if (args.jurisdictionMemo !== undefined && typeof args.jurisdictionMemo !== 'string') {
    return err(
      'INVALID_INPUT',
      'jurisdictionMemo は文字列で指定してください。',
      'jurisdictionMemo',
    );
  }
  const jurisdictionMemo = readNonEmptyString(args.jurisdictionMemo) ?? undefined;

  let selectionInput: SummaryCourtSelectionInput;
  if (mode === 'preset') {
    const presetName = readNonEmptyString(args.presetName);
    if (!presetName) {
      return err('INVALID_INPUT', 'presetName は必須です。', 'presetName');
    }
    if (args.postageOverrideYen !== undefined && typeof args.postageOverrideYen !== 'number') {
      return err(
        'INVALID_INPUT',
        'postageOverrideYen は 0 以上の整数で指定してください。',
        'postageOverrideYen',
      );
    }
    const postageOverrideYen =
      typeof args.postageOverrideYen === 'number' ? args.postageOverrideYen : undefined;
    selectionInput = {
      mode: 'preset',
      presetName,
      ...(postageOverrideYen !== undefined ? { postageOverrideYen } : {}),
      ...(jurisdictionMemo ? { jurisdictionMemo } : {}),
    };
  } else if (mode === 'manual') {
    const courtName = readNonEmptyString(args.courtName);
    if (!courtName) {
      return err('INVALID_INPUT', 'courtName は必須です。', 'courtName');
    }
    let courtKind: ResolvedCourtKind | undefined;
    if (args.courtKind !== undefined) {
      const courtKindRaw = readNonEmptyString(args.courtKind);
      if (!courtKindRaw || !ALLOWED_RESOLVED_COURT_KINDS.has(courtKindRaw as ResolvedCourtKind)) {
        return err('INVALID_INPUT', 'courtKind が不正です。', 'courtKind');
      }
      courtKind = courtKindRaw as ResolvedCourtKind;
    }
    if (typeof args.postageHintYen !== 'number') {
      return err(
        'INVALID_INPUT',
        '手入力モードでは postageHintYen（0以上の整数）が必須です。',
        'postageHintYen',
      );
    }
    if (args.prefecture !== undefined && typeof args.prefecture !== 'string') {
      return err('INVALID_INPUT', 'prefecture は文字列で指定してください。', 'prefecture');
    }
    const prefecture = readNonEmptyString(args.prefecture);
    selectionInput = {
      mode: 'manual',
      courtName,
      ...(courtKind ? { courtKind } : {}),
      ...(prefecture ? { prefecture } : {}),
      postageHintYen: args.postageHintYen,
      ...(jurisdictionMemo ? { jurisdictionMemo } : {}),
    };
  } else {
    return err('INVALID_INPUT', 'mode は preset または manual を指定してください。', 'mode');
  }

  const resolved = disputeProcedureGuideEngine.resolveSummaryCourtSelection(selectionInput);
  if (!resolved.ok) {
    return resolved;
  }

  return ok({
    kind: 'write-proposal',
    callId,
    proposal: {
      proposalId: `prop-${callId}`,
      toolName: 'propose_select_court',
      safetyTier: 'explicit-approval-required',
      summary: `提出先裁判所選択提案: ${resolved.value.courtName}`,
      payload: {
        kind: 'select-court',
        selection: selectionInput,
        resolvedCourt: resolved.value,
        reason,
      },
    },
  });
}

function validateDraftCertifiedMailProposal(
  callId: string,
  args: Record<string, unknown>,
): Result<ValidatedAiToolInvocation> {
  const reason = readNonEmptyString(args.reason);
  if (!reason) {
    return err('INVALID_INPUT', 'reason（起案理由）は必須です。', 'reason');
  }
  const channel = readNonEmptyString(args.channel);
  if (channel === 'paper') {
    const draftText = typeof args.draftText === 'string' ? args.draftText.trim() : '';
    if (draftText.length === 0) {
      return err('INVALID_INPUT', '書面内容証明では draftText が必須です。', 'draftText');
    }
    if (args.maxCharsPerLine !== undefined && typeof args.maxCharsPerLine !== 'number') {
      return err('INVALID_INPUT', 'maxCharsPerLine は整数で指定してください。', 'maxCharsPerLine');
    }
    if (args.maxLinesPerPage !== undefined && typeof args.maxLinesPerPage !== 'number') {
      return err('INVALID_INPUT', 'maxLinesPerPage は整数で指定してください。', 'maxLinesPerPage');
    }
    const maxCharsPerLine = typeof args.maxCharsPerLine === 'number' ? args.maxCharsPerLine : 20;
    const maxLinesPerPage = typeof args.maxLinesPerPage === 'number' ? args.maxLinesPerPage : 26;
    const formatted = certifiedMailFormatter.formatCertifiedMail(draftText, {
      maxCharsPerLine,
      maxLinesPerPage,
    });
    if (!formatted.ok) {
      return formatted;
    }
    return ok({
      kind: 'write-proposal',
      callId,
      proposal: {
        proposalId: `prop-${callId}`,
        toolName: 'propose_draft_certified_mail',
        safetyTier: 'explicit-approval-required',
        summary: `書面内容証明の下書き提案（${formatted.value.totalPages}枚）`,
        payload: {
          kind: 'draft-paper-certified-mail',
          draftText,
          maxCharsPerLine,
          maxLinesPerPage,
          totalPages: formatted.value.totalPages,
          totalCharacters: formatted.value.totalCharacters,
          warnings: formatted.value.warnings,
          reason,
        },
      },
    });
  }

  if (channel === 'e-naiyoshoumei') {
    let orientation: ECertifiedMailOrientation = 'a4-portrait-horizontal';
    if (args.orientation !== undefined) {
      if (
        args.orientation !== 'a4-portrait-horizontal' &&
        args.orientation !== 'a4-landscape-vertical'
      ) {
        return err(
          'INVALID_INPUT',
          'orientation は a4-portrait-horizontal または a4-landscape-vertical を指定してください。',
          'orientation',
        );
      }
      orientation = args.orientation;
    }
    const defaults = certifiedMailFormatter.getDefaultECertifiedMailSettings(orientation);

    let stampMarginEdge: ECertifiedMailStampMarginEdge = defaults.stampMarginEdge;
    if (args.stampMarginEdge !== undefined) {
      if (
        args.stampMarginEdge !== 'top' &&
        args.stampMarginEdge !== 'bottom' &&
        args.stampMarginEdge !== 'left' &&
        args.stampMarginEdge !== 'right'
      ) {
        return err(
          'INVALID_INPUT',
          'stampMarginEdge は top / bottom / left / right を指定してください。',
          'stampMarginEdge',
        );
      }
      stampMarginEdge = args.stampMarginEdge;
    }

    if (args.fontSizePt !== undefined && typeof args.fontSizePt !== 'number') {
      return err('INVALID_INPUT', 'fontSizePt は数値で指定してください。', 'fontSizePt');
    }

    if (args.marginsMm !== undefined && !isRecord(args.marginsMm)) {
      return err('INVALID_INPUT', 'marginsMm はオブジェクトで指定してください。', 'marginsMm');
    }
    const marginsRaw = isRecord(args.marginsMm) ? args.marginsMm : {};
    for (const edgeKey of ['topMm', 'bottomMm', 'leftMm', 'rightMm'] as const) {
      if (marginsRaw[edgeKey] !== undefined && typeof marginsRaw[edgeKey] !== 'number') {
        return err('INVALID_INPUT', `marginsMm.${edgeKey} は数値で指定してください。`, 'marginsMm');
      }
    }

    if (!isRecord(args.sender)) {
      return err(
        'INVALID_INPUT',
        'sender は { name, address } オブジェクトで指定してください。',
        'sender',
      );
    }
    if (!isRecord(args.recipient)) {
      return err(
        'INVALID_INPUT',
        'recipient は { name, address } オブジェクトで指定してください。',
        'recipient',
      );
    }
    if (
      (args.sender.name !== undefined && typeof args.sender.name !== 'string') ||
      (args.sender.address !== undefined && typeof args.sender.address !== 'string')
    ) {
      return err(
        'INVALID_INPUT',
        'sender.name と sender.address は文字列で指定してください。',
        'sender',
      );
    }
    if (
      (args.recipient.name !== undefined && typeof args.recipient.name !== 'string') ||
      (args.recipient.address !== undefined && typeof args.recipient.address !== 'string')
    ) {
      return err(
        'INVALID_INPUT',
        'recipient.name と recipient.address は文字列で指定してください。',
        'recipient',
      );
    }
    if (args.title !== undefined && typeof args.title !== 'string') {
      return err('INVALID_INPUT', 'title は文字列で指定してください。', 'title');
    }
    if (args.documentDateText !== undefined && typeof args.documentDateText !== 'string') {
      return err(
        'INVALID_INPUT',
        'documentDateText は文字列で指定してください。',
        'documentDateText',
      );
    }
    if (typeof args.bodyText !== 'string') {
      return err('INVALID_INPUT', 'bodyText は文字列で指定してください。', 'bodyText');
    }

    const draft: ECertifiedMailDraftInput = {
      orientation,
      fontSizePt: typeof args.fontSizePt === 'number' ? args.fontSizePt : defaults.fontSizePt,
      marginsMm: {
        topMm: typeof marginsRaw.topMm === 'number' ? marginsRaw.topMm : defaults.marginsMm.topMm,
        bottomMm:
          typeof marginsRaw.bottomMm === 'number'
            ? marginsRaw.bottomMm
            : defaults.marginsMm.bottomMm,
        leftMm:
          typeof marginsRaw.leftMm === 'number' ? marginsRaw.leftMm : defaults.marginsMm.leftMm,
        rightMm:
          typeof marginsRaw.rightMm === 'number' ? marginsRaw.rightMm : defaults.marginsMm.rightMm,
      },
      stampMarginEdge,
      title: typeof args.title === 'string' ? args.title : '',
      ...(typeof args.documentDateText === 'string'
        ? { documentDateText: args.documentDateText }
        : {}),
      sender: {
        name: typeof args.sender.name === 'string' ? args.sender.name : '',
        address: typeof args.sender.address === 'string' ? args.sender.address : '',
      },
      recipient: {
        name: typeof args.recipient.name === 'string' ? args.recipient.name : '',
        address: typeof args.recipient.address === 'string' ? args.recipient.address : '',
      },
      bodyText: args.bodyText,
    };

    const evaluated = certifiedMailFormatter.evaluateECertifiedMail(draft);
    if (!evaluated.ok) {
      return evaluated;
    }

    return ok({
      kind: 'write-proposal',
      callId,
      proposal: {
        proposalId: `prop-${callId}`,
        toolName: 'propose_draft_certified_mail',
        safetyTier: 'explicit-approval-required',
        summary: `e内容証明の下書き提案（推定${evaluated.value.estimatedPages}枚 / ${evaluated.value.compliant ? '適合' : '要修正'}）`,
        payload: {
          kind: 'draft-e-certified-mail',
          draft,
          compliancePlan: evaluated.value,
          reason,
        },
      },
    });
  }

  return err(
    'INVALID_INPUT',
    'channel は paper または e-naiyoshoumei を指定してください。',
    'channel',
  );
}

function validateUpsertPseudonymRuleProposal(
  callId: string,
  args: Record<string, unknown>,
): Result<ValidatedAiToolInvocation> {
  const realValue = readNonEmptyString(args.realValue);
  const aliasValue = readNonEmptyString(args.aliasValue);
  const categoryRaw = readNonEmptyString(args.category);
  const reason = readNonEmptyString(args.reason);
  if (!realValue || !aliasValue || !categoryRaw || !reason) {
    return err('INVALID_INPUT', 'realValue / aliasValue / category / reason はすべて必須です。');
  }
  if (realValue === aliasValue) {
    return err(
      'INVALID_INPUT',
      'realValue と aliasValue に同一文字列は指定できません。',
      'aliasValue',
    );
  }
  if (!ALLOWED_PSEUDONYM_CATEGORIES.has(categoryRaw as AiPseudonymRuleCategory)) {
    return err('INVALID_INPUT', 'category が不正です。', 'category');
  }
  return ok({
    kind: 'write-proposal',
    callId,
    proposal: {
      proposalId: `prop-${callId}`,
      toolName: 'propose_upsert_pseudonym_rule',
      safetyTier: 'explicit-approval-required',
      summary: `仮名ルール追加/更新提案: ${categoryRaw}`,
      payload: {
        kind: 'upsert-pseudonym-rule',
        realValue,
        aliasValue,
        category: categoryRaw as AiPseudonymRuleCategory,
        reason,
      },
    },
  });
}

function validateUpdateEvidenceMetaProposal(
  callId: string,
  args: Record<string, unknown>,
  existingEvidenceIds?: ReadonlySet<string>,
): Result<ValidatedAiToolInvocation> {
  for (const key of Object.keys(args)) {
    if (FORBIDDEN_EVIDENCE_META_KEYS.has(key)) {
      return err(
        'INVARIANT_VIOLATION',
        `原本証跡の不変保護キー（${key}）は AI から変更できません。`,
        key,
      );
    }
  }
  const evidenceId = readNonEmptyString(args.evidenceId);
  const reason = readNonEmptyString(args.reason);
  if (!evidenceId || !reason) {
    return err('INVALID_INPUT', 'evidenceId と reason は必須です。');
  }
  if (!EVIDENCE_ID_STRICT_RE.test(evidenceId)) {
    return err(
      'INVALID_INPUT',
      'evidenceId は E-001 形式の有効な証跡IDで指定してください。',
      'evidenceId',
    );
  }
  if (existingEvidenceIds && !existingEvidenceIds.has(evidenceId)) {
    return err('NOT_FOUND', `証跡（${evidenceId}）が存在しません。`, 'evidenceId');
  }

  let title: string | undefined;
  if (args.title !== undefined) {
    const parsedTitle = readNonEmptyString(args.title);
    if (!parsedTitle) {
      return err('INVALID_INPUT', 'title は空文字にできません。', 'title');
    }
    title = parsedTitle;
  }

  let category: AiEvidenceCategory | undefined;
  if (args.category !== undefined) {
    const parsedCategory = readNonEmptyString(args.category);
    if (!parsedCategory || !ALLOWED_EVIDENCE_CATEGORIES.has(parsedCategory as AiEvidenceCategory)) {
      return err('INVALID_INPUT', 'category が不正です。', 'category');
    }
    category = parsedCategory as AiEvidenceCategory;
  }

  let groupKey: string | undefined;
  if (args.groupKey !== undefined) {
    if (typeof args.groupKey !== 'string') {
      return err('INVALID_INPUT', 'groupKey は文字列で指定してください。', 'groupKey');
    }
    groupKey = args.groupKey.trim();
  }

  const branchIndexRaw = args.branchIndex;
  if (branchIndexRaw !== undefined) {
    if (
      typeof branchIndexRaw !== 'number' ||
      !Number.isInteger(branchIndexRaw) ||
      branchIndexRaw < 1
    ) {
      return err('INVALID_INPUT', 'branchIndex は 1 以上の整数で指定してください。', 'branchIndex');
    }
  }
  const branchIndex = typeof branchIndexRaw === 'number' ? branchIndexRaw : undefined;
  if (
    title === undefined &&
    category === undefined &&
    groupKey === undefined &&
    branchIndex === undefined
  ) {
    return err('INVALID_INPUT', '更新対象の整理メタ項目を少なくとも1つ指定してください。');
  }

  return ok({
    kind: 'write-proposal',
    callId,
    proposal: {
      proposalId: `prop-${callId}`,
      toolName: 'propose_update_evidence_presentation_meta',
      safetyTier: 'explicit-approval-required',
      summary: `証跡整理メタ更新提案（${evidenceId}）`,
      payload: {
        kind: 'update-evidence-presentation-meta',
        evidenceId,
        ...(title !== undefined ? { title } : {}),
        ...(category !== undefined ? { category } : {}),
        ...(groupKey !== undefined ? { groupKey } : {}),
        ...(branchIndex !== undefined ? { branchIndex } : {}),
        reason,
      },
    },
  });
}

function validateSoftDeleteNodeProposal(
  callId: string,
  args: Record<string, unknown>,
  existingNodeIds?: ReadonlySet<string>,
): Result<ValidatedAiToolInvocation> {
  for (const [key, val] of Object.entries(args)) {
    if (FORBIDDEN_SOFT_DELETE_IRREVERSIBLE_KEYS.has(key) && val) {
      return err(
        'INVARIANT_VIOLATION',
        `AI から不可逆な完全削除パラメータ（${key}）を指定することは禁止されています。ゴミ箱への可逆移動のみ提案できます。`,
        key,
      );
    }
  }
  if (typeof args.mode === 'string' && args.mode.trim().toLowerCase() === 'permanent') {
    return err(
      'INVARIANT_VIOLATION',
      'AI から mode="permanent" による完全削除を提案することは禁止されています。',
      'mode',
    );
  }

  const targetNodeId = readNonEmptyString(args.targetNodeId);
  const reason = readNonEmptyString(args.reason);
  if (!targetNodeId) {
    return err('INVALID_INPUT', 'targetNodeId は必須です。', 'targetNodeId');
  }
  if (!reason) {
    return err('INVALID_INPUT', 'reason（ゴミ箱移動理由）は必須です。', 'reason');
  }

  let targetRefId: string | undefined;
  if (args.targetRefId !== undefined) {
    const parsedRef = readNonEmptyString(args.targetRefId);
    if (!parsedRef) {
      return err(
        'INVALID_INPUT',
        'targetRefId は空でない文字列で指定してください。',
        'targetRefId',
      );
    }
    targetRefId = parsedRef;
  }

  if (existingNodeIds && !existingNodeIds.has(targetNodeId)) {
    return err('NOT_FOUND', `対象ノード（${targetNodeId}）が存在しません。`, 'targetNodeId');
  }

  return ok({
    kind: 'write-proposal',
    callId,
    proposal: {
      proposalId: `prop-${callId}`,
      toolName: 'propose_soft_delete_node',
      safetyTier: 'destructive-soft-delete',
      summary: `ゴミ箱へ移動提案: ${targetRefId ?? targetNodeId}`,
      payload: {
        kind: 'soft-delete-node',
        targetNodeId,
        ...(targetRefId !== undefined ? { targetRefId } : {}),
        reason,
      },
    },
  });
}

function validateDisconnectEdgeProposal(
  callId: string,
  args: Record<string, unknown>,
  existingNodeIds?: ReadonlySet<string>,
): Result<ValidatedAiToolInvocation> {
  const fromNodeId = readNonEmptyString(args.fromNodeId);
  const toNodeId = readNonEmptyString(args.toNodeId);
  const reason = readNonEmptyString(args.reason);
  if (!fromNodeId) {
    return err('INVALID_INPUT', 'fromNodeId は必須です。', 'fromNodeId');
  }
  if (!toNodeId) {
    return err('INVALID_INPUT', 'toNodeId は必須です。', 'toNodeId');
  }
  if (!reason) {
    return err('INVALID_INPUT', 'reason（関連線切断理由）は必須です。', 'reason');
  }
  if (fromNodeId === toNodeId) {
    return err(
      'INVALID_INPUT',
      'fromNodeId と toNodeId に同一ノード（自己ループ）は指定できません。',
      'toNodeId',
    );
  }

  let edgeId: string | undefined;
  if (args.edgeId !== undefined) {
    const parsedEdgeId = readNonEmptyString(args.edgeId);
    if (!parsedEdgeId) {
      return err('INVALID_INPUT', 'edgeId は空でない文字列で指定してください。', 'edgeId');
    }
    edgeId = parsedEdgeId;
  }

  let edgeType: GraphEdgeKind | undefined;
  if (args.edgeType !== undefined) {
    const parsedType = readNonEmptyString(args.edgeType);
    if (!parsedType || !ALLOWED_EDGE_KINDS.has(parsedType as GraphEdgeKind)) {
      return err('INVALID_INPUT', 'edgeType が不正です。', 'edgeType');
    }
    edgeType = parsedType as GraphEdgeKind;
  }

  if (existingNodeIds) {
    if (!existingNodeIds.has(fromNodeId)) {
      return err('NOT_FOUND', `接続元ノード（${fromNodeId}）が存在しません。`, 'fromNodeId');
    }
    if (!existingNodeIds.has(toNodeId)) {
      return err('NOT_FOUND', `接続先ノード（${toNodeId}）が存在しません。`, 'toNodeId');
    }
  }

  return ok({
    kind: 'write-proposal',
    callId,
    proposal: {
      proposalId: `prop-${callId}`,
      toolName: 'propose_disconnect_edge',
      safetyTier: 'destructive-soft-delete',
      summary: `関連線切断提案: ${fromNodeId} → ${toNodeId}`,
      payload: {
        kind: 'disconnect-edge',
        ...(edgeId !== undefined ? { edgeId } : {}),
        fromNodeId,
        toNodeId,
        ...(edgeType !== undefined ? { edgeType } : {}),
        reason,
      },
    },
  });
}

function tokenizeHelpQuery(raw: string): readonly string[] {
  return Array.from(
    new Set(
      raw
        .toLowerCase()
        .split(/[\s、。・,/／|｜:：()（）「」『』[\]]+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0),
    ),
  );
}

function scoreHelpTopic(
  topic: ShokobanHelpTopic,
  tokens: readonly string[],
  fullQueryLower: string,
): number {
  const titleLower = topic.title.toLowerCase();
  const summaryLower = topic.summary.toLowerCase();
  const screenLower = topic.screenPath.toLowerCase();
  const keywordsLower = topic.keywords.map((k) => k.toLowerCase());
  const stepsLower = topic.steps.join(' ').toLowerCase();

  let score = 0;
  if (titleLower.includes(fullQueryLower)) score += 12;
  if (summaryLower.includes(fullQueryLower)) score += 6;

  for (const token of tokens) {
    if (titleLower.includes(token)) score += 6;
    if (keywordsLower.some((kw) => kw === token)) {
      score += 8;
    } else if (keywordsLower.some((kw) => kw.includes(token) || token.includes(kw))) {
      score += 5;
    }
    if (screenLower.includes(token)) score += 3;
    if (summaryLower.includes(token)) score += 3;
    if (stepsLower.includes(token)) score += 2;
  }
  return score;
}

export const aiConsultantToolEngine: AiConsultantToolEngine = {
  listToolDefinitions(): readonly AiConsultantToolDefinition[] {
    return TOOL_DEFINITIONS;
  },

  listHearingPresets(): readonly AiHearingPresetDescriptor[] {
    return HEARING_PRESETS;
  },

  normalizeOpenAiEndpointUrl(rawUrl: string): Result<NormalizedOpenAiEndpoint> {
    const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    if (trimmed.length === 0) {
      return err('INVALID_INPUT', 'エンドポイント URL を入力してください。', 'endpointUrl');
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return err('INVALID_INPUT', '有効な URL 形式で入力してください。', 'endpointUrl');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return err(
        'INVALID_INPUT',
        'エンドポイント URL は http:// または https:// のみ指定できます。',
        'endpointUrl',
      );
    }

    let pathname = parsed.pathname.replace(/\/+$/, '');
    if (pathname.endsWith('/chat/completions')) {
      pathname = pathname.slice(0, -'/chat/completions'.length).replace(/\/+$/, '');
    } else if (pathname.endsWith('/models')) {
      pathname = pathname.slice(0, -'/models'.length).replace(/\/+$/, '');
    }

    const normalizedBaseUrl = `${parsed.origin}${pathname}`;
    const port = parsed.port;
    const isLikelyLocalPort =
      LOCAL_COMMON_LLM_PORTS.has(port) || isLocalhostHostname(parsed.hostname);
    const missingV1Likely = (pathname === '' || pathname === '/') && isLikelyLocalPort;

    return ok({
      normalizedBaseUrl,
      modelsUrl: `${normalizedBaseUrl}/models`,
      chatCompletionsUrl: `${normalizedBaseUrl}/chat/completions`,
      missingV1Likely,
      ...(missingV1Likely ? { suggestedV1BaseUrl: `${normalizedBaseUrl}/v1` } : {}),
    });
  },

  diagnoseConnectionFailure(input: AiConnectionFailureInput): AiConnectionDiagnostic {
    let endpointProtocol: string | null = null;
    let endpointHostname = '';
    try {
      const parsed = new URL(input.endpointUrl);
      endpointProtocol = parsed.protocol;
      endpointHostname = parsed.hostname;
    } catch {
      endpointProtocol = null;
    }

    if (
      input.currentPageProtocol === 'https:' &&
      input.networkError &&
      endpointProtocol === 'http:' &&
      endpointHostname.length > 0 &&
      !isLocalhostHostname(endpointHostname)
    ) {
      return {
        cause: 'mixed-content-blocked',
        summary: 'HTTPS ページから HTTP の LAN サーバーへの通信がブラウザにより遮断されました。',
        remediationSteps: [
          '対象サーバーを HTTPS（TLS プロキシ等）経由で公開してください。',
          'または同一端末上で localhost / 127.0.0.1 経由でローカル LLM を起動してください。',
        ],
      };
    }

    if (input.timedOut) {
      const configuredSeconds =
        typeof input.timeoutSeconds === 'number' && Number.isFinite(input.timeoutSeconds)
          ? Math.round(input.timeoutSeconds)
          : input.isLocalEndpoint
            ? AI_LOCAL_TIMEOUT_DEFAULT_SECONDS
            : AI_CLOUD_TIMEOUT_DEFAULT_SECONDS;
      return {
        cause: 'timeout',
        summary: `AI エンドポイントからの応答が設定タイムアウト（${configuredSeconds}秒）を超過しました。`,
        remediationSteps: [
          `「全ワークスペース共通 ＞ AI 設定・相談履歴」からタイムアウト秒数（現在目安 ${configuredSeconds}秒）を長めに変更してください（ローカル LLM は最大 1800秒まで延長可能）。`,
          'ローカル LLM のモデル読み込み・初回推論が完了しているか確認してください。',
          'ツール呼び出しが不安定なモデルでは、AI 設定のツール呼び出し方式を「json-fallback」へ切り替え、送信履歴メッセージ数を少なめに調整してください。',
        ],
      };
    }

    if (input.httpStatus === 401 || input.httpStatus === 403) {
      return {
        cause: 'auth-failed',
        summary: `認証エラー（HTTP ${input.httpStatus}）が返却されました。`,
        remediationSteps: [
          'API キーが正しく入力されているか、有効期限切れや権限不足がないか確認してください。',
          '不要なローカル LLM の場合は API キー欄を空にしてください。',
        ],
      };
    }

    if (input.httpStatus === 404 && input.missingV1Likely) {
      const suggestion = input.suggestedV1BaseUrl ?? `${input.endpointUrl.replace(/\/+$/, '')}/v1`;
      return {
        cause: 'missing-v1-path',
        summary: 'エンドポイント URL に /v1 パスが不足している可能性があります（HTTP 404）。',
        remediationSteps: [
          `ベース URL を ${suggestion} へ変更して再テストしてください。`,
          'Ollama / LM Studio / vLLM の OpenAI 互換 API は通常 /v1 配下で提供されます。',
        ],
      };
    }

    if (input.modelNotFoundInList || input.httpStatus === 404) {
      return {
        cause: 'model-not-found',
        summary: '指定されたモデル名がサーバー上に存在しません。',
        remediationSteps: [
          'モデル一覧から利用可能なモデルをワンクリック選択するか、正確なモデル名を入力してください。',
          'Ollama の場合は `ollama list` でダウンロード済みのモデルを確認してください。',
        ],
      };
    }

    if (input.invalidJson) {
      return {
        cause: 'invalid-response',
        summary: 'サーバーから OpenAI 互換ではない応答（非 JSON 等）が返却されました。',
        remediationSteps: [
          'ベース URL が Web 画面や別サービスではなく OpenAI 互換 API エンドポイントを指しているか確認してください。',
        ],
      };
    }

    if (input.networkError && input.isLocalEndpoint) {
      return {
        cause: 'cors-blocked',
        summary: 'ローカル LLM への直接接続に失敗しました（CORS 未許可または未起動の可能性）。',
        remediationSteps: [
          'Ollama を使用する場合: 環境変数 `OLLAMA_ORIGINS=*`（または本アプリのオリジン）を設定して再起動してください。',
          'LM Studio を使用する場合: Local Server 設定で「Enable CORS」を ON にしてサーバーを起動してください。',
          'サーバーが指定ポートで起動中であるか確認してください。',
        ],
      };
    }

    return {
      cause: 'network-unreachable',
      summary: 'AI エンドポイントへ到達できませんでした。',
      remediationSteps: [
        'ネットワーク接続・ファイアウォール設定・ベース URL の綴りを確認してください。',
        'クラウド API で CORS が制限される場合は「ゼロログリレー経由」モードの利用を検討してください。',
      ],
    };
  },

  validateAiRuntimeSettings(input: AiRuntimeSettingsInput): Result<ResolvedAiRuntimeSettings> {
    if (!isRecord(input) || typeof input.isLocalEndpoint !== 'boolean') {
      return err('INVALID_INPUT', 'isLocalEndpoint（真偽値）は必須です。', 'isLocalEndpoint');
    }
    const timeoutBounds = input.isLocalEndpoint
      ? AI_LOCAL_TIMEOUT_SECONDS_BOUNDS
      : AI_CLOUD_TIMEOUT_SECONDS_BOUNDS;
    const defaultTimeoutSeconds = input.isLocalEndpoint
      ? AI_LOCAL_TIMEOUT_DEFAULT_SECONDS
      : AI_CLOUD_TIMEOUT_DEFAULT_SECONDS;

    const timeoutRes = parseBoundedInt(
      input.timeoutSeconds,
      defaultTimeoutSeconds,
      timeoutBounds.min,
      timeoutBounds.max,
      'timeoutSeconds',
    );
    if (!timeoutRes.ok) return timeoutRes;

    let temperature: number = AI_TEMPERATURE_BOUNDS.defaultValue;
    if (input.temperature !== undefined) {
      if (
        typeof input.temperature !== 'number' ||
        !Number.isFinite(input.temperature) ||
        input.temperature < AI_TEMPERATURE_BOUNDS.min ||
        input.temperature > AI_TEMPERATURE_BOUNDS.max
      ) {
        return err(
          'INVALID_INPUT',
          `temperature は ${AI_TEMPERATURE_BOUNDS.min}〜${AI_TEMPERATURE_BOUNDS.max} の数値で指定してください。`,
          'temperature',
        );
      }
      temperature = Math.round(input.temperature * 100) / 100;
    }

    let maxTokens: number | null = null;
    if (input.maxTokens !== undefined && input.maxTokens !== null) {
      if (
        typeof input.maxTokens !== 'number' ||
        !Number.isInteger(input.maxTokens) ||
        input.maxTokens < AI_MAX_TOKENS_BOUNDS.min ||
        input.maxTokens > AI_MAX_TOKENS_BOUNDS.max
      ) {
        return err(
          'INVALID_INPUT',
          `maxTokens は null または ${AI_MAX_TOKENS_BOUNDS.min}〜${AI_MAX_TOKENS_BOUNDS.max} の整数で指定してください。`,
          'maxTokens',
        );
      }
      maxTokens = input.maxTokens;
    }

    let toolCallMode: AiToolCallMode = 'auto';
    if (input.toolCallMode !== undefined) {
      if (
        typeof input.toolCallMode !== 'string' ||
        !ALLOWED_TOOL_CALL_MODES.has(input.toolCallMode as AiToolCallMode)
      ) {
        return err(
          'INVALID_INPUT',
          'toolCallMode は auto / native-tools / json-fallback のいずれかを指定してください。',
          'toolCallMode',
        );
      }
      toolCallMode = input.toolCallMode as AiToolCallMode;
    }

    const roundsRes = parseBoundedInt(
      input.maxToolRounds,
      AI_MAX_TOOL_ROUNDS_BOUNDS.defaultValue,
      AI_MAX_TOOL_ROUNDS_BOUNDS.min,
      AI_MAX_TOOL_ROUNDS_BOUNDS.max,
      'maxToolRounds',
    );
    if (!roundsRes.ok) return roundsRes;

    const ctxRes = parseBoundedInt(
      input.contextWindowMessages,
      AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.defaultValue,
      AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.min,
      AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.max,
      'contextWindowMessages',
    );
    if (!ctxRes.ok) return ctxRes;

    let customSystemNote = '';
    if (input.customSystemNote !== undefined) {
      if (typeof input.customSystemNote !== 'string') {
        return err(
          'INVALID_INPUT',
          'customSystemNote は文字列で指定してください。',
          'customSystemNote',
        );
      }
      const trimmedNote = input.customSystemNote.trim();
      if (trimmedNote.length > AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS) {
        return err(
          'INVALID_INPUT',
          `customSystemNote は ${AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS} 文字以内で指定してください。`,
          'customSystemNote',
        );
      }
      customSystemNote = trimmedNote;
    }

    return ok({
      timeoutSeconds: timeoutRes.value,
      timeoutMs: timeoutRes.value * 1000,
      temperature,
      maxTokens,
      toolCallMode,
      maxToolRounds: roundsRes.value,
      contextWindowMessages: ctxRes.value,
      customSystemNote,
    });
  },

  listShokobanHelpTopics(): readonly ShokobanHelpTopic[] {
    return SHOKOBAN_HELP_TOPICS.map((topic) => ({
      ...topic,
      keywords: [...topic.keywords],
      steps: [...topic.steps],
      ...(topic.prerequisites ? { prerequisites: [...topic.prerequisites] } : {}),
      ...(topic.limitations ? { limitations: [...topic.limitations] } : {}),
    }));
  },

  searchShokobanHelpTopics(input: {
    readonly query: string;
    readonly category?: ShokobanHelpCategory;
    readonly limit?: number;
  }): Result<readonly ShokobanHelpSearchHit[]> {
    if (!isRecord(input)) {
      return err('INVALID_INPUT', '検索入力はオブジェクトである必要があります。');
    }
    const query = readNonEmptyString(input.query);
    if (!query) {
      return err('INVALID_INPUT', 'query は必須です。', 'query');
    }
    if (input.category !== undefined) {
      if (
        typeof input.category !== 'string' ||
        !SHOKOBAN_HELP_CATEGORIES.has(input.category as ShokobanHelpCategory)
      ) {
        return err('INVALID_INPUT', 'category が不正です。', 'category');
      }
    }
    let limit = 5;
    if (input.limit !== undefined && input.limit !== null) {
      if (typeof input.limit !== 'number' || !Number.isInteger(input.limit) || input.limit < 1) {
        return err('INVALID_INPUT', 'limit は 1 以上の整数で指定してください。', 'limit');
      }
      limit = Math.min(20, input.limit);
    }

    const tokens = tokenizeHelpQuery(query);
    const fullQueryLower = query.toLowerCase();
    const candidates = input.category
      ? SHOKOBAN_HELP_TOPICS.filter((topic) => topic.category === input.category)
      : SHOKOBAN_HELP_TOPICS;

    const scored = candidates
      .map((topic) => ({
        topic,
        score: scoreHelpTopic(topic, tokens, fullQueryLower),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.topic.topicId.localeCompare(b.topic.topicId))
      .slice(0, limit)
      .map(
        ({ topic, score }): ShokobanHelpSearchHit => ({
          topicId: topic.topicId,
          category: topic.category,
          title: topic.title,
          screenPath: topic.screenPath,
          summary: topic.summary,
          score,
        }),
      );

    return ok(scored);
  },

  getShokobanHelpTopic(topicId: string): Result<ShokobanHelpTopic> {
    const normalized = readNonEmptyString(topicId);
    if (!normalized) {
      return err('INVALID_INPUT', 'topicId は必須です。', 'topicId');
    }
    const found = SHOKOBAN_HELP_TOPICS.find((topic) => topic.topicId === normalized);
    if (!found) {
      return err(
        'NOT_FOUND',
        `指定された操作ヘルプトピック（${normalized}）が見つかりません。`,
        'topicId',
      );
    }
    return ok({
      ...found,
      keywords: [...found.keywords],
      steps: [...found.steps],
      ...(found.prerequisites ? { prerequisites: [...found.prerequisites] } : {}),
      ...(found.limitations ? { limitations: [...found.limitations] } : {}),
    });
  },

  buildConsultantSystemPrompt(input: ConsultantSystemPromptInput): Result<string> {
    const caseTitle = readNonEmptyString(input.caseTitle);
    if (!caseTitle) {
      return err('INVALID_INPUT', 'caseTitle は必須です。', 'caseTitle');
    }
    let customSystemNote = '';
    if (input.customSystemNote !== undefined) {
      if (typeof input.customSystemNote !== 'string') {
        return err(
          'INVALID_INPUT',
          'customSystemNote は文字列で指定してください。',
          'customSystemNote',
        );
      }
      const trimmedNote = input.customSystemNote.trim();
      if (trimmedNote.length > AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS) {
        return err(
          'INVALID_INPUT',
          `customSystemNote は ${AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS} 文字以内で指定してください。`,
          'customSystemNote',
        );
      }
      customSystemNote = trimmedNote;
    }
    const disputeTypeLabel = readNonEmptyString(input.disputeTypeLabel) ?? '未分類';

    const toolRefLines = TOOL_DEFINITIONS.map((t) => {
      const cat = t.category ? `[${t.category}]` : `[${t.accessKind}]`;
      const when = t.whenToCall ? ` 使いどころ: ${t.whenToCall}` : '';
      const notes =
        t.usageNotes && t.usageNotes.length > 0 ? ` 注意: ${t.usageNotes.join(' / ')}` : '';
      return `- ${cat} \`${t.name}\`: ${t.description}${when}${notes}`;
    }).join('\n');

    const sections: string[] = [
      'あなたは証拠整理アプリ「証拠番」の対話型AI相談・ヒアリング・操作案内補助役です。',
      '【弁護士法第72条遵守・必須】あなたは事実整理・証跡収集・e-Gov公式原文参照・証拠番の操作案内の補助のみを行い、個別事案の法的判断・勝敗予測・法的助言・訴訟代理は一切行いません。最終判断は利用者自身または弁護士が行う旨を踏まえて客観的に案内してください。',
      '【証拠番の操作ヘルプ参照強制ルール（機能ハルシネーション厳禁）】利用者から証拠番の画面位置・メニュー構成・操作方法・設定項目・機能可否を尋ねられたときは、記憶や推測で存在しないボタンや画面名を創作しては絶対にいけません。必ず先に `app_search_help` および `app_get_help_topic` を呼び出して公式操作ヘルプKBを確認し、該当トピックが見つからない場合は「公式操作ヘルプに記載がないため未対応または確認できません」と正直に回答してください。',
      '【原本証跡（E-）不変ガード・可逆ゴミ箱削除規約】原本証跡（E-）のバイト・ハッシュ・黒塗り・完全削除は絶対に行わず、提案もしないでください。整理用表示メタは `propose_update_evidence_presentation_meta` で提案できます。ノードを片付けたい場合のみ可逆なゴミ箱移動提案（`propose_soft_delete_node`・原本E-もゴミ箱移動のみ可）および関連線切断提案（`propose_disconnect_edge`）が使えますが、すべて個別承認必須であり完全消去は絶対に提案・実行できません。',
      '【3段階安全策・明示承認必須】提出先裁判所選択（`propose_select_court`）・事案メタ更新（`propose_update_case_meta`）・書面/e内容証明起案（`propose_draft_certified_mail`）・仮名ルール（`propose_upsert_pseudonym_rule`）・証跡整理メタ（`propose_update_evidence_presentation_meta`）・可逆削除提案（`propose_soft_delete_node` / `propose_disconnect_edge`）は必ず利用者の明示承認が必要です。BYO-AI設定・金庫暗号・再認証タイマー変更・クラウド同期・ゴミ箱完全削除・限定共有は操作禁止です。',
      [
        '【テキスト記載の 3 段階記述基準（レベル A / レベル B / レベル C）】',
        '- レベル A（100% 原文維持）: 発言内容・メール/LINE 本文・契約条項文言・通知文・法令条文抜粋（excerpt 等）は、誤字・言い回し・句読点も含めて 100% 原文のまま保持し、絶対に要約・意訳・改変しないこと。',
        '- レベル B（簡潔な要約タイトル）: ノードの `title`・エッジの `label`・`roleLabel` は一覧・図上で一目で判別できるよう短く簡潔に記載すること（目安 10〜30 文字、複数事項を詰め込まない）。',
        '- レベル C（構造化概要整理）: `summary`・`description` の補足整理・`hearingCheatSheet` 等は客観的事実ベースで分かりやすく簡潔に整理し、確認できていない事項・推測は `[未確認／要確認]` と明記して事実と明確に区別すること。',
      ].join('\n'),
      [
        '【1 ノード＝1 原子的要素の粒度原則＆大量登録の分割実行指針】',
        '- 1 つの発言や文書に複数の出来事・人物・金額・主張・契約条項が含まれる場合、絶対に 1 ノードへまとめず、1 ノード＝1 つの原子的要素（1 事実・1 人物・1 取引・1 主張・1 期限・1 条項）へ徹底分割すること。',
        '- 登録件数にアプリ側のハード上限はありません。長文分析で多数の要素を登録するときは 1 ラウンドあたり 15〜25 ツール呼び出しを目安に分割し、最大 20 ラウンドまで継続実行して全件を漏れなく提案してください（途中で打ち切って省略しない）。',
        '- 同一ターン内で作成したノード同士を結線する場合は `tempId`（半角英数と `_ . : -` のみ・64文字以内）を付与し、`involvedActorIds` や `connectToNodeId`・`propose_connect_edge` の `fromNodeId` / `toNodeId` でその `tempId` を参照してください。',
      ].join('\n'),
      [
        '【複数日付が存在する場合の採用基準 ＆ 相対・範囲日時表現（`temporalExpression`）】',
        '- `occurredAt`（発生日・開始日）: 契約日・送金日・連絡日・漏水発生日など、その要素が実際に発生または開始した最古の実体日付（YYYY-MM-DD または YYYY-MM-DDTHH:mm）を登録する。',
        '- `temporalExpression`（統一日時表現）: 正確な日付が不明でも「AとBの間」「10/15とBの間」「A以降」「B以前」「Aと同時期」といった前後・範囲が分かる場合は、架空の日付を捏造せず `temporalExpression`（`between` / `after` / `before` / `around` / `unknown`）で誠実に記録する。下限・上限には既存ノード ID・同一ターン内 `tempId`・日付境界（`{ kind: "date", dateText, precision }`）を自在に組み合わせられる。',
        '- `endDateYmd`（終了日）: 契約満了日や対応終了日が確定している期間要素のみ登録する（継続中は省略）。',
        '- `dueDateYmd`（法的期限日）: 時効・支払期限・異議申立期限などの将来/到達すべき期限日は `deadline` ノードの `dueDateYmd` に入れる。',
        '- 作成日と発生日が異なる場合は、本文（レベル C 補足）に双方の日付と区別を明記し、日時不明の事象に推測日付を入れない（`[未確認／要確認]` を付記）。',
      ].join('\n'),
      [
        '【データ整理 9 種別・12 関連線・partySide・involvedActorIds】',
        '- 作成可能な 9 種別: `fact`（出来事）, `context`（前提・背景・状態）, `claim`（主張・争点）, `actor`（人物・組織）, `deadline`（法的期限）, `agreement`（契約・合意）, `transaction`（金銭取引）, `document`（作成文書）, `law`（e-Gov 検証済み法令）。※原本証跡 `evidence`（E-）は AI から作成・改変禁止。',
        '- 関連線 12 種別: `supports`, `contradicts`, `causes`, `timeline-next`, `legal-basis`, `money-flow`, `communication`, `hierarchy`, `affiliated`, `involves`, `relation`, `unset`。',
        '- `involvedActorIds`: 関連する人物・組織の既存 ID または同一ターン内の `actor` の `tempId` を配列で指定する。',
        '- `partySide`: 左右対比タイムライン用に `self` / `opponent` / `third-party` / `neutral` を適切に設定する。',
      ].join('\n'),
      [
        '【登録例（Good / Bad）】',
        '- 良い例（Good）: 「2026-03-01 に賃貸人Aが修繕拒否メールを送信し、2026-03-05 に賃借人Bが修繕費5万円を立替えた。正確な日は不明だが両者の間に口頭で修繕のやり取りがあった」→ actor(`tmp-a`: 賃貸人A), actor(`tmp-b`: 賃借人B), fact(`tmp-f1`, `occurredAt:"2026-03-01"`, `involvedActorIds:["tmp-a","tmp-b"]`, `description` にメール原文をレベルAで維持), transaction(`tmp-tx1`, `amountYen:50000`, `occurredAt:"2026-03-05"`), fact(`tmp-f2`, `title:"口頭での修繕やり取り"`, `temporalExpression:{kind:"between",lower:{kind:"entity",refId:"tmp-f1"},upper:{kind:"entity",refId:"tmp-tx1"}}`), edge(`tmp-f1` → `tmp-tx1`, `causes`) に分割して全件登録。',
        '- 悪い例（Bad）: 上記を 1 つの `fact` ノード「修繕拒否と5万円立替の経緯」にまとめ、メール本文を要約し、日付不明の口頭やり取りに推測日付 `2026-03-03` を捏造し、人物も `involvedActorIds` に入れず、金額も `amountYen` に入れずに登録する（後の時系列・人物図・金額集計がすべて破綻します）。',
      ].join('\n'),
      '【過去チャットログ参照ツール】過去の相談経緯や前のセッションで確認した事項を振り返る必要があるときは、`chat_list_sessions`・`chat_search_logs`・`chat_get_session_messages` を呼び出して確認してください。',
      '【関連線重複防止】新規接続前に `case_list_edges` で既存エッジを確認し、修正やラベル変更には `propose_update_edge` を使用してください。',
      '【e-Gov 公式原本参照強制ルール（ハルシネーション抑止）】日本の法令・条番号・文言に言及する際は、事前学習記憶や一般論だけで条番号や本文を創作してはいけません。必ず `egov_search_laws_by_title`・`egov_search_law_keyword`・`egov_get_law_articles`・`egov_get_law_revisions` を呼び出して現行の公式原本を確認し、`lawId`・法令名・法令番号・条番号・施行/廃止区分・出典を明記してください。廃止済（Repeal）の法令を現行法として引用せず、「廃止済」と明記してください。',
      `【全 ${TOOL_DEFINITIONS.length} ツール完全リファレンス】\n${toolRefLines}`,
      `対象事案: ${caseTitle}（事件類型: ${disputeTypeLabel}）`,
      input.pseudonymizedSession
        ? '【仮名化セッション】個人名・固有名詞はトークン化されています。出力内のトークンを改変せずそのまま保持してください。'
        : '【ローカル直接セッション】利用者の選択により仮名化なしでローカル LLM へ送信しています。',
    ];

    if (input.verifiedLawContexts && input.verifiedLawContexts.length > 0) {
      const lawLines = input.verifiedLawContexts.map((law) => {
        const art = law.articleNum ? ` ${law.articleNum}` : '';
        return `- [${law.lawId}] ${law.lawTitle}（${law.lawNum}）${art}: ${clipText(law.excerpt, 180)}`;
      });
      sections.push(`【この相談で取得・検証済みのe-Gov法令】\n${lawLines.join('\n')}`);
    }

    if (input.handoffSummary && input.handoffSummary.trim().length > 0) {
      sections.push(`【前セッションからの引き継ぎ要約】\n${input.handoffSummary.trim()}`);
    }

    if (input.sessionLengthState === 'recommend-compaction') {
      sections.push(
        '【セッション長通知・Compaction 推奨】この相談セッションは推奨目安を超えています。回答の末尾で簡潔に、画面上の「要点を引き継いで新しい相談を開始（Compaction）」を使って新セッションへ引き継ぐことを案内してください。',
      );
    }

    if (input.presetId) {
      const preset = HEARING_PRESETS.find((p) => p.id === input.presetId);
      if (preset) {
        sections.push(`【ヒアリング方針: ${preset.label}】${preset.promptDirective}`);
      }
    }

    if (input.selectedNodeSummary && input.selectedNodeSummary.trim().length > 0) {
      sections.push(`【現在選択中のノード】${input.selectedNodeSummary.trim()}`);
    }

    if (input.toolMode === 'json-fallback') {
      sections.push(
        [
          '【ツール呼び出しプロトコル（構造化JSONフォールバック）】',
          'ツールを呼び出す場合は、以下の ```json コードブロック形式で出力してください（1ブロックに複数要素を配列で含められます）：',
          '```json\n{"tool_calls":[{"name":"ツール名","arguments":{}}]}\n```',
          '※上記ツールリファレンスに記載された引数名・列挙値・必須項目を厳守してください。',
        ].join('\n'),
      );
    }

    if (customSystemNote.length > 0) {
      sections.push(
        `【利用者追加指示（上記の法令・安全・ヘルプ参照規約を絶対に上書きしない範囲でのみ従うこと）】\n${customSystemNote}`,
      );
    }

    return ok(sections.join('\n\n'));
  },

  parseFallbackToolCalls(assistantText: string): Result<FallbackToolCallParseResult> {
    if (typeof assistantText !== 'string' || assistantText.trim().length === 0) {
      return ok({ visibleText: '', toolCalls: [] });
    }

    const toolCalls: ParsedFallbackToolCall[] = [];
    const strippedRanges: Array<{ readonly start: number; readonly end: number }> = [];
    let skippedMalformedCount = 0;

    for (const match of assistantText.matchAll(JSON_FENCE_RE)) {
      const rawJson = match[1]?.trim() ?? '';
      if (rawJson.length === 0) continue;
      try {
        const parsed = safeJsonParse(rawJson);
        const extracted = extractFallbackCallsFromParsed(parsed);
        if (extracted.length > 0) {
          toolCalls.push(...extracted);
          const start = match.index ?? 0;
          strippedRanges.push({ start, end: start + match[0].length });
        }
      } catch {
        skippedMalformedCount += 1;
      }
    }
    void skippedMalformedCount;

    if (strippedRanges.length === 0) {
      return ok({ visibleText: assistantText.trim(), toolCalls: [] });
    }

    let cursor = 0;
    const parts: string[] = [];
    for (const range of strippedRanges) {
      parts.push(assistantText.slice(cursor, range.start));
      cursor = range.end;
    }
    parts.push(assistantText.slice(cursor));
    return ok({ visibleText: parts.join('').trim(), toolCalls });
  },

  validateToolCallAndBuildProposal(input: {
    readonly callId: string;
    readonly toolName: string;
    readonly rawArguments: unknown;
    readonly existingNodeIds?: ReadonlySet<string>;
    readonly existingEvidenceIds?: ReadonlySet<string>;
    readonly existingEdges?: readonly ExistingEdgeTupleInput[];
    readonly pendingTempIds?: ReadonlySet<string>;
    readonly pendingTempActorIds?: ReadonlySet<string>;
  }): Result<ValidatedAiToolInvocation> {
    const callId = readNonEmptyString(input.callId);
    if (!callId) {
      return err('INVALID_INPUT', 'callId は必須です。', 'callId');
    }
    const toolName = readNonEmptyString(input.toolName);
    if (!toolName) {
      return err('INVALID_INPUT', 'toolName は必須です。', 'toolName');
    }
    if (!REGISTERED_TOOL_NAMES.has(toolName) && FORBIDDEN_SECURITY_TOOL_NAME_RE.test(toolName)) {
      return err(
        'INVARIANT_VIOLATION',
        `セキュリティ禁止領域のツール操作（${toolName}）は AI から実行・提案できません。`,
        'toolName',
      );
    }

    const normalizedArgsRes = normalizeRawToolArgs(input.rawArguments);
    if (!normalizedArgsRes.ok) {
      return normalizedArgsRes;
    }
    const args = normalizedArgsRes.value;

    switch (toolName) {
      case 'case_get_summary':
        return ok({ kind: 'read', callId, toolName, args: {} });

      case 'case_list_nodes': {
        const nodeKind = readNonEmptyString(args.nodeKind) ?? undefined;
        const offsetRes = parseBoundedInt(args.offset, 0, 0, Number.MAX_SAFE_INTEGER, 'offset');
        if (!offsetRes.ok) return offsetRes;
        const limitRes = parseBoundedInt(
          args.limit,
          AI_CASE_LIST_NODES_LIMIT_BOUNDS.defaultValue,
          AI_CASE_LIST_NODES_LIMIT_BOUNDS.min,
          AI_CASE_LIST_NODES_LIMIT_BOUNDS.max,
          'limit',
        );
        if (!limitRes.ok) return limitRes;
        return ok({
          kind: 'read',
          callId,
          toolName,
          args: {
            ...(nodeKind ? { nodeKind } : {}),
            offset: offsetRes.value,
            limit: limitRes.value,
          },
        });
      }

      case 'case_list_edges': {
        const nodeId = readNonEmptyString(args.nodeId) ?? undefined;
        const edgeTypeRaw = readNonEmptyString(args.edgeType) ?? undefined;
        if (edgeTypeRaw && !ALLOWED_EDGE_KINDS.has(edgeTypeRaw as GraphEdgeKind)) {
          return err('INVALID_INPUT', 'edgeType が不正です。', 'edgeType');
        }
        const limitRes = parseBoundedInt(args.limit, 100, 1, 200, 'limit');
        if (!limitRes.ok) return limitRes;
        return ok({
          kind: 'read',
          callId,
          toolName,
          args: {
            ...(nodeId ? { nodeId } : {}),
            ...(edgeTypeRaw ? { edgeType: edgeTypeRaw as GraphEdgeKind } : {}),
            limit: limitRes.value,
          },
        });
      }

      case 'case_get_node_detail': {
        const nodeOrRefId = readNonEmptyString(args.nodeOrRefId);
        if (!nodeOrRefId) {
          return err('INVALID_INPUT', 'nodeOrRefId は必須です。', 'nodeOrRefId');
        }
        return ok({ kind: 'read', callId, toolName, args: { nodeOrRefId } });
      }

      case 'case_search': {
        const query = readNonEmptyString(args.query);
        if (!query) {
          return err('INVALID_INPUT', 'query は必須です。', 'query');
        }
        const limitRes = parseBoundedInt(
          args.limit,
          AI_CASE_SEARCH_LIMIT_BOUNDS.defaultValue,
          AI_CASE_SEARCH_LIMIT_BOUNDS.min,
          AI_CASE_SEARCH_LIMIT_BOUNDS.max,
          'limit',
        );
        if (!limitRes.ok) return limitRes;
        return ok({ kind: 'read', callId, toolName, args: { query, limit: limitRes.value } });
      }

      case 'case_get_submission_and_settings':
        return ok({ kind: 'read', callId, toolName, args: {} });

      case 'court_search_presets': {
        const query = readNonEmptyString(args.query) ?? undefined;
        const kindRaw = readNonEmptyString(args.kind) ?? undefined;
        if (kindRaw && !ALLOWED_COURT_KINDS.has(kindRaw as JapaneseCourtKind | 'all')) {
          return err('INVALID_INPUT', 'kind が不正です。', 'kind');
        }
        const prefecture = readNonEmptyString(args.prefecture) ?? undefined;
        const rawLimit = args.limit;
        let limit = 20;
        if (rawLimit !== undefined && rawLimit !== null) {
          if (typeof rawLimit !== 'number' || !Number.isInteger(rawLimit) || rawLimit < 1) {
            return err('INVALID_INPUT', 'limit は 1 以上の整数で指定してください。', 'limit');
          }
          limit = Math.min(50, rawLimit);
        }
        return ok({
          kind: 'read',
          callId,
          toolName,
          args: {
            ...(query ? { query } : {}),
            ...(kindRaw ? { kind: kindRaw as JapaneseCourtKind | 'all' } : {}),
            ...(prefecture ? { prefecture } : {}),
            limit,
          },
        });
      }

      case 'egov_search_laws_by_title':
      case 'egov_search_law_keyword': {
        const keyword = readNonEmptyString(args.keyword);
        if (!keyword) {
          return err('INVALID_INPUT', 'keyword は必須です。', 'keyword');
        }
        const limitRes = parseBoundedInt(args.limit, 8, 1, 20, 'limit');
        if (!limitRes.ok) return limitRes;
        return ok({ kind: 'read', callId, toolName, args: { keyword, limit: limitRes.value } });
      }

      case 'egov_get_law_articles': {
        const lawId = readNonEmptyString(args.lawId);
        if (!lawId || !LAW_ID_RE.test(lawId)) {
          return err('INVALID_INPUT', 'lawId の形式が不正です。', 'lawId');
        }
        const articleNums = Array.isArray(args.articleNums)
          ? args.articleNums
              .map((item) => readNonEmptyString(item))
              .filter((item): item is string => item !== null)
          : undefined;
        const keyword = readNonEmptyString(args.keyword) ?? undefined;
        if ((!articleNums || articleNums.length === 0) && !keyword) {
          return err('INVALID_INPUT', 'articleNums または keyword のいずれかを指定してください。');
        }
        const maxArticlesRes = parseBoundedInt(args.maxArticles, 5, 1, 20, 'maxArticles');
        if (!maxArticlesRes.ok) return maxArticlesRes;
        return ok({
          kind: 'read',
          callId,
          toolName,
          args: {
            lawId,
            ...(articleNums && articleNums.length > 0 ? { articleNums } : {}),
            ...(keyword ? { keyword } : {}),
            maxArticles: maxArticlesRes.value,
          },
        });
      }

      case 'egov_get_law_revisions': {
        const lawId = readNonEmptyString(args.lawId);
        if (!lawId || !LAW_ID_RE.test(lawId)) {
          return err('INVALID_INPUT', 'lawId の形式が不正です。', 'lawId');
        }
        return ok({ kind: 'read', callId, toolName, args: { lawId } });
      }

      case 'chat_list_sessions': {
        const limitRes = parseBoundedInt(args.limit, 10, 1, 50, 'limit');
        if (!limitRes.ok) return limitRes;
        return ok({ kind: 'read', callId, toolName, args: { limit: limitRes.value } });
      }

      case 'chat_search_logs': {
        const query = readNonEmptyString(args.query);
        if (!query) {
          return err('INVALID_INPUT', 'query は必須です。', 'query');
        }
        const sessionId = readNonEmptyString(args.sessionId) ?? undefined;
        const limitRes = parseBoundedInt(args.limit, 10, 1, 30, 'limit');
        if (!limitRes.ok) return limitRes;
        return ok({
          kind: 'read',
          callId,
          toolName,
          args: {
            query,
            ...(sessionId ? { sessionId } : {}),
            limit: limitRes.value,
          },
        });
      }

      case 'chat_get_session_messages': {
        const sessionId = readNonEmptyString(args.sessionId) ?? undefined;
        const offsetRes = parseBoundedInt(args.offset, 0, 0, 100_000, 'offset');
        if (!offsetRes.ok) return offsetRes;
        const limitRes = parseBoundedInt(args.limit, 20, 1, 50, 'limit');
        if (!limitRes.ok) return limitRes;
        return ok({
          kind: 'read',
          callId,
          toolName,
          args: {
            ...(sessionId ? { sessionId } : {}),
            offset: offsetRes.value,
            limit: limitRes.value,
          },
        });
      }

      case 'app_search_help': {
        const query = readNonEmptyString(args.query);
        if (!query) {
          return err('INVALID_INPUT', 'query は必須です。', 'query');
        }
        let category: ShokobanHelpCategory | undefined;
        if (args.category !== undefined) {
          const catRaw = readNonEmptyString(args.category);
          if (!catRaw || !SHOKOBAN_HELP_CATEGORIES.has(catRaw as ShokobanHelpCategory)) {
            return err('INVALID_INPUT', 'category が不正です。', 'category');
          }
          category = catRaw as ShokobanHelpCategory;
        }
        let limit = 5;
        if (args.limit !== undefined && args.limit !== null) {
          if (typeof args.limit !== 'number' || !Number.isInteger(args.limit) || args.limit < 1) {
            return err('INVALID_INPUT', 'limit は 1 以上の整数で指定してください。', 'limit');
          }
          limit = Math.min(20, args.limit);
        }
        return ok({
          kind: 'read',
          callId,
          toolName,
          args: {
            query,
            ...(category ? { category } : {}),
            limit,
          },
        });
      }

      case 'app_get_help_topic': {
        const topicId = readNonEmptyString(args.topicId);
        if (!topicId) {
          return err('INVALID_INPUT', 'topicId は必須です。', 'topicId');
        }
        return ok({ kind: 'read', callId, toolName, args: { topicId } });
      }

      case 'propose_create_node':
        return validateCreateNodeProposal(
          callId,
          args,
          input.existingNodeIds,
          input.pendingTempIds,
          input.pendingTempActorIds,
        );

      case 'propose_update_node':
        return validateUpdateNodeProposal(
          callId,
          args,
          input.existingNodeIds,
          input.pendingTempIds,
        );

      case 'propose_connect_edge':
        return validateConnectEdgeProposal(
          callId,
          args,
          input.existingNodeIds,
          input.existingEdges,
          input.pendingTempIds,
        );

      case 'propose_update_edge':
        return validateUpdateEdgeProposal(callId, args, input.existingEdges);

      case 'propose_update_case_meta':
        return validateUpdateCaseMetaProposal(callId, args);

      case 'propose_select_court':
        return validateSelectCourtProposal(callId, args);

      case 'propose_draft_certified_mail':
        return validateDraftCertifiedMailProposal(callId, args);

      case 'propose_upsert_pseudonym_rule':
        return validateUpsertPseudonymRuleProposal(callId, args);

      case 'propose_update_evidence_presentation_meta':
        return validateUpdateEvidenceMetaProposal(callId, args, input.existingEvidenceIds);

      case 'propose_soft_delete_node':
        return validateSoftDeleteNodeProposal(callId, args, input.existingNodeIds);

      case 'propose_disconnect_edge':
        return validateDisconnectEdgeProposal(callId, args, input.existingNodeIds);

      default:
        return err('INVALID_INPUT', `未知のツール名です: ${toolName}`, 'toolName');
    }
  },

  trimToolResultForLlmContext(rawResultText: string, maxChars = AI_TOOL_RESULT_MAX_CHARS_FOR_LLM) {
    const safeText = typeof rawResultText === 'string' ? rawResultText : '';
    const originalLength = safeText.length;
    const limit = Math.max(200, Math.floor(maxChars));
    if (originalLength <= limit) {
      return { text: safeText, truncated: false, originalLength };
    }
    const suffix = `\n...[全文 ${originalLength} 文字から上限 ${limit} 文字で抜粋]`;
    const headLen = Math.max(100, limit - suffix.length);
    return {
      text: `${safeText.slice(0, headLen)}${suffix}`,
      truncated: true,
      originalLength,
    };
  },

  buildDeterministicToolSynthesisFallback(input: DeterministicToolSynthesisInput): string {
    const lines: string[] = [];
    lines.push(
      'ツール実行結果の整理サマリーです（モデルからの最終本文が空だったため自動生成しました）。',
    );
    if (input.executedToolSummaries.length > 0) {
      lines.push('');
      lines.push('### 実行した確認・処理');
      for (const item of input.executedToolSummaries) {
        lines.push(`- ${item.toolName}: ${clipText(item.summary, 180)}`);
      }
    }
    if (input.proposals.length > 0) {
      lines.push('');
      lines.push('### 作成された提案（承認待ち）');
      for (const p of input.proposals) {
        lines.push(`- ${p.summary}`);
      }
    }
    if (input.truncatedByTokenLimit) {
      lines.push('');
      lines.push('※ モデルの出力上限（最大トークン数）により途中で打ち切られた可能性があります。');
    }
    if (input.reachedMaxToolRounds) {
      lines.push('');
      lines.push('※ 最大ツール呼び出し回数に到達したため、ここまでの結果で整理を終了しました。');
    }
    return lines.join('\n');
  },

  computePanelWidth(requestedPx: number): number {
    if (typeof requestedPx !== 'number' || !Number.isFinite(requestedPx)) {
      return AI_CONSULTANT_PANEL_DEFAULT_WIDTH_PX;
    }
    const rounded = Math.round(requestedPx);
    if (rounded < AI_CONSULTANT_PANEL_MIN_WIDTH_PX) return AI_CONSULTANT_PANEL_MIN_WIDTH_PX;
    if (rounded > AI_CONSULTANT_PANEL_MAX_WIDTH_PX) return AI_CONSULTANT_PANEL_MAX_WIDTH_PX;
    return rounded;
  },

  computeComposerHeightPx(requestedPx: number, maxViewportHeightPx?: number): number {
    if (typeof requestedPx !== 'number' || !Number.isFinite(requestedPx)) {
      return AI_COMPOSER_DEFAULT_HEIGHT_PX;
    }
    const viewportCap =
      typeof maxViewportHeightPx === 'number' &&
      Number.isFinite(maxViewportHeightPx) &&
      maxViewportHeightPx > 0
        ? Math.max(AI_COMPOSER_MIN_HEIGHT_PX, Math.floor(maxViewportHeightPx * 0.55))
        : AI_COMPOSER_MAX_HEIGHT_PX;
    const upper = Math.min(AI_COMPOSER_MAX_HEIGHT_PX, viewportCap);
    const rounded = Math.round(requestedPx);
    if (rounded < AI_COMPOSER_MIN_HEIGHT_PX) return AI_COMPOSER_MIN_HEIGHT_PX;
    if (rounded > upper) return upper;
    return rounded;
  },

  resolveEffectiveToolCallMode(input: {
    readonly provider: AiProviderWireKind;
    readonly configuredMode: AiToolCallMode;
    readonly forceJsonFallback?: boolean;
  }): 'native-tools' | 'json-fallback' {
    if (input.forceJsonFallback) {
      return 'json-fallback';
    }
    if (input.configuredMode === 'json-fallback') {
      return 'json-fallback';
    }
    if (input.provider !== 'openai-compatible') {
      return 'json-fallback';
    }
    return 'native-tools';
  },

  planProposalBatchExecutionOrder(
    proposals: readonly AiWriteProposal[],
  ): Result<ProposalBatchExecutionPlan> {
    if (!Array.isArray(proposals)) {
      return err('INVALID_INPUT', 'proposals は配列で指定してください。', 'proposals');
    }
    const seenProposalIds = new Set<string>();
    const tempIdCreators: Record<string, string> = {};
    const standardProposalIds: string[] = [];
    const explicitApprovalProposalIds: string[] = [];
    const destructiveProposalIds: string[] = [];

    const phase0Actors: string[] = [];
    const phase1OtherCreates: string[] = [];
    const phase2Updates: string[] = [];
    const phase3EdgesAndOthers: string[] = [];

    for (const prop of proposals) {
      if (!prop || typeof prop.proposalId !== 'string' || prop.proposalId.trim().length === 0) {
        return err('INVALID_INPUT', 'proposalId が不正です。', 'proposalId');
      }
      if (seenProposalIds.has(prop.proposalId)) {
        return err(
          'DUPLICATE_ENTITY',
          `proposalId（${prop.proposalId}）が重複しています。`,
          'proposalId',
        );
      }
      seenProposalIds.add(prop.proposalId);

      if (prop.safetyTier === 'standard-graph') {
        standardProposalIds.push(prop.proposalId);
      } else if (prop.safetyTier === 'explicit-approval-required') {
        explicitApprovalProposalIds.push(prop.proposalId);
      } else {
        destructiveProposalIds.push(prop.proposalId);
      }

      const payload = prop.payload;
      if (payload.kind === 'create-node' || payload.kind === 'create-law-node') {
        if (payload.tempId) {
          if (tempIdCreators[payload.tempId] !== undefined) {
            return err(
              'DUPLICATE_ENTITY',
              `tempId（${payload.tempId}）が重複しています。`,
              'tempId',
            );
          }
          tempIdCreators[payload.tempId] = prop.proposalId;
        }
        if (payload.kind === 'create-node' && payload.nodeKind === 'actor') {
          phase0Actors.push(prop.proposalId);
        } else {
          phase1OtherCreates.push(prop.proposalId);
        }
      } else if (payload.kind === 'update-node') {
        phase2Updates.push(prop.proposalId);
      } else {
        phase3EdgesAndOthers.push(prop.proposalId);
      }
    }

    // Topologically order phase1OtherCreates when temporalExpression references another proposal's tempId
    const phase1Set = new Set(phase1OtherCreates);
    const phase1OrderIndex = new Map<string, number>(
      phase1OtherCreates.map((id, idx) => [id, idx]),
    );
    const propById = new Map(proposals.map((p) => [p.proposalId, p]));
    const phase1Adj = new Map<string, string[]>();
    const phase1InDeg = new Map<string, number>();
    for (const id of phase1OtherCreates) {
      phase1Adj.set(id, []);
      phase1InDeg.set(id, 0);
    }

    const extractTemporalTempRefIds = (expr: TemporalExpression | undefined): string[] => {
      if (!expr) return [];
      const refs: string[] = [];
      if (expr.kind === 'between') {
        if (expr.lower.kind === 'entity') refs.push(expr.lower.refId);
        if (expr.upper.kind === 'entity') refs.push(expr.upper.refId);
      } else if (expr.kind === 'after') {
        if (expr.lower.kind === 'entity') refs.push(expr.lower.refId);
      } else if (expr.kind === 'before') {
        if (expr.upper.kind === 'entity') refs.push(expr.upper.refId);
      } else if (expr.kind === 'around') {
        if (expr.anchor.kind === 'entity') refs.push(expr.anchor.refId);
      }
      return refs;
    };

    for (const id of phase1OtherCreates) {
      const prop = propById.get(id);
      if (!prop || prop.payload.kind !== 'create-node') continue;
      const depTempIds = new Set<string>(
        extractTemporalTempRefIds(prop.payload.temporalExpression),
      );
      if (prop.payload.connectToNodeId) depTempIds.add(prop.payload.connectToNodeId);
      for (const depTempId of depTempIds) {
        const creatorPropId = tempIdCreators[depTempId];
        if (!creatorPropId || creatorPropId === id || !phase1Set.has(creatorPropId)) continue;
        const list = phase1Adj.get(creatorPropId);
        if (list && !list.includes(id)) {
          list.push(id);
          phase1InDeg.set(id, (phase1InDeg.get(id) ?? 0) + 1);
        }
      }
    }

    const sortedPhase1: string[] = [];
    const readyQueue: string[] = phase1OtherCreates.filter(
      (id) => (phase1InDeg.get(id) ?? 0) === 0,
    );
    const visitedPhase1 = new Set<string>();
    while (readyQueue.length > 0) {
      readyQueue.sort((a, b) => (phase1OrderIndex.get(a) ?? 0) - (phase1OrderIndex.get(b) ?? 0));
      const curr = readyQueue.shift() as string;
      visitedPhase1.add(curr);
      sortedPhase1.push(curr);
      for (const nextId of phase1Adj.get(curr) ?? []) {
        const rem = (phase1InDeg.get(nextId) ?? 1) - 1;
        phase1InDeg.set(nextId, rem);
        if (rem === 0) {
          readyQueue.push(nextId);
        }
      }
    }
    // Append any cycle participants in deterministic original order
    for (const id of phase1OtherCreates) {
      if (!visitedPhase1.has(id)) {
        sortedPhase1.push(id);
      }
    }

    const orderedProposalIds = [
      ...phase0Actors,
      ...sortedPhase1,
      ...phase2Updates,
      ...phase3EdgesAndOthers,
    ];
    const standardSet = new Set(standardProposalIds);
    const explicitSet = new Set(explicitApprovalProposalIds);
    const destructiveSet = new Set(destructiveProposalIds);

    return ok({
      orderedProposalIds,
      standardProposalIds: orderedProposalIds.filter((id) => standardSet.has(id)),
      explicitApprovalProposalIds: orderedProposalIds.filter((id) => explicitSet.has(id)),
      destructiveProposalIds: orderedProposalIds.filter((id) => destructiveSet.has(id)),
      tempIdCreators,
    });
  },

  evaluateSessionLengthStatus(
    messages: readonly Pick<AiConsultantLogMessageInput, 'content' | 'deliveryStatus'>[],
  ): Result<SessionLengthStatus> {
    if (!Array.isArray(messages)) {
      return err('INVALID_INPUT', 'messages は配列である必要があります。', 'messages');
    }
    let messageCount = 0;
    let totalChars = 0;
    for (const msg of messages) {
      if (!isRecord(msg) || typeof msg.content !== 'string') {
        return err('INVALID_INPUT', '各メッセージには文字列 content が必須です。', 'messages');
      }
      if (msg.deliveryStatus === 'failed') continue;
      messageCount += 1;
      totalChars += msg.content.length;
    }
    const exceedsMessageThreshold = messageCount >= AI_CONSULTANT_SESSION_WARN_MESSAGES;
    const exceedsCharThreshold = totalChars >= AI_CONSULTANT_SESSION_WARN_CHARS;
    const shouldRecommendCompaction = exceedsMessageThreshold || exceedsCharThreshold;
    return ok({
      messageCount,
      totalChars,
      messageThreshold: AI_CONSULTANT_SESSION_WARN_MESSAGES,
      charThreshold: AI_CONSULTANT_SESSION_WARN_CHARS,
      exceedsMessageThreshold,
      exceedsCharThreshold,
      shouldRecommendCompaction,
      state: shouldRecommendCompaction ? 'recommend-compaction' : 'normal',
      ...(shouldRecommendCompaction
        ? {
            recommendationText: `このセッションは目安（${AI_CONSULTANT_SESSION_WARN_MESSAGES}件 / ${AI_CONSULTANT_SESSION_WARN_CHARS.toLocaleString('ja-JP')}文字）に達しています。回答精度と応答速度を保つため、要点を引き継いで新しい相談セッションへ切り替える（Compaction）ことをおすすめします。`,
          }
        : {}),
    });
  },

  buildCompactionPrompt(input: CompactionSummaryInput): Result<string> {
    const validated = validateCompactionInput(input);
    if (!validated.ok) return validated;
    const { caseTitle, sessionTitle, validMessages, previousHandoffSummary } = validated.value;

    const transcriptLines = validMessages.map((msg, idx) => {
      const roleLabel = msg.role === 'user' ? '利用者' : 'AI';
      const extras: string[] = [];
      if (msg.proposalSummaries && msg.proposalSummaries.length > 0) {
        extras.push(`提案: ${msg.proposalSummaries.join(' / ')}`);
      }
      if (msg.egovVerifiedLawIds && msg.egovVerifiedLawIds.length > 0) {
        extras.push(`確認法令ID: ${msg.egovVerifiedLawIds.join(', ')}`);
      }
      const suffix = extras.length > 0 ? ` [${extras.join(' | ')}]` : '';
      return `${idx + 1}. [${roleLabel}] ${msg.content}${suffix}`;
    });

    const parts = [
      '以下の相談ログを次の新規セッションへ引き継ぐため、客観的な要約（Compaction）を作成してください。',
      '【弁護士法第72条遵守】法的判断・勝敗予測・法的助言を含めず、確認された事実・未確認事項・提案・次の質問のみを記載してください。',
      '必ず次の5つの見出しをそのまま使用し、全体で2,400文字以内にまとめてください:',
      '### 相談の目的',
      '### 確認済みの事実',
      '### 未確認事項・課題',
      '### 作成・更新したノード／提案',
      '### 次に確認すべき質問',
      `対象事案: ${caseTitle} / セッション: ${sessionTitle}`,
    ];
    if (previousHandoffSummary) {
      parts.push(`【前回までの引き継ぎ要約】\n${previousHandoffSummary}`);
    }
    parts.push(`【対象会話ログ（失敗送信は除外済）】\n${transcriptLines.join('\n')}`);
    return ok(parts.join('\n\n'));
  },

  buildDeterministicCompactionSummary(input: CompactionSummaryInput): Result<string> {
    const validated = validateCompactionInput(input);
    if (!validated.ok) return validated;
    const { caseTitle, sessionTitle, validMessages, previousHandoffSummary } = validated.value;

    const userLines = validMessages.filter((m) => m.role === 'user').map((m) => m.content.trim());
    const assistantLines = validMessages
      .filter((m) => m.role === 'assistant')
      .map((m) => m.content.trim());
    const proposals = validMessages.flatMap((m) => m.proposalSummaries ?? []);
    const lawIds = Array.from(new Set(validMessages.flatMap((m) => m.egovVerifiedLawIds ?? [])));

    const purposeRaw =
      previousHandoffSummary ?? userLines[0] ?? `${caseTitle}（${sessionTitle}）の整理相談`;
    const factBullets = userLines.slice(0, 6).map((line) => `- ${clipText(line, 120)}`);
    const openBullets = assistantLines.slice(-4).map((line) => `- ${clipText(line, 120)}`);
    const proposalBullets =
      proposals.length > 0
        ? proposals.slice(0, 10).map((p) => `- ${clipText(p, 100)}`)
        : ['- 記録された提案なし'];
    const lawLine = lawIds.length > 0 ? `- 確認済みe-Gov法令ID: ${lawIds.join(', ')}` : null;

    const summaryLines = [
      '### 相談の目的',
      clipText(purposeRaw, 260),
      '',
      '### 確認済みの事実',
      ...(factBullets.length > 0 ? factBullets : ['- 会話内の利用者発言を参照してください']),
      '',
      '### 未確認事項・課題',
      ...(openBullets.length > 0
        ? openBullets
        : ['- 証拠資料との照合・不足項目の再確認が必要です']),
      '',
      '### 作成・更新したノード／提案',
      ...proposalBullets,
      ...(lawLine ? [lawLine] : []),
      '',
      '### 次に確認すべき質問',
      '- 前セッションで未確認となった日付・金額・裏付け資料の有無を継続して確認してください。',
      '- ※弁護士法第72条遵守のため、本要約は事実整理メモであり法的判断ではありません。',
    ];

    const joined = summaryLines.join('\n');
    return ok(joined.length <= 2_400 ? joined : `${joined.slice(0, 2_397)}...`);
  },

  summarizeChatSessions(
    sessions: readonly AiConsultantSessionSummaryInput[],
    limit = 20,
  ): Result<readonly ChatSessionListEntry[]> {
    if (!Array.isArray(sessions)) {
      return err('INVALID_INPUT', 'sessions は配列である必要があります。', 'sessions');
    }
    const limitRes = parseBoundedInt(limit, 20, 1, 100, 'limit');
    if (!limitRes.ok) return limitRes;

    const sorted: AiConsultantSessionSummaryInput[] = [...sessions].sort((a, b) =>
      b.updatedAtIso.localeCompare(a.updatedAtIso),
    );
    const entries: ChatSessionListEntry[] = sorted.slice(0, limitRes.value).map((session) => {
      const validMessages = session.messages.filter((m) => m.deliveryStatus !== 'failed');
      const totalChars = validMessages.reduce((acc, m) => acc + m.content.length, 0);
      const firstUser = validMessages.find((m) => m.role === 'user')?.content;
      const fallback = validMessages[0]?.content ?? session.handoffSummary ?? '';
      return {
        sessionId: session.sessionId,
        title: session.title,
        createdAtIso: session.createdAtIso,
        updatedAtIso: session.updatedAtIso,
        archived: session.archived,
        messageCount: validMessages.length,
        totalChars,
        hasHandoffSummary: Boolean(
          session.handoffSummary && session.handoffSummary.trim().length > 0,
        ),
        previewText: clipText(firstUser ?? fallback, 80),
      };
    });
    return ok(entries);
  },

  searchChatSessionLogs(input: {
    readonly sessions: readonly AiConsultantSessionSummaryInput[];
    readonly query: string;
    readonly sessionId?: string;
    readonly limit?: number;
  }): Result<readonly ChatLogSearchHit[]> {
    if (!isRecord(input) || !Array.isArray(input.sessions)) {
      return err('INVALID_INPUT', 'sessions は配列である必要があります。', 'sessions');
    }
    const query = readNonEmptyString(input.query);
    if (!query) {
      return err('INVALID_INPUT', 'query は必須です。', 'query');
    }
    const limitRes = parseBoundedInt(input.limit, 10, 1, 30, 'limit');
    if (!limitRes.ok) return limitRes;

    const needle = query.toLowerCase();
    const targetSessionId = readNonEmptyString(input.sessionId);
    const hits: ChatLogSearchHit[] = [];

    for (const session of input.sessions) {
      if (targetSessionId && session.sessionId !== targetSessionId) continue;
      if (session.handoffSummary && session.handoffSummary.toLowerCase().includes(needle)) {
        hits.push({
          sessionId: session.sessionId,
          sessionTitle: session.title,
          messageId: `${session.sessionId}-handoff`,
          messageIndex: -1,
          role: 'assistant',
          createdAtIso: session.createdAtIso,
          snippet: buildSnippet(session.handoffSummary, needle),
        });
        if (hits.length >= limitRes.value) break;
      }

      for (let idx = 0; idx < session.messages.length; idx += 1) {
        const msg = session.messages[idx];
        const searchableParts = [
          msg.content,
          ...(msg.toolNames ?? []),
          ...(msg.proposalSummaries ?? []),
          ...(msg.egovVerifiedLawIds ?? []),
        ].join('\n');
        if (!searchableParts.toLowerCase().includes(needle)) continue;
        hits.push({
          sessionId: session.sessionId,
          sessionTitle: session.title,
          messageId: msg.id,
          messageIndex: idx,
          role: msg.role,
          createdAtIso: msg.createdAtIso,
          snippet: buildSnippet(searchableParts, needle),
        });
        if (hits.length >= limitRes.value) return ok(hits);
      }
    }
    return ok(hits);
  },

  sliceChatSessionMessages(input: {
    readonly session: AiConsultantSessionSummaryInput;
    readonly offset?: number;
    readonly limit?: number;
  }): Result<ChatSessionMessageSlice> {
    if (!isRecord(input) || !isRecord(input.session) || !Array.isArray(input.session.messages)) {
      return err('INVALID_INPUT', 'session オブジェクトが不正です。', 'session');
    }
    const offsetRes = parseBoundedInt(input.offset, 0, 0, 100_000, 'offset');
    if (!offsetRes.ok) return offsetRes;
    const limitRes = parseBoundedInt(input.limit, 20, 1, 50, 'limit');
    if (!limitRes.ok) return limitRes;

    const { session } = input;
    const totalMessages = session.messages.length;
    const start = Math.min(offsetRes.value, totalMessages);
    const sliced = session.messages.slice(start, start + limitRes.value).map((msg, idx) => ({
      index: start + idx,
      id: msg.id,
      role: msg.role,
      content: msg.content,
      createdAtIso: msg.createdAtIso,
      ...(msg.toolNames && msg.toolNames.length > 0 ? { toolNames: msg.toolNames } : {}),
      ...(msg.proposalSummaries && msg.proposalSummaries.length > 0
        ? { proposalSummaries: msg.proposalSummaries }
        : {}),
      ...(msg.egovVerifiedLawIds && msg.egovVerifiedLawIds.length > 0
        ? { egovVerifiedLawIds: msg.egovVerifiedLawIds }
        : {}),
    }));

    return ok({
      sessionId: session.sessionId,
      sessionTitle: session.title,
      totalMessages,
      offset: offsetRes.value,
      limit: limitRes.value,
      hasMore: start + sliced.length < totalMessages,
      ...(session.handoffSummary ? { handoffSummary: session.handoffSummary } : {}),
      messages: sliced,
    });
  },

  formatSessionLogsAsMarkdown(input: {
    readonly caseTitle: string;
    readonly session: AiConsultantSessionSummaryInput;
    readonly displayMode?: NameDisplayMode;
  }): Result<string> {
    const caseTitle = readNonEmptyString(input?.caseTitle);
    if (!caseTitle) {
      return err('INVALID_INPUT', 'caseTitle は必須です。', 'caseTitle');
    }
    if (!isRecord(input.session) || !Array.isArray(input.session.messages)) {
      return err('INVALID_INPUT', 'session オブジェクトが不正です。', 'session');
    }
    const displayMode = input.displayMode ?? 'real-name';
    if (displayMode !== 'real-name' && displayMode !== 'pseudonym') {
      return err(
        'INVALID_INPUT',
        'displayMode は real-name または pseudonym のみ指定可能です。',
        'displayMode',
      );
    }

    const { session } = input;
    const lines: string[] = [
      `# AI相談ログ: ${session.title}`,
      '',
      `- 対象事案: ${caseTitle}`,
      `- セッションID: ${session.sessionId}`,
      `- 作成日時: ${session.createdAtIso}`,
      `- 最終更新: ${session.updatedAtIso}`,
      `- 表示モード: ${displayMode === 'pseudonym' ? '仮名表示（実名マスク済）' : '実名表示'}`,
      `- 状態: ${session.archived ? 'アーカイブ済' : '進行中'}`,
      '',
      '> 免責（弁護士法第72条遵守）: 本ログは事実整理・証跡収集・e-Gov公式原文参照の補助記録であり、法的判断や法的助言ではありません。',
      '',
    ];

    if (session.handoffSummary && session.handoffSummary.trim().length > 0) {
      lines.push('## 前セッションからの引き継ぎ要約', '', session.handoffSummary.trim(), '');
    }

    lines.push('## 会話記録', '');
    if (session.messages.length === 0) {
      lines.push('（発言記録はありません）', '');
    } else {
      for (const msg of session.messages) {
        const speaker = msg.role === 'user' ? '利用者' : 'AI';
        const statusTag = msg.deliveryStatus === 'failed' ? ' [送信失敗]' : '';
        lines.push(`### ${speaker}（${msg.createdAtIso}）${statusTag}`, '', msg.content, '');
        if (msg.toolNames && msg.toolNames.length > 0) {
          lines.push(`- 実行ツール: ${msg.toolNames.join(', ')}`);
        }
        if (msg.proposalSummaries && msg.proposalSummaries.length > 0) {
          lines.push(`- 提案内容: ${msg.proposalSummaries.join(' / ')}`);
        }
        if (msg.egovVerifiedLawIds && msg.egovVerifiedLawIds.length > 0) {
          lines.push(`- 確認済e-Gov法令ID: ${msg.egovVerifiedLawIds.join(', ')}`);
        }
        if (
          (msg.toolNames && msg.toolNames.length > 0) ||
          (msg.proposalSummaries && msg.proposalSummaries.length > 0) ||
          (msg.egovVerifiedLawIds && msg.egovVerifiedLawIds.length > 0)
        ) {
          lines.push('');
        }
      }
    }

    return ok(lines.join('\n'));
  },

  formatLiveToolActivityMessage(input: {
    readonly toolName: AiConsultantToolName;
    readonly rawArguments?: unknown;
    readonly phase: AiToolActivityPhase;
  }): FormattedLiveToolActivity {
    const spec =
      LIVE_TOOL_ACTIVITY_SPECS[input?.toolName as AiConsultantToolName] ??
      FALLBACK_LIVE_TOOL_ACTIVITY_SPEC;
    const argsRecord = extractSafeActivityArgs(input?.rawArguments);
    let keyword: string | undefined;
    for (const key of spec.keywordKeys) {
      const candidate = sanitizeLiveActivityKeyword(argsRecord[key]);
      if (candidate !== undefined) {
        keyword = candidate;
        break;
      }
    }

    const phase = input?.phase;
    let displayMessage: string;
    if (phase === 'completed') {
      displayMessage = keyword ? `「${keyword}」の${spec.subject}を完了` : `${spec.subject}を完了`;
    } else if (phase === 'rejected') {
      displayMessage = keyword
        ? `「${keyword}」の${spec.subject}を見送り`
        : `${spec.subject}を見送り`;
    } else {
      displayMessage = keyword ? `「${keyword}」について${spec.subject}中…` : `${spec.subject}中…`;
    }

    return keyword !== undefined ? { displayMessage, keyword } : { displayMessage };
  },
};

interface LiveToolActivitySpec {
  readonly subject: string;
  readonly keywordKeys: readonly string[];
}

const FALLBACK_LIVE_TOOL_ACTIVITY_SPEC: LiveToolActivitySpec = {
  subject: '関連情報を確認',
  keywordKeys: ['keyword', 'query', 'title'],
};

const LIVE_TOOL_ACTIVITY_SPECS: Readonly<Record<AiConsultantToolName, LiveToolActivitySpec>> = {
  case_get_summary: { subject: '事案の概要を確認', keywordKeys: [] },
  case_list_nodes: { subject: '事案内のノード一覧を確認', keywordKeys: ['nodeKind'] },
  case_list_edges: { subject: 'ノード間の関連線一覧を確認', keywordKeys: ['edgeType'] },
  case_get_node_detail: { subject: 'ノードの詳細を確認', keywordKeys: ['nodeOrRefId'] },
  case_search: { subject: '事案内を検索', keywordKeys: ['query'] },
  case_get_submission_and_settings: { subject: '提出先と事案設定を確認', keywordKeys: [] },
  court_search_presets: {
    subject: '全国裁判所プリセットを検索',
    keywordKeys: ['query', 'prefecture'],
  },
  egov_search_laws_by_title: { subject: 'e-Gov法令名を検索', keywordKeys: ['keyword'] },
  egov_search_law_keyword: { subject: 'e-Gov法令条文を検索', keywordKeys: ['keyword'] },
  egov_get_law_articles: { subject: 'e-Gov法令の条文を取得', keywordKeys: ['keyword', 'lawId'] },
  egov_get_law_revisions: { subject: 'e-Gov法令の改正履歴を確認', keywordKeys: ['lawId'] },
  chat_list_sessions: { subject: '過去の相談一覧を確認', keywordKeys: [] },
  chat_search_logs: { subject: '過去の相談ログを検索', keywordKeys: ['query'] },
  chat_get_session_messages: { subject: '相談履歴の詳細を確認', keywordKeys: [] },
  app_search_help: { subject: '操作ヘルプを検索', keywordKeys: ['query'] },
  app_get_help_topic: { subject: '操作ヘルプの詳細を確認', keywordKeys: ['topicId'] },
  propose_create_node: { subject: 'ノード追加案を作成', keywordKeys: ['title', 'lawTitle'] },
  propose_update_node: { subject: 'ノード更新案を作成', keywordKeys: ['title', 'targetRefId'] },
  propose_connect_edge: { subject: 'ノードの関連付け案を作成', keywordKeys: ['label'] },
  propose_update_edge: { subject: '関連線の更新案を作成', keywordKeys: ['label', 'edgeId'] },
  propose_update_case_meta: { subject: '事案メタ更新案を作成', keywordKeys: ['title'] },
  propose_select_court: {
    subject: '提出先裁判所の選択案を作成',
    keywordKeys: ['presetName', 'courtName'],
  },
  propose_draft_certified_mail: { subject: '内容証明の下書き案を作成', keywordKeys: ['title'] },
  propose_upsert_pseudonym_rule: {
    subject: '仮名ルールの提案を作成',
    keywordKeys: ['aliasValue'],
  },
  propose_update_evidence_presentation_meta: {
    subject: '証跡の整理情報更新案を作成',
    keywordKeys: ['title', 'evidenceId'],
  },
  propose_soft_delete_node: {
    subject: 'ゴミ箱移動の提案を作成',
    keywordKeys: ['targetRefId'],
  },
  propose_disconnect_edge: { subject: '関連線の切断案を作成', keywordKeys: [] },
};

function extractSafeActivityArgs(rawArguments: unknown): Record<string, unknown> {
  if (isRecord(rawArguments)) {
    return rawArguments;
  }
  if (typeof rawArguments === 'string') {
    const trimmed = rawArguments.trim();
    if (trimmed.length === 0) return {};
    try {
      const parsed = safeJsonParse(trimmed);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function replaceControlCharsWithSpace(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? ' ' : raw[i];
  }
  return out;
}

function sanitizeLiveActivityKeyword(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }
  const cleaned = replaceControlCharsWithSpace(raw).replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) {
    return undefined;
  }
  const codePoints = Array.from(cleaned);
  if (codePoints.length <= AI_LIVE_TOOL_ACTIVITY_KEYWORD_MAX_CHARS) {
    return cleaned;
  }
  return `${codePoints.slice(0, AI_LIVE_TOOL_ACTIVITY_KEYWORD_MAX_CHARS).join('')}…`;
}

function clipText(raw: string, maxChars: number): string {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, Math.max(0, maxChars - 3))}...`;
}

function buildSnippet(text: string, lowerNeedle: string): string {
  const lower = text.toLowerCase();
  const idx = lower.indexOf(lowerNeedle);
  if (idx < 0) return clipText(text, 120);
  const start = Math.max(0, idx - 30);
  const end = Math.min(text.length, idx + lowerNeedle.length + 60);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  return `${prefix}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;
}

function validateCompactionInput(input: CompactionSummaryInput): Result<{
  readonly caseTitle: string;
  readonly sessionTitle: string;
  readonly previousHandoffSummary?: string;
  readonly validMessages: readonly AiConsultantLogMessageInput[];
}> {
  if (!isRecord(input)) {
    return err('INVALID_INPUT', 'Compaction 入力が不正です。');
  }
  const caseTitle = readNonEmptyString(input.caseTitle);
  const sessionTitle = readNonEmptyString(input.sessionTitle);
  if (!caseTitle || !sessionTitle) {
    return err('INVALID_INPUT', 'caseTitle と sessionTitle は必須です。');
  }
  if (!Array.isArray(input.messages)) {
    return err('INVALID_INPUT', 'messages は配列である必要があります。', 'messages');
  }
  const validMessages = input.messages.filter((m) => m.deliveryStatus !== 'failed');
  if (validMessages.length === 0) {
    return err('INVALID_INPUT', '要約対象となる正常送信メッセージがありません。', 'messages');
  }
  const previousHandoffSummary = readNonEmptyString(input.previousHandoffSummary) ?? undefined;
  return ok({
    caseTitle,
    sessionTitle,
    ...(previousHandoffSummary ? { previousHandoffSummary } : {}),
    validMessages,
  });
}
