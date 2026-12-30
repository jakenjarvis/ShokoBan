/**
 * Phase 3 Red Tests: B-05 (EgovLawApiClient)
 * 参照IF定義書: docs/interfaces/B05-egov-law-api-client.md
 */
import { describe, expect, it, vi } from 'vitest';
import type { HttpFetchPort } from '../../storage/googleDriveClient.contract';
import { createEgovLawApiClient } from '../egovLawApiClient';

describe('B-05: EgovLawApiClient (docs/interfaces/B05-egov-law-api-client.md)', () => {
  it('[Confirmation] 法令名検索のAPIレスポンスから有効なlawId一覧を返す', async () => {
    const fetchFn = vi.fn<HttpFetchPort>(
      async () =>
        new Response(
          JSON.stringify({
            laws: [
              {
                law_info: { law_id: '129AC0000000089', law_num: '明治二十九年法律第八十九号' },
                revision_info: { law_title: '民法' },
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const client = createEgovLawApiClient({ fetchFn });
    const res = await client.searchLaws('民法');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value[0].lawTitle).toBe('民法');
  });

  it('[Falsification #1] 空白のみの検索キーワードや空lawIdを通信前に INVALID_INPUT で拒否する', async () => {
    const fetchFn = vi.fn<HttpFetchPort>();
    const client = createEgovLawApiClient({ fetchFn });
    const r1 = await client.searchLaws('   ');
    const r2 = await client.fetchLawArticle('  ', 'LAW-001');
    expect(r1.ok).toBe(false);
    expect(r2.ok).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('[Falsification #8] JSON取得が500エラーでも自動でXMLフォールバックし出典付き条文を返す', async () => {
    const fetchFn = vi.fn<HttpFetchPort>(async (input) => {
      if (String(input).includes('response_format=json'))
        return new Response('err', { status: 500 });
      return new Response(
        '<Law><LawNum>昭和22年法律第49号</LawNum><LawTitle>労働基準法</LawTitle><Article Num="24"><ArticleCaption>（賃金の支払）</ArticleCaption><ParagraphSentence>賃金は全額支払う。</ParagraphSentence></Article></Law>',
        { status: 200 },
      );
    });
    const client = createEgovLawApiClient({ fetchFn });
    const res = await client.fetchLawArticle('322AC0000000049', 'LAW-001', '24');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.lawTitle).toBe('労働基準法');
    expect(res.value.attribution).toContain('e-Gov');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('[Falsification #8] JSON・XML双方の取得に失敗した場合は PARSE_FAILED を返す', async () => {
    const fetchFn = vi.fn<HttpFetchPort>(async () => new Response('down', { status: 503 }));
    const client = createEgovLawApiClient({ fetchFn });
    const res = await client.fetchLawArticle('129AC0000000089', 'LAW-002');
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe('PARSE_FAILED');
  });
});
