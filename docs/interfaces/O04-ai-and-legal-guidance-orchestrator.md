# IF定義書: O-04 AiAndLegalGuidanceOrchestrator (Rev.9)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `O-04`
- **所属抽象層**: `orchestrator`
- **プロジェクトサブ層**: `orchestrators`
- **目標契約ファイル**: `src/orchestrators/aiAndLegalGuidanceOrchestrator.contract.ts`
- **選択理由**: オフライン定型事件類型チェック・金庫外独立グローバル e-Gov 全 4 種 API の Cache-First・BYO-AI 9 大気づき分析・対話型 AI 相談（27 種 MCP 型ツール・**非 OpenAI 互換プロバイダの初回 `json-fallback` 自動整合・`existingEdges` 確実伝播・同一ターン並列ツール群の `tempId` 先行収集検証・`maxToolRounds` 既定 8 / 上限 20**・LLM 向けツール結果トリム・ターン跨ぎ `verifiedLawContexts` 引き継ぎ・必須最終合成ターン＋決定論的フォールバック・リアルタイム活動通知・3 段階安全策）・BYO-AI OCR・Markdown Canvas 差分協働の実行制御を明示調停するため。
- **責務の要約**: 定型事件類型オフラインチェック、e-Gov 全 4 種 API の金庫外独立グローバル Cache-First 取得およびローカルキャッシュ管理、BYO-AI 接続診断・9 大気づき分析・対話型 AI 相談（27 ツール・プロバイダ別実効ツールモード整合・同一ターン `tempId` 並列解決・`existingEdges` 重複抑止・仮名往復復元・ターン跨ぎ検証済法令引き継ぎ・最終合成保証・リアルタイム活動通知）・BYO-AI OCR・Markdown Canvas 差分協働を調停する。
- **非責務 (Non-Responsibilities)**:
  - 仮名置換・Diff 算出・法令 XML 正規化・チェックリスト/裁判所検索・内容証明規格検証・AI ツール検証＆活動文言整形・安全 Markdown AST 変換・URL SSRF 検証の直接実装（`D-10`, `D-19`, `D-21`, `D-22`, `D-24`, `D-31`, `D-35`, `D-36` へ委譲）
  - e-Gov HTTP 通信・BYO-AI HTTP 通信・ローカルキャッシュ永続化（`B-02`, `B-07`, `B-08` へ委譲）
  - 裁判所提出 PDF/Excel/mints ZIP/書面＆e内容証明ファイル出力/組織図出力および限定 E2EE 共有（`O-06` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type CanonicalAiInsightMode =
  | 'timeline-contradiction'          // ① 時系列・証跡矛盾
  | 'missing-evidence'                // ② 立証不足
  | 'contract-clause-risk'            // ③ 契約特約リスク
  | 'uncollected-and-limitation-risk' // ④ 未回収・時効リスク
  | 'opponent-complaint-issues'       // ⑤ 相手方訴状の争点＆認否候補抽出
  | 'audio-transcript-draft'          // ⑥ 音声反訳ドラフト
  | 'lawyer-consultation-questions'   // ⑦ 整理方針・弁護士相談質問リスト
  | 'fact-vs-speculation'             // ⑧ 事実と推測の分離チェック
  | 'objective-rewrite';              // ⑨ 感情表現の客観的書き換え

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
  ): Promise<Result<{
    readonly hits: readonly EgovLawSearchHit[];
    readonly fromOfflineCache: boolean;
    readonly cachedAtIso?: string;
    readonly isStale?: boolean;
  }>>;
  searchEgovLawKeyword(
    keyword: string,
    options?: { readonly limit?: number; readonly forceRefresh?: boolean },
  ): Promise<Result<{
    readonly hits: readonly EgovKeywordSearchHit[];
    readonly fromOfflineCache: boolean;
    readonly cachedAtIso?: string;
    readonly isStale?: boolean;
  }>>;
  fetchEgovLawDocument(
    lawId: string,
    options?: { readonly forceRefresh?: boolean },
  ): Promise<Result<{
    readonly document: NormalizedLawDocument;
    readonly fromOfflineCache: boolean;
    readonly cachedAtIso?: string;
    readonly isStale?: boolean;
  }>>;
  fetchEgovLawRevisions(
    lawId: string,
    options?: { readonly forceRefresh?: boolean },
  ): Promise<Result<{
    readonly revisions: readonly LawRevisionSummary[];
    readonly fromOfflineCache: boolean;
    readonly cachedAtIso?: string;
    readonly isStale?: boolean;
  }>>;
  listEgovCacheEntries(
    kind?: EgovCacheEntryKind,
  ): Promise<Result<readonly EgovCacheEntryRecord[]>>;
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
  }): Promise<Result<{
    readonly hunks: readonly CanvasDiffHunk[];
    readonly visualDiffLines: readonly CanvasVisualDiffLine[];
    readonly proposedMarkdown: string;
    readonly citationValidation: CitationValidationReport;
    readonly residualPiiWarnings: readonly ResidualPiiWarning[];
    readonly updatedConversationHistory: readonly CanvasConversationTurn[];
  }>>;
}
```
- **入力 (Inputs)**: 対象事案 ID、法令名/条文本文検索キーワードまたは法令 ID、BYO-AI 接続テスト対象プロファイル、対話型 AI 相談ターン入力（`AiConsultantTurnInput`）、AI 分析種別（9 大気づき・検証モード含む）・対象テキスト・任意プロファイル ID、判別共用体ソース付 BYO-AI OCR 入力（`ByoAiOcrInput`）、Canvas 推敲指示および任意マルチターン対話履歴（`conversationHistory`）。各 AI 呼び出しは任意 `signal?: AbortSignal` を受け取る。
- **出力 (Outputs)**: 定型チェックリスト評価、9 大気づき・検証モード仕様一覧、e-Gov 法令名検索/本文キーワード検索ヒット・正規化済法令本文・改正履歴一覧、4 段階接続診断レポート（`ByoAiConnectionTestReport`）、対話型 AI 相談結果（`AiConsultantTurnOutcome`：応答本文・ツール実行トレース・書込提案一覧・実効ツールモード `effectiveToolMode`・決定論要約フォールバック有無 `usedDeterministicSynthesisFallback`・e-Gov 検証済法令 ID ＆ `verifiedLawContexts`・残存 PII 警告・更新済履歴）、判別共用体 `ByoAiAnalysisOutcome` / `ByoAiOcrOutcome`、Canvas 差分ハンク＋赤/緑ビジュアル差分行＋引用整合検証＋残存 PII 警告＋更新後対話履歴。
- **想定内エラー (Result Errors)**:
  - `AUTHORIZATION_DENIED`: 金庫ロック中での実行試行、外部 AI 送信確認モーダル未承認（`isExternalAiSendApproved(profile.profileId) === false`）。
  - `INVARIANT_VIOLATION`: オンライン時の `fetchEgovLawRevisions` / `searchEgovLawKeyword` / `testByoAiProfileConnection` / `runAiConsultantTurn` で必要なアダプタ口が未実装かつフォールバック不可の場合。
  - `ABORTED`: 呼び出し元の `signal` により利用者中断された場合（Compaction 要約時も中断時はフォールバックへ握りつぶさず `ABORTED` を返す）。
  - `SSRF_BLOCKED` / `SIZE_LIMIT_EXCEEDED` / `INVALID_INPUT` / `NOT_FOUND` / `TIMEOUT` / `EXTERNAL_IO_ERROR`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（本オーケストレータが判定する条件）
- BYO-AI プロファイルが登録されているか（`profileId` 省略かつ既定プロファイル未登録時のみ `masked-prompt-fallback` と `D-22` オフラインチェックへ安全フォールバック。明示指定された `profileId` が不在なら `NOT_FOUND`）。
- 外部クラウド AI 送信の確認モーダル承認が完了しているか（`runByoAiAnalysis`・`runByoAiOcr`・`proposeCanvasDiffWithAi` のすべてで、外部クラウド AI 送信時は `context.isExternalAiSendApproved(profile.profileId)` 承認を必須とし、ローカル LLM `transport === 'browser-direct-local'` は外部通信なしとして直行可）。
- ネットワーク疎通可否と `B-02` 公開法令キャッシュの有無。

### 3.2 内部不変条件（連携で保証する条件）
- 外部クラウド AI 送信時は `runByoAiAnalysis`・`runByoAiOcr`・`proposeCanvasDiffWithAi` のすべてで必ず `D-31` によるエンドポイント SSRF 検証と確認モーダル承認ゲートを通過したうえ、`D-19.tokenizeForAiRoundTrip` で対話履歴・指示・本文・OCR 下書きすべてを仮名化し、応答後に `D-19.restoreAiTokens` で復元する（生実名の無確認外部送信ゼロ）。
- `listCanonicalAiInsightModes` は仕様準拠の 9 大気づき・検証モード（①時系列・証跡矛盾、②立証不足、③契約特約リスク、④未回収/時効リスク、⑤相手方訴状の争点＆認否候補抽出、⑥音声反訳ドラフト、⑦整理方針・弁護士相談質問リスト、⑧事実と推測の分離チェック、⑨感情表現の客観的書き換え：`REQ-127`）を欠落・差し替えなく順序 1〜9 で返し、すべての `systemPromptDirective` に弁護士法 72 条非弁禁止制約を含める。
- `runByoAiAnalysis` はトリム後空の `sourceText` または未知の `taskKind` を `INVALID_INPUT` で拒否する。`taskKind` が 9 大 `CanonicalAiInsightMode` のいずれかである場合、対応する `AiInsightModeDescriptor.systemPromptDirective` をオンライン AI 送信の `systemInstruction` およびプロファイル未登録時の `masked-prompt-fallback` ヘッダ双方へ必ず組み込む（旧互換タスクキー `'risk-and-contradiction' | 'law-plain-explanation'` も維持）。
- e-Gov 全 4 種 API（`searchEgovLaws` / `searchEgovLawKeyword` / `fetchEgovLawDocument` / `fetchEgovLawRevisions`）の取得・キャッシュ・オフライン時期限超過フォールバック規則は、下段「金庫外独立グローバル e-Gov 全 4 種 API Cache-First ＆ローカルキャッシュ管理（Rev.8・`REQ-152`）」に一本化する（`fetchEgovLawDocument` 成功時は既存互換のため `B-02.putPublicLawCache` および `B-02.putEgovCacheEntry` の双方へ暗号化金庫外領域として保存する）。
- `proposeCanvasDiffWithAi` の厳密契約：
  - トリム後空の `instruction` および不正な `conversationHistory` 要素（`role` が `'user' | 'assistant'` 以外、またはトリム後空の `content` / `createdAtIso`）を `INVALID_INPUT` で拒否する。
  - 送信前に、`conversationHistory`（時系列 `[user]` / `[assistant]` 整形）・`instruction`・対象文書本文 `baseMarkdown` の 3 要素を一括結合して `D-19.tokenizeForAiRoundTrip(combinedPayload, snapshot.pseudonymRules)` へ通し、全履歴・指示・本文の実名を一貫トークンへ置換するとともに全 3 要素に対する `residualPiiWarnings` を収集してから `B-08` へ送信する。
  - 応答を `D-19.restoreAiTokens` で復元した `proposedMarkdown` に対し、`D-10.computeHunks`・`D-10.buildVisualDiffLines`・`D-10.validateCitations` を実行する。
  - `updatedConversationHistory` は入力配列を破壊せず新規配列として `[...(conversationHistory ?? []), { role: 'user', content: instruction.trim(), createdAtIso: nowIso }, { role: 'assistant', content: summary, createdAtIso: nowIso }]` を返す（`summary` にはハンク件数・未解決引用件数等の要約を含める）。
- `runByoAiOcr` の厳密契約：
  - 事前検証：①金庫ロック中なら `AUTHORIZATION_DENIED`、②トリム後空の `caseId` / `evidenceId` または `sourceKind === 'text-only' | 'image-and-text'` 時のトリム後空 `localDraftText` は `INVALID_INPUT`、③対象事案不在は `NOT_FOUND`。
  - 未黒塗り画像警告の独立分離：`source.sourceKind !== 'text-only'` かつ `source.imageRedactionState === 'unredacted-original'` の場合、`imagePrivacyWarnings` へ未黒塗り原本画像の外部送信リスク警告文を必ず格納する（`D-19` の純粋テキスト `residualPiiWarnings` とは型・配列を分離し、`'redacted-burn-in'` または `'text-only'` 時は `imagePrivacyWarnings: []`）。
  - プロファイル解決：`profileId` が明示指定（トリム後非空）されて `context.getAiProfile(profileId)` が `null` の場合は `NOT_FOUND` を返す。`profileId` 未指定かつ `context.getAiProfile()` が `null` の場合のみ、`D-19.tokenizeForAiRoundTrip` で仮名化した OCR 校正プロンプトを `kind: 'masked-prompt-fallback'`（`residualPiiWarnings`, `imagePrivacyWarnings` 付）として返す。
  - 実行手順：外部クラウド AI（`transport !== 'browser-direct-local'`）送信時は必ず `context.isExternalAiSendApproved(profile.profileId)` を先頭検証（未承認は `AUTHORIZATION_DENIED`）し、`D-31` SSRF 検証を通過させたうえで、`localDraftText`（画像単独時は定型 OCR 抽出プロンプト）を `D-19.tokenizeForAiRoundTrip` で仮名化し、`inlineImage` 指定時は `B-08.complete` へ渡す。応答は `D-19.restoreAiTokens` で復元し、必ず `O-05` 進捗報告（開始/完了/失敗）を行う。
- `testByoAiProfileConnection` の厳密契約：金庫ロック中は `AUTHORIZATION_DENIED`、`B-08.testConnection` 未実装時は `INVARIANT_VIOLATION`。`O-05` 進捗報告付きで `B-08.testConnection` を実行し、レポートをそのまま返却する（`apiKey` は進捗ラベルおよび戻り値へ一切露出しない）。
- `runAiConsultantTurn` の厳密契約：
  - 事前検証：①金庫ロック中は `AUTHORIZATION_DENIED`、②トリム後空の `caseId` / `userMessage` は `INVALID_INPUT`、③事案不在または BYO-AI プロファイル不在は `NOT_FOUND`、④ `B-08.completeChat` 未実装時は `INVARIANT_VIOLATION`（`aiConsultantToolEngine` 省略時は標準 `D-35` シングルトンへ自動バインド：F-02）。
  - プライバシー強制：外部クラウド AI（`profile.transport !== 'browser-direct-local'`）時は `context.isExternalAiSendApproved(profile.profileId)` 承認を必須とし、`pseudonymizeBeforeSend: false` が指定されても強制的に `pseudonymized = true`（`D-19` 仮名化往復）を適用する。ローカル LLM 時は `pseudonymizeBeforeSend ?? true` に従う。
  - **プロファイル別推論・タイムアウト設定の正規化と適用（Rev.5・`REQ-108`）**:
    - `D-35.validateAiRuntimeSettings` にプロファイル設定を渡して `ResolvedAiRuntimeSettings`（`timeoutMs`・`temperature`・`maxTokens`・`toolCallMode`・`maxToolRounds`・`contextWindowMessages`・`customSystemNote`）を確定し（検証失敗時は `INVALID_INPUT` 返却）、`runAiConsultantTurn` / `runByoAiAnalysis` / `runByoAiOcr` / `proposeCanvasDiffWithAi` / `compactAiConsultantSession` / `testByoAiProfileConnection` すべてへ `timeoutMs`・`temperature`・`maxTokens`・`signal` を伝播させる。
    - 開始前または待機中に `signal?.aborted === true` が検出された場合は、`B-08` 呼出を抑止して即座に `err('ABORTED', ...)` を返し、`O-05` 進捗タスクを確実に完了/終了状態へ閉じる（未完了タスク残留禁止）。
    - `runAiConsultantTurn` では、`conversationHistory` の末尾 `runtimeSettings.contextWindowMessages` 件のみを送信コンテキストへ投入し、**`D-35.resolveEffectiveToolCallMode({ provider: profile.provider, configuredMode: runtimeSettings.toolCallMode, forceJsonFallback: input.forceJsonFallback })`** により初回ラウンドの実効ツールモードを決定論的に確定し、`outcome.effectiveToolMode` へ記録する（Rev.9・`REQ-161`）：
      1. 実効モードが `'json-fallback'`（`forceJsonFallback === true`、`toolCallMode === 'json-fallback'`、または **`profile.provider !== 'openai-compatible'`［`gemini` / `anthropic` / `ollama-local`］**）の場合：初回から全 27 ツール引数展開済みの `json-fallback` システムプロンプトを使用し、`B-08.completeChat` へ `tools` を渡さず `usedFallbackProtocol: true` で実行する。
      2. 実効モードが `'native-tools'`（`profile.provider === 'openai-compatible'` かつ `toolCallMode === 'native-tools'` または `'auto'`）：初回はネイティブ `tools` を試し、`toolCallMode === 'auto'` かつ `B-08.completeChat` が `nativeToolsSupported: false` を返した場合は後続ラウンドから `json-fallback` へ自動切替する。
    - ツール連鎖ラウンド上限は `runtimeSettings.maxToolRounds`（既定 `8`・範囲 `1..20`、Rev.9 拡張）とする。なお、`buildDeterministicToolSynthesisFallback` へ渡す `reachedMaxToolRounds` は **`toolTrace.length`（個別ツール呼出件数）ではなく実際に消費したラウンド数（`executedRounds >= runtimeSettings.maxToolRounds`）** で厳密判定する（1 ラウンドで 60 件並列呼び出ししても上限到達と誤認させない）。
  - **ツール連鎖ループ（最大 `runtimeSettings.maxToolRounds` ラウンド）**:
    - `D-35.buildConsultantSystemPrompt` に `customSystemNote: runtimeSettings.customSystemNote` を渡してシステムプロンプトを構築する。
    - 読取系 16 ツールを自動実行し、`case_list_nodes` は `offset`/`limit`（既定 `200`・上限 `500`）でスライスした `{ nodes, totalCount, offset, limit, truncated }` を、`case_search` は `limit`（既定 `50`・上限 `200`）でスライスした `{ hits, totalCount, limit, truncated }` を返却する。各ツール実行結果を LLM メッセージ履歴へ返却する際は必ず `D-35.trimToolResultForLlmContext`（上限 `4,000` 文字）で安全トリムする。
    - **同一ターン `tempId` 先行収集 ＆ `existingEdges` 確実伝播（Rev.9・`REQ-161`）**: ターン全体を通じた `pendingTempIds` / `pendingTempActorIds` 集合を保持し、各ラウンドで返却された並列ツール呼び出し配列を検証する前に `propose_create_node` の有効な `tempId`（`nodeKind === 'actor'` なら `pendingTempActorIds` にも登録）を先行収集したうえで、`existingNodeIds`・`existingEvidenceIds`・**`existingEdges: caseReadSnapshot?.existingEdges`**・`pendingTempIds`・`pendingTempActorIds` をすべて `D-35.validateToolCallAndBuildProposal` へ渡す。同一ターン内で既に登録済みの `tempId` を別作成提案が重複宣言した場合は、2 件目以降を `DUPLICATE_ENTITY` 相当として採用せず `toolTrace` へ `status: 'rejected'` を記録し重複解消理由を AI へ返却する。これにより、同一ターン内の新規人物→新規出来事 `involvedActorIds` 紐づけ、新規ノード A→新規ノード B の `connectToNodeId` / `propose_connect_edge` 接続、および既存エッジ重複抑止を確実に貫通させる。
    - **可逆削除提案の 1 ターン上限ガード（`REQ-110`）**: `proposal.safetyTier === 'destructive-soft-delete'` に該当する提案は 1 ターンにつき最大 `AI_MAX_SOFT_DELETE_PROPOSALS_PER_TURN = 3` 件までとし、4 件目以降は `pendingProposals` へ追加せず `toolTrace` へ `status: 'rejected'` を記録して上限超過理由を AI へ返却する。
    - **リアルタイムツール活動通知（`onToolActivity`・Rev.7・`REQ-134`）**:
      - 各ツール呼び出しの開始直前（`phase: 'started'`）および実行完了/提案生成（`phase: 'completed'`）または安全ガード拒否（`phase: 'rejected'`）のタイミングで、`D-35.formatLiveToolActivityMessage` により `{ displayMessage, keyword? }`（`FormattedLiveToolActivity`）を生成する。
      - `pseudonymized === true` 時は `D-19.restoreAiTokens` で `displayMessage` および `keyword`（存在時）内の仮名トークンを復元したうえで `input.onToolActivity?.(activity)` へ通知する（UI 側は現行のライブ仮名モードに応じて `maskText` を適用して描画することで、実名モード時の `PERSON_1` 生露出とライブ仮名モード時の実名漏洩の双方を防止する）。
      - `onToolActivity` コールバック内で例外が送出されても `try/catch` で安全に吸収し、AI 相談ターン本体を中断させない。
      - 既存の事後詳細トレース配列 `toolTrace`（`AiConsultantTurnOutcome.toolTrace`）は 100% 維持し、折りたたみ詳細ログ用途を損なわない。
    - 返却時に `D-19.restoreAiTokens` で本文および全 13 バリアント提案ペイロード内のすべての自然文文字列フィールド（`title` / `description` / `roleLabel` / `label` / `periodNote` / `reason` 等）を復元し、書面/e内容証明は `D-24` で実名再評価する（ただし識別子・日付・列挙フィールド `tempId` / `targetNodeId` / `fromNodeId` / `toNodeId` / `connectToNodeId` / `edgeId` / `evidenceId` / `lawId` / `involvedActorIds` / `endDateYmd` / `dueDateYmd` / `partySide` は仮名置換で破壊せず原値を厳格保持する）。
- **金庫外独立グローバル e-Gov 全 4 種 API Cache-First ＆ローカルキャッシュ管理（Rev.8・`REQ-152`）**:
  - `searchEgovLaws` / `searchEgovLawKeyword` / `fetchEgovLawDocument` / `fetchEgovLawRevisions` はすべて、`B-07` の NFKC 正規化キャッシュキー（`title-search:<normalizedKeyword>:<limit>` / `keyword-search:<normalizedKeyword>:<limit>` / `law-data:<lawId>` / `law-revisions:<lawId>`）を用いて金庫外独立ストア `B-02.getEgovCacheEntry(cacheKey, nowIso)` を先頭照会する（人間検索・AI 検索・全事案で横断共有・非暗号化・同期/バックアップ除外）。
  - `options?.forceRefresh !== true` かつ TTL 有効（`clock.nowMs() - Date.parse(entry.cachedAtIso) <= entry.ttlMs`、検索 30 日・本文 90 日・改正履歴 90 日）であれば、API 通信せず即座に `fromOfflineCache: true, cachedAtIso: entry.cachedAtIso, isStale: false` で返却する。
  - キャッシュ未命中または TTL 超過または `forceRefresh === true` 時はオンラインなら `B-07` を呼び出し、成功結果を `B-02.putEgovCacheEntry`（`EGOV_CACHE_POLICY` 準拠 TTL・LRU 150/80/80）へ保存して `fromOfflineCache: false, cachedAtIso: nowIso, isStale: false` を返す。
  - オフラインまたは `B-07` が `TIMEOUT` / `EXTERNAL_IO_ERROR` で失敗した場合でも、期限切れキャッシュが存在すれば破棄せず `fromOfflineCache: true, cachedAtIso: entry.cachedAtIso, isStale: true` でフォールバック返却する（キャッシュ完全不在時のみ元エラーまたは `EXTERNAL_IO_ERROR` を返す）。
  - `listEgovCacheEntries` / `deleteEgovCacheEntry` / `clearEgovCache` は `B-02` の同名メソッドへ直接委譲し、AI 相談の e-Gov 4 ツール（`egov_search_laws_by_title` / `egov_search_law_keyword` / `egov_get_law_articles` / `egov_get_law_revisions`）も必ずこれら Cache-First 経由で実行する。
- **AI コンサルタントのターン跨ぎ検証済法令引き継ぎ・グローバルキャッシュ補完・最終合成保証・決定論的フォールバック（Rev.8・`REQ-152`, `REQ-153`）**:
  - `runAiConsultantTurn` は `input.verifiedLawContexts` を `D-35.buildConsultantSystemPrompt` へ注入するとともに、当ターン内で `egov_get_law_articles` / `egov_search_laws_by_title` / `egov_search_law_keyword` 等から取得した検証済法令を重複除去マージして `outcome.verifiedLawContexts` へ返却する（UI / ストア層がセッション `AiConsultantSessionRecord.verifiedLawContexts` へ永続化し次ターンへ引き継ぐ）。
  - `create-law-node` 提案時、`lawId` が当セッションの `verifiedLawContexts` または金庫外グローバルキャッシュ（`B-02`）に存在する場合は実在検証を通過させ、本文未取得の検索ヒット由来 `lawId` であれば自動的に `fetchEgovLawDocument`（Cache-First）で本文を補完検証したうえで提案を確定する（未検証の捏造 `lawId` は従来どおり拒否）。
  - `caseReadSnapshot.existingEdges` が渡された場合、`D-35.validateToolCallAndBuildProposal` へ伝播し、完全重複エッジおよび構造単一エッジ重複の拒否と `propose_update_edge` の対象実在検証を有効化する。
  - ツール実行ラウンド完走後に `assistantText` が空のままである場合（ツール実行後にモデルが黙り込んだ場合や `maxToolRounds` 到達時・`reasoningText` のみ返却時）、必ず **1 回だけ `tools: undefined`（ツール無効）の最終回答合成ターン** を実行し、利用者向けの日本語回答本文を生成させる。
  - 最終回答合成ターンでも本文が空（または `truncatedByTokenLimit === true` / 応答抽出不可）であった場合は、エラーで異常終了させず `D-35.buildDeterministicToolSynthesisFallback` で決定論的日本語要約を生成し、`usedDeterministicSynthesisFallback: true` を設定して `ok(outcome)` を返却する（ツール完走後の黙り込みおよび空応答クラッシュの完全根絶）。
- `compactAiConsultantSession` の厳密契約（Rev.5）および全非同期処理での `O-05` 進捗報告不変条件は 100% 維持する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-10`, `D-19`, `D-21`, `D-22`, `D-24`, `D-31`, `D-35`, `B-02`, `B-07`, `B-08`, `O-05`。
- **交換境界**: 将来的に新たな法令データベース API・外部 MCP サーバー・ローカル WebGPU 推論バックエンドを追加する場合に調停手順を交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ①〜⑨ Rev.4〜Rev.8 記載のとおり。⑩ 並列ツール呼び出しを 1 件ずつ先行スキャンせず検証し、同一ターン内 `tempId` 参照を `NOT_FOUND` で落とす設計、および `existingEdges` 伝播漏れ・非 OpenAI プロバイダの不整合送信を放置する案。
- **棄却理由**: ⑩ 1 発言から複数人物・複数出来事・複数エッジを同時提案する際に同一ターン内紐づけができず、また Gemini/Anthropic/Ollama でツール空振りが生じていたため、v2.0 Rev.9（`REQ-161`）で `resolveEffectiveToolCallMode`・`existingEdges` 伝播・`tempId` 先行収集を正式契約化した。

## 6. ステータス（v2.0 Rev.9）
- **現在フェーズ**: v2.0 Rev.9 Phase 9 検収済。
