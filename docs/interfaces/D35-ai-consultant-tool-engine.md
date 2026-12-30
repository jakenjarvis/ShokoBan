# IF定義書: D-35 AiConsultantToolEngine (Rev.9)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-35`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-ai`
- **目標契約ファイル**: `src/domain/ai/aiConsultantToolEngine.contract.ts`
- **選択理由**: 対話型 AI 相談の MCP 型 **27 ツール単一正本（概要・利用タイミング・注意事項・全パラメータ詳細 `description`）**・3 段階記述基準（100% 原文維持／短縮要約／構造化 5W1H 概要）・1 ノード 1 原子要素原則＆過密ノード分割手順・複数日付＆相対日時表現（`temporalExpression`：`between` / `after` / `before` / `around`）登録基準マトリクス・全 9 種別/全 12 エッジガイド・Few-Shot Good/Bad 登録例・同一ターン仮 ID（`tempId`）検証＆トポロジカルバッチ適用計画・非 OpenAI 互換プロバイダ向けツールモード解決・`maxToolRounds`（既定 8 / 上限 20）・チャット入力欄上方向リサイズクランプを含む全純粋ロジックを `B-08` および `O-04` から分離して独立検証するため。
- **責務の要約**: MCP 型 27 ツール単一正本カタログ（全パラメータ詳細 `description` 付・`temporalExpression` 対応）、単一正本からのネイティブ JSON Schema／`json-fallback`／包括的システムプロンプト一貫生成、同一ターン仮 ID（`tempId`）対応書込提案検証＆トポロジカルバッチ実行計画（`planProposalBatchExecutionOrder`）、プロバイダ別実効ツールモード解決（`resolveEffectiveToolCallMode`）、LLM 結果トリム＆決定論的最終要約フォールバック、3 段階安全策と 6 禁止領域ハードブロック、AI 推論設定検証（`maxToolRounds` 既定 8 / 上限 20）、公式操作ヘルプ検索/取得、リアルタイム活動通知整形、セッション長判定＆Compaction 要約、過去ログ検索/スライス/Markdown 整形、およびパネル幅/コンポーザー高クランプを純粋決定論で遂行する。
- **非責務 (Non-Responsibilities)**:
  - OpenAI 互換 API や e-Gov API への HTTP 通信実行（`B-08`, `B-07` の責務）
  - 仮名化トークン置換・復元・残存 PII 検知（`D-19` の責務）
  - 外部クラウド AI 送信承認モーダルの判定・事案ストアへの実データ書込・進捗表示・再認証パスフレーズ検証・リアルタイムコールバック配送（`O-04`, `O-05`, `D-30`, `vaultStore` の責務）
  - AI 応答テキストの安全 Markdown AST 変換・描画（`D-36` の責務）
  - SSRF IP/ホスト検証そのもの（`D-31` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ（v2.3 Rev.9 差分・完全型定義は `src/domain/ai/aiConsultantToolEngine.contract.ts` が正本）
```ts
export type AiCaseMetaDisputeType = DisputeTypeKey; // D-22 と完全一致（正規 21 種＋旧互換 10 エイリアス）
export type AiPseudonymRuleCategory = PseudonymRuleCategory; // D-19 と完全一致（12種）
export type AiActorKind = 'unset' | 'person' | 'organization' | 'department' | 'public-agency' | 'professional' | 'account-anonymous' | 'other';
export type AiEvidenceCategory = 'unset' | 'contract' | 'bank-passbook' | 'receipt-invoice' | 'chat-export' | 'sns-web' | 'call-log' | 'photo-video' | 'audio' | 'notice' | 'medical-certificate' | 'work-record' | 'official-certificate' | 'memo-diary' | 'other';
export type AiTransactionKind = 'unset' | 'scheduled' | 'actual-payment' | 'partial' | 'unpaid' | 'one-time' | 'refund' | 'claim-billing' | 'deposit-security' | 'expense-cost' | 'offset' | 'other';
export type AiCreatableNonLawNodeKind = 'fact' | 'context' | 'claim' | 'actor' | 'deadline' | 'agreement' | 'transaction' | 'document';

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

export type AiProposalSafetyTier =
  | 'standard-graph'
  | 'explicit-approval-required'
  | 'destructive-soft-delete';

export type AiToolCallMode = 'auto' | 'native-tools' | 'json-fallback';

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

// 追加された AiWriteProposalPayload バリアント（全13バリアント）
//   | { readonly kind: 'soft-delete-node'; readonly targetNodeId: string; readonly targetRefId?: string; readonly reason: string }
//   | { readonly kind: 'disconnect-edge'; readonly edgeId?: string; readonly fromNodeId: string; readonly toNodeId: string; readonly edgeType?: GraphEdgeKind; readonly reason: string }

// 追加された ValidatedAiReadToolCall バリアント（全16バリアント）
//   | { readonly toolName: 'case_list_edges'; readonly args: { readonly nodeId?: string; readonly edgeType?: GraphEdgeKind; readonly limit: number } }
//   | { readonly toolName: 'app_search_help'; readonly args: { readonly query: string; readonly category?: ShokobanHelpCategory; readonly limit: number } }
//   | { readonly toolName: 'app_get_help_topic'; readonly args: { readonly topicId: string } }

// 定数（v2.0 Rev.8）
export const AI_COMPOSER_DEFAULT_HEIGHT_PX = 72 as const;
export const AI_COMPOSER_MIN_HEIGHT_PX = 60 as const;
export const AI_COMPOSER_MAX_HEIGHT_PX = 420 as const;
export const AI_PROPOSAL_GROUPING_THRESHOLD = 6 as const;
export const MAX_CONSULTANT_TOOL_ROUNDS = 8 as const;
export const AI_LOCAL_TIMEOUT_DEFAULT_SECONDS = 300 as const;
export const AI_CLOUD_TIMEOUT_DEFAULT_SECONDS = 120 as const;
export const AI_LOCAL_TIMEOUT_SECONDS_BOUNDS = { min: 15, max: 1800, presets: [60, 180, 300, 600, 900, 1800] } as const;
export const AI_CLOUD_TIMEOUT_SECONDS_BOUNDS = { min: 15, max: 600, presets: [30, 60, 120, 180, 300, 600] } as const;
export const AI_TEMPERATURE_BOUNDS = { min: 0, max: 2, defaultValue: 0.2 } as const;
export const AI_MAX_TOKENS_BOUNDS = { min: 256, max: 32768 } as const;
export const AI_MAX_TOOL_ROUNDS_BOUNDS = { min: 1, max: 20, defaultValue: 8 } as const;
export const AI_CONTEXT_WINDOW_MESSAGES_BOUNDS = { min: 4, max: 50, defaultValue: 20 } as const;
export const AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS = 1000 as const;
export const AI_MAX_SOFT_DELETE_PROPOSALS_PER_TURN = 3 as const;
export const AI_LIVE_TOOL_ACTIVITY_KEYWORD_MAX_CHARS = 24 as const;
export const AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT = 5 as const;
export const AI_CASE_LIST_NODES_LIMIT_BOUNDS = { min: 1, max: 500, defaultValue: 200 } as const;
export const AI_CASE_SEARCH_LIMIT_BOUNDS = { min: 1, max: 200, defaultValue: 50 } as const;
export const AI_TOOL_RESULT_MAX_CHARS_FOR_LLM = 4_000 as const;
export const STRUCTURAL_SINGLETON_EDGE_KINDS: readonly GraphEdgeKind[] = ['timeline-next', 'hierarchy', 'involves'] as const;

export type AiPartySide = 'self' | 'opponent' | 'third-party' | 'neutral';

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

export interface ProposalBatchExecutionPlan {
  readonly orderedProposalIds: readonly string[];
  readonly standardProposalIds: readonly string[];
  readonly explicitApprovalProposalIds: readonly string[];
  readonly destructiveProposalIds: readonly string[];
  readonly tempIdCreators: Readonly<Record<string, string>>;
}

// Rev.8〜Rev.9 追加メソッド＆拡張契約（計25メソッド）:
//   - AiConsultantToolDefinition: category?, whenToCall?, usageNotes? 追加、全パラメータへ詳細 description 必須
//   - AiWriteProposalPayload['create-node']: tempId?, temporalExpression?: TemporalExpression, endDateYmd?, partySide? 追加（create-law-node へも tempId? 追加）
//   - AiWriteProposalPayload['update-node']: occurredAt?, temporalExpression?: TemporalExpression, endDateYmd?, partySide?, dueDateYmd?, amountYen?, roleLabel? 追加
//   - ValidatedAiReadToolCall['case_list_nodes']: { nodeKind?, offset: number, limit: number }（既定 offset=0, limit=200, 上限 500）
//   - ValidatedAiReadToolCall['case_search']: { query: string, limit: number }（既定 limit=50, 上限 200）
//   - validateToolCallAndBuildProposal: pendingTempIds?: ReadonlySet<string>, pendingTempActorIds?: ReadonlySet<string> 追加
//   - resolveEffectiveToolCallMode(input: { provider: AiProviderWireKind; configuredMode: AiToolCallMode; forceJsonFallback?: boolean }): 'native-tools' | 'json-fallback'
//   - planProposalBatchExecutionOrder(proposals: readonly AiWriteProposal[]): Result<ProposalBatchExecutionPlan>
//   - computeComposerHeightPx(requestedPx: number, maxViewportHeightPx?: number): number
```
（※ その他の Rev.3〜Rev.7 契約型は 100% 維持する。）

- **入力 (Inputs)**: OpenAI 互換エンドポイント文字列、接続失敗診断入力、AI 推論・タイムアウト設定入力、プロバイダ別ツールモード解決入力（`provider` / `configuredMode` / `forceJsonFallback?`）、操作ヘルプ検索クエリ／トピック ID、システムプロンプト生成入力（`verifiedLawContexts?` / `customSystemNote?` 付）、構造化 JSON フォールバック応答テキスト、AI ツール呼び出し名＋引数（＋任意 `existingNodeIds` / `existingEvidenceIds` / `existingEdges` / `pendingTempIds` / `pendingTempActorIds`）、一括適用順序計画用 `proposals` 配列、ツール結果テキスト＆トリム上限、決定論的ツール要約フォールバック入力（`DeterministicToolSynthesisInput`）、リアルタイム活動表示整形入力、パネル幅要求 px、コンポーザー高要求 px（＋任意 `maxViewportHeightPx`）、セッションメッセージ一覧・検索・スライス・Markdown 整形入力。
- **出力 (Outputs)**: 標準 **27 ツール**定義一覧（全パラメータ詳細 `description`・`category`/`whenToCall`/`usageNotes` 付）、3 種ヒアリングプリセット一覧、正規化済 URL、原因別診断ガイド、検証・正規化済 AI 推論設定、実効ツール呼出モード（`'native-tools' | 'json-fallback'`）、公式操作ヘルプ一覧/検索/詳細、単一正本生成システムプロンプト文字列、フォールバック呼び出し抽出結果、検証済 `ValidatedAiToolInvocation`、トポロジカルバッチ実行計画（`ProposalBatchExecutionPlan`）、LLM 向け安全トリム済ツール結果テキスト（`trimToolResultForLlmContext`）、決定論的ツール結果要約文（`buildDeterministicToolSynthesisFallback`）、リアルタイム利用者向け活動文言、クランプ済パネル幅 px・クランプ済コンポーザー高 px、セッション長判定・Compaction 要約・ログ検索/スライス/Markdown 控え。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`:
    - `validateAiRuntimeSettings`: 非オブジェクト、`isLocalEndpoint` 非 boolean、`timeoutSeconds` が整数範囲外（ローカル `15..1800`・クラウド `15..600`）、`temperature` が有限範囲 `0..2` 外、`maxTokens` が指定時（非 `null`/`undefined`）に整数範囲 `256..32768` 外、`toolCallMode` が規定 3 値外、`maxToolRounds` が整数範囲 `1..20` 外（Rev.8 拡張）、`contextWindowMessages` が整数範囲 `4..50` 外、`customSystemNote` が非文字列またはトリム後 `1000` 文字超過。
    - `searchShokobanHelpTopics` / `getShokobanHelpTopic`: トリム後空 `query`・空 `topicId`・規定外 `category`・非正または非整数 `limit`。
    - `validateToolCallAndBuildProposal`: `tempId` が指定時に空白・長さ超過（64文字超）・禁止文字を含む場合は `INVALID_INPUT`（`field: 'tempId'`）。`temporalExpression` が指定時に規定 10 種 `TemporalExpressionKind` 違反・必須境界欠落・不正暦日・`between` で `date` 境界同士の逆転（`start > end`）・`update-node` の自己参照（`bound.refId === targetNodeId` または `targetRefId`）または `create-node` の自己 `tempId` 参照を含む場合は `INVALID_INPUT`（`field: 'temporalExpression'`）。`endDateYmd` / `dueDateYmd` の `YYYY-MM-DD` 形式違反、`partySide` の規定 4 値（`'self' | 'opponent' | 'third-party' | 'neutral'`）外、`amountYen` の負数・非整数・非有限、`case_list_nodes` の負数/非整数 `offset` または範囲 `1..500` 外 `limit`、`case_search` の範囲 `1..200` 外 `limit`、`case_list_edges` の規定外 `edgeType` / 非正または非整数 `limit`、`app_search_help` / `app_get_help_topic` の空クエリ/空 `topicId`/規定外 `category`/不正 `limit`、`propose_soft_delete_node` の空 `targetNodeId`/空 `reason`、`propose_disconnect_edge` の空 `fromNodeId`/空 `toNodeId`/自己ループ `fromNodeId === toNodeId`/規定外 `edgeType`/空 `reason`、および Rev.3〜7 検証エラー一式。
    - `planProposalBatchExecutionOrder`: `proposals` が配列でない場合（`field: 'proposals'`）。
    - `buildConsultantSystemPrompt`: `customSystemNote` が文字列以外またはトリム後 `1000` 文字超過。
  - `NOT_FOUND`: `getShokobanHelpTopic` で存在しない `topicId`、`existingNodeIds` 指定時に `propose_connect_edge` / `propose_create_node.connectToNodeId` / `propose_soft_delete_node` / `propose_disconnect_edge` の参照先が `existingNodeIds` にも `pendingTempIds` にも存在しない場合、`existingEdges` 指定時に `propose_update_edge.edgeId` が不在の場合（※`temporalExpression` 内の `{ kind: 'entity', refId }` はマップ未配置の既存 9 種レコードや後続参照も正当な基準アンカーとなり得るため、`existingNodeIds` 不在を理由に `NOT_FOUND` で誤拒否しない）。
  - `DUPLICATE_ENTITY`: `existingEdges` 指定時に `propose_connect_edge` が同一 `(fromNodeId, toNodeId, edgeType, normalizedLabel)` に完全重複、または `STRUCTURAL_SINGLETON_EDGE_KINDS`（`'timeline-next' | 'hierarchy' | 'involves'`）において同一 `(fromNodeId, toNodeId, edgeType)` が既存する場合、および `planProposalBatchExecutionOrder` で同一 `proposalId` が重複した場合（`field: 'proposalId'`）または異なる作成提案が同一 `tempId` を重複宣言した場合（`field: 'tempId'`）。
  - `INVARIANT_VIOLATION`: ① 原本証跡（`E-`）のバイナリ作成・改変・ハッシュ/黒塗り変更要求（`propose_create_node` の `nodeKind === 'evidence'`、`propose_update_node` の `E-` 対象、`propose_update_evidence_presentation_meta` の 16 禁止キー混入）、② 6 禁止セキュリティ領域（`AI_FORBIDDEN_SECURITY_DOMAINS`）に該当するツール名または操作試行を検出した場合。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 対象プロファイルがローカル LLM か外部クラウド AI か、および外部送信承認モーダル承認済みかの判定（`O-04`）。
- 仮名化トグルおよび `D-19` トークン往復置換の適用有無（`O-04`）。
- 提案カードの反映方式（`standard-graph` は自動反映トグルに従い、`explicit-approval-required` は常に手動承認固定、`destructive-soft-delete` は**自動反映対象外かつまとめて承認禁止＝1件ずつ個別承認＋再認証ポリシー（`D-30`）に従う本人確認必須**）（`O-04` / `vaultStore` / UI）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- **全 27 ツールカタログ・`case_list_edges`・`context` 種別・`propose_update_edge`・完全重複＆構造単一エッジ拒否（Rev.7・`REQ-148`, `REQ-151`, `REQ-152`, `REQ-153`）**:
  - `listToolDefinitions()` は読取 16 種（`case_list_edges` 追加）＋書込提案 11 種（`propose_update_edge` 追加・`safetyTier: 'standard-graph'`）の計 **27 種**を返却する。
  - `case_list_edges`: 任意 `nodeId`・任意 `edgeType`（12 種検証）・`limit`（既定 `50`・範囲 `1..200`）を検証し、AI が既存エッジ ID を確認して `propose_update_edge` / `propose_disconnect_edge` を正確に提案できるようにする。
  - `propose_create_node` / `propose_update_node`: `nodeKind: 'context'` および `contextCategory`（規定 6 値）・`periodNote`・`involvedActorIds`（非空文字列配列・重複除去）・3 値 `claimSide`（`'self-claim' | 'opponent-allegation' | 'neutral'`）・`partySide`（`'self' | 'opponent' | 'third-party' | 'neutral'`）・`endDateYmd`（`YYYY-MM-DD`）・`temporalExpression`（`TemporalExpression` 10 種：`between` / `after` / `before` / `around` / 暦日 5 種 / `unknown`）を受理検証し、人物関与はエッジ量産ではなく `involvedActorIds` 属性へ集約する指針をスキーマとシステムプロンプト双方へ明記する。`update-node` は `occurredAt` / `temporalExpression` / `endDateYmd` / `dueDateYmd` / `amountYen` / `roleLabel` / `partySide` / `contextCategory` / `periodNote` / `involvedActorIds` / `claimSide` / `actorKind` / `transactionKind` / `deadlineCategory` / `scheduleType` のいずれか 1 項目のみの変更も有効受理する。
  - `propose_update_case_meta`: `disputeType` スキーマ列挙および検証は `D-22` の `CANONICAL_DISPUTE_TYPE_CATALOG`（正規 21 種＋旧互換 10 エイリアス）と完全同期する（旧 14 種ハードコード廃止）。
  - `case_list_nodes` / `case_search`: `case_list_nodes` は `offset`（既定 `0`・非負整数）・`limit`（既定 `200`・範囲 `1..500`）を検証し、`case_search` は `limit`（既定 `50`・範囲 `1..200`）を検証する（旧ハードコード `120` / `25` 打ち切り廃止）。
  - `propose_connect_edge`: `direction`（`'directed' | 'bidirectional' | 'undirected'`）・`anchorMode`（`'auto' | 'border-port' | 'center-clipped'`）を検証する。`existingEdges` が渡された場合、① 同一 `(fromNodeId, toNodeId, edgeType, normalizedLabel)` の**完全重複エッジ**、または ② `STRUCTURAL_SINGLETON_EDGE_KINDS`（`'timeline-next' | 'hierarchy' | 'involves'`）における同一 `(fromNodeId, toNodeId, edgeType)` を `DUPLICATE_ENTITY` で拒否し、異なる意味・ラベル・方向の複数関係線（平行線）は正当に許可する。
  - `propose_update_edge`: `edgeId`（トリム後非空）と `reason`（トリム後非空）、および更新フィールド（`edgeType` / `label` / `direction` / `anchorMode` / `flipDirection`）の少なくとも 1 つを必須検証する（`existingEdges` 指定時に `edgeId` 不在なら `NOT_FOUND`）。
- **単一正本 27 ツール完全リファレンス ＆ 抜本システムプロンプト規定（Rev.8〜Rev.9・`REQ-160`, `REQ-173`）**:
  - `listToolDefinitions()` が返す全 27 ツール定義の **全パラメータ（`properties` の全キー）に非空の詳細 `description`**（型・書式・列挙値・必須/任意・記載ルール）およびツールごとの `category`・`whenToCall`・`usageNotes` を定義する。`propose_create_node` および `propose_update_node` の `parametersJsonSchema` には `temporalExpression` パラメータ定義と詳細 `description` を含める。
  - `buildConsultantSystemPrompt()` は単一正本（`TOOL_DEFINITIONS`）から以下 6 大セクションを一貫生成する：
    1. **3 段階記述基準**：レベル A（100% 原文維持：直接発言引用・契約条項・e-Gov 法令全項目・仮名トークン・エンティティ/証跡 ID・1 円単位整数金額・確定日時/期限・公式名称の 1 文字改変禁止）、レベル B（簡潔短縮要約：`title` 15〜30 文字・エッジ `label` 4〜12 文字）、レベル C（構造化 5W1H 客観概要：`description` へ概要と `原文引用：「…」` を分離し未確認は `[未確認／要確認]` 明記・自然な日本語法務用語）。
    2. **1 ノード＝1 原子要素原則・並列一括登録・複数ラウンド分割指針・過密ノード分割手順**：1 出来事/1 背景/1 主張/1 人物/1 契約/1 取引/1 期限/1 条文＝必ず 1 ノード。登録件数の自己制限・まとめ登録を禁止し、1 ラウンドで 15〜25 件程度ずつ並列 `propose_create_node` を複数ラウンド（最大 20 ラウンド）へ分けて着実に全件登録してよい旨（モデル出力トークン上限による JSON 途中切断防止）＋既存過密ノード発見時の分割手順を明記。
    3. **複数日付 ＆ 相対日時表現（`temporalExpression`）登録基準マトリクス**：法的に意味の異なる複数日付は別ノード分離を原則とし、同一ノード内複数日付の種別別優先基準（`fact`＝発生/到達日優先＋他日付を `description` 併記＋継続時は `endDateYmd`、`context`＝`periodNote`＋起終日任意併用、`claim`＝主張基準日、`deadline`＝満了日/期日、`agreement`＝締結/効力発生日＋満了日 `endDateYmd`、`transaction`＝実振込日または期日＋`transactionKind` 区別）および曖昧表現（「4月上旬」等）での架空日付捏造厳禁を明記。**日付不明でも「AとBの間」「Aより後」「Bより前」「Aと同時期」「10/15とBの間」等の記憶・手がかりがある場合は、架空日付を捏造せず `temporalExpression`（`between` / `after` / `before` / `around`、`entity` 参照または `date` 境界）を用いて登録する**指針を明記する。
    4. **全 9 登録可能ノード種別 × 全フィールド記載基準マトリクス** および **全 12 エッジ種別＆矢印方向ガイド（`fromNodeId → toNodeId`）＋案 A `involvedActorIds` 規律**。
    5. **全 27 ツール一覧概要（読取 16＋書込 11）と主要書込ツール詳細ガイド**（`json-fallback` モード時は単一正本から全 27 ツールのパラメータ仕様を展開出力）。
    6. **具体的 Few-Shot Good（複数原子ノード並列登録＋`tempId` で新規人物紐づけ・新規ノード間エッジ接続・`temporalExpression` による相対日時登録）対 Bad（過密詰め込み・原文改変・日付捏造）対比実例**。
- **同一ターン仮 ID（`tempId`）検証・トポロジカルバッチ実行計画・プロバイダツールモード解決・コンポーザー高クランプ（Rev.8〜Rev.9・`REQ-161`, `REQ-162`, `REQ-173`）**:
  - `validateToolCallAndBuildProposal`: `propose_create_node`（`create-node` / `create-law-node`）で任意 `tempId`（トリム後 1〜64 文字・`/^[A-Za-z0-9_.:-]+$/`）を受理し、同一ターン内先行/並列宣言された `pendingTempIds` を `connectToNodeId` / `propose_connect_edge.fromNodeId` / `toNodeId` および `temporalExpression` 内の `entity.refId` の有効参照先として、`pendingTempActorIds` を `involvedActorIds` の有効参照先として受理する。
  - `planProposalBatchExecutionOrder(proposals)`: `proposals` を依存順にトポロジカル整列し、**第 1 段階：`actor` 作成 → 第 2 段階：その他エンティティ作成（`fact`/`context`/`claim`/`deadline`/`agreement`/`transaction`/`document`/`law`；同一段階内で `temporalExpression` が他の新規作成 `tempId` を参照する場合は参照先を先に並べるトポロジカル順序を保つ）→ 第 3 段階：エンティティ更新 → 第 4 段階：エッジ接続/更新 → 第 5 段階：その他書込** の決定論順序 `orderedProposalIds` を返す。併せて安全ティア別 ID 配列（`standardProposalIds` / `explicitApprovalProposalIds` / `destructiveProposalIds`）と `tempIdCreators` マップを返す。
  - `resolveEffectiveToolCallMode({ provider, configuredMode, forceJsonFallback })`: `forceJsonFallback === true` または `configuredMode === 'json-fallback'` なら `'json-fallback'`。さらに **`provider !== 'openai-compatible'`（`'ollama-local' | 'anthropic' | 'gemini'`）の場合は `configuredMode` が `'auto'` でも `'native-tools'` でも、ワイヤ上でネイティブ `tools` を送信しないため必ず `'json-fallback'` へ整合解決**する。`'openai-compatible'` かつ `'auto' | 'native-tools'` のみ `'native-tools'` を返す。
  - `computeComposerHeightPx(requestedPx, maxViewportHeightPx?)`: 非有限時は `AI_COMPOSER_DEFAULT_HEIGHT_PX`（`72`）を返し、有限時は `[AI_COMPOSER_MIN_HEIGHT_PX (60), effectiveMax]`（`effectiveMax = maxViewportHeightPx ? Math.min(AI_COMPOSER_MAX_HEIGHT_PX (420), Math.max(AI_COMPOSER_MIN_HEIGHT_PX, Math.floor(maxViewportHeightPx * 0.55))) : AI_COMPOSER_MAX_HEIGHT_PX`）へ整数丸めクランプする。
- **その他 Rev.3〜Rev.7 不変条件**: LLM 向けツール結果トリム・決定論的最終要約フォールバック・6 禁止セキュリティ領域・可逆削除提案・リアルタイム活動表示整形・公式操作ヘルプ・URL 正規化・Compaction・ログ検索/スライス/Markdown 整形は 100% 維持する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-12`, `D-14`, `D-16`, `D-19`, `D-22`, `D-24`, `D-33`（型参照および純粋日時検証）, `shokobanHelpKnowledgeBase.ts`。
- **交換境界**: 将来的な UI 改定やツール追加時は単一正本 `TOOL_DEFINITIONS` を更新するだけで JSON Schema・`json-fallback`・システムプロンプトが自動同期される。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ①〜⑥ Rev.4〜Rev.7 記載のとおり。⑦ ツール定義とは別にシステムプロンプトへ手書きでツール一覧を重複管理する案、および非 OpenAI プロバイダで `native-tools` プロンプトのまま `tools` を送らない現行不整合を放置する案。⑧ AI 相談ツールから相対日時表現を除外し、日付不明出来事をすべて `occurredAt` 空欄＋手動エッジ任せにする案。
- **棄却理由**: ⑦ 実利用で「1 ノードに複数出来事が詰め込まれる」「原文が勝手に改変される」「複数日付のどれを入れるかブレる」「新規人物と新規出来事を同一ターンで紐づけられない」「Gemini 等でツール呼び出しが空振りする」問題が発生したため、v2.0 Rev.8（`REQ-160`, `REQ-161`, `REQ-162`）で単一正本からの自動生成・`tempId`・トポロジカル適用・プロバイダ別モード解決・ラウンド上限 8/20 を純粋契約化した。⑧ 利用者が「契約締結と督促の間くらい」と相談した際に AI が日付捏造せずそのまま `temporalExpression` へ構造化提案できるよう、v2.3 Rev.9（`REQ-170`, `REQ-173`）で `propose_create_node`/`propose_update_node` への `temporalExpression` 受理検証・`tempId` 参照解決・プロンプト指針を追加した。
- **v2.3 Rev.9 Phase 3 リファクタリング記録（F-02 解消）**: `temporalExpression` 内の `{ kind: 'entity', refId }` について、自己参照・空 ID・暦日逆転は `INVALID_INPUT` で厳格拒否しつつ、マップ未配置の既存 9 種レコード参照が `existingNodeIds` 不在で `NOT_FOUND` 誤拒否されない検証境界を明文化した。

## 6. ステータス（v2.3 Rev.9）
- **現在フェーズ**: v2.3 Rev.9 Phase 10 検収済（Phase 11 原本仕様書統合完了）。
