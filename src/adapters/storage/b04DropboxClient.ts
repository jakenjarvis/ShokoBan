/**
 * 実装 B-04: DropboxClient
 * 参照IF定義書: docs/interfaces/B04-dropbox-client.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
import { sha256 } from '@noble/hashes/sha2.js';
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import type {
  B04DropboxClientDeps,
  DropboxClient,
  DropboxPkceAuthParams,
  DropboxRemoteMeta,
} from './dropboxClient.contract';
import type { HttpFetchPort } from './googleDriveClient.contract';

const DROPBOX_AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize';
const DROPBOX_TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
const DROPBOX_API_BASE = 'https://api.dropboxapi.com/2';
const DROPBOX_CONTENT_BASE = 'https://content.dropboxapi.com/2';
const DEFAULT_TIMEOUT_MS = 15000;
const PKCE_VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function encodeDropboxApiArg(payload: unknown): string {
  return JSON.stringify(payload).replace(/[\u007f-\uffff]/g, (char) => {
    const hex = char.charCodeAt(0).toString(16).padStart(4, '0');
    return `\\u${hex}`;
  });
}

function isValidHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidAppFolderPath(path: string): boolean {
  if (typeof path !== 'string' || !path.startsWith('/') || path.length < 2) {
    return false;
  }
  const segments = path.split('/');
  return !segments.some((segment) => segment === '..');
}

function toDropboxMeta(raw: Record<string, unknown>, fallbackSize = 0): DropboxRemoteMeta {
  const sizeNum = Number(raw.size ?? fallbackSize);
  return {
    pathLower: String(raw.path_lower ?? raw.path_display ?? ''),
    rev: String(raw.rev ?? ''),
    sizeBytes: Number.isFinite(sizeNum) && sizeNum >= 0 ? sizeNum : fallbackSize,
    serverModifiedIso: String(raw.server_modified ?? ''),
  };
}

async function mapDropboxError<T>(res: Response): Promise<Result<T>> {
  if (res.status === 401) {
    return err('AUTHENTICATION_FAILED', 'Dropbox アクセストークンが無効または期限切れです。');
  }
  if (res.status === 429) {
    return err('QUOTA_EXCEEDED', 'Dropbox API のリクエスト制限を超過しました。');
  }
  if (res.status === 409) {
    let summary = '';
    try {
      const body = (await res.json()) as { error_summary?: string };
      summary = String(body.error_summary ?? '').toLowerCase();
    } catch {
      summary = '';
    }
    if (summary.includes('not_found')) {
      return err('NOT_FOUND', 'Dropbox 上の対象ファイルが見つかりません。');
    }
    if (summary.includes('insufficient_space')) {
      return err('QUOTA_EXCEEDED', 'Dropbox の空き容量が不足しています。');
    }
    return err('CONFLICT', 'Dropbox ファイルのリビジョン競合またはパス衝突が発生しました。');
  }
  return err('EXTERNAL_IO_ERROR', `Dropbox API がステータス ${res.status} を返却しました。`);
}

function mapFetchException<T>(error: unknown): Result<T> {
  if (error instanceof Error && error.name === 'AbortError') {
    return err('TIMEOUT', 'Dropbox 通信がタイムアウトしました。');
  }
  return err('EXTERNAL_IO_ERROR', 'Dropbox との通信に失敗しました。');
}

async function fetchWithTimeout(
  fetchFn: HttpFetchPort,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function createB04DropboxClient(deps: B04DropboxClientDeps = {}): DropboxClient {
  const fetchFn: HttpFetchPort = deps.fetchFn ?? ((input, init) => fetch(input, init));
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async buildPkceAuthorizeUrl(params: DropboxPkceAuthParams): Promise<Result<string>> {
      if (typeof params.clientId !== 'string' || params.clientId.trim().length === 0) {
        return err('INVALID_INPUT', 'clientId は空文字にできません。');
      }
      if (!isValidHttpsUrl(params.redirectUri)) {
        return err('INVALID_INPUT', 'redirectUri は HTTPS URL である必要があります。');
      }
      if (!PKCE_VERIFIER_RE.test(params.codeVerifier)) {
        return err(
          'INVALID_INPUT',
          'codeVerifier は 43〜128 文字の PKCE 形式である必要があります。',
        );
      }
      if (typeof params.state !== 'string' || params.state.trim().length === 0) {
        return err('INVALID_INPUT', 'CSRF 対策の state は空文字にできません。');
      }

      const challengeBytes = sha256(new TextEncoder().encode(params.codeVerifier));
      const codeChallenge = encodeBase64Url(challengeBytes);
      const url = new URL(DROPBOX_AUTHORIZE_URL);
      url.searchParams.set('client_id', params.clientId.trim());
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('redirect_uri', params.redirectUri);
      url.searchParams.set('code_challenge', codeChallenge);
      url.searchParams.set('code_challenge_method', 'S256');
      url.searchParams.set('state', params.state);
      return ok(url.toString());
    },

    async exchangePkceCode(input) {
      if (
        input.clientId.trim().length === 0 ||
        !isValidHttpsUrl(input.redirectUri) ||
        input.code.trim().length === 0 ||
        !PKCE_VERIFIER_RE.test(input.codeVerifier)
      ) {
        return err('INVALID_INPUT', 'PKCE トークン交換パラメータが不正です。');
      }

      const form = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: input.clientId.trim(),
        redirect_uri: input.redirectUri,
        code: input.code.trim(),
        code_verifier: input.codeVerifier,
      });

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          DROPBOX_TOKEN_URL,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form.toString(),
          },
          timeoutMs,
        );
        if (!res.ok) {
          return await mapDropboxError(res);
        }
        const json = (await res.json()) as { access_token?: string; expires_in?: number };
        if (!json.access_token) {
          return err(
            'EXTERNAL_IO_ERROR',
            'Dropbox トークン応答に access_token が含まれていません。',
          );
        }
        return ok({
          accessToken: json.access_token,
          expiresInSec: Number(json.expires_in ?? 14400),
        });
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async getSpaceUsage(accessToken: string) {
      if (typeof accessToken !== 'string' || accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${DROPBOX_API_BASE}/users/get_space_usage`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}` },
          },
          timeoutMs,
        );
        if (!res.ok) {
          return await mapDropboxError(res);
        }
        const json = (await res.json()) as {
          used?: number;
          allocation?: { allocated?: number };
        };
        const usedBytes = Math.max(0, Number(json.used ?? 0) || 0);
        const allocatedBytes = Math.max(0, Number(json.allocation?.allocated ?? 0) || 0);
        return ok({
          usedBytes,
          allocatedBytes,
          remainingBytes: Math.max(0, allocatedBytes - usedBytes),
        });
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async uploadEncryptedFile(input) {
      if (typeof input.accessToken !== 'string' || input.accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }
      if (!isValidAppFolderPath(input.appFolderPath)) {
        return err(
          'INVALID_INPUT',
          'appFolderPath は / で始まり .. を含まないパスである必要があります。',
        );
      }
      if (!(input.encryptedBytes instanceof Uint8Array) || input.encryptedBytes.byteLength === 0) {
        return err('INVALID_INPUT', 'encryptedBytes は空でない Uint8Array である必要があります。');
      }

      const mode =
        input.expectedRev && input.expectedRev.trim().length > 0
          ? { '.tag': 'update', update: input.expectedRev }
          : 'overwrite';

      const apiArg = encodeDropboxApiArg({
        path: input.appFolderPath,
        mode,
        autorename: false,
        mute: true,
      });

      try {
        const bodyCopy = new Uint8Array(input.encryptedBytes);
        const res = await fetchWithTimeout(
          fetchFn,
          `${DROPBOX_CONTENT_BASE}/files/upload`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${input.accessToken}`,
              'Content-Type': 'application/octet-stream',
              'Dropbox-API-Arg': apiArg,
            },
            body: bodyCopy,
          },
          timeoutMs,
        );
        if (!res.ok) {
          return await mapDropboxError(res);
        }
        const json = (await res.json()) as Record<string, unknown>;
        return ok(toDropboxMeta(json, input.encryptedBytes.byteLength));
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async downloadEncryptedFile(accessToken: string, appFolderPath: string) {
      if (typeof accessToken !== 'string' || accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }
      if (!isValidAppFolderPath(appFolderPath)) {
        return err(
          'INVALID_INPUT',
          'appFolderPath は / で始まり .. を含まないパスである必要があります。',
        );
      }

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${DROPBOX_CONTENT_BASE}/files/download`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Dropbox-API-Arg': encodeDropboxApiArg({ path: appFolderPath }),
            },
          },
          timeoutMs,
        );
        if (!res.ok) {
          return await mapDropboxError(res);
        }
        const rawHeader = res.headers.get('dropbox-api-result') ?? '{}';
        const metaJson = JSON.parse(rawHeader) as Record<string, unknown>;
        const bytes = new Uint8Array(await res.arrayBuffer());
        return ok({ meta: toDropboxMeta(metaJson, bytes.byteLength), bytes });
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async listFolderFiles(accessToken: string, folderPath = '') {
      if (typeof accessToken !== 'string' || accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }
      if (folderPath !== '' && !isValidAppFolderPath(folderPath)) {
        return err('INVALID_INPUT', 'folderPath が不正です。');
      }

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${DROPBOX_API_BASE}/files/list_folder`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ path: folderPath, recursive: true }),
          },
          timeoutMs,
        );
        if (!res.ok) {
          return await mapDropboxError(res);
        }
        const json = (await res.json()) as { entries?: Record<string, unknown>[] };
        const files = Array.isArray(json.entries)
          ? json.entries
              .filter((entry) => entry['.tag'] === 'file')
              .map((entry) => toDropboxMeta(entry))
          : [];
        return ok(files);
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async deleteFile(accessToken: string, appFolderPath: string): Promise<Result<void>> {
      if (typeof accessToken !== 'string' || accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }
      if (!isValidAppFolderPath(appFolderPath)) {
        return err('INVALID_INPUT', 'appFolderPath が不正です。');
      }

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${DROPBOX_API_BASE}/files/delete_v2`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ path: appFolderPath }),
          },
          timeoutMs,
        );
        if (!res.ok) {
          return await mapDropboxError(res);
        }
        return ok(undefined);
      } catch (error) {
        return mapFetchException(error);
      }
    },
  };
}
