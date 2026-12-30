import { argon2id } from '@noble/hashes/argon2.js';
import { base64Codec } from '../domain/common/base64';
import type {
  AadContext as CanonicalAadContext,
  CascadeEnvelope as CanonicalCascadeEnvelope,
  CsprngPort,
} from '../domain/common/contracts';
import type {
  AadContext,
  Argon2Params,
  CascadeEnvelope,
  DualHashDigest,
  Result,
} from '../domain/contracts';
import { cascadeAeadCipher } from '../domain/crypto/cascadeAeadCipher';
import {
  LEGACY_V1_CIPHER_SUITE,
  type LegacyV1AadContext,
  type LegacyV1CascadeEnvelope,
  MIN_PADDING_BLOCK_SIZE_BYTES,
} from '../domain/crypto/cascadeAeadCipher.contract';
import { dualHashDigestEngine } from '../domain/crypto/dualHashDigestEngine';

const browserRng: CsprngPort = {
  randomBytes(length: number): Uint8Array {
    const buf = new Uint8Array(length);
    crypto.getRandomValues(buf);
    return buf;
  },
};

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

function deriveKekArgon2id(passphrase: string, params: Argon2Params): Result<Uint8Array> {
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
      dkLen: 32,
    });
    return { ok: true, value: derived };
  } catch {
    return {
      ok: false,
      error: { code: 'CRYPTO_OOM_FALLBACK_FAILED', message: 'Argon2id鍵導出に失敗しました。' },
    };
  }
}

type WorkerRequest =
  | { id: string; op: 'deriveKek'; passphrase: string; params: Argon2Params }
  | {
      id: string;
      op: 'encrypt';
      plaintext: Uint8Array;
      dek: Uint8Array;
      context: AadContext;
      blockSize?: number;
    }
  | { id: string; op: 'decrypt'; envelope: CascadeEnvelope; dek: Uint8Array; context: AadContext }
  | { id: string; op: 'hash'; bytes: Uint8Array };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.op === 'deriveKek') {
      let res = deriveKekArgon2id(req.passphrase, req.params);
      let usedParams = req.params;
      if (!res.ok && req.params.memoryKiB > 32768) {
        // 低メモリ端末向け安全下限フォールバック (32MiB / t=6)
        usedParams = {
          ...req.params,
          memoryKiB: 32768,
          iterations: Math.max(6, req.params.iterations),
        };
        res = deriveKekArgon2id(req.passphrase, usedParams);
      }
      self.postMessage({ id: req.id, res, usedParams });
      return;
    }
    if (req.op === 'encrypt') {
      const normalizedBlockSize =
        req.blockSize !== undefined && req.blockSize >= MIN_PADDING_BLOCK_SIZE_BYTES
          ? req.blockSize
          : MIN_PADDING_BLOCK_SIZE_BYTES;
      const enc = cascadeAeadCipher.encryptCascade(
        req.plaintext,
        req.dek,
        toCanonicalAad(req.context),
        browserRng,
        { blockSize: normalizedBlockSize },
      );
      const res: Result<CascadeEnvelope> = enc.ok
        ? { ok: true, value: enc.value }
        : {
            ok: false,
            error: {
              code: enc.error.code === 'INVALID_INPUT' ? 'INVALID_INPUT' : 'CRYPTO_AUTH_FAILED',
              message: enc.error.message,
            },
          };
      self.postMessage({ id: req.id, res });
      return;
    }
    if (req.op === 'decrypt') {
      const dec =
        req.envelope.suite === LEGACY_V1_CIPHER_SUITE
          ? cascadeAeadCipher.decryptLegacyV1Envelope(
              req.envelope as LegacyV1CascadeEnvelope,
              req.dek,
              toLegacyV1Aad(req.context),
            )
          : cascadeAeadCipher.decryptCascade(
              req.envelope as CanonicalCascadeEnvelope,
              req.dek,
              toCanonicalAad(req.context),
            );
      const res: Result<Uint8Array> = dec.ok
        ? { ok: true, value: dec.value }
        : {
            ok: false,
            error: {
              code: dec.error.code === 'INVALID_INPUT' ? 'INVALID_INPUT' : 'CRYPTO_AUTH_FAILED',
              message: dec.error.message,
            },
          };
      self.postMessage({ id: req.id, res });
      return;
    }
    if (req.op === 'hash') {
      const hashed = dualHashDigestEngine.computeDualHash(req.bytes);
      const res: Result<DualHashDigest> = hashed.ok
        ? { ok: true, value: hashed.value }
        : {
            ok: false,
            error: { code: 'INVALID_INPUT', message: hashed.error.message },
          };
      self.postMessage({ id: req.id, res });
    }
  } catch {
    self.postMessage({
      id: req.id,
      res: {
        ok: false,
        error: { code: 'CRYPTO_AUTH_FAILED', message: '暗号Worker内部エラーが発生しました。' },
      },
    });
  }
};
