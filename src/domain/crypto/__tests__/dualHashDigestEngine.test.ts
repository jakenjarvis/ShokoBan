/**
 * Phase 4 (Red) テスト: D-02 DualHashDigestEngine
 * SSOT: docs/interfaces/D02-dual-hash-digest-engine.md
 * テスト設計: docs/test-designs/batch1-crypto-config-security.md (D02-C01..C03, D02-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import type { DualHashDigest } from '../../common/contracts';
import { dualHashDigestEngine } from '../dualHashDigestEngine';

const NIST_EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const NIST_EMPTY_SHA512 =
  'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e';

const NIST_ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const NIST_ABC_SHA512 =
  'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f';

describe('D-02: DualHashDigestEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D02-C01: 空バイト列に対して NIST テストベクタと完全一致する SHA-256 / SHA-512 を返す', () => {
      // Arrange
      const emptyBytes = new Uint8Array(0);

      // Act
      const result = dualHashDigestEngine.computeDualHash(emptyBytes);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.sha256).toBe(NIST_EMPTY_SHA256);
        expect(result.value.sha512).toBe(NIST_EMPTY_SHA512);
      }
    });

    it('[Confirmation] D02-C01: "abc" に対して NIST テストベクタと完全一致する SHA-256 / SHA-512 を返す', () => {
      // Arrange
      const abcBytes = new TextEncoder().encode('abc');

      // Act
      const result = dualHashDigestEngine.computeDualHash(abcBytes);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.sha256).toBe(NIST_ABC_SHA256);
        expect(result.value.sha512).toBe(NIST_ABC_SHA512);
      }
    });

    it('[Confirmation] D02-C01: 日本語マルチバイトおよび 1MB バイナリに対して所定桁数の小文字 hex を決定論的に返す', () => {
      // Arrange
      const japaneseBytes = new TextEncoder().encode('証拠原本保全ハッシュ検証データ');
      const oneMegabyte = new Uint8Array(1024 * 1024);
      for (let i = 0; i < oneMegabyte.length; i++) {
        oneMegabyte[i] = i & 0xff;
      }

      // Act
      const jpFirst = dualHashDigestEngine.computeDualHash(japaneseBytes);
      const jpSecond = dualHashDigestEngine.computeDualHash(japaneseBytes);
      const bigHash = dualHashDigestEngine.computeDualHash(oneMegabyte);

      // Assert
      expect(jpFirst.ok).toBe(true);
      expect(jpSecond.ok).toBe(true);
      expect(bigHash.ok).toBe(true);
      if (jpFirst.ok && jpSecond.ok && bigHash.ok) {
        expect(jpFirst.value).toEqual(jpSecond.value);
        expect(bigHash.value.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(bigHash.value.sha512).toMatch(/^[0-9a-f]{128}$/);
      }
    });

    it('[Confirmation] D02-C02: verifyDualHash は一致する原本に対して matched/sha256Matched/sha512Matched すべて true を返す', () => {
      // Arrange
      const data = new TextEncoder().encode('abc');
      const expected: DualHashDigest = {
        sha256: NIST_ABC_SHA256,
        sha512: NIST_ABC_SHA512,
      };

      // Act
      const result = dualHashDigestEngine.verifyDualHash(data, expected);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.matched).toBe(true);
        expect(result.value.sha256Matched).toBe(true);
        expect(result.value.sha512Matched).toBe(true);
        expect(result.value.actual).toEqual(expected);
      }
    });

    it('[Confirmation] D02-C03: validateDigestFormat と constantTimeEqualHex は正常小文字 hex ペアを受け入れる', () => {
      // Arrange
      const digest: DualHashDigest = {
        sha256: NIST_EMPTY_SHA256,
        sha512: NIST_EMPTY_SHA512,
      };

      // Act
      const formatResult = dualHashDigestEngine.validateDigestFormat(digest);
      const equalResult = dualHashDigestEngine.constantTimeEqualHex(
        NIST_EMPTY_SHA256,
        NIST_EMPTY_SHA256,
      );

      // Assert
      expect(formatResult.ok).toBe(true);
      if (formatResult.ok) {
        expect(formatResult.value).toEqual(digest);
      }
      expect(equalResult).toBe(true);
    });
  });

  describe('[Falsification] 破壊的テスト・改ざん検知', () => {
    const invalidFormatCases: ReadonlyArray<readonly [string, DualHashDigest]> = [
      ['大文字 SHA-256', { sha256: NIST_ABC_SHA256.toUpperCase(), sha512: NIST_ABC_SHA512 }],
      ['大文字 SHA-512', { sha256: NIST_ABC_SHA256, sha512: NIST_ABC_SHA512.toUpperCase() }],
      [
        '非 hex 文字 g 混入 (SHA-256)',
        { sha256: `${NIST_ABC_SHA256.slice(0, 63)}g`, sha512: NIST_ABC_SHA512 },
      ],
      ['63桁 SHA-256', { sha256: NIST_ABC_SHA256.slice(0, 63), sha512: NIST_ABC_SHA512 }],
      ['65桁 SHA-256', { sha256: `${NIST_ABC_SHA256}0`, sha512: NIST_ABC_SHA512 }],
      ['127桁 SHA-512', { sha256: NIST_ABC_SHA256, sha512: NIST_ABC_SHA512.slice(0, 127) }],
      ['129桁 SHA-512', { sha256: NIST_ABC_SHA256, sha512: `${NIST_ABC_SHA512}0` }],
    ];

    it.each(invalidFormatCases)(
      '[Falsification #3] D02-F01: 不正ダイジェスト形式 (%s) は validateDigestFormat / verifyDualHash で INVALID_INPUT を返す',
      (_label, invalidDigest) => {
        // Arrange
        const data = new TextEncoder().encode('abc');

        // Act
        const formatResult = dualHashDigestEngine.validateDigestFormat(invalidDigest);
        const verifyResult = dualHashDigestEngine.verifyDualHash(data, invalidDigest);

        // Assert
        expect(formatResult.ok).toBe(false);
        expect(verifyResult.ok).toBe(false);
        if (!formatResult.ok) {
          expect(formatResult.error.code).toBe('INVALID_INPUT');
        }
        if (!verifyResult.ok) {
          expect(verifyResult.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #11] D02-F02: 原本 1 bit 反転を verifyDualHash が matched: false で検知する', () => {
      // Arrange
      const tampered = new TextEncoder().encode('abc');
      tampered[2] = tampered[2] ^ 0x01;
      const expected: DualHashDigest = {
        sha256: NIST_ABC_SHA256,
        sha512: NIST_ABC_SHA512,
      };

      // Act
      const result = dualHashDigestEngine.verifyDualHash(tampered, expected);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.matched).toBe(false);
        expect(result.value.sha256Matched).toBe(false);
        expect(result.value.sha512Matched).toBe(false);
      }
    });

    it('[Falsification #11] D02-F02: SHA-256 のみ一致し SHA-512 が不一致の場合は必ず matched: false を返す', () => {
      // Arrange
      const data = new TextEncoder().encode('abc');
      const mismatchedSha512: DualHashDigest = {
        sha256: NIST_ABC_SHA256,
        sha512: NIST_EMPTY_SHA512,
      };

      // Act
      const result = dualHashDigestEngine.verifyDualHash(data, mismatchedSha512);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.sha256Matched).toBe(true);
        expect(result.value.sha512Matched).toBe(false);
        expect(result.value.matched).toBe(false);
      }
    });

    it.each([
      ['空文字同士', '', ''],
      ['片方空文字', NIST_ABC_SHA256, ''],
      ['長さ不一致', NIST_ABC_SHA256, NIST_ABC_SHA256.slice(0, 62)],
      ['末尾1文字違い', NIST_ABC_SHA256, `${NIST_ABC_SHA256.slice(0, 63)}e`],
    ])(
      '[Falsification #1/#2] D02-F03: constantTimeEqualHex は異常ペア (%s) に対し例外なく false を返す',
      (_label, left, right) => {
        // Act & Assert
        expect(dualHashDigestEngine.constantTimeEqualHex(left, right)).toBe(false);
      },
    );
  });
});
