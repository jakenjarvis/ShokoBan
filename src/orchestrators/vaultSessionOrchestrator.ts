/**
 * 実装: O-01 VaultSessionOrchestrator
 * 参照IF定義書: docs/interfaces/O01-vault-session-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type { StoredEncryptedChunkRecord } from '../adapters/storage/indexedDbVaultStore.contract';
import {
  type CascadeEnvelope,
  CIPHER_SUITE_VERSION,
  type OperationMode,
  type Result,
} from '../domain/common/contracts';
import {
  type Argon2Params,
  type BackgroundLockPolicy,
  DEFAULT_BACKGROUND_LOCK_POLICY,
} from '../domain/config/vaultConfigPolicy.contract';
import { KEY_WRAP_BLOCK_SIZE_BYTES } from '../domain/crypto/cascadeAeadCipher.contract';
import type { UnlockedKeyRing } from '../domain/crypto/keyHierarchyEngine.contract';
import type {
  OperationModeSelection,
  StoredVaultHeaderPayload,
  VaultInitOptions,
  VaultInitResult,
  VaultSessionOrchestrator,
  VaultSessionOrchestratorDeps,
  VaultSessionState,
} from './vaultSessionOrchestrator.contract';

const VAULT_HEADER_CHUNK_KEY = 'global/vault-header';
const MIN_PASSPHRASE_LENGTH = 8;

function encodeBytesBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

function decodeBytesBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function encodeHeaderEnvelope(payload: StoredVaultHeaderPayload): CascadeEnvelope {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return {
    suite: CIPHER_SUITE_VERSION,
    saltBase64: payload.passphraseSaltBase64,
    aesIvBase64: 'YWVzSXYxMjM0NTY3OA==',
    xchachaNonceBase64: 'eGNoYWNoYU5vbmNlMTIzNDU2Nzg5MDEyMzQ=',
    ciphertextBase64: encodeBytesBase64(jsonBytes),
    aadCanonical: `${payload.tenantUid}|global|GLOBAL|vault-header|vault-header|${payload.wrappedKeys.keyVersion}`,
    blockSize: KEY_WRAP_BLOCK_SIZE_BYTES,
  };
}

function decodeHeaderEnvelope(
  record: StoredEncryptedChunkRecord | null,
): Result<StoredVaultHeaderPayload> {
  if (!record) {
    return {
      ok: false,
      error: { code: 'NOT_FOUND', message: '金庫ヘッダーが初期化されていません。' },
    };
  }
  try {
    const jsonBytes = decodeBytesBase64(record.envelope.ciphertextBase64);
    const parsed = JSON.parse(new TextDecoder().decode(jsonBytes)) as StoredVaultHeaderPayload;
    if (parsed?.version !== 1 || typeof parsed.tenantUid !== 'string' || !parsed.wrappedKeys) {
      return {
        ok: false,
        error: { code: 'INVARIANT_VIOLATION', message: '金庫ヘッダー形式が不正です。' },
      };
    }
    return { ok: true, value: parsed };
  } catch {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: '金庫ヘッダーの解析に失敗しました。' },
    };
  }
}

function zeroizeBytes(buf: Uint8Array | null | undefined): void {
  if (buf) {
    buf.fill(0);
  }
}

export function createVaultSessionOrchestrator(
  deps: VaultSessionOrchestratorDeps,
): VaultSessionOrchestrator {
  let operationMode: OperationMode = deps.initialOperationMode ?? 'mode-a-local';
  let autoLockMinutes = deps.initialAutoLockMinutes ?? 15;
  let backgroundLockPolicy: BackgroundLockPolicy =
    deps.initialBackgroundLockPolicy ?? DEFAULT_BACKGROUND_LOCK_POLICY;
  let hiddenSinceEpochMs: number | null = null;
  let lastActivityEpochMs = deps.clock.nowEpochMs();
  let state: VaultSessionState = {
    status: 'uninitialized',
    operationMode,
    autoLockMinutes,
    backgroundLockPolicy,
    lastActivityEpochMs,
    tenantUid: null,
  };
  let activeKeyRing: UnlockedKeyRing | null = null;
  let storedHeader: StoredVaultHeaderPayload | null = null;
  let ownerLockVerified = false;
  let authenticatedUid: string | null = null;

  const updateState = (next: VaultSessionState): VaultSessionState => {
    state = {
      ...next,
      backgroundLockPolicy,
    };
    return state;
  };

  const clearRamKeys = (): void => {
    if (activeKeyRing) {
      deps.keyHierarchy.zeroizeKeyRing(activeKeyRing);
      activeKeyRing = null;
    }
    deps.onKeyRingChanged?.(null);
    deps.onClearSearchIndex?.();
  };

  const persistHeader = async (header: StoredVaultHeaderPayload): Promise<Result<void>> => {
    const nowIso = deps.clock.nowIso();
    const envelope = encodeHeaderEnvelope(header);
    const localPut = await deps.indexedDbStore.putChunk({
      key: VAULT_HEADER_CHUNK_KEY,
      revision: header.wrappedKeys.keyVersion,
      updatedAtIso: nowIso,
      envelope,
    });
    if (!localPut.ok) {
      return localPut;
    }

    if (operationMode === 'mode-c1-byo-firebase' || operationMode === 'mode-c2-owner-firebase') {
      const remotePut = await deps.firebaseGateway.writeEncryptedChunk(
        {
          userId: header.tenantUid,
          scopeRef: { scope: 'global' },
          chunkId: 'vault-config',
        },
        {
          ownerId: header.tenantUid,
          scope: 'global',
          caseId: 'GLOBAL',
          chunkType: 'vault-config',
          revision: header.wrappedKeys.keyVersion,
          envelope,
        },
      );
      if (!remotePut.ok) {
        return remotePut;
      }
    }

    storedHeader = header;
    return { ok: true, value: undefined };
  };

  const loadHeader = async (): Promise<Result<StoredVaultHeaderPayload>> => {
    if (storedHeader) {
      return { ok: true, value: storedHeader };
    }
    const localRecord = await deps.indexedDbStore.getChunk(VAULT_HEADER_CHUNK_KEY);
    if (!localRecord.ok) {
      return localRecord;
    }
    const decoded = decodeHeaderEnvelope(localRecord.value);
    if (decoded.ok) {
      storedHeader = decoded.value;
    }
    return decoded;
  };

  const getState = (): VaultSessionState => state;

  const getActiveArgon2Params = (): Argon2Params | null =>
    storedHeader ? { ...storedHeader.kdfParams } : null;

  const selectOperationMode = async (
    selection: OperationModeSelection,
  ): Promise<Result<VaultSessionState>> => {
    if (selection.mode === 'mode-c1-byo-firebase') {
      const validByo = deps.vaultConfigPolicy.validateByoFirebaseConfig(selection.byoFirebase);
      if (!validByo.ok) {
        return validByo;
      }
      const connected = await deps.firebaseGateway.connectDefaultOrByo(validByo.value);
      if (!connected.ok) {
        return connected;
      }
    } else if (selection.mode === 'mode-c2-owner-firebase') {
      const connected = await deps.firebaseGateway.connectDefaultOrByo();
      if (!connected.ok) {
        return connected;
      }
    }

    operationMode = selection.mode;
    lastActivityEpochMs = deps.clock.nowEpochMs();
    ownerLockVerified = operationMode === 'mode-a-local' || operationMode === 'mode-b-byo-cloud';

    if (state.status === 'unlocked') {
      return {
        ok: true,
        value: updateState({
          ...state,
          operationMode,
          lastActivityEpochMs,
          isOwnerLockVerified: ownerLockVerified,
        }),
      };
    }

    return {
      ok: true,
      value: updateState({
        status: storedHeader ? 'locked' : 'uninitialized',
        operationMode,
        autoLockMinutes,
        lastActivityEpochMs,
        tenantUid: authenticatedUid,
        ...(storedHeader ? { isOwnerLockVerified: ownerLockVerified } : {}),
      } as VaultSessionState),
    };
  };

  const signInAndVerifyOwnerLock = async (): Promise<Result<VaultSessionState>> => {
    if (operationMode === 'mode-a-local' || operationMode === 'mode-b-byo-cloud') {
      ownerLockVerified = true;
      return { ok: true, value: state };
    }

    const taskId = `auth-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'アカウント認証およびオーナーロックを確認中');

    const signInRes = await deps.firebaseGateway.signInWithGoogle();
    if (!signInRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: signInRes.error.message });
      return signInRes;
    }

    if (!signInRes.value.emailVerified) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: 'メール未認証アカウントのため利用できません。',
      });
      return {
        ok: false,
        error: {
          code: 'AUTHENTICATION_FAILED',
          message: 'メール認証済みアカウントでログインしてください。',
        },
      };
    }

    const lockRes = await deps.firebaseGateway.readOrClaimOwnerLock(signInRes.value);
    if (!lockRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: lockRes.error.message });
      return lockRes;
    }

    if (!lockRes.value.isAuthorizedTenant) {
      clearRamKeys();
      ownerLockVerified = false;
      updateState({
        status: 'owner-lock-blocked',
        operationMode,
        autoLockMinutes,
        lastActivityEpochMs: deps.clock.nowEpochMs(),
        attemptedUid: signInRes.value.uid,
        blockedReasonCode: 'OWNER_LOCK_MISMATCH',
      });
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: 'オーナー限定ロックによりアクセスが拒否されました。',
      });
      return {
        ok: false,
        error: {
          code: 'OWNER_LOCK_MISMATCH',
          message:
            'このホスト環境はオーナー専用です。ローカル専用（Mode A）またはご自身のクラウド（Mode B/C-1）へ切り替えてご利用ください。',
        },
      };
    }

    authenticatedUid = signInRes.value.uid;
    ownerLockVerified = true;
    const next = updateState({
      status: storedHeader ? 'locked' : 'uninitialized',
      operationMode,
      autoLockMinutes,
      lastActivityEpochMs: deps.clock.nowEpochMs(),
      tenantUid: authenticatedUid,
      ...(storedHeader ? { isOwnerLockVerified: true } : {}),
    } as VaultSessionState);
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: next };
  };

  const initializeNewVault = async (
    passphrase: string,
    options?: VaultInitOptions,
  ): Promise<Result<VaultInitResult>> => {
    if (passphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'passphrase',
          message: 'パスフレーズは8文字以上で設定してください。',
        },
      };
    }
    if (state.status === 'owner-lock-blocked') {
      return {
        ok: false,
        error: {
          code: 'OWNER_LOCK_MISMATCH',
          message: 'オーナーロック遮断中は金庫を初期化できません。',
        },
      };
    }

    let nextAutoLockMinutes = autoLockMinutes;
    if (options?.autoLockMinutes !== undefined) {
      const lockCheck = deps.vaultConfigPolicy.validateAutoLockMinutes(options.autoLockMinutes);
      if (!lockCheck.ok) {
        return lockCheck;
      }
      nextAutoLockMinutes = lockCheck.value;
    }

    let nextBackgroundLockPolicy = backgroundLockPolicy;
    if (options?.backgroundLockPolicy !== undefined) {
      const bgCheck = deps.vaultConfigPolicy.validateBackgroundLockPolicy(
        options.backgroundLockPolicy,
      );
      if (!bgCheck.ok) {
        return bgCheck;
      }
      nextBackgroundLockPolicy = bgCheck.value;
    }

    const kdfRes = deps.vaultConfigPolicy.resolveSafeArgon2Params(
      options?.deviceMemoryGiB ?? null,
      options?.argon2Params,
    );
    if (!kdfRes.ok) {
      return kdfRes;
    }

    const taskId = `vault-init-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '暗号化金庫を初期化中');

    const passphraseSalt = deps.csprng.randomBytes(16);
    const recoverySalt = deps.csprng.randomBytes(16);
    const mvkRes = await deps.cryptoWorker.deriveMvkAsync(
      passphrase,
      passphraseSalt,
      kdfRes.value,
      (ev) => deps.uiFeedback.updateTaskProgress(taskId, ev.percent),
    );
    if (!mvkRes.ok) {
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: mvkRes.error.message });
      return mvkRes;
    }

    const tenantUid =
      authenticatedUid ??
      `local-${encodeBytesBase64(deps.csprng.randomBytes(8))
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 12)}`;
    const initHierarchyRes = deps.keyHierarchy.initializeHierarchy(
      tenantUid,
      mvkRes.value,
      [],
      deps.csprng,
    );
    if (!initHierarchyRes.ok) {
      zeroizeBytes(mvkRes.value);
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: initHierarchyRes.error.message,
      });
      return initHierarchyRes;
    }

    const header: StoredVaultHeaderPayload = {
      version: 1,
      tenantUid,
      kdfParams: kdfRes.value,
      passphraseSaltBase64: encodeBytesBase64(passphraseSalt),
      recoverySaltBase64: encodeBytesBase64(recoverySalt),
      wrappedKeys: initHierarchyRes.value.wrapped,
    };

    const persistRes = await persistHeader(header);
    if (!persistRes.ok) {
      deps.keyHierarchy.zeroizeKeyRing(initHierarchyRes.value.keyRing);
      zeroizeBytes(mvkRes.value);
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: persistRes.error.message });
      return persistRes;
    }

    clearRamKeys();
    activeKeyRing = initHierarchyRes.value.keyRing;
    deps.onKeyRingChanged?.(activeKeyRing);
    autoLockMinutes = nextAutoLockMinutes;
    backgroundLockPolicy = nextBackgroundLockPolicy;
    hiddenSinceEpochMs = null;
    const nowMs = deps.clock.nowEpochMs();
    lastActivityEpochMs = nowMs;
    updateState({
      status: 'unlocked',
      operationMode,
      autoLockMinutes,
      backgroundLockPolicy,
      lastActivityEpochMs: nowMs,
      tenantUid,
      isOwnerLockVerified:
        ownerLockVerified ||
        operationMode === 'mode-a-local' ||
        operationMode === 'mode-b-byo-cloud',
      unlockedAtEpochMs: nowMs,
      isPrivacyCoverActive: false,
    });
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return {
      ok: true,
      value: {
        recoveryWords: initHierarchyRes.value.recoveryWords,
        appliedArgon2Params: kdfRes.value,
        appliedAutoLockMinutes: autoLockMinutes,
        appliedBackgroundLockPolicy: backgroundLockPolicy,
      },
    };
  };

  const unlockVault = async (passphrase: string): Promise<Result<void>> => {
    if (!passphrase.trim()) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'passphrase',
          message: 'パスフレーズを入力してください。',
        },
      };
    }
    if (state.status === 'owner-lock-blocked') {
      return {
        ok: false,
        error: { code: 'OWNER_LOCK_MISMATCH', message: 'オーナーロック遮断中です。' },
      };
    }

    const headerRes = await loadHeader();
    if (!headerRes.ok) {
      return headerRes;
    }

    const taskId = `vault-unlock-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '金庫を解錠中');
    updateState({
      status: 'unlocking',
      operationMode,
      autoLockMinutes,
      lastActivityEpochMs: deps.clock.nowEpochMs(),
      tenantUid: headerRes.value.tenantUid,
    });

    const salt = decodeBytesBase64(headerRes.value.passphraseSaltBase64);
    const mvkRes = await deps.cryptoWorker.deriveMvkAsync(
      passphrase,
      salt,
      headerRes.value.kdfParams,
      (ev) => deps.uiFeedback.updateTaskProgress(taskId, ev.percent),
    );
    if (!mvkRes.ok) {
      clearRamKeys();
      updateState({
        status: 'locked',
        operationMode,
        autoLockMinutes,
        lastActivityEpochMs: deps.clock.nowEpochMs(),
        tenantUid: headerRes.value.tenantUid,
        isOwnerLockVerified: ownerLockVerified,
      });
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: mvkRes.error.message });
      return mvkRes;
    }

    const unlockedRes = deps.keyHierarchy.unlockHierarchy(
      mvkRes.value,
      headerRes.value.wrappedKeys,
    );
    if (!unlockedRes.ok) {
      zeroizeBytes(mvkRes.value);
      clearRamKeys();
      updateState({
        status: 'locked',
        operationMode,
        autoLockMinutes,
        lastActivityEpochMs: deps.clock.nowEpochMs(),
        tenantUid: headerRes.value.tenantUid,
        isOwnerLockVerified: ownerLockVerified,
      });
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: unlockedRes.error.message });
      return unlockedRes;
    }

    activeKeyRing = unlockedRes.value;
    deps.onKeyRingChanged?.(activeKeyRing);
    hiddenSinceEpochMs = null;
    const nowMs = deps.clock.nowEpochMs();
    lastActivityEpochMs = nowMs;
    updateState({
      status: 'unlocked',
      operationMode,
      autoLockMinutes,
      backgroundLockPolicy,
      lastActivityEpochMs: nowMs,
      tenantUid: headerRes.value.tenantUid,
      isOwnerLockVerified:
        ownerLockVerified ||
        operationMode === 'mode-a-local' ||
        operationMode === 'mode-b-byo-cloud',
      unlockedAtEpochMs: nowMs,
      isPrivacyCoverActive: false,
    });
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: undefined };
  };

  const recoverVaultWith24Words = async (
    recoveryWordsText: string,
    newPassphrase: string,
  ): Promise<Result<void>> => {
    if (newPassphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'newPassphrase',
          message: '新しいパスフレーズは8文字以上で入力してください。',
        },
      };
    }

    const headerRes = await loadHeader();
    if (!headerRes.ok) {
      return headerRes;
    }
    const recoveryWrappedMvk = headerRes.value.wrappedKeys.recoveryWrappedMvk;
    if (!recoveryWrappedMvk) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: 'リカバリー鍵でラップされたマスター鍵が存在しません。',
        },
      };
    }

    const taskId = `vault-recover-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, '24語リカバリーフレーズで金庫を復元中');

    const decodedKeyRes = deps.keyHierarchy.decodeRecoveryKey(recoveryWordsText);
    if (!decodedKeyRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: decodedKeyRes.error.message,
      });
      return decodedKeyRes;
    }

    const aadRes = deps.keyHierarchy.buildKeyWrapAad(
      headerRes.value.tenantUid,
      'global',
      'global',
      'mvk-recovery',
      'mvk',
      headerRes.value.wrappedKeys.keyVersion,
    );
    if (!aadRes.ok) {
      zeroizeBytes(decodedKeyRes.value);
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: aadRes.error.message });
      return aadRes;
    }

    const mvkDecryptRes = await deps.cryptoWorker.decryptBytesAsync(
      recoveryWrappedMvk,
      decodedKeyRes.value,
      aadRes.value,
    );
    zeroizeBytes(decodedKeyRes.value);
    if (!mvkDecryptRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: mvkDecryptRes.error.message,
      });
      return mvkDecryptRes;
    }

    const newSalt = deps.csprng.randomBytes(16);
    const newMvkRes = await deps.cryptoWorker.deriveMvkAsync(
      newPassphrase,
      newSalt,
      headerRes.value.kdfParams,
      (ev) => deps.uiFeedback.updateTaskProgress(taskId, ev.percent),
    );
    if (!newMvkRes.ok) {
      zeroizeBytes(mvkDecryptRes.value);
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: newMvkRes.error.message });
      return newMvkRes;
    }

    const rewrappedRes = deps.keyHierarchy.rewrapMvk(
      mvkDecryptRes.value,
      newMvkRes.value,
      headerRes.value.wrappedKeys,
      deps.csprng,
    );
    zeroizeBytes(mvkDecryptRes.value);
    if (!rewrappedRes.ok) {
      zeroizeBytes(newMvkRes.value);
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: rewrappedRes.error.message,
      });
      return rewrappedRes;
    }

    const unlockedRes = deps.keyHierarchy.unlockHierarchy(newMvkRes.value, rewrappedRes.value);
    if (!unlockedRes.ok) {
      zeroizeBytes(newMvkRes.value);
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: unlockedRes.error.message });
      return unlockedRes;
    }

    const nextHeader: StoredVaultHeaderPayload = {
      ...headerRes.value,
      passphraseSaltBase64: encodeBytesBase64(newSalt),
      wrappedKeys: rewrappedRes.value,
    };
    const persistRes = await persistHeader(nextHeader);
    if (!persistRes.ok) {
      deps.keyHierarchy.zeroizeKeyRing(unlockedRes.value);
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: persistRes.error.message });
      return persistRes;
    }

    clearRamKeys();
    activeKeyRing = unlockedRes.value;
    deps.onKeyRingChanged?.(activeKeyRing);
    hiddenSinceEpochMs = null;
    const nowMs = deps.clock.nowEpochMs();
    lastActivityEpochMs = nowMs;
    updateState({
      status: 'unlocked',
      operationMode,
      autoLockMinutes,
      backgroundLockPolicy,
      lastActivityEpochMs: nowMs,
      tenantUid: nextHeader.tenantUid,
      isOwnerLockVerified:
        ownerLockVerified ||
        operationMode === 'mode-a-local' ||
        operationMode === 'mode-b-byo-cloud',
      unlockedAtEpochMs: nowMs,
    });
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: undefined };
  };

  const verifyAndRewrapMvk = async (params: {
    readonly currentPassphrase: string;
    readonly nextPassphrase: string;
    readonly nextKdfParams: Argon2Params;
    readonly taskIdPrefix: string;
    readonly taskLabel: string;
    readonly reportProgress: boolean;
  }): Promise<Result<StoredVaultHeaderPayload>> => {
    const headerRes = await loadHeader();
    if (!headerRes.ok) {
      return headerRes;
    }

    const taskId = `${params.taskIdPrefix}-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, params.taskLabel);

    const currentSalt = decodeBytesBase64(headerRes.value.passphraseSaltBase64);
    const currentMvkRes = await deps.cryptoWorker.deriveMvkAsync(
      params.currentPassphrase,
      currentSalt,
      headerRes.value.kdfParams,
      params.reportProgress
        ? (ev) => deps.uiFeedback.updateTaskProgress(taskId, Math.round(ev.percent * 0.45))
        : undefined,
    );
    if (!currentMvkRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: currentMvkRes.error.message,
      });
      return currentMvkRes;
    }

    const verifyUnlock = deps.keyHierarchy.unlockHierarchy(
      currentMvkRes.value,
      headerRes.value.wrappedKeys,
    );
    if (!verifyUnlock.ok) {
      zeroizeBytes(currentMvkRes.value);
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: '現在のパスフレーズが一致しません。',
      });
      return {
        ok: false,
        error: { code: 'AUTHENTICATION_FAILED', message: '現在のパスフレーズが一致しません。' },
      };
    }
    deps.keyHierarchy.zeroizeKeyRing(verifyUnlock.value);

    const newSalt = deps.csprng.randomBytes(16);
    const nextMvkRes = await deps.cryptoWorker.deriveMvkAsync(
      params.nextPassphrase,
      newSalt,
      params.nextKdfParams,
      params.reportProgress
        ? (ev) => deps.uiFeedback.updateTaskProgress(taskId, 45 + Math.round(ev.percent * 0.45))
        : undefined,
    );
    if (!nextMvkRes.ok) {
      zeroizeBytes(currentMvkRes.value);
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: nextMvkRes.error.message });
      return nextMvkRes;
    }

    const rewrappedRes = deps.keyHierarchy.rewrapMvk(
      currentMvkRes.value,
      nextMvkRes.value,
      headerRes.value.wrappedKeys,
      deps.csprng,
    );
    zeroizeBytes(currentMvkRes.value);
    if (!rewrappedRes.ok) {
      zeroizeBytes(nextMvkRes.value);
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: rewrappedRes.error.message,
      });
      return rewrappedRes;
    }

    const nextUnlockedRes = deps.keyHierarchy.unlockHierarchy(nextMvkRes.value, rewrappedRes.value);
    if (!nextUnlockedRes.ok) {
      zeroizeBytes(nextMvkRes.value);
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: nextUnlockedRes.error.message,
      });
      return nextUnlockedRes;
    }

    const nextHeader: StoredVaultHeaderPayload = {
      ...headerRes.value,
      kdfParams: params.nextKdfParams,
      passphraseSaltBase64: encodeBytesBase64(newSalt),
      wrappedKeys: rewrappedRes.value,
    };
    const persistRes = await persistHeader(nextHeader);
    if (!persistRes.ok) {
      deps.keyHierarchy.zeroizeKeyRing(nextUnlockedRes.value);
      deps.uiFeedback.finishTask(taskId, { ok: false, rawErrorMessage: persistRes.error.message });
      return persistRes;
    }

    clearRamKeys();
    activeKeyRing = nextUnlockedRes.value;
    deps.onKeyRingChanged?.(activeKeyRing);
    deps.uiFeedback.finishTask(taskId, { ok: true });
    return { ok: true, value: nextHeader };
  };

  const changePassphrase = async (
    currentPassphrase: string,
    newPassphrase: string,
  ): Promise<Result<void>> => {
    if (state.status !== 'unlocked' || !activeKeyRing) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: 'パスフレーズ変更には金庫の解錠が必要です。',
        },
      };
    }
    if (newPassphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'newPassphrase',
          message: '新しいパスフレーズは8文字以上で入力してください。',
        },
      };
    }

    const headerRes = await loadHeader();
    if (!headerRes.ok) {
      return headerRes;
    }
    const rewrapRes = await verifyAndRewrapMvk({
      currentPassphrase,
      nextPassphrase: newPassphrase,
      nextKdfParams: headerRes.value.kdfParams,
      taskIdPrefix: 'vault-pass-change',
      taskLabel: 'パスフレーズ変更（マスター鍵再ラップ）中',
      reportProgress: false,
    });
    return rewrapRes.ok ? { ok: true, value: undefined } : rewrapRes;
  };

  const updateArgon2Parameters = async (
    currentPassphrase: string,
    nextParams: Argon2Params,
  ): Promise<Result<{ readonly appliedArgon2Params: Argon2Params }>> => {
    if (state.status !== 'unlocked' || !activeKeyRing) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: 'Argon2id設定の変更には金庫の解錠が必要です。',
        },
      };
    }
    if (!currentPassphrase.trim()) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'currentPassphrase',
          message: '現在のパスフレーズを入力してください。',
        },
      };
    }

    const validatedParamsRes = deps.vaultConfigPolicy.resolveSafeArgon2Params(null, nextParams);
    if (!validatedParamsRes.ok) {
      return validatedParamsRes;
    }

    const rewrapRes = await verifyAndRewrapMvk({
      currentPassphrase,
      nextPassphrase: currentPassphrase,
      nextKdfParams: validatedParamsRes.value,
      taskIdPrefix: 'vault-argon2-update',
      taskLabel: 'Argon2id鍵導出設定を更新（マスター鍵再ラップ）中',
      reportProgress: true,
    });
    if (!rewrapRes.ok) {
      return rewrapRes;
    }
    return {
      ok: true,
      value: { appliedArgon2Params: validatedParamsRes.value },
    };
  };

  const updateAutoLockMinutes = (minutes: number): Result<number> => {
    if (state.status === 'owner-lock-blocked') {
      return {
        ok: false,
        error: {
          code: 'OWNER_LOCK_MISMATCH',
          message: 'オーナーロック遮断中は自動ロック設定を変更できません。',
        },
      };
    }
    const validated = deps.vaultConfigPolicy.validateAutoLockMinutes(minutes);
    if (!validated.ok) {
      return validated;
    }
    autoLockMinutes = validated.value;
    updateState({
      ...state,
      autoLockMinutes,
    });
    return { ok: true, value: autoLockMinutes };
  };

  const updateBackgroundLockPolicy = (
    policy: BackgroundLockPolicy,
  ): Result<BackgroundLockPolicy> => {
    if (state.status === 'owner-lock-blocked') {
      return {
        ok: false,
        error: {
          code: 'OWNER_LOCK_MISMATCH',
          message: 'オーナーロック遮断中はバックグラウンド自動ロック設定を変更できません。',
        },
      };
    }
    const validated = deps.vaultConfigPolicy.validateBackgroundLockPolicy(policy);
    if (!validated.ok) {
      return validated;
    }
    backgroundLockPolicy = validated.value;
    updateState({
      ...state,
      backgroundLockPolicy,
    });
    return { ok: true, value: backgroundLockPolicy };
  };

  const activatePrivacyCover = (): Result<VaultSessionState> => {
    if (state.status === 'owner-lock-blocked') {
      return {
        ok: false,
        error: {
          code: 'OWNER_LOCK_MISMATCH',
          message: 'オーナーロック遮断中はプライバシーカバーを操作できません。',
        },
      };
    }
    if (state.status !== 'unlocked' || !activeKeyRing) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: 'プライバシーカバーは金庫の解錠中のみ有効化できます。',
        },
      };
    }
    const next = updateState({
      ...state,
      isPrivacyCoverActive: true,
    });
    return { ok: true, value: next };
  };

  const dismissPrivacyCover = (): Result<VaultSessionState> => {
    if (state.status === 'owner-lock-blocked') {
      return {
        ok: false,
        error: {
          code: 'OWNER_LOCK_MISMATCH',
          message: 'オーナーロック遮断中はプライバシーカバーを解除できません。',
        },
      };
    }
    if (state.status !== 'unlocked' || !activeKeyRing) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: 'プライバシーカバー解除には金庫が解錠状態である必要があります。',
        },
      };
    }
    const next = updateState({
      ...state,
      isPrivacyCoverActive: false,
      lastActivityEpochMs: deps.clock.nowEpochMs(),
    });
    return { ok: true, value: next };
  };

  const lockVaultImmediately = (): void => {
    hiddenSinceEpochMs = null;
    clearRamKeys();
    const tenantUid = state.status === 'owner-lock-blocked' ? null : state.tenantUid;
    updateState({
      status: 'locked',
      operationMode,
      autoLockMinutes,
      backgroundLockPolicy,
      lastActivityEpochMs: deps.clock.nowEpochMs(),
      tenantUid,
      isOwnerLockVerified: ownerLockVerified,
    });
  };

  const recordUserActivity = (nowEpochMs: number): void => {
    lastActivityEpochMs = nowEpochMs;
    if (state.status !== 'owner-lock-blocked') {
      updateState({ ...state, lastActivityEpochMs });
    }
  };

  const evaluateAutoLock = (nowEpochMs: number): boolean => {
    if (state.status !== 'unlocked') {
      return false;
    }
    const elapsedMs = nowEpochMs - lastActivityEpochMs;
    if (elapsedMs >= autoLockMinutes * 60_000) {
      lockVaultImmediately();
      return true;
    }
    return false;
  };

  const evaluateBackgroundAutoLock = (nowEpochMs: number): boolean => {
    if (state.status !== 'unlocked' || hiddenSinceEpochMs === null) {
      return false;
    }
    const evalRes = deps.vaultConfigPolicy.evaluateBackgroundLock({
      policy: backgroundLockPolicy,
      hiddenSinceEpochMs,
      nowEpochMs,
    });
    if (!evalRes.ok) {
      return false;
    }
    if (evalRes.value.shouldLockNow) {
      lockVaultImmediately();
      return true;
    }
    return false;
  };

  const handleVisibilityChange = (isHidden: boolean, nowEpochMs: number): boolean => {
    if (state.status !== 'unlocked') {
      if (!isHidden) {
        hiddenSinceEpochMs = null;
      }
      return false;
    }
    if (isHidden) {
      if (hiddenSinceEpochMs === null) {
        hiddenSinceEpochMs = nowEpochMs;
      }
      return evaluateBackgroundAutoLock(nowEpochMs);
    }
    const locked = evaluateBackgroundAutoLock(nowEpochMs);
    hiddenSinceEpochMs = null;
    return locked;
  };

  const handlePageHide = (): void => {
    hiddenSinceEpochMs = null;
    if (state.status === 'unlocked') {
      lockVaultImmediately();
    }
  };

  const verifyMasterPassphrase = async (passphrase: string): Promise<Result<void>> => {
    if (state.status === 'owner-lock-blocked') {
      return {
        ok: false,
        error: {
          code: 'OWNER_LOCK_MISMATCH',
          message: 'オーナーロック遮断中はパスフレーズ再認証を実行できません。',
        },
      };
    }
    if (state.status !== 'unlocked' || !activeKeyRing) {
      return {
        ok: false,
        error: {
          code: 'AUTHORIZATION_DENIED',
          message: 'マスターパスフレーズ再認証には金庫の解錠が必要です。',
        },
      };
    }
    if (typeof passphrase !== 'string' || passphrase.trim().length === 0) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'passphrase',
          message: 'マスターパスフレーズを入力してください。',
        },
      };
    }

    const headerRes = await loadHeader();
    if (!headerRes.ok) {
      return headerRes;
    }

    const taskId = `vault-reauth-${deps.clock.nowEpochMs()}`;
    deps.uiFeedback.beginTask(taskId, 'マスターパスフレーズを再認証中');

    const salt = decodeBytesBase64(headerRes.value.passphraseSaltBase64);
    const derivedMvkRes = await deps.cryptoWorker.deriveMvkAsync(
      passphrase,
      salt,
      headerRes.value.kdfParams,
      (ev) => deps.uiFeedback.updateTaskProgress(taskId, ev.percent),
    );
    if (!derivedMvkRes.ok) {
      deps.uiFeedback.finishTask(taskId, {
        ok: false,
        rawErrorMessage: derivedMvkRes.error.message,
      });
      return derivedMvkRes;
    }

    let verifiedTempRing: UnlockedKeyRing | null = null;
    try {
      const verifyUnlock = deps.keyHierarchy.unlockHierarchy(
        derivedMvkRes.value,
        headerRes.value.wrappedKeys,
      );
      if (!verifyUnlock.ok) {
        deps.uiFeedback.finishTask(taskId, {
          ok: false,
          rawErrorMessage: 'マスターパスフレーズが一致しません。',
        });
        return {
          ok: false,
          error: {
            code: 'AUTHENTICATION_FAILED',
            message: 'マスターパスフレーズが一致しません。',
          },
        };
      }
      verifiedTempRing = verifyUnlock.value;
      deps.uiFeedback.finishTask(taskId, { ok: true });
      return { ok: true, value: undefined };
    } finally {
      zeroizeBytes(derivedMvkRes.value);
      if (verifiedTempRing) {
        deps.keyHierarchy.zeroizeKeyRing(verifiedTempRing);
      }
    }
  };

  return {
    getState,
    getActiveArgon2Params,
    selectOperationMode,
    signInAndVerifyOwnerLock,
    initializeNewVault,
    unlockVault,
    recoverVaultWith24Words,
    verifyMasterPassphrase,
    changePassphrase,
    updateArgon2Parameters,
    updateAutoLockMinutes,
    updateBackgroundLockPolicy,
    activatePrivacyCover,
    dismissPrivacyCover,
    lockVaultImmediately,
    recordUserActivity,
    evaluateAutoLock,
    handleVisibilityChange,
    evaluateBackgroundAutoLock,
    handlePageHide,
  };
}
