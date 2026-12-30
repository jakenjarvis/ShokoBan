/**
 * IF契約 B-02: GoogleDriveClient
 * 参照IF定義書: docs/interfaces/B02-google-drive-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { Result as CommonResult } from '../../domain/common/contracts';
import type { ClockPort, Result } from '../../domain/contracts';

export type HttpFetchPort = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface DriveQuotaInfo {
  readonly limitBytes: number;
  readonly usageBytes: number;
  readonly freeBytes: number;
}

export interface GoogleDriveClientDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly clock?: ClockPort;
}

export interface GoogleDriveClientContract {
  getQuota(accessToken: string): Promise<Result<DriveQuotaInfo>>;
  uploadEncryptedPayload(
    accessToken: string,
    fileName: string,
    encryptedJsonPayload: string,
  ): Promise<Result<{ readonly fileId: string }>>;
  deleteFile(accessToken: string, fileId: string): Promise<Result<true>>;
}

/**
 * IF契約 B-03（Phase 2 確定）: GoogleDriveClient
 * 参照IF定義書: docs/interfaces/B03-google-drive-client.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
export interface DriveRemoteObjectMeta {
  readonly fileId: string;
  readonly name: string;
  readonly sizeBytes: number;
  readonly etagOrMd5: string;
  readonly modifiedTimeIso: string;
}

export interface B03GoogleDriveClientDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly timeoutMs?: number;
}

export interface DriveByoOAuthParams {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
}

export interface GoogleDriveClient {
  buildByoOAuthAuthorizeUrl(params: DriveByoOAuthParams): CommonResult<string>;
  getQuota(accessToken: string): Promise<
    CommonResult<{
      readonly limitBytes: number;
      readonly usageBytes: number;
      readonly remainingBytes: number;
    }>
  >;
  uploadEncryptedFile(input: {
    readonly accessToken: string;
    readonly fileName: string;
    readonly encryptedBytes: Uint8Array;
    readonly existingFileId?: string;
    readonly expectedEtag?: string;
  }): Promise<CommonResult<DriveRemoteObjectMeta>>;
  downloadEncryptedFile(
    accessToken: string,
    fileId: string,
  ): Promise<CommonResult<{ readonly meta: DriveRemoteObjectMeta; readonly bytes: Uint8Array }>>;
  listAppFiles(accessToken: string): Promise<CommonResult<readonly DriveRemoteObjectMeta[]>>;
  deleteFile(accessToken: string, fileId: string): Promise<CommonResult<void>>;
}
