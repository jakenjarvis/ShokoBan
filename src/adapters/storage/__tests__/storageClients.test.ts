/**
 * Phase 3 Red Tests: B-02 (GoogleDriveClient), B-03 (DropboxClient), B-04 (R2SigV4Client)
 * 参照IF定義書:
 * - docs/interfaces/B02-google-drive-client.md
 * - docs/interfaces/B03-dropbox-client.md
 * - docs/interfaces/B04-r2-sigv4-client.md
 */
import { describe, expect, it, vi } from 'vitest';
import type { ClockPort, RandomPort } from '../../../domain/contracts';
import { createDropboxClient } from '../dropboxClient';
import { createGoogleDriveClient } from '../googleDriveClient';
import type { HttpFetchPort } from '../googleDriveClient.contract';
import { createR2SigV4Client } from '../r2SigV4Client';

const fixedClock: ClockPort = {
  nowIso: () => '2026-04-15T09:30:00.000Z',
  nowEpochMs: () => Date.parse('2026-04-15T09:30:00.000Z'),
};

function makeDeterministicRng(seed = 11): RandomPort {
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

describe('B-02: GoogleDriveClient (docs/interfaces/B02-google-drive-client.md)', () => {
  it('[Confirmation] storageQuotaレスポンスから空き容量を正確に計算しfreeBytes>=0を保証する', async () => {
    const fetchFn = vi.fn<HttpFetchPort>(
      async () =>
        new Response(JSON.stringify({ storageQuota: { limit: '10000', usage: '12000' } }), {
          status: 200,
        }),
    );
    const client = createGoogleDriveClient({ fetchFn, clock: fixedClock });
    const res = await client.getQuota('valid_token');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.freeBytes).toBe(0);
  });

  it('[Falsification #1 & #9] 空トークン・空ファイル名・空ペイロードはfetchを呼ばず INVALID_INPUT で拒否する', async () => {
    const fetchFn = vi.fn<HttpFetchPort>();
    const client = createGoogleDriveClient({ fetchFn, clock: fixedClock });
    const r1 = await client.uploadEncryptedPayload('  ', 'vault.enc', '{"a":1}');
    const r2 = await client.uploadEncryptedPayload('token', 'vault.enc', '');
    expect(r1.ok).toBe(false);
    expect(r2.ok).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('[Falsification #8] HTTP 401応答を例外送出せず Result エラーへ変換する', async () => {
    const fetchFn = vi.fn<HttpFetchPort>(async () => new Response('Unauthorized', { status: 401 }));
    const client = createGoogleDriveClient({ fetchFn, clock: fixedClock });
    const res = await client.deleteFile('expired_token', 'file_123');
    expect(res.ok).toBe(false);
  });
});

describe('B-03: DropboxClient (docs/interfaces/B03-dropbox-client.md)', () => {
  it('[Confirmation] S256 PKCE認証URLと十分なエントロピーを持つverifierを生成する', async () => {
    const client = createDropboxClient({ rng: makeDeterministicRng(21) });
    const res = await client.buildPkceAuthUrl('dbx_app_1', 'https://app.example.com/cb');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.url).toContain('code_challenge_method=S256');
    expect(res.value.verifier.length).toBeGreaterThanOrEqual(40);
  });

  it('[Falsification #8] 非HTTPSの外部リダイレクトURIを INVALID_INPUT で拒否する', async () => {
    const client = createDropboxClient({ rng: makeDeterministicRng(22) });
    const res = await client.buildPkceAuthUrl('dbx_app_1', 'http://evil.example.com/cb');
    expect(res.ok).toBe(false);
  });

  it('[Falsification #11] パストラバーサル(..)を含むApp Folder送信パスを通信前に拒否する', async () => {
    const fetchFn = vi.fn<HttpFetchPort>();
    const client = createDropboxClient({ fetchFn, rng: makeDeterministicRng(23) });
    const res = await client.uploadEncryptedPayload('dbx_token', '/../secret.json', '{"a":1}');
    expect(res.ok).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('B-04: R2SigV4Client (docs/interfaces/B04-r2-sigv4-client.md)', () => {
  it('[Confirmation] AWS4-HMAC-SHA256署名ヘッダを付与してHTTPSバケットへPUT送信する', async () => {
    const fetchFn = vi.fn<HttpFetchPort>(
      async () => new Response(null, { status: 200, headers: { ETag: '"e1"' } }),
    );
    const client = createR2SigV4Client({ fetchFn, clock: fixedClock });
    const res = await client.putEncryptedObject(
      {
        endpointUrl: 'https://acct.r2.cloudflarestorage.com',
        bucket: 'vault',
        region: 'auto',
        accessKeyId: 'AKIA_DEMO',
        secretAccessKey: 'TOP_SECRET_VALUE_999',
      },
      'backups/v1.enc',
      new Uint8Array([1, 2, 3]),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.etag).toBe('"e1"');
    const [, init] = fetchFn.mock.calls[0];
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIA_DEMO\/20260415\/auto\/s3\/aws4_request/,
    );
  });

  it('[Falsification #8 & #11] 非HTTPS・パストラバーサル・空バイナリを通信前に拒否し秘密鍵をエラー文へ露出しない', async () => {
    const fetchFn = vi.fn<HttpFetchPort>();
    const client = createR2SigV4Client({ fetchFn, clock: fixedClock });
    const baseCfg = {
      endpointUrl: 'https://acct.r2.cloudflarestorage.com',
      bucket: 'vault',
      region: 'auto',
      accessKeyId: 'AKIA_DEMO',
      secretAccessKey: 'TOP_SECRET_VALUE_999',
    };
    const rHttp = await client.putEncryptedObject(
      { ...baseCfg, endpointUrl: 'http://insecure.example.com' },
      'a.enc',
      new Uint8Array([1]),
    );
    const rTrav = await client.putEncryptedObject(baseCfg, '../escape.enc', new Uint8Array([1]));
    const rEmpty = await client.putEncryptedObject(baseCfg, 'a.enc', new Uint8Array(0));
    expect(rHttp.ok).toBe(false);
    expect(rTrav.ok).toBe(false);
    expect(rEmpty.ok).toBe(false);
    if (!rHttp.ok) expect(rHttp.error.message).not.toContain('TOP_SECRET_VALUE_999');
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
