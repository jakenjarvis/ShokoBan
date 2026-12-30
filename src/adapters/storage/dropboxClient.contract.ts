/**
 * IF契約 B-03: DropboxClient
 * 参照IF定義書: docs/interfaces/B03-dropbox-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { Result as CommonResult } from '../../domain/common/contracts';
import type { RandomPort, Result } from '../../domain/contracts';
import type { HttpFetchPort } from './googleDriveClient.contract';

export interface DropboxClientDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly rng?: RandomPort;
}

export interface DropboxClientContract {
  buildPkceAuthUrl(
    clientId: string,
    redirectUri: string,
  ): Promise<Result<{ readonly url: string; readonly verifier: string }>>;
  uploadEncryptedPayload(
    accessToken: string,
    pathInAppFolder: string,
    encryptedJsonPayload: string,
  ): Promise<Result<{ readonly pathDisplay: string }>>;
}

/**
 * IF契約 B-04（Phase 2 確定）: DropboxClient
 * 参照IF定義書: docs/interfaces/B04-dropbox-client.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
export interface DropboxPkceAuthParams {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly codeVerifier: string;
  readonly state: string;
}

export interface DropboxRemoteMeta {
  readonly pathLower: string;
  readonly rev: string;
  readonly sizeBytes: number;
  readonly serverModifiedIso: string;
}

export interface B04DropboxClientDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly timeoutMs?: number;
}

export interface DropboxClient {
  buildPkceAuthorizeUrl(params: DropboxPkceAuthParams): Promise<CommonResult<string>>;
  exchangePkceCode(input: {
    readonly clientId: string;
    readonly redirectUri: string;
    readonly code: string;
    readonly codeVerifier: string;
  }): Promise<CommonResult<{ readonly accessToken: string; readonly expiresInSec: number }>>;
  getSpaceUsage(accessToken: string): Promise<
    CommonResult<{
      readonly usedBytes: number;
      readonly allocatedBytes: number;
      readonly remainingBytes: number;
    }>
  >;
  uploadEncryptedFile(input: {
    readonly accessToken: string;
    readonly appFolderPath: string;
    readonly encryptedBytes: Uint8Array;
    readonly expectedRev?: string;
  }): Promise<CommonResult<DropboxRemoteMeta>>;
  downloadEncryptedFile(
    accessToken: string,
    appFolderPath: string,
  ): Promise<CommonResult<{ readonly meta: DropboxRemoteMeta; readonly bytes: Uint8Array }>>;
  listFolderFiles(
    accessToken: string,
    folderPath?: string,
  ): Promise<CommonResult<readonly DropboxRemoteMeta[]>>;
  deleteFile(accessToken: string, appFolderPath: string): Promise<CommonResult<void>>;
}
