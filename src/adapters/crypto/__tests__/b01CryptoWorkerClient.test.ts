/**
 * Phase 4 (Red) テスト: B-01 CryptoWorkerClient
 * SSOT: docs/interfaces/B01-crypto-worker-client.md
 * テスト設計: docs/test-designs/batch1-crypto-config-security.md (B01-C01..C03, B01-F01..F05)
 */
import { describe, expect, it, vi } from 'vitest';
import type { AadContext, CascadeEnvelope, CsprngPort } from '../../../domain/common/contracts';
import type { Argon2Params } from '../../../domain/config/vaultConfigPolicy.contract';
import { createB01CryptoWorkerClient } from '../b01CryptoWorkerClient';
import type {
  B01CryptoWorkerRequest,
  B01CryptoWorkerResponse,
  CryptoProgressEvent,
  CryptoWorkerPort,
} from '../cryptoWorkerClient.contract';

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

const VALID_SALT = new Uint8Array(16).fill(0x5a);
const VALID_KEY = new Uint8Array(32).fill(0x3c);
const VALID_ARGON2: Argon2Params = {
  memoryKiB: 32768,
  iterations: 3,
  parallelism: 1,
};
const SAMPLE_AAD: AadContext = {
  tenantUid: 'tenant_owner_01',
  scope: 'case',
  caseId: 'case_2026_001',
  recordType: 'evidence-chunk',
  recordId: 'E-001',
  keyVersion: 1,
};

const NIST_ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const NIST_ABC_SHA512 =
  'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f';

describe('B-01: CryptoWorkerClient', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B01-C01: deriveMvkAsync は有効なパスフレーズ・16B Salt・安全 Argon2Params で 32B MVK と進捗イベントを返す', async () => {
      // Arrange
      const progressEvents: CryptoProgressEvent[] = [];
      const mockWorker: CryptoWorkerPort = {
        onmessage: null,
        onerror: null,
        postMessage(message: unknown) {
          const req = message as B01CryptoWorkerRequest;
          const progressPayload: B01CryptoWorkerResponse = {
            id: req.id,
            kind: 'progress',
            progress: { phase: 'argon2-kdf', percent: 50 },
          };
          const donePayload: B01CryptoWorkerResponse = {
            id: req.id,
            kind: 'result',
            result: { ok: true, value: new Uint8Array(32).fill(0x99) },
          };
          queueMicrotask(() => {
            this.onmessage?.({ data: progressPayload } as MessageEvent);
            this.onmessage?.({ data: donePayload } as MessageEvent);
          });
        },
        terminate: vi.fn(),
      };
      const client = createB01CryptoWorkerClient({
        createWorker: () => mockWorker,
        rng: createDeterministicRng(7001),
      });

      // Act
      const derived = await client.deriveMvkAsync(
        'StrongPassphrase!2026',
        VALID_SALT,
        VALID_ARGON2,
        (ev: CryptoProgressEvent) => progressEvents.push(ev),
      );

      // Assert
      expect(derived.ok).toBe(true);
      if (derived.ok) {
        expect(derived.value.length).toBe(32);
      }
      expect(progressEvents.length).toBeGreaterThanOrEqual(1);
      expect(progressEvents.some((ev) => ev.phase === 'argon2-kdf')).toBe(true);
    });

    it('[Confirmation] B01-C02: Worker 非対応環境のフォールバックで encryptBytesAsync / decryptBytesAsync が完全往復する', async () => {
      // Arrange
      const client = createB01CryptoWorkerClient({
        createWorker: () => null,
        rng: createDeterministicRng(7002),
      });
      const plaintext = new TextEncoder().encode('Worker 非対応環境での安全な二重暗号化テスト');

      // Act
      const encrypted = await client.encryptBytesAsync(plaintext, VALID_KEY, SAMPLE_AAD, 256);

      // Assert
      expect(encrypted.ok).toBe(true);
      if (!encrypted.ok) {
        return;
      }
      const decrypted = await client.decryptBytesAsync(encrypted.value, VALID_KEY, SAMPLE_AAD);
      expect(decrypted.ok).toBe(true);
      if (decrypted.ok) {
        expect(decrypted.value).toEqual(plaintext);
      }
    });

    it('[Confirmation] B01-C03: computeDualHashAsync が NIST 互換二重ハッシュを返し terminateWorker が Worker.terminate を呼ぶ', async () => {
      // Arrange
      const terminateSpy = vi.fn();
      const mockWorker: CryptoWorkerPort = {
        onmessage: null,
        onerror: null,
        postMessage(message: unknown) {
          const req = message as B01CryptoWorkerRequest;
          const donePayload: B01CryptoWorkerResponse = {
            id: req.id,
            kind: 'result',
            result: {
              ok: true,
              value: { sha256: NIST_ABC_SHA256, sha512: NIST_ABC_SHA512 },
            },
          };
          queueMicrotask(() => {
            this.onmessage?.({ data: donePayload } as MessageEvent);
          });
        },
        terminate: terminateSpy,
      };
      const client = createB01CryptoWorkerClient({
        createWorker: () => mockWorker,
        rng: createDeterministicRng(7003),
      });

      // Act
      const hashResult = await client.computeDualHashAsync(new TextEncoder().encode('abc'));
      client.terminateWorker();

      // Assert
      expect(hashResult.ok).toBe(true);
      if (hashResult.ok) {
        expect(hashResult.value.sha256).toBe(NIST_ABC_SHA256);
        expect(hashResult.value.sha512).toBe(NIST_ABC_SHA512);
      }
      expect(terminateSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('[Falsification] 破壊的テスト・タイムアウト・障害・並行実行・秘密非露出', () => {
    it('[Falsification #1/#2] B01-F01: 空パスフレーズ・15B Salt・不正鍵長・安全下限未満 Argon2Params は Worker 送信前に INVALID_INPUT を返す', async () => {
      // Arrange
      const postMessageSpy = vi.fn();
      const mockWorker: CryptoWorkerPort = {
        onmessage: null,
        onerror: null,
        postMessage: postMessageSpy,
        terminate: vi.fn(),
      };
      const client = createB01CryptoWorkerClient({
        createWorker: () => mockWorker,
        rng: createDeterministicRng(7101),
      });

      // Act
      const emptyPass = await client.deriveMvkAsync('', VALID_SALT, VALID_ARGON2);
      const shortSalt = await client.deriveMvkAsync('valid-pass', new Uint8Array(15), VALID_ARGON2);
      const weakArgon = await client.deriveMvkAsync('valid-pass', VALID_SALT, {
        memoryKiB: 16384,
        iterations: 3,
        parallelism: 1,
      });
      const badKeyEnc = await client.encryptBytesAsync(
        new Uint8Array([1, 2, 3]),
        new Uint8Array(16),
        SAMPLE_AAD,
      );

      // Assert
      for (const result of [emptyPass, shortSalt, weakArgon, badKeyEnc]) {
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      }
      expect(postMessageSpy).not.toHaveBeenCalled();
    });

    it('[Falsification #6] B01-F02: Worker が timeoutMs 内に無応答の場合 terminate() して TIMEOUT を返す', async () => {
      // Arrange
      const terminateSpy = vi.fn();
      const hangingWorker: CryptoWorkerPort = {
        onmessage: null,
        onerror: null,
        postMessage() {
          // 意図的に無応答
        },
        terminate: terminateSpy,
      };
      const client = createB01CryptoWorkerClient({
        createWorker: () => hangingWorker,
        rng: createDeterministicRng(7102),
        defaultTimeoutMs: 25,
      });

      // Act
      const result = await client.deriveMvkAsync(
        'StrongPassphrase!2026',
        VALID_SALT,
        VALID_ARGON2,
        undefined,
        20,
      );

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('TIMEOUT');
      }
      expect(terminateSpy).toHaveBeenCalled();
    });

    it('[Falsification #8] B01-F03: Worker onerror 発火時は例外送出せず EXTERNAL_IO_ERROR を返す', async () => {
      // Arrange
      const terminateSpy = vi.fn();
      const failingWorker: CryptoWorkerPort = {
        onmessage: null,
        onerror: null,
        postMessage() {
          queueMicrotask(() => {
            this.onerror?.({ message: 'Simulated worker crash' } as ErrorEvent);
          });
        },
        terminate: terminateSpy,
      };
      const client = createB01CryptoWorkerClient({
        createWorker: () => failingWorker,
        rng: createDeterministicRng(7103),
      });

      // Act
      const result = await client.computeDualHashAsync(new Uint8Array([1, 2, 3]));

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('EXTERNAL_IO_ERROR');
      }
      expect(terminateSpy).toHaveBeenCalled();
    });

    it('[Falsification #5] B01-F04: 2 件の並行リクエストが逆順で応答されても ID 交差せず正しい結果が返る', async () => {
      // Arrange
      const queued: B01CryptoWorkerRequest[] = [];
      const mockWorker: CryptoWorkerPort = {
        onmessage: null,
        onerror: null,
        postMessage(message: unknown) {
          const req = message as B01CryptoWorkerRequest;
          queued.push(req);
          if (queued.length === 2) {
            const [first, second] = queued;
            queueMicrotask(() => {
              // 2件目を先に応答し、1件目を後に応答する
              this.onmessage?.({
                data: {
                  id: second.id,
                  kind: 'result',
                  result: {
                    ok: true,
                    value: { sha256: '2'.repeat(64), sha512: '2'.repeat(128) },
                  },
                } satisfies B01CryptoWorkerResponse,
              } as MessageEvent);
              this.onmessage?.({
                data: {
                  id: first.id,
                  kind: 'result',
                  result: {
                    ok: true,
                    value: { sha256: '1'.repeat(64), sha512: '1'.repeat(128) },
                  },
                } satisfies B01CryptoWorkerResponse,
              } as MessageEvent);
            });
          }
        },
        terminate: vi.fn(),
      };
      const client = createB01CryptoWorkerClient({
        createWorker: () => mockWorker,
        rng: createDeterministicRng(7104),
      });

      // Act
      const [firstRes, secondRes] = await Promise.all([
        client.computeDualHashAsync(new Uint8Array([1])),
        client.computeDualHashAsync(new Uint8Array([2])),
      ]);

      // Assert
      expect(firstRes.ok).toBe(true);
      expect(secondRes.ok).toBe(true);
      if (firstRes.ok && secondRes.ok) {
        expect(firstRes.value.sha256).toBe('1'.repeat(64));
        expect(secondRes.value.sha256).toBe('2'.repeat(64));
      }
    });

    it('[Falsification #11] B01-F05: 改ざんエンベロープおよび誤 AAD での復号は CRYPTO_FAILURE を返しエラー文に平文や鍵を含まない', async () => {
      // Arrange
      const client = createB01CryptoWorkerClient({
        createWorker: () => null,
        rng: createDeterministicRng(7105),
      });
      const secretMarker = 'TOP_SECRET_EVIDENCE_PLAINTEXT_999';
      const encrypted = await client.encryptBytesAsync(
        new TextEncoder().encode(secretMarker),
        VALID_KEY,
        SAMPLE_AAD,
      );
      expect(encrypted.ok).toBe(true);
      if (!encrypted.ok) {
        return;
      }
      const tampered: CascadeEnvelope = {
        ...encrypted.value,
        ciphertextBase64: `${encrypted.value.ciphertextBase64.slice(0, -4)}AAAA`,
      };

      // Act
      const wrongAadRes = await client.decryptBytesAsync(encrypted.value, VALID_KEY, {
        ...SAMPLE_AAD,
        caseId: 'case_other_999',
      });
      const tamperedRes = await client.decryptBytesAsync(tampered, VALID_KEY, SAMPLE_AAD);

      // Assert
      for (const failure of [wrongAadRes, tamperedRes]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('CRYPTO_FAILURE');
          expect(failure.error.message).not.toContain(secretMarker);
        }
      }
    });
  });
});
