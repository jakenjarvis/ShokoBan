import { describe, expect, it, vi } from 'vitest';
import type { CryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient.contract';
import type { FirebaseVaultGateway } from '../../adapters/firebase/firebaseVaultGateway.contract';
import type {
  IndexedDbVaultStore,
  StoredEncryptedChunkRecord,
} from '../../adapters/storage/indexedDbVaultStore.contract';
import {
  type CascadeEnvelope,
  CIPHER_SUITE_VERSION,
  type ClockPort,
  type CsprngPort,
} from '../../domain/common/contracts';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import { cascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher';
import { keyHierarchyEngine } from '../../domain/crypto/keyHierarchyEngine';
import type { UnlockedKeyRing } from '../../domain/crypto/keyHierarchyEngine.contract';
import { createVaultSessionOrchestrator } from '../vaultSessionOrchestrator';
import type { WorkspaceUiFeedbackOrchestrator } from '../workspaceUiFeedbackOrchestrator.contract';

function createDeterministicRng(seed = 17): CsprngPort {
  let state = seed;
  return {
    randomBytes(length: number): Uint8Array {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) {
        state = (state * 1103515245 + 12345) & 0x7fffffff;
        out[i] = state & 0xff;
      }
      return out;
    },
  };
}

function createFakeClock(initialMs = 1_700_000_000_000): {
  clock: ClockPort;
  advanceMs: (ms: number) => void;
} {
  let now = initialMs;
  return {
    clock: {
      nowEpochMs: () => now,
      nowIso: () => new Date(now).toISOString(),
    },
    advanceMs: (ms: number) => {
      now += ms;
    },
  };
}

function createInMemoryIdb(): {
  store: IndexedDbVaultStore;
  chunks: Map<string, StoredEncryptedChunkRecord>;
} {
  const chunks = new Map<string, StoredEncryptedChunkRecord>();
  const store: IndexedDbVaultStore = {
    putChunk: vi.fn(async (record: StoredEncryptedChunkRecord) => {
      chunks.set(record.key, record);
      return { ok: true as const, value: undefined };
    }),
    getChunk: vi.fn(async (key: string) => ({
      ok: true as const,
      value: chunks.get(key) ?? null,
    })),
    listKeysByPrefix: vi.fn(async (prefix: string) => ({
      ok: true as const,
      value: [...chunks.keys()].filter((k) => k.startsWith(prefix)),
    })),
    deleteChunk: vi.fn(async (key: string) => {
      chunks.delete(key);
      return { ok: true as const, value: undefined };
    }),
    putEncryptedBlob: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getEncryptedBlob: vi.fn(async () => ({ ok: true as const, value: null })),
    deleteEncryptedBlob: vi.fn(async () => ({ ok: true as const, value: undefined })),
    putPublicLawCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getPublicLawCache: vi.fn(async () => ({ ok: true as const, value: null })),
    listPublicLawCache: vi.fn(async () => ({ ok: true as const, value: [] })),
    deletePublicLawCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    clearPublicLawCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    putEgovCacheEntry: vi.fn(async () => ({ ok: true as const, value: undefined })),
    getEgovCacheEntry: vi.fn(async () => ({ ok: true as const, value: null })),
    listEgovCacheEntries: vi.fn(async () => ({ ok: true as const, value: [] })),
    deleteEgovCacheEntry: vi.fn(async () => ({ ok: true as const, value: undefined })),
    clearEgovCache: vi.fn(async () => ({ ok: true as const, value: undefined })),
    estimateStorageQuota: vi.fn(async () => ({
      ok: true as const,
      value: { usageBytes: 0, quotaBytes: 100_000_000 },
    })),
    clearAllLocalData: vi.fn(async () => {
      chunks.clear();
      return { ok: true as const, value: undefined };
    }),
  };
  return { store, chunks };
}

function createMockUiFeedback(): WorkspaceUiFeedbackOrchestrator {
  return {
    getState: vi.fn(() => ({
      displayMode: 'real-name' as const,
      fontSize: 'medium-16' as const,
      rootFontPx: 16 as const,
      theme: 'system' as const,
      activeTasks: [],
      pendingConfirmDialog: null,
      safeDocumentTitle: '証拠番',
      temporarilyRevealedEvidenceIds: [],
      quickActionSheetOpen: false,
      pendingQuickAction: null,
    })),
    setNameDisplayMode: vi.fn(),
    evaluateThumbnailShield: vi.fn(() => ({
      mustBlur: false,
      reason: null,
    })),
    revealThumbnailTemporarily: vi.fn(),
    setFontSize: vi.fn(() => ({ ok: true as const, value: undefined })),
    setTheme: vi.fn(),
    beginTask: vi.fn(),
    updateTaskProgress: vi.fn(),
    finishTask: vi.fn(),
    runTrackedTask: vi.fn(async (_rawLabel, executor) => executor(() => undefined)),
    dismissFinishedTasks: vi.fn(),
    requestConfirmation: vi.fn(),
    dismissConfirmation: vi.fn(),
    listQuickActions: vi.fn(() => []),
    openQuickActionSheet: vi.fn(),
    closeQuickActionSheet: vi.fn(),
    triggerQuickAction: vi.fn(),
    consumePendingQuickAction: vi.fn(() => null),
  };
}

function createDeterministicCryptoWorker(): CryptoWorkerClient {
  const rng = createDeterministicRng(73);
  return {
    deriveMvkAsync: vi.fn(async (passphrase: string, salt: Uint8Array) => {
      const mvk = new Uint8Array(32);
      for (let i = 0; i < 32; i += 1) {
        const ch = passphrase.charCodeAt(i % Math.max(1, passphrase.length));
        mvk[i] = (ch ^ (salt[i % salt.length] ?? 0) ^ (i * 13)) & 0xff;
      }
      return { ok: true as const, value: mvk };
    }),
    encryptBytesAsync: vi.fn(async (plaintext: Uint8Array, key: Uint8Array, aad) =>
      cascadeAeadCipher.encryptCascade(plaintext, key, aad, rng),
    ),
    decryptBytesAsync: vi.fn(async (envelope: CascadeEnvelope, key: Uint8Array, expectedAad) =>
      cascadeAeadCipher.decryptCascade(envelope, key, expectedAad),
    ),
    computeDualHashAsync: vi.fn(async () => ({
      ok: true as const,
      value: { sha256: 'a'.repeat(64), sha512: 'b'.repeat(128) },
    })),
    terminateWorker: vi.fn(),
  };
}

function createMockFirebaseGateway(options?: {
  uid?: string;
  emailVerified?: boolean;
  isAuthorizedTenant?: boolean;
}): FirebaseVaultGateway {
  const uid = options?.uid ?? 'owner-uid-001';
  const emailVerified = options?.emailVerified ?? true;
  const isAuthorizedTenant = options?.isAuthorizedTenant ?? true;
  return {
    connectDefaultOrByo: vi.fn(async (byo) => ({
      ok: true as const,
      value: { projectId: byo?.projectId ?? 'hosted-proj', isByo: Boolean(byo) },
    })),
    testConnection: vi.fn(async () => ({ ok: true as const, value: { reachable: true } })),
    subscribeAuthState: vi.fn(() => ({ ok: true as const, value: () => undefined })),
    signInWithGoogle: vi.fn(async () => ({
      ok: true as const,
      value: { uid, emailVerified },
    })),
    signOut: vi.fn(async () => ({ ok: true as const, value: undefined })),
    readOrClaimOwnerLock: vi.fn(async () => ({
      ok: true as const,
      value: {
        state: { initialized: true, ownerUid: 'owner-uid-001', allowPublicSignup: false },
        isAuthorizedTenant,
      },
    })),
    writeEncryptedChunk: vi.fn(async () => ({ ok: true as const, value: undefined })),
    readEncryptedChunk: vi.fn(async () => ({ ok: true as const, value: null })),
    subscribeGlobalChunks: vi.fn(() => ({ ok: true as const, value: () => undefined })),
    subscribeEncryptedChunks: vi.fn(() => ({ ok: true as const, value: () => undefined })),
    deleteCaseChunks: vi.fn(async () => ({ ok: true as const, value: { deletedCount: 0 } })),
    createScopedShare: vi.fn(async () => ({ ok: true as const, value: undefined })),
    fetchAndIncrementScopedShare: vi.fn(async () => ({
      ok: false as const,
      error: { code: 'NOT_FOUND' as const, message: 'not found' },
    })),
    revokeScopedShare: vi.fn(async () => ({ ok: true as const, value: undefined })),
  };
}

describe('O-01 VaultSessionOrchestrator (Phase 4 Red)', () => {
  it('O01-C01: switches operation modes (A/B/C-1/C-2) and never calls B-06 in Mode A', async () => {
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const firebaseGateway = createMockFirebaseGateway();
    const uiFeedback = createMockUiFeedback();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway,
      uiFeedback,
      clock,
      csprng: createDeterministicRng(),
    });

    const modeA = await orchestrator.selectOperationMode({ mode: 'mode-a-local' });
    expect(modeA.ok).toBe(true);
    if (modeA.ok) {
      expect(modeA.value.operationMode).toBe('mode-a-local');
    }
    expect(firebaseGateway.connectDefaultOrByo).toHaveBeenCalledTimes(0);

    const modeB = await orchestrator.selectOperationMode({ mode: 'mode-b-byo-cloud' });
    expect(modeB.ok).toBe(true);
    if (modeB.ok) {
      expect(modeB.value.operationMode).toBe('mode-b-byo-cloud');
    }

    const modeC1 = await orchestrator.selectOperationMode({
      mode: 'mode-c1-byo-firebase',
      byoFirebase: {
        apiKey: 'AIzaSyDummyPublicKeyForTesting123456',
        authDomain: 'my-vault.firebaseapp.com',
        projectId: 'my-vault-proj',
        appId: '1:123456:web:abcdef',
      },
    });
    expect(modeC1.ok).toBe(true);
    if (modeC1.ok) {
      expect(modeC1.value.operationMode).toBe('mode-c1-byo-firebase');
    }

    const modeC2 = await orchestrator.selectOperationMode({ mode: 'mode-c2-owner-firebase' });
    expect(modeC2.ok).toBe(true);
    if (modeC2.ok) {
      expect(modeC2.value.operationMode).toBe('mode-c2-owner-firebase');
    }
  });

  it('O01-C02: initializes new vault with 24 words, locks, unlocks, recovers with 24 words, and pairs O-05 tasks', async () => {
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const uiFeedback = createMockUiFeedback();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback,
      clock,
      csprng: createDeterministicRng(42),
    });

    const initRes = await orchestrator.initializeNewVault('Strong-Passphrase-2026!');
    expect(initRes.ok).toBe(true);
    if (!initRes.ok) return;
    expect(initRes.value.recoveryWords).toHaveLength(24);

    const unlockedState = orchestrator.getState();
    expect(unlockedState.status).toBe('unlocked');
    if (unlockedState.status === 'unlocked') {
      expect(unlockedState.tenantUid.length).toBeGreaterThan(0);
    }

    orchestrator.lockVaultImmediately();
    expect(orchestrator.getState().status).toBe('locked');

    const unlockRes = await orchestrator.unlockVault('Strong-Passphrase-2026!');
    expect(unlockRes.ok).toBe(true);
    expect(orchestrator.getState().status).toBe('unlocked');

    orchestrator.lockVaultImmediately();
    const recoverRes = await orchestrator.recoverVaultWith24Words(
      initRes.value.recoveryWords.join(' '),
      'Recovered-New-Pass-2026!',
    );
    expect(recoverRes.ok).toBe(true);
    expect(orchestrator.getState().status).toBe('unlocked');
    expect(vi.mocked(uiFeedback.beginTask).mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(vi.mocked(uiFeedback.finishTask).mock.calls.length).toBe(
      vi.mocked(uiFeedback.beginTask).mock.calls.length,
    );
  });

  it('O01-C03: rewraps MVK on changePassphrase and auto-locks with zeroizeKeyRing after timeout', async () => {
    const { clock, advanceMs } = createFakeClock(1_700_000_000_000);
    const { store } = createInMemoryIdb();
    const zeroizeSpy = vi.spyOn(keyHierarchyEngine, 'zeroizeKeyRing');
    const clearSearchSpy = vi.fn();

    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(99),
      initialAutoLockMinutes: 15,
      onClearSearchIndex: clearSearchSpy,
    });

    const initRes = await orchestrator.initializeNewVault('Initial-Secret-Pass-1!');
    expect(initRes.ok).toBe(true);

    const changeRes = await orchestrator.changePassphrase(
      'Initial-Secret-Pass-1!',
      'Updated-Secret-Pass-2!',
    );
    expect(changeRes.ok).toBe(true);

    orchestrator.recordUserActivity(clock.nowEpochMs());
    advanceMs(10 * 60_000);
    expect(orchestrator.evaluateAutoLock(clock.nowEpochMs())).toBe(false);
    expect(orchestrator.getState().status).toBe('unlocked');

    advanceMs(5 * 60_000);
    expect(orchestrator.evaluateAutoLock(clock.nowEpochMs())).toBe(true);
    expect(orchestrator.getState().status).toBe('locked');
    expect(zeroizeSpy).toHaveBeenCalled();
    expect(clearSearchSpy).toHaveBeenCalled();
    zeroizeSpy.mockRestore();
  });

  it('O01-F01: blocks non-owner login in Mode C-2 with owner-lock-blocked and OWNER_LOCK_MISMATCH', async () => {
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const firebaseGateway = createMockFirebaseGateway({
      uid: 'intruder-uid-999',
      emailVerified: true,
      isAuthorizedTenant: false,
    });

    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway,
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(),
      initialOperationMode: 'mode-c2-owner-firebase',
    });

    const signInRes = await orchestrator.signInAndVerifyOwnerLock();
    expect(signInRes.ok).toBe(false);
    if (!signInRes.ok) {
      expect(signInRes.error.code).toBe('OWNER_LOCK_MISMATCH');
    }
    const state = orchestrator.getState();
    expect(state.status).toBe('owner-lock-blocked');
    if (state.status === 'owner-lock-blocked') {
      expect(state.attemptedUid).toBe('intruder-uid-999');
      expect(state.blockedReasonCode).toBe('OWNER_LOCK_MISMATCH');
    }
    expect(firebaseGateway.readEncryptedChunk).toHaveBeenCalledTimes(0);
    expect(store.getChunk).toHaveBeenCalledTimes(0);
  });

  it('O01-F02: transitions back to locked and finishes O-05 task with failure if B-01 fails during unlockVault', async () => {
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const cryptoWorker = createDeterministicCryptoWorker();
    const uiFeedback = createMockUiFeedback();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker,
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback,
      clock,
      csprng: createDeterministicRng(),
    });

    const initRes = await orchestrator.initializeNewVault('Good-Passphrase-2026!');
    expect(initRes.ok).toBe(true);
    orchestrator.lockVaultImmediately();

    vi.mocked(cryptoWorker.deriveMvkAsync).mockResolvedValueOnce({
      ok: false,
      error: { code: 'TIMEOUT', message: 'worker timed out' },
    });

    const unlockRes = await orchestrator.unlockVault('Good-Passphrase-2026!');
    expect(unlockRes.ok).toBe(false);
    if (!unlockRes.ok) {
      expect(unlockRes.error.code).toBe('TIMEOUT');
    }
    expect(orchestrator.getState().status).toBe('locked');
    expect(uiFeedback.finishTask).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ ok: false }),
    );
  });

  it('O01-F03: guarantees strictly zero B-06 Firebase calls throughout Mode A lifecycle', async () => {
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const firebaseGateway = createMockFirebaseGateway();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway,
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(),
      initialOperationMode: 'mode-a-local',
    });

    expect((await orchestrator.initializeNewVault('Local-Only-Pass-1!')).ok).toBe(true);
    orchestrator.lockVaultImmediately();
    expect((await orchestrator.unlockVault('Local-Only-Pass-1!')).ok).toBe(true);
    expect(
      (await orchestrator.changePassphrase('Local-Only-Pass-1!', 'Local-Only-Pass-2!')).ok,
    ).toBe(true);

    expect(firebaseGateway.connectDefaultOrByo).toHaveBeenCalledTimes(0);
    expect(firebaseGateway.signInWithGoogle).toHaveBeenCalledTimes(0);
    expect(firebaseGateway.readOrClaimOwnerLock).toHaveBeenCalledTimes(0);
    expect(firebaseGateway.writeEncryptedChunk).toHaveBeenCalledTimes(0);
    expect(firebaseGateway.readEncryptedChunk).toHaveBeenCalledTimes(0);
  });

  it('[Confirmation] O01-C04: initializeNewVault applies custom Argon2id & autoLockMinutes options and exposes getActiveArgon2Params synchronously', async () => {
    // Arrange
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(55),
    });

    // Assert before init
    expect(orchestrator.getActiveArgon2Params()).toBeNull();

    // Act
    const initRes = await orchestrator.initializeNewVault('Custom-Vault-Pass-2026!', {
      argon2Params: { memoryKiB: 131072, iterations: 5, parallelism: 2 },
      autoLockMinutes: 30,
    });

    // Assert
    expect(initRes.ok).toBe(true);
    if (!initRes.ok) return;
    expect(initRes.value.recoveryWords).toHaveLength(24);
    expect(initRes.value.appliedArgon2Params).toEqual({
      memoryKiB: 131072,
      iterations: 5,
      parallelism: 2,
    });
    expect(initRes.value.appliedAutoLockMinutes).toBe(30);
    expect(orchestrator.getState().autoLockMinutes).toBe(30);
    expect(orchestrator.getActiveArgon2Params()).toEqual({
      memoryKiB: 131072,
      iterations: 5,
      parallelism: 2,
    });
  });

  it('[Confirmation] O01-C05: updateArgon2Parameters re-wraps MVK only with new params, preserves unrelated chunks, allows re-unlock, and pairs O-05 tasks', async () => {
    // Arrange
    const { clock } = createFakeClock();
    const { store, chunks } = createInMemoryIdb();
    const uiFeedback = createMockUiFeedback();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback,
      clock,
      csprng: createDeterministicRng(88),
    });

    const initRes = await orchestrator.initializeNewVault('Rewrap-Passphrase-2026!');
    expect(initRes.ok).toBe(true);
    const sentinelEnvelope: CascadeEnvelope = {
      suite: CIPHER_SUITE_VERSION,
      saltBase64: 'c2FsdA==',
      aesIvBase64: 'aW5uZXI=',
      xchachaNonceBase64: 'b3V0ZXI=',
      ciphertextBase64: 'dW50b3VjaGVkLWNhc2UtZGF0YQ==',
      aadCanonical: 'aad-sentinel',
      blockSize: 256,
    };
    await store.putChunk({
      key: 'case/case-1/evidence/E-001',
      revision: 1,
      envelope: sentinelEnvelope,
      updatedAtIso: clock.nowIso(),
    });
    const beforeBeginCalls = vi.mocked(uiFeedback.beginTask).mock.calls.length;

    // Act
    const updateRes = await orchestrator.updateArgon2Parameters('Rewrap-Passphrase-2026!', {
      memoryKiB: 131072,
      iterations: 4,
      parallelism: 2,
    });

    // Assert
    expect(updateRes).toEqual({
      ok: true,
      value: {
        appliedArgon2Params: { memoryKiB: 131072, iterations: 4, parallelism: 2 },
      },
    });
    expect(orchestrator.getActiveArgon2Params()).toEqual({
      memoryKiB: 131072,
      iterations: 4,
      parallelism: 2,
    });
    expect(chunks.get('case/case-1/evidence/E-001')?.envelope).toEqual(sentinelEnvelope);
    expect(vi.mocked(uiFeedback.beginTask).mock.calls.length).toBe(beforeBeginCalls + 1);
    expect(vi.mocked(uiFeedback.finishTask).mock.calls.length).toBe(
      vi.mocked(uiFeedback.beginTask).mock.calls.length,
    );

    orchestrator.lockVaultImmediately();
    const unlockRes = await orchestrator.unlockVault('Rewrap-Passphrase-2026!');
    expect(unlockRes.ok).toBe(true);
    expect(orchestrator.getActiveArgon2Params()).toEqual({
      memoryKiB: 131072,
      iterations: 4,
      parallelism: 2,
    });
  });

  it('[Confirmation] O01-C06: updateAutoLockMinutes updates threshold across states and immediately applies to evaluateAutoLock', async () => {
    // Arrange
    const { clock, advanceMs } = createFakeClock(1_700_000_000_000);
    const { store } = createInMemoryIdb();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(33),
      initialAutoLockMinutes: 15,
    });

    // Act & Assert in uninitialized state
    expect(orchestrator.updateAutoLockMinutes(10)).toEqual({ ok: true, value: 10 });
    expect(orchestrator.getState().autoLockMinutes).toBe(10);

    // Init & shorten to 5 minutes while unlocked
    expect((await orchestrator.initializeNewVault('AutoLock-Pass-2026!')).ok).toBe(true);
    expect(orchestrator.updateAutoLockMinutes(5)).toEqual({ ok: true, value: 5 });
    expect(orchestrator.getState().autoLockMinutes).toBe(5);

    orchestrator.recordUserActivity(clock.nowEpochMs());
    advanceMs(4 * 60_000);
    expect(orchestrator.evaluateAutoLock(clock.nowEpochMs())).toBe(false);

    advanceMs(1 * 60_000);
    expect(orchestrator.evaluateAutoLock(clock.nowEpochMs())).toBe(true);
    expect(orchestrator.getState().status).toBe('locked');
  });

  it.each([
    ['autoLockMinutes=0', { autoLockMinutes: 0 }],
    ['autoLockMinutes=121', { autoLockMinutes: 121 }],
    ['weak memoryKiB=16384', { argon2Params: { memoryKiB: 16384 } }],
    ['weak iterations=2', { argon2Params: { iterations: 2 } }],
  ] as const)(
    '[Falsification #2/#7] O01-F04: initializeNewVault rejects %s before Worker/IDB invocation',
    async (_label, options) => {
      // Arrange
      const { clock } = createFakeClock();
      const { store } = createInMemoryIdb();
      const cryptoWorker = createDeterministicCryptoWorker();
      const orchestrator = createVaultSessionOrchestrator({
        keyHierarchy: keyHierarchyEngine,
        vaultConfigPolicy,
        cryptoWorker,
        indexedDbStore: store,
        firebaseGateway: createMockFirebaseGateway(),
        uiFeedback: createMockUiFeedback(),
        clock,
        csprng: createDeterministicRng(),
      });

      // Act
      const res = await orchestrator.initializeNewVault('Strong-Passphrase-2026!', options);

      // Assert
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
      }
      expect(cryptoWorker.deriveMvkAsync).toHaveBeenCalledTimes(0);
      expect(store.putChunk).toHaveBeenCalledTimes(0);
      expect(orchestrator.getState().status).toBe('uninitialized');
    },
  );

  it('[Falsification #1/#2/#9/#10] O01-F05: updateArgon2Parameters rejects locked state, blank passphrase, and out-of-bounds params before Worker call', async () => {
    // Arrange
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const cryptoWorker = createDeterministicCryptoWorker();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker,
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(),
    });

    // Act & Assert: uninitialized -> AUTHORIZATION_DENIED
    const lockedRes = await orchestrator.updateArgon2Parameters('Valid-Pass-2026!', {
      memoryKiB: 65536,
      iterations: 3,
      parallelism: 1,
    });
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) {
      expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');
    }

    // Unlock vault, then reset Worker spy count
    expect((await orchestrator.initializeNewVault('Valid-Pass-2026!')).ok).toBe(true);
    vi.mocked(cryptoWorker.deriveMvkAsync).mockClear();

    // Blank passphrase -> INVALID_INPUT (0 Worker calls)
    const blankRes = await orchestrator.updateArgon2Parameters('   ', {
      memoryKiB: 65536,
      iterations: 3,
      parallelism: 1,
    });
    expect(blankRes.ok).toBe(false);
    if (!blankRes.ok) {
      expect(blankRes.error.code).toBe('INVALID_INPUT');
    }

    // Weak / over-max params -> INVALID_INPUT (0 Worker calls)
    for (const invalidParams of [
      { memoryKiB: 16384, iterations: 3, parallelism: 1 },
      { memoryKiB: 262145, iterations: 3, parallelism: 1 },
    ]) {
      const boundsRes = await orchestrator.updateArgon2Parameters(
        'Valid-Pass-2026!',
        invalidParams,
      );
      expect(boundsRes.ok).toBe(false);
      if (!boundsRes.ok) {
        expect(boundsRes.error.code).toBe('INVALID_INPUT');
      }
    }
    expect(cryptoWorker.deriveMvkAsync).toHaveBeenCalledTimes(0);
  });

  it('[Falsification #6/#7/#8/#11] O01-F06: updateArgon2Parameters preserves cached params & header on wrong passphrase or IDB put failure', async () => {
    // Arrange
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const uiFeedback = createMockUiFeedback();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback,
      clock,
      csprng: createDeterministicRng(77),
    });

    expect(
      (
        await orchestrator.initializeNewVault('Correct-Pass-2026!', {
          argon2Params: { memoryKiB: 65536, iterations: 3, parallelism: 1 },
        })
      ).ok,
    ).toBe(true);

    // Wrong passphrase -> AUTHENTICATION_FAILED
    const wrongPassRes = await orchestrator.updateArgon2Parameters('Wrong-Pass-2026!', {
      memoryKiB: 131072,
      iterations: 4,
      parallelism: 1,
    });
    expect(wrongPassRes.ok).toBe(false);
    if (!wrongPassRes.ok) {
      expect(wrongPassRes.error.code).toBe('AUTHENTICATION_FAILED');
    }
    expect(orchestrator.getActiveArgon2Params()).toEqual({
      memoryKiB: 65536,
      iterations: 3,
      parallelism: 1,
    });
    expect(uiFeedback.finishTask).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ ok: false }),
    );

    // IDB putChunk failure -> propagates error without mutating active params
    vi.mocked(store.putChunk).mockResolvedValueOnce({
      ok: false,
      error: { code: 'EXTERNAL_IO_ERROR', message: 'disk full' },
    });
    const ioFailRes = await orchestrator.updateArgon2Parameters('Correct-Pass-2026!', {
      memoryKiB: 131072,
      iterations: 4,
      parallelism: 1,
    });
    expect(ioFailRes.ok).toBe(false);
    if (!ioFailRes.ok) {
      expect(ioFailRes.error.code).toBe('EXTERNAL_IO_ERROR');
    }
    expect(orchestrator.getActiveArgon2Params()).toEqual({
      memoryKiB: 65536,
      iterations: 3,
      parallelism: 1,
    });
    expect(uiFeedback.finishTask).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ ok: false }),
    );
  });

  it('[Falsification #2/#9] O01-F07: updateAutoLockMinutes rejects owner-lock-blocked with OWNER_LOCK_MISMATCH and invalid bounds with INVALID_INPUT', async () => {
    // Arrange
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway({
        uid: 'intruder-uid-001',
        emailVerified: true,
        isAuthorizedTenant: false,
      }),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(),
      initialOperationMode: 'mode-c2-owner-firebase',
      initialAutoLockMinutes: 15,
    });

    // Invalid bounds before block
    for (const invalidMinutes of [0, 121, 10.5]) {
      const invalidRes = orchestrator.updateAutoLockMinutes(invalidMinutes);
      expect(invalidRes.ok).toBe(false);
      if (!invalidRes.ok) {
        expect(invalidRes.error.code).toBe('INVALID_INPUT');
      }
      expect(orchestrator.getState().autoLockMinutes).toBe(15);
    }

    // Trigger owner-lock-blocked
    const blocked = await orchestrator.signInAndVerifyOwnerLock();
    expect(blocked.ok).toBe(false);
    expect(orchestrator.getState().status).toBe('owner-lock-blocked');

    const blockedUpdate = orchestrator.updateAutoLockMinutes(10);
    expect(blockedUpdate.ok).toBe(false);
    if (!blockedUpdate.ok) {
      expect(blockedUpdate.error.code).toBe('OWNER_LOCK_MISMATCH');
    }
    expect(orchestrator.getState().autoLockMinutes).toBe(15);
  });

  it('[Confirmation] O01-C05(v1.5): verifyMasterPassphrase verifies passphrase non-destructively, pairs O-05 tasks, and zeroizes temporary derived key bytes', async () => {
    // Arrange
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const cryptoWorker = createDeterministicCryptoWorker();
    const uiFeedback = createMockUiFeedback();
    const derivedBuffers: Uint8Array[] = [];
    const origDerive = cryptoWorker.deriveMvkAsync;
    cryptoWorker.deriveMvkAsync = vi.fn(async (passphrase, salt, params) => {
      const res = await origDerive(passphrase, salt, params);
      if (res.ok) derivedBuffers.push(res.value);
      return res;
    });

    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker,
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback,
      clock,
      csprng: createDeterministicRng(61),
    });

    expect((await orchestrator.initializeNewVault('Master-Verify-Pass-2026!')).ok).toBe(true);
    const beforeBeginCalls = vi.mocked(uiFeedback.beginTask).mock.calls.length;
    derivedBuffers.length = 0;

    // Act
    const verifyRes = await orchestrator.verifyMasterPassphrase?.('Master-Verify-Pass-2026!');

    // Assert
    expect(verifyRes).toEqual({ ok: true, value: undefined });
    expect(orchestrator.getState().status).toBe('unlocked');
    expect(vi.mocked(uiFeedback.beginTask).mock.calls.length).toBe(beforeBeginCalls + 1);
    expect(vi.mocked(uiFeedback.finishTask).mock.calls.length).toBe(
      vi.mocked(uiFeedback.beginTask).mock.calls.length,
    );
    expect(derivedBuffers.length).toBeGreaterThanOrEqual(1);
    expect(derivedBuffers[0]?.every((byte) => byte === 0)).toBe(true);
  });

  it('[Falsification #1/#7/#9] O01-F05(v1.5): verifyMasterPassphrase rejects locked/blocked/blank, keeps session unlocked on wrong passphrase, and always zeroizes temporary key bytes', async () => {
    // Arrange
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const cryptoWorker = createDeterministicCryptoWorker();
    const uiFeedback = createMockUiFeedback();
    const derivedBuffers: Uint8Array[] = [];
    const origDerive = cryptoWorker.deriveMvkAsync;
    cryptoWorker.deriveMvkAsync = vi.fn(async (passphrase, salt, params) => {
      const res = await origDerive(passphrase, salt, params);
      if (res.ok) derivedBuffers.push(res.value);
      return res;
    });

    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker,
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback,
      clock,
      csprng: createDeterministicRng(62),
    });

    // Uninitialized -> AUTHORIZATION_DENIED
    const uninitRes = await orchestrator.verifyMasterPassphrase?.('Some-Pass-2026!');
    expect(uninitRes?.ok).toBe(false);
    if (uninitRes && !uninitRes.ok) {
      expect(uninitRes.error.code).toBe('AUTHORIZATION_DENIED');
    }

    // Initialize, then lock -> AUTHORIZATION_DENIED
    expect((await orchestrator.initializeNewVault('Real-Secret-Pass-2026!')).ok).toBe(true);
    orchestrator.lockVaultImmediately();
    const lockedRes = await orchestrator.verifyMasterPassphrase?.('Real-Secret-Pass-2026!');
    expect(lockedRes?.ok).toBe(false);
    if (lockedRes && !lockedRes.ok) {
      expect(lockedRes.error.code).toBe('AUTHORIZATION_DENIED');
    }

    // Unlock, test blank passphrase -> INVALID_INPUT with 0 worker calls
    expect((await orchestrator.unlockVault('Real-Secret-Pass-2026!')).ok).toBe(true);
    vi.mocked(cryptoWorker.deriveMvkAsync).mockClear();
    const blankRes = await orchestrator.verifyMasterPassphrase?.('   ');
    expect(blankRes?.ok).toBe(false);
    if (blankRes && !blankRes.ok) {
      expect(blankRes.error.code).toBe('INVALID_INPUT');
    }
    expect(cryptoWorker.deriveMvkAsync).toHaveBeenCalledTimes(0);

    // Wrong passphrase -> AUTHENTICATION_FAILED, session stays unlocked, temporary key zeroized, O-05 finished with ok:false
    derivedBuffers.length = 0;
    const wrongRes = await orchestrator.verifyMasterPassphrase?.('Wrong-Pass-2026!');
    expect(wrongRes?.ok).toBe(false);
    if (wrongRes && !wrongRes.ok) {
      expect(wrongRes.error.code).toBe('AUTHENTICATION_FAILED');
    }
    expect(orchestrator.getState().status).toBe('unlocked');
    expect(derivedBuffers.length).toBeGreaterThanOrEqual(1);
    expect(derivedBuffers[0]?.every((byte) => byte === 0)).toBe(true);
    expect(uiFeedback.finishTask).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ ok: false }),
    );

    // owner-lock-blocked -> OWNER_LOCK_MISMATCH
    const blockedOrch = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: createInMemoryIdb().store,
      firebaseGateway: createMockFirebaseGateway({
        uid: 'intruder-uid-v15',
        emailVerified: true,
        isAuthorizedTenant: false,
      }),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(63),
      initialOperationMode: 'mode-c2-owner-firebase',
    });
    await blockedOrch.signInAndVerifyOwnerLock();
    const blockedRes = await blockedOrch.verifyMasterPassphrase?.('Any-Pass-2026!');
    expect(blockedRes?.ok).toBe(false);
    if (blockedRes && !blockedRes.ok) {
      expect(blockedRes.error.code).toBe('OWNER_LOCK_MISMATCH');
    }
  });

  it('[Confirmation] O01-C06(v1.6): activatePrivacyCover は鍵を保持したまま画面目隠しを有効化し dismissPrivacyCover で復帰でき、lockVaultImmediately は鍵をZeroizeし目隠し復帰を無効化する', async () => {
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const keyRingSnapshots: Array<unknown> = [];
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(71),
      onKeyRingChanged: (kr) => keyRingSnapshots.push(kr),
    });

    expect((await orchestrator.initializeNewVault('Privacy-Cover-Pass-2026!')).ok).toBe(true);
    const activeKeyRing = keyRingSnapshots[keyRingSnapshots.length - 1];
    expect(activeKeyRing).not.toBeNull();

    // Act 1: activatePrivacyCover -> stays unlocked with isPrivacyCoverActive=true and keyRing NOT zeroized
    const covered = orchestrator.activatePrivacyCover?.();
    expect(covered?.ok).toBe(true);
    const stateCovered = orchestrator.getState();
    expect(stateCovered.status).toBe('unlocked');
    if (stateCovered.status === 'unlocked') {
      expect(stateCovered.isPrivacyCoverActive).toBe(true);
    }
    expect(keyRingSnapshots[keyRingSnapshots.length - 1]).not.toBeNull();

    // Act 2: dismissPrivacyCover -> clears isPrivacyCoverActive
    const dismissed = orchestrator.dismissPrivacyCover?.();
    expect(dismissed?.ok).toBe(true);
    const stateDismissed = orchestrator.getState();
    expect(stateDismissed.status).toBe('unlocked');
    if (stateDismissed.status === 'unlocked') {
      expect(stateDismissed.isPrivacyCoverActive).toBe(false);
    }

    // Act 3: full lockVaultImmediately -> zeroizes keys and blocks dismissPrivacyCover
    orchestrator.activatePrivacyCover?.();
    orchestrator.lockVaultImmediately();
    expect(orchestrator.getState().status).toBe('locked');
    expect(keyRingSnapshots[keyRingSnapshots.length - 1]).toBeNull();
    const dismissAfterFullLock = orchestrator.dismissPrivacyCover?.();
    expect(dismissAfterFullLock?.ok).toBe(false);
    if (dismissAfterFullLock && !dismissAfterFullLock.ok) {
      expect(dismissAfterFullLock.error.code).toBe('AUTHORIZATION_DENIED');
    }
  });

  it('[Falsification #7/#9] O01-F06(v1.6): 未初期化・ロック中・owner-lock-blocked での activatePrivacyCover / dismissPrivacyCover は AUTHORIZATION_DENIED または OWNER_LOCK_MISMATCH を返す', async () => {
    const { clock } = createFakeClock();
    const { store } = createInMemoryIdb();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway({
        uid: 'intruder-uid-v16',
        emailVerified: true,
        isAuthorizedTenant: false,
      }),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(72),
      initialOperationMode: 'mode-c2-owner-firebase',
    });

    // Uninitialized
    const uninitCover = orchestrator.activatePrivacyCover?.();
    expect(uninitCover?.ok).toBe(false);
    if (uninitCover && !uninitCover.ok) {
      expect(uninitCover.error.code).toBe('AUTHORIZATION_DENIED');
    }

    // owner-lock-blocked
    await orchestrator.signInAndVerifyOwnerLock();
    const blockedCover = orchestrator.activatePrivacyCover?.();
    expect(blockedCover?.ok).toBe(false);
    if (blockedCover && !blockedCover.ok) {
      expect(blockedCover.error.code).toBe('OWNER_LOCK_MISMATCH');
    }
    const blockedDismiss = orchestrator.dismissPrivacyCover?.();
    expect(blockedDismiss?.ok).toBe(false);
    if (blockedDismiss && !blockedDismiss.ok) {
      expect(blockedDismiss.error.code).toBe('OWNER_LOCK_MISMATCH');
    }
  });

  it('[Confirmation] O01-C07 (v1.8 REQ-140): backgroundLockPolicy 初期値5m・パス不要切替・visibilitychange(即時/1m/5m/無効)・evaluateBackgroundAutoLock・pagehide無条件Zeroizeを完遂する', async () => {
    const { clock, advanceMs } = createFakeClock(1_700_000_000_000);
    const { store } = createInMemoryIdb();
    const onClearSearchIndex = vi.fn();
    const keyRingSnapshots: Array<UnlockedKeyRing | null> = [];
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(81),
      onClearSearchIndex,
      onKeyRingChanged: (kr) => keyRingSnapshots.push(kr),
    });

    // Default policy before & after init is '5m'
    expect(orchestrator.getState().backgroundLockPolicy).toBe('5m');
    const initRes = await orchestrator.initializeNewVault('Bg-Lock-Pass-2026!', {
      backgroundLockPolicy: '1m',
    });
    expect(initRes.ok).toBe(true);
    if (initRes.ok) {
      expect(initRes.value.appliedBackgroundLockPolicy).toBe('1m');
    }
    expect(orchestrator.getState().backgroundLockPolicy).toBe('1m');

    // Return before 1m -> stays unlocked
    expect(orchestrator.handleVisibilityChange?.(true, clock.nowEpochMs())).toBe(false);
    advanceMs(59_999);
    expect(orchestrator.evaluateBackgroundAutoLock?.(clock.nowEpochMs())).toBe(false);
    expect(orchestrator.handleVisibilityChange?.(false, clock.nowEpochMs())).toBe(false);
    expect(orchestrator.getState().status).toBe('unlocked');

    // Hidden >= 1m -> evaluateBackgroundAutoLock triggers lock & Zeroize
    expect(orchestrator.handleVisibilityChange?.(true, clock.nowEpochMs())).toBe(false);
    advanceMs(60_000);
    expect(orchestrator.evaluateBackgroundAutoLock?.(clock.nowEpochMs())).toBe(true);
    expect(orchestrator.getState().status).toBe('locked');
    expect(keyRingSnapshots[keyRingSnapshots.length - 1]).toBeNull();

    // Re-unlock, switch passphrase-free to 'immediate' -> hidden locks immediately
    expect((await orchestrator.unlockVault('Bg-Lock-Pass-2026!')).ok).toBe(true);
    expect(orchestrator.updateBackgroundLockPolicy?.('immediate')).toEqual({
      ok: true,
      value: 'immediate',
    });
    expect(orchestrator.handleVisibilityChange?.(true, clock.nowEpochMs())).toBe(true);
    expect(orchestrator.getState().status).toBe('locked');

    // Re-unlock, switch to 'disabled' -> visibilitychange does NOT lock, but handlePageHide ALWAYS locks & Zeroizes
    expect((await orchestrator.unlockVault('Bg-Lock-Pass-2026!')).ok).toBe(true);
    expect(orchestrator.updateBackgroundLockPolicy?.('disabled')).toEqual({
      ok: true,
      value: 'disabled',
    });
    expect(orchestrator.handleVisibilityChange?.(true, clock.nowEpochMs())).toBe(false);
    advanceMs(3_600_000);
    expect(orchestrator.evaluateBackgroundAutoLock?.(clock.nowEpochMs())).toBe(false);
    expect(orchestrator.getState().status).toBe('unlocked');

    const latestRing = keyRingSnapshots[keyRingSnapshots.length - 1];
    expect(latestRing).not.toBeNull();
    const clearCallsBefore = onClearSearchIndex.mock.calls.length;
    orchestrator.handlePageHide?.();
    expect(orchestrator.getState().status).toBe('locked');
    expect(keyRingSnapshots[keyRingSnapshots.length - 1]).toBeNull();
    expect(onClearSearchIndex.mock.calls.length).toBeGreaterThan(clearCallsBefore);
    if (latestRing) {
      expect(latestRing.mvk.every((b) => b === 0)).toBe(true);
      expect(latestRing.glk.every((b) => b === 0)).toBe(true);
    }
  });

  it('[Falsification #5/#7/#9] O01-F07 (v1.8 REQ-140): owner-lock-blocked拒否・不正ポリシー拒否・連続hidden非延長・逆行時刻fail-safeを検証する', async () => {
    const { clock, advanceMs } = createFakeClock(1_700_000_000_000);
    const { store } = createInMemoryIdb();
    const orchestrator = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: store,
      firebaseGateway: createMockFirebaseGateway({
        uid: 'intruder-uid-v18',
        emailVerified: true,
        isAuthorizedTenant: false,
      }),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(82),
      initialOperationMode: 'mode-c2-owner-firebase',
    });

    // Uninitialized visibilitychange -> harmless false
    expect(orchestrator.handleVisibilityChange?.(true, clock.nowEpochMs())).toBe(false);

    // Invalid policy -> INVALID_INPUT
    const badPolicy = orchestrator.updateBackgroundLockPolicy?.('10m' as never);
    expect(badPolicy?.ok).toBe(false);
    if (badPolicy && !badPolicy.ok) expect(badPolicy.error.code).toBe('INVALID_INPUT');

    // owner-lock-blocked -> OWNER_LOCK_MISMATCH
    await orchestrator.signInAndVerifyOwnerLock();
    const blockedUpdate = orchestrator.updateBackgroundLockPolicy?.('1m');
    expect(blockedUpdate?.ok).toBe(false);
    if (blockedUpdate && !blockedUpdate.ok) {
      expect(blockedUpdate.error.code).toBe('OWNER_LOCK_MISMATCH');
    }

    // Local unlocked: repeated hidden must NOT extend initial hiddenSinceEpochMs, backward clock fails safe
    const localOrch = createVaultSessionOrchestrator({
      keyHierarchy: keyHierarchyEngine,
      vaultConfigPolicy,
      cryptoWorker: createDeterministicCryptoWorker(),
      indexedDbStore: createInMemoryIdb().store,
      firebaseGateway: createMockFirebaseGateway(),
      uiFeedback: createMockUiFeedback(),
      clock,
      csprng: createDeterministicRng(83),
      initialBackgroundLockPolicy: '1m',
    });
    expect((await localOrch.initializeNewVault('Bg-FailSafe-2026!')).ok).toBe(true);
    const t0 = clock.nowEpochMs();
    expect(localOrch.handleVisibilityChange?.(true, t0)).toBe(false);
    // Backward clock fail-safe
    expect(localOrch.evaluateBackgroundAutoLock?.(t0 - 10_000)).toBe(false);
    // Duplicate hidden at t0 + 40s must NOT reset hiddenSince to t0 + 40s
    advanceMs(40_000);
    expect(localOrch.handleVisibilityChange?.(true, clock.nowEpochMs())).toBe(false);
    advanceMs(20_000); // Total 60s since t0 -> must lock on return!
    expect(localOrch.handleVisibilityChange?.(false, clock.nowEpochMs())).toBe(true);
    expect(localOrch.getState().status).toBe('locked');
  });
});
