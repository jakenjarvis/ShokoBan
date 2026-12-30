/**
 * 実装 B-03: GoogleDriveClient
 * 参照IF定義書: docs/interfaces/B03-google-drive-client.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import type {
  B03GoogleDriveClientDeps,
  DriveRemoteObjectMeta,
  GoogleDriveClient,
  HttpFetchPort,
} from './googleDriveClient.contract';

const DRIVE_OAUTH_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DEFAULT_TIMEOUT_MS = 15000;

function isAllowedOAuthRedirectUri(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return true;
    }
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    );
  } catch {
    return false;
  }
}

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function mapDriveStatusError<T>(status: number): Result<T> {
  if (status === 401) {
    return err('AUTHENTICATION_FAILED', 'Google Drive アクセストークンが無効または期限切れです。');
  }
  if (status === 403) {
    return err(
      'AUTHORIZATION_DENIED',
      'Google Drive へのアクセス権限（drive.file）が不足しています。',
    );
  }
  if (status === 404) {
    return err('NOT_FOUND', '指定された Google Drive ファイルが見つかりません。');
  }
  if (status === 412) {
    return err('CONFLICT', 'Google Drive ファイルの ETag が一致せず更新競合が発生しました。');
  }
  if (status === 429 || status === 507) {
    return err('QUOTA_EXCEEDED', 'Google Drive の容量またはリクエスト上限を超過しました。');
  }
  return err('EXTERNAL_IO_ERROR', `Google Drive API がステータス ${status} を返却しました。`);
}

function mapFetchException<T>(error: unknown): Result<T> {
  if (error instanceof Error && error.name === 'AbortError') {
    return err('TIMEOUT', 'Google Drive 通信がタイムアウトしました。');
  }
  return err('EXTERNAL_IO_ERROR', 'Google Drive との通信に失敗しました。');
}

function toDriveMeta(raw: Record<string, unknown>, fallbackBytes = 0): DriveRemoteObjectMeta {
  const sizeNum = Number(raw.size ?? fallbackBytes);
  return {
    fileId: String(raw.id ?? ''),
    name: String(raw.name ?? ''),
    sizeBytes: Number.isFinite(sizeNum) && sizeNum >= 0 ? sizeNum : fallbackBytes,
    etagOrMd5: String(raw.md5Checksum ?? raw.etag ?? raw.version ?? ''),
    modifiedTimeIso: String(raw.modifiedTime ?? ''),
  };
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

export function createB03GoogleDriveClient(deps: B03GoogleDriveClientDeps = {}): GoogleDriveClient {
  const fetchFn: HttpFetchPort = deps.fetchFn ?? ((input, init) => fetch(input, init));
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    buildByoOAuthAuthorizeUrl(params) {
      if (typeof params.clientId !== 'string' || params.clientId.trim().length === 0) {
        return err('INVALID_INPUT', 'Google OAuth Client ID は空文字にできません。');
      }
      if (typeof params.state !== 'string' || params.state.trim().length === 0) {
        return err('INVALID_INPUT', 'CSRF 対策の state は空文字にできません。');
      }
      if (!isAllowedOAuthRedirectUri(params.redirectUri)) {
        return err(
          'INVALID_INPUT',
          'redirectUri は HTTPS または localhost/127.0.0.1 のみ許可されます。',
        );
      }
      const url = new URL(DRIVE_OAUTH_AUTHORIZE_URL);
      url.searchParams.set('client_id', params.clientId.trim());
      url.searchParams.set('redirect_uri', params.redirectUri.trim());
      url.searchParams.set('response_type', 'token');
      url.searchParams.set('scope', DRIVE_FILE_SCOPE);
      url.searchParams.set('include_granted_scopes', 'true');
      url.searchParams.set('prompt', 'consent');
      url.searchParams.set('state', params.state.trim());
      return ok(url.toString());
    },

    async getQuota(accessToken: string) {
      if (typeof accessToken !== 'string' || accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${DRIVE_API_BASE}/about?fields=storageQuota`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${accessToken}` },
          },
          timeoutMs,
        );
        if (!res.ok) {
          return mapDriveStatusError(res.status);
        }
        const json = (await res.json()) as { storageQuota?: { limit?: string; usage?: string } };
        const limitBytes = Math.max(0, Number(json.storageQuota?.limit ?? 0) || 0);
        const usageBytes = Math.max(0, Number(json.storageQuota?.usage ?? 0) || 0);
        const remainingBytes = Math.max(0, limitBytes - usageBytes);
        return ok({ limitBytes, usageBytes, remainingBytes });
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async uploadEncryptedFile(input) {
      if (typeof input.accessToken !== 'string' || input.accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }
      if (typeof input.fileName !== 'string' || input.fileName.trim().length === 0) {
        return err('INVALID_INPUT', 'fileName は空文字にできません。');
      }
      if (!(input.encryptedBytes instanceof Uint8Array) || input.encryptedBytes.byteLength === 0) {
        return err('INVALID_INPUT', 'encryptedBytes は空でない Uint8Array である必要があります。');
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${input.accessToken}`,
        'Content-Type': 'application/octet-stream',
      };
      if (input.expectedEtag && input.expectedEtag.trim().length > 0) {
        headers['If-Match'] = input.expectedEtag;
      }

      const isUpdate =
        typeof input.existingFileId === 'string' && input.existingFileId.trim().length > 0;
      const targetUrl = isUpdate
        ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(input.existingFileId ?? '')}?uploadType=media&fields=id,name,size,md5Checksum,modifiedTime`
        : `${DRIVE_UPLOAD_BASE}/files?uploadType=media&fields=id,name,size,md5Checksum,modifiedTime`;

      try {
        const bodyCopy = new Uint8Array(input.encryptedBytes);
        const res = await fetchWithTimeout(
          fetchFn,
          targetUrl,
          {
            method: isUpdate ? 'PATCH' : 'POST',
            headers,
            body: bodyCopy,
          },
          timeoutMs,
        );
        if (!res.ok) {
          return mapDriveStatusError(res.status);
        }
        const json = (await res.json()) as Record<string, unknown>;
        return ok(toDriveMeta(json, input.encryptedBytes.byteLength));
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async downloadEncryptedFile(accessToken: string, fileId: string) {
      if (typeof accessToken !== 'string' || accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }
      if (typeof fileId !== 'string' || fileId.trim().length === 0) {
        return err('INVALID_INPUT', 'fileId は空文字にできません。');
      }

      const authHeaders = { Authorization: `Bearer ${accessToken}` };
      const encodedId = encodeURIComponent(fileId);

      try {
        const metaRes = await fetchWithTimeout(
          fetchFn,
          `${DRIVE_API_BASE}/files/${encodedId}?fields=id,name,size,md5Checksum,modifiedTime`,
          { method: 'GET', headers: authHeaders },
          timeoutMs,
        );
        if (!metaRes.ok) {
          return mapDriveStatusError(metaRes.status);
        }
        const metaJson = (await metaRes.json()) as Record<string, unknown>;

        const mediaRes = await fetchWithTimeout(
          fetchFn,
          `${DRIVE_API_BASE}/files/${encodedId}?alt=media`,
          { method: 'GET', headers: authHeaders },
          timeoutMs,
        );
        if (!mediaRes.ok) {
          return mapDriveStatusError(mediaRes.status);
        }
        const bytes = new Uint8Array(await mediaRes.arrayBuffer());
        return ok({ meta: toDriveMeta(metaJson, bytes.byteLength), bytes });
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async listAppFiles(accessToken: string) {
      if (typeof accessToken !== 'string' || accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${DRIVE_API_BASE}/files?spaces=drive&q=trashed%3Dfalse&fields=files(id,name,size,md5Checksum,modifiedTime)`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${accessToken}` },
          },
          timeoutMs,
        );
        if (!res.ok) {
          return mapDriveStatusError(res.status);
        }
        const json = (await res.json()) as { files?: Record<string, unknown>[] };
        const files = Array.isArray(json.files) ? json.files.map((item) => toDriveMeta(item)) : [];
        return ok(files);
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async deleteFile(accessToken: string, fileId: string): Promise<Result<void>> {
      if (typeof accessToken !== 'string' || accessToken.trim().length === 0) {
        return err('INVALID_INPUT', 'accessToken は空文字にできません。');
      }
      if (typeof fileId !== 'string' || fileId.trim().length === 0) {
        return err('INVALID_INPUT', 'fileId は空文字にできません。');
      }

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` },
          },
          timeoutMs,
        );
        if (!res.ok) {
          return mapDriveStatusError(res.status);
        }
        return ok(undefined);
      } catch (error) {
        return mapFetchException(error);
      }
    },
  };
}
