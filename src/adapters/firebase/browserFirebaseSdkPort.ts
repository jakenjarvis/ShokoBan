/**
 * ブラウザ向け Firebase SDK ポート実装（B-06 専用アダプタ実装）
 * 参照IF定義書: docs/interfaces/B06-firebase-vault-gateway.md
 * 所属抽象層: pure-logic-boundary (adapters-firebase)
 *
 * - 既定ホスト Firebase（firebase-applet-config.json）と BYO Firebase（Mode C-1）の動的切替を管理。
 * - Google Drive OAuth アクセストークンは RAM のみに保持し、永続ストレージへ一切保存しない。
 * - Firestore 保存スキーマは firestore.rules / firebase-blueprint.json に厳密準拠する。
 */
import { deleteApp, type FirebaseApp, type FirebaseOptions, initializeApp } from 'firebase/app';
import {
  type Auth,
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  type Firestore,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import type { CascadeEnvelope, VaultChunkPath, VaultScope } from '../../domain/common/contracts';
import type { ByoFirebasePublicConfig } from '../../domain/config/vaultConfigPolicy.contract';
import { PAYLOAD_BLOCK_SIZE_BYTES } from '../../domain/crypto/cascadeAeadCipher.contract';
import type {
  FirebaseAuthStateSnapshot,
  FirebaseAuthUserSummary,
  FirebaseSdkPort,
  FirebaseSignInOptions,
  FirestoreEncryptedChunkDoc,
  InstanceOwnerLockState,
  StoredScopedShareRecord,
} from './firebaseVaultGateway.contract';

export const GOOGLE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

interface RawStoredChunkData {
  ownerId: string;
  scope: VaultScope;
  caseId: string;
  chunkType: FirestoreEncryptedChunkDoc['chunkType'];
  revision: number;
  suite: string;
  aadCanonical: string;
  saltBase64: string;
  aesIvBase64: string;
  xchachaNonceBase64: string;
  ciphertextBase64: string;
  blockSize: number;
}

interface RawStoredShareData {
  ownerId: string;
  caseId: string;
  title?: string;
  permission: 'view-only' | 'download-allowed';
  revoked: boolean;
  maxViews: number;
  viewCount: number;
  expiresAt?: Timestamp | { toDate?: () => Date } | string | number;
  passcodeRequired?: boolean;
  suite: string;
  aadCanonical: string;
  saltBase64: string;
  aesIvBase64: string;
  xchachaNonceBase64: string;
  ciphertextBase64: string;
  blockSize: number;
}

function toChunkDoc(raw: RawStoredChunkData): FirestoreEncryptedChunkDoc {
  return {
    ownerId: raw.ownerId,
    scope: raw.scope,
    caseId: raw.caseId,
    chunkType: raw.chunkType,
    revision: Number(raw.revision ?? 0),
    envelope: {
      suite: raw.suite as CascadeEnvelope['suite'],
      aadCanonical: raw.aadCanonical,
      saltBase64: raw.saltBase64,
      aesIvBase64: raw.aesIvBase64,
      xchachaNonceBase64: raw.xchachaNonceBase64,
      ciphertextBase64: raw.ciphertextBase64,
      blockSize: Number(raw.blockSize ?? PAYLOAD_BLOCK_SIZE_BYTES),
    },
  };
}

function toIsoStringFromTimestamp(value: RawStoredShareData['expiresAt']): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number') {
    return new Date(value).toISOString();
  }
  if (value && typeof value === 'object' && typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }
  return new Date(0).toISOString();
}

function toStoredShareRecord(shareId: string, raw: RawStoredShareData): StoredScopedShareRecord {
  return {
    shareId,
    ownerId: raw.ownerId,
    spec: {
      shareId,
      caseId: raw.caseId,
      title: String(raw.title ?? ''),
      mode: 'firestore-link',
      permission: raw.permission,
      maxViews: Number(raw.maxViews ?? 1),
      expiresAtIso: toIsoStringFromTimestamp(raw.expiresAt),
      passcodeRequired: Boolean(raw.passcodeRequired),
    },
    envelope: {
      suite: raw.suite as CascadeEnvelope['suite'],
      aadCanonical: raw.aadCanonical,
      saltBase64: raw.saltBase64,
      aesIvBase64: raw.aesIvBase64,
      xchachaNonceBase64: raw.xchachaNonceBase64,
      ciphertextBase64: raw.ciphertextBase64,
      blockSize: Number(raw.blockSize ?? PAYLOAD_BLOCK_SIZE_BYTES),
    },
    revoked: Boolean(raw.revoked),
    viewCount: Number(raw.viewCount ?? 0),
  };
}

const hostedConfig = firebaseConfig as FirebaseOptions & {
  projectId: string;
  firestoreDatabaseId?: string;
};

let sharedHostedApp: FirebaseApp | null = null;
let sharedHostedDb: Firestore | null = null;
let sharedHostedAuth: Auth | null = null;

function ensureHostedFirebase(): { app: FirebaseApp; db: Firestore; auth: Auth } {
  if (!sharedHostedApp || !sharedHostedDb || !sharedHostedAuth) {
    sharedHostedApp = initializeApp(hostedConfig);
    sharedHostedDb = hostedConfig.firestoreDatabaseId
      ? getFirestore(sharedHostedApp, hostedConfig.firestoreDatabaseId)
      : getFirestore(sharedHostedApp);
    sharedHostedAuth = getAuth(sharedHostedApp);
  }
  return { app: sharedHostedApp, db: sharedHostedDb, auth: sharedHostedAuth };
}

export function createBrowserFirebaseSdkPort(): FirebaseSdkPort {
  const hosted = ensureHostedFirebase();
  let activeApp: FirebaseApp = hosted.app;
  let activeDb: Firestore = hosted.db;
  let activeAuth: Auth = hosted.auth;
  let isByoActive = false;
  let byoCounter = 0;

  // RAM-only Google Drive OAuth token (never written to persistent browser storage)
  let cachedDriveAccessToken: string | null = null;
  let isSigningIn = false;

  function resolveChunkRef(path: VaultChunkPath) {
    if (path.scopeRef.scope === 'global') {
      return doc(activeDb, 'users', path.userId, 'global', path.chunkId);
    }
    return doc(
      activeDb,
      'users',
      path.userId,
      'cases',
      path.scopeRef.caseId,
      'chunks',
      path.chunkId,
    );
  }

  return {
    async connect(byoConfig?: ByoFirebasePublicConfig) {
      if (byoConfig) {
        if (isByoActive && activeApp !== hosted.app) {
          await deleteApp(activeApp);
        }
        byoCounter += 1;
        const byoOptions: FirebaseOptions = {
          apiKey: byoConfig.apiKey,
          authDomain: byoConfig.authDomain,
          projectId: byoConfig.projectId,
          appId: byoConfig.appId,
        };
        const byoApp = initializeApp(byoOptions, `byo-shokoban-${byoCounter}`);
        activeApp = byoApp;
        activeDb = byoConfig.firestoreDatabaseId
          ? getFirestore(byoApp, byoConfig.firestoreDatabaseId)
          : getFirestore(byoApp);
        activeAuth = getAuth(byoApp);
        isByoActive = true;
        cachedDriveAccessToken = null;
        return { projectId: byoConfig.projectId, isByo: true };
      }

      if (isByoActive && activeApp !== hosted.app) {
        await deleteApp(activeApp);
      }
      activeApp = hosted.app;
      activeDb = hosted.db;
      activeAuth = hosted.auth;
      isByoActive = false;
      cachedDriveAccessToken = null;
      return { projectId: hostedConfig.projectId, isByo: false };
    },

    async testConnection(): Promise<boolean> {
      try {
        await getDocFromServer(doc(activeDb, 'test', 'connection'));
        return true;
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          return false;
        }
        // permission-denied on /test/connection confirms live reachability
        return true;
      }
    },

    subscribeAuthState(onAuthChange: (snapshot: FirebaseAuthStateSnapshot) => void): () => void {
      return onAuthStateChanged(activeAuth, (user) => {
        if (!user) {
          cachedDriveAccessToken = null;
          onAuthChange({
            status: 'signed-out',
            user: null,
            driveAccessToken: null,
          });
          return;
        }
        const driveToken = isSigningIn || cachedDriveAccessToken ? cachedDriveAccessToken : null;
        const summary: FirebaseAuthUserSummary = {
          uid: user.uid,
          emailVerified: Boolean(user.emailVerified),
          email: user.email,
          displayName: user.displayName,
          driveAccessToken: driveToken,
        };
        onAuthChange({
          status: 'signed-in',
          user: summary,
          driveAccessToken: driveToken,
        });
      });
    },

    async signInWithGoogle(options?: FirebaseSignInOptions): Promise<FirebaseAuthUserSummary> {
      const provider = new GoogleAuthProvider();
      const shouldRequestDrive = options?.requestDriveScope ?? true;
      if (shouldRequestDrive) {
        for (const scope of GOOGLE_DRIVE_SCOPES) {
          provider.addScope(scope);
        }
      }
      try {
        isSigningIn = true;
        const result = await signInWithPopup(activeAuth, provider);
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          cachedDriveAccessToken = credential.accessToken;
        }
        return {
          uid: result.user.uid,
          emailVerified: Boolean(result.user.emailVerified),
          email: result.user.email,
          displayName: result.user.displayName,
          driveAccessToken: cachedDriveAccessToken,
        };
      } finally {
        isSigningIn = false;
      }
    },

    async signOut(): Promise<void> {
      cachedDriveAccessToken = null;
      await signOut(activeAuth);
    },

    async getInstanceOwnerLock(): Promise<InstanceOwnerLockState> {
      const ref = doc(activeDb, 'system', 'instanceConfig');
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        return { initialized: false, ownerUid: null, allowPublicSignup: false };
      }
      const data = snap.data() as { ownerUid?: string; allowPublicSignup?: boolean };
      return {
        initialized: true,
        ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : null,
        allowPublicSignup: Boolean(data.allowPublicSignup),
      };
    },

    async claimInstanceOwnerLock(ownerUid: string): Promise<InstanceOwnerLockState> {
      const ref = doc(activeDb, 'system', 'instanceConfig');
      await setDoc(ref, {
        ownerUid,
        allowPublicSignup: false,
        createdAt: serverTimestamp(),
      });
      return {
        initialized: true,
        ownerUid,
        allowPublicSignup: false,
      };
    },

    async writeChunkDoc(
      path: VaultChunkPath,
      payload: Readonly<Record<string, unknown>>,
    ): Promise<void> {
      const ref = resolveChunkRef(path);
      const envelope = payload.envelope as CascadeEnvelope;
      const scope = payload.scope as VaultScope;
      const caseId = scope === 'global' ? 'GLOBAL' : String(payload.caseId ?? '');
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {
          ownerId: String(payload.ownerId),
          scope,
          caseId,
          chunkType: String(payload.chunkType),
          revision: Number(payload.revision ?? 0),
          suite: envelope.suite,
          aadCanonical: envelope.aadCanonical,
          saltBase64: envelope.saltBase64,
          aesIvBase64: envelope.aesIvBase64,
          xchachaNonceBase64: envelope.xchachaNonceBase64,
          ciphertextBase64: envelope.ciphertextBase64,
          blockSize: envelope.blockSize,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          revision: Number(payload.revision ?? 0),
          suite: envelope.suite,
          aadCanonical: envelope.aadCanonical,
          saltBase64: envelope.saltBase64,
          aesIvBase64: envelope.aesIvBase64,
          xchachaNonceBase64: envelope.xchachaNonceBase64,
          ciphertextBase64: envelope.ciphertextBase64,
          blockSize: envelope.blockSize,
          updatedAt: serverTimestamp(),
        });
      }
    },

    async readChunkDoc(path: VaultChunkPath): Promise<FirestoreEncryptedChunkDoc | null> {
      const ref = resolveChunkRef(path);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        return null;
      }
      return toChunkDoc(snap.data() as RawStoredChunkData);
    },

    subscribeGlobalChunks(
      userId: string,
      onUpdate: (chunks: Readonly<Record<string, FirestoreEncryptedChunkDoc>>) => void,
      onError: (error: unknown) => void,
    ): () => void {
      const q = query(
        collection(activeDb, 'users', userId, 'global'),
        where('ownerId', '==', userId),
        limit(50),
      );
      return onSnapshot(
        q,
        (snap) => {
          const out: Record<string, FirestoreEncryptedChunkDoc> = {};
          snap.forEach((d) => {
            out[d.id] = toChunkDoc(d.data() as RawStoredChunkData);
          });
          onUpdate(out);
        },
        (error) => {
          onError(error);
        },
      );
    },

    subscribeCaseChunks(
      userId: string,
      caseId: string,
      onUpdate: (chunkId: string, doc: FirestoreEncryptedChunkDoc) => void,
      onError: (error: unknown) => void,
    ): () => void {
      const q = query(
        collection(activeDb, 'users', userId, 'cases', caseId, 'chunks'),
        where('ownerId', '==', userId),
        limit(50),
      );
      return onSnapshot(
        q,
        (snap) => {
          snap.forEach((d) => {
            onUpdate(d.id, toChunkDoc(d.data() as RawStoredChunkData));
          });
        },
        (error) => {
          onError(error);
        },
      );
    },

    async deleteCaseChunks(userId: string, caseId: string): Promise<number> {
      const q = query(
        collection(activeDb, 'users', userId, 'cases', caseId, 'chunks'),
        where('ownerId', '==', userId),
        limit(50),
      );
      const snaps = await getDocs(q);
      let deletedCount = 0;
      for (const d of snaps.docs) {
        await deleteDoc(d.ref);
        deletedCount += 1;
      }
      return deletedCount;
    },

    async createShareDoc(
      shareId: string,
      payload: Readonly<Record<string, unknown>>,
    ): Promise<void> {
      const spec = payload.spec as {
        caseId: string;
        permission: 'view-only' | 'download-allowed';
        maxViews: number;
        expiresAtIso: string;
        passcodeRequired: boolean;
      };
      const envelope = payload.envelope as CascadeEnvelope;
      const expiresAtMs = Date.parse(spec.expiresAtIso);
      await setDoc(doc(activeDb, 'shares', shareId), {
        ownerId: String(payload.ownerId),
        caseId: spec.caseId,
        permission: spec.permission,
        revoked: false,
        maxViews: spec.maxViews,
        viewCount: 0,
        expiresAt: Timestamp.fromMillis(Number.isFinite(expiresAtMs) ? expiresAtMs : 0),
        passcodeRequired: spec.passcodeRequired,
        suite: envelope.suite,
        aadCanonical: envelope.aadCanonical,
        saltBase64: envelope.saltBase64,
        aesIvBase64: envelope.aesIvBase64,
        xchachaNonceBase64: envelope.xchachaNonceBase64,
        ciphertextBase64: envelope.ciphertextBase64,
        blockSize: envelope.blockSize,
        createdAt: serverTimestamp(),
      });
    },

    async getShareDoc(shareId: string): Promise<StoredScopedShareRecord | null> {
      const snap = await getDoc(doc(activeDb, 'shares', shareId));
      if (!snap.exists()) {
        return null;
      }
      return toStoredShareRecord(shareId, snap.data() as RawStoredShareData);
    },

    async incrementShareViewCount(shareId: string, nextViewCount: number): Promise<void> {
      await updateDoc(doc(activeDb, 'shares', shareId), {
        viewCount: nextViewCount,
        lastAccessedAt: serverTimestamp(),
      });
    },

    async revokeShareDoc(shareId: string): Promise<void> {
      await updateDoc(doc(activeDb, 'shares', shareId), { revoked: true });
    },
  };
}
