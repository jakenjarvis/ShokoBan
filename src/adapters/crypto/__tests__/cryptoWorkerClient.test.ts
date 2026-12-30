/**
 * Phase 3 Red Tests: B-10 (CryptoWorkerClient)
 * 参照IF定義書: docs/interfaces/B10-crypto-worker-client.md
 */
import { describe, expect, it, vi } from 'vitest';
import { type AadContext, CIPHER_SUITE_VERSION, type RandomPort } from '../../../domain/contracts';
import { createCryptoWorkerClient } from '../cryptoWorkerClient';
import type { CryptoWorkerPort } from '../cryptoWorkerClient.contract';

function makeDeterministicRng(seed = 31): RandomPort {
  let state = seed >>> 0;
  return {
    getBytes(length: number): Uint8Array {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        out[i] = (state >>> 24) & 0xff;
      }
      return out;
    },
  };
}

const aad: AadContext = {
  tenantUid: 'uid_1',
  scope: 'case',
  caseId: 'case_1',
  entityType: 'case-chunk',
  entityId: 'c1',
  version: 1,
  suite: CIPHER_SUITE_VERSION,
};

describe('B-10: CryptoWorkerClient (docs/interfaces/B10-crypto-worker-client.md)', () => {
  it('[Confirmation] Worker非対応環境でもフォールバックでJSON暗号化・復号が往復一致する', async () => {
    const client = createCryptoWorkerClient({
      createWorker: () => null,
      rng: makeDeterministicRng(1),
    });
    const dek = client.generateRandomKey32();
    const enc = await client.encryptJsonAsync({ k: '日本語データ' }, dek, aad);
    expect(enc.ok).toBe(true);
    if (!enc.ok) return;
    const dec = await client.decryptJsonAsync<{ k: string }>(enc.value, dek, aad);
    expect(dec.ok).toBe(true);
    if (!dec.ok) return;
    expect(dec.value.k).toBe('日本語データ');
  });

  it('[Falsification #6] Worker onerror発火および無応答タイムアウト時にハングせずterminateしてフォールバック完走する', async () => {
    const hangingWorker: CryptoWorkerPort = {
      onmessage: null,
      onerror: null,
      postMessage() {
        // 無応答
      },
      terminate: vi.fn(),
    };
    const client = createCryptoWorkerClient({
      createWorker: () => hangingWorker,
      rng: makeDeterministicRng(2),
      timeoutMs: 20,
    });
    const digest = await client.computeDualHashAsync(new Uint8Array([4, 5, 6]));
    expect(digest.ok).toBe(true);
    expect(hangingWorker.terminate).toHaveBeenCalled();
  });
});
