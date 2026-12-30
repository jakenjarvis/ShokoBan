/**
 * B-10 CryptoWorkerClient（正規 D-01 / D-02 / Base64Codec 直結版）
 * 参照IF定義書: docs/interfaces/B01-crypto-worker-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import { argon2id } from '@noble/hashes/argon2.js';
import { base64Codec } from '../../domain/common/base64';
import type {
  AadContext as CanonicalAadContext,
  CascadeEnvelope as CanonicalCascadeEnvelope,
  CsprngPort,
} from '../../domain/common/contracts';
import type {
  AadContext,
  Argon2Params,
  CascadeEnvelope,
  DualHashDigest,
  RandomPort,
  Result,
} from '../../domain/contracts';
import { cascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher';
import {
  LEGACY_V1_CIPHER_SUITE,
  type LegacyV1AadContext,
  type LegacyV1CascadeEnvelope,
  MIN_PADDING_BLOCK_SIZE_BYTES,
} from '../../domain/crypto/cascadeAeadCipher.contract';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import type {
  CryptoWorkerClientContract,
  CryptoWorkerClientDeps,
  CryptoWorkerPort,
} from './cryptoWorkerClient.contract';

const DEFAULT_WORKER_TIMEOUT_MS = 20_000;
const ARGON2_DEFAULT_MEM_KIB = 65536;
const ARGON2_HIGH_MEM_KIB = 131072;
const ARGON2_DEFAULT_ITERATIONS = 4;
const KEY_LENGTH_BYTES = 32;

export const browserCsprng: RandomPort = {
  getBytes(length: number): Uint8Array {
    const out = new Uint8Array(length);
    crypto.getRandomValues(out);
    return out;
  },
};

function toCsprngPort(rng: RandomPort): CsprngPort {
  return {
    randomBytes(length: number): Uint8Array {
      return rng.getBytes(length);
    },
  };
}

function toCanonicalAad(ctx: AadContext): CanonicalAadContext {
  return {
    tenantUid: ctx.tenantUid,
    scope: ctx.scope,
    caseId: ctx.caseId,
    recordType: ctx.entityType,
    recordId: ctx.entityId,
    keyVersion: ctx.version,
  };
}

function toLegacyV1Aad(ctx: AadContext): LegacyV1AadContext {
  return {
    suite: LEGACY_V1_CIPHER_SUITE,
    tenantUid: ctx.tenantUid,
    scope: ctx.scope,
    caseId: ctx.caseId,
    entityType: ctx.entityType,
    entityId: ctx.entityId,
    version: ctx.version,
  };
}

function deriveKekSync(passphrase: string, params: Argon2Params): Result<Uint8Array> {
  if (!passphrase || passphrase.length < 8) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', message: 'パスフレーズは8文字以上必要です。' },
    };
  }
  if (
    !Number.isInteger(params.memoryKiB) ||
    params.memoryKiB < 32768 ||
    params.memoryKiB > 524288 ||
    !Number.isInteger(params.iterations) ||
    params.iterations < 2 ||
    params.iterations > 16 ||
    !Number.isInteger(params.parallelism) ||
    params.parallelism < 1 ||
    params.parallelism > 4
  ) {
    return {
      ok: false,
      error: { code: 'OUT_OF_RANGE', message: 'Argon2idパラメータが安全範囲外です。' },
    };
  }
  const saltRes = base64Codec.decodeBase64(params.saltBase64);
  if (!saltRes.ok || saltRes.value.length < 16) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', message: 'Argon2id Saltは16バイト以上必要です。' },
    };
  }
  try {
    const derived = argon2id(new TextEncoder().encode(passphrase), saltRes.value, {
      m: params.memoryKiB,
      t: params.iterations,
      p: params.parallelism,
      dkLen: KEY_LENGTH_BYTES,
    });
    return { ok: true, value: derived };
  } catch {
    return {
      ok: false,
      error: { code: 'CRYPTO_OOM_FALLBACK_FAILED', message: 'Argon2id鍵導出に失敗しました。' },
    };
  }
}

function createDefaultBrowserWorker(): CryptoWorkerPort | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('../../workers/crypto.worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    return null;
  }
}

export function createCryptoWorkerClient(
  deps: CryptoWorkerClientDeps = {},
): CryptoWorkerClientContract {
  const rng = deps.rng ?? browserCsprng;
  const csprng = toCsprngPort(rng);
  const timeoutMs = deps.timeoutMs ?? DEFAULT_WORKER_TIMEOUT_MS;
  const workerFactory = deps.createWorker ?? createDefaultBrowserWorker;

  let workerInstance: CryptoWorkerPort | null = null;
  let workerDisabled = false;
  let reqSeq = 0;
  const pending = new Map<
    string,
    { resolve: (payload: unknown) => void; timer: ReturnType<typeof setTimeout> }
  >();

  function failAllPendingAndResetWorker(): void {
    for (const [id, entry] of pending.entries()) {
      clearTimeout(entry.timer);
      entry.resolve(null);
      pending.delete(id);
    }
    if (workerInstance) {
      let terminateIgnored = false;
      try {
        workerInstance.terminate();
      } catch {
        terminateIgnored = true;
      }
      void terminateIgnored;
      workerInstance = null;
    }
    workerDisabled = true;
  }

  function getWorker(): CryptoWorkerPort | null {
    if (workerDisabled) return null;
    if (!workerInstance) {
      workerInstance = workerFactory();
      if (!workerInstance) {
        workerDisabled = true;
        return null;
      }
      workerInstance.onmessage = (ev: MessageEvent<{ id: string }>) => {
        const entry = pending.get(ev.data?.id);
        if (entry) {
          clearTimeout(entry.timer);
          pending.delete(ev.data.id);
          entry.resolve(ev.data);
        }
      };
      workerInstance.onerror = () => {
        failAllPendingAndResetWorker();
      };
    }
    return workerInstance;
  }

  function callWorker<T>(message: Record<string, unknown>): Promise<T | null> {
    const w = getWorker();
    if (!w) return Promise.resolve(null);
    reqSeq += 1;
    const id = `cw_${reqSeq}`;
    return new Promise<T | null>((resolve) => {
      const timer = setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          failAllPendingAndResetWorker();
          resolve(null);
        }
      }, timeoutMs);
      pending.set(id, { resolve: (data) => resolve(data as T | null), timer });
      try {
        w.postMessage({ ...message, id });
      } catch {
        clearTimeout(timer);
        pending.delete(id);
        failAllPendingAndResetWorker();
        resolve(null);
      }
    });
  }

  return {
    async deriveKekAsync(
      passphrase: string,
      params: Argon2Params,
    ): Promise<{ readonly result: Result<Uint8Array>; readonly usedParams: Argon2Params }> {
      const workerRes = await callWorker<{ res: Result<Uint8Array>; usedParams: Argon2Params }>({
        op: 'deriveKek',
        passphrase,
        params,
      });
      if (workerRes) return { result: workerRes.res, usedParams: workerRes.usedParams };
      return { result: deriveKekSync(passphrase, params), usedParams: params };
    },

    async encryptJsonAsync(
      payload: unknown,
      dek: Uint8Array,
      context: AadContext,
      blockSize = MIN_PADDING_BLOCK_SIZE_BYTES,
    ): Promise<Result<CascadeEnvelope>> {
      const normalizedBlockSize =
        blockSize >= MIN_PADDING_BLOCK_SIZE_BYTES ? blockSize : MIN_PADDING_BLOCK_SIZE_BYTES;
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      const workerRes = await callWorker<{ res: Result<CascadeEnvelope> }>({
        op: 'encrypt',
        plaintext: bytes,
        dek,
        context,
        blockSize: normalizedBlockSize,
      });
      if (workerRes) return workerRes.res;
      const enc = cascadeAeadCipher.encryptCascade(bytes, dek, toCanonicalAad(context), csprng, {
        blockSize: normalizedBlockSize,
      });
      if (!enc.ok) {
        return {
          ok: false,
          error: {
            code: enc.error.code === 'INVALID_INPUT' ? 'INVALID_INPUT' : 'CRYPTO_AUTH_FAILED',
            message: enc.error.message,
          },
        };
      }
      return { ok: true, value: enc.value };
    },

    async decryptJsonAsync<T>(
      envelope: CascadeEnvelope,
      dek: Uint8Array,
      context: AadContext,
    ): Promise<Result<T>> {
      const workerRes = await callWorker<{ res: Result<Uint8Array> }>({
        op: 'decrypt',
        envelope,
        dek,
        context,
      });
      let dec: Result<Uint8Array>;
      if (workerRes) {
        dec = workerRes.res;
      } else {
        const rawDec =
          envelope.suite === LEGACY_V1_CIPHER_SUITE
            ? cascadeAeadCipher.decryptLegacyV1Envelope(
                envelope as LegacyV1CascadeEnvelope,
                dek,
                toLegacyV1Aad(context),
              )
            : cascadeAeadCipher.decryptCascade(
                envelope as CanonicalCascadeEnvelope,
                dek,
                toCanonicalAad(context),
              );
        dec = rawDec.ok
          ? { ok: true, value: rawDec.value }
          : {
              ok: false,
              error: {
                code:
                  rawDec.error.code === 'INVALID_INPUT'
                    ? 'INVALID_INPUT'
                    : rawDec.error.message.includes('AAD')
                      ? 'CRYPTO_AAD_MISMATCH'
                      : 'CRYPTO_AUTH_FAILED',
                message: rawDec.error.message,
              },
            };
      }
      if (!dec.ok) return dec;
      try {
        return { ok: true, value: JSON.parse(new TextDecoder().decode(dec.value)) as T };
      } catch {
        return {
          ok: false,
          error: { code: 'PARSE_FAILED', message: '復号JSONの解析に失敗しました。' },
        };
      }
    },

    async computeDualHashAsync(bytes: Uint8Array): Promise<Result<DualHashDigest>> {
      const workerRes = await callWorker<{ res: Result<DualHashDigest> }>({ op: 'hash', bytes });
      if (workerRes) return workerRes.res;
      const hashed = dualHashDigestEngine.computeDualHash(bytes);
      if (!hashed.ok) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: hashed.error.message } };
      }
      return { ok: true, value: hashed.value };
    },

    createDefaultArgon2Params(highMemory = false): Argon2Params {
      return {
        memoryKiB: highMemory ? ARGON2_HIGH_MEM_KIB : ARGON2_DEFAULT_MEM_KIB,
        iterations: ARGON2_DEFAULT_ITERATIONS,
        parallelism: 1,
        saltBase64: base64Codec.encodeBase64(rng.getBytes(KEY_LENGTH_BYTES)),
      };
    },

    generateRandomKey32(): Uint8Array {
      return rng.getBytes(KEY_LENGTH_BYTES);
    },

    terminateWorker(): void {
      failAllPendingAndResetWorker();
      workerDisabled = false;
    },
  };
}

export const defaultCryptoWorkerClient = createCryptoWorkerClient();
