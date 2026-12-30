/**
 * 部品 B-02（互換 KV/Blob 実装）: IndexedDbVaultStore
 * 参照IF定義書: docs/interfaces/B02-indexeddb-vault-store.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
import type { Result } from '../../domain/contracts';
import type { IndexedDbVaultStoreContract, VaultStoreBucket } from './indexedDbVaultStore.contract';

const DB_NAME = 'shokoban_e2ee_vault_v1';
const DB_VERSION = 1;
const STORE_KV = 'kv_encrypted';
const STORE_BLOBS = 'encrypted_blobs';

function resolveStoreName(bucket: VaultStoreBucket): string {
  return bucket === 'kv' ? STORE_KV : STORE_BLOBS;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this runtime.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) db.createObjectStore(STORE_KV);
      if (!db.objectStoreNames.contains(STORE_BLOBS)) db.createObjectStore(STORE_BLOBS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed.'));
  });
}

function classifyIdbError(err: unknown): Result<never> {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'QuotaExceededError') {
    return {
      ok: false,
      error: { code: 'NO_STORAGE_CAPACITY', message: '端末ローカル保存容量の上限に達しました。' },
    };
  }
  return {
    ok: false,
    error: {
      code: 'INVALID_INPUT',
      message: err instanceof Error ? err.message : 'IndexedDB操作に失敗しました。',
    },
  };
}

export const indexedDbVaultStore: IndexedDbVaultStoreContract = {
  async set(bucket: VaultStoreBucket, key: string, value: unknown): Promise<Result<true>> {
    if (!key.trim()) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: '保存キーが空です。' } };
    }
    try {
      const db = await openVaultDb();
      const storeName = resolveStoreName(bucket);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB put failed.'));
      });
      return { ok: true, value: true };
    } catch (err) {
      return classifyIdbError(err);
    }
  },

  async get<T>(bucket: VaultStoreBucket, key: string): Promise<Result<T | undefined>> {
    if (!key.trim()) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: '取得キーが空です。' } };
    }
    try {
      const db = await openVaultDb();
      const storeName = resolveStoreName(bucket);
      const value = await new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB get failed.'));
      });
      return { ok: true, value };
    } catch (err) {
      return classifyIdbError(err);
    }
  },

  async remove(bucket: VaultStoreBucket, key: string): Promise<Result<true>> {
    if (!key.trim()) {
      return { ok: false, error: { code: 'INVALID_INPUT', message: '削除キーが空です。' } };
    }
    try {
      const db = await openVaultDb();
      const storeName = resolveStoreName(bucket);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed.'));
      });
      return { ok: true, value: true };
    } catch (err) {
      return classifyIdbError(err);
    }
  },

  async listKeys(bucket: VaultStoreBucket): Promise<Result<readonly string[]>> {
    try {
      const db = await openVaultDb();
      const storeName = resolveStoreName(bucket);
      const keys = await new Promise<string[]>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAllKeys();
        req.onsuccess = () => resolve(req.result.map(String));
        req.onerror = () => reject(req.error ?? new Error('IndexedDB listKeys failed.'));
      });
      return { ok: true, value: keys };
    } catch (err) {
      return classifyIdbError(err);
    }
  },

  async clearAll(): Promise<Result<true>> {
    try {
      const db = await openVaultDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_KV, STORE_BLOBS], 'readwrite');
        tx.objectStore(STORE_KV).clear();
        tx.objectStore(STORE_BLOBS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clearAll failed.'));
      });
      return { ok: true, value: true };
    } catch (err) {
      return classifyIdbError(err);
    }
  },
};
