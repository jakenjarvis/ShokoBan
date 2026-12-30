/**
 * Phase 4 (Red) テスト: D-03 KeyHierarchyEngine
 * SSOT: docs/interfaces/D03-key-hierarchy-engine.md
 * テスト設計: docs/test-designs/batch1-crypto-config-security.md (D03-C01..C05, D03-F01..F05)
 */
import { describe, expect, it, vi } from 'vitest';
import type { CsprngPort } from '../../common/contracts';
import { cascadeAeadCipher } from '../cascadeAeadCipher';
import { createKeyHierarchyEngine, keyHierarchyEngine } from '../keyHierarchyEngine';
import type { WrappedKeySet } from '../keyHierarchyEngine.contract';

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

function createKey32(seedByte: number): Uint8Array {
  return Uint8Array.from({ length: 32 }, (_, index) => (seedByte + index * 7) & 0xff);
}

describe('D-03: KeyHierarchyEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D03-C01: initializeHierarchy / unlockHierarchy は独立した 32B GLK・事案鍵群を生成し同一 MVK で完全復号する', () => {
      // Arrange
      const mvk = createKey32(0x10);
      const rng = createDeterministicRng(5001);

      // Act
      const initialized = keyHierarchyEngine.initializeHierarchy(
        'tenant_01',
        mvk,
        ['case_1', 'case_2'],
        rng,
      );

      // Assert
      expect(initialized.ok).toBe(true);
      if (!initialized.ok) {
        return;
      }
      const { keyRing, wrapped, recoveryWords } = initialized.value;
      expect(keyRing.glk.length).toBe(32);
      expect(keyRing.caseKeys.case_1.length).toBe(32);
      expect(keyRing.caseKeys.case_2.length).toBe(32);
      expect(keyRing.glk).not.toEqual(keyRing.caseKeys.case_1);
      expect(keyRing.caseKeys.case_1).not.toEqual(keyRing.caseKeys.case_2);
      expect(recoveryWords).toHaveLength(24);

      const unlocked = keyHierarchyEngine.unlockHierarchy(mvk, wrapped);
      expect(unlocked.ok).toBe(true);
      if (unlocked.ok) {
        expect(unlocked.value.glk).toEqual(keyRing.glk);
        expect(unlocked.value.caseKeys.case_1).toEqual(keyRing.caseKeys.case_1);
        expect(unlocked.value.caseKeys.case_2).toEqual(keyRing.caseKeys.case_2);
      }
    });

    it('[Confirmation] D03-C02: createWrappedCaseKey は新規事案 case_3 用に独立 32B 鍵とラップ済エンベロープを生成する', () => {
      // Arrange
      const mvk = createKey32(0x20);
      const initialized = keyHierarchyEngine.initializeHierarchy(
        'tenant_01',
        mvk,
        ['case_1'],
        createDeterministicRng(5002),
      );
      expect(initialized.ok).toBe(true);
      if (!initialized.ok) {
        return;
      }

      // Act
      const created = keyHierarchyEngine.createWrappedCaseKey(
        'tenant_01',
        'case_3',
        mvk,
        initialized.value.wrapped.keyVersion,
        createDeterministicRng(5003),
      );

      // Assert
      expect(created.ok).toBe(true);
      if (!created.ok) {
        return;
      }
      expect(created.value.caseKey.length).toBe(32);
      expect(created.value.caseKey).not.toEqual(initialized.value.keyRing.caseKeys.case_1);

      const updatedWrapped: WrappedKeySet = {
        ...initialized.value.wrapped,
        wrappedCaseKeys: {
          ...initialized.value.wrapped.wrappedCaseKeys,
          case_3: created.value.wrappedCaseKey,
        },
      };
      const unlocked = keyHierarchyEngine.unlockHierarchy(mvk, updatedWrapped);
      expect(unlocked.ok).toBe(true);
      if (unlocked.ok) {
        expect(unlocked.value.caseKeys.case_3).toEqual(created.value.caseKey);
      }
    });

    it('[Confirmation] D03-C03: rewrapMvk は新 MVK でアンラップ可能かつ旧 MVK で失敗させ、内部 GLK・全 CK を 1 バイトも変更しない', () => {
      // Arrange
      const currentMvk = createKey32(0x30);
      const newMvk = createKey32(0x80);
      const initialized = keyHierarchyEngine.initializeHierarchy(
        'tenant_01',
        currentMvk,
        ['case_1', 'case_2'],
        createDeterministicRng(5004),
      );
      expect(initialized.ok).toBe(true);
      if (!initialized.ok) {
        return;
      }
      const originalGlk = new Uint8Array(initialized.value.keyRing.glk);
      const originalCase1 = new Uint8Array(initialized.value.keyRing.caseKeys.case_1);
      const originalCase2 = new Uint8Array(initialized.value.keyRing.caseKeys.case_2);

      // Act
      const rewrapped = keyHierarchyEngine.rewrapMvk(
        currentMvk,
        newMvk,
        initialized.value.wrapped,
        createDeterministicRng(5005),
      );

      // Assert
      expect(rewrapped.ok).toBe(true);
      if (!rewrapped.ok) {
        return;
      }
      const oldUnlock = keyHierarchyEngine.unlockHierarchy(currentMvk, rewrapped.value);
      expect(oldUnlock.ok).toBe(false);
      if (!oldUnlock.ok) {
        expect(oldUnlock.error.code).toBe('CRYPTO_FAILURE');
      }

      const newUnlock = keyHierarchyEngine.unlockHierarchy(newMvk, rewrapped.value);
      expect(newUnlock.ok).toBe(true);
      if (newUnlock.ok) {
        expect(newUnlock.value.glk).toEqual(originalGlk);
        expect(newUnlock.value.caseKeys.case_1).toEqual(originalCase1);
        expect(newUnlock.value.caseKeys.case_2).toEqual(originalCase2);
      }
    });

    it('[Confirmation] D03-C04: encodeRecoveryKey / decodeRecoveryKey は 32B 鍵と 24 語（大文字・前後空白混在含む）を完全往復する', () => {
      // Arrange
      const rawKey = createKey32(0x41);

      // Act
      const encoded = keyHierarchyEngine.encodeRecoveryKey(rawKey);

      // Assert
      expect(encoded.ok).toBe(true);
      if (!encoded.ok) {
        return;
      }
      expect(encoded.value).toHaveLength(24);

      const fromArray = keyHierarchyEngine.decodeRecoveryKey(encoded.value);
      const noisyText = `  ${encoded.value.map((word: string, index: number) => (index % 2 === 0 ? word.toUpperCase() : word)).join('   ')}  `;
      const fromText = keyHierarchyEngine.decodeRecoveryKey(noisyText);

      expect(fromArray.ok).toBe(true);
      expect(fromText.ok).toBe(true);
      if (fromArray.ok && fromText.ok) {
        expect(fromArray.value).toEqual(rawKey);
        expect(fromText.value).toEqual(rawKey);
      }
    });

    it('[Confirmation] D03-C05: zeroizeKeyRing は mvk / glk / 全 caseKeys バッファの全要素を 0 で消去する', () => {
      // Arrange
      const mvk = createKey32(0x52);
      const initialized = keyHierarchyEngine.initializeHierarchy(
        'tenant_01',
        mvk,
        ['case_1', 'case_2'],
        createDeterministicRng(5006),
      );
      expect(initialized.ok).toBe(true);
      if (!initialized.ok) {
        return;
      }
      const { keyRing } = initialized.value;
      const glkRef = keyRing.glk;
      const case1Ref = keyRing.caseKeys.case_1;
      const case2Ref = keyRing.caseKeys.case_2;

      // Act
      keyHierarchyEngine.zeroizeKeyRing(keyRing);

      // Assert
      expect(Array.from(keyRing.mvk).every((byte) => byte === 0)).toBe(true);
      expect(Array.from(glkRef).every((byte) => byte === 0)).toBe(true);
      expect(Array.from(case1Ref).every((byte) => byte === 0)).toBe(true);
      expect(Array.from(case2Ref).every((byte) => byte === 0)).toBe(true);
    });
  });

  describe('[Falsification] 破壊的テスト・途中失敗 Zeroize・すり替え検知', () => {
    it('[Falsification #1/#2] D03-F01: 鍵長不正・空 tenantUid・空 caseId・重複 initialCaseIds は INVALID_INPUT を返す', () => {
      // Arrange
      const validMvk = createKey32(0x61);
      const shortMvk = new Uint8Array(16).fill(1);
      const rng = createDeterministicRng(5101);

      // Act
      const shortKeyRes = keyHierarchyEngine.initializeHierarchy(
        'tenant_01',
        shortMvk,
        ['case_1'],
        rng,
      );
      const emptyTenantRes = keyHierarchyEngine.initializeHierarchy('', validMvk, ['case_1'], rng);
      const emptyCaseRes = keyHierarchyEngine.initializeHierarchy('tenant_01', validMvk, [''], rng);
      const dupCaseRes = keyHierarchyEngine.initializeHierarchy(
        'tenant_01',
        validMvk,
        ['case_1', 'case_1'],
        rng,
      );

      // Assert
      for (const result of [shortKeyRes, emptyTenantRes, emptyCaseRes, dupCaseRes]) {
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #7] D03-F02: unlockHierarchy で case_2 の復号が途中失敗した場合、既に復号済の glk と case_1 を確実に Zeroize して CRYPTO_FAILURE を返す', () => {
      // Arrange
      const zeroizedBuffers: Uint8Array[] = [];
      const spyCipher = {
        ...cascadeAeadCipher,
        zeroize: vi.fn((buffer: Uint8Array) => {
          zeroizedBuffers.push(buffer);
          cascadeAeadCipher.zeroize(buffer);
        }),
      };
      const engine = createKeyHierarchyEngine(spyCipher);
      const mvk = createKey32(0x62);
      const initialized = engine.initializeHierarchy(
        'tenant_01',
        mvk,
        ['case_1', 'case_2'],
        createDeterministicRng(5102),
      );
      expect(initialized.ok).toBe(true);
      if (!initialized.ok) {
        return;
      }

      const tamperedWrapped: WrappedKeySet = {
        ...initialized.value.wrapped,
        wrappedCaseKeys: {
          ...initialized.value.wrapped.wrappedCaseKeys,
          case_2: {
            ...initialized.value.wrapped.wrappedCaseKeys.case_2,
            ciphertextBase64: `${initialized.value.wrapped.wrappedCaseKeys.case_2.ciphertextBase64.slice(0, -4)}AAAA`,
          },
        },
      };
      spyCipher.zeroize.mockClear();
      zeroizedBuffers.length = 0;

      // Act
      const unlocked = engine.unlockHierarchy(mvk, tamperedWrapped);

      // Assert
      expect(unlocked.ok).toBe(false);
      if (!unlocked.ok) {
        expect(unlocked.error.code).toBe('CRYPTO_FAILURE');
      }
      const zeroized32ByteBuffers = zeroizedBuffers.filter((buf) => buf.length === 32);
      expect(zeroized32ByteBuffers.length).toBeGreaterThanOrEqual(2);
      for (const buf of zeroized32ByteBuffers) {
        expect(Array.from(buf).every((byte) => byte === 0)).toBe(true);
      }
    });

    it('[Falsification #11] D03-F03: case_1 のラップ済鍵エンベロープを case_2 枠へすり替えてアンラップすると CRYPTO_FAILURE を返す', () => {
      // Arrange
      const mvk = createKey32(0x63);
      const initialized = keyHierarchyEngine.initializeHierarchy(
        'tenant_01',
        mvk,
        ['case_1', 'case_2'],
        createDeterministicRng(5103),
      );
      expect(initialized.ok).toBe(true);
      if (!initialized.ok) {
        return;
      }
      const swappedWrapped: WrappedKeySet = {
        ...initialized.value.wrapped,
        wrappedCaseKeys: {
          case_1: initialized.value.wrapped.wrappedCaseKeys.case_1,
          case_2: initialized.value.wrapped.wrappedCaseKeys.case_1,
        },
      };

      // Act
      const unlocked = keyHierarchyEngine.unlockHierarchy(mvk, swappedWrapped);

      // Assert
      expect(unlocked.ok).toBe(false);
      if (!unlocked.ok) {
        expect(unlocked.error.code).toBe('CRYPTO_FAILURE');
      }
    });

    it('[Falsification #3] D03-F04: decodeRecoveryKey は 23語・25語・未登録単語を INVALID_INPUT、1語改変チェックサム不一致を CRYPTO_FAILURE で拒否する', () => {
      // Arrange
      const encoded = keyHierarchyEngine.encodeRecoveryKey(createKey32(0x64));
      expect(encoded.ok).toBe(true);
      if (!encoded.ok) {
        return;
      }
      const validWords = [...encoded.value];
      const tooShort = validWords.slice(0, 23);
      const tooLong = [...validWords, validWords[0]];
      const unknownWord = [...validWords];
      unknownWord[5] = 'not_in_shokoban_wordlist_zzz';

      // Swap two distinct words so vocabulary & count remain valid while checksum fails.
      const tamperedChecksum = [...validWords];
      const swapIndex = tamperedChecksum.findIndex(
        (word: string, idx: number) => idx > 0 && word !== tamperedChecksum[0],
      );
      const firstWord = tamperedChecksum[0];
      tamperedChecksum[0] = tamperedChecksum[swapIndex];
      tamperedChecksum[swapIndex] = firstWord;

      // Act
      const shortRes = keyHierarchyEngine.decodeRecoveryKey(tooShort);
      const longRes = keyHierarchyEngine.decodeRecoveryKey(tooLong);
      const unknownRes = keyHierarchyEngine.decodeRecoveryKey(unknownWord);
      const checksumRes = keyHierarchyEngine.decodeRecoveryKey(tamperedChecksum);

      // Assert
      for (const invalidRes of [shortRes, longRes, unknownRes]) {
        expect(invalidRes.ok).toBe(false);
        if (!invalidRes.ok) {
          expect(invalidRes.error.code).toBe('INVALID_INPUT');
        }
      }
      expect(checksumRes.ok).toBe(false);
      if (!checksumRes.ok) {
        expect(checksumRes.error.code).toBe('CRYPTO_FAILURE');
      }
    });

    it('[Falsification #11] D03-F05: rewrapMvk に誤った currentMvk を渡すと CRYPTO_FAILURE を返し途中鍵を漏洩しない', () => {
      // Arrange
      const realMvk = createKey32(0x65);
      const wrongMvk = createKey32(0x66);
      const nextMvk = createKey32(0x67);
      const initialized = keyHierarchyEngine.initializeHierarchy(
        'tenant_01',
        realMvk,
        ['case_1'],
        createDeterministicRng(5105),
      );
      expect(initialized.ok).toBe(true);
      if (!initialized.ok) {
        return;
      }

      // Act
      const rewrapped = keyHierarchyEngine.rewrapMvk(
        wrongMvk,
        nextMvk,
        initialized.value.wrapped,
        createDeterministicRng(5106),
      );

      // Assert
      expect(rewrapped.ok).toBe(false);
      if (!rewrapped.ok) {
        expect(rewrapped.error.code).toBe('CRYPTO_FAILURE');
      }
    });
  });
});
