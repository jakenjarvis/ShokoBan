/**
 * Phase 4 (Red) テスト: B-02 IndexedDbVaultStore
 * SSOT: docs/interfaces/B02-indexeddb-vault-store.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-02)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { type CascadeEnvelope, CIPHER_SUITE_VERSION } from '../../../domain/common/contracts';
import { createB02IndexedDbVaultStore } from '../b02IndexedDbVaultStore';
import { indexedDbVaultStore } from '../indexedDbVaultStore';
import type {
  IndexedDbBackendPort,
  IndexedDbStoreNamespace,
  StoredEncryptedChunkRecord,
} from '../indexedDbVaultStore.contract';

function makeEnvelope(tag: string): CascadeEnvelope {
  return {
    suite: CIPHER_SUITE_VERSION,
    saltBase64: 'AAAAAAAAAAAAAAAAAAAAAA==',
    aesIvBase64: 'AAAAAAAAAAAAAAAA',
    xchachaNonceBase64: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    ciphertextBase64: btoa(`cipher-${tag}`),
    aadCanonical: `aad:${tag}`,
    blockSize: 4096,
  };
}

function createInMemoryBackend(): IndexedDbBackendPort {
  const stores: Record<IndexedDbStoreNamespace, Map<string, unknown>> = {
    encrypted_chunks: new Map(),
    encrypted_blobs: new Map(),
    public_law_cache: new Map(),
  };

  return {
    async put(store, key, value) {
      stores[store].set(key, value);
    },
    async get<T>(store: IndexedDbStoreNamespace, key: string): Promise<T | null> {
      return (stores[store].get(key) as T | undefined) ?? null;
    },
    async listKeys(store) {
      return Array.from(stores[store].keys());
    },
    async delete(store, key) {
      stores[store].delete(key);
    },
    async clearAllStores() {
      stores.encrypted_chunks.clear();
      stores.encrypted_blobs.clear();
      stores.public_law_cache.clear();
    },
    async estimateQuota() {
      return { usageBytes: 1024, quotaBytes: 1024 * 1024 };
    },
  };
}

describe('B-02: IndexedDbVaultStore', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B02-C01: チャンク・Blob・公開法令キャッシュを物理分離ストアで CRUD・全消去・容量推定できる', async () => {
      // Arrange
      const store = createB02IndexedDbVaultStore({ backend: createInMemoryBackend() });
      const chunk: StoredEncryptedChunkRecord = {
        key: 'u1::case::c1::meta',
        revision: 1,
        updatedAtIso: '2026-04-01T00:00:00.000Z',
        envelope: makeEnvelope('c1_meta'),
      };

      // Act
      const putChunkRes = await store.putChunk(chunk);
      const getChunkRes = await store.getChunk('u1::case::c1::meta');
      const missingChunkRes = await store.getChunk('u1::case::missing');
      const putLawRes = await store.putPublicLawCache({
        lawId: '129AC0000000089',
        normalizedDocumentJson: '{"lawId":"129AC0000000089"}',
        cachedAtIso: '2026-04-01T00:00:00.000Z',
      });
      const getLawRes = await store.getPublicLawCache('129AC0000000089');
      const prefixKeysRes = await store.listKeysByPrefix('u1::case::');
      const putBlobRes = await store.putEncryptedBlob('blob_001', new Uint8Array([1, 2, 3, 4]));
      const getBlobRes = await store.getEncryptedBlob('blob_001');
      const quotaRes = await store.estimateStorageQuota();
      const clearRes = await store.clearAllLocalData();
      const afterClearRes = await store.getChunk('u1::case::c1::meta');

      // Assert
      expect(putChunkRes.ok && getChunkRes.ok && missingChunkRes.ok).toBe(true);
      if (getChunkRes.ok && missingChunkRes.ok) {
        expect(getChunkRes.value?.key).toBe('u1::case::c1::meta');
        expect(missingChunkRes.value).toBeNull();
      }
      expect(putLawRes.ok && getLawRes.ok && prefixKeysRes.ok).toBe(true);
      if (getLawRes.ok && prefixKeysRes.ok) {
        expect(getLawRes.value?.lawId).toBe('129AC0000000089');
        // 公開法令キャッシュが暗号化チャンク一覧へ混入しないこと
        expect(prefixKeysRes.value).toEqual(['u1::case::c1::meta']);
      }
      expect(putBlobRes.ok && getBlobRes.ok && quotaRes.ok && clearRes.ok && afterClearRes.ok).toBe(
        true,
      );
      if (getBlobRes.ok && quotaRes.ok && afterClearRes.ok) {
        expect(Array.from(getBlobRes.value ?? [])).toEqual([1, 2, 3, 4]);
        expect(quotaRes.value.quotaBytes).toBeGreaterThan(0);
        expect(afterClearRes.value).toBeNull();
      }
    });
  });

  describe('[Falsification] 破壊的テスト・空入力・QuotaExceeded・I/O例外変換', () => {
    it('[Falsification #1/#3] B02-F01: 空キー・空ciphertextBase64・空blobId・空lawIdは INVALID_INPUT を返す', async () => {
      // Arrange
      const store = createB02IndexedDbVaultStore({ backend: createInMemoryBackend() });

      // Act
      const emptyKey = await store.putChunk({
        key: '   ',
        revision: 1,
        updatedAtIso: '2026-04-01T00:00:00.000Z',
        envelope: makeEnvelope('a'),
      });
      const emptyCipher = await store.putChunk({
        key: 'u1::global::cfg',
        revision: 1,
        updatedAtIso: '2026-04-01T00:00:00.000Z',
        envelope: { ...makeEnvelope('a'), ciphertextBase64: '' },
      });
      const emptyBlobId = await store.putEncryptedBlob('', new Uint8Array([1]));
      const emptyLawId = await store.putPublicLawCache({
        lawId: '',
        normalizedDocumentJson: '{}',
        cachedAtIso: '2026-04-01T00:00:00.000Z',
      });

      // Assert
      for (const failure of [emptyKey, emptyCipher, emptyBlobId, emptyLawId]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #10] B02-F02: QuotaExceededError は QUOTA_EXCEEDED、一般トランザクション中断は EXTERNAL_IO_ERROR へ変換する', async () => {
      // Arrange
      const quotaErr = new Error('Quota exceeded');
      quotaErr.name = 'QuotaExceededError';
      const quotaBackend: IndexedDbBackendPort = {
        ...createInMemoryBackend(),
        async put() {
          throw quotaErr;
        },
        async get() {
          throw new Error('Transaction aborted');
        },
      };
      const store = createB02IndexedDbVaultStore({ backend: quotaBackend });

      // Act
      const quotaRes = await store.putEncryptedBlob('blob_big', new Uint8Array([9]));
      const ioRes = await store.getChunk('u1::global::cfg');

      // Assert
      expect(quotaRes.ok).toBe(false);
      if (!quotaRes.ok) expect(quotaRes.error.code).toBe('QUOTA_EXCEEDED');

      expect(ioRes.ok).toBe(false);
      if (!ioRes.ok) expect(ioRes.error.code).toBe('EXTERNAL_IO_ERROR');
    });

    it('[Confirmation] B02-C02: listPublicLawCache・deletePublicLawCache・clearPublicLawCache が公開法令ストアのみを操作し暗号化ストアを保全する', async () => {
      // Arrange
      const store = createB02IndexedDbVaultStore({ backend: createInMemoryBackend() });
      await store.putChunk({
        key: 'u1::global::cfg',
        revision: 1,
        updatedAtIso: '2026-04-01T00:00:00.000Z',
        envelope: makeEnvelope('keep_chunk'),
      });
      await store.putEncryptedBlob('blob_keep', new Uint8Array([7, 8, 9]));
      await store.putPublicLawCache({
        lawId: '403AC0000000090',
        normalizedDocumentJson: '{"lawTitle":"借地借家法"}',
        cachedAtIso: '2026-04-02T00:00:00.000Z',
      });
      await store.putPublicLawCache({
        lawId: '129AC0000000089',
        normalizedDocumentJson: '{"lawTitle":"民法"}',
        cachedAtIso: '2026-04-01T00:00:00.000Z',
      });

      // Act
      const listed = await store.listPublicLawCache();
      const deleted = await store.deletePublicLawCache('129AC0000000089');
      const afterDelete = await store.listPublicLawCache();
      const cleared = await store.clearPublicLawCache();
      const afterClear = await store.listPublicLawCache();
      const chunkStillThere = await store.getChunk('u1::global::cfg');
      const blobStillThere = await store.getEncryptedBlob('blob_keep');

      // Assert
      expect(listed.ok && deleted.ok && afterDelete.ok && cleared.ok && afterClear.ok).toBe(true);
      if (listed.ok && afterDelete.ok && afterClear.ok) {
        expect(listed.value.map((r) => r.lawId)).toEqual(['129AC0000000089', '403AC0000000090']);
        expect(afterDelete.value.map((r) => r.lawId)).toEqual(['403AC0000000090']);
        expect(afterClear.value).toEqual([]);
      }
      expect(chunkStillThere.ok && chunkStillThere.value !== null).toBe(true);
      expect(blobStillThere.ok && blobStillThere.value !== null).toBe(true);
    });

    it('[Falsification #1/#8] B02-F03: deletePublicLawCache の空入力は INVALID_INPUT、バックエンド障害は EXTERNAL_IO_ERROR を返す', async () => {
      // Arrange
      const failingBackend: IndexedDbBackendPort = {
        ...createInMemoryBackend(),
        async listKeys() {
          throw new Error('IDB listKeys failure');
        },
        async clearStore() {
          throw new Error('IDB clearStore failure');
        },
      };
      const store = createB02IndexedDbVaultStore({ backend: failingBackend });

      // Act
      const emptyDelete = await store.deletePublicLawCache('   ');
      const listErr = await store.listPublicLawCache();
      const clearErr = await store.clearPublicLawCache();

      // Assert
      expect(emptyDelete.ok).toBe(false);
      if (!emptyDelete.ok) expect(emptyDelete.error.code).toBe('INVALID_INPUT');
      expect(listErr.ok).toBe(false);
      if (!listErr.ok) expect(listErr.error.code).toBe('EXTERNAL_IO_ERROR');
      expect(clearErr.ok).toBe(false);
      if (!clearErr.ok) expect(clearErr.error.code).toBe('EXTERNAL_IO_ERROR');
    });
  });

  describe('IndexedDbVaultStoreContract.clearAll (ローカル金庫完全削除)', () => {
    const originalIndexedDb = globalThis.indexedDB;

    afterEach(() => {
      Object.defineProperty(globalThis, 'indexedDB', {
        value: originalIndexedDb,
        configurable: true,
        writable: true,
      });
    });

    it('[Confirmation] B02-C03: clearAll() が単一 readwrite トランザクションで kv_encrypted と encrypted_blobs を完全消去する', async () => {
      // Arrange
      const clearedStores: string[] = [];
      let txStoreNames: string[] = [];
      const fakeDb = {
        transaction(storeNames: string | string[], mode: string) {
          expect(mode).toBe('readwrite');
          txStoreNames = Array.isArray(storeNames) ? storeNames : [storeNames];
          const tx: {
            oncomplete: (() => void) | null;
            onerror: (() => void) | null;
            objectStore: (name: string) => { clear: () => void };
          } = {
            oncomplete: null,
            onerror: null,
            objectStore(name: string) {
              return {
                clear() {
                  clearedStores.push(name);
                },
              };
            },
          };
          queueMicrotask(() => {
            tx.oncomplete?.();
          });
          return tx;
        },
      };
      Object.defineProperty(globalThis, 'indexedDB', {
        value: {
          open() {
            const req: {
              result: typeof fakeDb;
              onsuccess: (() => void) | null;
              onerror: (() => void) | null;
              onupgradeneeded: (() => void) | null;
            } = {
              result: fakeDb,
              onsuccess: null,
              onerror: null,
              onupgradeneeded: null,
            };
            queueMicrotask(() => {
              req.onsuccess?.();
            });
            return req;
          },
        },
        configurable: true,
        writable: true,
      });

      // Act
      const res = await indexedDbVaultStore.clearAll();

      // Assert
      expect(res).toEqual({ ok: true, value: true });
      expect(txStoreNames).toEqual(['kv_encrypted', 'encrypted_blobs']);
      expect(clearedStores).toEqual(['kv_encrypted', 'encrypted_blobs']);
    });

    it('[Falsification #8] B02-F04: IndexedDB 非対応・トランザクション障害時に未捕捉例外を投げず INVALID_INPUT Result を返す', async () => {
      // Arrange: IndexedDB unavailable
      Object.defineProperty(globalThis, 'indexedDB', {
        value: undefined,
        configurable: true,
        writable: true,
      });

      // Act
      const unavailableRes = await indexedDbVaultStore.clearAll();

      // Assert
      expect(unavailableRes.ok).toBe(false);
      if (!unavailableRes.ok) {
        expect(unavailableRes.error.code).toBe('INVALID_INPUT');
      }
    });
  });

  describe('[v1.9] REQ-152 金庫外グローバル e-Gov キャッシュ（全4種・TTL・LRU・隔離）', () => {
    it('[Confirmation] B02-C08: 全4種別保存/取得/一覧/削除/clearEgovCache（暗号化領域無干渉）と clearAllLocalData 連動消去', async () => {
      const { EGOV_CACHE_POLICY } = await import('../indexedDbVaultStore.contract');
      const backend = createInMemoryBackend();
      const store = createB02IndexedDbVaultStore({ backend });

      expect(EGOV_CACHE_POLICY.SEARCH_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
      expect(EGOV_CACHE_POLICY.DOCUMENT_TTL_MS).toBe(90 * 24 * 60 * 60 * 1000);
      expect(EGOV_CACHE_POLICY.REVISION_TTL_MS).toBe(90 * 24 * 60 * 60 * 1000);
      expect(EGOV_CACHE_POLICY.MAX_SEARCH_ENTRIES).toBe(150);
      expect(EGOV_CACHE_POLICY.MAX_LAW_TEXT_ENTRIES).toBe(80);
      expect(EGOV_CACHE_POLICY.MAX_REVISION_ENTRIES).toBe(80);

      // 暗号化チャンクを投入
      await store.putChunk({
        key: 'case:1:meta',
        revision: 1,
        updatedAtIso: '2026-12-01T00:00:00.000Z',
        envelope: makeEnvelope('1'),
      });

      const entryKinds = ['title-search', 'keyword-search', 'law-data', 'law-revisions'] as const;
      for (const kind of entryKinds) {
        const putRes = await store.putEgovCacheEntry({
          cacheKey: `${kind}:sample`,
          kind,
          queryLabel: `サンプル-${kind}`,
          payloadJson: JSON.stringify({ kind }),
          cachedAtIso: '2026-12-01T00:00:00.000Z',
          lastAccessedAtIso: '2026-12-01T00:00:00.000Z',
          ttlMs:
            kind === 'title-search' || kind === 'keyword-search'
              ? EGOV_CACHE_POLICY.SEARCH_TTL_MS
              : EGOV_CACHE_POLICY.DOCUMENT_TTL_MS,
        });
        expect(putRes.ok).toBe(true);
      }

      const listAll = await store.listEgovCacheEntries();
      expect(listAll.ok).toBe(true);
      if (listAll.ok) expect(listAll.value).toHaveLength(4);

      const cleared = await store.clearEgovCache();
      expect(cleared.ok).toBe(true);
      // 暗号化領域には干渉しない
      const chunkStillThere = await store.getChunk('case:1:meta');
      expect(chunkStillThere.ok && chunkStillThere.value !== null).toBe(true);

      // clearAllLocalData では両方消去
      await store.putEgovCacheEntry({
        cacheKey: 'law-data:129AC0000000089',
        kind: 'law-data',
        queryLabel: '民法',
        payloadJson: '{}',
        cachedAtIso: '2026-12-01T00:00:00.000Z',
        lastAccessedAtIso: '2026-12-01T00:00:00.000Z',
        ttlMs: EGOV_CACHE_POLICY.DOCUMENT_TTL_MS,
      });
      await store.clearAllLocalData();
      const afterWipe = await store.listEgovCacheEntries();
      expect(afterWipe.ok && afterWipe.value.length === 0).toBe(true);
    });

    it('[Falsification] B02-F08: law-data 81件目で最古 lastAccessedAtIso が LRU 刈り込みされ空 cacheKey は拒否される', async () => {
      const { EGOV_CACHE_POLICY } = await import('../indexedDbVaultStore.contract');
      const backend = createInMemoryBackend();
      const store = createB02IndexedDbVaultStore({ backend });

      const bad = await store.putEgovCacheEntry({
        cacheKey: '   ',
        kind: 'law-data',
        queryLabel: 'bad',
        payloadJson: '{}',
        cachedAtIso: '2026-12-01T00:00:00.000Z',
        lastAccessedAtIso: '2026-12-01T00:00:00.000Z',
        ttlMs: EGOV_CACHE_POLICY.DOCUMENT_TTL_MS,
      });
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.error.code).toBe('INVALID_INPUT');

      for (let i = 1; i <= 81; i += 1) {
        const ts = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
        await store.putEgovCacheEntry({
          cacheKey: `law-data:LAW-${i}`,
          kind: 'law-data',
          queryLabel: `法${i}`,
          payloadJson: '{}',
          cachedAtIso: ts,
          lastAccessedAtIso: ts,
          ttlMs: EGOV_CACHE_POLICY.DOCUMENT_TTL_MS,
        });
      }
      const list = await store.listEgovCacheEntries('law-data');
      expect(list.ok).toBe(true);
      if (list.ok) {
        expect(list.value.length).toBeLessThanOrEqual(80);
        expect(list.value.some((e) => e.cacheKey === 'law-data:LAW-1')).toBe(false);
      }
    });
  });
});
