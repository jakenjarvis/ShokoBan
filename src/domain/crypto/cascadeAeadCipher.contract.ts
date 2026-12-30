/**
 * IF契約 D-01: CascadeAeadCipher
 * 参照IF定義書: docs/interfaces/D01-cascade-aead-cipher.md
 * 所属抽象層: pure-logic-boundary (domain-crypto)
 */
import type {
  AadContext,
  CascadeEnvelope,
  CsprngPort,
  Result,
  VaultScope,
} from '../common/contracts';

export const LEGACY_V1_CIPHER_SUITE = 'shokoban-cascade-aes256gcm-xchacha20poly1305-v1' as const;

/** REQ-143 / REQ-155: 暗号パディングの正規ブロックサイズ定数（単一正本） */
export const MIN_PADDING_BLOCK_SIZE_BYTES = 256 as const;
export const KEY_WRAP_BLOCK_SIZE_BYTES = 256 as const;
export const PAYLOAD_BLOCK_SIZE_BYTES = 4096 as const;
export const BLOB_BLOCK_SIZE_BYTES = 4096 as const;

export interface LegacyV1AadContext {
  readonly suite: typeof LEGACY_V1_CIPHER_SUITE;
  readonly tenantUid: string;
  readonly scope: VaultScope;
  readonly caseId: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly version: number;
}

export interface LegacyV1CascadeEnvelope {
  readonly suite: typeof LEGACY_V1_CIPHER_SUITE;
  readonly saltBase64: string;
  readonly aesIvBase64: string;
  readonly xchachaNonceBase64: string;
  readonly ciphertextBase64: string;
  readonly aadCanonical: string;
  readonly blockSize: number;
}

export interface CascadeEncryptOptions {
  readonly blockSize?: number;
}

export interface CascadeAeadCipher {
  canonicalizeAad(ctx: AadContext): Result<string>;
  padBytes(plaintext: Uint8Array, blockSize: number): Result<Uint8Array>;
  unpadBytes(padded: Uint8Array, blockSize: number): Result<Uint8Array>;
  encryptCascade(
    plaintext: Uint8Array,
    masterOrDekKey: Uint8Array,
    aad: AadContext,
    rng: CsprngPort,
    options?: CascadeEncryptOptions,
  ): Result<CascadeEnvelope>;
  decryptCascade(
    envelope: CascadeEnvelope,
    masterOrDekKey: Uint8Array,
    expectedAad: AadContext,
  ): Result<Uint8Array>;
  /**
   * 読取専用の後方互換復号（旧 `src/domain/cryptoPrimitives.ts` で暗号化された既存データ救済用）。
   * - `suite` 不一致・空/`|` 含む AAD セグメント・非整数/`< 1` の `version`・鍵長 ≠ 32・`blockSize` 範囲外・
   *   Base64 破損・`salt < 16` / `aesIv !== 12` / `xchachaNonce !== 24` は `INVALID_INPUT`。
   * - 7 要素正規 AAD (`[suite, tenantUid, scope, caseId, entityType, entityId, version].join('|')`) 不一致・
   *   AEAD 認証タグ不一致・パディング破損は `CRYPTO_FAILURE`。
   * - 導出鍵および中間パディングバッファは `finally` で必ず Zeroize する。
   */
  decryptLegacyV1Envelope(
    envelope: LegacyV1CascadeEnvelope,
    masterOrDekKey: Uint8Array,
    expectedAad: LegacyV1AadContext,
  ): Result<Uint8Array>;
  zeroize(buffer: Uint8Array): void;
}
