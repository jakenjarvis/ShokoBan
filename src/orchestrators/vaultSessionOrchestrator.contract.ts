/**
 * IF契約: O-01 VaultSessionOrchestrator (Rev.4)
 * 参照IF定義書: docs/interfaces/O01-vault-session-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type { CryptoWorkerClient } from '../adapters/crypto/cryptoWorkerClient.contract';
import type { FirebaseVaultGateway } from '../adapters/firebase/firebaseVaultGateway.contract';
import type { IndexedDbVaultStore } from '../adapters/storage/indexedDbVaultStore.contract';
import type { ClockPort, CsprngPort, OperationMode, Result } from '../domain/common/contracts';
import type {
  Argon2Params,
  BackgroundLockPolicy,
  ByoFirebasePublicConfig,
  VaultConfigPolicy,
} from '../domain/config/vaultConfigPolicy.contract';
import type {
  KeyHierarchyEngine,
  UnlockedKeyRing,
  WrappedKeySet,
} from '../domain/crypto/keyHierarchyEngine.contract';
import type { WorkspaceUiFeedbackOrchestrator } from './workspaceUiFeedbackOrchestrator.contract';

export interface VaultSessionBase {
  readonly operationMode: OperationMode;
  readonly autoLockMinutes: number;
  readonly backgroundLockPolicy?: BackgroundLockPolicy;
  readonly lastActivityEpochMs: number;
}

/**
 * 暗黙の boolean / null 組み合わせによる不正状態（例: unlocked なのに tenantUid が null 等）を
 * 型レベルで排除する判別共用体ステートマシン。
 */
export type VaultSessionState =
  | (VaultSessionBase & {
      readonly status: 'uninitialized';
      readonly tenantUid: string | null;
    })
  | (VaultSessionBase & {
      readonly status: 'locked';
      readonly tenantUid: string | null;
      readonly isOwnerLockVerified: boolean;
    })
  | (VaultSessionBase & {
      readonly status: 'unlocking';
      readonly tenantUid: string | null;
    })
  | (VaultSessionBase & {
      readonly status: 'unlocked';
      readonly tenantUid: string;
      readonly isOwnerLockVerified: boolean;
      readonly unlockedAtEpochMs: number;
      readonly isPrivacyCoverActive?: boolean;
    })
  | (VaultSessionBase & {
      readonly status: 'owner-lock-blocked';
      readonly attemptedUid: string;
      readonly blockedReasonCode: 'OWNER_LOCK_MISMATCH';
    });

export type OperationModeSelection =
  | { readonly mode: 'mode-a-local' }
  | { readonly mode: 'mode-b-byo-cloud' }
  | { readonly mode: 'mode-c1-byo-firebase'; readonly byoFirebase: ByoFirebasePublicConfig }
  | { readonly mode: 'mode-c2-owner-firebase' };

export interface StoredVaultHeaderPayload {
  readonly version: 1;
  readonly tenantUid: string;
  readonly kdfParams: Argon2Params;
  readonly passphraseSaltBase64: string;
  readonly recoverySaltBase64: string;
  readonly wrappedKeys: WrappedKeySet;
}

export interface VaultSessionOrchestratorDeps {
  readonly keyHierarchy: KeyHierarchyEngine;
  readonly vaultConfigPolicy: VaultConfigPolicy;
  readonly cryptoWorker: CryptoWorkerClient;
  readonly indexedDbStore: IndexedDbVaultStore;
  readonly firebaseGateway: FirebaseVaultGateway;
  readonly uiFeedback: WorkspaceUiFeedbackOrchestrator;
  readonly clock: ClockPort;
  readonly csprng: CsprngPort;
  readonly initialOperationMode?: OperationMode;
  readonly initialAutoLockMinutes?: number;
  readonly initialBackgroundLockPolicy?: BackgroundLockPolicy;
  readonly onClearSearchIndex?: () => void;
  readonly onKeyRingChanged?: (keyRing: UnlockedKeyRing | null) => void;
}

export interface VaultInitOptions {
  readonly deviceMemoryGiB?: number | null;
  readonly argon2Params?: Partial<Argon2Params>;
  readonly autoLockMinutes?: number;
  readonly backgroundLockPolicy?: BackgroundLockPolicy;
}

export interface VaultInitResult {
  readonly recoveryWords: readonly string[];
  readonly appliedArgon2Params: Argon2Params;
  readonly appliedAutoLockMinutes: number;
  readonly appliedBackgroundLockPolicy?: BackgroundLockPolicy;
}

export interface VaultSessionOrchestrator {
  getState(): VaultSessionState;
  getActiveArgon2Params(): Argon2Params | null;
  selectOperationMode(selection: OperationModeSelection): Promise<Result<VaultSessionState>>;
  signInAndVerifyOwnerLock(): Promise<Result<VaultSessionState>>;
  initializeNewVault(
    passphrase: string,
    options?: VaultInitOptions,
  ): Promise<Result<VaultInitResult>>;
  unlockVault(passphrase: string): Promise<Result<void>>;
  recoverVaultWith24Words(recoveryWordsText: string, newPassphrase: string): Promise<Result<void>>;
  changePassphrase(currentPassphrase: string, newPassphrase: string): Promise<Result<void>>;
  verifyMasterPassphrase?(passphrase: string): Promise<Result<void>>;
  updateArgon2Parameters(
    currentPassphrase: string,
    nextParams: Argon2Params,
  ): Promise<Result<{ readonly appliedArgon2Params: Argon2Params }>>;
  updateAutoLockMinutes(minutes: number): Result<number>;
  updateBackgroundLockPolicy?(policy: BackgroundLockPolicy): Result<BackgroundLockPolicy>;
  activatePrivacyCover?(): Result<VaultSessionState>;
  dismissPrivacyCover?(): Result<VaultSessionState>;
  lockVaultImmediately(): void;
  recordUserActivity(nowEpochMs: number): void;
  evaluateAutoLock(nowEpochMs: number): boolean;
  handleVisibilityChange?(isHidden: boolean, nowEpochMs: number): boolean;
  evaluateBackgroundAutoLock?(nowEpochMs: number): boolean;
  handlePageHide?(): void;
}
