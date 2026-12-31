/**
 * Thin VaultProvider & Orchestrator Composition Root (Wave 8 Decomposed)
 * 所属抽象層: orchestrator (store)
 *
 * Delegates all domain workflows to the 7 domain slice hooks under `src/store/slices/`
 * and wires the live `VaultOrchestratorRuntime` (`O-01`..`O-07` + `B-01`..`B-14` + `D-01`..`D-31`).
 */

import type React from 'react';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { DriveQuotaInfo } from '../adapters/contracts';
import { createBrowserFirebaseSdkPort } from '../adapters/firebase/browserFirebaseSdkPort';
import { browserDisplayPreferenceStore } from '../adapters/storage/browserDisplayPreferenceStore';
import type { OperationMode as CanonicalOperationMode } from '../domain/common/contracts';
import type { OperationMode, Result } from '../domain/contracts';
import type { UnlockedKeyRing } from '../domain/crypto/keyHierarchyEngine.contract';
import type { StorageProviderQuota } from '../domain/sync/multiCloudStorageRouter.contract';
import type {
  CaseRecord,
  CloudSyncStatusSnapshot,
  GlobalVaultPayload,
  OfflineSyncQueueRecord,
  SyncConflictEntry,
  VaultKeyHeader,
} from './contracts';
import { createVaultOrchestratorRuntime } from './runtime/vaultOrchestratorRuntime';
import { buildInitialGlobalPayloadWithDisplayPrefs } from './services/displayPreferenceLifecycle';
import { useAiLegalSlice } from './slices/useAiLegalSlice';
import { useAnalysisLedgerSlice } from './slices/useAnalysisLedgerSlice';
import { useSessionSlice } from './slices/useSessionSlice';
import { useSubmissionShareSlice } from './slices/useSubmissionShareSlice';
import { useSyncSlice } from './slices/useSyncSlice';
import { useUiFeedbackSlice } from './slices/useUiFeedbackSlice';
import { useWorkspaceSlice } from './slices/useWorkspaceSlice';
import {
  type ByoOAuthPendingSession,
  type CloudMigrationSummary,
  type ConfirmDialogRequest,
  type InstanceLockStatus,
  type IntegrityAuditResult,
  type KeyRing,
  type OrphanBlobScanSummary,
  projectCaseGraphForD17,
  toD19Rule,
  type VaultContextValue,
  type VaultCoreBridge,
  type VaultFirebaseUser,
} from './slices/vaultStoreTypes';

export type {
  ByoOAuthPendingSession,
  CloudMigrationSummary,
  ConfirmDialogRequest,
  InstanceLockStatus,
  IntegrityAuditResult,
  OrphanBlobScanSummary,
  VaultContextValue,
  VaultFirebaseUser,
};
export { projectCaseGraphForD17 };

function toCanonicalOperationMode(mode: OperationMode | undefined): CanonicalOperationMode {
  switch (mode) {
    case 'byo-cloud':
      return 'mode-b-byo-cloud';
    case 'byo-firebase':
      return 'mode-c1-byo-firebase';
    case 'owner-firebase':
      return 'mode-c2-owner-firebase';
    default:
      return 'mode-a-local';
  }
}

const VaultContext = createContext<VaultContextValue | null>(null);

export const VaultProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const runtime = useMemo(
    () =>
      createVaultOrchestratorRuntime({
        firebaseSdk: createBrowserFirebaseSdkPort(),
      }),
    [],
  );

  useEffect(() => {
    return () => {
      runtime.dispose();
    };
  }, [runtime]);

  // Ephemeral RAM-only key ring (zeroized on lock / unload / runtime.dispose)
  const keyRingRef = useRef<KeyRing>({ mvk: null, glk: null, caseKeys: new Map() });
  const lastActivityRef = useRef<number>(Date.now());
  const baseSyncedMetaRef = useRef<
    Map<
      string,
      { readonly revision: number; readonly etagOrHash: string; readonly updatedAtIso: string }
    >
  >(new Map());
  const localCipherTagRef = useRef<Map<string, string>>(new Map());

  // Core reactive state shared across all 7 domain slices
  const [isBooting, setIsBooting] = useState(true);
  const [hasExistingVault, setHasExistingVault] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [header, setHeader] = useState<VaultKeyHeader | null>(null);
  const [recoveryKeyJustCreated, setRecoveryKeyJustCreated] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<VaultFirebaseUser | null>(null);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(null);
  const [dropboxAccessToken, setDropboxAccessToken] = useState<string | null>(null);
  const [driveQuota, setDriveQuota] = useState<DriveQuotaInfo | null>(null);
  const [liveProviderQuotas, setLiveProviderQuotas] = useState<readonly StorageProviderQuota[]>([]);
  const [offlineSyncQueue, setOfflineSyncQueue] = useState<readonly OfflineSyncQueueRecord[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [ownerLockStatus, setOwnerLockStatus] = useState<InstanceLockStatus | null>(null);
  const [firebaseReachable, setFirebaseReachable] = useState<boolean | null>(null);
  const [syncConflicts, setSyncConflicts] = useState<readonly SyncConflictEntry[]>([]);
  const [byoOAuthPending, setByoOAuthPending] = useState<ByoOAuthPendingSession | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatusSnapshot>({
    lifecycle: 'idle',
    lastSyncedAtIso: null,
    activeFirestoreLiveSync: false,
    activeEtagPolling: false,
    lastRemoteEtags: {},
    lastErrorMessage: null,
  });
  const [globalData, setGlobalData] = useState<GlobalVaultPayload>(() =>
    buildInitialGlobalPayloadWithDisplayPrefs(browserDisplayPreferenceStore),
  );
  const [cases, setCases] = useState<readonly CaseRecord[]>([]);
  const [activeCaseId, setActiveCaseId] = useState<string>('');
  const [lastReauthVerifiedAtMs, setLastReauthVerifiedAtMs] = useState<number | null>(null);
  const [isPrivacyCoverActive, setIsPrivacyCoverActive] = useState<boolean>(false);

  // Mirror refs for async callbacks & live orchestrator context ports
  const globalDataRef = useRef(globalData);
  const casesRef = useRef(cases);
  const headerRef = useRef(header);
  const isUnlockedRef = useRef(isUnlocked);
  const isOnlineRef = useRef(isOnline);
  const offlineSyncQueueRef = useRef(offlineSyncQueue);
  const decryptAndLoadVaultRef = useRef<VaultCoreBridge['decryptAndLoadVaultRef']['current']>(
    async (): Promise<Result<true>> => ({
      ok: false,
      error: { code: 'INVALID_INPUT', message: 'セッション初期化中です。' },
    }),
  );
  const lockVaultNowRef = useRef<() => void>(() => undefined);

  globalDataRef.current = globalData;
  casesRef.current = cases;
  headerRef.current = header;
  isUnlockedRef.current = isUnlocked;
  isOnlineRef.current = isOnline;
  offlineSyncQueueRef.current = offlineSyncQueue;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const activeCase = useMemo(
    () => cases.find((c) => c.id === activeCaseId) ?? cases[0] ?? null,
    [cases, activeCaseId],
  );

  // Bind live context getters into VaultOrchestratorRuntime (O-01..O-07)
  useEffect(() => {
    const getUnlockedKeyRing = (): UnlockedKeyRing | null => {
      const ring = keyRingRef.current;
      if (!ring.mvk || !ring.glk) return null;
      return {
        mvk: ring.mvk,
        glk: ring.glk,
        caseKeys: Object.fromEntries(ring.caseKeys.entries()),
      };
    };

    runtime.bindContextPorts({
      workspace: {
        isUnlocked: () => isUnlockedRef.current,
        getTenantUid: () => headerRef.current?.tenantUid ?? null,
        getUnlockedKeyRing,
        isConfirmationApproved: () => false,
        getMergedPseudonymRules: (caseId: string) => {
          const target = casesRef.current.find((c) => c.id === caseId);
          return [
            ...globalDataRef.current.pseudonymRules.map(toD19Rule),
            ...(target?.pseudonymRules.map(toD19Rule) ?? []),
          ];
        },
        getCaseReferenceSnapshots: () =>
          casesRef.current.map((c) => ({
            caseId: c.id,
            caseTitle: c.title,
            referencedAssetIds: [
              ...c.documents.flatMap((d) => d.linkedRefs),
              ...c.timelineEvents.flatMap((e) => e.linkedRefs),
            ],
          })),
      },
      sync: {
        getOperationMode: () => toCanonicalOperationMode(headerRef.current?.operationMode),
        getTenantUid: () => headerRef.current?.tenantUid ?? null,
        isOnline: () => isOnlineRef.current,
        isConfirmationApproved: () => false,
        getCaseEvidenceIntegrityRecords: (caseId: string) => {
          const target = casesRef.current.find((c) => c.id === caseId);
          return (target?.evidences ?? []).map((ev) => ({
            evidenceId: ev.id,
            originalHashes: ev.hashes,
            isPasswordProtectedPdf: Boolean(ev.isPasswordProtectedPdf),
            softDeleted: Boolean(ev.softDeleted),
            lastVerifiedAtIso: null,
          }));
        },
        loadOriginalEvidenceBytes: async () => ({
          ok: false,
          error: {
            code: 'NOT_FOUND',
            message: '原本証拠バイト列はワークスペース経由で取得してください。',
          },
        }),
        listReferencedBlobIds: () => {
          const ids: string[] = [];
          for (const ev of globalDataRef.current.evidences ?? []) {
            if (ev.storageBlobKey) ids.push(ev.storageBlobKey);
          }
          for (const c of casesRef.current) {
            for (const ev of c.evidences) {
              if (ev.storageBlobKey) ids.push(ev.storageBlobKey);
            }
          }
          return ids;
        },
      },
    });
  }, [runtime]);

  const bridge: VaultCoreBridge = {
    runtime,
    keyRingRef,
    lastActivityRef,
    baseSyncedMetaRef,
    localCipherTagRef,
    globalDataRef,
    casesRef,
    headerRef,
    offlineSyncQueueRef,
    isBooting,
    setIsBooting,
    hasExistingVault,
    setHasExistingVault,
    isUnlocked,
    setIsUnlocked,
    header,
    setHeader,
    recoveryKeyJustCreated,
    setRecoveryKeyJustCreated,
    firebaseUser,
    setFirebaseUser,
    driveAccessToken,
    setDriveAccessToken,
    dropboxAccessToken,
    setDropboxAccessToken,
    driveQuota,
    setDriveQuota,
    liveProviderQuotas,
    setLiveProviderQuotas,
    offlineSyncQueue,
    setOfflineSyncQueue,
    isOnline,
    ownerLockStatus,
    setOwnerLockStatus,
    firebaseReachable,
    setFirebaseReachable,
    syncConflicts,
    setSyncConflicts,
    byoOAuthPending,
    setByoOAuthPending,
    cloudSyncStatus,
    setCloudSyncStatus,
    globalData,
    setGlobalData,
    cases,
    setCases,
    activeCaseId,
    setActiveCaseId,
    activeCase,
    lastReauthVerifiedAtMs,
    setLastReauthVerifiedAtMs,
    isPrivacyCoverActive,
    setIsPrivacyCoverActive,
    decryptAndLoadVaultRef,
    lockVaultNowRef,
  };

  // Compose the 7 domain slices
  const ui = useUiFeedbackSlice({ runtime, globalData, activeCase });
  const sync = useSyncSlice({ bridge, ui });
  const session = useSessionSlice({ bridge, ui, sync });
  const workspace = useWorkspaceSlice({
    bridge,
    ui,
    sync,
    verifyVaultMasterPassphrase: session.verifyVaultMasterPassphrase,
  });
  const analysisLedger = useAnalysisLedgerSlice({ bridge, ui, sync });
  const aiLegal = useAiLegalSlice({ bridge, ui, sync });
  const submissionShare = useSubmissionShareSlice({
    bridge,
    ui,
    sync,
    getDecryptedEvidenceBytes: workspace.getDecryptedEvidenceBytes,
  });

  const value: VaultContextValue = {
    // Core status & vault data
    isBooting,
    hasExistingVault,
    isUnlocked,
    header,
    recoveryKeyJustCreated,
    firebaseUser,
    driveAccessToken,
    dropboxAccessToken,
    driveQuota,
    providerQuotas: liveProviderQuotas,
    offlineSyncQueue,
    ownerLockStatus,
    firebaseReachable,
    cloudSyncStatus,
    syncConflicts,
    byoOAuthPending,
    globalData,
    cases,
    activeCaseId: activeCase?.id ?? '',
    activeCase,

    // Slice 1: UI Feedback & Live Pseudonym 5 Leak Guards (O-05)
    livePseudonymMode: ui.livePseudonymMode,
    setLivePseudonymMode: ui.setLivePseudonymMode,
    mergedPseudonymRules: ui.mergedPseudonymRules,
    residualPiiWarnings: ui.residualPiiWarnings,
    maskText: ui.maskText,
    tasks: ui.tasks,
    runTrackedTask: ui.runTrackedTask,
    noticeBanner: ui.noticeBanner,
    clearNoticeBanner: ui.clearNoticeBanner,
    confirmDialog: ui.confirmDialog,
    requestConfirmation: ui.requestConfirmation,
    closeConfirmDialog: ui.closeConfirmDialog,
    getCurrentIso: () => new Date().toISOString(),
    getCurrentEpochMs: () => Date.now(),

    // Slices 2–6: Session (O-01), Workspace (O-02), Analysis/Ledger (O-07), AI/Legal (O-04), Submission/Share (O-06)
    ...session,
    ...workspace,
    ...analysisLedger,
    ...aiLegal,
    ...submissionShare,

    // Slice 7: Sync, Multi-Cloud, Backup & Integrity Audit (O-03)
    getBackupBundlePreview: sync.getBackupBundlePreview,
    exportFullEncryptedBackup: sync.exportFullEncryptedBackup,
    importFullEncryptedBackup: sync.importFullEncryptedBackup,
    runIntegrityAudit: sync.runIntegrityAudit,
    syncEncryptedBackupToGoogleDrive: sync.syncEncryptedBackupToGoogleDrive,
    syncEncryptedBackupToDropbox: sync.syncEncryptedBackupToDropbox,
    syncEncryptedBackupToR2: sync.syncEncryptedBackupToR2,
    startGoogleDriveByoOAuth: sync.startGoogleDriveByoOAuth,
    setManualDriveAccessToken: sync.setManualDriveAccessToken,
    startDropboxPkceOAuth: sync.startDropboxPkceOAuth,
    completeDropboxPkceExchange: sync.completeDropboxPkceExchange,
    setManualDropboxAccessToken: sync.setManualDropboxAccessToken,
    runCloudEtagSyncCheck: sync.runCloudEtagSyncCheck,
    refreshProviderQuotas: sync.refreshProviderQuotas,
    flushOfflineSyncQueue: sync.flushOfflineSyncQueue,
    resolveSyncConflict: sync.resolveSyncConflict,
    evaluateMultiCloudRoute: sync.evaluateMultiCloudRoute,
    migrateBlobsBetweenClouds: sync.migrateBlobsBetweenClouds,
    scanOrCleanupOrphanBlobs: sync.scanOrCleanupOrphanBlobs,
    updateGlobalSettings: sync.updateGlobalSettings,
  };

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
};

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) {
    throw new Error('useVault must be used within VaultProvider');
  }
  return ctx;
}
