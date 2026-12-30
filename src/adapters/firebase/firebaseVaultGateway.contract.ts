/**
 * IF契約 B-06: FirebaseVaultGateway
 * 参照IF定義書: docs/interfaces/B06-firebase-vault-gateway.md
 * 所属抽象層: pure-logic-boundary (adapters-firebase)
 */
import type {
  CascadeEnvelope,
  ClockPort,
  DomainError,
  Result,
  VaultChunkPath,
  VaultScope,
} from '../../domain/common/contracts';
import type { ByoFirebasePublicConfig } from '../../domain/config/vaultConfigPolicy.contract';
import type {
  ScopedShareSpec,
  SharePermissionMode,
} from '../../domain/share/scopedSharePolicyEngine.contract';

export interface FirebaseAuthUserSummary {
  readonly uid: string;
  readonly emailVerified: boolean;
  readonly email?: string | null;
  readonly displayName?: string | null;
  readonly driveAccessToken?: string | null;
}

export interface FirebaseSignInOptions {
  readonly requestDriveScope?: boolean;
}

export type FirebaseAuthStateSnapshot =
  | {
      readonly status: 'signed-out';
      readonly user: null;
      readonly driveAccessToken: null;
    }
  | {
      readonly status: 'signed-in';
      readonly user: FirebaseAuthUserSummary;
      readonly driveAccessToken: string | null;
    };

export interface InstanceOwnerLockState {
  readonly initialized: boolean;
  readonly ownerUid: string | null;
  readonly allowPublicSignup: boolean;
}

export interface FirestoreEncryptedChunkDoc {
  readonly ownerId: string;
  readonly scope: VaultScope;
  readonly caseId: string;
  readonly chunkType: 'vault-config' | 'global-masters' | 'case-index' | 'case-chunk';
  readonly revision: number;
  readonly envelope: CascadeEnvelope;
}

export interface StoredScopedShareRecord {
  readonly shareId: string;
  readonly ownerId: string;
  readonly spec: ScopedShareSpec;
  readonly envelope: CascadeEnvelope;
  readonly revoked: boolean;
  readonly viewCount: number;
}

export interface FetchedScopedShareResult {
  readonly envelope: CascadeEnvelope;
  readonly permission: SharePermissionMode;
  readonly remainingViewsAfterThis: number;
  readonly passcodeRequired: boolean;
  readonly maxViews: number;
  /** インクリメント後の閲覧回数（record.viewCount + 1）。 */
  readonly viewCount: number;
  readonly expiresAtIso: string;
}

export interface FirebaseSdkPort {
  connect(
    byoConfig?: ByoFirebasePublicConfig,
  ): Promise<{ readonly projectId: string; readonly isByo: boolean }>;
  testConnection(): Promise<boolean>;
  subscribeAuthState(onAuthChange: (snapshot: FirebaseAuthStateSnapshot) => void): () => void;
  signInWithGoogle(options?: FirebaseSignInOptions): Promise<FirebaseAuthUserSummary>;
  signOut(): Promise<void>;
  getInstanceOwnerLock(): Promise<InstanceOwnerLockState>;
  claimInstanceOwnerLock(ownerUid: string): Promise<InstanceOwnerLockState>;
  writeChunkDoc(path: VaultChunkPath, payload: Readonly<Record<string, unknown>>): Promise<void>;
  readChunkDoc(path: VaultChunkPath): Promise<FirestoreEncryptedChunkDoc | null>;
  subscribeGlobalChunks(
    userId: string,
    onUpdate: (chunks: Readonly<Record<string, FirestoreEncryptedChunkDoc>>) => void,
    onError: (error: unknown) => void,
  ): () => void;
  subscribeCaseChunks(
    userId: string,
    caseId: string,
    onUpdate: (chunkId: string, doc: FirestoreEncryptedChunkDoc) => void,
    onError: (error: unknown) => void,
  ): () => void;
  deleteCaseChunks(userId: string, caseId: string): Promise<number>;
  createShareDoc(shareId: string, payload: Readonly<Record<string, unknown>>): Promise<void>;
  getShareDoc(shareId: string): Promise<StoredScopedShareRecord | null>;
  incrementShareViewCount(shareId: string, nextViewCount: number): Promise<void>;
  revokeShareDoc(shareId: string): Promise<void>;
}

export interface FirebaseVaultGatewayDeps {
  readonly sdk: FirebaseSdkPort;
  readonly clock: ClockPort;
}

export interface FirebaseVaultGateway {
  connectDefaultOrByo(
    byoConfig?: ByoFirebasePublicConfig,
  ): Promise<Result<{ readonly projectId: string; readonly isByo: boolean }>>;
  testConnection(): Promise<Result<{ readonly reachable: boolean }>>;
  subscribeAuthState(
    onAuthChange: (snapshot: FirebaseAuthStateSnapshot) => void,
  ): Result<() => void>;
  signInWithGoogle(options?: FirebaseSignInOptions): Promise<Result<FirebaseAuthUserSummary>>;
  signOut(): Promise<Result<void>>;
  readOrClaimOwnerLock(
    currentUser: FirebaseAuthUserSummary,
  ): Promise<
    Result<{ readonly state: InstanceOwnerLockState; readonly isAuthorizedTenant: boolean }>
  >;
  writeEncryptedChunk(path: VaultChunkPath, doc: FirestoreEncryptedChunkDoc): Promise<Result<void>>;
  readEncryptedChunk(path: VaultChunkPath): Promise<Result<FirestoreEncryptedChunkDoc | null>>;
  subscribeGlobalChunks(
    userId: string,
    onUpdate: (chunks: Readonly<Record<string, FirestoreEncryptedChunkDoc>>) => void,
    onError: (err: DomainError) => void,
  ): Result<() => void>;
  subscribeEncryptedChunks(
    userId: string,
    caseId: string,
    onUpdate: (chunkId: string, doc: FirestoreEncryptedChunkDoc) => void,
    onError: (err: DomainError) => void,
  ): Result<() => void>;
  deleteCaseChunks(
    userId: string,
    caseId: string,
  ): Promise<Result<{ readonly deletedCount: number }>>;
  createScopedShare(
    shareId: string,
    ownerId: string,
    spec: ScopedShareSpec,
    envelope: CascadeEnvelope,
  ): Promise<Result<void>>;
  fetchAndIncrementScopedShare(shareId: string): Promise<Result<FetchedScopedShareResult>>;
  revokeScopedShare(shareId: string): Promise<Result<void>>;
}
