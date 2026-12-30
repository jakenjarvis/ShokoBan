/**
 * Phase 5 (Red) テスト: B-16 VaultContainerCompatibilityCodec (Rev.1)
 * SSOT: docs/interfaces/B16-vault-container-compatibility-codec.md / docs/DATA_FORMAT_SPEC.md / docs/TEST_DESIGN.md §31.2
 */
import { describe, expect, it, vi } from 'vitest';
import { vaultBackupSerializer } from '../../../domain/backup/vaultBackupSerializer';
import type { CanonicalVaultBackupBundle } from '../../../domain/backup/vaultBackupSerializer.contract';
import type { CsprngPort, DataFormatSemVer } from '../../../domain/common/contracts';
import type { Argon2Params } from '../../../domain/config/vaultConfigPolicy.contract';
import { cascadeAeadCipher } from '../../../domain/crypto/cascadeAeadCipher';
import type { CryptoWorkerClient } from '../../crypto/cryptoWorkerClient.contract';
import { createVaultContainerCompatibilityCodec } from '../vaultContainerCompatibilityCodec';
import type {
  DeflateCodecPort,
  VersionedVaultContainerCodec,
} from '../vaultContainerCompatibilityCodec.contract';

function makeEnv(seed: number, aad: string, payloadBytes: Uint8Array) {
  return {
    suite: 'SHOKOBAN-V1-HKDF512-AES256GCM-XCHACHA20POLY1305' as const,
    saltBase64: Buffer.from(new Uint8Array(32).fill(seed)).toString('base64'),
    aesIvBase64: Buffer.from(new Uint8Array(12).fill(seed + 1)).toString('base64'),
    xchachaNonceBase64: Buffer.from(new Uint8Array(24).fill(seed + 2)).toString('base64'),
    ciphertextBase64: Buffer.from(payloadBytes).toString('base64'),
    aadCanonical: aad,
    blockSize: 256,
  };
}

function makeSampleBundle(): CanonicalVaultBackupBundle {
  const binaryEvidence = new Uint8Array(2048);
  for (let i = 0; i < binaryEvidence.length; i += 1) {
    binaryEvidence[i] = (i * 37 + 11) & 0xff;
  }
  return {
    exportedAtIso: '2026-12-22T00:00:00.000Z',
    header: {
      version: 1,
      vaultId: 'vault-secret-01',
      tenantUid: 'secret-tenant-yamada',
      argon2: { memoryKiB: 65536, iterations: 3, parallelism: 1 },
    },
    encryptedGlobal: makeEnv(
      10,
      'secret-tenant-yamada|global|global|meta|g1|1',
      new TextEncoder().encode('global-secret-payload-山田太郎'),
    ),
    encryptedCases: {
      'case-secret-deposit': makeEnv(
        20,
        'secret-tenant-yamada|case|case-secret-deposit|case|c1|1',
        new TextEncoder().encode('case-secret-payload-敷金返還'),
      ),
    },
    encryptedBlobs: {
      'blob:case-secret-deposit:E-001:receipt.jpg': makeEnv(
        30,
        'secret-tenant-yamada|case|case-secret-deposit|blob|E-001|1',
        binaryEvidence,
      ),
      'blob:case-secret-deposit:DOC-001:complaint.pdf': makeEnv(
        40,
        'secret-tenant-yamada|case|case-secret-deposit|blob|DOC-001|1',
        new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x00, 0xff, 0xfe]),
      ),
    },
  };
}

const TEST_ARGON2: Argon2Params = {
  memoryKiB: 65536,
  iterations: 3,
  parallelism: 1,
};

function createDeterministicFixture(options?: {
  deflateOverride?: DeflateCodecPort;
  additionalCodecs?: readonly VersionedVaultContainerCodec[];
}) {
  const derivedKeyBuffers: Uint8Array[] = [];
  let rngSeq = 1;
  const csprng: CsprngPort = {
    randomBytes: vi.fn((length: number) => {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) {
        out[i] = (rngSeq + i * 13) & 0xff;
      }
      rngSeq = (rngSeq + 7) & 0xff;
      return out;
    }),
  };

  // Deterministic KDF stub that depends on BOTH passphrase and salt
  const cryptoWorker: CryptoWorkerClient = {
    deriveMvkAsync: vi.fn(async (passphrase: string, salt: Uint8Array) => {
      const passBytes = new TextEncoder().encode(passphrase);
      const key = new Uint8Array(32);
      for (let i = 0; i < 32; i += 1) {
        key[i] =
          (passBytes[i % Math.max(1, passBytes.length)] ?? 0x55) ^
          (salt[i % salt.length] ?? 0) ^
          (i * 19);
      }
      derivedKeyBuffers.push(key);
      return { ok: true as const, value: key };
    }),
    encryptBytesAsync: vi.fn(),
    decryptBytesAsync: vi.fn(),
    computeDualHashAsync: vi.fn(),
    terminateWorker: vi.fn(),
  };

  const codec = createVaultContainerCompatibilityCodec({
    backupSerializer: vaultBackupSerializer,
    cascadeCipher: cascadeAeadCipher,
    cryptoWorker,
    deflateCodec: options?.deflateOverride,
    csprng,
    additionalCodecs: options?.additionalCodecs,
  });

  return { codec, cryptoWorker, csprng, derivedKeyBuffers };
}

describe('B-16 VaultContainerCompatibilityCodec (Rev.1 / REQ-132)', () => {
  it('[Confirmation] B16-C01: .shokoban-vault 1.0.0 完全暗号化往復・ゼロメタデータ平文露出・ヘッダ事前検査を満たす', async () => {
    const { codec, derivedKeyBuffers } = createDeterministicFixture();
    const bundle = makeSampleBundle();

    expect(codec.getLatestFormatVersion()).toBe('1.0.0');
    expect(codec.listSupportedFormatVersions()).toContain('1.0.0');

    const encoded = await codec.encodeContainer({
      bundle,
      passphrase: 'correct-horse-battery-staple',
      outerArgon2Params: TEST_ARGON2,
    });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    expect(encoded.value.formatVersion).toBe('1.0.0');
    expect(encoded.value.bundledBlobCount).toBe(2);
    expect(encoded.value.totalBytes).toBe(encoded.value.bytes.length);
    expect(encoded.value.compatibilityWarnings).toEqual([]);

    // Zero plaintext metadata leakage scan across entire binary container
    const asciiDump = Buffer.from(encoded.value.bytes).toString('latin1');
    const utf8Dump = new TextDecoder('utf-8', { fatal: false }).decode(encoded.value.bytes);
    for (const forbidden of [
      'secret-tenant-yamada',
      'case-secret-deposit',
      '2026-12-22T00:00:00.000Z',
      'receipt.jpg',
      'complaint.pdf',
      'vault-secret-01',
      'encryptedCases',
      'encryptedBlobs',
    ]) {
      expect(asciiDump).not.toContain(forbidden);
      expect(utf8Dump).not.toContain(forbidden);
    }

    // Header inspection without passphrase
    const inspected = codec.inspectContainerHeader(encoded.value.bytes);
    expect(inspected.ok).toBe(true);
    if (inspected.ok) {
      expect(inspected.value.detectedFormatVersion).toBe('1.0.0');
      expect(inspected.value.outerArgon2Params).toEqual(TEST_ARGON2);
      expect(inspected.value.totalContainerBytes).toBe(encoded.value.bytes.length);
    }

    // Decode round-trip
    const decoded = await codec.decodeContainer({
      containerBytes: encoded.value.bytes,
      passphrase: 'correct-horse-battery-staple',
    });
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    expect(decoded.value.detectedFormatVersion).toBe('1.0.0');
    expect(decoded.value.bundledBlobCount).toBe(2);
    expect(decoded.value.bundle).toEqual(bundle);

    // All derived outer keys must be zeroized in finally
    expect(derivedKeyBuffers.length).toBeGreaterThanOrEqual(2);
    for (const buf of derivedKeyBuffers) {
      expect(buf.every((b) => b === 0)).toBe(true);
    }
  });

  it('[Confirmation] B16-C02: 全バージョン双方向読み書き互換維持層が注入された仮想 2.0.0 コーデックと 1.0.0 を自動ディスパッチで双方読み書きできる', async () => {
    const mockV2MagicPrefix = new Uint8Array([
      0x53,
      0x48,
      0x4b,
      0x42,
      0x56,
      0x4c,
      0x54,
      0x00, // SHKBVLT\0
      0x00,
      0x02,
      0x00,
      0x00,
      0x00,
      0x00, // 2.0.0 BE
    ]);
    const mockV2Codec: VersionedVaultContainerCodec = {
      formatVersion: '2.0.0' as DataFormatSemVer,
      inspectHeader(containerBytes) {
        return {
          ok: true,
          value: {
            detectedFormatVersion: '2.0.0',
            cipherSuiteId: 2,
            compressionId: 2,
            paddingBlockSize: 65536,
            outerArgon2Params: TEST_ARGON2,
            outerCiphertextLength: Math.max(0, containerBytes.length - 46),
            totalContainerBytes: containerBytes.length,
          },
        };
      },
      extractOuterKdfSpec(containerBytes) {
        return {
          ok: true,
          value: {
            outerArgon2Params: TEST_ARGON2,
            outerArgon2Salt32: containerBytes.slice(14, 46),
          },
        };
      },
      async encode(input) {
        const jsonBytes = new TextEncoder().encode(JSON.stringify(input.bundle));
        const out = new Uint8Array(14 + 32 + jsonBytes.length);
        out.set(mockV2MagicPrefix, 0);
        out.set(input.outerArgon2Salt32, 14);
        // Simple XOR with outerKey32 for test codec isolation
        for (let i = 0; i < jsonBytes.length; i += 1) {
          out[46 + i] = jsonBytes[i]! ^ input.outerKey32[i % 32]!;
        }
        return { ok: true, value: { bytes: out, compatibilityWarnings: [] } };
      },
      async decode(input) {
        const enc = input.containerBytes.slice(46);
        const plain = new Uint8Array(enc.length);
        for (let i = 0; i < enc.length; i += 1) {
          plain[i] = enc[i]! ^ input.outerKey32[i % 32]!;
        }
        return {
          ok: true,
          value: JSON.parse(new TextDecoder().decode(plain)) as CanonicalVaultBackupBundle,
        };
      },
    };

    const { codec } = createDeterministicFixture({ additionalCodecs: [mockV2Codec] });
    const bundle = makeSampleBundle();

    expect(codec.listSupportedFormatVersions()).toEqual(expect.arrayContaining(['1.0.0', '2.0.0']));

    const encV1 = await codec.encodeContainer({
      bundle,
      passphrase: 'pass',
      outerArgon2Params: TEST_ARGON2,
      targetFormatVersion: '1.0.0',
    });
    const encV2 = await codec.encodeContainer({
      bundle,
      passphrase: 'pass',
      outerArgon2Params: TEST_ARGON2,
      targetFormatVersion: '2.0.0',
    });
    expect(encV1.ok && encV2.ok).toBe(true);
    if (!encV1.ok || !encV2.ok) return;

    const decV1 = await codec.decodeContainer({
      containerBytes: encV1.value.bytes,
      passphrase: 'pass',
    });
    const decV2 = await codec.decodeContainer({
      containerBytes: encV2.value.bytes,
      passphrase: 'pass',
    });
    expect(decV1.ok && decV2.ok).toBe(true);
    if (!decV1.ok || !decV2.ok) return;

    expect(decV1.value.detectedFormatVersion).toBe('1.0.0');
    expect(decV1.value.bundle).toEqual(bundle);
    expect(decV2.value.detectedFormatVersion).toBe('2.0.0');
    expect(decV2.value.bundle).toEqual(bundle);
  });

  it('[Falsification #7/#11] B16-F01: 152B外層AAD 1ビット改ざん・暗号文1ビット改ざん・誤パスフレーズ時は Authenticate-then-Decompress (decompressRaw呼出0回) かつ finally Zeroize を保証する', async () => {
    const decompressSpy = vi.fn(async (input: Uint8Array) => ({
      ok: true as const,
      value: input,
    }));
    const passthroughDeflate: DeflateCodecPort = {
      compressRaw: vi.fn(async (input: Uint8Array) => ({
        ok: true as const,
        value: new Uint8Array(input),
      })),
      decompressRaw: decompressSpy,
    };

    const { codec, derivedKeyBuffers } = createDeterministicFixture({
      deflateOverride: passthroughDeflate,
    });
    const bundle = makeSampleBundle();

    const encoded = await codec.encodeContainer({
      bundle,
      passphrase: 'master-pass-1',
      outerArgon2Params: TEST_ARGON2,
    });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    // 1. Flip 1 bit inside 152B outer header (e.g. outerHkdfSalt byte 72)
    const tamperedHeader = new Uint8Array(encoded.value.bytes);
    tamperedHeader[72] = tamperedHeader[72]! ^ 0x01;

    // 2. Flip 1 bit inside outer ciphertext body
    const tamperedBody = new Uint8Array(encoded.value.bytes);
    tamperedBody[160] = tamperedBody[160]! ^ 0x01;

    const r1 = await codec.decodeContainer({
      containerBytes: tamperedHeader,
      passphrase: 'master-pass-1',
    });
    const r2 = await codec.decodeContainer({
      containerBytes: tamperedBody,
      passphrase: 'master-pass-1',
    });
    const r3 = await codec.decodeContainer({
      containerBytes: encoded.value.bytes,
      passphrase: 'wrong-passphrase',
    });

    for (const r of [r1, r2, r3]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe('AUTHENTICATION_FAILED');
    }

    // CRITICAL: Authenticate-then-Decompress invariant — zero decompress calls on failed auth!
    expect(decompressSpy).toHaveBeenCalledTimes(0);

    // Every derived key buffer must be zeroized even on failure paths
    for (const buf of derivedKeyBuffers) {
      expect(buf.every((b) => b === 0)).toBe(true);
    }
  });

  it('[Falsification #1/#2/#3/#11] B16-F02: 128MiB展開爆弾・未登録バージョン・旧.shokoban-vault.json・空パスフレーズを厳格拒否する', async () => {
    const bombDeflate: DeflateCodecPort = {
      compressRaw: vi.fn(async (input: Uint8Array) => ({
        ok: true as const,
        value: new Uint8Array(input),
      })),
      decompressRaw: vi.fn(async () => ({
        ok: false as const,
        error: { code: 'SIZE_LIMIT_EXCEEDED' as const, message: 'decompressed size > 128 MiB' },
      })),
    };
    const { codec, cryptoWorker } = createDeterministicFixture({ deflateOverride: bombDeflate });
    const bundle = makeSampleBundle();

    const encoded = await codec.encodeContainer({
      bundle,
      passphrase: 'valid-pass',
      outerArgon2Params: TEST_ARGON2,
    });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    // 1. Decompression bomb propagates SIZE_LIMIT_EXCEEDED
    const bombRes = await codec.decodeContainer({
      containerBytes: encoded.value.bytes,
      passphrase: 'valid-pass',
    });
    expect(bombRes.ok).toBe(false);
    if (!bombRes.ok) expect(bombRes.error.code).toBe('SIZE_LIMIT_EXCEEDED');

    // 2. Unregistered SemVer '99.0.0'
    const v99Bytes = new Uint8Array(encoded.value.bytes);
    v99Bytes[8] = 0x00;
    v99Bytes[9] = 99;
    expect(codec.inspectContainerHeader(v99Bytes)).toMatchObject({
      ok: false,
      error: { code: 'UNSUPPORTED_FORMAT_VERSION' },
    });
    expect(
      await codec.decodeContainer({ containerBytes: v99Bytes, passphrase: 'valid-pass' }),
    ).toMatchObject({
      ok: false,
      error: { code: 'UNSUPPORTED_FORMAT_VERSION' },
    });
    expect(
      await codec.encodeContainer({
        bundle,
        passphrase: 'valid-pass',
        outerArgon2Params: TEST_ARGON2,
        targetFormatVersion: '99.0.0',
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'UNSUPPORTED_FORMAT_VERSION' },
    });

    // 3. Legacy .shokoban-vault.json rejected with INVALID_INPUT
    const legacyJson = new TextEncoder().encode(JSON.stringify({ formatVersion: 2, header: {} }));
    expect(codec.inspectContainerHeader(legacyJson)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });
    expect(
      await codec.decodeContainer({ containerBytes: legacyJson, passphrase: 'valid-pass' }),
    ).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });

    // 4. Blank passphrase rejected before calling KDF
    vi.mocked(cryptoWorker.deriveMvkAsync).mockClear();
    const blankEnc = await codec.encodeContainer({
      bundle,
      passphrase: '   ',
      outerArgon2Params: TEST_ARGON2,
    });
    const blankDec = await codec.decodeContainer({
      containerBytes: encoded.value.bytes,
      passphrase: '   ',
    });
    expect(blankEnc).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(blankDec).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(cryptoWorker.deriveMvkAsync).toHaveBeenCalledTimes(0);
  });
});
