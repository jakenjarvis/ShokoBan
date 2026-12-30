/**
 * Phase 4 (Red) テスト: B-06 FirebaseVaultGateway
 * SSOT: docs/interfaces/B06-firebase-vault-gateway.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (B-06)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  type CascadeEnvelope,
  CIPHER_SUITE_VERSION,
  type ClockPort,
  type VaultChunkPath,
} from '../../../domain/common/contracts';
import { createFirebaseVaultGateway } from '../firebaseVaultGateway';
import type {
  FirebaseAuthStateSnapshot,
  FirebaseSdkPort,
  FirebaseSignInOptions,
  FirestoreEncryptedChunkDoc,
  InstanceOwnerLockState,
  StoredScopedShareRecord,
} from '../firebaseVaultGateway.contract';

const FIXED_CLOCK: ClockPort = {
  nowIso: () => '2026-04-01T00:00:00.000Z',
  nowEpochMs: () => Date.parse('2026-04-01T00:00:00.000Z'),
};

function makeEnvelope(tag: string): CascadeEnvelope {
  return {
    suite: CIPHER_SUITE_VERSION,
    saltBase64: 'AAAAAAAAAAAAAAAAAAAAAA==',
    aesIvBase64: 'AAAAAAAAAAAAAAAA',
    xchachaNonceBase64: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    ciphertextBase64: btoa(`cipher-${tag}`),
    aadCanonical: `aad:${tag}`,
    blockSize: 4096,
  };
}

function createMockSdk(initialLock: InstanceOwnerLockState): FirebaseSdkPort {
  let lockState = initialLock;
  const chunks = new Map<string, FirestoreEncryptedChunkDoc>();
  const shares = new Map<string, StoredScopedShareRecord>();

  return {
    async connect(byoConfig) {
      return {
        projectId: byoConfig?.projectId ?? 'default-host-proj',
        isByo: byoConfig !== undefined,
      };
    },
    async testConnection() {
      return true;
    },
    subscribeAuthState(onAuthChange: (snapshot: FirebaseAuthStateSnapshot) => void) {
      onAuthChange({ status: 'signed-out', user: null, driveAccessToken: null });
      return () => {
        // 認証購読解除モック
      };
    },
    async signInWithGoogle(_options?: FirebaseSignInOptions) {
      return { uid: 'owner_uid_001', emailVerified: true };
    },
    async signOut() {
      // モック環境では状態破棄不要
    },
    async getInstanceOwnerLock() {
      return lockState;
    },
    async claimInstanceOwnerLock(ownerUid) {
      lockState = { initialized: true, ownerUid, allowPublicSignup: false };
      return lockState;
    },
    async writeChunkDoc(path, payload) {
      chunks.set(
        `${path.userId}/${path.scopeRef.scope}/${path.chunkId}`,
        payload as unknown as FirestoreEncryptedChunkDoc,
      );
    },
    async readChunkDoc(path) {
      return chunks.get(`${path.userId}/${path.scopeRef.scope}/${path.chunkId}`) ?? null;
    },
    subscribeGlobalChunks(_userId, _onUpdate, _onError) {
      return () => {
        // 共通購読解除モック
      };
    },
    subscribeCaseChunks(_userId, _caseId, _onUpdate, _onError) {
      return () => {
        // 購読解除モック
      };
    },
    async deleteCaseChunks(_userId, _caseId) {
      return 0;
    },
    async createShareDoc(shareId, payload) {
      shares.set(shareId, payload as unknown as StoredScopedShareRecord);
    },
    async getShareDoc(shareId) {
      return shares.get(shareId) ?? null;
    },
    async incrementShareViewCount(shareId, nextViewCount) {
      const existing = shares.get(shareId);
      if (existing) {
        shares.set(shareId, { ...existing, viewCount: nextViewCount });
      }
    },
    async revokeShareDoc(shareId) {
      const existing = shares.get(shareId);
      if (existing) {
        shares.set(shareId, { ...existing, revoked: true });
      }
    },
  };
}

describe('B-06: FirebaseVaultGateway', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] B06-C01: 初回オーナーロック取得・チャンク書込読込・限定共有作成/単調閲覧+1/失効を正常実行する', async () => {
      // Arrange
      const sdk = createMockSdk({ initialized: false, ownerUid: null, allowPublicSignup: false });
      const gateway = createFirebaseVaultGateway({ sdk, clock: FIXED_CLOCK });
      const path: VaultChunkPath = {
        userId: 'owner_uid_001',
        scopeRef: { scope: 'case', caseId: 'case_001' },
        chunkId: 'chunk_meta_001',
      };
      const shareId = 'share_1234567890abcdef_high_entropy';

      // Act
      const connRes = await gateway.connectDefaultOrByo();
      const loginRes = await gateway.signInWithGoogle();
      const claimRes = await gateway.readOrClaimOwnerLock({
        uid: 'owner_uid_001',
        emailVerified: true,
      });
      const writeRes = await gateway.writeEncryptedChunk(path, {
        ownerId: 'owner_uid_001',
        scope: 'case',
        caseId: 'case_001',
        chunkType: 'case-chunk',
        revision: 1,
        envelope: makeEnvelope('case_001'),
      });
      const readRes = await gateway.readEncryptedChunk(path);
      const createShareRes = await gateway.createScopedShare(
        shareId,
        'owner_uid_001',
        {
          shareId,
          caseId: 'case_001',
          title: '弁護士相談用',
          mode: 'firestore-link',
          permission: 'view-only',
          maxViews: 2,
          expiresAtIso: '2026-05-01T00:00:00.000Z',
          passcodeRequired: false,
        },
        makeEnvelope('share_001'),
      );
      const fetch1 = await gateway.fetchAndIncrementScopedShare(shareId);
      const fetch2 = await gateway.fetchAndIncrementScopedShare(shareId);
      const fetch3Exhausted = await gateway.fetchAndIncrementScopedShare(shareId);

      // Assert
      expect(connRes.ok && loginRes.ok && claimRes.ok && writeRes.ok && readRes.ok).toBe(true);
      if (claimRes.ok) {
        expect(claimRes.value.isAuthorizedTenant).toBe(true);
        expect(claimRes.value.state.ownerUid).toBe('owner_uid_001');
      }
      expect(createShareRes.ok && fetch1.ok && fetch2.ok).toBe(true);
      if (fetch1.ok && fetch2.ok) {
        expect(fetch1.value.remainingViewsAfterThis).toBe(1);
        expect(fetch2.value.remainingViewsAfterThis).toBe(0);
      }
      expect(fetch3Exhausted.ok).toBe(false);
      if (!fetch3Exhausted.ok) {
        expect(fetch3Exhausted.error.code).toBe('TERMINAL_STATE_LOCKED');
      }
    });

    it('[Confirmation] B06-C02: testConnection・subscribeAuthState・requestDriveScope・subscribeGlobalChunks・deleteCaseChunks を正常実行する', async () => {
      // Arrange
      const unsubAuth = vi.fn();
      const unsubGlobal = vi.fn();
      const signInSpy = vi.fn(async (options?: FirebaseSignInOptions) => ({
        uid: 'owner_uid_001',
        emailVerified: true,
        email: 'owner@example.com',
        driveAccessToken: options?.requestDriveScope ? 'ya29.ephemeral-ram-token' : null,
      }));
      const captured: {
        authCb: ((snapshot: FirebaseAuthStateSnapshot) => void) | null;
        globalCb: ((chunks: Readonly<Record<string, FirestoreEncryptedChunkDoc>>) => void) | null;
      } = { authCb: null, globalCb: null };

      const sdk: FirebaseSdkPort = {
        ...createMockSdk({
          initialized: true,
          ownerUid: 'owner_uid_001',
          allowPublicSignup: false,
        }),
        testConnection: vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false),
        subscribeAuthState(onAuthChange) {
          captured.authCb = onAuthChange;
          return unsubAuth;
        },
        signInWithGoogle: signInSpy,
        subscribeGlobalChunks(_userId, onUpdate) {
          captured.globalCb = onUpdate;
          return unsubGlobal;
        },
        deleteCaseChunks: vi.fn(async () => 4),
      };
      const gateway = createFirebaseVaultGateway({ sdk, clock: FIXED_CLOCK });
      const receivedAuth: FirebaseAuthStateSnapshot[] = [];
      const receivedGlobal: Array<Readonly<Record<string, FirestoreEncryptedChunkDoc>>> = [];

      // Act
      const reachTrue = await gateway.testConnection();
      const reachFalse = await gateway.testConnection();
      const authSub = gateway.subscribeAuthState((snap) => receivedAuth.push(snap));
      captured.authCb?.({ status: 'signed-out', user: null, driveAccessToken: null });
      captured.authCb?.({
        status: 'signed-in',
        user: { uid: 'owner_uid_001', emailVerified: true },
        driveAccessToken: 'ya29.ephemeral-ram-token',
      });
      if (authSub.ok) authSub.value();

      const loginRes = await gateway.signInWithGoogle({ requestDriveScope: true });
      const globalSub = gateway.subscribeGlobalChunks(
        'owner_uid_001',
        (chunks) => receivedGlobal.push(chunks),
        () => undefined,
      );
      captured.globalCb?.({
        vault_config: {
          ownerId: 'owner_uid_001',
          scope: 'global',
          caseId: 'global',
          chunkType: 'vault-config',
          revision: 2,
          envelope: makeEnvelope('global_cfg'),
        },
      });
      if (globalSub.ok) globalSub.value();

      const deleteRes = await gateway.deleteCaseChunks('owner_uid_001', 'case_2026_001');

      // Assert
      expect(reachTrue).toEqual({ ok: true, value: { reachable: true } });
      expect(reachFalse).toEqual({ ok: true, value: { reachable: false } });
      expect(authSub.ok).toBe(true);
      expect(unsubAuth).toHaveBeenCalledTimes(1);
      expect(receivedAuth).toHaveLength(2);
      expect(receivedAuth[0].status).toBe('signed-out');
      expect(receivedAuth[1].status).toBe('signed-in');
      expect(signInSpy).toHaveBeenCalledWith({ requestDriveScope: true });
      expect(loginRes.ok).toBe(true);
      if (loginRes.ok) {
        expect(loginRes.value.driveAccessToken).toBe('ya29.ephemeral-ram-token');
      }
      expect(globalSub.ok).toBe(true);
      expect(unsubGlobal).toHaveBeenCalledTimes(1);
      expect(receivedGlobal).toHaveLength(1);
      expect(deleteRes).toEqual({ ok: true, value: { deletedCount: 4 } });
    });

    it('[Confirmation] B06-C03: fetchAndIncrementScopedShare はインクリメント後の viewCount と残回数・属性を厳密一致で返す', async () => {
      // Arrange
      const sdk = createMockSdk({
        initialized: true,
        ownerUid: 'owner_uid_001',
        allowPublicSignup: false,
      });
      const gateway = createFirebaseVaultGateway({ sdk, clock: FIXED_CLOCK });
      const shareId = 'share_wave8_meta_0123456789abcdef';
      const expiresAtIso = '2026-06-15T12:00:00.000Z';

      const created = await gateway.createScopedShare(
        shareId,
        'owner_uid_001',
        {
          shareId,
          caseId: 'case_001',
          title: 'パスコード付き共有',
          mode: 'firestore-link',
          permission: 'download-allowed',
          maxViews: 3,
          expiresAtIso,
          passcodeRequired: true,
        },
        makeEnvelope('share_meta'),
      );
      expect(created.ok).toBe(true);

      // Act
      const r1 = await gateway.fetchAndIncrementScopedShare(shareId);
      const r2 = await gateway.fetchAndIncrementScopedShare(shareId);
      const r3 = await gateway.fetchAndIncrementScopedShare(shareId);

      // Assert
      expect(r1.ok && r2.ok && r3.ok).toBe(true);
      if (r1.ok && r2.ok && r3.ok) {
        expect(r1.value.viewCount).toBe(1);
        expect(r1.value.remainingViewsAfterThis).toBe(2);
        expect(r1.value.maxViews).toBe(3);
        expect(r1.value.passcodeRequired).toBe(true);
        expect(r1.value.expiresAtIso).toBe(expiresAtIso);
        expect(r1.value.permission).toBe('download-allowed');

        expect(r2.value.viewCount).toBe(2);
        expect(r2.value.remainingViewsAfterThis).toBe(1);

        expect(r3.value.viewCount).toBe(3);
        expect(r3.value.remainingViewsAfterThis).toBe(0);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・サイズ/ID制約・未検証メール・非オーナーロック・PermissionDenied', () => {
    it('[Falsification #2/#11] B06-F01: ID正規表現違反・ciphertextBase64>750000 は通信前に INVALID_INPUT を返す', async () => {
      // Arrange
      const writeSpy = vi.fn();
      const sdk: FirebaseSdkPort = {
        ...createMockSdk({
          initialized: true,
          ownerUid: 'owner_uid_001',
          allowPublicSignup: false,
        }),
        writeChunkDoc: writeSpy,
      };
      const gateway = createFirebaseVaultGateway({ sdk, clock: FIXED_CLOCK });

      // Act
      const badId = await gateway.writeEncryptedChunk(
        { userId: 'owner_uid_001', scopeRef: { scope: 'global' }, chunkId: 'bad/id..!' },
        {
          ownerId: 'owner_uid_001',
          scope: 'global',
          caseId: 'global',
          chunkType: 'vault-config',
          revision: 1,
          envelope: makeEnvelope('bad'),
        },
      );
      const oversized = await gateway.writeEncryptedChunk(
        { userId: 'owner_uid_001', scopeRef: { scope: 'global' }, chunkId: 'valid_chunk' },
        {
          ownerId: 'owner_uid_001',
          scope: 'global',
          caseId: 'global',
          chunkType: 'vault-config',
          revision: 1,
          envelope: { ...makeEnvelope('big'), ciphertextBase64: 'A'.repeat(750001) },
        },
      );

      // Assert
      expect(badId.ok).toBe(false);
      if (!badId.ok) expect(badId.error.code).toBe('INVALID_INPUT');
      expect(oversized.ok).toBe(false);
      if (!oversized.ok) expect(oversized.error.code).toBe('INVALID_INPUT');
      expect(writeSpy).not.toHaveBeenCalled();
    });

    it('[Falsification #11] B06-F02: emailVerified=false・非オーナーロック・Firestore permission-denied を厳格拒否する', async () => {
      // Arrange
      const sdk: FirebaseSdkPort = {
        ...createMockSdk({
          initialized: true,
          ownerUid: 'owner_uid_001',
          allowPublicSignup: false,
        }),
        async readChunkDoc() {
          const err = new Error('Missing or insufficient permissions');
          (err as { code?: string }).code = 'permission-denied';
          throw err;
        },
      };
      const gateway = createFirebaseVaultGateway({ sdk, clock: FIXED_CLOCK });

      // Act
      const unverified = await gateway.readOrClaimOwnerLock({
        uid: 'owner_uid_001',
        emailVerified: false,
      });
      const intruder = await gateway.readOrClaimOwnerLock({
        uid: 'intruder_uid_999',
        emailVerified: true,
      });
      const denied = await gateway.readEncryptedChunk({
        userId: 'owner_uid_001',
        scopeRef: { scope: 'global' },
        chunkId: 'vault_cfg',
      });

      // Assert
      expect(unverified.ok).toBe(false);
      if (!unverified.ok) expect(unverified.error.code).toBe('AUTHENTICATION_FAILED');

      expect(intruder.ok).toBe(false);
      if (!intruder.ok) expect(intruder.error.code).toBe('OWNER_LOCK_MISMATCH');

      expect(denied.ok).toBe(false);
      if (!denied.ok) expect(denied.error.code).toBe('AUTHORIZATION_DENIED');
    });

    const invalidIds = ['', '   ', '../escape', 'a/b', 'x'.repeat(129)];

    it.each(invalidIds)(
      '[Falsification #1/#2/#11] B06-F03: subscribeGlobalChunks / deleteCaseChunks は不正 ID (%j) を通信前に INVALID_INPUT で拒否する',
      async (badId) => {
        // Arrange
        const subSpy = vi.fn(() => () => undefined);
        const delSpy = vi.fn(async () => 0);
        const sdk: FirebaseSdkPort = {
          ...createMockSdk({
            initialized: true,
            ownerUid: 'owner_uid_001',
            allowPublicSignup: false,
          }),
          subscribeGlobalChunks: subSpy,
          deleteCaseChunks: delSpy,
        };
        const gateway = createFirebaseVaultGateway({ sdk, clock: FIXED_CLOCK });

        // Act
        const subRes = gateway.subscribeGlobalChunks(
          badId,
          () => undefined,
          () => undefined,
        );
        const delBadUser = await gateway.deleteCaseChunks(badId, 'case_001');
        const delBadCase = await gateway.deleteCaseChunks('owner_uid_001', badId);

        // Assert
        expect(subRes.ok).toBe(false);
        if (!subRes.ok) expect(subRes.error.code).toBe('INVALID_INPUT');
        expect(delBadUser.ok).toBe(false);
        if (!delBadUser.ok) expect(delBadUser.error.code).toBe('INVALID_INPUT');
        expect(delBadCase.ok).toBe(false);
        if (!delBadCase.ok) expect(delBadCase.error.code).toBe('INVALID_INPUT');
        expect(subSpy).not.toHaveBeenCalled();
        expect(delSpy).not.toHaveBeenCalled();
      },
    );

    it('[Falsification #6/#8/#9] B06-F04: testConnection・subscribeAuthState・deleteCaseChunks の例外を正規 DomainError へ安全変換する', async () => {
      // Arrange
      const timeoutErr = new Error('Request deadline exceeded timeout');
      const permErr = Object.assign(new Error('Permission denied'), { code: 'permission-denied' });
      const sdk: FirebaseSdkPort = {
        ...createMockSdk({
          initialized: true,
          ownerUid: 'owner_uid_001',
          allowPublicSignup: false,
        }),
        testConnection: vi
          .fn()
          .mockRejectedValueOnce(timeoutErr)
          .mockRejectedValueOnce(new Error('Network offline')),
        subscribeAuthState() {
          throw new Error('Auth listener initialization failed');
        },
        deleteCaseChunks: vi
          .fn()
          .mockRejectedValueOnce(permErr)
          .mockRejectedValueOnce(new Error('Firestore unavailable')),
      };
      const gateway = createFirebaseVaultGateway({ sdk, clock: FIXED_CLOCK });

      // Act
      const t1 = await gateway.testConnection();
      const t2 = await gateway.testConnection();
      const authSub = gateway.subscribeAuthState(() => undefined);
      const d1 = await gateway.deleteCaseChunks('owner_uid_001', 'case_001');
      const d2 = await gateway.deleteCaseChunks('owner_uid_001', 'case_001');

      // Assert
      expect(t1.ok).toBe(false);
      if (!t1.ok) expect(t1.error.code).toBe('TIMEOUT');

      expect(t2.ok).toBe(false);
      if (!t2.ok) expect(t2.error.code).toBe('EXTERNAL_IO_ERROR');

      expect(authSub.ok).toBe(false);
      if (!authSub.ok) expect(authSub.error.code).toBe('EXTERNAL_IO_ERROR');

      expect(d1.ok).toBe(false);
      if (!d1.ok) expect(d1.error.code).toBe('AUTHORIZATION_DENIED');

      expect(d2.ok).toBe(false);
      if (!d2.ok) expect(d2.error.code).toBe('EXTERNAL_IO_ERROR');
    });
  });
});
