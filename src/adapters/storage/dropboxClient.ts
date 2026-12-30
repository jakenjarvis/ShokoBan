/**
 * Phase 4 Green: B-03 DropboxClient
 * 参照IF定義書: docs/interfaces/B03-dropbox-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { RandomPort, Result } from '../../domain/contracts';
import type { DropboxClientContract, DropboxClientDeps } from './dropboxClient.contract';

const PKCE_VERIFIER_BYTES = 32;
const DROPBOX_AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize';
const DROPBOX_UPLOAD_URL = 'https://content.dropboxapi.com/2/files/upload';

const defaultRng: RandomPort = {
  getBytes(length: number): Uint8Array {
    const out = new Uint8Array(length);
    crypto.getRandomValues(out);
    return out;
  },
};

function base64UrlEncode(bytes: Uint8Array): string {
  let str = '';
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function isSafeRedirectUri(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'https:' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

export function createDropboxClient(deps: DropboxClientDeps = {}): DropboxClientContract {
  const fetchFn = deps.fetchFn ?? ((input, init) => fetch(input, init));
  const rng = deps.rng ?? defaultRng;

  return {
    async buildPkceAuthUrl(
      clientId: string,
      redirectUri: string,
    ): Promise<Result<{ readonly url: string; readonly verifier: string }>> {
      if (!clientId.trim() || !redirectUri.trim()) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Dropbox Client IDおよびRedirect URIを入力してください。',
          },
        };
      }
      if (!isSafeRedirectUri(redirectUri)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Redirect URIはHTTPSまたはlocalhostのみ許可されます。',
          },
        };
      }
      const verifier = base64UrlEncode(rng.getBytes(PKCE_VERIFIER_BYTES));
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      const challenge = base64UrlEncode(new Uint8Array(digest));
      const params = new URLSearchParams({
        client_id: clientId.trim(),
        response_type: 'code',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        token_access_type: 'online',
        redirect_uri: redirectUri.trim(),
      });
      return {
        ok: true,
        value: { url: `${DROPBOX_AUTHORIZE_URL}?${params.toString()}`, verifier },
      };
    },

    async uploadEncryptedPayload(
      accessToken: string,
      pathInAppFolder: string,
      encryptedJsonPayload: string,
    ): Promise<Result<{ readonly pathDisplay: string }>> {
      if (!accessToken.trim() || !pathInAppFolder.trim() || encryptedJsonPayload.length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Dropboxアクセストークン・パス・暗号化ペイロードは必須です。',
          },
        };
      }
      if (pathInAppFolder.includes('..')) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '不正なパス指定（..）は許可されません。' },
        };
      }
      try {
        const normalizedPath = pathInAppFolder.startsWith('/')
          ? pathInAppFolder
          : `/${pathInAppFolder}`;
        const res = await fetchFn(DROPBOX_UPLOAD_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/octet-stream',
            'Dropbox-API-Arg': JSON.stringify({
              path: normalizedPath,
              mode: 'overwrite',
              mute: true,
            }),
          },
          body: encryptedJsonPayload,
        });
        if (!res.ok) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: `Dropboxアップロード失敗 (${res.status})` },
          };
        }
        const json = (await res.json()) as { path_display?: string };
        return { ok: true, value: { pathDisplay: json.path_display || normalizedPath } };
      } catch {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Dropbox通信エラーが発生しました。' },
        };
      }
    },
  };
}

export const defaultDropboxClient = createDropboxClient();
