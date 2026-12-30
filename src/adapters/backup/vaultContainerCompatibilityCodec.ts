/**
 * 実装 B-16: VaultContainerCompatibilityCodec (Rev.1)
 * 参照IF定義書: docs/interfaces/B16-vault-container-compatibility-codec.md
 * データフォーマット正本: docs/DATA_FORMAT_SPEC.md (SemVer 1.0.0)
 * 所属抽象層: pure-logic-boundary (adapters-backup)
 */
import { gcm } from '@noble/ciphers/aes.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { vaultBackupSerializer as defaultBackupSerializer } from '../../domain/backup/vaultBackupSerializer';
import {
  type CanonicalVaultBackupBundle,
  CURRENT_DATA_FORMAT_VERSION,
  DEFAULT_OUTER_PADDING_BLOCK_SIZE,
  MAX_OUTER_PADDING_BLOCK_SIZE,
  MAX_UNCOMPRESSED_META_BYTES,
  MIN_OUTER_PADDING_BLOCK_SIZE,
  OUTER_CIPHER_SUITE_ID_CASCADE_V1,
  OUTER_COMPRESSION_ID_DEFLATE_RAW,
  OUTER_HEADER_BYTE_LENGTH,
  OUTER_HKDF_INFO_LABEL,
  type VaultBackupSerializer,
} from '../../domain/backup/vaultBackupSerializer.contract';
import type {
  CsprngPort,
  DataFormatSemVer,
  DomainErrorCode,
  Result,
} from '../../domain/common/contracts';
import {
  ARGON2_ITERATIONS_BOUNDS,
  ARGON2_MEMORY_KIB_BOUNDS,
  ARGON2_PARALLELISM_BOUNDS,
  type Argon2Params,
} from '../../domain/config/vaultConfigPolicy.contract';
import { cascadeAeadCipher as defaultCascadeCipher } from '../../domain/crypto/cascadeAeadCipher';
import type { CascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher.contract';
import { createB01CryptoWorkerClient } from '../crypto/b01CryptoWorkerClient';
import type { CryptoWorkerClient } from '../crypto/cryptoWorkerClient.contract';
import type {
  DecodedVaultContainerResult,
  DecodeVaultContainerInput,
  DeflateCodecPort,
  EncodedVaultContainerResult,
  EncodeVaultContainerInput,
  OuterKdfSpec,
  VaultContainerCompatibilityCodec,
  VaultContainerCompatibilityCodecDeps,
  VaultContainerHeaderSummary,
  VersionedVaultContainerCodec,
} from './vaultContainerCompatibilityCodec.contract';

const OUTER_AES_HKDF_INFO = new TextEncoder().encode(`${OUTER_HKDF_INFO_LABEL}:AES-256-GCM`);
const OUTER_XCHACHA_HKDF_INFO = new TextEncoder().encode(
  `${OUTER_HKDF_INFO_LABEL}:XCHACHA20-POLY1305`,
);
const CASCADE_OVERHEAD_BYTES = 32; // AES-GCM 16B tag + XChaCha20-Poly1305 16B tag

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(
  code: DomainErrorCode,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): Result<T> {
  return {
    ok: false,
    error: details ? { code, message, details } : { code, message },
  };
}

function createDefaultCsprng(): CsprngPort {
  return {
    randomBytes(length: number): Uint8Array {
      const out = new Uint8Array(length);
      globalThis.crypto.getRandomValues(out);
      return out;
    },
  };
}

function concatChunks(chunks: readonly Uint8Array[], totalBytes: number): Uint8Array {
  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function createWebStandardDeflateCodec(): DeflateCodecPort {
  return {
    async compressRaw(input: Uint8Array): Promise<Result<Uint8Array>> {
      if (!(input instanceof Uint8Array)) {
        return err('INVALID_INPUT', '圧縮入力は Uint8Array である必要があります。');
      }
      if (typeof CompressionStream === 'undefined') {
        return err('EXTERNAL_IO_ERROR', 'この環境では CompressionStream が利用できません。');
      }
      try {
        const stream = new CompressionStream('deflate-raw');
        const writer = stream.writable.getWriter();
        const writePromise = writer.write(new Uint8Array(input)).then(() => writer.close());
        const reader = stream.readable.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            total += value.byteLength;
          }
        }
        await writePromise;
        return ok(concatChunks(chunks, total));
      } catch {
        return err('EXTERNAL_IO_ERROR', 'DEFLATE 圧縮ストリーム処理に失敗しました。');
      }
    },

    async decompressRaw(input: Uint8Array, maxOutputBytes: number): Promise<Result<Uint8Array>> {
      if (!(input instanceof Uint8Array)) {
        return err('INVALID_INPUT', '展開入力は Uint8Array である必要があります。');
      }
      if (!Number.isInteger(maxOutputBytes) || maxOutputBytes < 0) {
        return err('INVALID_INPUT', 'maxOutputBytes は 0 以上の整数である必要があります。');
      }
      if (typeof DecompressionStream === 'undefined') {
        return err('EXTERNAL_IO_ERROR', 'この環境では DecompressionStream が利用できません。');
      }
      try {
        const stream = new DecompressionStream('deflate-raw');
        const writer = stream.writable.getWriter();
        const writePromise = writer
          .write(new Uint8Array(input))
          .then(() => writer.close())
          .catch(() => {
            // Cancellation by reader when size limit is exceeded may abort writer.
          });
        const reader = stream.readable.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            total += value.byteLength;
            if (total > maxOutputBytes) {
              await reader.cancel();
              return err(
                'SIZE_LIMIT_EXCEEDED',
                `展開後サイズが許容上限（${maxOutputBytes} bytes）を超過したため遮断しました。`,
              );
            }
            chunks.push(value);
          }
        }
        await writePromise;
        return ok(concatChunks(chunks, total));
      } catch {
        return err('INVALID_INPUT', 'DEFLATE 展開ストリーム処理に失敗しました。');
      }
    },
  };
}

function validateArgon2Params(params: Argon2Params): boolean {
  return (
    typeof params === 'object' &&
    params !== null &&
    Number.isInteger(params.memoryKiB) &&
    params.memoryKiB >= ARGON2_MEMORY_KIB_BOUNDS.min &&
    params.memoryKiB <= ARGON2_MEMORY_KIB_BOUNDS.max &&
    Number.isInteger(params.iterations) &&
    params.iterations >= ARGON2_ITERATIONS_BOUNDS.min &&
    params.iterations <= ARGON2_ITERATIONS_BOUNDS.max &&
    Number.isInteger(params.parallelism) &&
    params.parallelism >= ARGON2_PARALLELISM_BOUNDS.min &&
    params.parallelism <= ARGON2_PARALLELISM_BOUNDS.max
  );
}

function createV1ContainerCodec(deps: {
  readonly backupSerializer: VaultBackupSerializer;
  readonly cascadeCipher: CascadeAeadCipher;
  readonly deflateCodec: DeflateCodecPort;
  readonly csprng: CsprngPort;
}): VersionedVaultContainerCodec {
  const { backupSerializer, cascadeCipher, deflateCodec, csprng } = deps;

  return {
    formatVersion: CURRENT_DATA_FORMAT_VERSION,

    inspectHeader(containerBytes: Uint8Array): Result<VaultContainerHeaderSummary> {
      const parsed = backupSerializer.parseOuterHeader(containerBytes);
      if (!parsed.ok) {
        return parsed;
      }
      const { header } = parsed.value;
      return ok({
        detectedFormatVersion: header.formatVersion,
        cipherSuiteId: header.cipherSuiteId,
        compressionId: header.compressionId,
        paddingBlockSize: header.paddingBlockSize,
        outerArgon2Params: {
          memoryKiB: header.outerArgon2.memoryKiB,
          iterations: header.outerArgon2.iterations,
          parallelism: header.outerArgon2.parallelism,
        },
        outerCiphertextLength: header.outerCiphertextLength,
        totalContainerBytes: containerBytes.byteLength,
      });
    },

    extractOuterKdfSpec(containerBytes: Uint8Array): Result<OuterKdfSpec> {
      const parsed = backupSerializer.parseOuterHeader(containerBytes);
      if (!parsed.ok) {
        return parsed;
      }
      const { outerArgon2 } = parsed.value.header;
      return ok({
        outerArgon2Params: {
          memoryKiB: outerArgon2.memoryKiB,
          iterations: outerArgon2.iterations,
          parallelism: outerArgon2.parallelism,
        },
        outerArgon2Salt32: outerArgon2.saltBytes,
      });
    },

    async encode(
      input,
    ): Promise<
      Result<{ readonly bytes: Uint8Array; readonly compatibilityWarnings: readonly string[] }>
    > {
      const prepared = backupSerializer.prepareInnerPayloadV1(input.bundle);
      if (!prepared.ok) {
        return prepared;
      }

      const compressedRes = await deflateCodec.compressRaw(prepared.value.metadataJsonBytes);
      if (!compressedRes.ok) {
        cascadeCipher.zeroize(prepared.value.metadataJsonBytes);
        return compressedRes;
      }

      const innerPayloadRes = backupSerializer.assembleInnerPayloadV1({
        compressedMetaBytes: compressedRes.value,
        uncompressedMetaLen: prepared.value.metadataJsonBytes.byteLength,
        rawBlobFramesBytes: prepared.value.rawBlobFramesBytes,
        blobFrameCount: prepared.value.blobFrameCount,
        manifestSha256: prepared.value.manifestSha256,
      });
      cascadeCipher.zeroize(prepared.value.metadataJsonBytes);
      if (!innerPayloadRes.ok) {
        return innerPayloadRes;
      }

      const paddedRes = backupSerializer.padOuterPlaintext(
        innerPayloadRes.value,
        input.paddingBlockSize,
      );
      cascadeCipher.zeroize(innerPayloadRes.value);
      if (!paddedRes.ok) {
        return paddedRes;
      }

      const outerHkdfSalt = csprng.randomBytes(32);
      const outerAesGcmIv = csprng.randomBytes(12);
      const outerXChaChaNonce = csprng.randomBytes(24);
      const expectedCiphertextLength = paddedRes.value.byteLength + CASCADE_OVERHEAD_BYTES;

      const headerBytesRes = backupSerializer.serializeOuterHeaderV1({
        formatVersion: CURRENT_DATA_FORMAT_VERSION,
        versionTuple: { major: 1, minor: 0, patch: 0 },
        cipherSuiteId: OUTER_CIPHER_SUITE_ID_CASCADE_V1,
        compressionId: OUTER_COMPRESSION_ID_DEFLATE_RAW,
        paddingBlockSize: input.paddingBlockSize,
        outerArgon2: {
          memoryKiB: input.outerArgon2Params.memoryKiB,
          iterations: input.outerArgon2Params.iterations,
          parallelism: input.outerArgon2Params.parallelism,
          saltBytes: input.outerArgon2Salt32,
        },
        outerHkdfSalt,
        outerAesGcmIv,
        outerXChaChaNonce,
        outerCiphertextLength: expectedCiphertextLength,
      });
      if (!headerBytesRes.ok) {
        cascadeCipher.zeroize(paddedRes.value);
        return headerBytesRes;
      }

      const aesKey = hkdf(sha512, input.outerKey32, outerHkdfSalt, OUTER_AES_HKDF_INFO, 32);
      const xchachaKey = hkdf(sha512, input.outerKey32, outerHkdfSalt, OUTER_XCHACHA_HKDF_INFO, 32);
      let innerCiphertext: Uint8Array | null = null;

      try {
        const outerAad = headerBytesRes.value;
        innerCiphertext = gcm(aesKey, outerAesGcmIv, outerAad).encrypt(paddedRes.value);
        const outerCiphertext = xchacha20poly1305(xchachaKey, outerXChaChaNonce, outerAad).encrypt(
          innerCiphertext,
        );

        if (outerCiphertext.byteLength !== expectedCiphertextLength) {
          return err('CRYPTO_FAILURE', '外層暗号文長が期待値と一致しません。');
        }

        const container = new Uint8Array(OUTER_HEADER_BYTE_LENGTH + outerCiphertext.byteLength);
        container.set(outerAad, 0);
        container.set(outerCiphertext, OUTER_HEADER_BYTE_LENGTH);
        return ok({ bytes: container, compatibilityWarnings: [] });
      } catch {
        return err('CRYPTO_FAILURE', '外層二重カスケード AEAD 暗号化に失敗しました。');
      } finally {
        cascadeCipher.zeroize(aesKey);
        cascadeCipher.zeroize(xchachaKey);
        cascadeCipher.zeroize(paddedRes.value);
        if (innerCiphertext) {
          cascadeCipher.zeroize(innerCiphertext);
        }
      }
    },

    async decode(input): Promise<Result<CanonicalVaultBackupBundle>> {
      const parsedOuter = backupSerializer.parseOuterHeader(input.containerBytes);
      if (!parsedOuter.ok) {
        return parsedOuter;
      }
      const { header, headerRawBytes, outerCiphertextBytes } = parsedOuter.value;
      if (outerCiphertextBytes.byteLength < CASCADE_OVERHEAD_BYTES) {
        return err('AUTHENTICATION_FAILED', '外層暗号文長が認証タグ長未満です。');
      }

      const aesKey = hkdf(sha512, input.outerKey32, header.outerHkdfSalt, OUTER_AES_HKDF_INFO, 32);
      const xchachaKey = hkdf(
        sha512,
        input.outerKey32,
        header.outerHkdfSalt,
        OUTER_XCHACHA_HKDF_INFO,
        32,
      );
      let innerCiphertext: Uint8Array | null = null;
      let paddedPlaintext: Uint8Array | null = null;
      let innerPayload: Uint8Array | null = null;
      let uncompressedMeta: Uint8Array | null = null;

      try {
        // Authenticate-then-Decompress: BOTH outer AEAD layers MUST succeed before ANY decompression!
        try {
          innerCiphertext = xchacha20poly1305(
            xchachaKey,
            header.outerXChaChaNonce,
            headerRawBytes,
          ).decrypt(outerCiphertextBytes);
          paddedPlaintext = gcm(aesKey, header.outerAesGcmIv, headerRawBytes).decrypt(
            innerCiphertext,
          );
        } catch {
          return err(
            'AUTHENTICATION_FAILED',
            'パスフレーズ不一致または外層ヘッダ/暗号文の改ざんにより復号を拒否しました。',
          );
        }

        const unpaddedRes = backupSerializer.unpadOuterPlaintext(
          paddedPlaintext,
          header.paddingBlockSize,
        );
        if (!unpaddedRes.ok) {
          return unpaddedRes;
        }
        innerPayload = unpaddedRes.value;

        const innerSectionsRes = backupSerializer.parseInnerHeaderV1(innerPayload);
        if (!innerSectionsRes.ok) {
          return innerSectionsRes;
        }

        const maxAllowedMetaBytes = Math.min(
          innerSectionsRes.value.innerHeader.uncompressedMetaLen,
          MAX_UNCOMPRESSED_META_BYTES,
        );
        const decompressedRes = await deflateCodec.decompressRaw(
          innerSectionsRes.value.compressedMetaBytes,
          maxAllowedMetaBytes,
        );
        if (!decompressedRes.ok) {
          return decompressedRes;
        }
        uncompressedMeta = decompressedRes.value;

        return backupSerializer.decodeAndVerifyInnerPayloadV1({
          innerHeader: innerSectionsRes.value.innerHeader,
          uncompressedMetaBytes: uncompressedMeta,
          rawBlobFramesBytes: innerSectionsRes.value.rawBlobFramesBytes,
        });
      } finally {
        cascadeCipher.zeroize(aesKey);
        cascadeCipher.zeroize(xchachaKey);
        if (innerCiphertext) {
          cascadeCipher.zeroize(innerCiphertext);
        }
        if (paddedPlaintext) {
          cascadeCipher.zeroize(paddedPlaintext);
        }
        if (innerPayload) {
          cascadeCipher.zeroize(innerPayload);
        }
        if (uncompressedMeta) {
          cascadeCipher.zeroize(uncompressedMeta);
        }
      }
    },
  };
}

function compareSemVer(a: DataFormatSemVer, b: DataFormatSemVer): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i]! !== pb[i]!) {
      return pa[i]! - pb[i]!;
    }
  }
  return 0;
}

export function createVaultContainerCompatibilityCodec(
  deps: VaultContainerCompatibilityCodecDeps = {},
): VaultContainerCompatibilityCodec {
  const backupSerializer = deps.backupSerializer ?? defaultBackupSerializer;
  const cascadeCipher = deps.cascadeCipher ?? defaultCascadeCipher;
  const deflateCodec = deps.deflateCodec ?? createWebStandardDeflateCodec();
  const csprng = deps.csprng ?? createDefaultCsprng();
  let lazyCryptoWorker: CryptoWorkerClient | null = deps.cryptoWorker ?? null;

  function getCryptoWorker(): CryptoWorkerClient {
    if (!lazyCryptoWorker) {
      lazyCryptoWorker = createB01CryptoWorkerClient({ rng: csprng });
    }
    return lazyCryptoWorker;
  }

  const codecRegistry = new Map<DataFormatSemVer, VersionedVaultContainerCodec>();
  const v1Codec = createV1ContainerCodec({
    backupSerializer,
    cascadeCipher,
    deflateCodec,
    csprng,
  });
  codecRegistry.set(v1Codec.formatVersion, v1Codec);

  if (deps.additionalCodecs) {
    for (const extraCodec of deps.additionalCodecs) {
      codecRegistry.set(extraCodec.formatVersion, extraCodec);
    }
  }

  function listSupportedSorted(): readonly DataFormatSemVer[] {
    return [...codecRegistry.keys()].sort(compareSemVer);
  }

  return {
    getLatestFormatVersion(): DataFormatSemVer {
      return CURRENT_DATA_FORMAT_VERSION;
    },

    listSupportedFormatVersions(): readonly DataFormatSemVer[] {
      return listSupportedSorted();
    },

    inspectContainerHeader(containerBytes: Uint8Array): Result<VaultContainerHeaderSummary> {
      const prefixRes = backupSerializer.parseContainerVersionPrefix(containerBytes);
      if (!prefixRes.ok) {
        return prefixRes;
      }
      const codec = codecRegistry.get(prefixRes.value.formatVersion);
      if (!codec) {
        return err(
          'UNSUPPORTED_FORMAT_VERSION',
          `未対応のバックアップコンテナ版です: ${prefixRes.value.formatVersion}`,
          {
            detectedVersion: prefixRes.value.formatVersion,
            supportedVersions: listSupportedSorted(),
          },
        );
      }
      return codec.inspectHeader(containerBytes);
    },

    async encodeContainer(
      input: EncodeVaultContainerInput,
    ): Promise<Result<EncodedVaultContainerResult>> {
      if (!input || typeof input.passphrase !== 'string' || input.passphrase.trim().length === 0) {
        return err('INVALID_INPUT', 'マスターパスフレーズは空にできません。');
      }
      if (!validateArgon2Params(input.outerArgon2Params)) {
        return err('INVALID_INPUT', '外層 Argon2id パラメータが安全範囲外です。');
      }
      const paddingBlockSize = input.paddingBlockSize ?? DEFAULT_OUTER_PADDING_BLOCK_SIZE;
      if (
        !Number.isInteger(paddingBlockSize) ||
        paddingBlockSize < MIN_OUTER_PADDING_BLOCK_SIZE ||
        paddingBlockSize > MAX_OUTER_PADDING_BLOCK_SIZE
      ) {
        return err('INVALID_INPUT', 'paddingBlockSize が許容範囲外です。');
      }

      const targetVersion = input.targetFormatVersion ?? CURRENT_DATA_FORMAT_VERSION;
      const codec = codecRegistry.get(targetVersion);
      if (!codec) {
        return err(
          'UNSUPPORTED_FORMAT_VERSION',
          `指定された書き出しフォーマット版（${targetVersion}）は未登録です。`,
          {
            requestedVersion: targetVersion,
            supportedVersions: listSupportedSorted(),
          },
        );
      }

      const validatedBundle = backupSerializer.validateCanonicalBundle(input.bundle);
      if (!validatedBundle.ok) {
        return validatedBundle;
      }

      const outerArgon2Salt32 = csprng.randomBytes(32);
      const keyRes = await getCryptoWorker().deriveMvkAsync(
        input.passphrase,
        outerArgon2Salt32,
        input.outerArgon2Params,
      );
      if (!keyRes.ok) {
        return keyRes;
      }

      const outerKey32 = keyRes.value;
      try {
        const encoded = await codec.encode({
          bundle: validatedBundle.value,
          outerKey32,
          outerArgon2Params: input.outerArgon2Params,
          outerArgon2Salt32,
          paddingBlockSize,
          strictCompatibility: input.strictCompatibility ?? false,
        });
        if (!encoded.ok) {
          return encoded;
        }
        return ok({
          bytes: encoded.value.bytes,
          formatVersion: targetVersion,
          bundledBlobCount: Object.keys(validatedBundle.value.encryptedBlobs).length,
          totalBytes: encoded.value.bytes.byteLength,
          compatibilityWarnings: encoded.value.compatibilityWarnings,
        });
      } finally {
        cascadeCipher.zeroize(outerKey32);
      }
    },

    async decodeContainer(
      input: DecodeVaultContainerInput,
    ): Promise<Result<DecodedVaultContainerResult>> {
      if (!input || typeof input.passphrase !== 'string' || input.passphrase.trim().length === 0) {
        return err('INVALID_INPUT', 'マスターパスフレーズは空にできません。');
      }

      const prefixRes = backupSerializer.parseContainerVersionPrefix(input.containerBytes);
      if (!prefixRes.ok) {
        return prefixRes;
      }
      const detectedVersion = prefixRes.value.formatVersion;
      const codec = codecRegistry.get(detectedVersion);
      if (!codec) {
        return err(
          'UNSUPPORTED_FORMAT_VERSION',
          `未対応のバックアップコンテナ版です: ${detectedVersion}`,
          {
            detectedVersion,
            supportedVersions: listSupportedSorted(),
          },
        );
      }

      const kdfSpecRes = codec.extractOuterKdfSpec(input.containerBytes);
      if (!kdfSpecRes.ok) {
        return kdfSpecRes;
      }

      const keyRes = await getCryptoWorker().deriveMvkAsync(
        input.passphrase,
        kdfSpecRes.value.outerArgon2Salt32,
        kdfSpecRes.value.outerArgon2Params,
      );
      if (!keyRes.ok) {
        return keyRes;
      }

      const outerKey32 = keyRes.value;
      try {
        const decodedBundleRes = await codec.decode({
          containerBytes: input.containerBytes,
          outerKey32,
        });
        if (!decodedBundleRes.ok) {
          return decodedBundleRes;
        }
        return ok({
          detectedFormatVersion: detectedVersion,
          bundle: decodedBundleRes.value,
          bundledBlobCount: Object.keys(decodedBundleRes.value.encryptedBlobs).length,
        });
      } finally {
        cascadeCipher.zeroize(outerKey32);
      }
    },
  };
}
