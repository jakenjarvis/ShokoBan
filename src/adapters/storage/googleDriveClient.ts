/**
 * Phase 4 Green: B-02 GoogleDriveClient
 * 参照IF定義書: docs/interfaces/B02-google-drive-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { ClockPort, Result } from '../../domain/contracts';
import type {
  DriveQuotaInfo,
  GoogleDriveClientContract,
  GoogleDriveClientDeps,
} from './googleDriveClient.contract';

const DEFAULT_DRIVE_FREE_TIER_BYTES = 15 * 1024 * 1024 * 1024;
const DRIVE_ABOUT_URL = 'https://www.googleapis.com/drive/v3/about?fields=storageQuota';
const DRIVE_UPLOAD_URL =
  'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
const DRIVE_FILES_BASE_URL = 'https://www.googleapis.com/drive/v3/files/';

const defaultClock: ClockPort = {
  nowIso: () => new Date().toISOString(),
  nowEpochMs: () => Date.now(),
};

export function createGoogleDriveClient(
  deps: GoogleDriveClientDeps = {},
): GoogleDriveClientContract {
  const fetchFn = deps.fetchFn ?? ((input, init) => fetch(input, init));
  const clock = deps.clock ?? defaultClock;

  return {
    async getQuota(accessToken: string): Promise<Result<DriveQuotaInfo>> {
      if (!accessToken.trim()) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Google Driveアクセストークンが空です。' },
        };
      }
      try {
        const res = await fetchFn(DRIVE_ABOUT_URL, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: `Google Drive容量取得エラー (${res.status})` },
          };
        }
        const json = (await res.json()) as { storageQuota?: { limit?: string; usage?: string } };
        const limitBytes = Number(json.storageQuota?.limit || DEFAULT_DRIVE_FREE_TIER_BYTES);
        const usageBytes = Number(json.storageQuota?.usage || 0);
        return {
          ok: true,
          value: { limitBytes, usageBytes, freeBytes: Math.max(0, limitBytes - usageBytes) },
        };
      } catch {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Google Driveへの接続に失敗しました。' },
        };
      }
    },

    async uploadEncryptedPayload(
      accessToken: string,
      fileName: string,
      encryptedJsonPayload: string,
    ): Promise<Result<{ readonly fileId: string }>> {
      if (!accessToken.trim() || !fileName.trim() || encryptedJsonPayload.length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'トークン・ファイル名・暗号化ペイロードはすべて必須です。',
          },
        };
      }
      try {
        const boundary = `shokoban_${clock.nowEpochMs()}`;
        const metadata = JSON.stringify({
          name: fileName.trim(),
          mimeType: 'application/octet-stream',
        });
        const body =
          `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
          `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n${encryptedJsonPayload}\r\n--${boundary}--`;
        const res = await fetchFn(DRIVE_UPLOAD_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body,
        });
        if (!res.ok) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: `Google Driveアップロード失敗 (${res.status})`,
            },
          };
        }
        const json = (await res.json()) as { id: string };
        return { ok: true, value: { fileId: json.id } };
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Google Drive送信時にネットワークエラーが発生しました。',
          },
        };
      }
    },

    async deleteFile(accessToken: string, fileId: string): Promise<Result<true>> {
      if (!accessToken.trim() || !fileId.trim()) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'アクセストークンまたはファイルIDが空です。' },
        };
      }
      try {
        const res = await fetchFn(`${DRIVE_FILES_BASE_URL}${encodeURIComponent(fileId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: `Google Drive削除失敗 (${res.status})` },
          };
        }
        return { ok: true, value: true };
      } catch {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'Google Drive削除時にエラーが発生しました。' },
        };
      }
    },
  };
}

export const defaultGoogleDriveClient = createGoogleDriveClient();
