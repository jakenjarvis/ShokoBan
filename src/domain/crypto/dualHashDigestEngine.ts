/**
 * 実装 D-02: DualHashDigestEngine
 * 参照IF定義書: docs/interfaces/D02-dual-hash-digest-engine.md
 * 所属抽象層: pure-logic-boundary (domain-crypto)
 */
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { DualHashDigest, Result } from '../common/contracts';
import type {
  DualHashDigestEngine,
  DualHashVerificationResult,
} from './dualHashDigestEngine.contract';

const SHA256_LOWER_HEX_RE = /^[0-9a-f]{64}$/;
const SHA512_LOWER_HEX_RE = /^[0-9a-f]{128}$/;

export const dualHashDigestEngine: DualHashDigestEngine = {
  computeDualHash(data: Uint8Array): Result<DualHashDigest> {
    if (!(data instanceof Uint8Array)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'ハッシュ算出対象はUint8Arrayである必要があります。',
        },
      };
    }

    return {
      ok: true,
      value: {
        sha256: bytesToHex(sha256(data)),
        sha512: bytesToHex(sha512(data)),
      },
    };
  },

  validateDigestFormat(digest: DualHashDigest): Result<DualHashDigest> {
    if (
      !digest ||
      typeof digest.sha256 !== 'string' ||
      typeof digest.sha512 !== 'string' ||
      !SHA256_LOWER_HEX_RE.test(digest.sha256) ||
      !SHA512_LOWER_HEX_RE.test(digest.sha512)
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'SHA-256(64桁小文字hex)またはSHA-512(128桁小文字hex)の形式が不正です。',
        },
      };
    }

    return {
      ok: true,
      value: {
        sha256: digest.sha256,
        sha512: digest.sha512,
      },
    };
  },

  constantTimeEqualHex(a: string, b: string): boolean {
    if (typeof a !== 'string' || typeof b !== 'string') {
      return false;
    }
    if (a.length === 0 || a.length !== b.length) {
      return false;
    }

    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  },

  verifyDualHash(data: Uint8Array, expected: DualHashDigest): Result<DualHashVerificationResult> {
    const validatedExpected = this.validateDigestFormat(expected);
    if (!validatedExpected.ok) {
      return validatedExpected;
    }

    const computed = this.computeDualHash(data);
    if (!computed.ok) {
      return computed;
    }

    const sha256Matched = this.constantTimeEqualHex(
      computed.value.sha256,
      validatedExpected.value.sha256,
    );
    const sha512Matched = this.constantTimeEqualHex(
      computed.value.sha512,
      validatedExpected.value.sha512,
    );

    return {
      ok: true,
      value: {
        matched: sha256Matched && sha512Matched,
        sha256Matched,
        sha512Matched,
        actual: computed.value,
      },
    };
  },
};
