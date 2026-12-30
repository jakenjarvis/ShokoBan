/**
 * Phase 4 (Red) テスト: B-04 DropboxClient
 * SSOT: docs/interfaces/B04-dropbox-client.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-04)
 */
import { describe, expect, it, vi } from 'vitest';
import { createB04DropboxClient } from '../b04DropboxClient';
import type { HttpFetchPort } from '../googleDriveClient.contract';

const VALID_VERIFIER = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';

describe('B-04: DropboxClient', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B04-C01: buildPkceAuthorizeUrl (S256)・exchangePkceCode・getSpaceUsage・upload (rev付)・download・list・delete を実行する', async () => {
      // Arrange
      let capturedApiArgHeader: string | null = null;
      const mockFetch: HttpFetchPort = async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        if (url.includes('/oauth2/token')) {
          return new Response(JSON.stringify({ access_token: 'dbx_tok_1', expires_in: 14400 }), {
            status: 200,
          });
        }
        if (url.includes('/users/get_space_usage')) {
          return new Response(JSON.stringify({ used: 200, allocation: { allocated: 1000 } }), {
            status: 200,
          });
        }
        if (url.includes('/files/upload')) {
          capturedApiArgHeader = headers.get('Dropbox-API-Arg');
          return new Response(
            JSON.stringify({
              path_lower: '/証拠_chunk.enc',
              rev: 'rev_002',
              size: 3,
              server_modified: '2026-04-01T00:00:00Z',
            }),
            { status: 200 },
          );
        }
        if (url.includes('/files/download')) {
          return new Response(new Uint8Array([7, 8, 9]), {
            status: 200,
            headers: {
              'dropbox-api-result': JSON.stringify({
                path_lower: '/vault.enc',
                rev: 'rev_002',
                size: 3,
                server_modified: '2026-04-01T00:00:00Z',
              }),
            },
          });
        }
        if (url.includes('/files/list_folder')) {
          return new Response(
            JSON.stringify({
              entries: [
                {
                  '.tag': 'file',
                  path_lower: '/vault.enc',
                  rev: 'rev_002',
                  size: 3,
                  server_modified: '2026-04-01T00:00:00Z',
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ metadata: { path_lower: '/vault.enc' } }), {
          status: 200,
        });
      };
      const client = createB04DropboxClient({ fetchFn: mockFetch });

      // Act
      const authUrlRes = await client.buildPkceAuthorizeUrl({
        clientId: 'dbx_app_id',
        redirectUri: 'https://shokoban.example.com/callback',
        codeVerifier: VALID_VERIFIER,
        state: 'csrf_state_1234',
      });
      const tokenRes = await client.exchangePkceCode({
        clientId: 'dbx_app_id',
        redirectUri: 'https://shokoban.example.com/callback',
        code: 'auth_code_xyz',
        codeVerifier: VALID_VERIFIER,
      });
      const usageRes = await client.getSpaceUsage('dbx_tok_1');
      const uploadRes = await client.uploadEncryptedFile({
        accessToken: 'dbx_tok_1',
        appFolderPath: '/証拠_chunk.enc',
        encryptedBytes: new Uint8Array([7, 8, 9]),
        expectedRev: 'rev_001',
      });
      const downloadRes = await client.downloadEncryptedFile('dbx_tok_1', '/vault.enc');
      const listRes = await client.listFolderFiles('dbx_tok_1');
      const delRes = await client.deleteFile('dbx_tok_1', '/vault.enc');

      // Assert
      expect(
        authUrlRes.ok &&
          tokenRes.ok &&
          usageRes.ok &&
          uploadRes.ok &&
          downloadRes.ok &&
          listRes.ok &&
          delRes.ok,
      ).toBe(true);
      if (authUrlRes.ok && tokenRes.ok && usageRes.ok && uploadRes.ok && downloadRes.ok) {
        expect(authUrlRes.value).toContain('code_challenge_method=S256');
        expect(tokenRes.value.accessToken).toBe('dbx_tok_1');
        expect(usageRes.value.remainingBytes).toBe(800);
        expect(uploadRes.value.rev).toBe('rev_002');
        expect(Array.from(downloadRes.value.bytes)).toEqual([7, 8, 9]);
      }
      // 非ASCII文字は \uXXXX エスケープされること
      expect(capturedApiArgHeader).toContain('\\u');
      expect(capturedApiArgHeader).toContain('rev_001');
    });
  });

  describe('[Falsification] 破壊的テスト・PKCE検証・パストラバーサル・rev競合/401', () => {
    it('[Falsification #2/#11] B04-F01: 短codeVerifier・非HTTPS redirectUri・先頭/欠落・..パストラバーサルは通信前に INVALID_INPUT を返す', async () => {
      // Arrange
      const fetchSpy = vi.fn<HttpFetchPort>();
      const client = createB04DropboxClient({ fetchFn: fetchSpy });

      // Act
      const shortVerifier = await client.buildPkceAuthorizeUrl({
        clientId: 'id',
        redirectUri: 'https://shokoban.example.com/cb',
        codeVerifier: 'too-short',
        state: 'state_1',
      });
      const httpRedirect = await client.buildPkceAuthorizeUrl({
        clientId: 'id',
        redirectUri: 'http://evil.example.com/cb',
        codeVerifier: VALID_VERIFIER,
        state: 'state_1',
      });
      const noLeadingSlash = await client.uploadEncryptedFile({
        accessToken: 'tok',
        appFolderPath: 'relative/path.enc',
        encryptedBytes: new Uint8Array([1]),
      });
      const traversal = await client.downloadEncryptedFile('tok', '/../secret.enc');

      // Assert
      for (const failure of [shortVerifier, httpRedirect, noLeadingSlash, traversal]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('[Falsification #10] B04-F02: HTTP 409 conflict と HTTP 401 はそれぞれ CONFLICT・AUTHENTICATION_FAILED を返す', async () => {
      // Arrange
      const conflictClient = createB04DropboxClient({
        fetchFn: async () =>
          new Response(JSON.stringify({ error_summary: 'path/conflict/file/' }), { status: 409 }),
      });
      const authFailClient = createB04DropboxClient({
        fetchFn: async () => new Response('unauthorized', { status: 401 }),
      });

      // Act
      const conflictRes = await conflictClient.uploadEncryptedFile({
        accessToken: 'tok',
        appFolderPath: '/vault.enc',
        encryptedBytes: new Uint8Array([1]),
        expectedRev: 'rev_old',
      });
      const authRes = await authFailClient.getSpaceUsage('tok');

      // Assert
      expect(conflictRes.ok).toBe(false);
      if (!conflictRes.ok) expect(conflictRes.error.code).toBe('CONFLICT');

      expect(authRes.ok).toBe(false);
      if (!authRes.ok) expect(authRes.error.code).toBe('AUTHENTICATION_FAILED');
    });
  });
});
