/**
 * 実装 D-28: VaultBackupSerializer (Rev.2)
 * 参照IF定義書: docs/interfaces/D28-vault-backup-serializer.md
 * データフォーマット正本: docs/DATA_FORMAT_SPEC.md (SemVer 1.0.0)
 * 所属抽象層: pure-logic-boundary (domain-backup)
 */
import { base64Codec } from '../common/base64';
import type {
  DataFormatSemVer,
  DataFormatSemVerTuple,
  DomainErrorCode,
  Result,
} from '../common/contracts';
import {
  ARGON2_ITERATIONS_BOUNDS,
  ARGON2_MEMORY_KIB_BOUNDS,
  ARGON2_PARALLELISM_BOUNDS,
} from '../config/vaultConfigPolicy.contract';
import { dualHashDigestEngine } from '../crypto/dualHashDigestEngine';
import {
  type BackupCascadeEnvelope,
  type CanonicalVaultBackupBundle,
  type ContainerVersionPrefix,
  CURRENT_DATA_FORMAT_VERSION,
  DEFAULT_OUTER_PADDING_BLOCK_SIZE,
  INNER_HEADER_BYTE_LENGTH,
  type InnerContainerHeaderV1,
  MAX_OUTER_PADDING_BLOCK_SIZE,
  MAX_UNCOMPRESSED_META_BYTES,
  MIN_OUTER_PADDING_BLOCK_SIZE,
  OUTER_CIPHER_SUITE_ID_CASCADE_V1,
  OUTER_COMPRESSION_ID_DEFLATE_RAW,
  OUTER_HEADER_BYTE_LENGTH,
  type OuterContainerHeaderV1,
  type ParsedInnerPayloadSectionsV1,
  type ParsedOuterContainerV1,
  type PreparedInnerPayloadV1,
  type ReferencedBlobKeyCollectionInput,
  SHOKOBAN_INNER_MAGIC_BYTES,
  SHOKOBAN_VAULT_MAGIC_BYTES,
  SUPPORTED_DATA_FORMAT_VERSIONS,
  SUPPORTED_INNER_CIPHER_SUITES,
  type VaultBackupSerializer,
} from './vaultBackupSerializer.contract';

const FORBIDDEN_PROTO_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);
const SUPPORTED_SUITE_SET = new Set<string>(SUPPORTED_INNER_CIPHER_SUITES);
const SUPPORTED_VERSION_SET = new Set<string>(SUPPORTED_DATA_FORMAT_VERSIONS);
const STRICT_SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

const UINT16_MAX = 65_535;
const UINT32_MAX = 0xffff_ffff;
const PREFIX_BYTE_LENGTH = 14;
const PADDING_LENGTH_PREFIX_BYTES = 8;
const OUTER_RESERVED_OFFSET = 140;
const OUTER_RESERVED_LENGTH = 12;

const ENVELOPE_ALLOWED_KEYS = new Set<string>([
  'suite',
  'saltBase64',
  'aesIvBase64',
  'xchachaNonceBase64',
  'ciphertextBase64',
  'aadCanonical',
  'blockSize',
]);

const BUNDLE_ALLOWED_KEYS = new Set<string>([
  'exportedAtIso',
  'header',
  'encryptedGlobal',
  'encryptedCases',
  'encryptedBlobs',
]);

const META_JSON_ALLOWED_KEYS = new Set<string>([
  'dataFormatVersion',
  'exportedAtIso',
  'header',
  'encryptedGlobal',
  'encryptedCases',
  'blobManifest',
]);

const BLOB_MANIFEST_ENTRY_KEYS = new Set<string>([
  'storageBlobKey',
  'suite',
  'saltBase64',
  'aesIvBase64',
  'xchachaNonceBase64',
  'aadCanonical',
  'blockSize',
  'rawCiphertextByteLength',
]);

interface BlobManifestEntryV1 {
  readonly storageBlobKey: string;
  readonly suite: string;
  readonly saltBase64: string;
  readonly aesIvBase64: string;
  readonly xchachaNonceBase64: string;
  readonly aadCanonical: string;
  readonly blockSize: number;
  readonly rawCiphertextByteLength: number;
}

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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_TIMESTAMP_RE.test(value)) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

function hasForbiddenKeysDeep(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeysDeep(item));
  }
  if (!isPlainRecord(value)) {
    return false;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_PROTO_KEYS.has(key)) {
      return true;
    }
    if (hasForbiddenKeysDeep(value[key])) {
      return true;
    }
  }
  return false;
}

function hasOnlyAllowedKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
): boolean {
  return Object.keys(record).every((key) => allowed.has(key));
}

function isValidUint16(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= UINT16_MAX;
}

function isValidPaddingBlockSize(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_OUTER_PADDING_BLOCK_SIZE &&
    value <= MAX_OUTER_PADDING_BLOCK_SIZE
  );
}

function isValidBackupEnvelope(value: unknown): value is BackupCascadeEnvelope {
  if (!isPlainRecord(value) || !hasOnlyAllowedKeys(value, ENVELOPE_ALLOWED_KEYS)) {
    return false;
  }
  return (
    typeof value.suite === 'string' &&
    SUPPORTED_SUITE_SET.has(value.suite) &&
    isNonEmptyString(value.saltBase64) &&
    isNonEmptyString(value.aesIvBase64) &&
    isNonEmptyString(value.xchachaNonceBase64) &&
    isNonEmptyString(value.ciphertextBase64) &&
    isNonEmptyString(value.aadCanonical) &&
    typeof value.blockSize === 'number' &&
    Number.isInteger(value.blockSize) &&
    value.blockSize > 0
  );
}

function isValidEnvelopeMap(
  value: unknown,
): value is Readonly<Record<string, BackupCascadeEnvelope>> {
  if (!isPlainRecord(value)) {
    return false;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_PROTO_KEYS.has(key) || key.trim().length === 0) {
      return false;
    }
    if (!isValidBackupEnvelope(value[key])) {
      return false;
    }
  }
  return true;
}

function hexToBytes32(hex: string): Uint8Array {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToLowerHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

function writeUint64BE(view: DataView, offset: number, value: number): boolean {
  if (!Number.isSafeInteger(value) || value < 0) {
    return false;
  }
  const high = Math.floor(value / 0x1_0000_0000);
  const low = value >>> 0;
  view.setUint32(offset, high, false);
  view.setUint32(offset + 4, low, false);
  return true;
}

function readUint64BE(view: DataView, offset: number): number | null {
  const high = view.getUint32(offset, false);
  const low = view.getUint32(offset + 4, false);
  const combined = high * 0x1_0000_0000 + low;
  if (!Number.isSafeInteger(combined) || combined < 0) {
    return null;
  }
  return combined;
}

function compareCodePointOrder(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function validateOuterArgon2Bounds(
  memoryKiB: number,
  iterations: number,
  parallelism: number,
): boolean {
  return (
    Number.isInteger(memoryKiB) &&
    memoryKiB >= ARGON2_MEMORY_KIB_BOUNDS.min &&
    memoryKiB <= ARGON2_MEMORY_KIB_BOUNDS.max &&
    Number.isInteger(iterations) &&
    iterations >= ARGON2_ITERATIONS_BOUNDS.min &&
    iterations <= ARGON2_ITERATIONS_BOUNDS.max &&
    Number.isInteger(parallelism) &&
    parallelism >= ARGON2_PARALLELISM_BOUNDS.min &&
    parallelism <= ARGON2_PARALLELISM_BOUNDS.max
  );
}

function computeManifestSha256Bytes(
  metadataJsonBytes: Uint8Array,
  rawBlobFramesBytes: Uint8Array,
): Result<Uint8Array> {
  const combined = new Uint8Array(metadataJsonBytes.byteLength + rawBlobFramesBytes.byteLength);
  combined.set(metadataJsonBytes, 0);
  combined.set(rawBlobFramesBytes, metadataJsonBytes.byteLength);
  const digestRes = dualHashDigestEngine.computeDualHash(combined);
  if (!digestRes.ok) {
    return digestRes;
  }
  return ok(hexToBytes32(digestRes.value.sha256));
}

function isValidBlobManifestEntry(value: unknown): value is BlobManifestEntryV1 {
  if (!isPlainRecord(value) || !hasOnlyAllowedKeys(value, BLOB_MANIFEST_ENTRY_KEYS)) {
    return false;
  }
  return (
    isNonEmptyString(value.storageBlobKey) &&
    !FORBIDDEN_PROTO_KEYS.has(value.storageBlobKey) &&
    typeof value.suite === 'string' &&
    SUPPORTED_SUITE_SET.has(value.suite) &&
    isNonEmptyString(value.saltBase64) &&
    isNonEmptyString(value.aesIvBase64) &&
    isNonEmptyString(value.xchachaNonceBase64) &&
    isNonEmptyString(value.aadCanonical) &&
    typeof value.blockSize === 'number' &&
    Number.isInteger(value.blockSize) &&
    value.blockSize > 0 &&
    typeof value.rawCiphertextByteLength === 'number' &&
    Number.isInteger(value.rawCiphertextByteLength) &&
    value.rawCiphertextByteLength >= 0 &&
    value.rawCiphertextByteLength <= UINT32_MAX
  );
}

export const vaultBackupSerializer: VaultBackupSerializer = {
  parseDataFormatSemVer(raw: string): Result<DataFormatSemVerTuple> {
    if (typeof raw !== 'string') {
      return err('INVALID_INPUT', 'データフォーマットバージョンは文字列である必要があります。');
    }
    const match = STRICT_SEMVER_RE.exec(raw);
    if (!match) {
      return err('INVALID_INPUT', `不正なデータフォーマット SemVer です: ${raw}`);
    }
    const major = Number(match[1]);
    const minor = Number(match[2]);
    const patch = Number(match[3]);
    if (!isValidUint16(major) || !isValidUint16(minor) || !isValidUint16(patch)) {
      return err('INVALID_INPUT', 'SemVer 各桁は 0..65535 の整数である必要があります。');
    }
    return ok({ major, minor, patch });
  },

  formatDataFormatSemVer(tuple: DataFormatSemVerTuple): Result<DataFormatSemVer> {
    if (
      !isPlainRecord(tuple) ||
      !isValidUint16(tuple.major) ||
      !isValidUint16(tuple.minor) ||
      !isValidUint16(tuple.patch)
    ) {
      return err('INVALID_INPUT', 'SemVer タプルの各桁は 0..65535 の整数である必要があります。');
    }
    return ok(`${tuple.major}.${tuple.minor}.${tuple.patch}` as DataFormatSemVer);
  },

  validateCanonicalBundle(bundle: unknown): Result<CanonicalVaultBackupBundle> {
    if (!isPlainRecord(bundle) || !hasOnlyAllowedKeys(bundle, BUNDLE_ALLOWED_KEYS)) {
      return err('INVALID_INPUT', 'バックアップ束の構造が契約に適合しません。');
    }
    if (hasForbiddenKeysDeep(bundle)) {
      return err(
        'INVALID_INPUT',
        '禁止キー（__proto__ / constructor / prototype）を検知しました。',
      );
    }
    if (!isValidIsoTimestamp(bundle.exportedAtIso)) {
      return err('INVALID_INPUT', 'exportedAtIso は有効な ISO 8601 日時である必要があります。');
    }
    if (!isPlainRecord(bundle.header)) {
      return err('INVALID_INPUT', 'header はオブジェクトである必要があります。');
    }
    if (!isValidBackupEnvelope(bundle.encryptedGlobal)) {
      return err('INVALID_INPUT', 'encryptedGlobal が暗号化エンベロープ契約を満たしていません。');
    }
    if (!isValidEnvelopeMap(bundle.encryptedCases)) {
      return err(
        'INVALID_INPUT',
        'encryptedCases に不正なキーまたはエンベロープが含まれています。',
      );
    }
    if (!isValidEnvelopeMap(bundle.encryptedBlobs)) {
      return err(
        'INVALID_INPUT',
        'encryptedBlobs に不正なキーまたはエンベロープが含まれています。',
      );
    }
    return ok({
      exportedAtIso: bundle.exportedAtIso,
      header: bundle.header,
      encryptedGlobal: bundle.encryptedGlobal,
      encryptedCases: bundle.encryptedCases,
      encryptedBlobs: bundle.encryptedBlobs,
    });
  },

  parseContainerVersionPrefix(containerBytes: Uint8Array): Result<ContainerVersionPrefix> {
    if (!(containerBytes instanceof Uint8Array) || containerBytes.byteLength < PREFIX_BYTE_LENGTH) {
      return err(
        'INVALID_INPUT',
        'バックアップコンテナのバイト長が不足しています（旧 JSON 形式は非対応です）。',
      );
    }
    for (let i = 0; i < SHOKOBAN_VAULT_MAGIC_BYTES.length; i += 1) {
      if (containerBytes[i] !== SHOKOBAN_VAULT_MAGIC_BYTES[i]) {
        return err(
          'INVALID_INPUT',
          'バックアップコンテナのマジックバイト（SHKBVLT\\0）が一致しません。',
        );
      }
    }
    const view = new DataView(containerBytes.buffer, containerBytes.byteOffset, PREFIX_BYTE_LENGTH);
    const major = view.getUint16(8, false);
    const minor = view.getUint16(10, false);
    const patch = view.getUint16(12, false);
    const formatVersion = `${major}.${minor}.${patch}` as DataFormatSemVer;
    return ok({
      formatVersion,
      versionTuple: { major, minor, patch },
    });
  },

  serializeOuterHeaderV1(header: OuterContainerHeaderV1): Result<Uint8Array> {
    if (!isPlainRecord(header)) {
      return err('INVALID_INPUT', '外層ヘッダ構造体が不正です。');
    }
    const verTupleRes = this.formatDataFormatSemVer(header.versionTuple);
    if (!verTupleRes.ok) {
      return verTupleRes;
    }
    if (
      verTupleRes.value !== header.formatVersion ||
      !SUPPORTED_VERSION_SET.has(header.formatVersion)
    ) {
      return err(
        'UNSUPPORTED_FORMAT_VERSION',
        `未対応のデータフォーマット版です: ${header.formatVersion}`,
        {
          detectedVersion: header.formatVersion,
          supportedVersions: [...SUPPORTED_DATA_FORMAT_VERSIONS],
        },
      );
    }
    if (header.cipherSuiteId !== OUTER_CIPHER_SUITE_ID_CASCADE_V1) {
      return err('INVALID_INPUT', '未対応の外層暗号スイート ID です。');
    }
    if (header.compressionId !== OUTER_COMPRESSION_ID_DEFLATE_RAW) {
      return err('INVALID_INPUT', '未対応の外層圧縮方式 ID です。');
    }
    if (!isValidPaddingBlockSize(header.paddingBlockSize)) {
      return err('INVALID_INPUT', '外層パディングブロックサイズが許容範囲外です。');
    }
    if (
      !isPlainRecord(header.outerArgon2) ||
      !validateOuterArgon2Bounds(
        header.outerArgon2.memoryKiB,
        header.outerArgon2.iterations,
        header.outerArgon2.parallelism,
      )
    ) {
      return err('INVALID_INPUT', '外層 Argon2id パラメータが安全範囲外です。');
    }
    if (
      !(header.outerArgon2.saltBytes instanceof Uint8Array) ||
      header.outerArgon2.saltBytes.byteLength !== 32 ||
      !(header.outerHkdfSalt instanceof Uint8Array) ||
      header.outerHkdfSalt.byteLength !== 32 ||
      !(header.outerAesGcmIv instanceof Uint8Array) ||
      header.outerAesGcmIv.byteLength !== 12 ||
      !(header.outerXChaChaNonce instanceof Uint8Array) ||
      header.outerXChaChaNonce.byteLength !== 24
    ) {
      return err('INVALID_INPUT', '外層 Salt / IV / Nonce のバイト長が仕様と一致しません。');
    }
    if (
      typeof header.outerCiphertextLength !== 'number' ||
      !Number.isSafeInteger(header.outerCiphertextLength) ||
      header.outerCiphertextLength < 0
    ) {
      return err('INVALID_INPUT', 'outerCiphertextLength が不正です。');
    }

    const out = new Uint8Array(OUTER_HEADER_BYTE_LENGTH);
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);

    // 0..7: magic "SHKBVLT\0"
    for (let i = 0; i < SHOKOBAN_VAULT_MAGIC_BYTES.length; i += 1) {
      out[i] = SHOKOBAN_VAULT_MAGIC_BYTES[i]!;
    }
    // 8..13: SemVer BE
    view.setUint16(8, header.versionTuple.major, false);
    view.setUint16(10, header.versionTuple.minor, false);
    view.setUint16(12, header.versionTuple.patch, false);
    // 14: cipherSuiteId, 15: compressionId
    out[14] = header.cipherSuiteId;
    out[15] = header.compressionId;
    // 16..19: paddingBlockSize BE
    view.setUint32(16, header.paddingBlockSize, false);
    // 20..31: outerArgon2 params BE
    view.setUint32(20, header.outerArgon2.memoryKiB, false);
    view.setUint32(24, header.outerArgon2.iterations, false);
    view.setUint32(28, header.outerArgon2.parallelism, false);
    // 32..63: outerArgon2Salt (32B)
    out.set(header.outerArgon2.saltBytes, 32);
    // 64..95: outerHkdfSalt (32B)
    out.set(header.outerHkdfSalt, 64);
    // 96..107: outerAesGcmIv (12B)
    out.set(header.outerAesGcmIv, 96);
    // 108..131: outerXChaChaNonce (24B)
    out.set(header.outerXChaChaNonce, 108);
    // 132..139: outerCiphertextLength uint64 BE
    if (!writeUint64BE(view, 132, header.outerCiphertextLength)) {
      return err('SIZE_LIMIT_EXCEEDED', 'outerCiphertextLength が安全整数上限を超えています。');
    }
    // 140..151: reserved 12 bytes = 0x00 (already zero-initialized)
    return ok(out);
  },

  parseOuterHeader(containerBytes: Uint8Array): Result<ParsedOuterContainerV1> {
    const prefixRes = this.parseContainerVersionPrefix(containerBytes);
    if (!prefixRes.ok) {
      return prefixRes;
    }
    if (!SUPPORTED_VERSION_SET.has(prefixRes.value.formatVersion)) {
      return err(
        'UNSUPPORTED_FORMAT_VERSION',
        `未対応のデータフォーマット版です: ${prefixRes.value.formatVersion}`,
        {
          detectedVersion: prefixRes.value.formatVersion,
          supportedVersions: [...SUPPORTED_DATA_FORMAT_VERSIONS],
        },
      );
    }
    if (containerBytes.byteLength < OUTER_HEADER_BYTE_LENGTH) {
      return err('INVALID_INPUT', 'V1 外層ヘッダのバイト長（152B）が不足しています。');
    }

    const view = new DataView(
      containerBytes.buffer,
      containerBytes.byteOffset,
      OUTER_HEADER_BYTE_LENGTH,
    );
    const cipherSuiteId = containerBytes[14]!;
    const compressionId = containerBytes[15]!;
    if (cipherSuiteId !== OUTER_CIPHER_SUITE_ID_CASCADE_V1) {
      return err('INVALID_INPUT', '未対応の外層暗号スイート ID です。');
    }
    if (compressionId !== OUTER_COMPRESSION_ID_DEFLATE_RAW) {
      return err('INVALID_INPUT', '未対応の外層圧縮方式 ID です。');
    }

    const paddingBlockSize = view.getUint32(16, false);
    if (!isValidPaddingBlockSize(paddingBlockSize)) {
      return err('INVALID_INPUT', '外層パディングブロックサイズが許容範囲外です。');
    }

    const memoryKiB = view.getUint32(20, false);
    const iterations = view.getUint32(24, false);
    const parallelism = view.getUint32(28, false);
    if (!validateOuterArgon2Bounds(memoryKiB, iterations, parallelism)) {
      return err('INVALID_INPUT', '外層 Argon2id パラメータが安全範囲外です。');
    }

    const outerCiphertextLength = readUint64BE(view, 132);
    if (outerCiphertextLength === null) {
      return err('SIZE_LIMIT_EXCEEDED', 'outerCiphertextLength が安全整数上限を超えています。');
    }

    for (let i = OUTER_RESERVED_OFFSET; i < OUTER_RESERVED_OFFSET + OUTER_RESERVED_LENGTH; i += 1) {
      if (containerBytes[i] !== 0x00) {
        return err(
          'INVALID_INPUT',
          '外層ヘッダの予約領域（140..151）に非ゼロバイトを検知しました。',
        );
      }
    }

    if (containerBytes.byteLength !== OUTER_HEADER_BYTE_LENGTH + outerCiphertextLength) {
      return err(
        'INVALID_INPUT',
        'コンテナ総バイト長が外層ヘッダ宣言長（152 + outerCiphertextLength）と一致しません。',
      );
    }

    const headerRawBytes = containerBytes.slice(0, OUTER_HEADER_BYTE_LENGTH);
    const outerCiphertextBytes = containerBytes.slice(OUTER_HEADER_BYTE_LENGTH);

    return ok({
      header: {
        formatVersion: prefixRes.value.formatVersion,
        versionTuple: prefixRes.value.versionTuple,
        cipherSuiteId,
        compressionId,
        paddingBlockSize,
        outerArgon2: {
          memoryKiB,
          iterations,
          parallelism,
          saltBytes: containerBytes.slice(32, 64),
        },
        outerHkdfSalt: containerBytes.slice(64, 96),
        outerAesGcmIv: containerBytes.slice(96, 108),
        outerXChaChaNonce: containerBytes.slice(108, 132),
        outerCiphertextLength,
      },
      headerRawBytes,
      outerCiphertextBytes,
    });
  },

  padOuterPlaintext(
    innerBytes: Uint8Array,
    paddingBlockSize = DEFAULT_OUTER_PADDING_BLOCK_SIZE,
  ): Result<Uint8Array> {
    if (!(innerBytes instanceof Uint8Array)) {
      return err('INVALID_INPUT', 'パディング対象は Uint8Array である必要があります。');
    }
    if (!isValidPaddingBlockSize(paddingBlockSize)) {
      return err('INVALID_INPUT', 'paddingBlockSize が許容範囲（4096..1048576）外です。');
    }
    const rawTotal = PADDING_LENGTH_PREFIX_BYTES + innerBytes.byteLength;
    const paddedLength = Math.max(
      paddingBlockSize,
      Math.ceil(rawTotal / paddingBlockSize) * paddingBlockSize,
    );
    const padded = new Uint8Array(paddedLength);
    const view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
    if (!writeUint64BE(view, 0, innerBytes.byteLength)) {
      return err('SIZE_LIMIT_EXCEEDED', '内層ペイロード長が安全整数上限を超えています。');
    }
    padded.set(innerBytes, PADDING_LENGTH_PREFIX_BYTES);
    return ok(padded);
  },

  unpadOuterPlaintext(paddedBytes: Uint8Array, paddingBlockSize: number): Result<Uint8Array> {
    if (!(paddedBytes instanceof Uint8Array)) {
      return err('INVALID_INPUT', 'アンパディング対象は Uint8Array である必要があります。');
    }
    if (!isValidPaddingBlockSize(paddingBlockSize)) {
      return err('INVALID_INPUT', 'paddingBlockSize が許容範囲外です。');
    }
    if (
      paddedBytes.byteLength < PADDING_LENGTH_PREFIX_BYTES ||
      paddedBytes.byteLength < paddingBlockSize ||
      paddedBytes.byteLength % paddingBlockSize !== 0
    ) {
      return err(
        'INVALID_INPUT',
        'パディング済みバイト列の長さがブロック境界の正倍数ではありません。',
      );
    }

    const view = new DataView(paddedBytes.buffer, paddedBytes.byteOffset, paddedBytes.byteLength);
    const originalLength = readUint64BE(view, 0);
    if (originalLength === null) {
      return err('SIZE_LIMIT_EXCEEDED', 'パディング長ヘッダが安全整数上限を超えています。');
    }
    const payloadEnd = PADDING_LENGTH_PREFIX_BYTES + originalLength;
    if (payloadEnd > paddedBytes.byteLength) {
      return err('INVALID_INPUT', 'パディング長ヘッダが実データ長を超過しています。');
    }

    for (let i = payloadEnd; i < paddedBytes.byteLength; i += 1) {
      if (paddedBytes[i] !== 0x00) {
        return err('INVALID_INPUT', 'パディング領域に非ゼロバイト（改ざん）を検知しました。');
      }
    }

    return ok(paddedBytes.slice(PADDING_LENGTH_PREFIX_BYTES, payloadEnd));
  },

  prepareInnerPayloadV1(bundle: CanonicalVaultBackupBundle): Result<PreparedInnerPayloadV1> {
    const validated = this.validateCanonicalBundle(bundle);
    if (!validated.ok) {
      return validated;
    }

    const sortedBlobKeys = Object.keys(validated.value.encryptedBlobs).sort(compareCodePointOrder);
    const encoder = new TextEncoder();
    const blobManifest: BlobManifestEntryV1[] = [];
    const encodedFrames: { readonly keyBytes: Uint8Array; readonly rawCiphertext: Uint8Array }[] =
      [];
    let totalFramesByteLength = 0;

    for (const storageBlobKey of sortedBlobKeys) {
      const envelope = validated.value.encryptedBlobs[storageBlobKey]!;
      const rawCtRes = base64Codec.decodeBase64(envelope.ciphertextBase64);
      if (!rawCtRes.ok) {
        return err('INVALID_INPUT', `原本 Blob (${storageBlobKey}) の Base64 暗号文が不正です。`);
      }
      const keyBytes = encoder.encode(storageBlobKey);
      if (keyBytes.byteLength > UINT32_MAX || rawCtRes.value.byteLength > UINT32_MAX) {
        return err('SIZE_LIMIT_EXCEEDED', 'Blob キーまたは暗号文長が uint32 上限を超えています。');
      }
      blobManifest.push({
        storageBlobKey,
        suite: envelope.suite,
        saltBase64: envelope.saltBase64,
        aesIvBase64: envelope.aesIvBase64,
        xchachaNonceBase64: envelope.xchachaNonceBase64,
        aadCanonical: envelope.aadCanonical,
        blockSize: envelope.blockSize,
        rawCiphertextByteLength: rawCtRes.value.byteLength,
      });
      encodedFrames.push({ keyBytes, rawCiphertext: rawCtRes.value });
      totalFramesByteLength += 4 + keyBytes.byteLength + 4 + rawCtRes.value.byteLength;
    }

    const metadataObj = {
      dataFormatVersion: CURRENT_DATA_FORMAT_VERSION,
      exportedAtIso: validated.value.exportedAtIso,
      header: validated.value.header,
      encryptedGlobal: validated.value.encryptedGlobal,
      encryptedCases: validated.value.encryptedCases,
      blobManifest,
    };
    const metadataJsonBytes = encoder.encode(JSON.stringify(metadataObj));
    if (metadataJsonBytes.byteLength > MAX_UNCOMPRESSED_META_BYTES) {
      return err('SIZE_LIMIT_EXCEEDED', 'メタデータ JSON が上限（128 MiB）を超過しています。');
    }

    const rawBlobFramesBytes = new Uint8Array(totalFramesByteLength);
    const frameView = new DataView(
      rawBlobFramesBytes.buffer,
      rawBlobFramesBytes.byteOffset,
      rawBlobFramesBytes.byteLength,
    );
    let offset = 0;
    for (const frame of encodedFrames) {
      frameView.setUint32(offset, frame.keyBytes.byteLength, false);
      offset += 4;
      rawBlobFramesBytes.set(frame.keyBytes, offset);
      offset += frame.keyBytes.byteLength;
      frameView.setUint32(offset, frame.rawCiphertext.byteLength, false);
      offset += 4;
      rawBlobFramesBytes.set(frame.rawCiphertext, offset);
      offset += frame.rawCiphertext.byteLength;
    }

    const manifestSha256Res = computeManifestSha256Bytes(metadataJsonBytes, rawBlobFramesBytes);
    if (!manifestSha256Res.ok) {
      return manifestSha256Res;
    }

    return ok({
      metadataJsonBytes,
      rawBlobFramesBytes,
      blobFrameCount: sortedBlobKeys.length,
      manifestSha256: manifestSha256Res.value,
    });
  },

  assembleInnerPayloadV1(input): Result<Uint8Array> {
    if (
      !(input.compressedMetaBytes instanceof Uint8Array) ||
      !(input.rawBlobFramesBytes instanceof Uint8Array) ||
      !(input.manifestSha256 instanceof Uint8Array) ||
      input.manifestSha256.byteLength !== 32
    ) {
      return err('INVALID_INPUT', '内層ペイロード組立入力のバイナリ型またはハッシュ長が不正です。');
    }
    if (
      !Number.isInteger(input.uncompressedMetaLen) ||
      input.uncompressedMetaLen < 0 ||
      !Number.isInteger(input.blobFrameCount) ||
      input.blobFrameCount < 0 ||
      input.blobFrameCount > UINT32_MAX ||
      input.compressedMetaBytes.byteLength > UINT32_MAX
    ) {
      return err('INVALID_INPUT', '内層ヘッダの数値フィールドが不正です。');
    }
    if (input.uncompressedMetaLen > MAX_UNCOMPRESSED_META_BYTES) {
      return err('SIZE_LIMIT_EXCEEDED', 'uncompressedMetaLen が上限（128 MiB）を超過しています。');
    }

    const totalLen =
      INNER_HEADER_BYTE_LENGTH +
      input.compressedMetaBytes.byteLength +
      input.rawBlobFramesBytes.byteLength;
    const out = new Uint8Array(totalLen);
    const view = new DataView(out.buffer, out.byteOffset, INNER_HEADER_BYTE_LENGTH);

    // 0..3: "SHKI"
    for (let i = 0; i < SHOKOBAN_INNER_MAGIC_BYTES.length; i += 1) {
      out[i] = SHOKOBAN_INNER_MAGIC_BYTES[i]!;
    }
    // 4..7: innerFlags = 0
    view.setUint32(4, 0, false);
    // 8..11: compressedMetaLen
    view.setUint32(8, input.compressedMetaBytes.byteLength, false);
    // 12..15: uncompressedMetaLen
    view.setUint32(12, input.uncompressedMetaLen, false);
    // 16..19: blobFrameCount
    view.setUint32(16, input.blobFrameCount, false);
    // 20..51: manifestSha256 (32B)
    out.set(input.manifestSha256, 20);

    out.set(input.compressedMetaBytes, INNER_HEADER_BYTE_LENGTH);
    out.set(
      input.rawBlobFramesBytes,
      INNER_HEADER_BYTE_LENGTH + input.compressedMetaBytes.byteLength,
    );
    return ok(out);
  },

  parseInnerHeaderV1(innerPayloadBytes: Uint8Array): Result<ParsedInnerPayloadSectionsV1> {
    if (
      !(innerPayloadBytes instanceof Uint8Array) ||
      innerPayloadBytes.byteLength < INNER_HEADER_BYTE_LENGTH
    ) {
      return err('INVALID_INPUT', '内層ヘッダのバイト長（52B）が不足しています。');
    }
    for (let i = 0; i < SHOKOBAN_INNER_MAGIC_BYTES.length; i += 1) {
      if (innerPayloadBytes[i] !== SHOKOBAN_INNER_MAGIC_BYTES[i]) {
        return err('INVALID_INPUT', '内層マジックバイト（SHKI）が一致しません。');
      }
    }

    const view = new DataView(
      innerPayloadBytes.buffer,
      innerPayloadBytes.byteOffset,
      INNER_HEADER_BYTE_LENGTH,
    );
    const innerFlags = view.getUint32(4, false);
    if (innerFlags !== 0) {
      return err('INVALID_INPUT', '内層予約フラグが非ゼロです。');
    }
    const compressedMetaLen = view.getUint32(8, false);
    const uncompressedMetaLen = view.getUint32(12, false);
    const blobFrameCount = view.getUint32(16, false);

    if (uncompressedMetaLen > MAX_UNCOMPRESSED_META_BYTES) {
      return err(
        'SIZE_LIMIT_EXCEEDED',
        '展開後メタデータ宣言長が上限（128 MiB）を超過しています。',
      );
    }
    const metaEnd = INNER_HEADER_BYTE_LENGTH + compressedMetaLen;
    if (metaEnd > innerPayloadBytes.byteLength) {
      return err('INVALID_INPUT', '内層圧縮メタデータ領域がペイロード終端を超過しています。');
    }

    const innerHeader: InnerContainerHeaderV1 = {
      innerFlags,
      compressedMetaLen,
      uncompressedMetaLen,
      blobFrameCount,
      manifestSha256: innerPayloadBytes.slice(20, 52),
    };

    return ok({
      innerHeader,
      compressedMetaBytes: innerPayloadBytes.slice(INNER_HEADER_BYTE_LENGTH, metaEnd),
      rawBlobFramesBytes: innerPayloadBytes.slice(metaEnd),
    });
  },

  decodeAndVerifyInnerPayloadV1(input): Result<CanonicalVaultBackupBundle> {
    if (
      !input ||
      !isPlainRecord(input.innerHeader) ||
      !(input.innerHeader.manifestSha256 instanceof Uint8Array) ||
      input.innerHeader.manifestSha256.byteLength !== 32 ||
      !(input.uncompressedMetaBytes instanceof Uint8Array) ||
      !(input.rawBlobFramesBytes instanceof Uint8Array)
    ) {
      return err('INVALID_INPUT', '内層検証入力が不正です。');
    }

    if (
      input.innerHeader.uncompressedMetaLen > MAX_UNCOMPRESSED_META_BYTES ||
      input.uncompressedMetaBytes.byteLength > MAX_UNCOMPRESSED_META_BYTES ||
      input.uncompressedMetaBytes.byteLength !== input.innerHeader.uncompressedMetaLen
    ) {
      return err(
        'SIZE_LIMIT_EXCEEDED',
        '展開後メタデータ長がヘッダ宣言長または上限（128 MiB）と一致しません。',
      );
    }

    const recomputedHashRes = computeManifestSha256Bytes(
      input.uncompressedMetaBytes,
      input.rawBlobFramesBytes,
    );
    if (!recomputedHashRes.ok) {
      return recomputedHashRes;
    }
    const actualHex = bytesToLowerHex(recomputedHashRes.value);
    const expectedHex = bytesToLowerHex(input.innerHeader.manifestSha256);
    if (!dualHashDigestEngine.constantTimeEqualHex(actualHex, expectedHex)) {
      return err(
        'AUTHENTICATION_FAILED',
        '内層 manifestSha256 が一致しません（破損または改ざんを検知しました）。',
      );
    }

    let metaText: string;
    try {
      metaText = new TextDecoder('utf-8', { fatal: true }).decode(input.uncompressedMetaBytes);
    } catch {
      return err('INVALID_INPUT', '内層メタデータの UTF-8 デコードに失敗しました。');
    }

    let foundForbiddenKey = false;
    let parsedMeta: unknown;
    try {
      parsedMeta = JSON.parse(metaText, (key, value: unknown) => {
        if (FORBIDDEN_PROTO_KEYS.has(key)) {
          foundForbiddenKey = true;
          return undefined;
        }
        return value;
      });
    } catch {
      return err('INVALID_INPUT', '内層メタデータの JSON 構文が不正です。');
    }

    if (
      foundForbiddenKey ||
      hasForbiddenKeysDeep(parsedMeta) ||
      !isPlainRecord(parsedMeta) ||
      !hasOnlyAllowedKeys(parsedMeta, META_JSON_ALLOWED_KEYS)
    ) {
      return err('INVALID_INPUT', '内層メタデータの構造または禁止キー検証に失敗しました。');
    }

    if (parsedMeta.dataFormatVersion !== CURRENT_DATA_FORMAT_VERSION) {
      return err('INVALID_INPUT', '内層メタデータのフォーマット版が外層 V1 と一致しません。');
    }
    if (!Array.isArray(parsedMeta.blobManifest)) {
      return err('INVALID_INPUT', '内層 blobManifest が配列ではありません。');
    }
    if (parsedMeta.blobManifest.length !== input.innerHeader.blobFrameCount) {
      return err(
        'INVALID_INPUT',
        'blobManifest 件数が内層ヘッダの blobFrameCount と一致しません。',
      );
    }

    const rawFrames = input.rawBlobFramesBytes;
    const frameView = new DataView(rawFrames.buffer, rawFrames.byteOffset, rawFrames.byteLength);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let offset = 0;
    const encryptedBlobs: Record<string, BackupCascadeEnvelope> = {};

    for (let i = 0; i < parsedMeta.blobManifest.length; i += 1) {
      const entry = parsedMeta.blobManifest[i];
      if (!isValidBlobManifestEntry(entry)) {
        return err('INVALID_INPUT', `blobManifest[${i}] の構造が不正です。`);
      }
      if (offset + 4 > rawFrames.byteLength) {
        return err('INVALID_INPUT', '生 Blob フレームのキー長領域が途中で途切れています。');
      }
      const keyByteLen = frameView.getUint32(offset, false);
      offset += 4;
      if (offset + keyByteLen + 4 > rawFrames.byteLength) {
        return err('INVALID_INPUT', '生 Blob フレームのキー領域が途中で途切れています。');
      }
      let frameKey: string;
      try {
        frameKey = decoder.decode(rawFrames.subarray(offset, offset + keyByteLen));
      } catch {
        return err('INVALID_INPUT', '生 Blob フレームのキー UTF-8 デコードに失敗しました。');
      }
      offset += keyByteLen;
      if (frameKey !== entry.storageBlobKey) {
        return err('INVALID_INPUT', '生 Blob フレームのキーが blobManifest と一致しません。');
      }
      const ctByteLen = frameView.getUint32(offset, false);
      offset += 4;
      if (
        ctByteLen !== entry.rawCiphertextByteLength ||
        offset + ctByteLen > rawFrames.byteLength
      ) {
        return err('INVALID_INPUT', '生 Blob フレームの暗号文長が blobManifest と一致しません。');
      }
      const rawCtBytes = rawFrames.subarray(offset, offset + ctByteLen);
      offset += ctByteLen;

      if (Object.hasOwn(encryptedBlobs, entry.storageBlobKey)) {
        return err('INVALID_INPUT', 'blobManifest に重複する storageBlobKey が含まれています。');
      }
      encryptedBlobs[entry.storageBlobKey] = {
        suite: entry.suite,
        saltBase64: entry.saltBase64,
        aesIvBase64: entry.aesIvBase64,
        xchachaNonceBase64: entry.xchachaNonceBase64,
        ciphertextBase64: base64Codec.encodeBase64(rawCtBytes),
        aadCanonical: entry.aadCanonical,
        blockSize: entry.blockSize,
      };
    }

    if (offset !== rawFrames.byteLength) {
      return err('INVALID_INPUT', '生 Blob フレーム終端に未処理の余剰バイトが存在します。');
    }

    return this.validateCanonicalBundle({
      exportedAtIso: parsedMeta.exportedAtIso,
      header: parsedMeta.header,
      encryptedGlobal: parsedMeta.encryptedGlobal,
      encryptedCases: parsedMeta.encryptedCases,
      encryptedBlobs,
    });
  },

  collectReferencedBlobKeys(input: ReferencedBlobKeyCollectionInput): readonly string[] {
    const keySet = new Set<string>();
    if (input && Array.isArray(input.globalBlobKeys)) {
      for (const rawKey of input.globalBlobKeys) {
        if (typeof rawKey === 'string') {
          const trimmed = rawKey.trim();
          if (trimmed.length > 0) {
            keySet.add(trimmed);
          }
        }
      }
    }
    if (input && isPlainRecord(input.caseBlobKeysByCaseId)) {
      for (const keys of Object.values(input.caseBlobKeysByCaseId)) {
        if (!Array.isArray(keys)) continue;
        for (const rawKey of keys) {
          if (typeof rawKey === 'string') {
            const trimmed = rawKey.trim();
            if (trimmed.length > 0) {
              keySet.add(trimmed);
            }
          }
        }
      }
    }
    return [...keySet].sort(compareCodePointOrder);
  },
};
