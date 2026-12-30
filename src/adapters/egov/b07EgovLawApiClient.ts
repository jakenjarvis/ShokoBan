/**
 * 実装 B-07: EgovLawApiClient
 * 参照IF定義書: docs/interfaces/B07-egov-law-api-client.md
 * 所属抽象層: pure-logic-boundary (adapters-egov)
 */
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import { egovLawParser } from '../../domain/legal/egovLawParser';
import type {
  EgovKeywordSearchHit,
  EgovLawSearchHit,
  LawRevisionSummary,
  NormalizedLawDocument,
} from '../../domain/legal/egovLawParser.contract';
import type { HttpFetchPort } from '../storage/googleDriveClient.contract';
import type { EgovCacheEntryKind } from '../storage/indexedDbVaultStore.contract';
import type { B07EgovLawApiClientDeps, EgovLawApiClient } from './egovLawApiClient.contract';

export function normalizeEgovCacheKey(kind: EgovCacheEntryKind, rawQueryOrLawId: string): string {
  const normalized = rawQueryOrLawId.normalize('NFKC').replace(/\s+/g, ' ').trim();
  switch (kind) {
    case 'law-data':
      return `law:${normalized}`;
    case 'law-revisions':
      return `rev:${normalized}`;
    case 'title-search':
      return `title:${normalized.toLowerCase()}`;
    case 'keyword-search':
      return `keyword:${normalized.toLowerCase()}`;
  }
}

const EGOV_API_BASE = 'https://laws.e-gov.go.jp/api/2';
const DEFAULT_TIMEOUT_MS = 15000;
const LAW_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function mapFetchException<T>(error: unknown): Result<T> {
  if (error instanceof Error && error.name === 'AbortError') {
    return err('TIMEOUT', 'e-Gov 法令 API との通信がタイムアウトしました。');
  }
  return err('EXTERNAL_IO_ERROR', 'e-Gov 法令 API との通信に失敗しました。');
}

async function fetchWithTimeout(
  fetchFn: HttpFetchPort,
  url: string,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json, application/xml, text/xml' },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export function createB07EgovLawApiClient(deps: B07EgovLawApiClientDeps = {}): EgovLawApiClient {
  const fetchFn: HttpFetchPort = deps.fetchFn ?? ((input, init) => fetch(input, init));
  const defaultTimeoutMs = deps.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async searchLaws(keyword, options): Promise<Result<readonly EgovLawSearchHit[]>> {
      const trimmedKeyword = typeof keyword === 'string' ? keyword.trim() : '';
      if (trimmedKeyword.length === 0) {
        return err('INVALID_INPUT', '法令検索キーワードは空文字にできません。');
      }

      const limit = options?.limit ?? 20;
      const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs;
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        return err('INVALID_INPUT', '検索上限件数（limit）は 1〜100 の整数で指定してください。');
      }

      const params = new URLSearchParams({
        law_title: trimmedKeyword,
        limit: String(limit),
      });
      const url = `${EGOV_API_BASE}/laws?${params.toString()}`;

      try {
        const res = await fetchWithTimeout(fetchFn, url, timeoutMs);
        if (res.status === 404) {
          return err('NOT_FOUND', '該当する法令が見つかりませんでした。');
        }
        if (!res.ok) {
          return err(
            'EXTERNAL_IO_ERROR',
            `e-Gov 法令検索 API がステータス ${res.status} を返却しました。`,
          );
        }
        const rawJson: unknown = await res.json();
        return egovLawParser.parseSearchJson(rawJson);
      } catch (error) {
        if (error instanceof SyntaxError) {
          return err('UNSUPPORTED_FORMAT', 'e-Gov 法令検索応答の JSON 解析に失敗しました。');
        }
        return mapFetchException(error);
      }
    },

    async searchLawKeyword(keyword, options): Promise<Result<readonly EgovKeywordSearchHit[]>> {
      const trimmedKeyword = typeof keyword === 'string' ? keyword.trim() : '';
      if (trimmedKeyword.length === 0) {
        return err('INVALID_INPUT', '条文検索キーワードは空文字にできません。');
      }

      const limit = options?.limit ?? 10;
      const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs;
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        return err('INVALID_INPUT', '検索上限件数（limit）は 1〜50 の整数で指定してください。');
      }

      const params = new URLSearchParams({
        keyword: trimmedKeyword,
        limit: String(limit),
      });
      const url = `${EGOV_API_BASE}/keyword?${params.toString()}`;

      try {
        const res = await fetchWithTimeout(fetchFn, url, timeoutMs);
        if (res.status === 404) {
          return err('NOT_FOUND', '該当する条文が見つかりませんでした。');
        }
        if (!res.ok) {
          return err(
            'EXTERNAL_IO_ERROR',
            `e-Gov 条文キーワード検索 API がステータス ${res.status} を返却しました。`,
          );
        }
        const rawJson: unknown = await res.json();
        return egovLawParser.parseKeywordSearchJson(rawJson);
      } catch (error) {
        if (error instanceof SyntaxError) {
          return err(
            'UNSUPPORTED_FORMAT',
            'e-Gov 条文キーワード検索応答の JSON 解析に失敗しました。',
          );
        }
        return mapFetchException(error);
      }
    },

    async fetchLawDocument(
      lawId: string,
      fetchedAtIso: string,
      options,
    ): Promise<Result<NormalizedLawDocument>> {
      if (typeof lawId !== 'string' || !LAW_ID_RE.test(lawId)) {
        return err('INVALID_INPUT', 'lawId の形式が不正です。');
      }

      const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs;
      const jsonUrl = `${EGOV_API_BASE}/law_data/${encodeURIComponent(lawId)}?response_format=json`;
      const xmlUrl = `${EGOV_API_BASE}/law_data/${encodeURIComponent(lawId)}?response_format=xml`;

      let shouldFallbackToXml = true;
      try {
        const jsonRes = await fetchWithTimeout(fetchFn, jsonUrl, timeoutMs);
        if (jsonRes.status === 404) {
          return err('NOT_FOUND', `指定された法令（${lawId}）が見つかりません。`);
        }
        if (jsonRes.ok) {
          const text = await jsonRes.text();
          try {
            const rawJson: unknown = JSON.parse(text);
            const parsedJson = egovLawParser.parseLawDataJson(rawJson, fetchedAtIso);
            if (parsedJson.ok) {
              shouldFallbackToXml = false;
              return ok(parsedJson.value);
            }
          } catch {
            shouldFallbackToXml = true;
          }
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          return mapFetchException(error);
        }
        shouldFallbackToXml = true;
      }
      void shouldFallbackToXml;

      try {
        const xmlRes = await fetchWithTimeout(fetchFn, xmlUrl, timeoutMs);
        if (xmlRes.status === 404) {
          return err('NOT_FOUND', `指定された法令（${lawId}）が見つかりません。`);
        }
        if (!xmlRes.ok) {
          return err(
            'EXTERNAL_IO_ERROR',
            `e-Gov 法令 XML API がステータス ${xmlRes.status} を返却しました。`,
          );
        }
        const rawXml = await xmlRes.text();
        const parsedXml = egovLawParser.parseLawDataXml(rawXml, fetchedAtIso);
        if (!parsedXml.ok) {
          return err(
            parsedXml.error.code === 'INVALID_INPUT' ? 'INVALID_INPUT' : 'UNSUPPORTED_FORMAT',
            parsedXml.error.message,
          );
        }
        return ok(parsedXml.value);
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async fetchLawRevisions(
      lawId: string,
      options,
    ): Promise<Result<readonly LawRevisionSummary[]>> {
      const trimmedLawId = typeof lawId === 'string' ? lawId.trim() : '';
      if (trimmedLawId.length === 0 || !LAW_ID_RE.test(trimmedLawId)) {
        return err('INVALID_INPUT', 'lawId の形式が不正です。');
      }

      const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs;
      const url = `${EGOV_API_BASE}/law_revisions/${encodeURIComponent(trimmedLawId)}`;

      try {
        const res = await fetchWithTimeout(fetchFn, url, timeoutMs);
        if (res.status === 404) {
          return err('NOT_FOUND', `指定された法令（${trimmedLawId}）の改正履歴が見つかりません。`);
        }
        if (!res.ok) {
          return err(
            'EXTERNAL_IO_ERROR',
            `e-Gov 法令改正履歴 API がステータス ${res.status} を返却しました。`,
          );
        }
        const rawJson: unknown = await res.json();
        return egovLawParser.parseRevisionsJson(rawJson);
      } catch (error) {
        if (error instanceof SyntaxError) {
          return err('UNSUPPORTED_FORMAT', 'e-Gov 法令改正履歴応答の JSON 解析に失敗しました。');
        }
        return mapFetchException(error);
      }
    },
  };
}
