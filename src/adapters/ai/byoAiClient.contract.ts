/**
 * IF契約 B-06: ByoAiClient
 * 参照IF定義書: docs/interfaces/B06-byo-ai-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type {
  AiConnectionDiagnostic,
  AiToolCallMode,
} from '../../domain/ai/aiConsultantToolEngine.contract';
import type { ClockPort, Result as CommonResult } from '../../domain/common/contracts';
import type { PseudonymRule, Result } from '../../domain/contracts';
import type { HttpFetchPort } from '../storage/googleDriveClient.contract';

export interface RegisteredAiProfile {
  readonly id: string;
  readonly label: string;
  readonly kind: 'local-openai' | 'cloud-openai' | 'browser-local-rules';
  readonly baseUrl: string;
  readonly model: string;
  readonly apiKey?: string;
  readonly timeoutSeconds?: number;
  readonly temperature?: number;
  readonly maxTokens?: number | null;
  readonly toolCallMode?: AiToolCallMode;
  readonly maxToolRounds?: number;
  readonly contextWindowMessages?: number;
  readonly customSystemNote?: string;
}

export interface ByoAiCompletionRequest {
  readonly profile: RegisteredAiProfile;
  readonly systemPrompt: string;
  readonly userPrompt: string;
  readonly pseudonymizeBeforeSend: boolean;
  readonly pseudonymRules: readonly PseudonymRule[];
}

export interface ByoAiCompletionResponse {
  readonly responseText: string;
  readonly maskedPromptSent: string;
  readonly residualWarnings: readonly string[];
}

export interface ByoAiClientDeps {
  readonly fetchFn?: HttpFetchPort;
}

export interface ByoAiClientContract {
  runCompletion(params: ByoAiCompletionRequest): Promise<Result<ByoAiCompletionResponse>>;
}

/**
 * IF契約 B-08（Rev.5）: ByoAiClient
 * 参照IF定義書: docs/interfaces/B08-byo-ai-client.md
 * 所属抽象層: pure-logic-boundary (adapters-ai)
 * Rev.5 (REQ-161):
 * - ネイティブ `tools` ワイヤ送信対応プロバイダ集合（`BYO_AI_NATIVE_TOOL_PROVIDERS`）および判定契約 `supportsNativeToolCalling` を明文化し、非 OpenAI 互換プロバイダ（Gemini/Anthropic/Ollama）での空振り抑止を保証。
 */
export interface LocalLlmProfile {
  readonly profileId: string;
  readonly transport: 'browser-direct-local';
  readonly provider: 'ollama-local' | 'openai-compatible';
  readonly endpointUrl: string;
  readonly model: string;
  readonly apiKey?: string;
  readonly timeoutSeconds?: number;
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
  readonly apiKey: string;
  readonly timeoutSeconds?: number;
  readonly temperature?: number;
  readonly maxTokens?: number | null;
  readonly toolCallMode?: AiToolCallMode;
  readonly maxToolRounds?: number;
  readonly contextWindowMessages?: number;
  readonly customSystemNote?: string;
}

export type ByoAiProfile = LocalLlmProfile | CloudByoAiProfile;

export const BYO_AI_NATIVE_TOOL_PROVIDERS: readonly ByoAiProfile['provider'][] = [
  'openai-compatible',
] as const;

export const MAX_BYO_AI_INLINE_IMAGE_BYTES = 2_621_440 as const;

export interface ByoAiInlineImageInput {
  readonly mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  readonly base64Data: string;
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

export type ByoAiToolsProbeStatus = 'native-supported' | 'json-fallback-recommended' | 'skipped';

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

export interface B08ByoAiClientDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly relayEndpointUrl?: string;
  readonly defaultTimeoutMs?: number;
  readonly clock?: ClockPort;
}

export interface ByoAiClient {
  complete(
    request: B08ByoAiCompletionRequest,
  ): Promise<CommonResult<{ readonly text: string; readonly finishReason?: string }>>;
  completeChat?(request: B08ByoAiChatRequest): Promise<CommonResult<B08ByoAiChatResponse>>;
  testConnection?(
    request: ByoAiConnectionTestRequest,
  ): Promise<CommonResult<ByoAiConnectionTestReport>>;
  supportsNativeToolCalling?(provider: ByoAiProfile['provider']): boolean;
}
