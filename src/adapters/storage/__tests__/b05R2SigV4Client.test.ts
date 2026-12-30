/**
 * Phase 4 (Red) テスト: B-05 R2SigV4Client
 * SSOT: docs/interfaces/B05-r2-sigv4-client.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-05)
 */
import { describe, expect, it, vi } from 'vitest';
import { createB05R2SigV4Client } from '../b05R2SigV4Client';
import type { HttpFetchPort } from '../googleDriveClient.contract';
import type { R2ConnectionConfig } from '../r2SigV4Client.contract';

const VALID_CONFIG: R2ConnectionConfig = {
  endpointUrl: 'https://account123.r2.cloudflarestorage.com',
  bucketName: 'shokoban-vault',
  region: 'auto',
  accessKeyId: 'AKIA_TEST_KEY',
  secretAccessKey: 'SUPER_SECRET_R2_KEY_DO_NOT_LEAK',
};

describe('B-05: R2SigV4Client', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B05-C01: putEncryptedObject (AWS4-HMAC-SHA256決定論署名)・get・delete・checkCorsReachability を実行する', async () => {
      // Arrange
      const capturedAuthHeaders: string[] = [];
      const mockFetch: HttpFetchPort = async (_input, init) => {
        const headers = new Headers(init?.headers);
        const auth = headers.get('Authorization');
        if (auth) capturedAuthHeaders.push(auth);
        if (init?.method === 'PUT') {
          return new Response(null, { status: 200, headers: { etag: '"etag_r2_1"' } });
        }
        if (init?.method === 'GET') {
          return new Response(new Uint8Array([5, 6, 7]), {
            status: 200,
            headers: { etag: '"etag_r2_1"' },
          });
        }
        if (init?.method === 'DELETE') {
          return new Response(null, { status: 204 });
        }
        return new Response(null, { status: 200 });
      };
      const client = createB05R2SigV4Client({ fetchFn: mockFetch });
      const signingDateIso = '2026-04-01T12:00:00.000Z';

      // Act
      const put1 = await client.putEncryptedObject({
        config: VALID_CONFIG,
        objectKey: 'vault/case_001.enc',
        encryptedBytes: new Uint8Array([5, 6, 7]),
        signingDateIso,
      });
      const put2 = await client.putEncryptedObject({
        config: VALID_CONFIG,
        objectKey: 'vault/case_001.enc',
        encryptedBytes: new Uint8Array([5, 6, 7]),
        signingDateIso,
      });
      const getRes = await client.getEncryptedObject(
        VALID_CONFIG,
        'vault/case_001.enc',
        signingDateIso,
      );
      const delRes = await client.deleteObject(VALID_CONFIG, 'vault/case_001.enc', signingDateIso);
      const corsRes = await client.checkCorsReachability(VALID_CONFIG, signingDateIso);

      // Assert
      expect(put1.ok && put2.ok && getRes.ok && delRes.ok && corsRes.ok).toBe(true);
      expect(capturedAuthHeaders[0]).toContain('AWS4-HMAC-SHA256');
      expect(capturedAuthHeaders[0]).toBe(capturedAuthHeaders[1]);
      if (getRes.ok && corsRes.ok) {
        expect(Array.from(getRes.value.bytes)).toEqual([5, 6, 7]);
        expect(corsRes.value.reachable).toBe(true);
      }
    });

    it('[Confirmation] B05-C02: listObjects は非空/空 prefix の RFC 3986 SigV4 クエリ署名・XMLエンティティ復元・ETagクォート除去・objectKey昇順ソートを実行する', async () => {
      // Arrange
      const capturedUrls: string[] = [];
      const capturedAuthHeaders: string[] = [];
      const xmlBody = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<ListBucketResult>',
        '  <Contents>',
        '    <Key>vault/case 1~a/b&amp;c.enc</Key>',
        '    <ETag>&quot;etag-b&quot;</ETag>',
        '    <Size>2048</Size>',
        '    <LastModified>2026-04-02T01:00:00.000Z</LastModified>',
        '  </Contents>',
        '  <Contents>',
        '    <Key>vault/case 1~a/a&lt;1&gt;.enc</Key>',
        '    <ETag>"etag-a"</ETag>',
        '    <Size>1024</Size>',
        '    <LastModified>2026-04-01T00:00:00.000Z</LastModified>',
        '  </Contents>',
        '</ListBucketResult>',
      ].join('\n');
      const mockFetch: HttpFetchPort = async (input, init) => {
        capturedUrls.push(String(input));
        const auth = new Headers(init?.headers).get('Authorization');
        if (auth) capturedAuthHeaders.push(auth);
        return new Response(xmlBody, { status: 200 });
      };
      const client = createB05R2SigV4Client({ fetchFn: mockFetch });
      const signingDateIso = '2026-04-02T12:00:00.000Z';

      // Act
      const res1 = await client.listObjects(VALID_CONFIG, 'vault/case 1~a/', signingDateIso);
      const res2 = await client.listObjects(VALID_CONFIG, 'vault/case 1~a/', signingDateIso);
      const resEmptyPrefix = await client.listObjects(VALID_CONFIG, '', signingDateIso);

      // Assert
      expect(res1.ok && res2.ok && resEmptyPrefix.ok).toBe(true);
      expect(capturedUrls[0]).toBe(
        'https://account123.r2.cloudflarestorage.com/shokoban-vault?list-type=2&prefix=vault%2Fcase%201~a%2F',
      );
      expect(capturedUrls[2]).toBe(
        'https://account123.r2.cloudflarestorage.com/shokoban-vault?list-type=2',
      );
      expect(capturedAuthHeaders[0]).toContain('AWS4-HMAC-SHA256');
      expect(capturedAuthHeaders[0]).toBe(capturedAuthHeaders[1]);
      if (res1.ok) {
        expect(res1.value).toEqual([
          {
            objectKey: 'vault/case 1~a/a<1>.enc',
            etag: 'etag-a',
            sizeBytes: 1024,
            lastModifiedIso: '2026-04-01T00:00:00.000Z',
          },
          {
            objectKey: 'vault/case 1~a/b&c.enc',
            etag: 'etag-b',
            sizeBytes: 2048,
            lastModifiedIso: '2026-04-02T01:00:00.000Z',
          },
        ]);
        const totalSize = res1.value.reduce((acc, item) => acc + item.sizeBytes, 0);
        expect(totalSize).toBe(3072);
      }
    });

    it('[Confirmation] B05-C03: listObjects は Contents 0件の有効 ListBucketResult XML で空配列を返す', async () => {
      // Arrange
      const client = createB05R2SigV4Client({
        fetchFn: async () =>
          new Response('<ListBucketResult><Name>shokoban-vault</Name></ListBucketResult>', {
            status: 200,
          }),
      });

      // Act
      const res = await client.listObjects(VALID_CONFIG, 'vault/', '2026-04-02T12:00:00.000Z');

      // Assert
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value).toEqual([]);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・非HTTPS・トラバーサル・403/412・秘密鍵非露出', () => {
    it('[Falsification #1/#11] B05-F01: 非HTTPS endpoint・空バケット・..トラバーサルは通信前に INVALID_INPUT を返す', async () => {
      // Arrange
      const fetchSpy = vi.fn<HttpFetchPort>();
      const client = createB05R2SigV4Client({ fetchFn: fetchSpy });

      // Act
      const httpEndpoint = await client.putEncryptedObject({
        config: { ...VALID_CONFIG, endpointUrl: 'http://insecure.r2.example.com' },
        objectKey: 'chunk.enc',
        encryptedBytes: new Uint8Array([1]),
        signingDateIso: '2026-04-01T12:00:00.000Z',
      });
      const emptyBucket = await client.getEncryptedObject(
        { ...VALID_CONFIG, bucketName: '  ' },
        'chunk.enc',
        '2026-04-01T12:00:00.000Z',
      );
      const traversal = await client.deleteObject(
        VALID_CONFIG,
        '../etc/passwd',
        '2026-04-01T12:00:00.000Z',
      );

      // Assert
      for (const failure of [httpEndpoint, emptyBucket, traversal]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('[Falsification #10/#11] B05-F02: HTTP 403/412・CORS失敗を型安全エラーへ変換し secretAccessKey を絶対露出しない', async () => {
      // Arrange
      const authFailClient = createB05R2SigV4Client({
        fetchFn: async () => new Response('SignatureDoesNotMatch', { status: 403 }),
      });
      const conflictClient = createB05R2SigV4Client({
        fetchFn: async () => new Response('PreconditionFailed', { status: 412 }),
      });
      const corsFailClient = createB05R2SigV4Client({
        fetchFn: async () => {
          throw new TypeError(`Failed to fetch with ${VALID_CONFIG.secretAccessKey}`);
        },
      });

      // Act
      const authRes = await authFailClient.getEncryptedObject(
        VALID_CONFIG,
        'chunk.enc',
        '2026-04-01T12:00:00.000Z',
      );
      const conflictRes = await conflictClient.putEncryptedObject({
        config: VALID_CONFIG,
        objectKey: 'chunk.enc',
        encryptedBytes: new Uint8Array([1]),
        expectedEtag: '"old"',
        signingDateIso: '2026-04-01T12:00:00.000Z',
      });
      const corsRes = await corsFailClient.checkCorsReachability(
        VALID_CONFIG,
        '2026-04-01T12:00:00.000Z',
      );

      // Assert
      expect(authRes.ok).toBe(false);
      if (!authRes.ok) {
        expect(authRes.error.code).toBe('AUTHENTICATION_FAILED');
        expect(authRes.error.message).not.toContain(VALID_CONFIG.secretAccessKey);
      }

      expect(conflictRes.ok).toBe(false);
      if (!conflictRes.ok) expect(conflictRes.error.code).toBe('CONFLICT');

      expect(corsRes.ok).toBe(false);
      if (!corsRes.ok) {
        expect(corsRes.error.code).toBe('EXTERNAL_IO_ERROR');
        expect(corsRes.error.message).not.toContain(VALID_CONFIG.secretAccessKey);
      }
    });

    it('[Falsification #1/#8/#11] B05-F03: listObjects は非HTTPS・空バケット・..トラバーサル・不正日時を通信前 INVALID_INPUT で拒否し、403で秘密鍵非露出 AUTHENTICATION_FAILED を返す', async () => {
      // Arrange
      const fetchSpy = vi.fn<HttpFetchPort>();
      const client = createB05R2SigV4Client({ fetchFn: fetchSpy });

      // Act
      const badHttps = await client.listObjects(
        { ...VALID_CONFIG, endpointUrl: 'http://insecure.r2.example.com' },
        '',
        '2026-04-02T12:00:00.000Z',
      );
      const badBucket = await client.listObjects(
        { ...VALID_CONFIG, bucketName: '  ' },
        '',
        '2026-04-02T12:00:00.000Z',
      );
      const badPrefix = await client.listObjects(
        VALID_CONFIG,
        '../secret',
        '2026-04-02T12:00:00.000Z',
      );
      const badDate = await client.listObjects(VALID_CONFIG, 'vault/', 'not-a-date');

      // Assert
      for (const failure of [badHttps, badBucket, badPrefix, badDate]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
      expect(fetchSpy).not.toHaveBeenCalled();

      const authClient = createB05R2SigV4Client({
        fetchFn: async () =>
          new Response(`AccessDenied ${VALID_CONFIG.secretAccessKey}`, { status: 403 }),
      });
      const authFail = await authClient.listObjects(VALID_CONFIG, '', '2026-04-02T12:00:00.000Z');
      expect(authFail.ok).toBe(false);
      if (!authFail.ok) {
        expect(authFail.error.code).toBe('AUTHENTICATION_FAILED');
        expect(authFail.error.message).not.toContain(VALID_CONFIG.secretAccessKey);
      }
    });

    it.each([
      {
        label: 'ListBucketResult 欠落 HTML',
        body: '<html><body>502 Bad Gateway</body></html>',
      },
      {
        label: '空 Key の Contents',
        body: '<ListBucketResult><Contents><Key></Key><Size>10</Size><ETag>"x"</ETag></Contents></ListBucketResult>',
      },
      {
        label: '非数値 Size の Contents',
        body: '<ListBucketResult><Contents><Key>a.enc</Key><Size>abc</Size><ETag>"x"</ETag></Contents></ListBucketResult>',
      },
      {
        label: '負数 Size の Contents',
        body: '<ListBucketResult><Contents><Key>a.enc</Key><Size>-5</Size><ETag>"x"</ETag></Contents></ListBucketResult>',
      },
    ])(
      '[Falsification #2/#3/#8] B05-F04: listObjects は破損 200 応答 (%s) を EXTERNAL_IO_ERROR で拒否する',
      async ({ body }) => {
        // Arrange
        const client = createB05R2SigV4Client({
          fetchFn: async () => new Response(body, { status: 200 }),
        });

        // Act
        const res = await client.listObjects(VALID_CONFIG, '', '2026-04-02T12:00:00.000Z');

        // Assert
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('EXTERNAL_IO_ERROR');
        }
      },
    );
  });
});
