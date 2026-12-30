/**
 * 実装 B-01: CryptoWorkerClient
 * 参照IF定義書: docs/interfaces/B01-crypto-worker-client.md
 * 所属抽象層: pure-logic-boundary (adapters-crypto)
 */
import { argon2id } from '@noble/hashes/argon2.js';
import type {
  AadContext,
  CascadeEnvelope,
  CsprngPort,
  DualHashDigest,
  Result,
} from '../../domain/common/contracts';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import type { Argon2Params } from '../../domain/config/vaultConfigPolicy.contract';
import { cascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher';
import {
  MIN_PADDING_BLOCK_SIZE_BYTES,
  PAYLOAD_BLOCK_SIZE_BYTES,
} from '../../domain/crypto/cascadeAeadCipher.contract';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import type {
  B01CryptoWorkerClientDeps,
  B01CryptoWorkerRequest,
  B01CryptoWorkerResponse,
  CryptoProgressEvent,
  CryptoWorkerClient,
  CryptoWorkerPort,
} from './cryptoWorkerClient.contract';

const DEFAULT_TIMEOUT_MS = 30_000;
const KEY_LENGTH_BYTES = 32;
const MIN_SALT_LENGTH_BYTES = 16;

interface PendingWorkerRequest {
  readonly resolve: (result: Result<unknown>) => void;
  readonly timer: ReturnType<typeof setTimeout>;
  readonly onProgress?: (ev: CryptoProgressEvent) => void;
  readonly cleanupBuffers: readonly Uint8Array[];
}

function createDefaultCsprng(): CsprngPort {
  return {
    randomBytes(length: number): Uint8Array {
      const output = new Uint8Array(length);
      if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
        globalThis.crypto.getRandomValues(output);
      }
      return output;
    },
  };
}

const MAX_PADDING_BLOCK_SIZE_BYTES = PAYLOAD_BLOCK_SIZE_BYTES * 16;

function isValidBlockSize(blockSize: number): boolean {
  return (
    Number.isInteger(blockSize) &&
    blockSize >= MIN_PADDING_BLOCK_SIZE_BYTES &&
    blockSize <= MAX_PADDING_BLOCK_SIZE_BYTES &&
    (blockSize & (blockSize - 1)) === 0
  );
}

export function createB01CryptoWorkerClient(
  deps: B01CryptoWorkerClientDeps = {},
): CryptoWorkerClient {
  const rng = deps.rng ?? createDefaultCsprng();
  const defaultTimeoutMs = deps.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;

  let activeWorker: CryptoWorkerPort | null = null;
  let requestSequence = 0;
  const pending = new Map<string, PendingWorkerRequest>();

  function zeroizeBuffers(buffers: readonly Uint8Array[]): void {
    for (const buf of buffers) {
      cascadeAeadCipher.zeroize(buf);
    }
  }

  function failAllPendingAndResetWorker(
    errorCode: 'TIMEOUT' | 'EXTERNAL_IO_ERROR',
    message: string,
  ): void {
    const workerToStop = activeWorker;
    activeWorker = null;
    if (workerToStop) {
      workerToStop.onmessage = null;
      workerToStop.onerror = null;
      let terminateIgnored = false;
      try {
        workerToStop.terminate();
      } catch {
        terminateIgnored = true;
      }
      void terminateIgnored;
    }

    const entries = [...pending.values()];
    pending.clear();
    for (const entry of entries) {
      clearTimeout(entry.timer);
      zeroizeBuffers(entry.cleanupBuffers);
      entry.resolve({
        ok: false,
        error: { code: errorCode, message },
      });
    }
  }

  function ensureWorker(): CryptoWorkerPort | null {
    if (activeWorker) {
      return activeWorker;
    }
    const created = deps.createWorker ? deps.createWorker() : null;
    if (!created) {
      return null;
    }

    created.onmessage = (event: MessageEvent) => {
      const message = event.data as B01CryptoWorkerResponse | undefined;
      if (!message || typeof message.id !== 'string') {
        return;
      }
      const entry = pending.get(message.id);
      if (!entry) {
        return;
      }
      if (message.kind === 'progress' && message.progress) {
        entry.onProgress?.(message.progress);
        return;
      }
      if (message.kind === 'result' && message.result) {
        clearTimeout(entry.timer);
        pending.delete(message.id);
        zeroizeBuffers(entry.cleanupBuffers);
        if (!message.result.ok && message.result.error.code === 'CRYPTO_FAILURE') {
          entry.resolve({
            ok: false,
            error: {
              code: 'CRYPTO_FAILURE',
              message: '暗号処理または認証検証に失敗しました。',
            },
          });
          return;
        }
        entry.resolve(message.result);
      }
    };

    created.onerror = () => {
      failAllPendingAndResetWorker(
        'EXTERNAL_IO_ERROR',
        '暗号処理Workerで回復不能なエラーが発生しました。',
      );
    };

    activeWorker = created;
    return activeWorker;
  }

  function dispatchToWorker<T>(
    worker: CryptoWorkerPort,
    op: B01CryptoWorkerRequest['op'],
    payload: unknown,
    timeoutMs: number,
    cleanupBuffers: readonly Uint8Array[],
    onProgress?: (ev: CryptoProgressEvent) => void,
  ): Promise<Result<T>> {
    const requestId = `b01-${++requestSequence}`;
    return new Promise<Result<T>>((resolve) => {
      const timer = setTimeout(() => {
        if (!pending.has(requestId)) {
          return;
        }
        failAllPendingAndResetWorker('TIMEOUT', '暗号処理がタイムアウトしました。');
      }, timeoutMs);

      pending.set(requestId, {
        resolve: resolve as (result: Result<unknown>) => void,
        timer,
        onProgress,
        cleanupBuffers,
      });

      try {
        const message: B01CryptoWorkerRequest = {
          id: requestId,
          op,
          payload,
        };
        worker.postMessage(message);
      } catch {
        clearTimeout(timer);
        pending.delete(requestId);
        zeroizeBuffers(cleanupBuffers);
        resolve({
          ok: false,
          error: {
            code: 'EXTERNAL_IO_ERROR',
            message: '暗号Workerへのリクエスト送信に失敗しました。',
          },
        });
      }
    });
  }

  return {
    async deriveMvkAsync(
      passphrase: string,
      salt: Uint8Array,
      params: Argon2Params,
      onProgress?: (ev: CryptoProgressEvent) => void,
      timeoutMs?: number,
    ): Promise<Result<Uint8Array>> {
      if (typeof passphrase !== 'string' || passphrase.length === 0) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'パスフレーズは空にできません。' },
        };
      }
      if (!(salt instanceof Uint8Array) || salt.length < MIN_SALT_LENGTH_BYTES) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Saltは16バイト以上必要です。' },
        };
      }
      const validatedParams = vaultConfigPolicy.resolveSafeArgon2Params(null, params);
      if (!validatedParams.ok) {
        return validatedParams;
      }

      const effectiveTimeout = timeoutMs ?? defaultTimeoutMs;
      if (!Number.isFinite(effectiveTimeout) || effectiveTimeout <= 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'タイムアウト値は正の数値である必要があります。',
          },
        };
      }

      const worker = ensureWorker();
      if (worker) {
        return dispatchToWorker<Uint8Array>(
          worker,
          'derive-mvk',
          { passphrase, salt, params: validatedParams.value },
          effectiveTimeout,
          [],
          onProgress,
        );
      }

      // Web Worker非対応環境向け安全フォールバック
      const passphraseBytes = new TextEncoder().encode(passphrase);
      try {
        onProgress?.({ phase: 'argon2-kdf', percent: 0 });
        const derived = argon2id(passphraseBytes, salt, {
          m: validatedParams.value.memoryKiB,
          t: validatedParams.value.iterations,
          p: validatedParams.value.parallelism,
          dkLen: KEY_LENGTH_BYTES,
        });
        onProgress?.({ phase: 'argon2-kdf', percent: 100 });
        return { ok: true, value: derived };
      } catch {
        return {
          ok: false,
          error: { code: 'CRYPTO_FAILURE', message: 'Argon2id鍵導出に失敗しました。' },
        };
      } finally {
        cascadeAeadCipher.zeroize(passphraseBytes);
      }
    },

    async encryptBytesAsync(
      plaintext: Uint8Array,
      key: Uint8Array,
      aad: AadContext,
      blockSize?: number,
    ): Promise<Result<CascadeEnvelope>> {
      if (!(plaintext instanceof Uint8Array)) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '平文はUint8Arrayである必要があります。' },
        };
      }
      if (!(key instanceof Uint8Array) || key.length !== KEY_LENGTH_BYTES) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '暗号鍵は32バイトである必要があります。' },
        };
      }
      const aadCheck = cascadeAeadCipher.canonicalizeAad(aad);
      if (!aadCheck.ok) {
        return aadCheck;
      }
      if (blockSize !== undefined && !isValidBlockSize(blockSize)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'blockSizeが範囲外または2のべき乗ではありません。',
          },
        };
      }

      const worker = ensureWorker();
      if (worker) {
        const keyCopy = new Uint8Array(key);
        const plaintextCopy = new Uint8Array(plaintext);
        return dispatchToWorker<CascadeEnvelope>(
          worker,
          'encrypt-bytes',
          { plaintext: plaintextCopy, key: keyCopy, aad, blockSize },
          defaultTimeoutMs,
          [keyCopy, plaintextCopy],
        );
      }

      return cascadeAeadCipher.encryptCascade(plaintext, key, aad, rng, { blockSize });
    },

    async decryptBytesAsync(
      envelope: CascadeEnvelope,
      key: Uint8Array,
      expectedAad: AadContext,
    ): Promise<Result<Uint8Array>> {
      if (!(key instanceof Uint8Array) || key.length !== KEY_LENGTH_BYTES) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '復号鍵は32バイトである必要があります。' },
        };
      }
      const aadCheck = cascadeAeadCipher.canonicalizeAad(expectedAad);
      if (!aadCheck.ok) {
        return aadCheck;
      }

      const worker = ensureWorker();
      if (worker) {
        const keyCopy = new Uint8Array(key);
        return dispatchToWorker<Uint8Array>(
          worker,
          'decrypt-bytes',
          { envelope, key: keyCopy, expectedAad },
          defaultTimeoutMs,
          [keyCopy],
        );
      }

      const decrypted = cascadeAeadCipher.decryptCascade(envelope, key, expectedAad);
      if (!decrypted.ok) {
        return {
          ok: false,
          error: {
            code: decrypted.error.code,
            message: '暗号データの復号または認証検証に失敗しました。',
          },
        };
      }
      return decrypted;
    },

    async computeDualHashAsync(data: Uint8Array): Promise<Result<DualHashDigest>> {
      if (!(data instanceof Uint8Array)) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '入力データはUint8Arrayである必要があります。' },
        };
      }

      const worker = ensureWorker();
      if (worker) {
        return dispatchToWorker<DualHashDigest>(
          worker,
          'dual-hash',
          { data },
          defaultTimeoutMs,
          [],
        );
      }

      return dualHashDigestEngine.computeDualHash(data);
    },

    terminateWorker(): void {
      failAllPendingAndResetWorker('EXTERNAL_IO_ERROR', '暗号Workerが明示的に終了されました。');
    },
  };
}
