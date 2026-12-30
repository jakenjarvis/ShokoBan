/**
 * 実装 D-01: CascadeAeadCipher
 * 参照IF定義書: docs/interfaces/D01-cascade-aead-cipher.md
 * 所属抽象層: pure-logic-boundary (domain-crypto)
 */
import { gcm } from '@noble/ciphers/aes.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { base64Codec } from '../common/base64';
import {
  type AadContext,
  type CascadeEnvelope,
  CIPHER_SUITE_VERSION,
  type CsprngPort,
  type Result,
} from '../common/contracts';
import {
  type CascadeAeadCipher,
  type CascadeEncryptOptions,
  LEGACY_V1_CIPHER_SUITE,
  type LegacyV1AadContext,
  type LegacyV1CascadeEnvelope,
  MIN_PADDING_BLOCK_SIZE_BYTES,
  PAYLOAD_BLOCK_SIZE_BYTES,
} from './cascadeAeadCipher.contract';

const DEFAULT_BLOCK_SIZE = PAYLOAD_BLOCK_SIZE_BYTES;
const MIN_BLOCK_SIZE = MIN_PADDING_BLOCK_SIZE_BYTES;
const MAX_PADDING_LIMIT_BYTES = PAYLOAD_BLOCK_SIZE_BYTES * 16;
const KEY_LENGTH_BYTES = 32;
const SALT_LENGTH_BYTES = 32;
const LEGACY_V1_MIN_SALT_BYTES = 16;
const AES_IV_LENGTH_BYTES = 12;
const XCHACHA_NONCE_LENGTH_BYTES = 24;
const LENGTH_PREFIX_BYTES = 4;
const MIN_CASCADE_CIPHERTEXT_BYTES = 32; // AES-GCM tag (16B) + XChaCha20-Poly1305 tag (16B)

const AES_HKDF_INFO = new TextEncoder().encode('SHOKOBAN-V1-AES256GCM-KEY');
const XCHACHA_HKDF_INFO = new TextEncoder().encode('SHOKOBAN-V1-XCHACHA20POLY1305-KEY');
const LEGACY_V1_AES_HKDF_INFO = new TextEncoder().encode('shokoban-aes-256-gcm-v1');
const LEGACY_V1_XCHACHA_HKDF_INFO = new TextEncoder().encode('shokoban-xchacha20-poly1305-v1');

function isPowerOfTwoInRange(blockSize: number): boolean {
  if (!Number.isInteger(blockSize)) {
    return false;
  }
  if (blockSize < MIN_BLOCK_SIZE || blockSize > MAX_PADDING_LIMIT_BYTES) {
    return false;
  }
  return (blockSize & (blockSize - 1)) === 0;
}

function isValidAadSegment(value: string): boolean {
  return typeof value === 'string' && value.trim().length > 0 && !value.includes('|');
}

function canonicalizeLegacyV1Aad(ctx: LegacyV1AadContext): Result<string> {
  if (
    !ctx ||
    ctx.suite !== LEGACY_V1_CIPHER_SUITE ||
    !isValidAadSegment(ctx.tenantUid) ||
    (ctx.scope !== 'global' && ctx.scope !== 'case') ||
    !isValidAadSegment(ctx.caseId) ||
    !isValidAadSegment(ctx.entityType) ||
    !isValidAadSegment(ctx.entityId)
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'Legacy V1 AADコンテキストの必須項目が不正または禁止文字(|)を含んでいます。',
      },
    };
  }
  if (!Number.isInteger(ctx.version) || ctx.version < 1) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'Legacy V1 AADのversionは1以上の整数である必要があります。',
      },
    };
  }

  return {
    ok: true,
    value: [
      ctx.suite,
      ctx.tenantUid,
      ctx.scope,
      ctx.caseId,
      ctx.entityType,
      ctx.entityId,
      String(ctx.version),
    ].join('|'),
  };
}

function encodeBase64(bytes: Uint8Array): string {
  return base64Codec.encodeBase64(bytes);
}

function decodeStrictBase64(encoded: string): Result<Uint8Array> {
  return base64Codec.decodeBase64(encoded);
}

export const cascadeAeadCipher: CascadeAeadCipher = {
  canonicalizeAad(ctx: AadContext): Result<string> {
    if (
      !ctx ||
      !isValidAadSegment(ctx.tenantUid) ||
      (ctx.scope !== 'global' && ctx.scope !== 'case') ||
      !isValidAadSegment(ctx.caseId) ||
      !isValidAadSegment(ctx.recordType) ||
      !isValidAadSegment(ctx.recordId)
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'AADコンテキストの必須項目が不正または禁止文字(|)を含んでいます。',
        },
      };
    }
    if (!Number.isInteger(ctx.keyVersion) || ctx.keyVersion < 1) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'AADのkeyVersionは1以上の整数である必要があります。',
        },
      };
    }

    const canonical = [
      ctx.tenantUid,
      ctx.scope,
      ctx.caseId,
      ctx.recordType,
      ctx.recordId,
      String(ctx.keyVersion),
    ].join('|');
    return { ok: true, value: canonical };
  },

  padBytes(plaintext: Uint8Array, blockSize: number): Result<Uint8Array> {
    if (!(plaintext instanceof Uint8Array)) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '平文データはUint8Arrayである必要があります。' },
      };
    }
    if (!isPowerOfTwoInRange(blockSize)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'blockSizeは256〜65536の2のべき乗である必要があります。',
        },
      };
    }

    const totalLength = LENGTH_PREFIX_BYTES + plaintext.length;
    const paddedLength = Math.max(blockSize, Math.ceil(totalLength / blockSize) * blockSize);
    const padded = new Uint8Array(paddedLength);
    const view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
    view.setUint32(0, plaintext.length, false);
    padded.set(plaintext, LENGTH_PREFIX_BYTES);
    return { ok: true, value: padded };
  },

  unpadBytes(padded: Uint8Array, blockSize: number): Result<Uint8Array> {
    if (!(padded instanceof Uint8Array)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'パディングデータはUint8Arrayである必要があります。',
        },
      };
    }
    if (!isPowerOfTwoInRange(blockSize)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'blockSizeは256〜65536の2のべき乗である必要があります。',
        },
      };
    }
    if (
      padded.length < LENGTH_PREFIX_BYTES ||
      padded.length < blockSize ||
      padded.length % blockSize !== 0
    ) {
      return {
        ok: false,
        error: { code: 'CRYPTO_FAILURE', message: 'パディング済みデータの長さが不正です。' },
      };
    }

    const view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
    const plaintextLength = view.getUint32(0, false);
    const payloadEnd = LENGTH_PREFIX_BYTES + plaintextLength;
    if (payloadEnd > padded.length) {
      return {
        ok: false,
        error: { code: 'CRYPTO_FAILURE', message: 'パディング長ヘッダが破損しています。' },
      };
    }

    for (let i = payloadEnd; i < padded.length; i++) {
      if (padded[i] !== 0) {
        return {
          ok: false,
          error: {
            code: 'CRYPTO_FAILURE',
            message: 'パディング領域に不正なバイトが含まれています。',
          },
        };
      }
    }

    return { ok: true, value: padded.slice(LENGTH_PREFIX_BYTES, payloadEnd) };
  },

  encryptCascade(
    plaintext: Uint8Array,
    masterOrDekKey: Uint8Array,
    aad: AadContext,
    rng: CsprngPort,
    options?: CascadeEncryptOptions,
  ): Result<CascadeEnvelope> {
    if (!(plaintext instanceof Uint8Array)) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '平文データはUint8Arrayである必要があります。' },
      };
    }
    if (!(masterOrDekKey instanceof Uint8Array) || masterOrDekKey.length !== KEY_LENGTH_BYTES) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '暗号鍵は32バイトである必要があります。' },
      };
    }

    const blockSize = options?.blockSize ?? DEFAULT_BLOCK_SIZE;
    if (!isPowerOfTwoInRange(blockSize)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'blockSizeは256〜65536の2のべき乗である必要があります。',
        },
      };
    }

    const aadResult = this.canonicalizeAad(aad);
    if (!aadResult.ok) {
      return aadResult;
    }

    const paddedResult = this.padBytes(plaintext, blockSize);
    if (!paddedResult.ok) {
      return paddedResult;
    }

    const salt = rng.randomBytes(SALT_LENGTH_BYTES);
    const aesIv = rng.randomBytes(AES_IV_LENGTH_BYTES);
    const xchachaNonce = rng.randomBytes(XCHACHA_NONCE_LENGTH_BYTES);
    if (
      salt.length !== SALT_LENGTH_BYTES ||
      aesIv.length !== AES_IV_LENGTH_BYTES ||
      xchachaNonce.length !== XCHACHA_NONCE_LENGTH_BYTES
    ) {
      this.zeroize(paddedResult.value);
      return {
        ok: false,
        error: { code: 'CRYPTO_FAILURE', message: '暗号学的乱数の生成長が不足しています。' },
      };
    }

    const aesKey = hkdf(sha512, masterOrDekKey, salt, AES_HKDF_INFO, KEY_LENGTH_BYTES);
    const xchachaKey = hkdf(sha512, masterOrDekKey, salt, XCHACHA_HKDF_INFO, KEY_LENGTH_BYTES);
    const aadBytes = new TextEncoder().encode(aadResult.value);
    let innerCiphertext: Uint8Array | null = null;

    try {
      // 内側レイヤー: AES-256-GCM
      innerCiphertext = gcm(aesKey, aesIv, aadBytes).encrypt(paddedResult.value);
      // 外側レイヤー: XChaCha20-Poly1305
      const outerCiphertext = xchacha20poly1305(xchachaKey, xchachaNonce, aadBytes).encrypt(
        innerCiphertext,
      );

      return {
        ok: true,
        value: {
          suite: CIPHER_SUITE_VERSION,
          saltBase64: encodeBase64(salt),
          aesIvBase64: encodeBase64(aesIv),
          xchachaNonceBase64: encodeBase64(xchachaNonce),
          ciphertextBase64: encodeBase64(outerCiphertext),
          aadCanonical: aadResult.value,
          blockSize,
        },
      };
    } catch {
      return {
        ok: false,
        error: { code: 'CRYPTO_FAILURE', message: '二重カスケード暗号化処理に失敗しました。' },
      };
    } finally {
      this.zeroize(aesKey);
      this.zeroize(xchachaKey);
      this.zeroize(paddedResult.value);
      if (innerCiphertext) {
        this.zeroize(innerCiphertext);
      }
    }
  },

  decryptCascade(
    envelope: CascadeEnvelope,
    masterOrDekKey: Uint8Array,
    expectedAad: AadContext,
  ): Result<Uint8Array> {
    if (!(masterOrDekKey instanceof Uint8Array) || masterOrDekKey.length !== KEY_LENGTH_BYTES) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '復号鍵は32バイトである必要があります。' },
      };
    }
    if (!envelope || envelope.suite !== CIPHER_SUITE_VERSION) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '暗号スイートバージョンが非対応です。' },
      };
    }
    if (!isPowerOfTwoInRange(envelope.blockSize)) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'エンベロープのblockSizeが不正です。' },
      };
    }

    const expectedAadResult = this.canonicalizeAad(expectedAad);
    if (!expectedAadResult.ok) {
      return expectedAadResult;
    }
    if (envelope.aadCanonical !== expectedAadResult.value) {
      return {
        ok: false,
        error: {
          code: 'CRYPTO_FAILURE',
          message: 'AADコンテキストが一致しないため復号を拒否しました。',
        },
      };
    }

    const saltResult = decodeStrictBase64(envelope.saltBase64);
    const ivResult = decodeStrictBase64(envelope.aesIvBase64);
    const nonceResult = decodeStrictBase64(envelope.xchachaNonceBase64);
    const ciphertextResult = decodeStrictBase64(envelope.ciphertextBase64);
    if (!saltResult.ok || !ivResult.ok || !nonceResult.ok || !ciphertextResult.ok) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'エンベロープのBase64項目が不正です。' },
      };
    }
    if (
      saltResult.value.length !== SALT_LENGTH_BYTES ||
      ivResult.value.length !== AES_IV_LENGTH_BYTES ||
      nonceResult.value.length !== XCHACHA_NONCE_LENGTH_BYTES
    ) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'Salt・IV・Nonceのいずれかの長さが不正です。' },
      };
    }
    if (ciphertextResult.value.length < MIN_CASCADE_CIPHERTEXT_BYTES) {
      return {
        ok: false,
        error: { code: 'CRYPTO_FAILURE', message: '暗号文長が認証タグ長未満です。' },
      };
    }

    const aesKey = hkdf(sha512, masterOrDekKey, saltResult.value, AES_HKDF_INFO, KEY_LENGTH_BYTES);
    const xchachaKey = hkdf(
      sha512,
      masterOrDekKey,
      saltResult.value,
      XCHACHA_HKDF_INFO,
      KEY_LENGTH_BYTES,
    );
    const aadBytes = new TextEncoder().encode(expectedAadResult.value);
    let innerCiphertext: Uint8Array | null = null;
    let paddedPlaintext: Uint8Array | null = null;

    try {
      // 外側レイヤー復号: XChaCha20-Poly1305
      innerCiphertext = xchacha20poly1305(xchachaKey, nonceResult.value, aadBytes).decrypt(
        ciphertextResult.value,
      );
      // 内側レイヤー復号: AES-256-GCM
      paddedPlaintext = gcm(aesKey, ivResult.value, aadBytes).decrypt(innerCiphertext);
      return this.unpadBytes(paddedPlaintext, envelope.blockSize);
    } catch {
      return {
        ok: false,
        error: {
          code: 'CRYPTO_FAILURE',
          message: '復号または認証タグ検証に失敗しました。',
        },
      };
    } finally {
      this.zeroize(aesKey);
      this.zeroize(xchachaKey);
      if (innerCiphertext) {
        this.zeroize(innerCiphertext);
      }
      if (paddedPlaintext) {
        this.zeroize(paddedPlaintext);
      }
    }
  },

  decryptLegacyV1Envelope(
    envelope: LegacyV1CascadeEnvelope,
    masterOrDekKey: Uint8Array,
    expectedAad: LegacyV1AadContext,
  ): Result<Uint8Array> {
    if (!envelope || envelope.suite !== LEGACY_V1_CIPHER_SUITE) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'Legacy V1 暗号スイートバージョンが不正です。' },
      };
    }
    if (!(masterOrDekKey instanceof Uint8Array) || masterOrDekKey.length !== KEY_LENGTH_BYTES) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '復号鍵は32バイトである必要があります。' },
      };
    }
    if (!isPowerOfTwoInRange(envelope.blockSize)) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'Legacy V1 エンベロープのblockSizeが不正です。' },
      };
    }

    const expectedAadResult = canonicalizeLegacyV1Aad(expectedAad);
    if (!expectedAadResult.ok) {
      return expectedAadResult;
    }

    const saltResult = decodeStrictBase64(envelope.saltBase64);
    const ivResult = decodeStrictBase64(envelope.aesIvBase64);
    const nonceResult = decodeStrictBase64(envelope.xchachaNonceBase64);
    const ciphertextResult = decodeStrictBase64(envelope.ciphertextBase64);
    if (!saltResult.ok || !ivResult.ok || !nonceResult.ok || !ciphertextResult.ok) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'Legacy V1 エンベロープのBase64項目が不正です。' },
      };
    }
    if (
      saltResult.value.length < LEGACY_V1_MIN_SALT_BYTES ||
      ivResult.value.length !== AES_IV_LENGTH_BYTES ||
      nonceResult.value.length !== XCHACHA_NONCE_LENGTH_BYTES
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Legacy V1 エンベロープのSalt・IV・Nonce長が不正です。',
        },
      };
    }

    if (envelope.aadCanonical !== expectedAadResult.value) {
      return {
        ok: false,
        error: {
          code: 'CRYPTO_FAILURE',
          message: 'Legacy V1 AADコンテキストが一致しないため復号を拒否しました。',
        },
      };
    }
    if (ciphertextResult.value.length < MIN_CASCADE_CIPHERTEXT_BYTES) {
      return {
        ok: false,
        error: { code: 'CRYPTO_FAILURE', message: 'Legacy V1 暗号文長が認証タグ長未満です。' },
      };
    }

    const aesKey = hkdf(
      sha512,
      masterOrDekKey,
      saltResult.value,
      LEGACY_V1_AES_HKDF_INFO,
      KEY_LENGTH_BYTES,
    );
    const xchachaKey = hkdf(
      sha512,
      masterOrDekKey,
      saltResult.value,
      LEGACY_V1_XCHACHA_HKDF_INFO,
      KEY_LENGTH_BYTES,
    );
    const aadBytes = new TextEncoder().encode(expectedAadResult.value);
    let innerCiphertext: Uint8Array | null = null;
    let paddedPlaintext: Uint8Array | null = null;

    try {
      innerCiphertext = xchacha20poly1305(xchachaKey, nonceResult.value, aadBytes).decrypt(
        ciphertextResult.value,
      );
      paddedPlaintext = gcm(aesKey, ivResult.value, aadBytes).decrypt(innerCiphertext);
      return this.unpadBytes(paddedPlaintext, envelope.blockSize);
    } catch {
      return {
        ok: false,
        error: {
          code: 'CRYPTO_FAILURE',
          message: 'Legacy V1 復号または認証タグ検証に失敗しました。',
        },
      };
    } finally {
      this.zeroize(aesKey);
      this.zeroize(xchachaKey);
      if (innerCiphertext) {
        this.zeroize(innerCiphertext);
      }
      if (paddedPlaintext) {
        this.zeroize(paddedPlaintext);
      }
    }
  },

  zeroize(buffer: Uint8Array): void {
    buffer.fill(0);
  },
};
