/**
 * IF契約 D-28: VaultBackupSerializer (Rev.2)
 * 参照IF定義書: docs/interfaces/D28-vault-backup-serializer.md
 * データフォーマット正本: docs/DATA_FORMAT_SPEC.md (SemVer 1.0.0)
 * 所属抽象層: pure-logic-boundary (domain-backup)
 */
import type { DataFormatSemVer, DataFormatSemVerTuple, Result } from '../common/contracts';

/** docs/DATA_FORMAT_SPEC.md と完全一致必須の現行データフォーマット版 */
export const CURRENT_DATA_FORMAT_VERSION: DataFormatSemVer = '1.0.0';
export const SUPPORTED_DATA_FORMAT_VERSIONS: readonly DataFormatSemVer[] = ['1.0.0'] as const;

export const SHOKOBAN_VAULT_MAGIC_BYTES: readonly number[] = [
  0x53,
  0x48,
  0x4b,
  0x42,
  0x56,
  0x4c,
  0x54,
  0x00, // "SHKBVLT\0"
] as const;
export const SHOKOBAN_INNER_MAGIC_BYTES: readonly number[] = [
  0x53,
  0x48,
  0x4b,
  0x49, // "SHKI"
] as const;

export const OUTER_HEADER_BYTE_LENGTH = 152 as const;
export const INNER_HEADER_BYTE_LENGTH = 52 as const;
export const OUTER_CIPHER_SUITE_ID_CASCADE_V1 = 0x01 as const;
export const OUTER_COMPRESSION_ID_DEFLATE_RAW = 0x01 as const;
export const DEFAULT_OUTER_PADDING_BLOCK_SIZE = 65_536 as const;
export const MIN_OUTER_PADDING_BLOCK_SIZE = 4_096 as const;
export const MAX_OUTER_PADDING_BLOCK_SIZE = 1_048_576 as const;
export const MAX_UNCOMPRESSED_META_BYTES = 134_217_728 as const; // 128 MiB
export const OUTER_HKDF_INFO_LABEL = 'SHOKOBAN-VAULT-CONTAINER-V1-OUTER-AEAD' as const;

export const SUPPORTED_INNER_CIPHER_SUITES: readonly string[] = [
  'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
  'shokoban-cascade-aes256gcm-xchacha20poly1305-v1',
] as const;

/**
 * 内層に格納される暗号化済みエンベロープ（現行/旧スイート表記双方を受け入れる構造契約）
 */
export interface BackupCascadeEnvelope {
  readonly suite: string;
  readonly saltBase64: string;
  readonly aesIvBase64: string;
  readonly xchachaNonceBase64: string;
  readonly ciphertextBase64: string;
  readonly aadCanonical: string;
  readonly blockSize: number;
}

/**
 * アプリ内部の正規化済みバックアップ束（互換維持層と各バージョンコーデックの共通内部モデル）
 */
export interface CanonicalVaultBackupBundle<
  THeader extends object = Readonly<Record<string, unknown>>,
> {
  readonly exportedAtIso: string;
  readonly header: THeader;
  readonly encryptedGlobal: BackupCascadeEnvelope;
  readonly encryptedCases: Readonly<Record<string, BackupCascadeEnvelope>>;
  readonly encryptedBlobs: Readonly<Record<string, BackupCascadeEnvelope>>;
}

export interface OuterArgon2HeaderParams {
  readonly memoryKiB: number;
  readonly iterations: number;
  readonly parallelism: number;
  readonly saltBytes: Uint8Array; // 32 bytes
}

export interface OuterContainerHeaderV1 {
  readonly formatVersion: DataFormatSemVer;
  readonly versionTuple: DataFormatSemVerTuple;
  readonly cipherSuiteId: number;
  readonly compressionId: number;
  readonly paddingBlockSize: number;
  readonly outerArgon2: OuterArgon2HeaderParams;
  readonly outerHkdfSalt: Uint8Array; // 32 bytes
  readonly outerAesGcmIv: Uint8Array; // 12 bytes
  readonly outerXChaChaNonce: Uint8Array; // 24 bytes
  readonly outerCiphertextLength: number;
}

export interface ParsedOuterContainerV1 {
  readonly header: OuterContainerHeaderV1;
  /** 外層 AEAD の AAD として直接結合される先頭 152 バイトの生バイト列 */
  readonly headerRawBytes: Uint8Array;
  readonly outerCiphertextBytes: Uint8Array;
}

export interface InnerContainerHeaderV1 {
  readonly innerFlags: number;
  readonly compressedMetaLen: number;
  readonly uncompressedMetaLen: number;
  readonly blobFrameCount: number;
  readonly manifestSha256: Uint8Array; // 32 bytes
}

export interface PreparedInnerPayloadV1 {
  readonly metadataJsonBytes: Uint8Array;
  readonly rawBlobFramesBytes: Uint8Array;
  readonly blobFrameCount: number;
  readonly manifestSha256: Uint8Array; // 32 bytes
}

export interface ParsedInnerPayloadSectionsV1 {
  readonly innerHeader: InnerContainerHeaderV1;
  readonly compressedMetaBytes: Uint8Array;
  readonly rawBlobFramesBytes: Uint8Array;
}

export interface ReferencedBlobKeyCollectionInput {
  readonly globalBlobKeys: readonly (string | null | undefined)[];
  readonly caseBlobKeysByCaseId: Readonly<Record<string, readonly (string | null | undefined)[]>>;
}

export interface ContainerVersionPrefix {
  readonly formatVersion: DataFormatSemVer;
  readonly versionTuple: DataFormatSemVerTuple;
}

export interface VaultBackupSerializer {
  parseDataFormatSemVer(raw: string): Result<DataFormatSemVerTuple>;
  formatDataFormatSemVer(tuple: DataFormatSemVerTuple): Result<DataFormatSemVer>;
  validateCanonicalBundle(bundle: unknown): Result<CanonicalVaultBackupBundle>;
  parseContainerVersionPrefix(containerBytes: Uint8Array): Result<ContainerVersionPrefix>;
  serializeOuterHeaderV1(header: OuterContainerHeaderV1): Result<Uint8Array>;
  parseOuterHeader(containerBytes: Uint8Array): Result<ParsedOuterContainerV1>;
  padOuterPlaintext(innerBytes: Uint8Array, paddingBlockSize?: number): Result<Uint8Array>;
  unpadOuterPlaintext(paddedBytes: Uint8Array, paddingBlockSize: number): Result<Uint8Array>;
  prepareInnerPayloadV1(bundle: CanonicalVaultBackupBundle): Result<PreparedInnerPayloadV1>;
  assembleInnerPayloadV1(input: {
    readonly compressedMetaBytes: Uint8Array;
    readonly uncompressedMetaLen: number;
    readonly rawBlobFramesBytes: Uint8Array;
    readonly blobFrameCount: number;
    readonly manifestSha256: Uint8Array;
  }): Result<Uint8Array>;
  parseInnerHeaderV1(innerPayloadBytes: Uint8Array): Result<ParsedInnerPayloadSectionsV1>;
  decodeAndVerifyInnerPayloadV1(input: {
    readonly innerHeader: InnerContainerHeaderV1;
    readonly uncompressedMetaBytes: Uint8Array;
    readonly rawBlobFramesBytes: Uint8Array;
  }): Result<CanonicalVaultBackupBundle>;
  collectReferencedBlobKeys(input: ReferencedBlobKeyCollectionInput): readonly string[];
}
