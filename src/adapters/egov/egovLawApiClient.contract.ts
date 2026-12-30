/**
 * IF契約 B-07（互換レガシー契約）: EgovLawApiClient
 * 参照IF定義書: docs/interfaces/B07-egov-law-api-client.md
 * 所属抽象層: pure-logic-boundary (adapters-egov)
 */
import type { Result as CommonResult } from '../../domain/common/contracts';
import type { LawArticleSnapshot, Result } from '../../domain/contracts';
import type {
  EgovKeywordSearchHit,
  EgovLawSearchHit,
  LawRevisionSummary,
  NormalizedLawDocument,
} from '../../domain/legal/egovLawParser.contract';
import type { HttpFetchPort } from '../storage/googleDriveClient.contract';
import type { EgovCacheEntryKind } from '../storage/indexedDbVaultStore.contract';

export interface EgovSearchItem {
  readonly lawId: string;
  readonly lawTitle: string;
  readonly lawNum: string;
  readonly promulgationDate?: string;
}

export interface EgovLawApiClientDeps {
  readonly fetchFn?: HttpFetchPort;
}

export interface EgovLawApiClientContract {
  searchLaws(keyword: string): Promise<Result<readonly EgovSearchItem[]>>;
  fetchLawArticle(
    lawId: string,
    lawRefId: string,
    articleNum?: string,
  ): Promise<Result<LawArticleSnapshot>>;
}

/**
 * IF契約 B-07（Rev.3）: EgovLawApiClient
 * 参照IF定義書: docs/interfaces/B07-egov-law-api-client.md
 * 所属抽象層: pure-logic-boundary (adapters-egov)
 * Rev.3 (REQ-152): 全4API（タイトル検索・本文キーワード検索・条文取得・改正履歴）を標準契約とし、
 * NFKC 正規化キャッシュキー規則（`title:<nfkc>` / `keyword:<nfkc>` / `law:<lawId>` / `rev:<lawId>`）を規定する。
 */
export interface B07EgovLawApiClientDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly defaultTimeoutMs?: number;
}

export type EgovCacheKeyNormalizer = (kind: EgovCacheEntryKind, rawQueryOrLawId: string) => string;

export interface EgovLawApiClient {
  searchLaws(
    keyword: string,
    options?: { readonly limit?: number; readonly timeoutMs?: number },
  ): Promise<CommonResult<readonly EgovLawSearchHit[]>>;
  searchLawKeyword(
    keyword: string,
    options?: { readonly limit?: number; readonly timeoutMs?: number },
  ): Promise<CommonResult<readonly EgovKeywordSearchHit[]>>;
  fetchLawDocument(
    lawId: string,
    fetchedAtIso: string,
    options?: { readonly timeoutMs?: number },
  ): Promise<CommonResult<NormalizedLawDocument>>;
  fetchLawRevisions(
    lawId: string,
    options?: { readonly timeoutMs?: number },
  ): Promise<CommonResult<readonly LawRevisionSummary[]>>;
}
