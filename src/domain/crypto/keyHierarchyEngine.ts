/**
 * 実装 D-03: KeyHierarchyEngine
 * 参照IF定義書: docs/interfaces/D03-key-hierarchy-engine.md
 * 所属抽象層: pure-logic-boundary (domain-crypto)
 */
import { sha256 } from '@noble/hashes/sha2.js';
import type {
  AadContext,
  CascadeEnvelope,
  CsprngPort,
  Result,
  VaultScope,
} from '../common/contracts';
import { cascadeAeadCipher } from './cascadeAeadCipher';
import {
  type CascadeAeadCipher,
  KEY_WRAP_BLOCK_SIZE_BYTES as KEY_WRAP_BLOCK_SIZE,
} from './cascadeAeadCipher.contract';
import type {
  KeyHierarchyEngine,
  UnlockedKeyRing,
  WrappedKeySet,
} from './keyHierarchyEngine.contract';

const KEY_LENGTH_BYTES = 32;
const RECOVERY_WORD_COUNT = 24;
const BITS_PER_WORD = 11;

const VALID_KEY_ROLES = new Set(['glk', 'ck', 'sk', 'dek', 'mvk-recovery']);

// 32 prefixes × 64 suffixes = 2048 unique lowercase alphabetic recovery words (11 bits/word).
const RECOVERY_PREFIXES: readonly string[] = [
  'ak',
  'ar',
  'ba',
  'be',
  'bi',
  'bo',
  'ca',
  'ce',
  'da',
  'de',
  'di',
  'do',
  'fa',
  'fe',
  'ga',
  'ge',
  'ha',
  'he',
  'ka',
  'ke',
  'la',
  'le',
  'ma',
  'me',
  'na',
  'ne',
  'pa',
  'pe',
  'ra',
  're',
  'sa',
  'ta',
];

const RECOVERY_SUFFIXES: readonly string[] = [
  'bal',
  'ban',
  'bar',
  'bel',
  'ben',
  'ber',
  'bil',
  'bin',
  'bol',
  'bon',
  'bor',
  'cal',
  'can',
  'car',
  'cel',
  'cen',
  'dal',
  'dan',
  'dar',
  'del',
  'den',
  'der',
  'dil',
  'din',
  'dol',
  'don',
  'dor',
  'fal',
  'fan',
  'far',
  'fel',
  'fen',
  'gal',
  'gan',
  'gar',
  'gel',
  'gen',
  'ger',
  'hal',
  'han',
  'har',
  'hel',
  'hen',
  'kal',
  'kan',
  'kar',
  'kel',
  'ken',
  'lal',
  'lan',
  'lar',
  'lel',
  'len',
  'mal',
  'man',
  'mar',
  'mel',
  'men',
  'nal',
  'nan',
  'nar',
  'pal',
  'pan',
  'par',
];

const RECOVERY_WORDLIST: readonly string[] = RECOVERY_PREFIXES.flatMap((prefix) =>
  RECOVERY_SUFFIXES.map((suffix) => `${prefix}${suffix}`),
);

const RECOVERY_WORD_INDEX = new Map<string, number>(
  RECOVERY_WORDLIST.map((word, index) => [word, index]),
);

function isNonEmptyId(value: string): boolean {
  return typeof value === 'string' && value.trim().length > 0 && !value.includes('|');
}

function isKey32(bytes: Uint8Array): boolean {
  return bytes instanceof Uint8Array && bytes.length === KEY_LENGTH_BYTES;
}

export function createKeyHierarchyEngine(
  cipher: CascadeAeadCipher = cascadeAeadCipher,
): KeyHierarchyEngine {
  return {
    buildKeyWrapAad(
      tenantUid: string,
      scope: VaultScope,
      caseId: string,
      keyRole: 'glk' | 'ck' | 'sk' | 'dek' | 'mvk-recovery',
      recordId: string,
      keyVersion: number,
    ): Result<AadContext> {
      if (
        !isNonEmptyId(tenantUid) ||
        (scope !== 'global' && scope !== 'case') ||
        !isNonEmptyId(caseId) ||
        !VALID_KEY_ROLES.has(keyRole) ||
        !isNonEmptyId(recordId) ||
        !Number.isInteger(keyVersion) ||
        keyVersion < 1
      ) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '鍵ラップ用AADパラメータが不正です。' },
        };
      }

      const aad: AadContext = {
        tenantUid,
        scope,
        caseId,
        recordType: `key-wrap:${keyRole}`,
        recordId,
        keyVersion,
      };
      const canonical = cipher.canonicalizeAad(aad);
      if (!canonical.ok) {
        return canonical;
      }
      return { ok: true, value: aad };
    },

    initializeHierarchy(
      tenantUid: string,
      mvk: Uint8Array,
      initialCaseIds: readonly string[],
      rng: CsprngPort,
    ) {
      if (!isNonEmptyId(tenantUid)) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'tenantUidは空にできません。' },
        };
      }
      if (!isKey32(mvk)) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'MVKは32バイトである必要があります。' },
        };
      }

      const seenCaseIds = new Set<string>();
      for (const caseId of initialCaseIds) {
        if (!isNonEmptyId(caseId) || seenCaseIds.has(caseId)) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: '初期事案IDに空文字または重複が含まれています。',
            },
          };
        }
        seenCaseIds.add(caseId);
      }

      const keyVersion = 1;
      const generatedSecrets: Uint8Array[] = [];
      const recoveryKey = rng.randomBytes(KEY_LENGTH_BYTES);
      let committed = false;

      try {
        const glk = rng.randomBytes(KEY_LENGTH_BYTES);
        generatedSecrets.push(glk);

        const glkAad = this.buildKeyWrapAad(
          tenantUid,
          'global',
          'global',
          'glk',
          'glk',
          keyVersion,
        );
        if (!glkAad.ok) {
          return glkAad;
        }
        const wrappedGlk = cipher.encryptCascade(glk, mvk, glkAad.value, rng, {
          blockSize: KEY_WRAP_BLOCK_SIZE,
        });
        if (!wrappedGlk.ok) {
          return wrappedGlk;
        }

        const caseKeys: Record<string, Uint8Array> = {};
        const wrappedCaseKeys: Record<string, CascadeEnvelope> = {};
        for (const caseId of initialCaseIds) {
          const created = this.createWrappedCaseKey(tenantUid, caseId, mvk, keyVersion, rng);
          if (!created.ok) {
            return created;
          }
          generatedSecrets.push(created.value.caseKey);
          caseKeys[caseId] = created.value.caseKey;
          wrappedCaseKeys[caseId] = created.value.wrappedCaseKey;
        }

        const recoveryWords = this.encodeRecoveryKey(recoveryKey);
        if (!recoveryWords.ok) {
          return recoveryWords;
        }
        const recoveryAad = this.buildKeyWrapAad(
          tenantUid,
          'global',
          'global',
          'mvk-recovery',
          'mvk',
          keyVersion,
        );
        if (!recoveryAad.ok) {
          return recoveryAad;
        }
        const recoveryWrappedMvk = cipher.encryptCascade(mvk, recoveryKey, recoveryAad.value, rng, {
          blockSize: KEY_WRAP_BLOCK_SIZE,
        });
        if (!recoveryWrappedMvk.ok) {
          return recoveryWrappedMvk;
        }

        committed = true;
        return {
          ok: true,
          value: {
            keyRing: {
              mvk: new Uint8Array(mvk),
              glk,
              caseKeys,
            },
            wrapped: {
              tenantUid,
              keyVersion,
              wrappedGlk: wrappedGlk.value,
              wrappedCaseKeys,
              recoveryWrappedMvk: recoveryWrappedMvk.value,
            },
            recoveryWords: recoveryWords.value,
          },
        };
      } finally {
        cipher.zeroize(recoveryKey);
        if (!committed) {
          for (const secret of generatedSecrets) {
            cipher.zeroize(secret);
          }
        }
      }
    },

    unlockHierarchy(mvk: Uint8Array, wrapped: WrappedKeySet): Result<UnlockedKeyRing> {
      if (!isKey32(mvk)) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'MVKは32バイトである必要があります。' },
        };
      }
      if (
        !wrapped ||
        !isNonEmptyId(wrapped.tenantUid) ||
        !Number.isInteger(wrapped.keyVersion) ||
        wrapped.keyVersion < 1
      ) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'ラップ済み鍵セットのメタデータが不正です。' },
        };
      }

      const decryptedBuffers: Uint8Array[] = [];
      const zeroizeAllDecrypted = () => {
        for (const buf of decryptedBuffers) {
          cipher.zeroize(buf);
        }
      };

      const glkAad = this.buildKeyWrapAad(
        wrapped.tenantUid,
        'global',
        'global',
        'glk',
        'glk',
        wrapped.keyVersion,
      );
      if (!glkAad.ok) {
        return glkAad;
      }

      const unwrappedGlk = cipher.decryptCascade(wrapped.wrappedGlk, mvk, glkAad.value);
      if (!unwrappedGlk.ok || unwrappedGlk.value.length !== KEY_LENGTH_BYTES) {
        if (unwrappedGlk.ok) {
          cipher.zeroize(unwrappedGlk.value);
        }
        return {
          ok: false,
          error: { code: 'CRYPTO_FAILURE', message: '共通鍵(GLK)の復号に失敗しました。' },
        };
      }
      decryptedBuffers.push(unwrappedGlk.value);

      const caseKeys: Record<string, Uint8Array> = {};
      for (const [caseId, wrappedCk] of Object.entries(wrapped.wrappedCaseKeys)) {
        const ckAad = this.buildKeyWrapAad(
          wrapped.tenantUid,
          'case',
          caseId,
          'ck',
          caseId,
          wrapped.keyVersion,
        );
        if (!ckAad.ok) {
          zeroizeAllDecrypted();
          return {
            ok: false,
            error: { code: 'CRYPTO_FAILURE', message: '事案鍵AADの構築に失敗しました。' },
          };
        }

        const unwrappedCk = cipher.decryptCascade(wrappedCk, mvk, ckAad.value);
        if (!unwrappedCk.ok || unwrappedCk.value.length !== KEY_LENGTH_BYTES) {
          if (unwrappedCk.ok) {
            cipher.zeroize(unwrappedCk.value);
          }
          zeroizeAllDecrypted();
          return {
            ok: false,
            error: {
              code: 'CRYPTO_FAILURE',
              message: '事案鍵(CK)の復号に失敗したため途中鍵を消去しました。',
            },
          };
        }

        decryptedBuffers.push(unwrappedCk.value);
        caseKeys[caseId] = unwrappedCk.value;
      }

      return {
        ok: true,
        value: {
          mvk: new Uint8Array(mvk),
          glk: unwrappedGlk.value,
          caseKeys,
        },
      };
    },

    createWrappedCaseKey(
      tenantUid: string,
      caseId: string,
      mvk: Uint8Array,
      keyVersion: number,
      rng: CsprngPort,
    ) {
      if (!isNonEmptyId(tenantUid) || !isNonEmptyId(caseId)) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'tenantUidおよびcaseIdは必須です。' },
        };
      }
      if (!isKey32(mvk)) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'MVKは32バイトである必要があります。' },
        };
      }
      if (!Number.isInteger(keyVersion) || keyVersion < 1) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'keyVersionは1以上の整数である必要があります。',
          },
        };
      }

      const ckAad = this.buildKeyWrapAad(tenantUid, 'case', caseId, 'ck', caseId, keyVersion);
      if (!ckAad.ok) {
        return ckAad;
      }

      const caseKey = rng.randomBytes(KEY_LENGTH_BYTES);
      const wrapped = cipher.encryptCascade(caseKey, mvk, ckAad.value, rng, {
        blockSize: KEY_WRAP_BLOCK_SIZE,
      });
      if (!wrapped.ok) {
        cipher.zeroize(caseKey);
        return wrapped;
      }

      return {
        ok: true,
        value: {
          caseKey,
          wrappedCaseKey: wrapped.value,
        },
      };
    },

    rewrapMvk(
      currentMvk: Uint8Array,
      newMvk: Uint8Array,
      wrapped: WrappedKeySet,
      rng: CsprngPort,
    ): Result<WrappedKeySet> {
      if (!isKey32(currentMvk) || !isKey32(newMvk)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '新旧MVKはいずれも32バイトである必要があります。',
          },
        };
      }

      const unlocked = this.unlockHierarchy(currentMvk, wrapped);
      if (!unlocked.ok) {
        return unlocked;
      }

      try {
        const nextVersion = wrapped.keyVersion + 1;
        const glkAad = this.buildKeyWrapAad(
          wrapped.tenantUid,
          'global',
          'global',
          'glk',
          'glk',
          nextVersion,
        );
        if (!glkAad.ok) {
          return glkAad;
        }
        const nextWrappedGlk = cipher.encryptCascade(
          unlocked.value.glk,
          newMvk,
          glkAad.value,
          rng,
          {
            blockSize: KEY_WRAP_BLOCK_SIZE,
          },
        );
        if (!nextWrappedGlk.ok) {
          return nextWrappedGlk;
        }

        const nextWrappedCaseKeys: Record<string, CascadeEnvelope> = {};
        for (const [caseId, caseKey] of Object.entries(unlocked.value.caseKeys)) {
          const ckAad = this.buildKeyWrapAad(
            wrapped.tenantUid,
            'case',
            caseId,
            'ck',
            caseId,
            nextVersion,
          );
          if (!ckAad.ok) {
            return ckAad;
          }
          const wrappedCk = cipher.encryptCascade(caseKey, newMvk, ckAad.value, rng, {
            blockSize: KEY_WRAP_BLOCK_SIZE,
          });
          if (!wrappedCk.ok) {
            return wrappedCk;
          }
          nextWrappedCaseKeys[caseId] = wrappedCk.value;
        }

        return {
          ok: true,
          value: {
            tenantUid: wrapped.tenantUid,
            keyVersion: nextVersion,
            wrappedGlk: nextWrappedGlk.value,
            wrappedCaseKeys: nextWrappedCaseKeys,
          },
        };
      } finally {
        this.zeroizeKeyRing(unlocked.value);
      }
    },

    encodeRecoveryKey(keyBytes: Uint8Array): Result<readonly string[]> {
      if (!isKey32(keyBytes)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'リカバリーキー元鍵は32バイトである必要があります。',
          },
        };
      }

      const checksumByte = sha256(keyBytes)[0];
      const combined = new Uint8Array(KEY_LENGTH_BYTES + 1);
      combined.set(keyBytes, 0);
      combined[KEY_LENGTH_BYTES] = checksumByte;

      const words: string[] = [];
      let bitBuffer = 0;
      let bitCount = 0;
      for (let i = 0; i < combined.length; i++) {
        bitBuffer = (bitBuffer << 8) | combined[i];
        bitCount += 8;
        while (bitCount >= BITS_PER_WORD) {
          const wordIndex = (bitBuffer >>> (bitCount - BITS_PER_WORD)) & 0x7ff;
          words.push(RECOVERY_WORDLIST[wordIndex]);
          bitCount -= BITS_PER_WORD;
        }
      }

      cipher.zeroize(combined);
      return { ok: true, value: words };
    },

    decodeRecoveryKey(wordsOrText: string | readonly string[]): Result<Uint8Array> {
      const normalizedWords =
        typeof wordsOrText === 'string'
          ? wordsOrText
              .trim()
              .split(/\s+/)
              .filter((w) => w.length > 0)
              .map((w) => w.toLowerCase())
          : Array.isArray(wordsOrText)
            ? wordsOrText.map((w) => (typeof w === 'string' ? w.trim().toLowerCase() : ''))
            : null;

      if (!normalizedWords || normalizedWords.length !== RECOVERY_WORD_COUNT) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'リカバリーキーは24語である必要があります。',
          },
        };
      }

      const indices: number[] = [];
      for (const word of normalizedWords) {
        const index = RECOVERY_WORD_INDEX.get(word);
        if (index === undefined) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: 'リカバリーキーに未登録の単語が含まれています。',
            },
          };
        }
        indices.push(index);
      }

      const decoded = new Uint8Array(KEY_LENGTH_BYTES + 1);
      let bitBuffer = 0;
      let bitCount = 0;
      let byteOffset = 0;
      for (const index of indices) {
        bitBuffer = (bitBuffer << BITS_PER_WORD) | index;
        bitCount += BITS_PER_WORD;
        while (bitCount >= 8) {
          decoded[byteOffset] = (bitBuffer >>> (bitCount - 8)) & 0xff;
          byteOffset += 1;
          bitCount -= 8;
        }
      }

      const entropy = decoded.slice(0, KEY_LENGTH_BYTES);
      const expectedChecksum = decoded[KEY_LENGTH_BYTES];
      cipher.zeroize(decoded);

      const actualChecksum = sha256(entropy)[0];
      if (actualChecksum !== expectedChecksum) {
        cipher.zeroize(entropy);
        return {
          ok: false,
          error: {
            code: 'CRYPTO_FAILURE',
            message: 'リカバリーキーのチェックサムが一致しません。',
          },
        };
      }

      return { ok: true, value: entropy };
    },

    zeroizeKeyRing(keyRing: UnlockedKeyRing): void {
      cipher.zeroize(keyRing.mvk);
      cipher.zeroize(keyRing.glk);
      for (const caseKey of Object.values(keyRing.caseKeys)) {
        cipher.zeroize(caseKey);
      }
    },
  };
}

export const keyHierarchyEngine: KeyHierarchyEngine = createKeyHierarchyEngine();
