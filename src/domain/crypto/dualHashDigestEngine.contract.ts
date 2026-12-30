/**
 * IF契約 D-02: DualHashDigestEngine
 * 参照IF定義書: docs/interfaces/D02-dual-hash-digest-engine.md
 * 所属抽象層: pure-logic-boundary (domain-crypto)
 */
import type { DualHashDigest, Result } from '../common/contracts';

export interface DualHashVerificationResult {
  readonly matched: boolean;
  readonly sha256Matched: boolean;
  readonly sha512Matched: boolean;
  readonly actual: DualHashDigest;
}

export interface DualHashDigestEngine {
  computeDualHash(data: Uint8Array): Result<DualHashDigest>;
  verifyDualHash(data: Uint8Array, expected: DualHashDigest): Result<DualHashVerificationResult>;
  validateDigestFormat(digest: DualHashDigest): Result<DualHashDigest>;
  constantTimeEqualHex(a: string, b: string): boolean;
}
