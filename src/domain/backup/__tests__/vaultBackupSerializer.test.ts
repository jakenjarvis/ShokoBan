/**
 * Phase 5 (Red) テスト: D-28 VaultBackupSerializer (Rev.2 / Data Format SemVer 1.0.0)
 * SSOT: docs/DATA_FORMAT_SPEC.md / docs/interfaces/D28-vault-backup-serializer.md
 * テスト設計: docs/TEST_DESIGN.md §31 (D28-C01, D28-C02, D28-F01, D28-F02)
 */
import { describe, expect, it } from 'vitest';
import { vaultBackupSerializer } from '../vaultBackupSerializer';
import {
  type BackupCascadeEnvelope,
  type CanonicalVaultBackupBundle,
  CURRENT_DATA_FORMAT_VERSION,
  DEFAULT_OUTER_PADDING_BLOCK_SIZE,
  INNER_HEADER_BYTE_LENGTH,
  MAX_UNCOMPRESSED_META_BYTES,
  OUTER_CIPHER_SUITE_ID_CASCADE_V1,
  OUTER_COMPRESSION_ID_DEFLATE_RAW,
  OUTER_HEADER_BYTE_LENGTH,
  type OuterContainerHeaderV1,
  SHOKOBAN_INNER_MAGIC_BYTES,
  SHOKOBAN_VAULT_MAGIC_BYTES,
  SUPPORTED_DATA_FORMAT_VERSIONS,
} from '../vaultBackupSerializer.contract';

function makeEnvelope(tag: string, rawBytes?: Uint8Array): BackupCascadeEnvelope {
  const bytes = rawBytes ?? new TextEncoder().encode(`cipher-${tag}`);
  return {
    suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305',
    saltBase64: Buffer.from(new Uint8Array(16).fill(0x11)).toString('base64'),
    aesIvBase64: Buffer.from(new Uint8Array(12).fill(0x22)).toString('base64'),
    xchachaNonceBase64: Buffer.from(new Uint8Array(24).fill(0x33)).toString('base64'),
    ciphertextBase64: Buffer.from(bytes).toString('base64'),
    aadCanonical: `aad:${tag}`,
    blockSize: 4096,
  };
}

function makeBundle(overrides?: Partial<CanonicalVaultBackupBundle>): CanonicalVaultBackupBundle {
  return {
    exportedAtIso: '2026-12-22T01:00:00.000Z',
    header: {
      version: 1,
      tenantUid: 'uid_owner_001',
      operationMode: 'local',
      keyVersion: 1,
    },
    encryptedGlobal: makeEnvelope('global'),
    encryptedCases: {
      case_001: makeEnvelope('case_001'),
    },
    encryptedBlobs: {
      'blob:E-001': makeEnvelope('blob_001', new Uint8Array([0x00, 0xff, 0x89, 0x50, 0x4e, 0x47])),
      'blob:DOC-001': makeEnvelope('blob_002', new Uint8Array([0xde, 0xad, 0xbe, 0xef])),
    },
    ...overrides,
  };
}

function makeOuterHeader(ciphertextLength: number): OuterContainerHeaderV1 {
  return {
    formatVersion: '1.0.0',
    versionTuple: { major: 1, minor: 0, patch: 0 },
    cipherSuiteId: OUTER_CIPHER_SUITE_ID_CASCADE_V1,
    compressionId: OUTER_COMPRESSION_ID_DEFLATE_RAW,
    paddingBlockSize: DEFAULT_OUTER_PADDING_BLOCK_SIZE,
    outerArgon2: {
      memoryKiB: 65_536,
      iterations: 3,
      parallelism: 1,
      saltBytes: new Uint8Array(32).fill(0x41),
    },
    outerHkdfSalt: new Uint8Array(32).fill(0x42),
    outerAesGcmIv: new Uint8Array(12).fill(0x43),
    outerXChaChaNonce: new Uint8Array(24).fill(0x44),
    outerCiphertextLength: ciphertextLength,
  };
}

describe('D-28: VaultBackupSerializer (Rev.2 / .shokoban-vault SemVer 1.0.0)', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D28-C01: SemVer解析/整形・14B共通プレフィックス・152B外層ヘッダ Big-Endian 往復・64KiB パディング境界往復', () => {
      expect(CURRENT_DATA_FORMAT_VERSION).toBe('1.0.0');
      expect(SUPPORTED_DATA_FORMAT_VERSIONS).toEqual(['1.0.0']);

      const parsedVer = vaultBackupSerializer.parseDataFormatSemVer('1.0.0');
      expect(parsedVer).toEqual({ ok: true, value: { major: 1, minor: 0, patch: 0 } });
      if (!parsedVer.ok) return;
      expect(vaultBackupSerializer.formatDataFormatSemVer(parsedVer.value)).toEqual({
        ok: true,
        value: '1.0.0',
      });

      const dummyCt = new Uint8Array(256).fill(0xaa);
      const header = makeOuterHeader(dummyCt.length);
      const serializedHeader = vaultBackupSerializer.serializeOuterHeaderV1(header);
      expect(serializedHeader.ok).toBe(true);
      if (!serializedHeader.ok) return;
      expect(serializedHeader.value.length).toBe(OUTER_HEADER_BYTE_LENGTH);
      expect(Array.from(serializedHeader.value.slice(0, 8))).toEqual([
        ...SHOKOBAN_VAULT_MAGIC_BYTES,
      ]);
      expect(serializedHeader.value[14]).toBe(OUTER_CIPHER_SUITE_ID_CASCADE_V1);
      expect(serializedHeader.value[15]).toBe(OUTER_COMPRESSION_ID_DEFLATE_RAW);
      expect(Array.from(serializedHeader.value.slice(140, 152)).every((b) => b === 0)).toBe(true);

      const prefix = vaultBackupSerializer.parseContainerVersionPrefix(serializedHeader.value);
      expect(prefix).toEqual({
        ok: true,
        value: { formatVersion: '1.0.0', versionTuple: { major: 1, minor: 0, patch: 0 } },
      });

      const container = new Uint8Array(serializedHeader.value.length + dummyCt.length);
      container.set(serializedHeader.value, 0);
      container.set(dummyCt, serializedHeader.value.length);

      const parsedOuter = vaultBackupSerializer.parseOuterHeader(container);
      expect(parsedOuter.ok).toBe(true);
      if (!parsedOuter.ok) return;
      expect(parsedOuter.value.header.formatVersion).toBe('1.0.0');
      expect(parsedOuter.value.header.paddingBlockSize).toBe(65_536);
      expect(parsedOuter.value.header.outerArgon2.memoryKiB).toBe(65_536);
      expect(parsedOuter.value.header.outerArgon2.iterations).toBe(3);
      expect(parsedOuter.value.header.outerArgon2.parallelism).toBe(1);
      expect(Array.from(parsedOuter.value.header.outerArgon2.saltBytes)).toEqual(
        Array.from(header.outerArgon2.saltBytes),
      );
      expect(Array.from(parsedOuter.value.headerRawBytes)).toEqual(
        Array.from(serializedHeader.value),
      );
      expect(Array.from(parsedOuter.value.outerCiphertextBytes)).toEqual(Array.from(dummyCt));

      // 64KiB padding boundary round-trip (0, 1, 65532 exact, 65533 rollover, 200000)
      for (const size of [0, 1, 65_532, 65_533, 200_000]) {
        const payload = new Uint8Array(size);
        for (let i = 0; i < size; i += 1) {
          payload[i] = i & 0xff;
        }
        const padded = vaultBackupSerializer.padOuterPlaintext(
          payload,
          DEFAULT_OUTER_PADDING_BLOCK_SIZE,
        );
        expect(padded.ok).toBe(true);
        if (!padded.ok) return;
        expect(padded.value.length % DEFAULT_OUTER_PADDING_BLOCK_SIZE).toBe(0);
        expect(padded.value.length).toBeGreaterThanOrEqual(size + 4);

        const unpadded = vaultBackupSerializer.unpadOuterPlaintext(
          padded.value,
          DEFAULT_OUTER_PADDING_BLOCK_SIZE,
        );
        expect(unpadded.ok).toBe(true);
        if (!unpadded.ok) return;
        expect(Array.from(unpadded.value)).toEqual(Array.from(payload));
      }
    });

    it('[Confirmation] D28-C02: 内層52Bヘッダ＋生バイナリBlobフレーム（Base64膨張ゼロ）＋manifestSha256検証＆参照Blob収集', () => {
      const bundle = makeBundle();
      const prepared = vaultBackupSerializer.prepareInnerPayloadV1(bundle);
      expect(prepared.ok).toBe(true);
      if (!prepared.ok) return;

      expect(prepared.value.blobFrameCount).toBe(2);
      expect(prepared.value.manifestSha256.length).toBe(32);

      // Metadata JSON must NOT duplicate raw Base64 blob ciphertext
      const metaText = new TextDecoder().decode(prepared.value.metadataJsonBytes);
      expect(metaText).not.toContain(bundle.encryptedBlobs['blob:E-001']!.ciphertextBase64);

      // Simulate compression (identity bytes for unit framing test)
      const assembled = vaultBackupSerializer.assembleInnerPayloadV1({
        compressedMetaBytes: prepared.value.metadataJsonBytes,
        uncompressedMetaLen: prepared.value.metadataJsonBytes.length,
        rawBlobFramesBytes: prepared.value.rawBlobFramesBytes,
        blobFrameCount: prepared.value.blobFrameCount,
        manifestSha256: prepared.value.manifestSha256,
      });
      expect(assembled.ok).toBe(true);
      if (!assembled.ok) return;
      expect(Array.from(assembled.value.slice(0, 4))).toEqual([...SHOKOBAN_INNER_MAGIC_BYTES]);
      expect(assembled.value.length).toBe(
        INNER_HEADER_BYTE_LENGTH +
          prepared.value.metadataJsonBytes.length +
          prepared.value.rawBlobFramesBytes.length,
      );

      const parsedInner = vaultBackupSerializer.parseInnerHeaderV1(assembled.value);
      expect(parsedInner.ok).toBe(true);
      if (!parsedInner.ok) return;
      expect(parsedInner.value.innerHeader.blobFrameCount).toBe(2);

      const decoded = vaultBackupSerializer.decodeAndVerifyInnerPayloadV1({
        innerHeader: parsedInner.value.innerHeader,
        uncompressedMetaBytes: parsedInner.value.compressedMetaBytes,
        rawBlobFramesBytes: parsedInner.value.rawBlobFramesBytes,
      });
      expect(decoded.ok).toBe(true);
      if (!decoded.ok) return;
      expect(decoded.value).toEqual(bundle);

      const keys = vaultBackupSerializer.collectReferencedBlobKeys({
        globalBlobKeys: ['blob:G-2', null, '   ', 'blob:G-1', 'blob:G-2'],
        caseBlobKeysByCaseId: {
          case_001: ['blob:E-002', undefined, 'blob:E-001', 'blob:G-1'],
        },
      });
      expect(keys).toEqual(['blob:E-001', 'blob:E-002', 'blob:G-1', 'blob:G-2']);
    });
  });

  describe('[Falsification] 旧JSON廃止拒否・外層/内層改ざん・未対応SemVer・プロトタイプ汚染・パディング改ざん', () => {
    it('[Falsification #3/#11] D28-F01: 旧 .shokoban-vault.json (v1/v2) 拒否・不正マジック・未対応SemVer・予約バイト非0・余剰末尾ゴミ・パディング非0改ざん', () => {
      const legacyV1Bytes = new TextEncoder().encode(
        JSON.stringify({ format: 'shokoban-vault-backup-v1', header: {} }),
      );
      const legacyV2Bytes = new TextEncoder().encode(
        JSON.stringify({ format: 'shokoban-vault-backup-v2', encryptedBlobs: {} }),
      );
      for (const legacyBytes of [legacyV1Bytes, legacyV2Bytes]) {
        const prefixRes = vaultBackupSerializer.parseContainerVersionPrefix(legacyBytes);
        const outerRes = vaultBackupSerializer.parseOuterHeader(legacyBytes);
        expect(prefixRes.ok).toBe(false);
        expect(outerRes.ok).toBe(false);
        if (!prefixRes.ok) expect(prefixRes.error.code).toBe('INVALID_INPUT');
        if (!outerRes.ok) expect(outerRes.error.code).toBe('INVALID_INPUT');
      }

      // Too short (< 14B)
      const shortRes = vaultBackupSerializer.parseContainerVersionPrefix(new Uint8Array(10));
      expect(shortRes.ok).toBe(false);
      if (!shortRes.ok) expect(shortRes.error.code).toBe('INVALID_INPUT');

      // Unsupported future SemVer 2.0.0 recognized by prefix, rejected by V1 parseOuterHeader
      const validHeaderRes = vaultBackupSerializer.serializeOuterHeaderV1(makeOuterHeader(16));
      expect(validHeaderRes.ok).toBe(true);
      if (!validHeaderRes.ok) return;
      const v2Container = new Uint8Array(OUTER_HEADER_BYTE_LENGTH + 16);
      v2Container.set(validHeaderRes.value, 0);
      v2Container[8] = 0x00;
      v2Container[9] = 0x02; // major = 2
      const v2Prefix = vaultBackupSerializer.parseContainerVersionPrefix(v2Container);
      expect(v2Prefix).toEqual({
        ok: true,
        value: { formatVersion: '2.0.0', versionTuple: { major: 2, minor: 0, patch: 0 } },
      });
      const v2Outer = vaultBackupSerializer.parseOuterHeader(v2Container);
      expect(v2Outer.ok).toBe(false);
      if (!v2Outer.ok) expect(v2Outer.error.code).toBe('UNSUPPORTED_FORMAT_VERSION');

      // Non-zero reserved byte (140..151)
      const badReserved = new Uint8Array(OUTER_HEADER_BYTE_LENGTH + 16);
      badReserved.set(validHeaderRes.value, 0);
      badReserved[140] = 0x01;
      const badReservedRes = vaultBackupSerializer.parseOuterHeader(badReserved);
      expect(badReservedRes.ok).toBe(false);
      if (!badReservedRes.ok) expect(badReservedRes.error.code).toBe('INVALID_INPUT');

      // Trailing garbage byte (ciphertext length mismatch)
      const trailing = new Uint8Array(OUTER_HEADER_BYTE_LENGTH + 17);
      trailing.set(validHeaderRes.value, 0);
      const trailingRes = vaultBackupSerializer.parseOuterHeader(trailing);
      expect(trailingRes.ok).toBe(false);
      if (!trailingRes.ok) expect(trailingRes.error.code).toBe('INVALID_INPUT');

      // Non-zero padding byte tampering
      const paddedRes = vaultBackupSerializer.padOuterPlaintext(new Uint8Array([1, 2, 3]), 4096);
      expect(paddedRes.ok).toBe(true);
      if (!paddedRes.ok) return;
      const tamperedPad = new Uint8Array(paddedRes.value);
      tamperedPad[tamperedPad.length - 1] = 0x01;
      const unpadRes = vaultBackupSerializer.unpadOuterPlaintext(tamperedPad, 4096);
      expect(unpadRes.ok).toBe(false);
      if (!unpadRes.ok) expect(unpadRes.error.code).toBe('INVALID_INPUT');
    });

    it('[Falsification #2/#3/#11] D28-F02: manifestSha256 1ビット改ざん・Blobフレーム1バイト改ざん・128MiB超過・プロトタイプ汚染・不正SemVer拒否', () => {
      const bundle = makeBundle();
      const prepared = vaultBackupSerializer.prepareInnerPayloadV1(bundle);
      expect(prepared.ok).toBe(true);
      if (!prepared.ok) return;

      const assembled = vaultBackupSerializer.assembleInnerPayloadV1({
        compressedMetaBytes: prepared.value.metadataJsonBytes,
        uncompressedMetaLen: prepared.value.metadataJsonBytes.length,
        rawBlobFramesBytes: prepared.value.rawBlobFramesBytes,
        blobFrameCount: prepared.value.blobFrameCount,
        manifestSha256: prepared.value.manifestSha256,
      });
      expect(assembled.ok).toBe(true);
      if (!assembled.ok) return;

      const parsedInner = vaultBackupSerializer.parseInnerHeaderV1(assembled.value);
      expect(parsedInner.ok).toBe(true);
      if (!parsedInner.ok) return;

      // 1-bit flip in manifestSha256
      const badManifest = new Uint8Array(parsedInner.value.innerHeader.manifestSha256);
      badManifest[0] ^= 0x01;
      const hashMismatch = vaultBackupSerializer.decodeAndVerifyInnerPayloadV1({
        innerHeader: { ...parsedInner.value.innerHeader, manifestSha256: badManifest },
        uncompressedMetaBytes: parsedInner.value.compressedMetaBytes,
        rawBlobFramesBytes: parsedInner.value.rawBlobFramesBytes,
      });
      expect(hashMismatch.ok).toBe(false);
      if (!hashMismatch.ok) expect(hashMismatch.error.code).toBe('AUTHENTICATION_FAILED');

      // 1-byte flip in rawBlobFramesBytes
      const tamperedBlobs = new Uint8Array(parsedInner.value.rawBlobFramesBytes);
      tamperedBlobs[tamperedBlobs.length - 1] ^= 0xff;
      const blobTamper = vaultBackupSerializer.decodeAndVerifyInnerPayloadV1({
        innerHeader: parsedInner.value.innerHeader,
        uncompressedMetaBytes: parsedInner.value.compressedMetaBytes,
        rawBlobFramesBytes: tamperedBlobs,
      });
      expect(blobTamper.ok).toBe(false);
      if (!blobTamper.ok) expect(blobTamper.error.code).toBe('AUTHENTICATION_FAILED');

      // > 128 MiB uncompressedMetaLen
      const oversizedHeader = new Uint8Array(assembled.value);
      const dv = new DataView(oversizedHeader.buffer, oversizedHeader.byteOffset);
      dv.setUint32(12, MAX_UNCOMPRESSED_META_BYTES + 1, false);
      const oversizedRes = vaultBackupSerializer.parseInnerHeaderV1(oversizedHeader);
      expect(oversizedRes.ok).toBe(false);
      if (!oversizedRes.ok) expect(oversizedRes.error.code).toBe('SIZE_LIMIT_EXCEEDED');

      // Prototype pollution key in bundle
      const pollutedCases = JSON.parse(
        `{"__proto__": ${JSON.stringify(makeEnvelope('evil'))}}`,
      ) as Record<string, BackupCascadeEnvelope>;
      const pollutedRes = vaultBackupSerializer.validateCanonicalBundle({
        ...bundle,
        encryptedCases: pollutedCases,
      });
      expect(pollutedRes.ok).toBe(false);
      if (!pollutedRes.ok) expect(pollutedRes.error.code).toBe('INVALID_INPUT');

      // Invalid SemVer strings
      for (const badSemVer of ['01.0.0', '1.0', '1.0.0-alpha', '65536.0.0', '', 'v1.0.0']) {
        const res = vaultBackupSerializer.parseDataFormatSemVer(badSemVer);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }
    });
  });
});
