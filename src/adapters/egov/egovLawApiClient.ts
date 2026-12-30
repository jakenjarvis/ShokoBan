/**
 * B-05/B-07 EgovLawApiClient（正規 D-21 EgovLawParser 直結版）
 * 参照IF定義書: docs/interfaces/B07-egov-law-api-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { LawArticleSnapshot, Result } from '../../domain/contracts';
import { egovLawParser } from '../../domain/legal/egovLawParser';
import type { NormalizedLawDocument } from '../../domain/legal/egovLawParser.contract';
import type {
  EgovLawApiClientContract,
  EgovLawApiClientDeps,
  EgovSearchItem,
} from './egovLawApiClient.contract';

const EGOV_API_BASE = 'https://laws.e-gov.go.jp/api/2';
const EGOV_SEARCH_LIMIT = 12;

function toLawArticleSnapshot(
  doc: NormalizedLawDocument,
  lawRefId: string,
  fetchedAtIso: string,
  articleNum?: string,
): LawArticleSnapshot {
  const normalizedTarget = articleNum?.trim();
  const matched =
    (normalizedTarget
      ? doc.articles.find(
          (a) =>
            a.articleNum === normalizedTarget ||
            a.title.includes(normalizedTarget) ||
            a.articleNum.replace(/[^0-9_]/g, '') === normalizedTarget.replace(/[^0-9_]/g, ''),
        )
      : undefined) ?? doc.articles[0];

  const paragraphs = matched ? matched.paragraphs.map((p) => p.text) : [];

  return {
    lawRefId,
    lawId: doc.lawId,
    lawNum: doc.lawNum,
    lawTitle: doc.lawTitle,
    articleNum: matched?.articleNum ?? normalizedTarget ?? '1',
    articleCaption: matched?.caption ?? '',
    paragraphs,
    revisionDate: doc.enforcementDateYmd ?? doc.promulgationDateYmd ?? fetchedAtIso.slice(0, 10),
    attribution: doc.officialAttribution,
  };
}

export function createEgovLawApiClient(deps: EgovLawApiClientDeps = {}): EgovLawApiClientContract {
  const fetchFn = deps.fetchFn ?? ((input, init) => fetch(input, init));

  return {
    async searchLaws(keyword: string): Promise<Result<readonly EgovSearchItem[]>> {
      const q = keyword.trim();
      if (!q) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '検索キーワードを入力してください。' },
        };
      }
      try {
        const url = `${EGOV_API_BASE}/laws?law_title=${encodeURIComponent(q)}&limit=${EGOV_SEARCH_LIMIT}`;
        const res = await fetchFn(url, { headers: { Accept: 'application/json' } });
        if (!res.ok) {
          return {
            ok: false,
            error: { code: 'PARSE_FAILED', message: `e-Gov API検索エラー (${res.status})` },
          };
        }
        const rawJson = await res.json();
        const parsed = egovLawParser.parseSearchJson(rawJson);
        if (!parsed.ok) {
          return { ok: false, error: { code: 'PARSE_FAILED', message: parsed.error.message } };
        }
        const items: EgovSearchItem[] = parsed.value.map((hit) => ({
          lawId: hit.lawId,
          lawTitle: hit.lawTitle,
          lawNum: hit.lawNum,
          promulgationDate: hit.promulgationDateYmd,
        }));
        return { ok: true, value: items };
      } catch {
        return {
          ok: false,
          error: { code: 'PARSE_FAILED', message: 'e-Gov法令API v2への接続に失敗しました。' },
        };
      }
    },

    async fetchLawArticle(
      lawId: string,
      lawRefId: string,
      articleNum?: string,
    ): Promise<Result<LawArticleSnapshot>> {
      if (!lawId.trim()) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: '法令IDが空です。' } };
      }
      const fetchedAtIso = new Date().toISOString();
      try {
        const jsonUrl = `${EGOV_API_BASE}/law_data/${encodeURIComponent(lawId)}?response_format=json`;
        const res = await fetchFn(jsonUrl, { headers: { Accept: 'application/json' } });
        if (res.ok) {
          const payload = await res.json();
          const parsed = egovLawParser.parseLawDataJson(payload, fetchedAtIso);
          if (parsed.ok) {
            return {
              ok: true,
              value: toLawArticleSnapshot(parsed.value, lawRefId, fetchedAtIso, articleNum),
            };
          }
        }
        const xmlUrl = `${EGOV_API_BASE}/law_data/${encodeURIComponent(lawId)}?response_format=xml`;
        const xmlRes = await fetchFn(xmlUrl);
        if (xmlRes.ok) {
          const xmlText = await xmlRes.text();
          let parsedXml = egovLawParser.parseLawDataXml(xmlText, fetchedAtIso);
          if (!parsedXml.ok && !/<LawId\b/.test(xmlText) && /<Law\b/.test(xmlText)) {
            const escapedLawId = lawId
              .trim()
              .replaceAll('&', '&amp;')
              .replaceAll('<', '&lt;')
              .replaceAll('>', '&gt;');
            parsedXml = egovLawParser.parseLawDataXml(
              `<DataRoot><LawId>${escapedLawId}</LawId>${xmlText}</DataRoot>`,
              fetchedAtIso,
            );
          }
          if (parsedXml.ok) {
            return {
              ok: true,
              value: toLawArticleSnapshot(parsedXml.value, lawRefId, fetchedAtIso, articleNum),
            };
          }
          return { ok: false, error: { code: 'PARSE_FAILED', message: parsedXml.error.message } };
        }
        return {
          ok: false,
          error: { code: 'PARSE_FAILED', message: '条文データの取得に失敗しました。' },
        };
      } catch {
        return {
          ok: false,
          error: {
            code: 'PARSE_FAILED',
            message: 'e-Gov法令API取得時に通信エラーが発生しました。',
          },
        };
      }
    },
  };
}

export const defaultEgovLawApiClient = createEgovLawApiClient();
