# IF定義書: B-08 ByoAiClient (Rev.5)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-08`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-ai`
- **目標契約ファイル**: `src/adapters/ai/byoAiClient.contract.ts`
- **選択理由**: 利用者自身のローカル LLM（Ollama / LM Studio 等）およびクラウド AI（OpenAI / Anthropic / Gemini / OpenRouter 等）のプロトコル差異（ネイティブ `tools` ワイヤ対応可否、推論モデルの `reasoning_content`、マルチパート `content` 配列、`tool_calls` 伴う空 `content: null` 仕様等を含む）を吸収しつつ、SSRF 検証と開発者キー非共有を強制するため。
- **責務の要約**: 利用者登録済の任意 AI（ローカル LLM 直接 / クラウド AI 直接または `/api/ai/relay` 経由）へ単発完了・マルチターン＋OpenAI `tools` 対話・4 段階接続診断テスト・プロバイダ別ネイティブ `tools` 対応判定（`supportsNativeToolCalling`）を実行し、プロファイル別タイムアウト・`maxTokens`・リレー `timeoutMs` 転送・外部 `AbortSignal` 中断（`ABORTED`）・OpenAI 互換メッセージ厳格シリアライズおよび `reasoningText` / `truncatedByTokenLimit` 正規化を処理する。
- **非責務 (Non-Responsibilities)**:
  - 開発者 API キーの組み込み・フォールバック利用（全面禁止）
  - 仮名化置換・トークン往復復元・残存 PII 検知（`D-19` の責務）
  - BYO-AI 未登録時のオフライン定型チェックリスト判定（`D-22`, `O-04` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface LocalLlmProfile {
  readonly profileId: string;
  readonly transport: 'browser-direct-local';
  readonly provider: 'ollama-local' | 'openai-compatible';
  readonly endpointUrl: string;
  readonly model: string;
  readonly apiKey?: string;
  readonly timeoutSeconds?: number; // 既定 300 秒（15..1800）
  readonly temperature?: number;
  readonly maxTokens?: number | null;
  readonly toolCallMode?: AiToolCallMode;
  readonly maxToolRounds?: number;
  readonly contextWindowMessages?: number;
  readonly customSystemNote?: string;
}

export interface CloudByoAiProfile {
  readonly profileId: string;
  readonly transport: 'cloud-direct' | 'zero-log-relay';
  readonly provider: 'openai-compatible' | 'anthropic' | 'gemini';
  readonly endpointUrl: string;
  readonly model: string;
  readonly apiKey: string; // 利用者自身の金庫内暗号化保存値（必須）
  readonly timeoutSeconds?: number; // 既定 120 秒（15..600）
  readonly temperature?: number;
  readonly maxTokens?: number | null;
  readonly toolCallMode?: AiToolCallMode;
  readonly maxToolRounds?: number;
  readonly contextWindowMessages?: number;
  readonly customSystemNote?: string;
}

export type ByoAiProfile = LocalLlmProfile | CloudByoAiProfile;

export const MAX_BYO_AI_INLINE_IMAGE_BYTES = 2_621_440 as const; // 2.5 MiB（Base64化+JSON込みで A-02 4MiB リレー上限内に収める）

export interface ByoAiInlineImageInput {
  readonly mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  readonly base64Data: string; // 生 Base64（data:... プレフィックス不可・空白不可・デコード後 1..2,621,440 バイト）
}

export interface B08ByoAiCompletionRequest {
  readonly profile: ByoAiProfile;
  readonly systemInstruction: string;
  readonly maskedUserPrompt: string;
  readonly inlineImage?: ByoAiInlineImageInput;
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export interface ByoAiToolFunctionSpec {
  readonly name: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
}

export interface ByoAiToolCall {
  readonly id: string;
  readonly name: string;
  readonly rawArgumentsJson: string;
}

export type ByoAiChatMessage =
  | { readonly role: 'system'; readonly content: string }
  | { readonly role: 'user'; readonly content: string }
  | {
      readonly role: 'assistant';
      readonly content: string;
      readonly toolCalls?: readonly ByoAiToolCall[];
    }
  | {
      readonly role: 'tool';
      readonly toolCallId: string;
      readonly toolName: string;
      readonly content: string;
    };

export interface B08ByoAiChatRequest {
  readonly profile: ByoAiProfile;
  readonly messages: readonly ByoAiChatMessage[];
  readonly tools?: readonly ByoAiToolFunctionSpec[];
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export interface B08ByoAiChatResponse {
  readonly text: string;
  readonly toolCalls: readonly ByoAiToolCall[];
  readonly finishReason?: string;
  readonly nativeToolsSupported: boolean;
  readonly reasoningText?: string;
  readonly truncatedByTokenLimit?: boolean;
}

export type ByoAiToolsProbeStatus =
  | 'native-supported'
  | 'json-fallback-recommended'
  | 'skipped';

export interface ByoAiConnectionStageResult {
  readonly ok: boolean;
  readonly detail: string;
  readonly httpStatus?: number;
}

export interface ByoAiConnectionTestRequest {
  readonly profile: ByoAiProfile;
  readonly currentPageProtocol?: 'https:' | 'http:';
  readonly probeTools?: boolean;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export interface ByoAiConnectionTestReport {
  readonly overallStatus: 'ok' | 'partial' | 'failed';
  readonly normalizedBaseUrl: string;
  readonly suggestedV1BaseUrl?: string;
  readonly stages: {
    readonly urlNormalization: ByoAiConnectionStageResult;
    readonly modelsProbe: ByoAiConnectionStageResult;
    readonly chatCompletionProbe: ByoAiConnectionStageResult;
    readonly toolsProbe: ByoAiConnectionStageResult;
  };
  readonly availableModels: readonly string[];
  readonly configuredModelFound: boolean | null;
  readonly latencyMs: number | null;
  readonly replyPreview?: string;
  readonly toolsSupport: ByoAiToolsProbeStatus;
  readonly diagnostic?: AiConnectionDiagnostic;
}

export const BYO_AI_NATIVE_TOOL_PROVIDERS: readonly ByoAiProfile['provider'][] = [
  'openai-compatible',
] as const;

export interface ByoAiClient {
  complete(request: B08ByoAiCompletionRequest): Promise<Result<{ readonly text: string; readonly finishReason?: string }>>;
  completeChat?(request: B08ByoAiChatRequest): Promise<Result<B08ByoAiChatResponse>>;
  testConnection?(request: ByoAiConnectionTestRequest): Promise<Result<ByoAiConnectionTestReport>>;
  supportsNativeToolCalling?(provider: ByoAiProfile['provider']): boolean;
}
```
- **入力 (Inputs)**: 判別共用体 `ByoAiProfile`（ローカル直接 / クラウド直接 / ゼロログリレー、任意の推論・タイムアウト設定付）、単発完了要求（`B08ByoAiCompletionRequest`）、マルチターン＋ツール要求（`B08ByoAiChatRequest`）、接続テスト要求（`ByoAiConnectionTestRequest`）。各要求は任意 `maxTokens`・`timeoutMs`・外部キャンセル用 `signal?: AbortSignal` を受け取る。
- **出力 (Outputs)**: 単発応答テキスト、マルチターン応答＋`toolCalls`＋`nativeToolsSupported`＋任意 `reasoningText`/`truncatedByTokenLimit`、4 段階接続診断レポート（`ByoAiConnectionTestReport`）、およびプロバイダ別ネイティブ `tools` 対応可否（`supportsNativeToolCalling` boolean）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空プロンプト、空 `messages` 配列、空モデル名、空 `apiKey`（クラウド時）、非対応 `inlineImage.mimeType`、不正 `inlineImage.base64Data`、正の有限整数でない `maxTokens`（`field: 'maxTokens'`）、正の有限数値でない `timeoutMs`（`field: 'timeoutMs'`）。
  - `SIZE_LIMIT_EXCEEDED`: `inlineImage` のデコード後バイトサイズが上限（`2,621,440` バイト）を超過した場合。
  - `SSRF_BLOCKED`: `D-31` による不正エンドポイント遮断。
  - `ABORTED`: 呼び出し元の `request.signal` が中断（`signal.aborted === true`）された場合（`TIMEOUT` と厳密に区別する）。
  - `AUTHENTICATION_FAILED`（401/403）/ `QUOTA_EXCEEDED`（429）/ `TIMEOUT` / `UNSUPPORTED_FORMAT` / `EXTERNAL_IO_ERROR`。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- プロンプトが `D-19` により仮名化・残存 PII 確認済であり、外部クラウド送信時はユーザーの送信承認を得ていること（画像添付時は必要に応じて黒塗り焼込済 PNG が渡されること）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 送信前に必ず `D-31` でエンドポイント URL を検証する：`transport === 'browser-direct-local'` は `validateBrowserDirectLocalLlmUrl`、`transport === 'cloud-direct'` および `'zero-log-relay'` は `validateRelayTargetUrl` を適用する。
- **既定タイムアウト・リレー転送・外部中断（Rev.3・`REQ-108`）**:
  - 実効タイムアウト（ms）の優先順位：① `request.timeoutMs`、② `profile.timeoutSeconds * 1000`、③ `deps.defaultTimeoutMs`、④ 既定値（`profile.transport === 'browser-direct-local'` なら `300_000ms`［300 秒］、クラウドなら `120_000ms`［120 秒］）。`request.timeoutMs` が指定時に正の有限数値でない場合（`<= 0` / `NaN` / `Infinity`）は `INVALID_INPUT`（`field: 'timeoutMs'`）で拒否する。
  - `transport === 'zero-log-relay'` で `/api/ai/relay` へ転送する際、JSON ペイロードへ実効 `timeoutMs`（`A-02` 上限 `300_000ms` 以下へクランプ）を含めて送信する。
  - `request.maxTokens`（未指定時は `profile.maxTokens ?? undefined`）が指定された場合は正の有限整数であることを検証し（違反は `INVALID_INPUT`, `field: 'maxTokens'`）、プロバイダ別フィールド（OpenAI 互換 `max_tokens` / Anthropic `max_tokens` / Gemini `generationConfig.maxOutputTokens` / Ollama `options.num_predict`）へ反映する。
  - 内部タイムアウト `AbortController` と外部 `request.signal` を合成し、外部 `request.signal` の発火（開始前から既に `aborted` の場合を含む）時は `TIMEOUT` ではなく必ず `err('ABORTED', ...)` を返す。リスナーは `finally` で確実に解除しメモリリークさせない。
- `inlineImage` 指定時は以下を決定論的に検証したうえで、プロバイダ固有ペイロード（OpenAI 互換 / Gemini / Anthropic / Ollama）へマッピングする：
  1. `mimeType` が `'image/png' | 'image/jpeg' | 'image/webp'` のいずれかであること（違反は `INVALID_INPUT`）。
  2. `base64Data` が `data:` プレフィックス・空白・改行を含まない正規 Base64（`/^[A-Za-z0-9+/]+={0,2}$/` かつ `length % 4 === 0`）であり、デコード後バイト長が `>= 1` であること（違反は `INVALID_INPUT`）。
  3. デコード後バイト長 `<= 2,621,440`（2.5 MiB）であること（超過は `SIZE_LIMIT_EXCEEDED`）。
- `completeChat` は OpenAI 互換（ローカル/クラウド）において `D-35.normalizeOpenAiEndpointUrl` で正規化した `chatCompletionsUrl` へ `messages` および任意 `tools` を送信する（`ollama-local` は指定 `endpointUrl` そのままへ `stream: false` で送信）。`tools` 送信に対し HTTP 400 / 422 が返却された場合、`tools` 除外フォールバック再送を 1 回のみ自動試行し、成功時は `nativeToolsSupported: false` で応答を返す。
- **OpenAI 互換メッセージシリアライズ・マルチパート応答・推論トークン安全抽出（Rev.4・`REQ-153`）**:
  - 履歴メッセージのシリアライズ時、`role === 'assistant'` かつ `toolCalls.length > 0` で本文 `content` が空（空白のみ含む）の場合は、OpenAI 互換 API 仕様に準拠して `content: null` と `tool_calls` をシリアライズする（空文字列 `""` の誤送信による後続ターン拒否・空応答を防止する）。
  - `choices[0].message.content` が配列（マルチパート `[{ type: 'text', text: '...' }, ...]`）として返却された場合は全テキストパートを結合して `content` へ抽出する。
  - `choices[0].message.reasoning_content` / `reasoning`（推論特化モデル向け拡張フィールド）が存在する場合は `reasoningText` へ構造化返却し、`finish_reason === 'length'` の場合は `truncatedByTokenLimit: true` を設定する。本文 `text`・`toolCalls` ともに空でも `reasoningText` が存在する場合は `UNSUPPORTED_FORMAT` に倒さず `ok({ text: '', toolCalls: [], reasoningText, truncatedByTokenLimit, nativeToolsSupported, finishReason })` を返し、上位オーケストレータ（`O-04`）が追撃リクエストや再案内を安全に判断できるようにする。
- `testConnection` は事前に `D-31` SSRF 検証および `profile` 基本検証を行い、4 段階診断を順次実行して `D-35.diagnoseConnectionFailure`（実効 `timeoutSeconds` 連携）付き `ok(ByoAiConnectionTestReport)` を返却する（外部 `signal` 中断時は `err('ABORTED', ...)` を返す）。
- **プロバイダ別ネイティブ `tools` 対応判定（Rev.5・`REQ-161`）**: `supportsNativeToolCalling(provider)` は `BYO_AI_NATIVE_TOOL_PROVIDERS`（現行 `['openai-compatible']`）に含まれる場合のみ `true` を返し、`'ollama-local' | 'anthropic' | 'gemini'` に対しては `false` を返す。`completeChat` で非 OpenAI 互換プロバイダが呼ばれた場合も `nativeToolsSupported: false` を明示返却する。
- `apiKey` および `inlineImage.base64Data` をエラーメッセージ・例外・診断レポート・コンソールへ一切出力しない。
- 各プロバイダ（OpenAI互換 / Anthropic / Gemini / Ollama）の応答 JSON 構造を単一契約へ正規化し、応答本文・`toolCalls`・`reasoningText` がすべて欠落している場合のみ `UNSUPPORTED_FORMAT` を返す。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-31`（`RelayUrlSecurityPolicy`）、`D-35`（`AiConsultantToolEngine`）。
- **交換境界**: 将来的に Gemini / Anthropic / Ollama 向けネイティブ Function Calling ワイヤ送信を実装した場合は `BYO_AI_NATIVE_TOOL_PROVIDERS` と `supportsNativeToolCalling` を更新する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ①〜⑤ Rev.2〜Rev.4 記載のとおり。⑥ 非 OpenAI 互換プロバイダのワイヤ能力を暗黙仕様のまま放置し、`O-04` が `native-tools` プロンプトで送信してしまう設計。
- **棄却理由**: ⑥ ツール定義がワイヤに載らないのにシステムプロンプトがネイティブツール前提になるためモデルがツールを全く呼べない不整合が生じていたため、Rev.5 で能力判定を明示契約化した。

## 6. ステータス（v2.0 Rev.5）
- **現在フェーズ**: v2.0 Rev.5 Phase 9 検収済。
