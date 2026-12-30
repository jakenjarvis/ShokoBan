/**
 * IF契約 B-02（互換 KV/Blob 契約）: IndexedDbVaultStore
 * 参照IF定義書: docs/interfaces/B02-indexeddb-vault-store.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
import type { CascadeEnvelope, Result as CommonResult } from '../../domain/common/contracts';
import type { Result } from '../../domain/contracts';

export type VaultStoreBucket = 'kv' | 'blobs';

export interface IndexedDbVaultStoreContract {
  set(bucket: VaultStoreBucket, key: string, value: unknown): Promise<Result<true>>;
  get<T>(bucket: VaultStoreBucket, key: string): Promise<Result<T | undefined>>;
  remove(bucket: VaultStoreBucket, key: string): Promise<Result<true>>;
  listKeys(bucket: VaultStoreBucket): Promise<Result<readonly string[]>>;
  clearAll(): Promise<Result<true>>;
}

/**
 * IF契約 B-02（Phase 2 確定）: IndexedDbVaultStore
 * 参照IF定義書: docs/interfaces/B02-indexeddb-vault-store.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
export interface StoredEncryptedChunkRecord {
  readonly key: string;
  readonly revision: number;
  readonly updatedAtIso: string;
  readonly envelope: CascadeEnvelope;
}

export interface PublicLawCacheRecord {
  readonly lawId: string;
  readonly normalizedDocumentJson: string;
  readonly cachedAtIso: string;
}

export type EgovCacheEntryKind = 'title-search' | 'keyword-search' | 'law-data' | 'law-revisions';

export interface EgovCacheEntryRecord {
  readonly cacheKey: string;
  readonly kind: EgovCacheEntryKind;
  readonly queryLabel: string;
  readonly payloadJson: string;
  readonly cachedAtIso: string;
  readonly lastAccessedAtIso: string;
  readonly ttlMs: number;
  readonly lawId?: string;
  readonly lawTitle?: string;
  readonly lawNum?: string;
}

/**
 * REQ-152 / REQ-155: 金庫外・独立グローバル e-Gov 法令キャッシュ（全4種・AI/手動・事案横断共有）の
 * 長め TTL・LRU 上限定数（単一正本）。E2EE 暗号化金庫・同期・.shokoban-vault バックアップ対象外。
 */
export const EGOV_CACHE_POLICY = {
  SEARCH_TTL_MS: 30 * 24 * 60 * 60 * 1000,
  DOCUMENT_TTL_MS: 90 * 24 * 60 * 60 * 1000,
  REVISION_TTL_MS: 90 * 24 * 60 * 60 * 1000,
  MAX_SEARCH_ENTRIES: 150,
  MAX_LAW_TEXT_ENTRIES: 80,
  MAX_REVISION_ENTRIES: 80,
} as const;

export type IndexedDbStoreNamespace = 'encrypted_chunks' | 'encrypted_blobs' | 'public_law_cache';

export interface IndexedDbBackendPort {
  put(store: IndexedDbStoreNamespace, key: string, value: unknown): Promise<void>;
  get<T>(store: IndexedDbStoreNamespace, key: string): Promise<T | null>;
  listKeys(store: IndexedDbStoreNamespace): Promise<readonly string[]>;
  delete(store: IndexedDbStoreNamespace, key: string): Promise<void>;
  clearStore?(store: IndexedDbStoreNamespace): Promise<void>;
  clearAllStores(): Promise<void>;
  estimateQuota(): Promise<{ readonly usageBytes: number; readonly quotaBytes: number }>;
}

export interface B02IndexedDbVaultStoreDeps {
  readonly backend?: IndexedDbBackendPort;
}

export interface IndexedDbVaultStore {
  putChunk(record: StoredEncryptedChunkRecord): Promise<CommonResult<void>>;
  getChunk(key: string): Promise<CommonResult<StoredEncryptedChunkRecord | null>>;
  listKeysByPrefix(prefix: string): Promise<CommonResult<readonly string[]>>;
  deleteChunk(key: string): Promise<CommonResult<void>>;
  putEncryptedBlob(blobId: string, bytes: Uint8Array): Promise<CommonResult<void>>;
  getEncryptedBlob(blobId: string): Promise<CommonResult<Uint8Array | null>>;
  deleteEncryptedBlob(blobId: string): Promise<CommonResult<void>>;
  putPublicLawCache(record: PublicLawCacheRecord): Promise<CommonResult<void>>;
  getPublicLawCache(lawId: string): Promise<CommonResult<PublicLawCacheRecord | null>>;
  listPublicLawCache(): Promise<CommonResult<readonly PublicLawCacheRecord[]>>;
  deletePublicLawCache(lawId: string): Promise<CommonResult<void>>;
  clearPublicLawCache(): Promise<CommonResult<void>>;
  /** REQ-152: 全4種 e-Gov API 応答を種別別 LRU 上限付きで保存する */
  putEgovCacheEntry(record: EgovCacheEntryRecord): Promise<CommonResult<void>>;
  getEgovCacheEntry(
    cacheKey: string,
    accessedAtIso?: string,
  ): Promise<CommonResult<EgovCacheEntryRecord | null>>;
  listEgovCacheEntries(
    kind?: EgovCacheEntryKind,
  ): Promise<CommonResult<readonly EgovCacheEntryRecord[]>>;
  deleteEgovCacheEntry(cacheKey: string): Promise<CommonResult<void>>;
  clearEgovCache(): Promise<CommonResult<void>>;
  estimateStorageQuota(): Promise<
    CommonResult<{ readonly usageBytes: number; readonly quotaBytes: number }>
  >;
  /** REQ-152: 金庫の完全削除時は `encrypted_chunks` / `encrypted_blobs` に加え `public_law_cache` も確実に消去する */
  clearAllLocalData(): Promise<CommonResult<void>>;
}
