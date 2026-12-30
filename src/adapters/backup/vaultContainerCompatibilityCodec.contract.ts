/**
 * IF契約 B-16: VaultContainerCompatibilityCodec (Rev.1)
 * 参照IF定義書: docs/interfaces/B16-vault-container-compatibility-codec.md
 * データフォーマット正本: docs/DATA_FORMAT_SPEC.md (SemVer 1.0.0)
 * 所属抽象層: pure-logic-boundary (adapters-backup)
 */
import type {
  CanonicalVaultBackupBundle,
  VaultBackupSerializer,
} from '../../domain/backup/vaultBackupSerializer.contract';
import type { CsprngPort, DataFormatSemVer, Result } from '../../domain/common/contracts';
import type { Argon2Params } from '../../domain/config/vaultConfigPolicy.contract';
import type { CascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher.contract';
import type { CryptoWorkerClient } from '../crypto/cryptoWorkerClient.contract';

/**
 * DEFLATE (RFC 1951 / deflate-raw) 圧縮・展開の境界ポート。
 * 本番既定実装は Web Standard CompressionStream / DecompressionStream ('deflate-raw') を使用し、
 * decompress 時は maxOutputBytes を超える展開出力をストリーム単位で即時打ち切り SIZE_LIMIT_EXCEEDED を返す。
 */
export interface DeflateCodecPort {
  compressRaw(input: Uint8Array): Promise<Result<Uint8Array>>;
  decompressRaw(input: Uint8Array, maxOutputBytes: number): Promise<Result<Uint8Array>>;
}

export interface VaultContainerHeaderSummary {
  readonly detectedFormatVersion: DataFormatSemVer;
  readonly cipherSuiteId: number;
  readonly compressionId: number;
  readonly paddingBlockSize: number;
  readonly outerArgon2Params: Argon2Params;
  readonly outerCiphertextLength: number;
  readonly totalContainerBytes: number;
}

export interface EncodeVaultContainerInput {
  readonly bundle: CanonicalVaultBackupBundle;
  readonly passphrase: string;
  readonly outerArgon2Params: Argon2Params;
  /** 省略時は CURRENT_DATA_FORMAT_VERSION（現行 '1.0.0'）で書き出す */
  readonly targetFormatVersion?: DataFormatSemVer;
  /** 省略時は DEFAULT_OUTER_PADDING_BLOCK_SIZE（65536 = 64 KiB） */
  readonly paddingBlockSize?: number;
  /** true の場合、下位バージョン変換時に表現不能項目があればエラーで拒否する */
  readonly strictCompatibility?: boolean;
}

export interface EncodedVaultContainerResult {
  readonly bytes: Uint8Array;
  readonly formatVersion: DataFormatSemVer;
  readonly bundledBlobCount: number;
  readonly totalBytes: number;
  readonly compatibilityWarnings: readonly string[];
}

export interface DecodeVaultContainerInput {
  readonly containerBytes: Uint8Array;
  readonly passphrase: string;
}

export interface DecodedVaultContainerResult {
  readonly detectedFormatVersion: DataFormatSemVer;
  readonly bundle: CanonicalVaultBackupBundle;
  readonly bundledBlobCount: number;
}

export interface OuterKdfSpec {
  readonly outerArgon2Params: Argon2Params;
  readonly outerArgon2Salt32: Uint8Array;
}

/**
 * 全バージョン読み書き互換維持層の個別バージョンコーデック契約（バージョン非依存インターフェース）。
 * 登録されるすべてのバージョン V は、ヘッダ検査・KDF仕様抽出・encode（書出）・decode（読込）のすべてを実装する。
 */
export interface VersionedVaultContainerCodec {
  readonly formatVersion: DataFormatSemVer;
  inspectHeader(containerBytes: Uint8Array): Result<VaultContainerHeaderSummary>;
  extractOuterKdfSpec(containerBytes: Uint8Array): Result<OuterKdfSpec>;
  encode(input: {
    readonly bundle: CanonicalVaultBackupBundle;
    readonly outerKey32: Uint8Array;
    readonly outerArgon2Params: Argon2Params;
    readonly outerArgon2Salt32: Uint8Array;
    readonly paddingBlockSize: number;
    readonly strictCompatibility: boolean;
  }): Promise<
    Result<{ readonly bytes: Uint8Array; readonly compatibilityWarnings: readonly string[] }>
  >;
  decode(input: {
    readonly containerBytes: Uint8Array;
    readonly outerKey32: Uint8Array;
  }): Promise<Result<CanonicalVaultBackupBundle>>;
}

export interface VaultContainerCompatibilityCodecDeps {
  readonly backupSerializer?: VaultBackupSerializer;
  readonly cascadeCipher?: CascadeAeadCipher;
  readonly cryptoWorker?: CryptoWorkerClient;
  readonly deflateCodec?: DeflateCodecPort;
  readonly csprng?: CsprngPort;
  /** テスト・将来バージョン拡張用の追加バージョンコーデック注入（既定は '1.0.0' 標準コーデック登録済） */
  readonly additionalCodecs?: readonly VersionedVaultContainerCodec[];
}

export interface VaultContainerCompatibilityCodec {
  getLatestFormatVersion(): DataFormatSemVer;
  listSupportedFormatVersions(): readonly DataFormatSemVer[];
  inspectContainerHeader(containerBytes: Uint8Array): Result<VaultContainerHeaderSummary>;
  encodeContainer(input: EncodeVaultContainerInput): Promise<Result<EncodedVaultContainerResult>>;
  decodeContainer(input: DecodeVaultContainerInput): Promise<Result<DecodedVaultContainerResult>>;
}
