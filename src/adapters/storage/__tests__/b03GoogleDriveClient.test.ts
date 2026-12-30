/**
 * Phase 4 (Red) テスト: B-03 GoogleDriveClient
 * SSOT: docs/interfaces/B03-google-drive-client.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-03)
 */
import { describe, expect, it, vi } from 'vitest';
import { createB03GoogleDriveClient } from '../b03GoogleDriveClient';
import type { HttpFetchPort } from '../googleDriveClient.contract';

describe('B-03: GoogleDriveClient', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B03-C01: getQuota (usage>limit時0クランプ)・upload (If-Match付)・download・list・delete を正常実行する', async () => {
      // Arrange
      const capturedCalls: { url: string; init?: RequestInit }[] = [];
      const mockFetch: HttpFetchPort = async (input, init) => {
        const url = String(input);
        capturedCalls.push({ url, init });
        if (url.includes('/about')) {
          return new Response(JSON.stringify({ storageQuota: { limit: '100', usage: '150' } }), {
            status: 200,
          });
        }
        if (url.includes('/upload/drive/v3/files')) {
          return new Response(
            JSON.stringify({
              id: 'drv_file_01',
              name: 'vault_chunk.enc',
              size: '4',
              md5Checksum: 'etag_new',
              modifiedTime: '2026-04-01T00:00:00.000Z',
            }),
            { status: 200 },
          );
        }
        if (url.includes('alt=media')) {
          return new Response(new Uint8Array([10, 20, 30, 40]), {
            status: 200,
            headers: { etag: 'etag_new' },
          });
        }
        if (url.includes('/drive/v3/files/drv_file_01') && init?.method === 'DELETE') {
          return new Response(null, { status: 204 });
        }
        if (url.includes('/drive/v3/files/drv_file_01')) {
          return new Response(
            JSON.stringify({
              id: 'drv_file_01',
              name: 'vault_chunk.enc',
              size: '4',
              md5Checksum: 'etag_new',
              modifiedTime: '2026-04-01T00:00:00.000Z',
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            files: [
              {
                id: 'drv_file_01',
                name: 'vault_chunk.enc',
                size: '4',
                md5Checksum: 'etag_new',
                modifiedTime: '2026-04-01T00:00:00.000Z',
              },
            ],
          }),
          { status: 200 },
        );
      };
      const client = createB03GoogleDriveClient({ fetchFn: mockFetch });

      // Act
      const quotaRes = await client.getQuota('valid_token_abc');
      const uploadRes = await client.uploadEncryptedFile({
        accessToken: 'valid_token_abc',
        fileName: 'vault_chunk.enc',
        encryptedBytes: new Uint8Array([10, 20, 30, 40]),
        existingFileId: 'drv_file_01',
        expectedEtag: 'etag_old',
      });
      const downloadRes = await client.downloadEncryptedFile('valid_token_abc', 'drv_file_01');
      const listRes = await client.listAppFiles('valid_token_abc');
      const delRes = await client.deleteFile('valid_token_abc', 'drv_file_01');

      // Assert
      expect(quotaRes.ok && uploadRes.ok && downloadRes.ok && listRes.ok && delRes.ok).toBe(true);
      if (quotaRes.ok && uploadRes.ok && downloadRes.ok && listRes.ok) {
        expect(quotaRes.value.remainingBytes).toBe(0);
        expect(uploadRes.value.fileId).toBe('drv_file_01');
        expect(Array.from(downloadRes.value.bytes)).toEqual([10, 20, 30, 40]);
        expect(listRes.value).toHaveLength(1);
      }
      const uploadCall = capturedCalls.find((c) => c.url.includes('/upload/drive/v3/files'));
      const headers = new Headers(uploadCall?.init?.headers);
      expect(headers.get('If-Match')).toBe('etag_old');
    });

    it('[Confirmation] B03-C04: buildByoOAuthAuthorizeUrl は drive.file 固定スコープの Google OAuth 認可URLを生成する', () => {
      // Arrange
      const client = createB03GoogleDriveClient();

      // Act
      const resHttps = client.buildByoOAuthAuthorizeUrl({
        clientId: '1234567890-abc.apps.googleusercontent.com',
        redirectUri: 'https://shokoban.example.com/',
        state: 'csrf_state_token_9876543210',
      });
      const resLocalhost = client.buildByoOAuthAuthorizeUrl({
        clientId: '1234567890-abc.apps.googleusercontent.com',
        redirectUri: 'http://localhost:3000/',
        state: 'csrf_state_local_1234',
      });

      // Assert
      expect(resHttps.ok).toBe(true);
      expect(resLocalhost.ok).toBe(true);
      if (resHttps.ok) {
        const parsed = new URL(resHttps.value);
        expect(parsed.origin).toBe('https://accounts.google.com');
        expect(parsed.searchParams.get('client_id')).toBe(
          '1234567890-abc.apps.googleusercontent.com',
        );
        expect(parsed.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
        expect(parsed.searchParams.get('response_type')).toBe('token');
        expect(parsed.searchParams.get('redirect_uri')).toBe('https://shokoban.example.com/');
        expect(parsed.searchParams.get('state')).toBe('csrf_state_token_9876543210');
      }
    });
  });

  describe('[Falsification] 破壊的テスト・空入力通信前拒否・HTTPエラー変換・トークン非露出', () => {
    it('[Falsification #1] B03-F01: 空トークン・空ファイル名・空バイト列は通信前に INVALID_INPUT を返す', async () => {
      // Arrange
      const fetchSpy = vi.fn<HttpFetchPort>();
      const client = createB03GoogleDriveClient({ fetchFn: fetchSpy });

      // Act
      const emptyToken = await client.getQuota('   ');
      const emptyName = await client.uploadEncryptedFile({
        accessToken: 'tok',
        fileName: '  ',
        encryptedBytes: new Uint8Array([1]),
      });
      const emptyBytes = await client.uploadEncryptedFile({
        accessToken: 'tok',
        fileName: 'chunk.enc',
        encryptedBytes: new Uint8Array(0),
      });

      // Assert
      for (const failure of [emptyToken, emptyName, emptyBytes]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('[Falsification #1/#11] B03-F04: buildByoOAuthAuthorizeUrl は空clientId・空state・非HTTPS外部URIを INVALID_INPUT で拒否する', () => {
      // Arrange
      const client = createB03GoogleDriveClient();

      // Act
      const badCases = [
        client.buildByoOAuthAuthorizeUrl({
          clientId: '  ',
          redirectUri: 'https://shokoban.example.com/',
          state: 'state_ok',
        }),
        client.buildByoOAuthAuthorizeUrl({
          clientId: 'cid',
          redirectUri: 'https://shokoban.example.com/',
          state: '',
        }),
        client.buildByoOAuthAuthorizeUrl({
          clientId: 'cid',
          redirectUri: 'http://evil.example.com/cb',
          state: 'state_ok',
        }),
        client.buildByoOAuthAuthorizeUrl({
          clientId: 'cid',
          redirectUri: 'javascript:alert(1)',
          state: 'state_ok',
        }),
      ];

      // Assert
      for (const failure of badCases) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
    });

    it.each<[number, string]>([
      [401, 'AUTHENTICATION_FAILED'],
      [403, 'AUTHORIZATION_DENIED'],
      [404, 'NOT_FOUND'],
      [412, 'CONFLICT'],
    ])(
      '[Falsification #10/#11] B03-F02: HTTP %i は %s へ変換されアクセストークンをエラー文へ露出しない',
      async (status, expectedCode) => {
        // Arrange
        const secretToken = 'ya29.super_secret_drive_token_999';
        const mockFetch: HttpFetchPort = async () => new Response('error', { status });
        const client = createB03GoogleDriveClient({ fetchFn: mockFetch });

        // Act
        const result = await client.deleteFile(secretToken, 'drv_file_01');

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe(expectedCode);
          expect(result.error.message).not.toContain(secretToken);
        }
      },
    );
  });
});
