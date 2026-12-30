/**
 * Phase 3 Red Tests: B-06 (ByoAiClient)
 * 参照IF定義書: docs/interfaces/B06-byo-ai-client.md
 */
import { describe, expect, it, vi } from 'vitest';
import type { PseudonymRule } from '../../../domain/contracts';
import type { HttpFetchPort } from '../../storage/googleDriveClient.contract';
import { createByoAiClient } from '../byoAiClient';

describe('B-06: ByoAiClient (docs/interfaces/B06-byo-ai-client.md)', () => {
  it('[Confirmation] browser-local-rules は外部通信を一切行わず感情語・憶測語を監査する', async () => {
    const fetchFn = vi.fn<HttpFetchPort>();
    const client = createByoAiClient({ fetchFn });
    const res = await client.runCompletion({
      profile: {
        id: 'r1',
        label: 'Rules',
        kind: 'browser-local-rules',
        baseUrl: 'local://rules',
        model: 'rules-v1',
      },
      systemPrompt: '客観性確認',
      userPrompt: '相手は絶対に許せないし、たぶん嘘をついている。',
      pseudonymizeBeforeSend: false,
      pseudonymRules: [],
    });
    expect(res.ok).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
    if (!res.ok) return;
    expect(res.value.responseText).toContain('感情表現');
    expect(res.value.responseText).toContain('憶測');
  });

  it('[Falsification #11] クラウドAI送信時に実名を仮名化し応答を実名へ往復復元する', async () => {
    let sentBody = '';
    const fetchFn = vi.fn<HttpFetchPort>(async (_url, init) => {
      sentBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '当事者Aに対する請求は[E-001]で裏付けられます。' } }],
        }),
        { status: 200 },
      );
    });
    const client = createByoAiClient({ fetchFn });
    const rules: PseudonymRule[] = [
      { id: 'p1', realValue: '山田太郎', aliasValue: '当事者A', scope: 'case', category: 'person' },
    ];
    const res = await client.runCompletion({
      profile: {
        id: 'c1',
        label: 'Cloud',
        kind: 'cloud-openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: 'sk-user-key',
      },
      systemPrompt: '客観整理',
      userPrompt: '山田太郎への請求[E-001]を確認してください。',
      pseudonymizeBeforeSend: true,
      pseudonymRules: rules,
    });
    expect(res.ok).toBe(true);
    expect(sentBody).not.toContain('山田太郎');
    expect(sentBody).toContain('当事者A');
    if (!res.ok) return;
    expect(res.value.responseText).toContain('山田太郎');
  });

  it('[Falsification #1] 空プロンプトを通信前に INVALID_INPUT で拒否する', async () => {
    const fetchFn = vi.fn<HttpFetchPort>();
    const client = createByoAiClient({ fetchFn });
    const res = await client.runCompletion({
      profile: {
        id: 'r1',
        label: 'Rules',
        kind: 'browser-local-rules',
        baseUrl: 'local://rules',
        model: 'rules-v1',
      },
      systemPrompt: 'sys',
      userPrompt: '   ',
      pseudonymizeBeforeSend: false,
      pseudonymRules: [],
    });
    expect(res.ok).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('[Falsification #8 & #9] local-openai への外部ホスト指定と cloud-openai の空APIキー/非HTTPSを通信前に拒否する', async () => {
    const fetchFn = vi.fn<HttpFetchPort>();
    const client = createByoAiClient({ fetchFn });
    const rLocal = await client.runCompletion({
      profile: {
        id: 'l1',
        label: 'Bad Local',
        kind: 'local-openai',
        baseUrl: 'https://public.example.com/v1',
        model: 'llama',
      },
      systemPrompt: 'sys',
      userPrompt: 'test',
      pseudonymizeBeforeSend: false,
      pseudonymRules: [],
    });
    const rNoKey = await client.runCompletion({
      profile: {
        id: 'c1',
        label: 'No Key',
        kind: 'cloud-openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt',
        apiKey: '',
      },
      systemPrompt: 'sys',
      userPrompt: 'test',
      pseudonymizeBeforeSend: false,
      pseudonymRules: [],
    });
    const rHttp = await client.runCompletion({
      profile: {
        id: 'c2',
        label: 'HTTP',
        kind: 'cloud-openai',
        baseUrl: 'http://api.openai.com/v1',
        model: 'gpt',
        apiKey: 'sk-1',
      },
      systemPrompt: 'sys',
      userPrompt: 'test',
      pseudonymizeBeforeSend: false,
      pseudonymRules: [],
    });
    expect(rLocal.ok).toBe(false);
    expect(rNoKey.ok).toBe(false);
    expect(rHttp.ok).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
