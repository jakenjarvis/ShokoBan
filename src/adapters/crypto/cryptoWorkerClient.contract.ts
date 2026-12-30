/**
 * IF契約 B-10: CryptoWorkerClient
 * 参照IF定義書: docs/interfaces/B10-crypto-worker-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type {
  AadContext as CommonAadContext,
  CascadeEnvelope as CommonCascadeEnvelope,
  DualHashDigest as CommonDualHashDigest,
  Result as CommonResult,
  CsprngPort,
} from '../../domain/common/contracts';
import type { Argon2Params as CommonArgon2Params } from '../../domain/config/vaultConfigPolicy.contract';
import type {
  AadContext,
  Argon2Params,
  CascadeEnvelope,
  DualHashDigest,
  RandomPort,
  Result,
} from '../../domain/contracts';

export interface CryptoWorkerPort {
  postMessage(message: unknown): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  terminate(): void;
}

export interface CryptoWorkerClientDeps {
  readonly createWorker?: () => CryptoWorkerPort | null;
  readonly rng?: RandomPort;
  readonly timeoutMs?: number;
}

export interface CryptoWorkerClientContract {
  deriveKekAsync(
    passphrase: string,
    params: Argon2Params,
  ): Promise<{ readonly result: Result<Uint8Array>; readonly usedParams: Argon2Params }>;
  encryptJsonAsync(
    payload: unknown,
    dek: Uint8Array,
    context: AadContext,
    blockSize?: number,
  ): Promise<Result<CascadeEnvelope>>;
  decryptJsonAsync<T>(
    envelope: CascadeEnvelope,
    dek: Uint8Array,
    context: AadContext,
  ): Promise<Result<T>>;
  computeDualHashAsync(bytes: Uint8Array): Promise<Result<DualHashDigest>>;
  createDefaultArgon2Params(highMemory?: boolean): Argon2Params;
  generateRandomKey32(): Uint8Array;
  terminateWorker(): void;
}

/**
 * IF契約 B-01（Phase 2 確定）: CryptoWorkerClient
 * 参照IF定義書: docs/interfaces/B01-crypto-worker-client.md
 */

export interface CryptoProgressEvent {
  readonly phase: 'argon2-kdf' | 'encrypt' | 'decrypt' | 'dual-hash';
  readonly percent: number;
}

export interface B01CryptoWorkerClientDeps {
  readonly createWorker?: () => CryptoWorkerPort | null;
  readonly rng?: CsprngPort;
  readonly defaultTimeoutMs?: number;
}

export interface B01CryptoWorkerRequest {
  readonly id: string;
  readonly op: 'derive-mvk' | 'encrypt-bytes' | 'decrypt-bytes' | 'dual-hash';
  readonly payload: unknown;
}

export interface B01CryptoWorkerResponse {
  readonly id: string;
  readonly kind: 'progress' | 'result';
  readonly progress?: CryptoProgressEvent;
  readonly result?: CommonResult<unknown>;
}

export interface CryptoWorkerClient {
  deriveMvkAsync(
    passphrase: string,
    salt: Uint8Array,
    params: CommonArgon2Params,
    onProgress?: (ev: CryptoProgressEvent) => void,
    timeoutMs?: number,
  ): Promise<CommonResult<Uint8Array>>;
  encryptBytesAsync(
    plaintext: Uint8Array,
    key: Uint8Array,
    aad: CommonAadContext,
    blockSize?: number,
  ): Promise<CommonResult<CommonCascadeEnvelope>>;
  decryptBytesAsync(
    envelope: CommonCascadeEnvelope,
    key: Uint8Array,
    expectedAad: CommonAadContext,
  ): Promise<CommonResult<Uint8Array>>;
  computeDualHashAsync(data: Uint8Array): Promise<CommonResult<CommonDualHashDigest>>;
  terminateWorker(): void;
}
