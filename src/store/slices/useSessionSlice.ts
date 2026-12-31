/**
 * Vault Store Slice 3: Session, Auth, Owner Lock, Key Lifecycle & Mode Switching (O-01 + B-06 synced)
 * 所属抽象層: orchestrator (store/slices)
 */

import { useCallback, useEffect, useRef } from 'react';
import { browserCsprng, defaultCryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient';
import { defaultB02IndexedDbVaultStore } from '../../adapters/storage/b02IndexedDbVaultStore';
import { browserDisplayPreferenceStore } from '../../adapters/storage/browserDisplayPreferenceStore';
import { defaultGoogleDriveClient } from '../../adapters/storage/googleDriveClient';
import { indexedDbVaultStore } from '../../adapters/storage/indexedDbVaultStore';
import { base64Codec } from '../../domain/common/base64';
import type { Result as CommonResult } from '../../domain/common/contracts';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import type {
  BackgroundLockPolicy,
  Argon2Params as PolicyArgon2Params,
  ProtectedSessionAction,
  ReauthTimeoutPreset,
} from '../../domain/config/vaultConfigPolicy.contract';
import type { CascadeEnvelope, OperationMode, Result } from '../../domain/contracts';
import type {
  CaseRecord,
  GlobalVaultPayload,
  OfflineSyncQueueRecord,
  VaultKeyHeader,
} from '../contracts';
import {
  buildInitialGlobalPayloadWithDisplayPrefs,
  mergeUnlockedGlobalPayloadAndSyncDisplayPrefs,
  resetGlobalPayloadPreservingDisplayPrefs,
} from '../services/displayPreferenceLifecycle';
import { vaultKeyLifecycleService } from '../services/vaultKeyLifecycleService';
import type { SyncSliceResult } from './useSyncSlice';
import type { UiFeedbackSliceResult } from './useUiFeedbackSlice';
import {
  b04DropboxClient,
  createEmptyCase,
  createInitialGlobalPayload,
  IDB_KEY_CASE_PREFIX,
  IDB_KEY_GLOBAL,
  IDB_KEY_HEADER,
  IDB_KEY_OFFLINE_QUEUE,
  type InstanceLockStatus,
  makeAad,
  SS_DRIVE_OAUTH_STATE,
  SS_DROPBOX_PKCE_CLIENT_ID,
  SS_DROPBOX_PKCE_REDIRECT,
  SS_DROPBOX_PKCE_STATE,
  SS_DROPBOX_PKCE_VERIFIER,
  toStoreResult,
  unwrapKeyCompat,
  type VaultCoreBridge,
  zeroizeBytes,
} from './vaultStoreTypes';

export interface SessionSliceDeps {
  readonly bridge: VaultCoreBridge;
  readonly ui: UiFeedbackSliceResult;
  readonly sync: SyncSliceResult;
}

export interface SessionSliceResult {
  readonly clearRecoveryKeyBanner: () => void;
  readonly lockVaultNow: () => void;
  readonly signInGoogleAndCheckOwner: (
    requestDriveScope?: boolean,
  ) => Promise<Result<InstanceLockStatus>>;
  readonly signOutGoogle: () => Promise<void>;
  readonly configureByoFirebase: (configJson: string, databaseId?: string) => Promise<Result<true>>;
  readonly createNewVault: (params: {
    passphrase: string;
    operationMode: OperationMode;
    highMemoryArgon2?: boolean;
    argon2Params?: Partial<PolicyArgon2Params>;
    autoLockMinutes?: number;
    backgroundLockPolicy?: BackgroundLockPolicy;
  }) => Promise<Result<{ recoveryKey: string }>>;
  readonly unlockVault: (passphrase: string) => Promise<Result<true>>;
  readonly recoverVaultWithKey: (
    recoveryKey: string,
    newPassphrase: string,
  ) => Promise<Result<true>>;
  readonly changeVaultPassphrase: (
    currentPassphrase: string,
    newPassphrase: string,
  ) => Promise<Result<true>>;
  readonly updateVaultArgon2Params: (
    currentPassphrase: string,
    nextParams: PolicyArgon2Params,
  ) => Promise<Result<true>>;
  readonly switchOperationMode: (mode: OperationMode) => Promise<Result<true>>;
  readonly deleteLocalVault: () => Promise<Result<true>>;
  readonly isPrivacyCoverActive: boolean;
  readonly activatePrivacyCover: () => void;
  readonly dismissPrivacyCover: (passphrase?: string) => Promise<CommonResult<void>>;
  readonly backgroundLockPolicy: BackgroundLockPolicy;
  readonly updateBackgroundLockPolicy: (
    policy: BackgroundLockPolicy,
  ) => Promise<CommonResult<BackgroundLockPolicy>>;
  readonly reauthTimeoutPreset: ReauthTimeoutPreset;
  readonly lastReauthVerifiedAtMs: number | null;
  readonly evaluateReauthRequired: () => boolean;
  readonly evaluateProtectedActionReauth: (action: ProtectedSessionAction) => boolean;
  readonly requestRealNameDisplay: (passphrase?: string) => Promise<CommonResult<void>>;
  readonly verifyVaultMasterPassphrase: (passphrase: string) => Promise<CommonResult<void>>;
  readonly changeReauthTimeoutPreset: (
    nextPreset: ReauthTimeoutPreset,
    passphrase?: string,
  ) => Promise<
    CommonResult<{
      readonly nextPreset: ReauthTimeoutPreset;
      readonly nextLastVerifiedAtMs: number | null;
      readonly direction: 'tightening' | 'unchanged' | 'relaxing';
    }>
  >;
}

/**
 * REQ-114 / SLICE-C08 (v1.6同期): マスターパスフレーズ再認証タイムアウト切替ポリシーの純粋判定＆適用。
 * - 全方向（厳格化・緩和・同一）でパスフレーズ入力不要で即時切替する。
 * - 厳格化（tightening）または always への切替時は既存の確認セッション時刻を null へ破棄する。
 * - 緩和（relaxing）・同一（unchanged）時は既存の確認セッション時刻を維持する。
 */
export async function applyReauthTimeoutPolicyChange(params: {
  readonly currentPreset: ReauthTimeoutPreset;
  readonly nextPreset: ReauthTimeoutPreset;
  readonly currentLastVerifiedAtMs: number | null;
  readonly nowEpochMs: number;
  readonly passphrase?: string;
  readonly verifyPassphrase: (passphrase: string) => Promise<CommonResult<void>>;
}): Promise<
  CommonResult<{
    readonly nextPreset: ReauthTimeoutPreset;
    readonly nextLastVerifiedAtMs: number | null;
    readonly direction: 'tightening' | 'unchanged' | 'relaxing';
  }>
> {
  const transitionRes = vaultConfigPolicy.evaluateReauthPolicyTransition(
    params.currentPreset,
    params.nextPreset,
  );
  if (!transitionRes.ok) {
    return transitionRes;
  }
  const { direction, requiresPassphraseConfirmation, shouldClearExistingReauthSession } =
    transitionRes.value;

  if (direction === 'tightening' || shouldClearExistingReauthSession) {
    return {
      ok: true,
      value: {
        nextPreset: params.nextPreset,
        nextLastVerifiedAtMs: null,
        direction,
      },
    };
  }

  if (!requiresPassphraseConfirmation) {
    return {
      ok: true,
      value: {
        nextPreset: params.nextPreset,
        nextLastVerifiedAtMs: params.currentLastVerifiedAtMs,
        direction,
      },
    };
  }

  const candidate = params.passphrase ?? '';
  if (candidate.trim().length === 0) {
    return {
      ok: false,
      error: {
        code: 'AUTHENTICATION_FAILED',
        message: 'マスターパスフレーズによる本人確認が必要です。',
      },
    };
  }

  const authRes = await params.verifyPassphrase(candidate);
  if (!authRes.ok) {
    return authRes;
  }

  return {
    ok: true,
    value: {
      nextPreset: params.nextPreset,
      nextLastVerifiedAtMs: params.nowEpochMs,
      direction,
    },
  };
}

/**
 * REQ-110 / SLICE-C08c: 金庫ロック時の再認証セッション破棄。
 */
export function resetReauthStateOnVaultLock(): { readonly lastReauthVerifiedAtMs: null } {
  return { lastReauthVerifiedAtMs: null };
}

export function useSessionSlice(deps: SessionSliceDeps): SessionSliceResult {
  const { bridge, ui, sync } = deps;
  const {
    runtime,
    keyRingRef,
    lastActivityRef,
    localCipherTagRef,
    setIsBooting,
    setHasExistingVault,
    isUnlocked,
    setIsUnlocked,
    header,
    setHeader,
    setRecoveryKeyJustCreated,
    firebaseUser,
    setFirebaseUser,
    setDriveAccessToken,
    setDropboxAccessToken,
    setDriveQuota,
    setOfflineSyncQueue,
    setSyncConflicts,
    ownerLockStatus,
    setOwnerLockStatus,
    setFirebaseReachable,
    globalData,
    setGlobalData,
    setCases,
    setActiveCaseId,
    lastReauthVerifiedAtMs,
    setLastReauthVerifiedAtMs,
    isPrivacyCoverActive,
    setIsPrivacyCoverActive,
    decryptAndLoadVaultRef,
  } = bridge;
  const { runTrackedTask, setNoticeBanner, setLivePseudonymMode } = ui;
  const { persistGlobalEncrypted, persistCaseEncrypted, commitGlobalData } = sync;
  const firebaseGateway = runtime.b06Firebase;

  // Boot check: IndexedDB existing vault header, offline queue & B-06 Firebase auth subscription
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const storedHeaderRes = await indexedDbVaultStore.get<VaultKeyHeader>('kv', IDB_KEY_HEADER);
        if (active && storedHeaderRes.ok && storedHeaderRes.value) {
          setHeader(storedHeaderRes.value);
          setHasExistingVault(true);
        }
        const storedQueueRes = await indexedDbVaultStore.get<readonly OfflineSyncQueueRecord[]>(
          'kv',
          IDB_KEY_OFFLINE_QUEUE,
        );
        if (active && storedQueueRes.ok && Array.isArray(storedQueueRes.value)) {
          setOfflineSyncQueue(storedQueueRes.value);
        }
      } finally {
        if (active) setIsBooting(false);
      }
    })();

    const authSubRes = firebaseGateway.subscribeAuthState((snapshot) => {
      if (snapshot.status === 'signed-in') {
        setFirebaseUser(snapshot.user);
        if (snapshot.driveAccessToken) {
          setDriveAccessToken(snapshot.driveAccessToken);
          void defaultGoogleDriveClient.getQuota(snapshot.driveAccessToken).then((q) => {
            if (q.ok) setDriveQuota(q.value);
          });
        }
      } else {
        setFirebaseUser(null);
      }
    });

    // Capture BYO Google Drive OAuth implicit hash callback or Dropbox PKCE code callback
    try {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const hashToken = hashParams.get('access_token');
      const hashState = hashParams.get('state');
      const expectedDriveState = window.sessionStorage.getItem(SS_DRIVE_OAUTH_STATE);
      if (hashToken && hashState && expectedDriveState && hashState === expectedDriveState) {
        window.sessionStorage.removeItem(SS_DRIVE_OAUTH_STATE);
        setDriveAccessToken(hashToken);
        void defaultGoogleDriveClient.getQuota(hashToken).then((q) => {
          if (q.ok) setDriveQuota(q.value);
        });
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        setNoticeBanner({
          tone: 'info',
          message:
            'Google Drive（BYO OAuth / drive.file）のアクセストークンをメモリ上に取得しました。',
        });
      }

      const queryParams = new URLSearchParams(window.location.search);
      const authCode = queryParams.get('code');
      const queryState = queryParams.get('state');
      const expectedDropboxState = window.sessionStorage.getItem(SS_DROPBOX_PKCE_STATE);
      const savedVerifier = window.sessionStorage.getItem(SS_DROPBOX_PKCE_VERIFIER);
      const savedClientId = window.sessionStorage.getItem(SS_DROPBOX_PKCE_CLIENT_ID);
      const savedRedirect = window.sessionStorage.getItem(SS_DROPBOX_PKCE_REDIRECT);
      if (
        authCode &&
        queryState &&
        expectedDropboxState &&
        queryState === expectedDropboxState &&
        savedVerifier &&
        savedClientId &&
        savedRedirect
      ) {
        window.sessionStorage.removeItem(SS_DROPBOX_PKCE_STATE);
        window.sessionStorage.removeItem(SS_DROPBOX_PKCE_VERIFIER);
        window.sessionStorage.removeItem(SS_DROPBOX_PKCE_CLIENT_ID);
        window.sessionStorage.removeItem(SS_DROPBOX_PKCE_REDIRECT);
        window.history.replaceState(null, '', window.location.pathname);
        void b04DropboxClient
          .exchangePkceCode({
            clientId: savedClientId,
            redirectUri: savedRedirect,
            code: authCode,
            codeVerifier: savedVerifier,
          })
          .then((res) => {
            if (!active) return;
            if (res.ok) {
              setDropboxAccessToken(res.value.accessToken);
              setNoticeBanner({
                tone: 'info',
                message: 'Dropbox（OAuth 2.0 PKCE）のアクセストークンをメモリ上に取得しました。',
              });
            } else {
              setNoticeBanner({ tone: 'error', message: res.error.message });
            }
          });
      }
    } catch {
      const storageRestricted = true;
      void storageRestricted;
    }

    return () => {
      active = false;
      if (authSubRes.ok) authSubRes.value();
    };
  }, [
    firebaseGateway,
    setIsBooting,
    setHeader,
    setHasExistingVault,
    setOfflineSyncQueue,
    setFirebaseUser,
    setDriveAccessToken,
    setDropboxAccessToken,
    setDriveQuota,
    setNoticeBanner,
  ]);

  const hiddenSinceRef = useRef<number | null>(null);
  const backgroundLockPolicy: BackgroundLockPolicy = globalData.backgroundLockPolicy ?? '5m';

  const lockVaultNow = useCallback(() => {
    hiddenSinceRef.current = null;
    const kr = keyRingRef.current;
    if (kr.mvk && kr.glk) {
      vaultKeyLifecycleService.zeroizeKeyMaterial({
        mvk: kr.mvk,
        glk: kr.glk,
        caseKeys: kr.caseKeys,
      });
    } else {
      if (kr.mvk) zeroizeBytes(kr.mvk);
      if (kr.glk) zeroizeBytes(kr.glk);
      for (const ck of kr.caseKeys.values()) zeroizeBytes(ck);
      kr.caseKeys.clear();
    }
    kr.mvk = null;
    kr.glk = null;
    runtime.o01Session.lockVaultImmediately();
    setIsUnlocked(false);
    setIsPrivacyCoverActive(false);
    setLastReauthVerifiedAtMs(resetReauthStateOnVaultLock().lastReauthVerifiedAtMs);
    setRecoveryKeyJustCreated(null);
    setCases([]);
    const preservedGlobal = resetGlobalPayloadPreservingDisplayPrefs(
      bridge.globalDataRef.current,
      browserDisplayPreferenceStore,
    );
    bridge.globalDataRef.current = preservedGlobal;
    setGlobalData(preservedGlobal);
    setNoticeBanner({
      tone: 'info',
      message: '金庫を完全ロックし、メモリ内のすべての復号鍵をゼロ消去しました。',
    });
  }, [
    bridge.globalDataRef,
    keyRingRef,
    runtime,
    setIsUnlocked,
    setIsPrivacyCoverActive,
    setLastReauthVerifiedAtMs,
    setRecoveryKeyJustCreated,
    setCases,
    setGlobalData,
    setNoticeBanner,
  ]);

  // Publish live lockVaultNow into shared bridge ref so SyncSlice can trigger relock on remote credential change
  bridge.lockVaultNowRef.current = lockVaultNow;

  useEffect(() => {
    if (!isUnlocked) {
      hiddenSinceRef.current = null;
      return;
    }
    const touch = () => {
      lastActivityRef.current = Date.now();
    };
    const evaluateHiddenLock = (nowMs: number) => {
      if (hiddenSinceRef.current === null) return false;
      const evalRes = vaultConfigPolicy.evaluateBackgroundLock({
        policy: backgroundLockPolicy,
        hiddenSinceEpochMs: hiddenSinceRef.current,
        nowEpochMs: nowMs,
      });
      if (evalRes.ok && evalRes.value.shouldLockNow) {
        lockVaultNow();
        return true;
      }
      return false;
    };
    const handleVisibilityChange = () => {
      const nowMs = Date.now();
      if (typeof document !== 'undefined' && document.hidden) {
        if (hiddenSinceRef.current === null) {
          hiddenSinceRef.current = nowMs;
        }
        evaluateHiddenLock(nowMs);
        return;
      }
      const locked = evaluateHiddenLock(nowMs);
      if (!locked) {
        hiddenSinceRef.current = null;
      }
    };
    const handlePageHide = () => {
      // REQ-140: Unconditional immediate Zeroize on pagehide regardless of backgroundLockPolicy
      lockVaultNow();
    };

    window.addEventListener('pointerdown', touch, { passive: true });
    window.addEventListener('keydown', touch, { passive: true });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    window.addEventListener('pagehide', handlePageHide);
    const interval = window.setInterval(() => {
      const nowMs = Date.now();
      if (evaluateHiddenLock(nowMs)) {
        return;
      }
      const limitMs = Math.max(1, globalData.autoLockMinutes) * 60_000;
      if (nowMs - lastActivityRef.current >= limitMs) {
        lockVaultNow();
      }
    }, 15_000);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      window.removeEventListener('pagehide', handlePageHide);
      window.clearInterval(interval);
    };
  }, [isUnlocked, globalData.autoLockMinutes, backgroundLockPolicy, lastActivityRef, lockVaultNow]);

  const signInGoogleAndCheckOwner = useCallback(
    async (requestDriveScope = true): Promise<Result<InstanceLockStatus>> =>
      runTrackedTask('Googleアカウント認証とオーナー権限を確認中', async (setPct) => {
        setPct(20);
        const reachRes = await firebaseGateway.testConnection();
        setFirebaseReachable(reachRes.ok ? reachRes.value.reachable : false);
        setPct(45);
        const loginRes = await firebaseGateway.signInWithGoogle({ requestDriveScope });
        if (!loginRes.ok) return toStoreResult(loginRes);
        const signedInUser = loginRes.value;
        setFirebaseUser(signedInUser);
        setDriveAccessToken(signedInUser.driveAccessToken ?? null);
        setPct(75);
        const lockRes = await firebaseGateway.readOrClaimOwnerLock(signedInUser);
        if (!lockRes.ok) return toStoreResult(lockRes);
        const lock: InstanceLockStatus = {
          claimed: Boolean(lockRes.value.state.ownerUid),
          isCurrentUserOwner: lockRes.value.state.ownerUid === signedInUser.uid,
          allowPublicSignup: lockRes.value.state.allowPublicSignup,
        };
        setOwnerLockStatus(lock);
        if (!lock.isCurrentUserOwner && !lock.allowPublicSignup) {
          setNoticeBanner({
            tone: 'warn',
            message:
              'このホストFirebase枠はデプロイオーナー専用です。完全ローカル（Mode A）・ご自身のクラウド（Mode B）・BYO Firebase（Mode C-1）またはForkデプロイをご利用ください。',
          });
        }
        setPct(100);
        return { ok: true, value: lock };
      }),
    [
      firebaseGateway,
      runTrackedTask,
      setFirebaseReachable,
      setFirebaseUser,
      setDriveAccessToken,
      setOwnerLockStatus,
      setNoticeBanner,
    ],
  );

  const signOutGoogle = useCallback(async () => {
    await firebaseGateway.signOut();
    setFirebaseUser(null);
    setDriveAccessToken(null);
    setDriveQuota(null);
    setOwnerLockStatus(null);
  }, [firebaseGateway, setFirebaseUser, setDriveAccessToken, setDriveQuota, setOwnerLockStatus]);

  const configureByoFirebase = useCallback(
    async (configJson: string, databaseId?: string): Promise<Result<true>> => {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(configJson) as Record<string, unknown>;
      } catch {
        return {
          ok: false,
          error: { code: 'PARSE_FAILED', message: 'Firebase設定JSONの解析に失敗しました。' },
        };
      }
      if (!parsed.apiKey || !parsed.projectId) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'apiKey と projectId を含むFirebase設定JSONを入力してください。',
          },
        };
      }
      return runTrackedTask('BYO Firebase 接続を検証・反映中', async (setPct) => {
        setPct(30);
        const connRes = await firebaseGateway.connectDefaultOrByo({
          apiKey: String(parsed.apiKey),
          authDomain: String(parsed.authDomain ?? `${String(parsed.projectId)}.firebaseapp.com`),
          projectId: String(parsed.projectId),
          appId: String(parsed.appId ?? ''),
          ...(databaseId ? { firestoreDatabaseId: databaseId } : {}),
        });
        if (!connRes.ok) return toStoreResult(connRes);
        setPct(65);
        const reachRes = await firebaseGateway.testConnection();
        setFirebaseReachable(reachRes.ok ? reachRes.value.reachable : false);
        if (isUnlocked && header) {
          await commitGlobalData(
            (g) => ({ ...g, byoFirebaseConfigJson: configJson }),
            'BYO Firebase設定を暗号化保存中',
          );
        }
        setNoticeBanner({
          tone: 'info',
          message: `BYO Firebase（${String(parsed.projectId)}）へ切り替えました。`,
        });
        setPct(100);
        return { ok: true, value: true };
      });
    },
    [
      firebaseGateway,
      isUnlocked,
      header,
      commitGlobalData,
      runTrackedTask,
      setFirebaseReachable,
      setNoticeBanner,
    ],
  );

  const createNewVault = useCallback(
    async (params: {
      passphrase: string;
      operationMode: OperationMode;
      highMemoryArgon2?: boolean;
      argon2Params?: Partial<PolicyArgon2Params>;
      autoLockMinutes?: number;
      backgroundLockPolicy?: BackgroundLockPolicy;
    }): Promise<Result<{ recoveryKey: string }>> => {
      if (params.passphrase.length < 8) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'マスターパスフレーズは8文字以上で設定してください。',
          },
        };
      }
      if (params.operationMode === 'owner-firebase') {
        if (
          !firebaseUser ||
          (ownerLockStatus &&
            !ownerLockStatus.isCurrentUserOwner &&
            !ownerLockStatus.allowPublicSignup)
        ) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message:
                'ホストFirebase枠はデプロイオーナー本人のみ利用可能です。Mode A / B / C-1 をお選びください。',
            },
          };
        }
      }

      const validatedAutoLockRes =
        params.autoLockMinutes !== undefined
          ? vaultConfigPolicy.validateAutoLockMinutes(params.autoLockMinutes)
          : { ok: true as const, value: 15 };
      if (!validatedAutoLockRes.ok) {
        return toStoreResult(validatedAutoLockRes);
      }

      const requestedArgon2: Partial<PolicyArgon2Params> | undefined =
        params.argon2Params ??
        (params.highMemoryArgon2
          ? { memoryKiB: 131072, iterations: 4, parallelism: 1 }
          : undefined);
      const navWithMemory = navigator as Navigator & { readonly deviceMemory?: number };
      const deviceMemoryGiB =
        typeof navWithMemory.deviceMemory === 'number' ? navWithMemory.deviceMemory : null;
      const resolvedArgon2Res = vaultConfigPolicy.resolveSafeArgon2Params(
        deviceMemoryGiB,
        requestedArgon2,
      );
      if (!resolvedArgon2Res.ok) {
        return toStoreResult(resolvedArgon2Res);
      }

      return runTrackedTask(
        'Argon2id鍵導出および二重カスケードE2EE金庫を作成中',
        async (setPct) => {
          const nowIso = new Date().toISOString();
          const tenantUid = firebaseUser?.uid ?? `local_${Date.now().toString(36)}`;
          const argon2Params = {
            memoryKiB: resolvedArgon2Res.value.memoryKiB,
            iterations: resolvedArgon2Res.value.iterations,
            parallelism: resolvedArgon2Res.value.parallelism,
            saltBase64: base64Codec.encodeBase64(browserCsprng.getBytes(32)),
          };
          setPct(25);
          const { result: kekRes, usedParams } = await defaultCryptoWorkerClient.deriveKekAsync(
            params.passphrase,
            argon2Params,
          );
          if (!kekRes.ok) return kekRes;
          setPct(55);

          const initialCaseId = 'case_001';
          const initRes = vaultKeyLifecycleService.initializeKeyHierarchy({
            tenantUid,
            operationMode: params.operationMode,
            initialCaseId,
            kek: kekRes.value,
            usedArgon2Params: usedParams,
            nowIso,
            rng: browserCsprng,
          });
          zeroizeBytes(kekRes.value);
          if (!initRes.ok) return initRes;

          const { header: newHeader, recoveryKey, keyMaterial } = initRes.value;
          const validatedBgPolicyRes =
            params.backgroundLockPolicy !== undefined
              ? vaultConfigPolicy.validateBackgroundLockPolicy(params.backgroundLockPolicy)
              : { ok: true as const, value: '5m' as BackgroundLockPolicy };
          const initGlobal: GlobalVaultPayload = {
            ...buildInitialGlobalPayloadWithDisplayPrefs(browserDisplayPreferenceStore, {
              darkMode: bridge.globalDataRef.current.darkMode,
              fontSize: bridge.globalDataRef.current.fontSize,
            }),
            autoLockMinutes: validatedAutoLockRes.value,
            backgroundLockPolicy: validatedBgPolicyRes.ok ? validatedBgPolicyRes.value : '5m',
          };
          const initCase = createEmptyCase(
            initialCaseId,
            '事案 1（初期ワークスペース）',
            'loan',
            nowIso,
          );

          keyRingRef.current = {
            mvk: keyMaterial.mvk,
            glk: keyMaterial.glk,
            caseKeys: keyMaterial.caseKeys,
          };
          setPct(80);

          await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, newHeader);
          await persistGlobalEncrypted(initGlobal, newHeader);
          await persistCaseEncrypted(initCase, newHeader);
          void sync.pushEncryptedVaultKeyHeader('vault-init', newHeader);

          bridge.headerRef.current = newHeader;
          bridge.globalDataRef.current = initGlobal;
          setHeader(newHeader);
          setHasExistingVault(true);
          setGlobalData(initGlobal);
          setCases([initCase]);
          setActiveCaseId(initialCaseId);
          setRecoveryKeyJustCreated(recoveryKey);
          setIsUnlocked(true);
          setLastReauthVerifiedAtMs(Date.now());
          lastActivityRef.current = Date.now();
          setPct(100);
          return { ok: true, value: { recoveryKey } };
        },
      );
    },
    [
      firebaseUser,
      ownerLockStatus,
      keyRingRef,
      lastActivityRef,
      persistGlobalEncrypted,
      persistCaseEncrypted,
      runTrackedTask,
      setHeader,
      setHasExistingVault,
      setGlobalData,
      setCases,
      setActiveCaseId,
      setRecoveryKeyJustCreated,
      setIsUnlocked,
      bridge.globalDataRef,
      bridge.headerRef,
      sync.pushEncryptedVaultKeyHeader,
      setLastReauthVerifiedAtMs,
    ],
  );

  const decryptAndLoadVaultWithMaterial = useCallback(
    async (
      keyMaterial: {
        readonly mvk: Uint8Array;
        readonly glk: Uint8Array;
        readonly caseKeys: Map<string, Uint8Array>;
      },
      storedHeader: VaultKeyHeader,
    ): Promise<Result<true>> => {
      const globalEnvRes = await indexedDbVaultStore.get<CascadeEnvelope>('kv', IDB_KEY_GLOBAL);
      let loadedGlobal = createInitialGlobalPayload();
      if (globalEnvRes.ok && globalEnvRes.value) {
        const ver = Number(globalEnvRes.value.aadCanonical.split('|')[5] ?? '1') || 1;
        const decG = await defaultCryptoWorkerClient.decryptJsonAsync<GlobalVaultPayload>(
          globalEnvRes.value,
          keyMaterial.glk,
          makeAad(storedHeader.tenantUid, 'global', 'GLOBAL', 'global-masters', 'global_main', ver),
        );
        if (!decG.ok) {
          vaultKeyLifecycleService.zeroizeKeyMaterial(keyMaterial);
          return decG;
        }
        loadedGlobal = decG.value;
      }

      const loadedCases: CaseRecord[] = [];
      for (const [cid, ck] of keyMaterial.caseKeys.entries()) {
        const caseEnvRes = await indexedDbVaultStore.get<CascadeEnvelope>(
          'kv',
          `${IDB_KEY_CASE_PREFIX}${cid}`,
        );
        if (caseEnvRes.ok && caseEnvRes.value) {
          const ver = Number(caseEnvRes.value.aadCanonical.split('|')[5] ?? '1') || 1;
          const decC = await defaultCryptoWorkerClient.decryptJsonAsync<CaseRecord>(
            caseEnvRes.value,
            ck,
            makeAad(storedHeader.tenantUid, 'case', cid, 'case-chunk', cid, ver),
          );
          if (!decC.ok) {
            vaultKeyLifecycleService.zeroizeKeyMaterial(keyMaterial);
            return decC;
          }
          loadedCases.push(decC.value);
        }
      }

      keyRingRef.current = {
        mvk: keyMaterial.mvk,
        glk: keyMaterial.glk,
        caseKeys: keyMaterial.caseKeys,
      };
      if (globalEnvRes.ok && globalEnvRes.value) {
        localCipherTagRef.current.set(
          'global_main',
          globalEnvRes.value.ciphertextBase64.slice(0, 32),
        );
      }
      if (storedHeader.operationMode === 'byo-firebase' && loadedGlobal.byoFirebaseConfigJson) {
        try {
          const parsedByo = JSON.parse(loadedGlobal.byoFirebaseConfigJson) as Record<
            string,
            unknown
          >;
          if (parsedByo?.apiKey && parsedByo?.projectId) {
            await firebaseGateway.connectDefaultOrByo({
              apiKey: String(parsedByo.apiKey),
              authDomain: String(
                parsedByo.authDomain ?? `${String(parsedByo.projectId)}.firebaseapp.com`,
              ),
              projectId: String(parsedByo.projectId),
              appId: String(parsedByo.appId ?? ''),
            });
            const reachRes = await firebaseGateway.testConnection();
            setFirebaseReachable(reachRes.ok ? reachRes.value.reachable : false);
          }
        } catch {
          setFirebaseReachable(false);
        }
      }
      const syncedGlobal = mergeUnlockedGlobalPayloadAndSyncDisplayPrefs(
        loadedGlobal,
        browserDisplayPreferenceStore,
      );
      bridge.globalDataRef.current = syncedGlobal;
      setHeader(storedHeader);
      setGlobalData(syncedGlobal);
      setCases(loadedCases);
      setActiveCaseId(loadedCases[0]?.id ?? '');
      setIsUnlocked(true);
      setLastReauthVerifiedAtMs(Date.now());
      lastActivityRef.current = Date.now();
      return { ok: true, value: true };
    },
    [
      keyRingRef,
      localCipherTagRef,
      lastActivityRef,
      firebaseGateway,
      setFirebaseReachable,
      setHeader,
      setGlobalData,
      setCases,
      setActiveCaseId,
      setIsUnlocked,
      setLastReauthVerifiedAtMs,
      bridge.globalDataRef,
    ],
  );

  // Publish live implementation into shared bridge ref so SyncSlice.importFullEncryptedBackup can invoke it
  decryptAndLoadVaultRef.current = decryptAndLoadVaultWithMaterial;

  const unlockVault = useCallback(
    async (passphrase: string): Promise<Result<true>> => {
      const storedHeader =
        header ??
        (await indexedDbVaultStore
          .get<VaultKeyHeader>('kv', IDB_KEY_HEADER)
          .then((r) => (r.ok ? r.value : undefined)));
      if (!storedHeader) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '金庫データが見つかりません。新規作成してください。',
          },
        };
      }
      return runTrackedTask('Argon2id鍵導出およびE2EE金庫の復号を実行中', async (setPct) => {
        setPct(25);
        const { result: kekRes } = await defaultCryptoWorkerClient.deriveKekAsync(
          passphrase,
          storedHeader.argon2Params,
        );
        if (!kekRes.ok) return kekRes;
        setPct(60);
        const unlockedMat = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(
          storedHeader,
          kekRes.value,
        );
        zeroizeBytes(kekRes.value);
        if (!unlockedMat.ok) return unlockedMat;
        setPct(80);
        const loaded = await decryptAndLoadVaultWithMaterial(unlockedMat.value, storedHeader);
        setPct(100);
        return loaded;
      });
    },
    [header, decryptAndLoadVaultWithMaterial, runTrackedTask],
  );

  const recoverVaultWithKey = useCallback(
    async (recoveryKey: string, newPassphrase: string): Promise<Result<true>> => {
      if (newPassphrase.length < 8) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '新しいパスフレーズは8文字以上で入力してください。',
          },
        };
      }
      const storedHeader =
        header ??
        (await indexedDbVaultStore
          .get<VaultKeyHeader>('kv', IDB_KEY_HEADER)
          .then((r) => (r.ok ? r.value : undefined)));
      if (!storedHeader) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '復旧対象の金庫が見つかりません。' },
        };
      }
      return runTrackedTask(
        'リカバリーキー検証および新パスフレーズでのMVK再ラップ中',
        async (setPct) => {
          const recRaw = vaultKeyLifecycleService.decodeRecoveryKeyWithLegacyFallback(recoveryKey);
          if (!recRaw.ok) return recRaw;
          setPct(30);
          const mvkRes = unwrapKeyCompat(
            storedHeader.wrappedMvkByRecovery,
            recRaw.value,
            makeAad(storedHeader.tenantUid, 'global', 'GLOBAL', 'mvk', 'recovery'),
          );
          zeroizeBytes(recRaw.value);
          if (!mvkRes.ok) {
            return {
              ok: false,
              error: { code: 'CRYPTO_AUTH_FAILED', message: 'リカバリーキーが一致しません。' },
            };
          }
          setPct(60);
          const newArgon2 = defaultCryptoWorkerClient.createDefaultArgon2Params(false);
          const { result: newKekRes, usedParams } = await defaultCryptoWorkerClient.deriveKekAsync(
            newPassphrase,
            newArgon2,
          );
          if (!newKekRes.ok) {
            zeroizeBytes(mvkRes.value);
            return newKekRes;
          }
          const nextHeaderRes = vaultKeyLifecycleService.rewrapMvkWithNewKek({
            header: storedHeader,
            mvk: mvkRes.value,
            newKek: newKekRes.value,
            newArgon2Params: usedParams,
            nowIso: new Date().toISOString(),
            rng: browserCsprng,
          });
          zeroizeBytes(mvkRes.value);
          if (!nextHeaderRes.ok) {
            zeroizeBytes(newKekRes.value);
            return nextHeaderRes;
          }
          await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, nextHeaderRes.value);
          const unlockedMat = vaultKeyLifecycleService.unlockKeyHierarchyWithKek(
            nextHeaderRes.value,
            newKekRes.value,
          );
          zeroizeBytes(newKekRes.value);
          if (!unlockedMat.ok) return unlockedMat;
          setPct(85);
          const loaded = await decryptAndLoadVaultWithMaterial(
            unlockedMat.value,
            nextHeaderRes.value,
          );
          if (loaded.ok) {
            void sync.pushEncryptedVaultKeyHeader('passphrase-change', nextHeaderRes.value);
          }
          return loaded;
        },
      );
    },
    [header, decryptAndLoadVaultWithMaterial, runTrackedTask, sync],
  );

  const changeVaultPassphrase = useCallback(
    async (currentPassphrase: string, newPassphrase: string): Promise<Result<true>> => {
      if (!header || !keyRingRef.current.mvk) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '金庫が解錠されていません。' },
        };
      }
      if (newPassphrase.length < 8) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '新しいパスフレーズは8文字以上にしてください。',
          },
        };
      }
      return runTrackedTask('パスフレーズ検証とMVK再ラップを実行中', async (setPct) => {
        const { result: curKek } = await defaultCryptoWorkerClient.deriveKekAsync(
          currentPassphrase,
          header.argon2Params,
        );
        if (!curKek.ok) return curKek;
        const verifyMvk = unwrapKeyCompat(
          header.wrappedMvkByKek,
          curKek.value,
          makeAad(header.tenantUid, 'global', 'GLOBAL', 'mvk', 'kek'),
        );
        zeroizeBytes(curKek.value);
        if (!verifyMvk.ok) {
          return {
            ok: false,
            error: {
              code: 'CRYPTO_AUTH_FAILED',
              message: '現在のパスフレーズが正しくありません。',
            },
          };
        }
        setPct(55);
        const newArgon2 = defaultCryptoWorkerClient.createDefaultArgon2Params(false);
        const { result: newKek, usedParams } = await defaultCryptoWorkerClient.deriveKekAsync(
          newPassphrase,
          newArgon2,
        );
        if (!newKek.ok) {
          zeroizeBytes(verifyMvk.value);
          return newKek;
        }
        const nextHeaderRes = vaultKeyLifecycleService.rewrapMvkWithNewKek({
          header,
          mvk: verifyMvk.value,
          newKek: newKek.value,
          newArgon2Params: usedParams,
          nowIso: new Date().toISOString(),
          rng: browserCsprng,
        });
        zeroizeBytes(newKek.value);
        zeroizeBytes(verifyMvk.value);
        if (!nextHeaderRes.ok) return nextHeaderRes;

        await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, nextHeaderRes.value);
        bridge.headerRef.current = nextHeaderRes.value;
        setHeader(nextHeaderRes.value);
        void sync.pushEncryptedVaultKeyHeader('passphrase-change', nextHeaderRes.value);
        setPct(100);
        setNoticeBanner({
          tone: 'info',
          message: 'マスターパスフレーズを更新しました（既存ファイルの再暗号化は不要です）。',
        });
        return { ok: true, value: true };
      });
    },
    [header, keyRingRef, runTrackedTask, setHeader, setNoticeBanner, bridge.headerRef, sync],
  );

  const updateVaultArgon2Params = useCallback(
    async (currentPassphrase: string, nextParams: PolicyArgon2Params): Promise<Result<true>> => {
      if (!header || !keyRingRef.current.mvk) {
        return {
          ok: false,
          error: { code: 'CRYPTO_INVALID_KEY', message: '金庫が解錠されていません。' },
        };
      }
      const resolvedRes = vaultConfigPolicy.resolveSafeArgon2Params(null, nextParams);
      if (!resolvedRes.ok) {
        return toStoreResult(resolvedRes);
      }
      return runTrackedTask('Argon2id鍵導出パラメータを更新（MVK再ラップ）中', async (setPct) => {
        setPct(15);
        const { result: curKek } = await defaultCryptoWorkerClient.deriveKekAsync(
          currentPassphrase,
          header.argon2Params,
        );
        if (!curKek.ok) return curKek;
        const verifyMvk = unwrapKeyCompat(
          header.wrappedMvkByKek,
          curKek.value,
          makeAad(header.tenantUid, 'global', 'GLOBAL', 'mvk', 'kek'),
        );
        zeroizeBytes(curKek.value);
        if (!verifyMvk.ok) {
          return {
            ok: false,
            error: {
              code: 'CRYPTO_AUTH_FAILED',
              message: '現在のパスフレーズが正しくありません。',
            },
          };
        }
        setPct(50);
        const freshArgon2 = {
          memoryKiB: resolvedRes.value.memoryKiB,
          iterations: resolvedRes.value.iterations,
          parallelism: resolvedRes.value.parallelism,
          saltBase64: base64Codec.encodeBase64(browserCsprng.getBytes(32)),
        };
        const { result: newKek, usedParams } = await defaultCryptoWorkerClient.deriveKekAsync(
          currentPassphrase,
          freshArgon2,
        );
        if (!newKek.ok) {
          zeroizeBytes(verifyMvk.value);
          return newKek;
        }
        setPct(80);
        const nextHeaderRes = vaultKeyLifecycleService.rewrapMvkWithNewKek({
          header,
          mvk: verifyMvk.value,
          newKek: newKek.value,
          newArgon2Params: usedParams,
          nowIso: new Date().toISOString(),
          rng: browserCsprng,
        });
        zeroizeBytes(newKek.value);
        zeroizeBytes(verifyMvk.value);
        if (!nextHeaderRes.ok) return nextHeaderRes;

        await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, nextHeaderRes.value);
        bridge.headerRef.current = nextHeaderRes.value;
        setHeader(nextHeaderRes.value);
        void sync.pushEncryptedVaultKeyHeader('argon2-change', nextHeaderRes.value);
        setPct(100);
        setNoticeBanner({
          tone: 'info',
          message: `Argon2id 鍵導出強度を ${Math.round(usedParams.memoryKiB / 1024)} MiB / ${usedParams.iterations} 回反復へ更新しました（MVK再ラップ完了）。`,
        });
        return { ok: true, value: true };
      });
    },
    [header, keyRingRef, runTrackedTask, setHeader, setNoticeBanner, bridge.headerRef, sync],
  );

  const switchOperationMode = useCallback(
    async (mode: OperationMode): Promise<Result<true>> => {
      if (!header) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '金庫ヘッダーが初期化されていません。' },
        };
      }
      if (mode === 'owner-firebase') {
        if (
          !firebaseUser ||
          (ownerLockStatus &&
            !ownerLockStatus.isCurrentUserOwner &&
            !ownerLockStatus.allowPublicSignup)
        ) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message:
                'Mode C-2（オーナー専用ホストFirebase）はデプロイオーナー本人のGoogleログインが必要です。Mode A / B / C-1 をお選びください。',
            },
          };
        }
      }
      const nextHeader: VaultKeyHeader = {
        ...header,
        operationMode: mode,
        updatedAtIso: new Date().toISOString(),
      };
      await indexedDbVaultStore.set('kv', IDB_KEY_HEADER, nextHeader);
      setHeader(nextHeader);
      setNoticeBanner({
        tone: 'info',
        message: `運用モードを ${mode} へ切り替えました。`,
      });
      return { ok: true, value: true };
    },
    [header, firebaseUser, ownerLockStatus, setHeader, setNoticeBanner],
  );

  const deleteLocalVault = useCallback(async (): Promise<Result<true>> => {
    return runTrackedTask('この端末の暗号化金庫を完全削除・初期化中', async (setPct) => {
      setPct(20);
      const kr = keyRingRef.current;
      if (kr.mvk && kr.glk) {
        vaultKeyLifecycleService.zeroizeKeyMaterial({
          mvk: kr.mvk,
          glk: kr.glk,
          caseKeys: kr.caseKeys,
        });
      } else {
        if (kr.mvk) zeroizeBytes(kr.mvk);
        if (kr.glk) zeroizeBytes(kr.glk);
        for (const ck of kr.caseKeys.values()) zeroizeBytes(ck);
        kr.caseKeys.clear();
      }
      kr.mvk = null;
      kr.glk = null;
      runtime.o01Session.lockVaultImmediately();
      setPct(50);

      const primaryClear = await indexedDbVaultStore.clearAll();
      if (!primaryClear.ok) {
        return primaryClear;
      }
      await defaultB02IndexedDbVaultStore.clearAllLocalData();
      setPct(80);

      try {
        window.sessionStorage.removeItem(SS_DRIVE_OAUTH_STATE);
        window.sessionStorage.removeItem(SS_DROPBOX_PKCE_STATE);
        window.sessionStorage.removeItem(SS_DROPBOX_PKCE_VERIFIER);
        window.sessionStorage.removeItem(SS_DROPBOX_PKCE_CLIENT_ID);
        window.sessionStorage.removeItem(SS_DROPBOX_PKCE_REDIRECT);
      } catch {
        const storageRestricted = true;
        void storageRestricted;
      }

      setIsUnlocked(false);
      setIsPrivacyCoverActive(false);
      setLastReauthVerifiedAtMs(resetReauthStateOnVaultLock().lastReauthVerifiedAtMs);
      setHasExistingVault(false);
      setHeader(null);
      setRecoveryKeyJustCreated(null);
      setCases([]);
      setActiveCaseId('');
      const preservedAfterWipe = resetGlobalPayloadPreservingDisplayPrefs(
        bridge.globalDataRef.current,
        browserDisplayPreferenceStore,
      );
      bridge.globalDataRef.current = preservedAfterWipe;
      setGlobalData(preservedAfterWipe);
      setOfflineSyncQueue([]);
      setSyncConflicts([]);
      setPct(100);
      setNoticeBanner({
        tone: 'info',
        message:
          'この端末の暗号化金庫とローカル保存データをすべて完全削除しました。新しく金庫を作成するか、バックアップから復元できます。',
      });
      return { ok: true, value: true };
    });
  }, [
    bridge.globalDataRef,
    keyRingRef,
    runtime,
    runTrackedTask,
    setIsUnlocked,
    setIsPrivacyCoverActive,
    setLastReauthVerifiedAtMs,
    setHasExistingVault,
    setHeader,
    setRecoveryKeyJustCreated,
    setCases,
    setActiveCaseId,
    setGlobalData,
    setOfflineSyncQueue,
    setSyncConflicts,
    setNoticeBanner,
  ]);

  const reauthTimeoutPreset: ReauthTimeoutPreset = globalData.reauthTimeoutPreset ?? 'always';

  const evaluateReauthRequired = useCallback((): boolean => {
    const preset: ReauthTimeoutPreset =
      bridge.globalDataRef.current.reauthTimeoutPreset ?? 'always';
    const evalRes = vaultConfigPolicy.evaluateReauthSessionValid({
      preset,
      lastVerifiedAtMs: lastReauthVerifiedAtMs,
      nowEpochMs: Date.now(),
    });
    if (!evalRes.ok) {
      return true;
    }
    return evalRes.value.requiresPassphraseNow;
  }, [bridge.globalDataRef, lastReauthVerifiedAtMs]);

  const verifyVaultMasterPassphrase = useCallback(
    async (passphrase: string): Promise<CommonResult<void>> => {
      if (!isUnlocked || !header) {
        return {
          ok: false,
          error: {
            code: 'AUTHENTICATION_FAILED',
            message: '金庫が解錠されていないため、マスターパスフレーズを検証できません。',
          },
        };
      }
      if (!passphrase || passphrase.length === 0) {
        return {
          ok: false,
          error: {
            code: 'AUTHENTICATION_FAILED',
            message: 'マスターパスフレーズを入力してください。',
          },
        };
      }
      const { result: kekRes } = await defaultCryptoWorkerClient.deriveKekAsync(
        passphrase,
        header.argon2Params,
      );
      if (!kekRes.ok) {
        return {
          ok: false,
          error: {
            code: 'AUTHENTICATION_FAILED',
            message: kekRes.error.message,
          },
        };
      }
      const verifyMvk = unwrapKeyCompat(
        header.wrappedMvkByKek,
        kekRes.value,
        makeAad(header.tenantUid, 'global', 'GLOBAL', 'mvk', 'kek'),
      );
      zeroizeBytes(kekRes.value);
      if (!verifyMvk.ok) {
        return {
          ok: false,
          error: {
            code: 'AUTHENTICATION_FAILED',
            message: 'マスターパスフレーズが正しくありません。',
          },
        };
      }
      zeroizeBytes(verifyMvk.value);
      setLastReauthVerifiedAtMs(Date.now());
      return { ok: true, value: undefined };
    },
    [isUnlocked, header, setLastReauthVerifiedAtMs],
  );

  const changeReauthTimeoutPreset = useCallback(
    async (
      nextPreset: ReauthTimeoutPreset,
      passphrase?: string,
    ): Promise<
      CommonResult<{
        readonly nextPreset: ReauthTimeoutPreset;
        readonly nextLastVerifiedAtMs: number | null;
        readonly direction: 'tightening' | 'unchanged' | 'relaxing';
      }>
    > => {
      const currentPreset: ReauthTimeoutPreset =
        bridge.globalDataRef.current.reauthTimeoutPreset ?? 'always';
      const nowEpochMs = Date.now();
      const policyRes = await applyReauthTimeoutPolicyChange({
        currentPreset,
        nextPreset,
        currentLastVerifiedAtMs: lastReauthVerifiedAtMs,
        nowEpochMs,
        ...(passphrase !== undefined ? { passphrase } : {}),
        verifyPassphrase: verifyVaultMasterPassphrase,
      });
      if (!policyRes.ok) {
        return policyRes;
      }
      setLastReauthVerifiedAtMs(policyRes.value.nextLastVerifiedAtMs);
      if (policyRes.value.direction !== 'unchanged') {
        await commitGlobalData(
          (g) => ({ ...g, reauthTimeoutPreset: policyRes.value.nextPreset }),
          '再認証タイムアウト設定を暗号化保存中',
        );
      }
      return policyRes;
    },
    [
      bridge.globalDataRef,
      lastReauthVerifiedAtMs,
      verifyVaultMasterPassphrase,
      setLastReauthVerifiedAtMs,
      commitGlobalData,
    ],
  );

  const evaluateProtectedActionReauth = useCallback(
    (action: ProtectedSessionAction): boolean => {
      const preset: ReauthTimeoutPreset =
        bridge.globalDataRef.current.reauthTimeoutPreset ?? 'always';
      const evalRes = vaultConfigPolicy.evaluateProtectedActionReauth({
        action,
        preset,
        lastVerifiedAtMs: lastReauthVerifiedAtMs,
        nowEpochMs: Date.now(),
      });
      if (!evalRes.ok) return true;
      return evalRes.value.requiresPassphraseNow;
    },
    [bridge.globalDataRef, lastReauthVerifiedAtMs],
  );

  const activatePrivacyCover = useCallback(() => {
    if (!isUnlocked) return;
    setIsPrivacyCoverActive(true);
    setNoticeBanner({
      tone: 'info',
      message: '画面を一時目隠しで保護しました（メモリ内の復号鍵は保持されます）。',
    });
  }, [isUnlocked, setIsPrivacyCoverActive, setNoticeBanner]);

  const dismissPrivacyCover = useCallback(
    async (passphrase?: string): Promise<CommonResult<void>> => {
      if (!isPrivacyCoverActive) {
        return { ok: true, value: undefined };
      }
      const needsPass = evaluateProtectedActionReauth('dismiss-privacy-cover');
      if (needsPass) {
        const authRes = await verifyVaultMasterPassphrase(passphrase ?? '');
        if (!authRes.ok) return authRes;
      }
      setIsPrivacyCoverActive(false);
      return { ok: true, value: undefined };
    },
    [
      isPrivacyCoverActive,
      evaluateProtectedActionReauth,
      verifyVaultMasterPassphrase,
      setIsPrivacyCoverActive,
    ],
  );

  const requestRealNameDisplay = useCallback(
    async (passphrase?: string): Promise<CommonResult<void>> => {
      const needsPass = evaluateProtectedActionReauth('reveal-real-names');
      if (needsPass) {
        const authRes = await verifyVaultMasterPassphrase(passphrase ?? '');
        if (!authRes.ok) return authRes;
      }
      setLivePseudonymMode(false);
      setNoticeBanner({
        tone: 'info',
        message: '実名表示へ切り替えました。画面の覗き見にご注意ください。',
      });
      return { ok: true, value: undefined };
    },
    [
      evaluateProtectedActionReauth,
      verifyVaultMasterPassphrase,
      setLivePseudonymMode,
      setNoticeBanner,
    ],
  );

  const updateBackgroundLockPolicy = useCallback(
    async (policy: BackgroundLockPolicy): Promise<CommonResult<BackgroundLockPolicy>> => {
      const validated = vaultConfigPolicy.validateBackgroundLockPolicy(policy);
      if (!validated.ok) {
        return validated;
      }
      runtime.o01Session.updateBackgroundLockPolicy?.(validated.value);
      if (isUnlocked) {
        await commitGlobalData(
          (g) => ({ ...g, backgroundLockPolicy: validated.value }),
          'バックグラウンド自動ロック設定を暗号化保存中',
        );
      }
      return { ok: true, value: validated.value };
    },
    [runtime, isUnlocked, commitGlobalData],
  );

  const clearRecoveryKeyBanner = useCallback(
    () => setRecoveryKeyJustCreated(null),
    [setRecoveryKeyJustCreated],
  );

  return {
    clearRecoveryKeyBanner,
    lockVaultNow,
    isPrivacyCoverActive,
    activatePrivacyCover,
    dismissPrivacyCover,
    backgroundLockPolicy,
    updateBackgroundLockPolicy,
    signInGoogleAndCheckOwner,
    signOutGoogle,
    configureByoFirebase,
    createNewVault,
    unlockVault,
    recoverVaultWithKey,
    changeVaultPassphrase,
    updateVaultArgon2Params,
    switchOperationMode,
    deleteLocalVault,
    reauthTimeoutPreset,
    lastReauthVerifiedAtMs,
    evaluateReauthRequired,
    evaluateProtectedActionReauth,
    requestRealNameDisplay,
    verifyVaultMasterPassphrase,
    changeReauthTimeoutPreset,
  };
}
