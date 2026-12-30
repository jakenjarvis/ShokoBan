/**
 * B-06/B-08 ByoAiClient（正規 D-19 PseudonymMappingEngine 直結版）
 * 参照IF定義書: docs/interfaces/B08-byo-ai-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { PseudonymRule as LegacyPseudonymRule, Result } from '../../domain/contracts';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import type { PseudonymRule as CanonicalPseudonymRule } from '../../domain/privacy/pseudonymMappingEngine.contract';
import type {
  ByoAiClientContract,
  ByoAiClientDeps,
  ByoAiCompletionRequest,
  ByoAiCompletionResponse,
} from './byoAiClient.contract';

const AI_TEMPERATURE = 0.2;
const ZERO_LOG_RELAY_ENDPOINT = '/api/ai/relay';
const EMOTIONAL_WORDS = [
  '絶対に許せない',
  '嘘つき',
  '詐欺',
  '悪質',
  '非常識',
  'ふざけるな',
  '最低',
] as const;
const SPECULATION_WORDS = [
  'たぶん',
  'おそらく',
  'だと思う',
  'に違いない',
  'はずだ',
  'らしい',
] as const;

function toCanonicalRules(
  rules: readonly LegacyPseudonymRule[],
): readonly CanonicalPseudonymRule[] {
  return rules.map((r) => ({
    id: r.id,
    sourceText: r.realValue,
    replacementText: r.aliasValue,
    category: r.category === 'bank' ? 'bank-account' : 'other',
    scope: r.scope,
  }));
}

function restoreTextWithRules(text: string, rules: readonly LegacyPseudonymRule[]): string {
  const sorted = [...rules]
    .filter((r) => r.aliasValue.trim().length > 0 && r.realValue.trim().length > 0)
    .sort((a, b) => b.aliasValue.length - a.aliasValue.length);
  let output = text;
  for (const rule of sorted) {
    output = output.split(rule.aliasValue).join(rule.realValue);
  }
  return output;
}

function isLocalOrLanHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1' || lower === '::1') return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
  const m172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(lower);
  if (m172) {
    const second = Number.parseInt(m172[1], 10);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function evaluateBrowserLocalRules(text: string): string {
  const findings: string[] = [];
  const foundEmotion = EMOTIONAL_WORDS.filter((w) => text.includes(w));
  if (foundEmotion.length > 0) {
    findings.push(
      `【感情表現・主観リスク】「${foundEmotion.join('」「')}」が検出されました。裁判官への心証を損ねないよう「〇〇年〇月〇日、相手方は〜と発言した（証拠ID参照）」のような客観的事実表現へ言い換えることを推奨します。`,
    );
  }
  const foundSpec = SPECULATION_WORDS.filter((w) => text.includes(w));
  if (foundSpec.length > 0) {
    findings.push(
      `【事実と憶測の混在】「${foundSpec.join('」「')}」が含まれています。客観的事実と推測を明確に段落分離してください。`,
    );
  }
  if (!/(E-\d+|MSG-\d+|TX-\d+|LAW-\d+)/.test(text)) {
    findings.push(
      '【裏付けID未記載】文中に証跡ID（E- / MSG- / TX- / LAW-）の引用が見当たりません。主張に対応する証拠番号を紐づけてください。',
    );
  }
  if (findings.length === 0) {
    findings.push(
      '【客観性チェック良好】大きな感情表現や憶測語は検出されませんでした。各主張と証拠IDの対応・日付整合を最終確認してください。',
    );
  }
  findings.push(
    '※本チェックはブラウザ内ルール解析による一般整理補助です（弁護士法72条に基づく法的判断は弁護士へご相談ください）。',
  );
  return findings.join('\n\n');
}

export function createByoAiClient(deps: ByoAiClientDeps = {}): ByoAiClientContract {
  const fetchFn = deps.fetchFn ?? ((input, init) => fetch(input, init));

  return {
    async runCompletion(params: ByoAiCompletionRequest): Promise<Result<ByoAiCompletionResponse>> {
      if (!params.userPrompt.trim()) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '解析対象の本文を入力してください。' },
        };
      }

      const canonicalRules = toCanonicalRules(params.pseudonymRules);
      const maskedRes = params.pseudonymizeBeforeSend
        ? pseudonymMappingEngine.applyPseudonyms(params.userPrompt, canonicalRules)
        : null;
      const outputText = maskedRes && maskedRes.ok ? maskedRes.value.outputText : params.userPrompt;
      const residualPiiWarnings =
        maskedRes && maskedRes.ok
          ? maskedRes.value.residualWarnings.map((w) => `${w.kind}: ${w.maskedPreview}`)
          : [];

      if (params.profile.kind === 'browser-local-rules') {
        const rawOut = evaluateBrowserLocalRules(outputText);
        const restored = params.pseudonymizeBeforeSend
          ? restoreTextWithRules(rawOut, params.pseudonymRules)
          : rawOut;
        return {
          ok: true,
          value: {
            responseText: restored,
            maskedPromptSent: outputText,
            residualWarnings: residualPiiWarnings,
          },
        };
      }

      let parsedBase: URL;
      try {
        parsedBase = new URL(params.profile.baseUrl);
      } catch {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'AIエンドポイントURLの形式が不正です。' },
        };
      }

      if (params.profile.kind === 'local-openai') {
        if (!isLocalOrLanHost(parsedBase.hostname)) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message:
                'ローカルLLMプロファイルには localhost / 127.0.0.1 / LAN内IPのみ指定できます。',
            },
          };
        }
      } else {
        if (parsedBase.protocol !== 'https:') {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: 'クラウドAIエンドポイントはHTTPSのみ許可されます。',
            },
          };
        }
        if (!params.profile.apiKey?.trim()) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: 'ご自身のクラウドAI APIキーを設定画面から登録してください。',
            },
          };
        }
      }

      const endpoint = `${params.profile.baseUrl.replace(/\/+$/, '')}/chat/completions`;
      const payload = {
        model: params.profile.model,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: outputText },
        ],
        temperature: AI_TEMPERATURE,
      };

      try {
        const res =
          params.profile.kind === 'local-openai'
            ? await fetchFn(endpoint, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(params.profile.apiKey
                    ? { Authorization: `Bearer ${params.profile.apiKey}` }
                    : {}),
                },
                body: JSON.stringify(payload),
              })
            : await fetchFn(ZERO_LOG_RELAY_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  targetUrl: endpoint,
                  method: 'POST',
                  headers: { Authorization: `Bearer ${params.profile.apiKey}` },
                  body: payload,
                }),
              });

        if (!res.ok) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: `AI呼び出しエラー (${res.status})` },
          };
        }
        const rawJson = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
          error?: { message?: string };
        };
        const content = rawJson.choices?.[0]?.message?.content;
        if (!content) {
          return {
            ok: false,
            error: {
              code: 'PARSE_FAILED',
              message: rawJson.error?.message || 'AI応答本文が空でした。',
            },
          };
        }
        const restored = params.pseudonymizeBeforeSend
          ? restoreTextWithRules(content, params.pseudonymRules)
          : content;

        return {
          ok: true,
          value: {
            responseText: restored,
            maskedPromptSent: outputText,
            residualWarnings: residualPiiWarnings,
          },
        };
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message:
              'AI接続に失敗しました。ローカルLLMの起動・CORS設定、または登録APIキーとネットワークを確認してください。',
          },
        };
      }
    },
  };
}

export const defaultByoAiClient = createByoAiClient();
