/**
 * Phase 4 (Red) テスト: B-07 EgovLawApiClient
 * SSOT: docs/interfaces/B07-egov-law-api-client.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-07)
 */
import { describe, expect, it, vi } from 'vitest';
import type { HttpFetchPort } from '../../storage/googleDriveClient.contract';
import { createB07EgovLawApiClient } from '../b07EgovLawApiClient';

const SAMPLE_LAW_XML = `<?xml version="1.0" encoding="UTF-8"?>
<DataRoot>
  <ApplData>
    <LawId>129AC0000000089</LawId>
    <LawNum>明治二十九年法律第八十九号</LawNum>
    <LawTitle>民法</LawTitle>
    <LawFullText>
      <Law>
        <LawBody>
          <MainProvision>
            <Article Num="415">
              <ArticleTitle>第四百十五条</ArticleTitle>
              <Paragraph Num="1">
                <ParagraphSentence><Sentence>債務不履行による損害賠償</Sentence></ParagraphSentence>
              </Paragraph>
            </Article>
          </MainProvision>
        </LawBody>
      </Law>
    </LawFullText>
  </ApplData>
</DataRoot>`;

describe('B-07: EgovLawApiClient', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B07-C01: searchLaws 正常取得および JSON 失敗時の XML 自動フォールバック成功を検証する', async () => {
      // Arrange
      const calledUrls: string[] = [];
      const mockFetch: HttpFetchPort = async (input) => {
        const url = String(input);
        calledUrls.push(url);
        if (url.includes('/api/2/laws?')) {
          return new Response(
            JSON.stringify({
              laws: [
                {
                  law_info: {
                    law_id: '129AC0000000089',
                    law_num: '明治二十九年法律第八十九号',
                    promulgation_date: '1896-04-27',
                  },
                  revision_info: { law_title: '民法' },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('response_format=xml')) {
          return new Response(SAMPLE_LAW_XML, { status: 200 });
        }
        // 初回 JSON 取得は 500 で失敗させ XML フォールバックを発動
        return new Response('Internal Server Error', { status: 500 });
      };
      const client = createB07EgovLawApiClient({ fetchFn: mockFetch });

      // Act
      const searchRes = await client.searchLaws('民法');
      const docRes = await client.fetchLawDocument('129AC0000000089', '2026-04-01T00:00:00.000Z');

      // Assert
      expect(searchRes.ok && docRes.ok).toBe(true);
      if (searchRes.ok && docRes.ok) {
        expect(searchRes.value[0]?.lawTitle).toBe('民法');
        expect(docRes.value.lawId).toBe('129AC0000000089');
        expect(docRes.value.articles[0]?.paragraphs[0]?.anchor).toBe('#art415-p1');
        expect(docRes.value.officialAttribution).toContain('e-Gov法令検索');
      }
      expect(calledUrls.every((u) => u.startsWith('https://laws.e-gov.go.jp/api/2/'))).toBe(true);
    });
  });

  describe('[Falsification] 破壊的テスト・空入力・404・JSON/XML双方破損・タイムアウト', () => {
    it('[Falsification #1/#10] B07-F01: 空キーワード・不正lawIdは通信前INVALID_INPUT、404はNOT_FOUND、双方破損はUNSUPPORTED_FORMATを返す', async () => {
      // Arrange
      const fetchSpy = vi.fn<HttpFetchPort>();
      const client = createB07EgovLawApiClient({ fetchFn: fetchSpy });

      // Act
      const emptyKw = await client.searchLaws('   ');
      const badLawId = await client.fetchLawDocument('../evil', '2026-04-01T00:00:00.000Z');

      const notFoundClient = createB07EgovLawApiClient({
        fetchFn: async () => new Response('Not Found', { status: 404 }),
      });
      const notFoundRes = await notFoundClient.fetchLawDocument(
        '129AC0000000089',
        '2026-04-01T00:00:00.000Z',
      );

      const brokenClient = createB07EgovLawApiClient({
        fetchFn: async () => new Response('not-valid-json-or-xml', { status: 200 }),
      });
      const brokenRes = await brokenClient.fetchLawDocument(
        '129AC0000000089',
        '2026-04-01T00:00:00.000Z',
      );

      // Assert
      expect(emptyKw.ok).toBe(false);
      if (!emptyKw.ok) expect(emptyKw.error.code).toBe('INVALID_INPUT');
      expect(badLawId.ok).toBe(false);
      if (!badLawId.ok) expect(badLawId.error.code).toBe('INVALID_INPUT');
      expect(fetchSpy).not.toHaveBeenCalled();

      expect(notFoundRes.ok).toBe(false);
      if (!notFoundRes.ok) expect(notFoundRes.error.code).toBe('NOT_FOUND');

      expect(brokenRes.ok).toBe(false);
      if (!brokenRes.ok) expect(brokenRes.error.code).toBe('UNSUPPORTED_FORMAT');
    });

    it('[Confirmation] Wave5 B07-C02: fetchLawRevisions は公式 /api/2/law_revisions/{encoded} へ GET し D-21 経由で改正履歴を施行日降順で返す', async () => {
      // Arrange
      const calledUrls: string[] = [];
      const calledHeaders: Array<HeadersInit | undefined> = [];
      const mockFetch: HttpFetchPort = async (input, init) => {
        calledUrls.push(String(input));
        calledHeaders.push(init?.headers);
        return new Response(
          JSON.stringify({
            revisions: [
              {
                law_revision_id: 'rev-2020',
                amendment_law_title: '旧改正',
                amendment_enforcement_date: '2020-04-01',
              },
              {
                law_revision_id: 'rev-2025',
                amendment_law_title: '新改正',
                amendment_enforcement_date: '2025-04-01',
              },
            ],
          }),
          { status: 200 },
        );
      };
      const client = createB07EgovLawApiClient({ fetchFn: mockFetch });

      // Act
      const res = await client.fetchLawRevisions?.(' 129AC0000000089 ');

      // Assert
      expect(res).toBeDefined();
      expect(res?.ok).toBe(true);
      if (res?.ok) {
        expect(res.value.map((r) => r.revisionId)).toEqual(['rev-2025', 'rev-2020']);
      }
      expect(calledUrls).toEqual(['https://laws.e-gov.go.jp/api/2/law_revisions/129AC0000000089']);
      expect(JSON.stringify(calledHeaders)).not.toContain('Authorization');
    });

    it('[Falsification #1/#6/#8/#11] Wave5 B07-F02: fetchLawRevisions は空白/トラバーサル lawId・404・503・タイムアウト・破損 JSON を正規エラーへ変換する', async () => {
      // Arrange
      const fetchSpy = vi.fn<HttpFetchPort>();
      const guardClient = createB07EgovLawApiClient({ fetchFn: fetchSpy });

      const notFoundClient = createB07EgovLawApiClient({
        fetchFn: async () => new Response('Not Found', { status: 404 }),
      });
      const serverErrClient = createB07EgovLawApiClient({
        fetchFn: async () => new Response('Service Unavailable', { status: 503 }),
      });
      const timeoutClient = createB07EgovLawApiClient({
        fetchFn: async () => {
          const abortErr = new Error('The operation was aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        },
      });
      const brokenJsonClient = createB07EgovLawApiClient({
        fetchFn: async () => new Response('{not-json', { status: 200 }),
      });

      // Act
      const blankRes = await guardClient.fetchLawRevisions?.('   ');
      const traversalRes = await guardClient.fetchLawRevisions?.('../evil');
      const notFoundRes = await notFoundClient.fetchLawRevisions?.('129AC0000000089');
      const serverErrRes = await serverErrClient.fetchLawRevisions?.('129AC0000000089');
      const timeoutRes = await timeoutClient.fetchLawRevisions?.('129AC0000000089');
      const brokenRes = await brokenJsonClient.fetchLawRevisions?.('129AC0000000089');

      // Assert
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(blankRes?.ok).toBe(false);
      if (blankRes && !blankRes.ok) expect(blankRes.error.code).toBe('INVALID_INPUT');
      expect(traversalRes?.ok).toBe(false);
      if (traversalRes && !traversalRes.ok) expect(traversalRes.error.code).toBe('INVALID_INPUT');
      expect(notFoundRes?.ok).toBe(false);
      if (notFoundRes && !notFoundRes.ok) expect(notFoundRes.error.code).toBe('NOT_FOUND');
      expect(serverErrRes?.ok).toBe(false);
      if (serverErrRes && !serverErrRes.ok)
        expect(serverErrRes.error.code).toBe('EXTERNAL_IO_ERROR');
      expect(timeoutRes?.ok).toBe(false);
      if (timeoutRes && !timeoutRes.ok) expect(timeoutRes.error.code).toBe('TIMEOUT');
      expect(brokenRes?.ok).toBe(false);
      if (brokenRes && !brokenRes.ok) expect(brokenRes.error.code).toBe('UNSUPPORTED_FORMAT');
    });

    it('[Confirmation] [v1.2] B07-C03: searchLawKeyword は公式 /api/2/keyword へ GET し HTML タグ除去済スニペットと廃止区分を返す', async () => {
      // Arrange
      const calledUrls: string[] = [];
      const calledHeaders: Array<HeadersInit | undefined> = [];
      const mockFetch: HttpFetchPort = async (input, init) => {
        calledUrls.push(String(input));
        calledHeaders.push(init?.headers);
        return new Response(
          JSON.stringify({
            total_count: 1,
            items: [
              {
                law_info: {
                  law_id: '129AC0000000089',
                  law_num: '明治二十九年法律第八十九号',
                  promulgation_date: '1896-04-27',
                },
                revision_info: {
                  law_title: '民法',
                  repeal_status: 'None',
                  current_revision_status: 'CurrentEnforced',
                },
                sentences: [{ position: 622, text: '<span>敷金</span>を返還する。' }],
              },
            ],
          }),
          { status: 200 },
        );
      };
      const client = createB07EgovLawApiClient({ fetchFn: mockFetch });

      // Act
      const res = await client.searchLawKeyword?.(' 敷金 ', { limit: 5 });

      // Assert
      expect(res).toBeDefined();
      expect(res?.ok).toBe(true);
      if (res?.ok) {
        expect(res.value[0]?.lawId).toBe('129AC0000000089');
        expect(res.value[0]?.repealStatus).toBe('None');
        expect(res.value[0]?.snippets[0]?.text).toBe('敷金を返還する。');
      }
      expect(calledUrls[0]).toBe(
        `https://laws.e-gov.go.jp/api/2/keyword?keyword=${encodeURIComponent('敷金')}&limit=5`,
      );
      expect(JSON.stringify(calledHeaders)).not.toContain('Authorization');
    });

    it('[Falsification #1/#2/#6/#8] [v1.2] B07-F03: searchLawKeyword は空語句・範囲外limit・404・500・Abort・破損JSONを正規エラーへ変換する', async () => {
      // Arrange
      const fetchSpy = vi.fn<HttpFetchPort>();
      const guardClient = createB07EgovLawApiClient({ fetchFn: fetchSpy });
      const notFoundClient = createB07EgovLawApiClient({
        fetchFn: async () => new Response('Not Found', { status: 404 }),
      });
      const errClient = createB07EgovLawApiClient({
        fetchFn: async () => new Response('Server Error', { status: 500 }),
      });
      const abortClient = createB07EgovLawApiClient({
        fetchFn: async () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          throw err;
        },
      });
      const brokenClient = createB07EgovLawApiClient({
        fetchFn: async () => new Response(JSON.stringify({ nope: true }), { status: 200 }),
      });

      // Act
      const blankRes = await guardClient.searchLawKeyword?.('   ');
      const limitZero = await guardClient.searchLawKeyword?.('敷金', { limit: 0 });
      const limitOver = await guardClient.searchLawKeyword?.('敷金', { limit: 51 });
      const limitFloat = await guardClient.searchLawKeyword?.('敷金', { limit: 1.5 });
      const limitNaN = await guardClient.searchLawKeyword?.('敷金', { limit: Number.NaN });
      const notFoundRes = await notFoundClient.searchLawKeyword?.('敷金');
      const errRes = await errClient.searchLawKeyword?.('敷金');
      const timeoutRes = await abortClient.searchLawKeyword?.('敷金');
      const brokenRes = await brokenClient.searchLawKeyword?.('敷金');

      // Assert
      expect(fetchSpy).not.toHaveBeenCalled();
      for (const bad of [blankRes, limitZero, limitOver, limitFloat, limitNaN]) {
        expect(bad?.ok).toBe(false);
        if (bad && !bad.ok) expect(bad.error.code).toBe('INVALID_INPUT');
      }
      expect(notFoundRes && !notFoundRes.ok && notFoundRes.error.code).toBe('NOT_FOUND');
      expect(errRes && !errRes.ok && errRes.error.code).toBe('EXTERNAL_IO_ERROR');
      expect(timeoutRes && !timeoutRes.ok && timeoutRes.error.code).toBe('TIMEOUT');
      expect(brokenRes && !brokenRes.ok && brokenRes.error.code).toBe('UNSUPPORTED_FORMAT');
    });
  });

  describe('[v1.9] REQ-152 e-Gov キャッシュキー NFKC 正規化', () => {
    it('[Confirmation] B07-C05: 全角半角・空白ゆれが同一の決定論キャッシュキーへ正規化される', async () => {
      const mod = await import('../b07EgovLawApiClient');
      const normalize = (mod as { normalizeEgovCacheKey?: (k: string, q: string) => string })
        .normalizeEgovCacheKey;
      expect(typeof normalize).toBe('function');
      if (!normalize) return;

      const k1 = normalize('title-search', '　民法　６０６条 ');
      const k2 = normalize('title-search', '民法 606条');
      expect(k1).toBe(k2);
      expect(normalize('law-data', ' 129AC0000000089 ')).toBe('law:129AC0000000089');
      expect(normalize('law-revisions', '129AC0000000089')).toBe('rev:129AC0000000089');
    });

    it('[Falsification] B07-F05: 空クエリや不正 limit は INVALID_INPUT を返す', async () => {
      const client = createB07EgovLawApiClient({ fetchFn: vi.fn() });
      const res = await client.searchLaws('   ', { limit: 0 });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    });
  });
});
