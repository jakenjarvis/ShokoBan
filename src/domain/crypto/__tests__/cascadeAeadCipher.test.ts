/**
 * Phase 4 (Red) テスト: D-01 CascadeAeadCipher
 * SSOT: docs/interfaces/D01-cascade-aead-cipher.md
 * テスト設計: docs/test-designs/batch1-crypto-config-security.md (D01-C01..C05, D01-F01..F07)
 */
import { gcm } from '@noble/ciphers/aes.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { describe, expect, it } from 'vitest';
import {
  type AadContext,
  type CascadeEnvelope,
  CIPHER_SUITE_VERSION,
  type CsprngPort,
} from '../../common/contracts';
import { cascadeAeadCipher } from '../cascadeAeadCipher';
import {
  KEY_WRAP_BLOCK_SIZE_BYTES,
  LEGACY_V1_CIPHER_SUITE,
  type LegacyV1AadContext,
  type LegacyV1CascadeEnvelope,
} from '../cascadeAeadCipher.contract';

function createDeterministicRng(seed: number): CsprngPort {
  let state = seed >>> 0;
  return {
    randomBytes(length: number): Uint8Array {
      const output = new Uint8Array(length);
      for (let i = 0; i < length; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        output[i] = (state >>> 24) & 0xff;
      }
      return output;
    },
  };
}

function createSampleKey(fillByte: number): Uint8Array {
  return new Uint8Array(32).fill(fillByte);
}

function createSampleAad(overrides?: Partial<AadContext>): AadContext {
  return {
    tenantUid: 'tenant_owner_01',
    scope: 'case',
    caseId: 'case_2026_001',
    recordType: 'evidence-chunk',
    recordId: 'E-001',
    keyVersion: 1,
    ...overrides,
  };
}

function flipSingleBitInBase64(base64: string, bytePosition: 'first' | 'middle' | 'last'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const index =
    bytePosition === 'first'
      ? 0
      : bytePosition === 'middle'
        ? Math.floor(bytes.length / 2)
        : bytes.length - 1;
  bytes[index] = bytes[index] ^ 0x01;
  let mutated = '';
  for (let i = 0; i < bytes.length; i++) {
    mutated += String.fromCharCode(bytes[i]);
  }
  return btoa(mutated);
}

function decodeBase64Length(base64: string): number {
  return atob(base64).length;
}

describe('D-01: CascadeAeadCipher', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D01-C01: canonicalizeAad は case スコープの AAD を決定論的な | 区切り文字列に正規化する', () => {
      // Arrange
      const aad = createSampleAad();

      // Act
      const first = cascadeAeadCipher.canonicalizeAad(aad);
      const second = cascadeAeadCipher.canonicalizeAad(aad);

      // Assert
      expect(first.ok).toBe(true);
      expect(second.ok).toBe(true);
      if (first.ok && second.ok) {
        expect(first.value).toBe(second.value);
        expect(first.value).toBe('tenant_owner_01|case|case_2026_001|evidence-chunk|E-001|1');
      }
    });

    it('[Confirmation] D01-C01: canonicalizeAad は global スコープの AAD を正規化する', () => {
      // Arrange
      const aad = createSampleAad({ scope: 'global', caseId: 'global', recordId: 'ACT-001' });

      // Act
      const result = cascadeAeadCipher.canonicalizeAad(aad);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toBe('tenant_owner_01|global|global|evidence-chunk|ACT-001|1');
      }
    });

    const paddingCases: ReadonlyArray<readonly [number, number]> = [
      [0, 256],
      [1, 256],
      [255, 256],
      [256, 256],
      [257, 256],
      [4096, 256],
      [0, 4096],
      [1, 4096],
      [255, 4096],
      [256, 4096],
      [257, 4096],
      [4096, 4096],
      [0, 65536],
      [4096, 65536],
    ];

    it.each(paddingCases)(
      '[Confirmation] D01-C02: padBytes / unpadBytes は長さ %i・blockSize %i でブロック整数倍パディングと完全往復を行う',
      (length, blockSize) => {
        // Arrange
        const plaintext = new Uint8Array(length);
        for (let i = 0; i < length; i++) {
          plaintext[i] = i & 0xff;
        }

        // Act
        const padded = cascadeAeadCipher.padBytes(plaintext, blockSize);

        // Assert
        expect(padded.ok).toBe(true);
        if (!padded.ok) {
          return;
        }
        expect(padded.value.length).toBeGreaterThan(0);
        expect(padded.value.length % blockSize).toBe(0);

        const unpadded = cascadeAeadCipher.unpadBytes(padded.value, blockSize);
        expect(unpadded.ok).toBe(true);
        if (unpadded.ok) {
          expect(unpadded.value).toEqual(plaintext);
        }
      },
    );

    it('[Confirmation] D01-C03: 日本語 UTF-8 平文を二重カスケード暗号化・復号し完全一致する', () => {
      // Arrange
      const plaintext = new TextEncoder().encode(
        '賃貸借契約書・敷金返還請求の重要証跡データ 2026年',
      );
      const key = createSampleKey(0x2a);
      const aad = createSampleAad();
      const rng = createDeterministicRng(1001);

      // Act
      const encrypted = cascadeAeadCipher.encryptCascade(plaintext, key, aad, rng);

      // Assert
      expect(encrypted.ok).toBe(true);
      if (!encrypted.ok) {
        return;
      }
      expect(encrypted.value.suite).toBe(CIPHER_SUITE_VERSION);
      expect(encrypted.value.blockSize).toBe(4096);
      expect(decodeBase64Length(encrypted.value.saltBase64)).toBe(32);
      expect(decodeBase64Length(encrypted.value.aesIvBase64)).toBe(12);
      expect(decodeBase64Length(encrypted.value.xchachaNonceBase64)).toBe(24);

      const decrypted = cascadeAeadCipher.decryptCascade(encrypted.value, key, aad);
      expect(decrypted.ok).toBe(true);
      if (decrypted.ok) {
        expect(decrypted.value).toEqual(plaintext);
      }
    });

    it('[Confirmation] D01-C03: 空 Uint8Array(0) および全バイト値 0x00..0xFF バイナリの暗号化・復号往復が成立する', () => {
      // Arrange
      const emptyBytes = new Uint8Array(0);
      const allBytes = Uint8Array.from({ length: 256 }, (_, index) => index);
      const key = createSampleKey(0x7c);
      const aad = createSampleAad({ recordId: 'E-BIN-001' });

      // Act
      const encEmpty = cascadeAeadCipher.encryptCascade(
        emptyBytes,
        key,
        aad,
        createDeterministicRng(2001),
        { blockSize: 256 },
      );
      const encAll = cascadeAeadCipher.encryptCascade(
        allBytes,
        key,
        aad,
        createDeterministicRng(2002),
        { blockSize: 256 },
      );

      // Assert
      expect(encEmpty.ok).toBe(true);
      expect(encAll.ok).toBe(true);
      if (encEmpty.ok) {
        const decEmpty = cascadeAeadCipher.decryptCascade(encEmpty.value, key, aad);
        expect(decEmpty.ok).toBe(true);
        if (decEmpty.ok) {
          expect(decEmpty.value).toEqual(emptyBytes);
        }
      }
      if (encAll.ok) {
        const decAll = cascadeAeadCipher.decryptCascade(encAll.value, key, aad);
        expect(decAll.ok).toBe(true);
        if (decAll.ok) {
          expect(decAll.value).toEqual(allBytes);
        }
      }
    });

    it('[Confirmation] D01-C04: 同一平文・同一鍵を異なる乱数シードで2回暗号化すると salt/iv/nonce/ciphertext が毎回異なる', () => {
      // Arrange
      const plaintext = new TextEncoder().encode('同一メッセージの非決定論暗号化検証');
      const key = createSampleKey(0x55);
      const aad = createSampleAad();

      // Act
      const first = cascadeAeadCipher.encryptCascade(
        plaintext,
        key,
        aad,
        createDeterministicRng(3001),
      );
      const second = cascadeAeadCipher.encryptCascade(
        plaintext,
        key,
        aad,
        createDeterministicRng(3002),
      );

      // Assert
      expect(first.ok).toBe(true);
      expect(second.ok).toBe(true);
      if (first.ok && second.ok) {
        expect(first.value.saltBase64).not.toBe(second.value.saltBase64);
        expect(first.value.aesIvBase64).not.toBe(second.value.aesIvBase64);
        expect(first.value.xchachaNonceBase64).not.toBe(second.value.xchachaNonceBase64);
        expect(first.value.ciphertextBase64).not.toBe(second.value.ciphertextBase64);
      }
    });

    it('[Confirmation] D01-C05: zeroize は非ゼロ 32 バイト配列の全要素を 0 で上書きする', () => {
      // Arrange
      const secret = new Uint8Array(32).fill(0xab);

      // Act
      cascadeAeadCipher.zeroize(secret);

      // Assert
      expect(Array.from(secret).every((byte) => byte === 0)).toBe(true);
    });
  });

  describe('[Falsification] 破壊的テスト・不変条件違反検知', () => {
    it.each([0, 16, 31, 33, 64])(
      '[Falsification #2] D01-F01: 鍵長 %i バイトは encryptCascade で INVALID_INPUT を返す',
      (invalidKeyLength) => {
        // Arrange
        const key = new Uint8Array(invalidKeyLength).fill(0x11);
        const plaintext = new Uint8Array([1, 2, 3]);

        // Act
        const result = cascadeAeadCipher.encryptCascade(
          plaintext,
          key,
          createSampleAad(),
          createDeterministicRng(4001),
        );

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it.each([0, -256, 128, 300, 131072])(
      '[Falsification #2] D01-F02: 不正な blockSize (%i) は padBytes / encryptCascade で INVALID_INPUT を返す',
      (invalidBlockSize) => {
        // Arrange
        const plaintext = new Uint8Array([1, 2, 3]);

        // Act
        const padResult = cascadeAeadCipher.padBytes(plaintext, invalidBlockSize);
        const encResult = cascadeAeadCipher.encryptCascade(
          plaintext,
          createSampleKey(0x22),
          createSampleAad(),
          createDeterministicRng(4002),
          { blockSize: invalidBlockSize },
        );

        // Assert
        expect(padResult.ok).toBe(false);
        expect(encResult.ok).toBe(false);
        if (!padResult.ok) {
          expect(padResult.error.code).toBe('INVALID_INPUT');
        }
        if (!encResult.ok) {
          expect(encResult.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    const invalidAadCases: ReadonlyArray<readonly [string, Partial<AadContext>]> = [
      ['空の tenantUid', { tenantUid: '' }],
      ['空白のみの caseId', { caseId: '   ' }],
      ['空の recordType', { recordType: '' }],
      ['空の recordId', { recordId: '' }],
      ['0以下の keyVersion', { keyVersion: 0 }],
      ['caseId への区切り文字 | 注入', { caseId: 'case_a|injected' }],
      ['recordId への区切り文字 | 注入', { recordId: 'E-001|E-002' }],
    ];

    it.each(invalidAadCases)(
      '[Falsification #1/#3] D01-F03: 不正 AAD (%s) は canonicalizeAad で INVALID_INPUT を返す',
      (_label, overrides) => {
        // Arrange
        const aad = createSampleAad(overrides);

        // Act
        const result = cascadeAeadCipher.canonicalizeAad(aad);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    const aadSwapCases: ReadonlyArray<readonly [string, Partial<AadContext>]> = [
      ['caseId すり替え', { caseId: 'case_2026_999' }],
      ['recordId すり替え', { recordId: 'E-999' }],
      ['keyVersion すり替え', { keyVersion: 2 }],
      ['tenantUid すり替え', { tenantUid: 'tenant_other_02' }],
    ];

    it.each(aadSwapCases)(
      '[Falsification #11] D01-F04: 事案・コンテキストすり替え (%s) は decryptCascade で CRYPTO_FAILURE を返す',
      (_label, tamperedOverrides) => {
        // Arrange
        const key = createSampleKey(0x33);
        const originalAad = createSampleAad();
        const encrypted = cascadeAeadCipher.encryptCascade(
          new TextEncoder().encode('事案A専用データ'),
          key,
          originalAad,
          createDeterministicRng(4004),
        );
        expect(encrypted.ok).toBe(true);
        if (!encrypted.ok) {
          return;
        }

        // Act
        const decrypted = cascadeAeadCipher.decryptCascade(
          encrypted.value,
          key,
          createSampleAad(tamperedOverrides),
        );

        // Assert
        expect(decrypted.ok).toBe(false);
        if (!decrypted.ok) {
          expect(decrypted.error.code).toBe('CRYPTO_FAILURE');
        }
      },
    );

    it.each(['first', 'middle', 'last'] as const)(
      '[Falsification #11] D01-F05: ciphertextBase64 の %s 位置を 1 bit 反転すると CRYPTO_FAILURE を返す',
      (position) => {
        // Arrange
        const key = createSampleKey(0x44);
        const aad = createSampleAad();
        const encrypted = cascadeAeadCipher.encryptCascade(
          new TextEncoder().encode('改ざん検知検証ペイロード'),
          key,
          aad,
          createDeterministicRng(4005),
        );
        expect(encrypted.ok).toBe(true);
        if (!encrypted.ok) {
          return;
        }
        const tamperedEnvelope: CascadeEnvelope = {
          ...encrypted.value,
          ciphertextBase64: flipSingleBitInBase64(encrypted.value.ciphertextBase64, position),
        };

        // Act
        const decrypted = cascadeAeadCipher.decryptCascade(tamperedEnvelope, key, aad);

        // Assert
        expect(decrypted.ok).toBe(false);
        if (!decrypted.ok) {
          expect(decrypted.error.code).toBe('CRYPTO_FAILURE');
        }
      },
    );

    it('[Falsification #11] D01-F05: 切り詰められた ciphertextBase64 は CRYPTO_FAILURE を返す', () => {
      // Arrange
      const key = createSampleKey(0x45);
      const aad = createSampleAad();
      const encrypted = cascadeAeadCipher.encryptCascade(
        new TextEncoder().encode('切り詰め検証'),
        key,
        aad,
        createDeterministicRng(4006),
      );
      expect(encrypted.ok).toBe(true);
      if (!encrypted.ok) {
        return;
      }
      const truncated: CascadeEnvelope = {
        ...encrypted.value,
        ciphertextBase64: encrypted.value.ciphertextBase64.slice(0, 16),
      };

      // Act
      const decrypted = cascadeAeadCipher.decryptCascade(truncated, key, aad);

      // Assert
      expect(decrypted.ok).toBe(false);
      if (!decrypted.ok) {
        expect(decrypted.error.code).toBe('CRYPTO_FAILURE');
      }
    });

    it('[Falsification #3/#11] D01-F06: suite 改変・不正 Base64・IV/Nonce 長改ざんは例外送出せず Result エラーを返す', () => {
      // Arrange
      const key = createSampleKey(0x46);
      const aad = createSampleAad();
      const encrypted = cascadeAeadCipher.encryptCascade(
        new TextEncoder().encode('エンベロープ検証'),
        key,
        aad,
        createDeterministicRng(4007),
      );
      expect(encrypted.ok).toBe(true);
      if (!encrypted.ok) {
        return;
      }

      const badSuite = {
        ...encrypted.value,
        suite: 'UNKNOWN-SUITE-V0',
      } as unknown as CascadeEnvelope;
      const badBase64: CascadeEnvelope = {
        ...encrypted.value,
        ciphertextBase64: '!!!not-valid-base64!!!',
      };
      const shortIv: CascadeEnvelope = {
        ...encrypted.value,
        aesIvBase64: btoa('short'),
      };
      const shortNonce: CascadeEnvelope = {
        ...encrypted.value,
        xchachaNonceBase64: btoa('short-nonce'),
      };

      // Act & Assert
      for (const malformed of [badSuite, badBase64, shortIv, shortNonce]) {
        const result = cascadeAeadCipher.decryptCascade(malformed, key, aad);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(['INVALID_INPUT', 'CRYPTO_FAILURE']).toContain(result.error.code);
        }
      }
    });

    it('[Falsification #7] D01-F07: unpadBytes へ不正なパディング長ヘッダや非整数倍配列を投入すると CRYPTO_FAILURE を返す', () => {
      // Arrange
      const nonMultiple = new Uint8Array(257);
      const oversizedHeader = new Uint8Array(256);
      const view = new DataView(oversizedHeader.buffer);
      view.setUint32(0, 9999, false);

      // Act
      const nonMultipleResult = cascadeAeadCipher.unpadBytes(nonMultiple, 256);
      const oversizedResult = cascadeAeadCipher.unpadBytes(oversizedHeader, 256);

      // Assert
      expect(nonMultipleResult.ok).toBe(false);
      expect(oversizedResult.ok).toBe(false);
      if (!nonMultipleResult.ok) {
        expect(nonMultipleResult.error.code).toBe('CRYPTO_FAILURE');
      }
      if (!oversizedResult.ok) {
        expect(oversizedResult.error.code).toBe('CRYPTO_FAILURE');
      }
    });
  });

  describe('[Wave 8] decryptLegacyV1Envelope（旧 V1 エンベロープ読取専用互換復号）', () => {
    const LEGACY_AES_INFO = new TextEncoder().encode('shokoban-aes-256-gcm-v1');
    const LEGACY_XCHACHA_INFO = new TextEncoder().encode('shokoban-xchacha20-poly1305-v1');

    function toBase64(bytes: Uint8Array): string {
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary);
    }

    function createLegacyV1Aad(overrides?: Partial<LegacyV1AadContext>): LegacyV1AadContext {
      return {
        suite: LEGACY_V1_CIPHER_SUITE,
        tenantUid: 'tenant_legacy_01',
        scope: 'case',
        caseId: 'case_legacy_001',
        entityType: 'case-chunk',
        entityId: 'E-001',
        version: 1,
        ...overrides,
      };
    }

    function encryptLegacyV1ForTest(
      plaintext: Uint8Array,
      key: Uint8Array,
      aad: LegacyV1AadContext,
      rng: CsprngPort,
      blockSize = 256,
    ): LegacyV1CascadeEnvelope {
      const canonical = [
        aad.suite,
        aad.tenantUid,
        aad.scope,
        aad.caseId,
        aad.entityType,
        aad.entityId,
        String(aad.version),
      ].join('|');
      const salt = rng.randomBytes(32);
      const aesIv = rng.randomBytes(12);
      const xchachaNonce = rng.randomBytes(24);
      const aesKey = hkdf(sha512, key, salt, LEGACY_AES_INFO, 32);
      const xchachaKey = hkdf(sha512, key, salt, LEGACY_XCHACHA_INFO, 32);
      const aadBytes = new TextEncoder().encode(canonical);
      const totalPayload = 4 + plaintext.length;
      const paddedLen = Math.max(blockSize, Math.ceil(totalPayload / blockSize) * blockSize);
      const padded = new Uint8Array(paddedLen);
      new DataView(padded.buffer).setUint32(0, plaintext.length, false);
      padded.set(plaintext, 4);
      const layer1 = gcm(aesKey, aesIv, aadBytes).encrypt(padded);
      const layer2 = xchacha20poly1305(xchachaKey, xchachaNonce, aadBytes).encrypt(layer1);
      return {
        suite: LEGACY_V1_CIPHER_SUITE,
        saltBase64: toBase64(salt),
        aesIvBase64: toBase64(aesIv),
        xchachaNonceBase64: toBase64(xchachaNonce),
        ciphertextBase64: toBase64(layer2),
        aadCanonical: canonical,
        blockSize,
      };
    }

    it('[Confirmation] D01-C06: 旧 V1 エンベロープ（日本語 UTF-8・global/case スコープ・空配列）を完全復号する', () => {
      // Arrange
      const key = createSampleKey(0x6b);
      const utf8Bytes = new TextEncoder().encode('旧金庫データのゼロ損失互換復号テスト 2026年');
      const emptyBytes = new Uint8Array(0);
      const caseAad = createLegacyV1Aad();
      const globalAad = createLegacyV1Aad({
        scope: 'global',
        caseId: 'global',
        entityType: 'vault-config',
        entityId: 'vault_config',
      });

      const caseEnv = encryptLegacyV1ForTest(
        utf8Bytes,
        key,
        caseAad,
        createDeterministicRng(8101),
        256,
      );
      const globalEnv = encryptLegacyV1ForTest(
        emptyBytes,
        key,
        globalAad,
        createDeterministicRng(8102),
        4096,
      );

      // Act
      const decCase = cascadeAeadCipher.decryptLegacyV1Envelope(caseEnv, key, caseAad);
      const decGlobal = cascadeAeadCipher.decryptLegacyV1Envelope(globalEnv, key, globalAad);

      // Assert
      expect(decCase.ok).toBe(true);
      if (decCase.ok) expect(decCase.value).toEqual(utf8Bytes);
      expect(decGlobal.ok).toBe(true);
      if (decGlobal.ok) expect(decGlobal.value).toEqual(emptyBytes);
    });

    it('[Falsification #1/#2/#3/#11] D01-F08: 不正 suite・AAD・version・鍵長・blockSize・Base64・IV/Nonce長は INVALID_INPUT を返し、decryptCascade は旧 suite を拒否し続ける', () => {
      // Arrange
      const key = createSampleKey(0x6c);
      const aad = createLegacyV1Aad();
      const validEnv = encryptLegacyV1ForTest(
        new TextEncoder().encode('legacy-validation'),
        key,
        aad,
        createDeterministicRng(8201),
      );

      const cases: ReadonlyArray<{
        readonly label: string;
        readonly env: LegacyV1CascadeEnvelope;
        readonly k: Uint8Array;
        readonly expectedAad: LegacyV1AadContext;
      }> = [
        {
          label: '正規 suite 文字列混入',
          env: {
            ...validEnv,
            suite: CIPHER_SUITE_VERSION as unknown as typeof LEGACY_V1_CIPHER_SUITE,
          },
          k: key,
          expectedAad: aad,
        },
        {
          label: '空白 tenantUid',
          env: validEnv,
          k: key,
          expectedAad: createLegacyV1Aad({ tenantUid: '   ' }),
        },
        {
          label: '| 混入 entityId',
          env: validEnv,
          k: key,
          expectedAad: createLegacyV1Aad({ entityId: 'E-001|injected' }),
        },
        {
          label: 'version 0',
          env: validEnv,
          k: key,
          expectedAad: createLegacyV1Aad({ version: 0 }),
        },
        {
          label: 'version 非整数 1.5',
          env: validEnv,
          k: key,
          expectedAad: createLegacyV1Aad({ version: 1.5 }),
        },
        {
          label: '鍵長 31 バイト',
          env: validEnv,
          k: new Uint8Array(31).fill(0x11),
          expectedAad: aad,
        },
        {
          label: '不正 blockSize 300',
          env: { ...validEnv, blockSize: 300 },
          k: key,
          expectedAad: aad,
        },
        {
          label: '破損 Base64',
          env: { ...validEnv, ciphertextBase64: '!!!invalid!!!' },
          k: key,
          expectedAad: aad,
        },
        {
          label: 'salt 15 バイト',
          env: { ...validEnv, saltBase64: toBase64(new Uint8Array(15).fill(1)) },
          k: key,
          expectedAad: aad,
        },
        {
          label: 'aesIv 11 バイト',
          env: { ...validEnv, aesIvBase64: toBase64(new Uint8Array(11).fill(2)) },
          k: key,
          expectedAad: aad,
        },
        {
          label: 'xchachaNonce 23 バイト',
          env: { ...validEnv, xchachaNonceBase64: toBase64(new Uint8Array(23).fill(3)) },
          k: key,
          expectedAad: aad,
        },
      ];

      // Act & Assert
      for (const testCase of cases) {
        const res = cascadeAeadCipher.decryptLegacyV1Envelope(
          testCase.env,
          testCase.k,
          testCase.expectedAad,
        );
        expect(res.ok, testCase.label).toBe(false);
        if (!res.ok) {
          expect(res.error.code, testCase.label).toBe('INVALID_INPUT');
        }
      }

      // 正規 decryptCascade は引き続き旧 suite を拒否する
      const strictReject = cascadeAeadCipher.decryptCascade(
        validEnv as unknown as CascadeEnvelope,
        key,
        createSampleAad(),
      );
      expect(strictReject.ok).toBe(false);
    });

    it('[Falsification #7/#11] D01-F09: 旧 V1 エンベロープの 7 要素 AAD すり替え・1bit 改ざん・誤鍵は CRYPTO_FAILURE を返し入力鍵を改変しない', () => {
      // Arrange
      const key = createSampleKey(0x6d);
      const originalKeyCopy = new Uint8Array(key);
      const aad = createLegacyV1Aad();
      const validEnv = encryptLegacyV1ForTest(
        new TextEncoder().encode('legacy-integrity'),
        key,
        aad,
        createDeterministicRng(8301),
      );
      const wrongKey = createSampleKey(0x99);
      const flippedEnv: LegacyV1CascadeEnvelope = {
        ...validEnv,
        ciphertextBase64: flipSingleBitInBase64(validEnv.ciphertextBase64, 'middle'),
      };

      // Act
      const swappedCase = cascadeAeadCipher.decryptLegacyV1Envelope(
        validEnv,
        key,
        createLegacyV1Aad({ caseId: 'case_other_999' }),
      );
      const swappedEntity = cascadeAeadCipher.decryptLegacyV1Envelope(
        validEnv,
        key,
        createLegacyV1Aad({ entityId: 'E-999' }),
      );
      const flippedRes = cascadeAeadCipher.decryptLegacyV1Envelope(flippedEnv, key, aad);
      const wrongKeyRes = cascadeAeadCipher.decryptLegacyV1Envelope(validEnv, wrongKey, aad);

      // Assert
      for (const res of [swappedCase, swappedEntity, flippedRes, wrongKeyRes]) {
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('CRYPTO_FAILURE');
        }
      }
      expect(key).toEqual(originalKeyCopy);
    });
  });

  describe('[v1.9] REQ-143 鍵ラップ正規ブロックサイズ', () => {
    it('[Confirmation] D01-C07: KEY_WRAP_BLOCK_SIZE_BYTES === 256 で32B鍵を往復暗号化・復号できる', () => {
      expect(KEY_WRAP_BLOCK_SIZE_BYTES).toBe(256);
      const rng = createDeterministicRng(143);
      const parentKey = rng.randomBytes(32);
      const childKey = rng.randomBytes(32);
      const aad: AadContext = {
        tenantUid: 'owner-1',
        scope: 'case',
        caseId: 'case-1',
        recordType: 'case-key',
        recordId: 'case-1',
        keyVersion: 1,
      };
      const enc = cascadeAeadCipher.encryptCascade(childKey, parentKey, aad, rng, {
        blockSize: KEY_WRAP_BLOCK_SIZE_BYTES,
      });
      expect(enc.ok).toBe(true);
      if (!enc.ok) return;
      expect(enc.value.blockSize).toBe(256);

      const dec = cascadeAeadCipher.decryptCascade(enc.value, parentKey, aad);
      expect(dec.ok).toBe(true);
      if (!dec.ok) return;
      expect(dec.value).toEqual(childKey);
    });

    it.each([64, 0, -256, 128])(
      '[Falsification] D01-F07: 不正な blockSize=%i は例外を投げず INVALID_INPUT を返す',
      (invalidBlockSize) => {
        const rng = createDeterministicRng(144);
        const key = rng.randomBytes(32);
        const plaintext = rng.randomBytes(32);
        const aad: AadContext = {
          tenantUid: 'owner-1',
          scope: 'case',
          caseId: 'case-1',
          recordType: 'case-key',
          recordId: 'case-1',
          keyVersion: 1,
        };
        const res = cascadeAeadCipher.encryptCascade(plaintext, key, aad, rng, {
          blockSize: invalidBlockSize,
        });
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      },
    );
  });
});
