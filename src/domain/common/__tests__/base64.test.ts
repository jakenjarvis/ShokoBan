/**
 * Wave 8 Phase 5 (Red) テスト: Base64Codec（Domain Common）
 * 参照契約: src/domain/common/base64.contract.ts
 * テスト設計: docs/test-designs/wave8-live-architecture-wiring.md (B64-C01, B64-F01)
 */
import { describe, expect, it } from 'vitest';
import { base64Codec } from '../base64';

describe('Domain Common: Base64Codec', () => {
  describe('[Confirmation] 仕様準拠の決定論的 Base64 往復', () => {
    it('[Confirmation] B64-C01: 空配列は空文字を返し、パディング境界（1/2/3バイト）と全256バイト値を完全往復する', () => {
      // Arrange
      const empty = new Uint8Array(0);
      const oneByte = new Uint8Array([0x4d]); // "TQ=="
      const twoBytes = new Uint8Array([0x4d, 0x61]); // "TWE="
      const threeBytes = new Uint8Array([0x4d, 0x61, 0x6e]); // "TWFu"
      const allBytes = Uint8Array.from({ length: 256 }, (_, idx) => idx);

      // Act
      const encodedEmpty = base64Codec.encodeBase64(empty);
      const encodedOne = base64Codec.encodeBase64(oneByte);
      const encodedTwo = base64Codec.encodeBase64(twoBytes);
      const encodedThree = base64Codec.encodeBase64(threeBytes);
      const encodedAll = base64Codec.encodeBase64(allBytes);

      const decodedOne = base64Codec.decodeBase64(encodedOne);
      const decodedTwo = base64Codec.decodeBase64(encodedTwo);
      const decodedThree = base64Codec.decodeBase64(encodedThree);
      const decodedAll = base64Codec.decodeBase64(encodedAll);

      // Assert
      expect(encodedEmpty).toBe('');
      expect(encodedOne).toBe('TQ==');
      expect(encodedTwo).toBe('TWE=');
      expect(encodedThree).toBe('TWFu');

      expect(decodedOne.ok).toBe(true);
      if (decodedOne.ok) expect(decodedOne.value).toEqual(oneByte);

      expect(decodedTwo.ok).toBe(true);
      if (decodedTwo.ok) expect(decodedTwo.value).toEqual(twoBytes);

      expect(decodedThree.ok).toBe(true);
      if (decodedThree.ok) expect(decodedThree.value).toEqual(threeBytes);

      expect(decodedAll.ok).toBe(true);
      if (decodedAll.ok) expect(decodedAll.value).toEqual(allBytes);
    });
  });

  describe('[Falsification] 不正 Base64 入力の厳格拒否', () => {
    const invalidInputs: ReadonlyArray<readonly [string, string]> = [
      ['空文字', ''],
      ['空白のみ', '    '],
      ['4の倍数でない長さ', 'ABC'],
      ['標準Base64以外の文字', '@@@='],
      ['改行文字混入', 'QUJD\n'],
      ['先頭パディング記号', '==AA'],
      ['パディング3文字連続', 'A==='],
      ['途中に空白混入', 'QU JD'],
    ];

    it.each(invalidInputs)(
      '[Falsification #1/#3] B64-F01: 不正入力 (%s) は decodeBase64 で INVALID_INPUT を返す',
      (_label, raw) => {
        // Act
        const result = base64Codec.decodeBase64(raw);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );
  });
});
