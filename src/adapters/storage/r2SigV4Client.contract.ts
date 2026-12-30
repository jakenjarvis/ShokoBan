/**
 * IF契約 B-04: R2SigV4Client
 * 参照IF定義書: docs/interfaces/B04-r2-sigv4-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { Result as CommonResult } from '../../domain/common/contracts';
import type { ClockPort, Result } from '../../domain/contracts';
import type { HttpFetchPort } from './googleDriveClient.contract';

export interface R2Config {
  readonly endpointUrl: string;
  readonly bucket: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

export interface R2SigV4ClientDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly clock?: ClockPort;
}

export interface R2SigV4ClientContract {
  putEncryptedObject(
    cfg: R2Config,
    objectKey: string,
    payloadBytes: Uint8Array,
  ): Promise<Result<{ readonly etag: string }>>;
}

/**
 * IF契約 B-05（Phase 2 確定）: R2SigV4Client
 * 参照IF定義書: docs/interfaces/B05-r2-sigv4-client.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
export interface R2ConnectionConfig {
  readonly endpointUrl: string;
  readonly bucketName: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

export interface R2ObjectMeta {
  readonly objectKey: string;
  readonly etag: string;
  readonly sizeBytes: number;
  readonly lastModifiedIso?: string;
}

export interface B05R2SigV4ClientDeps {
  readonly fetchFn?: HttpFetchPort;
  readonly timeoutMs?: number;
}

export interface R2SigV4Client {
  putEncryptedObject(input: {
    readonly config: R2ConnectionConfig;
    readonly objectKey: string;
    readonly encryptedBytes: Uint8Array;
    readonly expectedEtag?: string;
    readonly signingDateIso: string;
  }): Promise<CommonResult<R2ObjectMeta>>;
  getEncryptedObject(
    config: R2ConnectionConfig,
    objectKey: string,
    signingDateIso: string,
  ): Promise<CommonResult<{ readonly meta: R2ObjectMeta; readonly bytes: Uint8Array }>>;
  listObjects(
    config: R2ConnectionConfig,
    prefix: string,
    signingDateIso: string,
  ): Promise<CommonResult<readonly R2ObjectMeta[]>>;
  deleteObject(
    config: R2ConnectionConfig,
    objectKey: string,
    signingDateIso: string,
  ): Promise<CommonResult<void>>;
  checkCorsReachability(
    config: R2ConnectionConfig,
    signingDateIso: string,
  ): Promise<CommonResult<{ readonly reachable: boolean }>>;
}
