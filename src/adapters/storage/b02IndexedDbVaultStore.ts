/**
 * 実装 B-02: IndexedDbVaultStore
 * 参照IF定義書: docs/interfaces/B02-indexeddb-vault-store.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import {
  type B02IndexedDbVaultStoreDeps,
  EGOV_CACHE_POLICY,
  type EgovCacheEntryKind,
  type EgovCacheEntryRecord,
  type IndexedDbBackendPort,
  type IndexedDbStoreNamespace,
  type IndexedDbVaultStore,
  type PublicLawCacheRecord,
  type StoredEncryptedChunkRecord,
} from './indexedDbVaultStore.contract';

const DB_NAME = 'shokoban_vault_v2';
const DB_VERSION = 1;
const ALL_STORES: readonly IndexedDbStoreNamespace[] = [
  'encrypted_chunks',
  'encrypted_blobs',
  'public_law_cache',
];

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function classifyIdbError(error: unknown, fallbackMessage: string): Result<never> {
  if (error instanceof Error && error.name === 'QuotaExceededError') {
    return err('QUOTA_EXCEEDED', 'ブラウザのローカル保存容量（IndexedDB）の上限に達しました。');
  }
  return err('EXTERNAL_IO_ERROR', fallbackMessage);
}

function createBrowserIndexedDbBackend(): IndexedDbBackendPort {
  const openDb = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is unavailable in this runtime.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const storeName of ALL_STORES) {
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName);
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
    });

  return {
    async put(store, key, value) {
      const db = await openDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).put(value, key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('IndexedDB put failed.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB put aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async get<T>(store: IndexedDbStoreNamespace, key: string): Promise<T | null> {
      const db = await openDb();
      try {
        return await new Promise<T | null>((resolve, reject) => {
          const tx = db.transaction(store, 'readonly');
          const req = tx.objectStore(store).get(key);
          req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
          req.onerror = () => reject(req.error ?? new Error('IndexedDB get failed.'));
        });
      } finally {
        db.close();
      }
    },

    async listKeys(store) {
      const db = await openDb();
      try {
        return await new Promise<readonly string[]>((resolve, reject) => {
          const tx = db.transaction(store, 'readonly');
          const req = tx.objectStore(store).getAllKeys();
          req.onsuccess = () => resolve(req.result.map((item) => String(item)));
          req.onerror = () => reject(req.error ?? new Error('IndexedDB listKeys failed.'));
        });
      } finally {
        db.close();
      }
    },

    async delete(store, key) {
      const db = await openDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB delete aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async clearStore(store) {
      const db = await openDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clearStore failed.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB clearStore aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async clearAllStores() {
      const db = await openDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction([...ALL_STORES], 'readwrite');
          for (const storeName of ALL_STORES) {
            tx.objectStore(storeName).clear();
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear failed.'));
          tx.onabort = () => reject(tx.error ?? new Error('IndexedDB clear aborted.'));
        });
      } finally {
        db.close();
      }
    },

    async estimateQuota() {
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        return {
          usageBytes: est.usage ?? 0,
          quotaBytes: est.quota ?? 0,
        };
      }
      return { usageBytes: 0, quotaBytes: 0 };
    },
  };
}

export function createB02IndexedDbVaultStore(
  deps: B02IndexedDbVaultStoreDeps = {},
): IndexedDbVaultStore {
  const backend = deps.backend ?? createBrowserIndexedDbBackend();

  return {
    async putChunk(record: StoredEncryptedChunkRecord): Promise<Result<void>> {
      if (typeof record.key !== 'string' || record.key.trim().length === 0) {
        return err('INVALID_INPUT', 'チャンク保存キーは空文字にできません。');
      }
      if (!Number.isInteger(record.revision) || record.revision < 0) {
        return err('INVALID_INPUT', 'チャンク revision は0以上の整数である必要があります。');
      }
      if (
        !record.envelope ||
        typeof record.envelope.ciphertextBase64 !== 'string' ||
        record.envelope.ciphertextBase64.trim().length === 0
      ) {
        return err('INVALID_INPUT', '暗号化エンベロープの ciphertextBase64 が空です。');
      }

      try {
        await backend.put('encrypted_chunks', record.key, record);
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, '暗号化チャンクのローカル保存に失敗しました。');
      }
    },

    async getChunk(key: string): Promise<Result<StoredEncryptedChunkRecord | null>> {
      if (typeof key !== 'string' || key.trim().length === 0) {
        return err('INVALID_INPUT', '取得キーは空文字にできません。');
      }
      try {
        const value = await backend.get<StoredEncryptedChunkRecord>('encrypted_chunks', key);
        return ok(value);
      } catch (error) {
        return classifyIdbError(error, '暗号化チャンクの読込に失敗しました。');
      }
    },

    async listKeysByPrefix(prefix: string): Promise<Result<readonly string[]>> {
      if (typeof prefix !== 'string') {
        return err('INVALID_INPUT', 'prefix は文字列である必要があります。');
      }
      try {
        const keys = await backend.listKeys('encrypted_chunks');
        return ok(keys.filter((key) => key.startsWith(prefix)).sort());
      } catch (error) {
        return classifyIdbError(error, '暗号化チャンクキー一覧の取得に失敗しました。');
      }
    },

    async deleteChunk(key: string): Promise<Result<void>> {
      if (typeof key !== 'string' || key.trim().length === 0) {
        return err('INVALID_INPUT', '削除キーは空文字にできません。');
      }
      try {
        await backend.delete('encrypted_chunks', key);
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, '暗号化チャンクの削除に失敗しました。');
      }
    },

    async putEncryptedBlob(blobId: string, bytes: Uint8Array): Promise<Result<void>> {
      if (typeof blobId !== 'string' || blobId.trim().length === 0) {
        return err('INVALID_INPUT', 'blobId は空文字にできません。');
      }
      if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
        return err('INVALID_INPUT', '暗号化Blobデータは空でない Uint8Array である必要があります。');
      }
      try {
        await backend.put('encrypted_blobs', blobId, bytes);
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, '暗号化Blobのローカル保存に失敗しました。');
      }
    },

    async getEncryptedBlob(blobId: string): Promise<Result<Uint8Array | null>> {
      if (typeof blobId !== 'string' || blobId.trim().length === 0) {
        return err('INVALID_INPUT', 'blobId は空文字にできません。');
      }
      try {
        const bytes = await backend.get<Uint8Array>('encrypted_blobs', blobId);
        return ok(bytes);
      } catch (error) {
        return classifyIdbError(error, '暗号化Blobの読込に失敗しました。');
      }
    },

    async deleteEncryptedBlob(blobId: string): Promise<Result<void>> {
      if (typeof blobId !== 'string' || blobId.trim().length === 0) {
        return err('INVALID_INPUT', 'blobId は空文字にできません。');
      }
      try {
        await backend.delete('encrypted_blobs', blobId);
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, '暗号化Blobの削除に失敗しました。');
      }
    },

    async putPublicLawCache(record: PublicLawCacheRecord): Promise<Result<void>> {
      if (typeof record.lawId !== 'string' || record.lawId.trim().length === 0) {
        return err('INVALID_INPUT', 'lawId は空文字にできません。');
      }
      if (
        typeof record.normalizedDocumentJson !== 'string' ||
        record.normalizedDocumentJson.trim().length === 0
      ) {
        return err('INVALID_INPUT', 'normalizedDocumentJson は空文字にできません。');
      }
      try {
        await backend.put('public_law_cache', record.lawId, record);
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, '公開法令キャッシュの保存に失敗しました。');
      }
    },

    async getPublicLawCache(lawId: string): Promise<Result<PublicLawCacheRecord | null>> {
      if (typeof lawId !== 'string' || lawId.trim().length === 0) {
        return err('INVALID_INPUT', 'lawId は空文字にできません。');
      }
      try {
        const record = await backend.get<PublicLawCacheRecord>('public_law_cache', lawId);
        return ok(record);
      } catch (error) {
        return classifyIdbError(error, '公開法令キャッシュの読込に失敗しました。');
      }
    },

    async listPublicLawCache(): Promise<Result<readonly PublicLawCacheRecord[]>> {
      try {
        const keys = [...(await backend.listKeys('public_law_cache'))].sort((a, b) =>
          a.localeCompare(b),
        );
        const records: PublicLawCacheRecord[] = [];
        for (const key of keys) {
          const item = await backend.get<PublicLawCacheRecord>('public_law_cache', key);
          if (item) {
            records.push(item);
          }
        }
        return ok(records);
      } catch (error) {
        return classifyIdbError(error, '公開法令キャッシュ一覧の取得に失敗しました。');
      }
    },

    async deletePublicLawCache(lawId: string): Promise<Result<void>> {
      if (typeof lawId !== 'string' || lawId.trim().length === 0) {
        return err('INVALID_INPUT', 'lawId は空文字にできません。');
      }
      try {
        await backend.delete('public_law_cache', lawId);
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, '公開法令キャッシュの削除に失敗しました。');
      }
    },

    async clearPublicLawCache(): Promise<Result<void>> {
      try {
        if (backend.clearStore) {
          await backend.clearStore('public_law_cache');
        } else {
          const keys = await backend.listKeys('public_law_cache');
          for (const key of keys) {
            await backend.delete('public_law_cache', key);
          }
        }
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, '公開法令キャッシュの全消去に失敗しました。');
      }
    },

    async putEgovCacheEntry(record: EgovCacheEntryRecord): Promise<Result<void>> {
      if (typeof record.cacheKey !== 'string' || record.cacheKey.trim().length === 0) {
        return err('INVALID_INPUT', 'cacheKey は空文字にできません。');
      }
      if (typeof record.payloadJson !== 'string' || record.payloadJson.trim().length === 0) {
        return err('INVALID_INPUT', 'payloadJson は空文字にできません。');
      }
      if (!Number.isFinite(record.ttlMs) || record.ttlMs <= 0) {
        return err('INVALID_INPUT', 'ttlMs は正の有限数値で指定してください。');
      }
      try {
        const normalizedKey = record.cacheKey.trim();
        await backend.put('public_law_cache', normalizedKey, {
          ...record,
          cacheKey: normalizedKey,
        });

        const isSearchKind = (k: EgovCacheEntryKind): boolean =>
          k === 'title-search' || k === 'keyword-search';
        const cap = isSearchKind(record.kind)
          ? EGOV_CACHE_POLICY.MAX_SEARCH_ENTRIES
          : record.kind === 'law-data'
            ? EGOV_CACHE_POLICY.MAX_LAW_TEXT_ENTRIES
            : EGOV_CACHE_POLICY.MAX_REVISION_ENTRIES;

        const keys = await backend.listKeys('public_law_cache');
        const sameGroup: EgovCacheEntryRecord[] = [];
        for (const key of keys) {
          const raw = await backend.get<Record<string, unknown>>('public_law_cache', key);
          if (!raw || typeof raw.cacheKey !== 'string' || typeof raw.kind !== 'string') continue;
          const entry = raw as unknown as EgovCacheEntryRecord;
          const matchesGroup = isSearchKind(record.kind)
            ? isSearchKind(entry.kind)
            : entry.kind === record.kind;
          if (matchesGroup) {
            sameGroup.push(entry);
          }
        }
        if (sameGroup.length > cap) {
          sameGroup.sort((a, b) => a.lastAccessedAtIso.localeCompare(b.lastAccessedAtIso));
          const excess = sameGroup.length - cap;
          for (let i = 0; i < excess; i += 1) {
            const victim = sameGroup[i];
            if (victim) {
              await backend.delete('public_law_cache', victim.cacheKey);
            }
          }
        }
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, 'e-Gov キャッシュエントリの保存に失敗しました。');
      }
    },

    async getEgovCacheEntry(
      cacheKey: string,
      accessedAtIso?: string,
    ): Promise<Result<EgovCacheEntryRecord | null>> {
      const normalizedKey = typeof cacheKey === 'string' ? cacheKey.trim() : '';
      if (normalizedKey.length === 0) {
        return err('INVALID_INPUT', 'cacheKey は空文字にできません。');
      }
      try {
        const raw = await backend.get<Record<string, unknown>>('public_law_cache', normalizedKey);
        if (!raw || typeof raw.cacheKey !== 'string' || typeof raw.kind !== 'string') {
          return ok(null);
        }
        const entry = raw as unknown as EgovCacheEntryRecord;
        if (accessedAtIso && accessedAtIso.trim().length > 0) {
          const touched: EgovCacheEntryRecord = {
            ...entry,
            lastAccessedAtIso: accessedAtIso,
          };
          await backend.put('public_law_cache', normalizedKey, touched);
          return ok(touched);
        }
        return ok(entry);
      } catch (error) {
        return classifyIdbError(error, 'e-Gov キャッシュエントリの読込に失敗しました。');
      }
    },

    async listEgovCacheEntries(
      kind?: EgovCacheEntryKind,
    ): Promise<Result<readonly EgovCacheEntryRecord[]>> {
      try {
        const keys = await backend.listKeys('public_law_cache');
        const records: EgovCacheEntryRecord[] = [];
        for (const key of keys) {
          const raw = await backend.get<Record<string, unknown>>('public_law_cache', key);
          if (!raw || typeof raw.cacheKey !== 'string' || typeof raw.kind !== 'string') continue;
          const entry = raw as unknown as EgovCacheEntryRecord;
          if (!kind || entry.kind === kind) {
            records.push(entry);
          }
        }
        records.sort((a, b) => b.lastAccessedAtIso.localeCompare(a.lastAccessedAtIso));
        return ok(records);
      } catch (error) {
        return classifyIdbError(error, 'e-Gov キャッシュ一覧の取得に失敗しました。');
      }
    },

    async deleteEgovCacheEntry(cacheKey: string): Promise<Result<void>> {
      const normalizedKey = typeof cacheKey === 'string' ? cacheKey.trim() : '';
      if (normalizedKey.length === 0) {
        return err('INVALID_INPUT', 'cacheKey は空文字にできません。');
      }
      try {
        await backend.delete('public_law_cache', normalizedKey);
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, 'e-Gov キャッシュエントリの削除に失敗しました。');
      }
    },

    async clearEgovCache(): Promise<Result<void>> {
      try {
        if (backend.clearStore) {
          await backend.clearStore('public_law_cache');
        } else {
          const keys = await backend.listKeys('public_law_cache');
          for (const key of keys) {
            await backend.delete('public_law_cache', key);
          }
        }
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, 'e-Gov キャッシュの全消去に失敗しました。');
      }
    },

    async estimateStorageQuota() {
      try {
        const quota = await backend.estimateQuota();
        return ok(quota);
      } catch (error) {
        return classifyIdbError(error, 'ローカルストレージ容量の推定に失敗しました。');
      }
    },

    async clearAllLocalData(): Promise<Result<void>> {
      try {
        await backend.clearAllStores();
        return ok(undefined);
      } catch (error) {
        return classifyIdbError(error, 'ローカルデータの完全消去に失敗しました。');
      }
    },
  };
}

export const defaultB02IndexedDbVaultStore: IndexedDbVaultStore = createB02IndexedDbVaultStore();
