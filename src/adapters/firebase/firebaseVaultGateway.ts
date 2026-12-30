/**
 * 実装 B-06: FirebaseVaultGateway
 * 参照IF定義書: docs/interfaces/B06-firebase-vault-gateway.md
 * 所属抽象層: pure-logic-boundary (adapters-firebase)
 */
import type {
  DomainError,
  DomainErrorCode,
  Result,
  VaultChunkPath,
} from '../../domain/common/contracts';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import { scopedSharePolicyEngine } from '../../domain/share/scopedSharePolicyEngine';
import type {
  FirebaseAuthUserSummary,
  FirebaseVaultGateway,
  FirebaseVaultGatewayDeps,
  FirestoreEncryptedChunkDoc,
} from './firebaseVaultGateway.contract';

const FIRESTORE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_CIPHERTEXT_BASE64_LEN = 750000;

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function mapFirebaseError(error: unknown, fallbackMessage: string): DomainError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  if (code.includes('permission-denied')) {
    return {
      code: 'AUTHORIZATION_DENIED',
      message: 'Firestore セキュリティルールによりアクセスが拒否されました。',
    };
  }
  if (code.includes('unauthenticated')) {
    return {
      code: 'AUTHENTICATION_FAILED',
      message: 'Firebase 認証セッションが無効です。再ログインしてください。',
    };
  }
  const messageLower = error instanceof Error ? error.message.toLowerCase() : '';
  if (
    code.includes('deadline-exceeded') ||
    (error instanceof Error && error.name === 'AbortError') ||
    messageLower.includes('timeout') ||
    messageLower.includes('deadline exceeded') ||
    messageLower.includes('deadline-exceeded')
  ) {
    return {
      code: 'TIMEOUT',
      message: 'Firebase 通信がタイムアウトしました。',
    };
  }
  return {
    code: 'EXTERNAL_IO_ERROR',
    message: fallbackMessage,
  };
}

function validateChunkPath(path: VaultChunkPath): Result<VaultChunkPath> {
  if (!FIRESTORE_ID_RE.test(path.userId) || !FIRESTORE_ID_RE.test(path.chunkId)) {
    return err(
      'INVALID_INPUT',
      'userId または chunkId が許可形式（1〜128文字の英数記号）に違反しています。',
    );
  }
  if (path.scopeRef.scope === 'case' && !FIRESTORE_ID_RE.test(path.scopeRef.caseId)) {
    return err('INVALID_INPUT', 'caseId が許可形式に違反しています。');
  }
  return ok(path);
}

export function createFirebaseVaultGateway(deps: FirebaseVaultGatewayDeps): FirebaseVaultGateway {
  const { sdk, clock } = deps;

  return {
    async connectDefaultOrByo(byoConfig) {
      if (byoConfig !== undefined) {
        const validated = vaultConfigPolicy.validateByoFirebaseConfig(byoConfig);
        if (!validated.ok) {
          return validated;
        }
        try {
          const connected = await sdk.connect(validated.value);
          return ok(connected);
        } catch (error) {
          return {
            ok: false,
            error: mapFirebaseError(error, 'BYO Firebase への接続に失敗しました。'),
          };
        }
      }

      try {
        const connected = await sdk.connect(undefined);
        return ok(connected);
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, '既定 Firebase への接続に失敗しました。'),
        };
      }
    },

    async testConnection() {
      try {
        const reachable = await sdk.testConnection();
        return ok({ reachable });
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, 'Firebase 接続テストに失敗しました。'),
        };
      }
    },

    subscribeAuthState(onAuthChange) {
      try {
        const unsubscribe = sdk.subscribeAuthState(onAuthChange);
        return ok(unsubscribe);
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, 'Firebase 認証状態購読の開始に失敗しました。'),
        };
      }
    },

    async signInWithGoogle(options) {
      try {
        const user = await sdk.signInWithGoogle(options);
        if (!user.emailVerified) {
          return err(
            'AUTHENTICATION_FAILED',
            'メール確認済みの Google アカウントのみ利用できます。',
          );
        }
        return ok(user);
      } catch (error) {
        return { ok: false, error: mapFirebaseError(error, 'Google ログインに失敗しました。') };
      }
    },

    async signOut(): Promise<Result<void>> {
      try {
        await sdk.signOut();
        return ok(undefined);
      } catch (error) {
        return { ok: false, error: mapFirebaseError(error, 'サインアウトに失敗しました。') };
      }
    },

    async readOrClaimOwnerLock(currentUser: FirebaseAuthUserSummary) {
      if (!FIRESTORE_ID_RE.test(currentUser.uid)) {
        return err('INVALID_INPUT', 'ユーザー UID の形式が不正です。');
      }
      if (!currentUser.emailVerified) {
        return err('AUTHENTICATION_FAILED', 'メール未確認アカウントでは金庫へアクセスできません。');
      }

      try {
        let state = await sdk.getInstanceOwnerLock();
        if (!state.initialized) {
          state = await sdk.claimInstanceOwnerLock(currentUser.uid);
        }

        const isAuthorizedTenant = state.allowPublicSignup || state.ownerUid === currentUser.uid;
        if (!isAuthorizedTenant) {
          return err(
            'OWNER_LOCK_MISMATCH',
            'このホスト環境はオーナー限定ロックされており、別アカウントからのアクセスは拒否されます。',
          );
        }

        return ok({ state, isAuthorizedTenant: true });
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, 'オーナーロック状態の取得・照合に失敗しました。'),
        };
      }
    },

    async writeEncryptedChunk(
      path: VaultChunkPath,
      doc: FirestoreEncryptedChunkDoc,
    ): Promise<Result<void>> {
      const pathRes = validateChunkPath(path);
      if (!pathRes.ok) {
        return pathRes;
      }
      if (doc.ownerId !== path.userId) {
        return err('INVALID_INPUT', 'doc.ownerId はパス上の userId と一致する必要があります。');
      }
      if (!Number.isInteger(doc.revision) || doc.revision < 0) {
        return err('INVALID_INPUT', 'revision は0以上の整数である必要があります。');
      }
      if (
        !doc.envelope ||
        doc.envelope.ciphertextBase64.length === 0 ||
        doc.envelope.ciphertextBase64.length > MAX_CIPHERTEXT_BASE64_LEN
      ) {
        return err(
          'INVALID_INPUT',
          `ciphertextBase64 は 1〜${MAX_CIPHERTEXT_BASE64_LEN} バイトの範囲である必要があります。`,
        );
      }

      try {
        await sdk.writeChunkDoc(path, {
          ownerId: doc.ownerId,
          scope: doc.scope,
          caseId: doc.caseId,
          chunkType: doc.chunkType,
          revision: doc.revision,
          envelope: doc.envelope,
        });
        return ok(undefined);
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, '暗号化チャンクの書込に失敗しました。'),
        };
      }
    },

    async readEncryptedChunk(path: VaultChunkPath) {
      const pathRes = validateChunkPath(path);
      if (!pathRes.ok) {
        return pathRes;
      }
      try {
        const doc = await sdk.readChunkDoc(path);
        return ok(doc);
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, '暗号化チャンクの読込に失敗しました。'),
        };
      }
    },

    subscribeGlobalChunks(userId, onUpdate, onError): Result<() => void> {
      if (!FIRESTORE_ID_RE.test(userId)) {
        return err('INVALID_INPUT', '購読対象の userId が不正です。');
      }
      try {
        const unsubscribe = sdk.subscribeGlobalChunks(userId, onUpdate, (rawError) => {
          onError(mapFirebaseError(rawError, 'グローバルチャンク購読中にエラーが発生しました。'));
        });
        return ok(unsubscribe);
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, 'グローバルチャンク購読の開始に失敗しました。'),
        };
      }
    },

    subscribeEncryptedChunks(userId, caseId, onUpdate, onError): Result<() => void> {
      if (!FIRESTORE_ID_RE.test(userId) || !FIRESTORE_ID_RE.test(caseId)) {
        return err('INVALID_INPUT', '購読対象の userId または caseId が不正です。');
      }
      try {
        const unsubscribe = sdk.subscribeCaseChunks(userId, caseId, onUpdate, (rawError) => {
          onError(mapFirebaseError(rawError, 'リアルタイム同期購読中にエラーが発生しました。'));
        });
        return ok(unsubscribe);
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, 'リアルタイム同期購読の開始に失敗しました。'),
        };
      }
    },

    async deleteCaseChunks(userId, caseId) {
      if (!FIRESTORE_ID_RE.test(userId) || !FIRESTORE_ID_RE.test(caseId)) {
        return err('INVALID_INPUT', '削除対象の userId または caseId が不正です。');
      }
      try {
        const deletedCount = await sdk.deleteCaseChunks(userId, caseId);
        return ok({ deletedCount });
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, '事案チャンクの一括削除に失敗しました。'),
        };
      }
    },

    async createScopedShare(shareId, ownerId, spec, envelope): Promise<Result<void>> {
      if (!FIRESTORE_ID_RE.test(ownerId) || shareId !== spec.shareId) {
        return err('INVALID_INPUT', 'ownerId または shareId の整合性が不正です。');
      }
      const specRes = scopedSharePolicyEngine.validateShareSpec(spec, clock.nowIso());
      if (!specRes.ok) {
        return specRes;
      }
      if (
        envelope.ciphertextBase64.length === 0 ||
        envelope.ciphertextBase64.length > MAX_CIPHERTEXT_BASE64_LEN
      ) {
        return err('INVALID_INPUT', '共有暗号文のサイズが許可上限を超過しています。');
      }

      try {
        await sdk.createShareDoc(shareId, {
          shareId,
          ownerId,
          spec: specRes.value,
          envelope,
          revoked: false,
          viewCount: 0,
        });
        return ok(undefined);
      } catch (error) {
        return { ok: false, error: mapFirebaseError(error, '限定共有の作成に失敗しました。') };
      }
    },

    async fetchAndIncrementScopedShare(shareId: string) {
      if (!FIRESTORE_ID_RE.test(shareId)) {
        return err('INVALID_INPUT', 'shareId の形式が不正です。');
      }

      try {
        const record = await sdk.getShareDoc(shareId);
        if (!record) {
          return err('NOT_FOUND', '指定された限定共有パッケージが見つかりません。');
        }

        const accessRes = scopedSharePolicyEngine.evaluateAccessState(
          {
            revoked: record.revoked,
            viewCount: record.viewCount,
            maxViews: record.spec.maxViews,
            expiresAtIso: record.spec.expiresAtIso,
          },
          clock.nowIso(),
        );
        if (!accessRes.ok) {
          return accessRes;
        }

        const nextViewCount = record.viewCount + 1;
        await sdk.incrementShareViewCount(shareId, nextViewCount);

        return ok({
          envelope: record.envelope,
          permission: record.spec.permission,
          remainingViewsAfterThis: Math.max(0, record.spec.maxViews - nextViewCount),
          passcodeRequired: record.spec.passcodeRequired,
          maxViews: record.spec.maxViews,
          viewCount: nextViewCount,
          expiresAtIso: record.spec.expiresAtIso,
        });
      } catch (error) {
        return {
          ok: false,
          error: mapFirebaseError(error, '限定共有パッケージの取得に失敗しました。'),
        };
      }
    },

    async revokeScopedShare(shareId: string): Promise<Result<void>> {
      if (!FIRESTORE_ID_RE.test(shareId)) {
        return err('INVALID_INPUT', 'shareId の形式が不正です。');
      }
      try {
        await sdk.revokeShareDoc(shareId);
        return ok(undefined);
      } catch (error) {
        return { ok: false, error: mapFirebaseError(error, '限定共有の失効処理に失敗しました。') };
      }
    },
  };
}
