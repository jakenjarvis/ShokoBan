import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  Check,
  Clock,
  CloudUpload,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  FolderArchive,
  FolderKanban,
  History,
  KeyRound,
  LogIn,
  LogOut,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AI_CLOUD_TIMEOUT_DEFAULT_SECONDS,
  AI_CLOUD_TIMEOUT_SECONDS_BOUNDS,
  AI_CONTEXT_WINDOW_MESSAGES_BOUNDS,
  AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS,
  AI_LOCAL_TIMEOUT_DEFAULT_SECONDS,
  AI_LOCAL_TIMEOUT_SECONDS_BOUNDS,
  AI_MAX_TOKENS_BOUNDS,
  AI_MAX_TOOL_ROUNDS_BOUNDS,
  AI_TEMPERATURE_BOUNDS,
  type AiToolCallMode,
} from '../domain/ai/aiConsultantToolEngine.contract';
import type { OperationMode as CanonicalOperationMode } from '../domain/common/contracts';
import { vaultConfigPolicy } from '../domain/config/vaultConfigPolicy';
import {
  ARGON2_ITERATIONS_BOUNDS,
  ARGON2_MEMORY_KIB_BOUNDS,
  ARGON2_PARALLELISM_BOUNDS,
  type Argon2PresetId,
  type BackgroundLockPolicy,
  type ReauthTimeoutPreset,
} from '../domain/config/vaultConfigPolicy.contract';
import { createWorkspaceFlowAndWindowPolicy } from '../domain/config/workspaceFlowAndWindowPolicy';
import { EGOV_CACHE_KIND_CATALOG } from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  DataScope,
  DisputeTypeKey,
  LawArticleSnapshot,
  OperationMode,
  PseudonymRule,
  StorageProviderId,
} from '../domain/contracts';
import { unifiedIdAndBacklinkEngine } from '../domain/identity/unifiedIdAndBacklinkEngine';
import { CANONICAL_DISPUTE_TYPE_CATALOG } from '../domain/legal/disputeProcedureGuideEngine.contract';
import type { EvidenceRecord, GlobalTemplateRecord } from '../store/contracts';
import type {
  ByoAiConnectionTestReport,
  EgovCacheEntryRecord,
  R2Config,
  RegisteredAiProfile,
} from '../store/runtime/uiAdapterBridge';
import type { FullTrashEntityKind } from '../store/slices/useWorkspaceSlice';
import {
  type IntegrityAuditResult,
  type OrphanBlobScanSummary,
  useVault,
} from '../store/vaultStore';
import { AiConsultantLogViewer } from './AiConsultantLogViewer';
import type { HelpSectionId } from './HelpPage';
import { EgovCachedLawsPanel } from './pure/EgovCachedLawsPanel';
import type { EgovCachedLawKind } from './pure/egovCachedLawsPanel.contract';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import { TrashPermanentDeleteModal } from './TrashPermanentDeleteModal';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';
import { mapEgovCacheRecordsToViewItems } from './ui/egovCacheViewMapper';
import {
  AI_PROFILE_KIND_OPTIONS,
  AI_TOOL_CALL_MODE_OPTIONS,
  DATA_SCOPE_OPTIONS,
  DISPUTE_TYPE_OPTIONS,
  EVIDENCE_CATEGORY_OPTIONS,
  GLOBAL_TEMPLATE_KIND_OPTIONS,
  PSEUDONYM_CATEGORY_OPTIONS,
  parseOneOf,
  STORAGE_PROVIDER_OPTIONS,
} from './ui/enumSelectParsers';
import { MaskedSecretInput } from './ui/MaskedSecretInput';
import { safeCopyToClipboard } from './ui/safeClipboard';
import {
  AI_PROVIDER_KIND_CATALOG,
  AI_TOOL_PROTOCOL_CATALOG,
  BYO_STORAGE_CLOUD_ONLY_CATALOG,
  BYO_STORAGE_MIGRATION_SOURCE_CATALOG,
  BYO_STORAGE_MIGRATION_TARGET_CATALOG,
  BYO_STORAGE_PRIORITY_CATALOG,
  BYO_STORAGE_SIMPLE_CATALOG,
  DATA_SCOPE_PERSONAL_CATALOG,
  GLOBAL_DOC_CATEGORY_CATALOG,
  PSEUDONYM_CATEGORY_CATALOG,
  TEMPLATE_KIND_CATALOG,
} from './ui/selectCatalogs';
import { WorkspaceDeepCopyModal } from './WorkspaceDeepCopyModal';

const FLOW_POLICY = createWorkspaceFlowAndWindowPolicy();

export type SettingsSubTabId = 'sync' | 'global-master' | 'global-ai' | 'security-trash';
export type SettingsViewId =
  | 'workspace-settings'
  | 'workspace-trash'
  | 'global-library'
  | 'global-ai'
  | 'global-sync'
  | 'global-vault';

export interface LibrarySettingsGuideViewProps {
  readonly activeView?: SettingsViewId;
  readonly focusedSubTab?: SettingsSubTabId | null;
  readonly focusSeq?: number;
  readonly onOpenHelp?: (section?: HelpSectionId) => void;
  readonly onOpenAiConsultant?: () => void;
  readonly restoreFocusToken?: number;
}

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

const ARGON2_PRESETS = vaultConfigPolicy.listArgon2Presets();
const REAUTH_PRESETS = vaultConfigPolicy.listReauthTimeoutPresets();
const workspaceFlowPolicy = createWorkspaceFlowAndWindowPolicy();

const R2_CORS_TEMPLATE = `[
  {
    "AllowedOrigins": ["https://あなたの公開ドメイン.vercel.app", "http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]`;

export const LibrarySettingsGuideView: React.FC<LibrarySettingsGuideViewProps> = ({
  activeView,
  focusedSubTab,
  focusSeq,
  onOpenHelp,
  onOpenAiConsultant,
  restoreFocusToken = 0,
}) => {
  const {
    header,
    globalData,
    cases,
    activeCase,
    firebaseUser,
    ownerLockStatus,
    driveAccessToken,
    dropboxAccessToken,
    driveQuota,
    providerQuotas,
    offlineSyncQueue,
    cloudSyncStatus,
    syncConflicts,
    byoOAuthPending,
    livePseudonymMode,
    maskText,
    requestConfirmation,
    signInGoogleAndCheckOwner,
    signOutGoogle,
    configureByoFirebase,
    switchOperationMode,
    updateCaseMeta,
    deepCopyCaseWorkspace,
    setCasePreferredStorageProvider,
    listCaseTrashItems,
    transitionEntityTrashState,
    restoreTrashNode,
    backgroundLockPolicy,
    updateBackgroundLockPolicy,
    reauthTimeoutPreset,
    changeReauthTimeoutPreset,
    getBackupBundlePreview,
    exportFullEncryptedBackup,
    importFullEncryptedBackup,
    syncEncryptedBackupToGoogleDrive,
    syncEncryptedBackupToDropbox,
    syncEncryptedBackupToR2,
    startGoogleDriveByoOAuth,
    setManualDriveAccessToken,
    startDropboxPkceOAuth,
    completeDropboxPkceExchange,
    setManualDropboxAccessToken,
    runCloudEtagSyncCheck,
    refreshProviderQuotas,
    flushOfflineSyncQueue,
    resolveSyncConflict,
    evaluateMultiCloudRoute,
    migrateBlobsBetweenClouds,
    scanOrCleanupOrphanBlobs,
    runIntegrityAudit,
    changeVaultPassphrase,
    updateVaultArgon2Params,
    cryptographicShredCase,
    deleteLocalVault,
    upsertAiProfile,
    deleteAiProfile,
    setActiveAiProfile,
    testAiProfileConnection,
    addPseudonymRule,
    deletePseudonymRule,
    migratePseudonymRuleBidirectional,
    updateGlobalSettings,
    ingestGlobalEvidenceFile,
    createGlobalWorkingDoc,
    deleteGlobalWorkingDoc,
    upsertGlobalTemplate,
    deleteGlobalTemplate,
    createDocumentFromGlobalTemplate,
    migrateAssetBidirectional,
    saveLawRecord,
    addGraphNode,
    fetchEgovLawDocument,
    listEgovCacheEntries,
    deleteEgovCacheEntry,
    clearEgovCache,
    getCurrentEpochMs,
  } = useVault();

  const [subTab, setSubTab] = useState<SettingsSubTabId>(focusedSubTab ?? 'sync');
  const [cloudProviderTab, setCloudProviderTab] = useState<
    'google-drive' | 'dropbox' | 'r2' | 'byo-firebase'
  >('google-drive');

  useEffect(() => {
    if (focusedSubTab && (focusSeq ?? 0) >= 0) {
      setSubTab(focusedSubTab);
    }
  }, [focusedSubTab, focusSeq]);
  const [glEvFormOpen, setGlEvFormOpen] = useState(false);
  const [glDocFormOpen, setGlDocFormOpen] = useState(false);
  const [tplFormOpen, setTplFormOpen] = useState(false);
  const [aiFormOpen, setAiFormOpen] = useState(false);
  const [pseudoFormOpen, setPseudoFormOpen] = useState(false);
  const [copiedCors, setCopiedCors] = useState(false);

  // Global Master (GLK) states (CHK-C03 / CHK-C04)
  const [glEvFile, setGlEvFile] = useState<File | null>(null);
  const [glEvTitle, setGlEvTitle] = useState('');
  const [glEvCategory, setGlEvCategory] = useState<EvidenceRecord['category']>('contract');
  const [glEvOcr, setGlEvOcr] = useState('');
  const [glDocTitle, setGlDocTitle] = useState('');
  const [glDocBody, setGlDocBody] = useState('');
  const [tplKind, setTplKind] = useState<GlobalTemplateRecord['kind']>('document-template');
  const [tplCategory, setTplCategory] = useState('書面雛形');
  const [tplTitle, setTplTitle] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [globalMasterMsg, setGlobalMasterMsg] = useState<string | null>(null);

  // Cloud states (Batch 3: Mode B OAuth / PKCE / ETag / Multi-cloud routing / Migration / Orphan cleanup)
  const [driveClientId, setDriveClientId] = useState(globalData.googleDriveByoClientId ?? '');
  const [manualDriveToken, setManualDriveToken] = useState('');
  const [dropboxClientId, setDropboxClientId] = useState(globalData.dropboxByoClientId ?? '');
  const [dropboxAuthCode, setDropboxAuthCode] = useState('');
  const [dropboxToken, setDropboxToken] = useState(globalData.dropboxAccessTokenMemo ?? '');
  const [r2Cfg, setR2Cfg] = useState<R2Config>(
    globalData.r2Config ?? {
      endpointUrl: '',
      bucket: '',
      region: 'auto',
      accessKeyId: '',
      secretAccessKey: '',
    },
  );
  const [byoFbJson, setByoFbJson] = useState(globalData.byoFirebaseConfigJson ?? '');
  const [byoFbDb, setByoFbDb] = useState('');
  const [cloudMsg, setCloudMsg] = useState<string | null>(null);
  const [migrateSource, setMigrateSource] = useState<StorageProviderId>('indexeddb-local');
  const [migrateTarget, setMigrateTarget] = useState<StorageProviderId>('google-drive');
  const [orphanProvider, setOrphanProvider] = useState<StorageProviderId>('indexeddb-local');
  const [orphanReport, setOrphanReport] = useState<OrphanBlobScanSummary | null>(null);

  const routingPreview = useMemo(
    () => evaluateMultiCloudRoute(1024 * 1024),
    [evaluateMultiCloudRoute],
  );
  const unresolvedConflicts = useMemo(
    () => syncConflicts.filter((c) => !c.resolved),
    [syncConflicts],
  );
  const effectiveDropboxToken = dropboxAccessToken ?? dropboxToken.trim();

  const connectedStorageProviders = useMemo<readonly string[]>(() => {
    const list: string[] = ['indexeddb-local'];
    if (driveAccessToken) list.push('google-drive');
    if (effectiveDropboxToken) list.push('dropbox');
    if (
      r2Cfg.endpointUrl.trim() &&
      r2Cfg.bucket.trim() &&
      r2Cfg.accessKeyId.trim() &&
      r2Cfg.secretAccessKey.trim()
    ) {
      list.push('r2-s3');
    }
    return list;
  }, [driveAccessToken, effectiveDropboxToken, r2Cfg]);

  const r2UploadGuard = useMemo(() => {
    const res = FLOW_POLICY.evaluateActionPreconditions({
      action: 'r2-backup-upload',
      endpoint: r2Cfg.endpointUrl,
      bucket: r2Cfg.bucket,
      accessKeyId: r2Cfg.accessKeyId,
      secretAccessKey: r2Cfg.secretAccessKey,
    });
    return res.ok ? res.value : null;
  }, [r2Cfg]);

  const migrationGuard = useMemo(() => {
    const res = FLOW_POLICY.evaluateActionPreconditions({
      action: 'cloud-migration',
      connectedProviders: connectedStorageProviders,
      sourceProvider: migrateSource,
      targetProvider: migrateTarget,
    });
    return res.ok ? res.value : null;
  }, [connectedStorageProviders, migrateSource, migrateTarget]);

  const orphanGuard = useMemo(() => {
    const res = FLOW_POLICY.evaluateActionPreconditions({
      action: 'orphan-blob-dry-run',
      connectedProviders: connectedStorageProviders,
      targetProvider: orphanProvider,
    });
    return res.ok ? res.value : null;
  }, [connectedStorageProviders, orphanProvider]);

  // AI profile form (add & edit + v1.5 inference tuning + 4-stage connection test)
  const [aiLogViewerOpen, setAiLogViewerOpen] = useState(false);
  const [editingAiProfileId, setEditingAiProfileId] = useState<string | null>(null);
  const [aiLabel, setAiLabel] = useState('');
  const [aiKind, setAiKind] = useState<RegisteredAiProfile['kind']>('local-openai');
  const [aiBaseUrl, setAiBaseUrl] = useState('http://localhost:11434/v1');
  const [aiModel, setAiModel] = useState('qwen2.5:7b');
  const [aiApiKey, setAiApiKey] = useState('');
  const [aiExistingApiKeyPresent, setAiExistingApiKeyPresent] = useState(false);
  const [aiTimeoutSec, setAiTimeoutSec] = useState<number>(AI_LOCAL_TIMEOUT_DEFAULT_SECONDS);
  const [aiTemperature, setAiTemperature] = useState<number>(AI_TEMPERATURE_BOUNDS.defaultValue);
  const [aiMaxTokensStr, setAiMaxTokensStr] = useState<string>('');
  const [aiToolCallMode, setAiToolCallMode] = useState<AiToolCallMode>('auto');
  const [aiMaxToolRounds, setAiMaxToolRounds] = useState<number>(
    AI_MAX_TOOL_ROUNDS_BOUNDS.defaultValue,
  );
  const [aiContextWindowMessages, setAiContextWindowMessages] = useState<number>(
    AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.defaultValue,
  );
  const [aiCustomSystemNote, setAiCustomSystemNote] = useState<string>('');
  const [aiTestBusyId, setAiTestBusyId] = useState<string | null>(null);
  const [aiTestReport, setAiTestReport] = useState<ByoAiConnectionTestReport | null>(null);
  const [aiTestTargetLabel, setAiTestTargetLabel] = useState<string | null>(null);
  const [aiTestTargetProfile, setAiTestTargetProfile] = useState<RegisteredAiProfile | null>(null);
  const [aiTestError, setAiTestError] = useState<string | null>(null);

  // Workspace Settings metadata editor state
  const [caseTitleDraft, setCaseTitleDraft] = useState(activeCase?.title ?? '');
  const [caseDisputeTypeDraft, setCaseDisputeTypeDraft] = useState<DisputeTypeKey>(
    activeCase?.disputeType ?? 'loan',
  );
  const [caseSummaryDraft, setCaseSummaryDraft] = useState(activeCase?.summary ?? '');
  const [caseMetaMsg, setCaseMetaMsg] = useState<string | null>(null);
  const [deepCopyModalOpen, setDeepCopyModalOpen] = useState(false);

  // Encrypted binary backup (.shokoban-vault) export state
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupExportBusy, setBackupExportBusy] = useState(false);
  const [backupExportError, setBackupExportError] = useState<string | null>(null);
  const [backupMissingBlobs, setBackupMissingBlobs] = useState<readonly string[]>([]);
  const restorePanelRef = useRef<HTMLDivElement | null>(null);
  const [restorePanelHighlighted, setRestorePanelHighlighted] = useState(false);

  const backupPreview = useMemo(() => getBackupBundlePreview(), [getBackupBundlePreview]);

  useEffect(() => {
    if (restoreFocusToken <= 0) return;
    if (activeView && activeView !== 'global-sync') return;
    const scrollTimer = window.setTimeout(() => {
      restorePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setRestorePanelHighlighted(true);
    }, 60);
    const clearTimer = window.setTimeout(() => {
      setRestorePanelHighlighted(false);
    }, 2800);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [restoreFocusToken, activeView]);

  useEffect(() => {
    setCaseTitleDraft(activeCase?.title ?? '');
    setCaseDisputeTypeDraft(activeCase?.disputeType ?? 'loan');
    setCaseSummaryDraft(activeCase?.summary ?? '');
    setCaseMetaMsg(null);
  }, [activeCase?.title, activeCase?.disputeType, activeCase?.summary]);

  // Master Passphrase Re-Auth Timeout Policy state (v1.6: passphrase-free in all directions)
  const [reauthPolicyMsg, setReauthPolicyMsg] = useState<string | null>(null);
  const [reauthPolicyBusy, setReauthPolicyBusy] = useState(false);

  // Permanent Trash Delete Visual Inspection Modal state
  const [permDeleteTarget, setPermDeleteTarget] = useState<{
    readonly entityKind: FullTrashEntityKind;
    readonly entityId: string;
  } | null>(null);

  // Pseudonym rule form
  const [prScope, setPrScope] = useState<DataScope>(activeView === 'global-ai' ? 'global' : 'case');
  useEffect(() => {
    if (activeView === 'workspace-settings') setPrScope('case');
    if (activeView === 'global-ai') setPrScope('global');
  }, [activeView]);
  const [prCat, setPrCat] = useState<PseudonymRule['category']>('person');
  const [prReal, setPrReal] = useState('');
  const [prAlias, setPrAlias] = useState('');
  const [pseudoMigrateMsg, setPseudoMigrateMsg] = useState<string | null>(null);
  const [quotaRefreshing, setQuotaRefreshing] = useState(false);

  const formatQuotaBytes = (bytes?: number): string => {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '—';
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
    if (bytes >= 1024 * 1024) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
    return `${Math.round(bytes / 1024)} KiB`;
  };

  // Security & Integrity Audit states
  const [auditResult, setAuditResult] = useState<IntegrityAuditResult | null>(null);
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [passMsg, setPassMsg] = useState<string | null>(null);
  const initialArgon2Preset: Argon2PresetId = useMemo(() => {
    if (!header) return 'standard-64mib';
    const classified = vaultConfigPolicy.classifyArgon2Preset({
      memoryKiB: header.argon2Params.memoryKiB,
      iterations: header.argon2Params.iterations,
      parallelism: header.argon2Params.parallelism,
    });
    return classified.ok ? classified.value : 'custom';
  }, [header]);
  const [argon2PresetId, setArgon2PresetId] = useState<Argon2PresetId>(initialArgon2Preset);
  const [argon2MemKiB, setArgon2MemKiB] = useState<number>(header?.argon2Params.memoryKiB ?? 65536);
  const [argon2Iter, setArgon2Iter] = useState<number>(header?.argon2Params.iterations ?? 4);
  const [argon2Par, setArgon2Par] = useState<number>(header?.argon2Params.parallelism ?? 1);
  const [argon2Pass, setArgon2Pass] = useState('');
  const [argon2Msg, setArgon2Msg] = useState<string | null>(null);
  const [argon2Busy, setArgon2Busy] = useState(false);
  const [bgLockBusy, setBgLockBusy] = useState(false);

  // Unlocked .shokoban-vault full restore state
  const [restoreBackupFile, setRestoreBackupFile] = useState<File | null>(null);
  const [restoreBackupPassphrase, setRestoreBackupPassphrase] = useState('');
  const [restoreBackupBusy, setRestoreBackupBusy] = useState(false);
  const [restoreBackupError, setRestoreBackupError] = useState<string | null>(null);
  const [restoreBackupSuccess, setRestoreBackupSuccess] = useState<string | null>(null);

  const backgroundLockPolicyOptions = useMemo(
    () => vaultConfigPolicy.listBackgroundLockPolicies(),
    [],
  );

  const restoreVaultFromBackupFile = useCallback(async () => {
    setRestoreBackupError(null);
    setRestoreBackupSuccess(null);
    if (!restoreBackupFile) {
      setRestoreBackupError('復元する .shokoban-vault ファイルを選択してください。');
      return;
    }
    if (!restoreBackupPassphrase.trim()) {
      setRestoreBackupError('バックアップ作成時のマスターパスフレーズを入力してください。');
      return;
    }
    setRestoreBackupBusy(true);
    try {
      const bytes = new Uint8Array(await restoreBackupFile.arrayBuffer());
      const res = await importFullEncryptedBackup(bytes, restoreBackupPassphrase);
      if (!res.ok) {
        setRestoreBackupError(res.error.message);
        return;
      }
      setRestoreBackupPassphrase('');
      setRestoreBackupFile(null);
      setRestoreBackupSuccess(
        `バックアップ（形式 v${res.value.detectedFormatVersion}）から金庫を復元しました（事案 ${res.value.restoredCaseCount} 件・同梱ファイル ${res.value.restoredBlobCount} 件）。`,
      );
    } finally {
      setRestoreBackupBusy(false);
    }
  }, [restoreBackupFile, restoreBackupPassphrase, importFullEncryptedBackup]);

  // Integrated Trash & Independent Global e-Gov Law Cache states (O-04 -> B-02)
  const [trashMsg, setTrashMsg] = useState<string | null>(null);
  const [lawCacheItems, setLawCacheItems] = useState<readonly EgovCacheEntryRecord[]>([]);
  const [lawCacheLoading, setLawCacheLoading] = useState(false);
  const [lawCacheKindFilter, setLawCacheKindFilter] = useState<EgovCachedLawKind | 'all'>('all');
  const [lawCacheSearchQuery, setLawCacheSearchQuery] = useState('');
  const [lawCacheMsg, setLawCacheMsg] = useState<string | null>(null);

  const loadLawCache = useCallback(async () => {
    setLawCacheLoading(true);
    try {
      const res = await listEgovCacheEntries();
      if (res.ok) {
        setLawCacheItems(res.value);
      } else {
        setLawCacheMsg(`キャッシュ読込エラー: ${res.error.message}`);
      }
    } finally {
      setLawCacheLoading(false);
    }
  }, [listEgovCacheEntries]);

  useEffect(() => {
    if (activeView === 'global-library' || (!activeView && subTab === 'security-trash')) {
      void loadLawCache();
    }
  }, [activeView, subTab, loadLawCache]);

  const lawCacheViewItems = useMemo(
    () => mapEgovCacheRecordsToViewItems(lawCacheItems, getCurrentEpochMs()),
    [lawCacheItems, getCurrentEpochMs],
  );

  const handlePinLawIdFromCache = useCallback(
    async (lawId: string) => {
      if (!activeCase) {
        setLawCacheMsg('事案を選択してから法令ノードへ登録してください。');
        return;
      }
      setLawCacheMsg(null);
      const docRes = await fetchEgovLawDocument(lawId);
      if (!docRes.ok) {
        setLawCacheMsg(`法令取得エラー: ${docRes.error.message}`);
        return;
      }
      const doc = docRes.value.document;
      const firstArt = doc.articles[0];
      const existingIds = [
        ...globalData.lawBookmarks.map((l) => l.snapshot.lawRefId),
        ...activeCase.lawRefs.map((l) => l.snapshot.lawRefId),
      ];
      const nextId = unifiedIdAndBacklinkEngine.allocateNextId('law', existingIds);
      const lawRefId = nextId.ok ? nextId.value : `LAW-${existingIds.length + 1}`;
      const snapshot: LawArticleSnapshot = {
        lawRefId,
        lawId: doc.lawId,
        lawTitle: doc.lawTitle,
        lawNum: doc.lawNum,
        articleNum: firstArt?.title || '全文',
        articleCaption: firstArt?.caption ?? '',
        paragraphs: firstArt ? firstArt.paragraphs.map((p) => p.text) : [],
        revisionDate: doc.enforcementDateYmd ?? doc.promulgationDateYmd ?? doc.revisionId,
        attribution: doc.officialAttribution,
      };
      await saveLawRecord('case', snapshot, `${doc.lawTitle}（グローバルキャッシュから登録）`);
      if (!activeCase.graphNodes.some((n) => n.refId === lawRefId)) {
        const idx = activeCase.graphNodes.length;
        await addGraphNode({
          type: 'law',
          refId: lawRefId,
          label: `${doc.lawTitle} ${snapshot.articleNum}`.trim(),
          x: 60 + (idx % 4) * 210,
          y: 60 + Math.floor(idx / 4) * 120,
        });
      }
      await loadLawCache();
      setLawCacheMsg(`${doc.lawTitle} を ${lawRefId} として現在の事案へ登録しました。`);
    },
    [
      activeCase,
      globalData.lawBookmarks,
      fetchEgovLawDocument,
      saveLawRecord,
      addGraphNode,
      loadLawCache,
    ],
  );

  // Unified 10-kind Trash list (9 TrashableEntityKind + soft-deleted messages)
  const trashItems = useMemo(() => {
    const base = listCaseTrashItems().map((item) => ({
      entityKind: item.entityKind as FullTrashEntityKind,
      entityId: item.entityId,
      title: item.title,
      deletedAtIso: item.deletedAtIso,
      backlinkCount: item.backlinkCount,
    }));
    const deletedMessages = (activeCase?.messages ?? [])
      .filter((m) => m.softDeleted === true)
      .map((m) => ({
        entityKind: 'message' as FullTrashEntityKind,
        entityId: m.id,
        title: `${m.senderRaw}: ${m.body.slice(0, 48)}`,
        deletedAtIso: m.deletedAtIso ?? null,
        backlinkCount: 0,
      }));
    return [...base, ...deletedMessages];
  }, [listCaseTrashItems, activeCase?.messages]);

  const configuredCloudProviderCount = useMemo(() => {
    let count = 0;
    if (driveAccessToken || globalData.googleDriveByoClientId) count += 1;
    if (dropboxAccessToken || globalData.dropboxAccessTokenMemo || globalData.dropboxByoClientId) {
      count += 1;
    }
    if (globalData.r2Config?.endpointUrl) count += 1;
    if (globalData.byoFirebaseConfigJson) count += 1;
    return count;
  }, [
    driveAccessToken,
    dropboxAccessToken,
    globalData.googleDriveByoClientId,
    globalData.dropboxAccessTokenMemo,
    globalData.dropboxByoClientId,
    globalData.r2Config?.endpointUrl,
    globalData.byoFirebaseConfigJson,
  ]);

  const modeVisibility = useMemo(() => {
    const res = workspaceFlowPolicy.resolveModeSettingsVisibility({
      operationMode: toCanonicalOperationMode(header?.operationMode),
      configuredCloudProviderCount,
    });
    if (res.ok) return res.value;
    return {
      showLocalBackup: true as const,
      showByoCloudProviders: false,
      showByoFirebaseConfig: false,
      showOwnerFirebaseAuth: false,
      showCloudSyncActions: false,
      showCaseCloudOverride: false,
    };
  }, [header?.operationMode, configuredCloudProviderCount]);

  const handleIngestGlobalEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!glEvFile) return;
    setGlobalMasterMsg(null);
    const res = await ingestGlobalEvidenceFile({
      file: glEvFile,
      title: glEvTitle.trim() || glEvFile.name,
      category: glEvCategory,
      ocrText: glEvOcr.trim() || undefined,
    });
    if (res.ok) {
      setGlEvFile(null);
      setGlEvTitle('');
      setGlEvOcr('');
      setGlobalMasterMsg(
        `共通基礎証跡 ${res.value.id} を GLK 暗号領域へ不変登録しました（SHA-256 / SHA-512 保全）。`,
      );
    } else {
      setGlobalMasterMsg(res.error.message);
    }
  };

  const handleCreateGlobalDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!glDocTitle.trim()) return;
    setGlobalMasterMsg(null);
    const created = await createGlobalWorkingDoc({
      title: glDocTitle.trim(),
      content: glDocBody.trim() || `# ${glDocTitle.trim()}\n\n`,
    });
    if (created) {
      setGlDocTitle('');
      setGlDocBody('');
      setGlobalMasterMsg(`共通基礎文書 ${created.id} を GLK 暗号領域へ保存しました。`);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTitle.trim() || !tplBody.trim()) return;
    setGlobalMasterMsg(null);
    await upsertGlobalTemplate({
      kind: tplKind,
      category: tplCategory.trim() || (tplKind === 'ai-prompt' ? 'AI指示集' : '書面雛形'),
      title: tplTitle.trim(),
      body: tplBody.trim(),
    });
    setTplTitle('');
    setTplBody('');
    setGlobalMasterMsg('共通テンプレート／AI指示を GLK 領域へ保存しました。');
  };

  const handleMigrateGlobalAssetToCase = (
    assetKind: 'evidence' | 'document',
    assetId: string,
    mode: 'move' | 'independent-copy',
  ) => {
    if (!activeCase) return;
    setGlobalMasterMsg(null);
    const label = assetKind === 'evidence' ? '共通基礎証跡' : '共通基礎文書';
    requestConfirmation({
      title:
        mode === 'move'
          ? `${label} ${assetId} を現事案（${activeCase.id}）へ2フェーズ移設しますか？`
          : `${label} ${assetId} を現事案（${activeCase.id}）へ独立コピーしますか？`,
      description:
        mode === 'move'
          ? 'GLK → Case Key へ再暗号化して移設します。他事案から参照中の場合は自動で安全ブロックされます。'
          : '共通マスタの原本を残したまま、現事案の Case Key で独立再暗号化したコピーを作成します。',
      confirmLabel: mode === 'move' ? '2フェーズ移設を実行' : '独立コピーを作成',
      onConfirm: async () => {
        const res = await migrateAssetBidirectional({
          assetKind,
          direction: 'global-to-case',
          assetId,
          mode,
        });
        if (res.ok) {
          setGlobalMasterMsg(
            `${assetId} を現事案へ${res.value.mode === 'move' ? '移設' : '独立コピー'}しました（新ID: ${res.value.targetAssetId}）。`,
          );
        } else {
          setGlobalMasterMsg(
            `${res.error.message}${
              res.error.code === 'MIGRATION_REFERENCED_BY_OTHER_CASES'
                ? '（「現事案へ独立コピー」ボタンをご利用ください）'
                : ''
            }`,
          );
        }
      },
    });
  };

  const resetAiForm = () => {
    setEditingAiProfileId(null);
    setAiLabel('');
    setAiKind('local-openai');
    setAiBaseUrl('http://localhost:11434/v1');
    setAiModel('qwen2.5:7b');
    setAiApiKey('');
    setAiExistingApiKeyPresent(false);
    setAiTimeoutSec(AI_LOCAL_TIMEOUT_DEFAULT_SECONDS);
    setAiTemperature(AI_TEMPERATURE_BOUNDS.defaultValue);
    setAiMaxTokensStr('');
    setAiToolCallMode('auto');
    setAiMaxToolRounds(AI_MAX_TOOL_ROUNDS_BOUNDS.defaultValue);
    setAiContextWindowMessages(AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.defaultValue);
    setAiCustomSystemNote('');
  };

  const handleStartEditAiProfile = (profile: RegisteredAiProfile) => {
    setEditingAiProfileId(profile.id);
    setAiLabel(profile.label);
    setAiKind(profile.kind);
    setAiBaseUrl(profile.baseUrl);
    setAiModel(profile.model);
    setAiApiKey('');
    setAiExistingApiKeyPresent(Boolean(profile.apiKey && profile.apiKey.trim().length > 0));
    setAiTimeoutSec(
      profile.timeoutSeconds ??
        (profile.kind === 'cloud-openai'
          ? AI_CLOUD_TIMEOUT_DEFAULT_SECONDS
          : AI_LOCAL_TIMEOUT_DEFAULT_SECONDS),
    );
    setAiTemperature(profile.temperature ?? AI_TEMPERATURE_BOUNDS.defaultValue);
    setAiMaxTokensStr(
      typeof profile.maxTokens === 'number' && Number.isFinite(profile.maxTokens)
        ? String(profile.maxTokens)
        : '',
    );
    setAiToolCallMode(profile.toolCallMode ?? 'auto');
    setAiMaxToolRounds(profile.maxToolRounds ?? AI_MAX_TOOL_ROUNDS_BOUNDS.defaultValue);
    setAiContextWindowMessages(
      profile.contextWindowMessages ?? AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.defaultValue,
    );
    setAiCustomSystemNote(profile.customSystemNote ?? '');
    setAiFormOpen(true);
    setAiTestReport(null);
    setAiTestError(null);
  };

  const handleRunAiConnectionTest = async (profile: RegisteredAiProfile) => {
    setAiTestBusyId(profile.id);
    setAiTestTargetLabel(profile.label || profile.model);
    setAiTestTargetProfile(profile);
    setAiTestReport(null);
    setAiTestError(null);
    try {
      const res = await testAiProfileConnection(profile, { probeTools: true });
      if (res.ok) {
        setAiTestReport(res.value);
      } else {
        setAiTestError(res.error.message);
      }
    } finally {
      setAiTestBusyId(null);
    }
  };

  const applyDiagnosticPatchToForm = (patch: { baseUrl?: string; model?: string }) => {
    const savedTarget =
      aiTestTargetProfile && aiTestTargetProfile.id !== 'ai-draft-test'
        ? globalData.aiProfiles.find((p) => p.id === aiTestTargetProfile.id)
        : undefined;
    if (savedTarget && editingAiProfileId !== savedTarget.id) {
      handleStartEditAiProfile(savedTarget);
      if (patch.baseUrl !== undefined) setAiBaseUrl(patch.baseUrl);
      if (patch.model !== undefined) setAiModel(patch.model);
      return;
    }
    if (patch.baseUrl !== undefined) {
      setAiBaseUrl(patch.baseUrl);
    }
    if (patch.model !== undefined) {
      setAiModel(patch.model);
    }
    setAiFormOpen(true);
  };

  const handleSaveAiProfile = async () => {
    if (!aiLabel.trim() || !aiBaseUrl.trim() || !aiModel.trim()) return;
    const existing = editingAiProfileId
      ? globalData.aiProfiles.find((p) => p.id === editingAiProfileId)
      : undefined;
    const resolvedApiKey =
      aiApiKey.trim().length > 0 ? aiApiKey.trim() : existing?.apiKey?.trim() || undefined;
    const timeoutBounds =
      aiKind === 'cloud-openai' ? AI_CLOUD_TIMEOUT_SECONDS_BOUNDS : AI_LOCAL_TIMEOUT_SECONDS_BOUNDS;
    const clampedTimeout = Math.min(
      timeoutBounds.max,
      Math.max(timeoutBounds.min, Math.round(aiTimeoutSec)),
    );
    const parsedMaxTokens = aiMaxTokensStr.trim()
      ? Math.min(
          AI_MAX_TOKENS_BOUNDS.max,
          Math.max(AI_MAX_TOKENS_BOUNDS.min, Math.round(Number(aiMaxTokensStr))),
        )
      : null;
    await upsertAiProfile({
      id: editingAiProfileId ?? `ai_${getCurrentEpochMs().toString(36)}`,
      label: aiLabel.trim(),
      kind: aiKind,
      baseUrl: aiBaseUrl.trim(),
      model: aiModel.trim(),
      apiKey: resolvedApiKey,
      timeoutSeconds: clampedTimeout,
      temperature: Math.min(
        AI_TEMPERATURE_BOUNDS.max,
        Math.max(AI_TEMPERATURE_BOUNDS.min, Number(aiTemperature)),
      ),
      maxTokens: Number.isFinite(parsedMaxTokens ?? Number.NaN) ? parsedMaxTokens : null,
      toolCallMode: aiToolCallMode,
      maxToolRounds: Math.min(
        AI_MAX_TOOL_ROUNDS_BOUNDS.max,
        Math.max(AI_MAX_TOOL_ROUNDS_BOUNDS.min, Math.round(aiMaxToolRounds)),
      ),
      contextWindowMessages: Math.min(
        AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.max,
        Math.max(AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.min, Math.round(aiContextWindowMessages)),
      ),
      customSystemNote: aiCustomSystemNote.trim().slice(0, AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS),
    });
    resetAiForm();
    setAiFormOpen(false);
  };

  const handleSaveCaseMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase || !caseTitleDraft.trim()) return;
    setCaseMetaMsg(null);
    await updateCaseMeta({
      title: caseTitleDraft.trim(),
      disputeType: caseDisputeTypeDraft,
      summary: caseSummaryDraft,
    });
    setCaseMetaMsg('ワークスペース設定（タイトル・紛争類型・概要）を暗号化保存しました。');
  };

  const handleSelectReauthPolicy = async (nextPreset: ReauthTimeoutPreset) => {
    setReauthPolicyMsg(null);
    setReauthPolicyBusy(true);
    try {
      const res = await changeReauthTimeoutPreset(nextPreset);
      if (res.ok) {
        setReauthPolicyMsg(
          '再認証の有効時間を即時更新しました（切替時のパスフレーズ再入力は不要です）。',
        );
      } else {
        setReauthPolicyMsg(res.error.message);
      }
    } finally {
      setReauthPolicyBusy(false);
    }
  };

  const handleRestoreTrashItem = async (item: {
    readonly entityKind: FullTrashEntityKind;
    readonly entityId: string;
  }) => {
    const matchedNode = activeCase?.graphNodes.find(
      (n) => n.refId === item.entityId || n.id === item.entityId,
    );
    if (matchedNode) {
      const res = await restoreTrashNode(matchedNode.id);
      setTrashMsg(res.ok ? `${item.entityId} をゴミ箱から復元しました。` : res.error.message);
      return;
    }
    if (item.entityKind === 'message') {
      const res = await restoreTrashNode(item.entityId);
      setTrashMsg(res.ok ? `${item.entityId} をゴミ箱から復元しました。` : res.error.message);
      return;
    }
    const res = await transitionEntityTrashState({
      entityKind: item.entityKind,
      entityId: item.entityId,
      action: 'restore-from-trash',
    });
    setTrashMsg(res.ok ? `${item.entityId} をゴミ箱から復元しました。` : res.error.message);
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prReal.trim() || !prAlias.trim()) return;
    await addPseudonymRule(prScope, {
      realValue: prReal.trim(),
      aliasValue: prAlias.trim(),
      category: prCat,
    });
    setPrReal('');
    setPrAlias('');
  };

  const handleChangePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    const res = await changeVaultPassphrase(curPass, newPass);
    if (res.ok) {
      setCurPass('');
      setNewPass('');
      setPassMsg('パスフレーズを変更しました（MVK再ラップ完了）。');
    } else {
      setPassMsg(res.error.message);
    }
  };

  const handleUpdateArgon2 = async (e: React.FormEvent) => {
    e.preventDefault();
    setArgon2Msg(null);
    const selectedPreset = ARGON2_PRESETS.find((p) => p.id === argon2PresetId);
    const targetParams =
      argon2PresetId === 'custom' || !selectedPreset
        ? { memoryKiB: argon2MemKiB, iterations: argon2Iter, parallelism: argon2Par }
        : selectedPreset.params;
    const validated = vaultConfigPolicy.resolveSafeArgon2Params(null, targetParams);
    if (!validated.ok) {
      setArgon2Msg(validated.error.message);
      return;
    }
    setArgon2Busy(true);
    try {
      const res = await updateVaultArgon2Params(argon2Pass, validated.value);
      if (res.ok) {
        setArgon2Pass('');
        setArgon2Msg(
          `Argon2id 設定を ${Math.round(validated.value.memoryKiB / 1024)} MiB / ${validated.value.iterations}回反復へ更新しました（MVK再ラップ完了）。`,
        );
      } else {
        setArgon2Msg(res.error.message);
      }
    } finally {
      setArgon2Busy(false);
    }
  };

  const globalEvidences = globalData.evidences ?? [];
  const globalDocuments = globalData.documents ?? [];
  const globalTemplates = globalData.templates ?? [];

  const showSyncSection = activeView ? activeView === 'global-sync' : subTab === 'sync';
  const showGlobalLibrarySection = activeView
    ? activeView === 'global-library'
    : subTab === 'global-master';
  const showAiPseudoSection = activeView ? activeView === 'global-ai' : subTab === 'global-ai';
  const showVaultSecuritySection = activeView
    ? activeView === 'global-vault'
    : subTab === 'security-trash';
  const showWorkspaceSettingsSection = activeView === 'workspace-settings';
  const showTrashSection = activeView
    ? activeView === 'workspace-trash'
    : subTab === 'security-trash';
  const showLawCacheSection = activeView
    ? activeView === 'global-library'
    : subTab === 'security-trash';

  const visiblePseudonymRules = useMemo(() => {
    if (activeView === 'workspace-settings') {
      return activeCase?.pseudonymRules ?? [];
    }
    if (activeView === 'global-ai') {
      return globalData.pseudonymRules;
    }
    return [...globalData.pseudonymRules, ...(activeCase?.pseudonymRules ?? [])];
  }, [activeView, globalData.pseudonymRules, activeCase?.pseudonymRules]);

  const currentTimeoutBounds =
    aiKind === 'cloud-openai' ? AI_CLOUD_TIMEOUT_SECONDS_BOUNDS : AI_LOCAL_TIMEOUT_SECONDS_BOUNDS;

  return (
    <div className="space-y-5">
      {/* Legacy 4-tab bar rendered ONLY when activeView is omitted (v1.5 uses Left Hierarchical Sidebar) */}
      {!activeView && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div
            role="tablist"
            aria-label="設定・同期・管理サブビュー"
            className={BUTTON_GROUP_TRACK.navSegment}
          >
            {(
              [
                { id: 'sync', label: '同期・バックアップ' },
                {
                  id: 'global-master',
                  label: `共通マスタ GLK (${globalEvidences.length + globalDocuments.length + globalTemplates.length})`,
                },
                { id: 'global-ai', label: 'BYO-AI・仮名辞書' },
                {
                  id: 'security-trash',
                  label: `セキュリティ・ゴミ箱 (${trashItems.length})`,
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={subTab === t.id}
                onClick={() => setSubTab(t.id)}
                className={BUTTON_ROLE_CLASS.navSegmentItem(subTab === t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          {onOpenHelp && (
            <button
              type="button"
              onClick={() => onOpenHelp('guide')}
              className={BUTTON_ROLE_CLASS.quietUtility}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>使い方・技術仕様ヘルプを開く</span>
            </button>
          )}
        </div>
      )}

      {/* VIEW: WORKSPACE SETTINGS (Scope: Current Workspace) */}
      {showWorkspaceSettingsSection && (
        <div className="space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>ワークスペース設定（現在の事案固有）</span>
              </h1>
              <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                この事案（<code className="font-mono">{activeCase?.id ?? '未選択'}</code>
                ）のみに適用される設定です。全ワークスペース共通の設定は左サイドバー「全ワークスペース共通」から行えます。
              </p>
            </div>
          </div>

          {activeCase ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Case Metadata Form */}
              <form
                onSubmit={handleSaveCaseMeta}
                className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
              >
                <div className="text-sm font-bold">基本情報（事案タイトル・紛争類型・概要）</div>
                {caseMetaMsg && (
                  <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
                    {caseMetaMsg}
                  </div>
                )}
                <div className="space-y-1">
                  <label htmlFor="ws-title" className="block font-medium">
                    ワークスペース名（事案タイトル）
                  </label>
                  <input
                    id="ws-title"
                    type="text"
                    required
                    value={caseTitleDraft}
                    onChange={(e) => setCaseTitleDraft(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="ws-dispute-type" className="block font-medium">
                    紛争類型（証拠収集チェックリスト連動）
                  </label>
                  <select
                    id="ws-dispute-type"
                    value={caseDisputeTypeDraft}
                    onChange={(e) =>
                      setCaseDisputeTypeDraft(
                        parseOneOf(e.target.value, DISPUTE_TYPE_OPTIONS, 'unset'),
                      )
                    }
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {CANONICAL_DISPUTE_TYPE_CATALOG.map((entry) => (
                      <option key={entry.value} value={entry.value}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="ws-summary" className="block font-medium">
                    事案メモ・概要
                  </label>
                  <textarea
                    id="ws-summary"
                    rows={3}
                    value={caseSummaryDraft}
                    onChange={(e) => setCaseSummaryDraft(e.target.value)}
                    placeholder="事案の背景・確認したい要点などを記録（Case Key で暗号化保存）"
                    className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover"
                >
                  基本情報を暗号化保存
                </button>
              </form>

              {/* Case-specific Cloud Override + Case Pseudonyms + Cryptographic Shred */}
              <div className="lg:col-span-6 space-y-4">
                {modeVisibility.showCaseCloudOverride && (
                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                    <div className="text-sm font-bold">この事案の優先保存クラウド</div>
                    <p className="text-slate-500">
                      未指定の場合は「同期・クラウド」の自動ルーティング優先順位が使用されます。
                    </p>
                    <select
                      aria-label="事案別優先クラウド"
                      value={activeCase.preferredStorageProvider ?? ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        void setCasePreferredStorageProvider(
                          activeCase.id,
                          v ? (v as StorageProviderId) : null,
                        );
                      }}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium"
                    >
                      <option value="">自動ルーティング（既定）</option>
                      {BYO_STORAGE_PRIORITY_CATALOG.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </section>
                )}

                {/* Case-Scoped Pseudonym Dictionary */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold">
                      この事案固有の仮名ルール（{activeCase.pseudonymRules.length}件）
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPrScope('case');
                        setPseudoFormOpen((prev) => !prev);
                      }}
                      className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold"
                    >
                      {pseudoFormOpen ? 'フォームを閉じる' : '+ 事案固有ルールを追加'}
                    </button>
                  </div>
                  {pseudoFormOpen && (
                    <form
                      onSubmit={handleAddRule}
                      className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    >
                      <select
                        aria-label="カテゴリ"
                        value={prCat}
                        onChange={(e) =>
                          setPrCat(parseOneOf(e.target.value, PSEUDONYM_CATEGORY_OPTIONS, 'other'))
                        }
                        className="col-span-2 min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {PSEUDONYM_CATEGORY_CATALOG.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        value={prReal}
                        onChange={(e) => setPrReal(e.target.value)}
                        placeholder="元の語句"
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        required
                        value={prAlias}
                        onChange={(e) => setPrAlias(e.target.value)}
                        placeholder="仮名"
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="submit"
                        className="col-span-2 min-h-[44px] rounded-lg bg-brand text-white font-semibold"
                      >
                        事案固有の仮名ルールを保存
                      </button>
                    </form>
                  )}
                  {pseudoMigrateMsg && (
                    <div className="p-2 rounded bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
                      {pseudoMigrateMsg}
                    </div>
                  )}
                  {visiblePseudonymRules.length === 0 ? (
                    <p className="text-slate-500">
                      この事案固有の仮名ルールはありません（全事案共通ルールは「AI・仮名辞書」で管理）。
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-56 overflow-y-auto">
                      {visiblePseudonymRules.map((r) => (
                        <div
                          key={r.id}
                          className="py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-slate-400">[{r.category}]</span>{' '}
                            <span>{r.realValue}</span> →{' '}
                            <strong className="text-brand dark:text-sky-300">{r.aliasValue}</strong>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await migratePseudonymRuleBidirectional({
                                  direction: 'case-to-global',
                                  mode: 'move',
                                  ruleId: r.id,
                                });
                                setPseudoMigrateMsg(
                                  res.ok
                                    ? '仮名ルールを全事案共通辞書（GLK）へ移動しました。'
                                    : res.error.message,
                                );
                              }}
                              className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              共通へ移動
                            </button>
                            <button
                              type="button"
                              onClick={() => void deletePseudonymRule('case', r.id)}
                              aria-label="仮名ルール削除"
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Workspace Complete Deep Copy (Independent Case Key + All Blobs) */}
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <Copy className="w-4 h-4 text-brand dark:text-sky-400 shrink-0" />
                    <span>ワークスペースの完全コピー（独立複製）</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    事案の引き継ぎや現状スナップショット保管のため、現在のワークスペースの全データとアップロード済みファイルを新しい事案鍵で完全に複製します。
                    <strong>
                      すべてのファイルが独立コピーされるため、端末およびクラウドの保存容量が大きく増加します。
                    </strong>
                    （共有リンクはリセットされます）
                  </p>
                  <button
                    type="button"
                    onClick={() => setDeepCopyModalOpen(true)}
                    className={BUTTON_ROLE_CLASS.workbenchLaunch}
                  >
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>このワークスペースを完全コピー…</span>
                  </button>
                </section>

                {/* Cryptographic Shredding for Current Workspace */}
                <section className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/70 rounded-xl p-4 space-y-2.5">
                  <div className="text-sm font-bold text-red-700 dark:text-red-400">
                    暗号学的シュレッディング（このワークスペースの完全破棄）
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">
                    現在の事案（{activeCase.id}）の独立暗号鍵（Case
                    Key）を破棄し、関連データを復元不能化します（事案が2件以上ある場合のみ実行可）。
                  </p>
                  <button
                    type="button"
                    disabled={cases.length <= 1}
                    onClick={() =>
                      requestConfirmation({
                        title: `事案 ${activeCase.id} を暗号学的シュレッディングしますか？`,
                        description:
                          'この操作は取り消せません。対象事案の Case Key および暗号化バイナリが完全に消去され、復元できなくなります。',
                        confirmLabel: '完全消去（復元不可）を実行',
                        tone: 'danger',
                        onConfirm: async () => {
                          await cryptographicShredCase(activeCase.id);
                        },
                      })
                    }
                    className="min-h-[44px] px-4 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800 disabled:opacity-40"
                  >
                    現在のワークスペースを暗号学的シュレッディング
                  </button>
                </section>
              </div>
            </div>
          ) : (
            <p className="text-slate-500">ワークスペースが選択されていません。</p>
          )}
        </div>
      )}

      {/* TAB 1 / VIEW: GLOBAL SYNC & BACKUP */}
      {showSyncSection && (
        <div className="space-y-5">
          {/* Operation Mode Switcher (Mode A / B / C-1 / C-2) */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold">運用モード切替（Mode A / B / C-1 / C-2）</div>
              <span className="font-mono text-slate-500">
                現在: <strong>{header?.operationMode ?? 'local'}</strong>
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {(
                [
                  { id: 'local', label: 'Mode A · ローカル完結', desc: '端末 IndexedDB のみ' },
                  { id: 'byo-cloud', label: 'Mode B · BYOクラウド', desc: 'Drive / Dropbox / R2' },
                  {
                    id: 'byo-firebase',
                    label: 'Mode C-1 · BYO Firebase',
                    desc: '自分のFirebase枠同期',
                  },
                  {
                    id: 'owner-firebase',
                    label: 'Mode C-2 · オーナーFirebase',
                    desc: 'デプロイ本人専用枠',
                  },
                ] as readonly {
                  readonly id: OperationMode;
                  readonly label: string;
                  readonly desc: string;
                }[]
              ).map((m) => {
                const active = (header?.operationMode ?? 'local') === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={async () => {
                      const res = await switchOperationMode(m.id);
                      setCloudMsg(
                        res.ok ? `運用モードを ${m.label} へ切り替えました。` : res.error.message,
                      );
                    }}
                    className={`min-h-[44px] p-2.5 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-brand bg-sky-50/70 dark:border-sky-400 dark:bg-sky-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {m.label}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{m.desc}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {cloudMsg && (
            <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs">
              {cloudMsg}
            </div>
          )}

          {/* Primary Everyday Bar: Local Encrypted Backup (always) + Live Sync Status (only in cloud modes via D-33) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch text-xs">
            <section
              className={`${
                modeVisibility.showCloudSyncActions ? 'lg:col-span-5' : 'lg:col-span-12'
              } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3`}
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Download className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>ローカル完全暗号化バックアップ（.shokoban-vault）</span>
                </div>
                <p className="text-slate-500 leading-relaxed">
                  全事案・共通マスタ・アップロード済みの原本画像／PDF／添付ファイルをすべて単一のバイナリ暗号化コンテナ（
                  <code className="font-mono">.shokoban-vault</code>
                  ・形式 v{backupPreview.formatVersion}
                  ）に同梱し、二重暗号化して端末へ保存します（オフライン完全復旧用）。
                  {!modeVisibility.showCloudSyncActions
                    ? ' 現在は Mode A（ローカル完結）のため外部クラウド送信は無効です。複数端末同期が必要になった場合のみ上の運用モードから Mode B / C-1 / C-2 へ切り替えてください。'
                    : ''}
                </p>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                  <span>形式: v{backupPreview.formatVersion}</span>
                  <span>事案: {backupPreview.caseCount} 件</span>
                  <span>同梱ファイル: {backupPreview.blobCount} 件</span>
                  <span>推定サイズ: {formatQuotaBytes(backupPreview.totalEncryptedBlobBytes)}</span>
                </div>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBackupExportError(null);
                  setBackupMissingBlobs([]);
                  if (!backupPassphrase.trim()) {
                    setBackupExportError(
                      'バックアップ暗号化のためマスターパスフレーズを入力してください。',
                    );
                    return;
                  }
                  setBackupExportBusy(true);
                  try {
                    const res = await exportFullEncryptedBackup(backupPassphrase);
                    if (!res.ok) {
                      setBackupExportError(res.error.message);
                      return;
                    }
                    setBackupPassphrase('');
                    setBackupMissingBlobs(res.value.missingBlobKeys);
                    setCloudMsg(
                      res.value.missingBlobKeys.length > 0
                        ? `バイナリ暗号化バックアップ ${res.value.fileName} を書き出しました（同梱ファイル ${res.value.blobCount} 件・未取得 ${res.value.missingBlobKeys.length} 件あり）。`
                        : `バイナリ暗号化バックアップ ${res.value.fileName} を書き出しました（事案 ${res.value.caseCount} 件・同梱ファイル ${res.value.blobCount} 件）。`,
                    );
                  } finally {
                    setBackupExportBusy(false);
                  }
                }}
                className="space-y-2"
              >
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  aria-label="バックアップ作成用マスターパスフレーズ"
                  value={backupPassphrase}
                  onChange={(e) => setBackupPassphrase(e.target.value)}
                  placeholder="マスターパスフレーズを入力して書き出し"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                {backupExportError && (
                  <div className="p-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-[11px] text-rose-900 dark:text-rose-200">
                    {backupExportError}
                  </div>
                )}
                {backupMissingBlobs.length > 0 && (
                  <div className="p-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-950 dark:text-amber-200 space-y-1">
                    <div className="font-semibold">
                      一部の未キャッシュ原本バイナリ（{backupMissingBlobs.length}
                      件）を取得できず除外しました：
                    </div>
                    <div className="font-mono text-[10px] break-all">
                      {backupMissingBlobs.join(', ')}
                    </div>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={backupExportBusy || !backupPassphrase.trim()}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover disabled:opacity-50"
                >
                  {backupExportBusy
                    ? '圧縮・二重暗号化中...'
                    : '暗号化バックアップ（.shokoban-vault）を書き出す'}
                </button>
              </form>

              {/* Unlocked .shokoban-vault Full Restore Panel */}
              <div
                ref={restorePanelRef}
                className={`pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 rounded-lg transition-all ${
                  restorePanelHighlighted
                    ? 'p-3 ring-2 ring-brand bg-sky-50/40 dark:bg-sky-950/30'
                    : ''
                }`}
              >
                <div className="text-sm font-bold flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>暗号化バックアップ（.shokoban-vault）から復元</span>
                </div>
                <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 text-[11px] text-amber-950 dark:text-amber-100 leading-relaxed">
                  <strong>注意（完全上書き）</strong>
                  ：復元を実行すると、現在この端末に保存されているすべての事案・原本ファイル・設定がバックアップの内容で
                  <strong>完全に上書き</strong>
                  されます。なお、パスワード不一致や改ざん・破損を検知した場合は既存データを一切変更せず安全に中止します。
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!restoreBackupFile) {
                      setRestoreBackupError(
                        '復元する .shokoban-vault ファイルを選択してください。',
                      );
                      return;
                    }
                    if (!restoreBackupPassphrase.trim()) {
                      setRestoreBackupError(
                        'バックアップ作成時のマスターパスフレーズを入力してください。',
                      );
                      return;
                    }
                    requestConfirmation({
                      title: '暗号化バックアップから金庫を完全に上書き復元しますか？',
                      description: `選択ファイル「${restoreBackupFile.name}」を検証し、現在の端末内金庫データを完全に上書きして復元します。検証に失敗した場合は既存データは保持されます。`,
                      confirmLabel: '検証して上書き復元を実行',
                      tone: 'danger',
                      onConfirm: restoreVaultFromBackupFile,
                    });
                  }}
                  className="space-y-2"
                >
                  <input
                    type="file"
                    accept=".shokoban-vault,application/octet-stream"
                    aria-label="復元する暗号化バックアップファイル"
                    onChange={(e) => {
                      setRestoreBackupError(null);
                      setRestoreBackupSuccess(null);
                      setRestoreBackupFile(e.target.files?.[0] ?? null);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    aria-label="復元用マスターパスフレーズ"
                    value={restoreBackupPassphrase}
                    onChange={(e) => setRestoreBackupPassphrase(e.target.value)}
                    placeholder="バックアップ作成時のマスターパスフレーズを入力"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  {restoreBackupError && (
                    <div className="p-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-[11px] text-rose-900 dark:text-rose-200">
                      {restoreBackupError}
                    </div>
                  )}
                  {restoreBackupSuccess && (
                    <div className="p-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-[11px] text-emerald-900 dark:text-emerald-200">
                      {restoreBackupSuccess}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={
                      restoreBackupBusy || !restoreBackupFile || !restoreBackupPassphrase.trim()
                    }
                    className="w-full sm:w-auto min-h-[44px] px-4 rounded-lg border border-amber-400 dark:border-amber-700 bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-50"
                  >
                    {restoreBackupBusy
                      ? '改ざん検証・上書き復元中...'
                      : 'バックアップから金庫を復元する（完全に上書き）'}
                  </button>
                </form>
              </div>
            </section>

            {modeVisibility.showCloudSyncActions && (
              <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold flex items-center gap-1.5">
                    <RefreshCw className="w-4 h-4 text-brand dark:text-sky-400" />
                    <span>同期ステータス ＆ 即時同期</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={quotaRefreshing}
                      onClick={async () => {
                        setQuotaRefreshing(true);
                        try {
                          await refreshProviderQuotas();
                          setCloudMsg('各ストレージプロバイダの実残量を再取得しました。');
                        } finally {
                          setQuotaRefreshing(false);
                        }
                      }}
                      className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      {quotaRefreshing ? '残量取得中…' : '残量を再取得'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await runCloudEtagSyncCheck();
                        if (res.ok) {
                          setCloudMsg(
                            `双方向同期・ETag確認完了（状態: ${res.value.lifecycle} / 確認時刻: ${res.value.lastSyncedAtIso ?? '—'}）`,
                          );
                        }
                      }}
                      className="min-h-[44px] px-3.5 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover"
                    >
                      今すぐ双方向同期
                    </button>
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 font-mono text-[11px] tabular-nums">
                  <div>
                    同期状態: {cloudSyncStatus.lifecycle} · 回線:{' '}
                    {cloudSyncStatus.isOnline === false ? 'オフライン' : 'オンライン'} ·
                    未送信キュー: {offlineSyncQueue.length}件 · 最終確認:{' '}
                    {cloudSyncStatus.lastSyncedAtIso?.slice(0, 19).replace('T', ' ') ?? '未実行'}
                  </div>
                  <div>
                    自動保存先試算:{' '}
                    {routingPreview.ok
                      ? `${routingPreview.value.primaryProvider}（予備: ${routingPreview.value.fallbackChain.join(' → ') || 'なし'}）`
                      : routingPreview.error.message}
                  </div>
                  {cloudSyncStatus.lastErrorMessage && (
                    <div className="text-red-700 dark:text-red-400">
                      直近エラー: {cloudSyncStatus.lastErrorMessage}
                    </div>
                  )}
                </div>

                {offlineSyncQueue.length > 0 && (
                  <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-amber-950 dark:text-amber-200 tabular-nums">
                        オフライン未送信キュー（{offlineSyncQueue.length} 件待機中）
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await flushOfflineSyncQueue();
                          setCloudMsg(
                            res.ok
                              ? `未送信キューを再送しました（送信済 ${res.value.flushedCount} 件 / 残 ${res.value.remainingCount} 件）。`
                              : res.error.message,
                          );
                        }}
                        className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold"
                      >
                        今すぐ再送
                      </button>
                    </div>
                    <div className="space-y-1 font-mono text-[11px] text-amber-900 dark:text-amber-200">
                      {offlineSyncQueue.map((item) => (
                        <div
                          key={item.chunkKey}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            {item.chunkKey} (rev {item.revision})
                          </span>
                          <span className="shrink-0 tabular-nums">試行 {item.retryCount}回</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {unresolvedConflicts.length > 0 && (
                  <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-950/30 space-y-2">
                    <div className="font-bold text-red-700 dark:text-red-400">
                      未解決の同期競合（{unresolvedConflicts.length}件・非破壊保全）
                    </div>
                    {unresolvedConflicts.map((c) => (
                      <div
                        key={c.id}
                        className="p-2.5 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 space-y-2"
                      >
                        <div>{maskText(c.summary)}</div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void resolveSyncConflict(c.id, 'keep-local')}
                            className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold"
                          >
                            ローカル維持
                          </button>
                          <button
                            type="button"
                            onClick={() => void resolveSyncConflict(c.id, 'adopt-remote')}
                            className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                          >
                            リモート採用
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Mode C-2 Owner Firebase Google Auth (shown ONLY in Mode C-2) */}
          {modeVisibility.showOwnerFirebaseAuth && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold">
                    オーナー専用 Firebase アカウント認証（Mode C-2）
                  </div>
                  <p className="text-slate-500 mt-0.5">
                    デプロイ本人（オーナーUID）のみがリアルタイム Firestore
                    同期を利用できます。第三者へのアカウント共有はブロックされます。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {firebaseUser ? (
                    <>
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {firebaseUser.email ?? firebaseUser.uid}
                        {ownerLockStatus?.isCurrentUserOwner ? '（オーナー確認済）' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => void signOutGoogle()}
                        className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                      >
                        <LogOut className="w-3.5 h-3.5" /> ログアウト
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await signInGoogleAndCheckOwner(false);
                        setCloudMsg(
                          res.ok
                            ? 'オーナー認証を確認しました。Firebase同期が有効です。'
                            : res.error.message,
                        );
                      }}
                      className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover inline-flex items-center gap-1.5"
                    >
                      <LogIn className="w-3.5 h-3.5" /> Googleアカウントでオーナー認証
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Case Preferred Storage Provider Override (shown ONLY when cloud mode + activeCase) */}
          {modeVisibility.showCaseCloudOverride && activeCase && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="text-sm font-bold">
                  事案ごとの優先保存クラウド設定（対象: {activeCase.id}）
                </div>
                <p className="text-slate-500 mt-0.5">
                  未指定の場合は残量ベースの自動ルーティング優先順位が使用されます。
                </p>
              </div>
              <select
                aria-label="事案別優先クラウド"
                value={activeCase.preferredStorageProvider ?? ''}
                onChange={(e) => {
                  const v = e.target.value;
                  void setCasePreferredStorageProvider(
                    activeCase.id,
                    v ? (v as StorageProviderId) : null,
                  );
                }}
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium"
              >
                <option value="">自動ルーティング（既定）</option>
                {BYO_STORAGE_PRIORITY_CATALOG.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </section>
          )}

          {/* Focused 1-Provider-at-a-Time Configuration Tabs (Mode B / C-1 / C-2 only) */}
          {(modeVisibility.showByoCloudProviders || modeVisibility.showByoFirebaseConfig) && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="text-sm font-bold">クラウド接続先の設定（1プロバイダずつ設定）</div>
                <div
                  role="tablist"
                  aria-label="クラウドプロバイダ選択"
                  className={BUTTON_GROUP_TRACK.navSegment}
                >
                  {(
                    [
                      ...(modeVisibility.showByoCloudProviders
                        ? ([
                            {
                              id: 'google-drive',
                              label: `Google Drive${driveAccessToken ? '（接続済）' : ''}`,
                            },
                            {
                              id: 'dropbox',
                              label: `Dropbox${effectiveDropboxToken ? '（接続済）' : ''}`,
                            },
                            { id: 'r2', label: 'Cloudflare R2 / S3' },
                          ] as const)
                        : []),
                      ...(modeVisibility.showByoFirebaseConfig
                        ? ([{ id: 'byo-firebase', label: 'BYO Firebase (Mode C-1)' }] as const)
                        : []),
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={cloudProviderTab === p.id}
                      onClick={() => setCloudProviderTab(p.id)}
                      className={BUTTON_ROLE_CLASS.navSegmentItem(cloudProviderTab === p.id)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {cloudProviderTab === 'google-drive' && (
                <div className="space-y-3">
                  <div className="font-bold">
                    Google Drive（アプリ専用 drive.file スコープ / Mode B BYO OAuth）
                  </div>
                  {driveQuota && (
                    <div className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                      使用中: {(driveQuota.usageBytes / 1024 ** 3).toFixed(2)} GB / 上限:{' '}
                      {(driveQuota.limitBytes / 1024 ** 3).toFixed(1)} GB
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {!driveAccessToken ? (
                      <button
                        type="button"
                        onClick={() => void signInGoogleAndCheckOwner(true)}
                        className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Firebase経由で Google Drive 連携
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirmation({
                            title: 'Google Drive へ暗号化バックアップを送信しますか？',
                            description:
                              'ブラウザ内で二重カスケード暗号化済みの .json ファイルのみを、ご自身の Google Drive（drive.file 専用スコープ）へ保存します。',
                            confirmLabel: 'Google Drive へ送信',
                            onConfirm: async () => {
                              const res = await syncEncryptedBackupToGoogleDrive();
                              setCloudMsg(
                                res.ok
                                  ? `Google Drive 保存完了 (ID: ${res.value.fileId})`
                                  : res.error.message,
                              );
                            },
                          })
                        }
                        className="min-h-[44px] px-4 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 font-semibold flex items-center gap-1.5"
                      >
                        <CloudUpload className="w-4 h-4" /> Google Drive へ暗号化バックアップ送信
                      </button>
                    )}
                  </div>

                  {/* Mode B BYO Google Drive Client ID OAuth */}
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="font-semibold text-[11px]">
                      Mode B 単独 OAuth（Firebase不使用・ご自身の Google OAuth Client ID）
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={driveClientId}
                        onChange={(e) => setDriveClientId(e.target.value)}
                        placeholder="xxxx.apps.googleusercontent.com"
                        className="flex-1 min-w-[180px] min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                      />
                      <button
                        type="button"
                        disabled={!driveClientId.trim()}
                        onClick={async () => {
                          const res = await startGoogleDriveByoOAuth(driveClientId);
                          setCloudMsg(
                            res.ok
                              ? 'Google Drive BYO OAuth 認可URLを生成しました。下のリンクから認可してください。'
                              : res.error.message,
                          );
                        }}
                        className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-50"
                      >
                        認可URL生成
                      </button>
                    </div>
                    {byoOAuthPending?.provider === 'google-drive' && (
                      <a
                        href={byoOAuthPending.authorizeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3.5 rounded-lg bg-brand text-white font-semibold inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Google
                        認可画面を開く（drive.file限定）
                      </a>
                    )}
                    <div className="flex gap-2">
                      <MaskedSecretInput
                        value={manualDriveToken}
                        onChange={setManualDriveToken}
                        placeholder="取得済み Drive Access Token をメモリ設定（任意）"
                        wrapperClassName="flex-1"
                        className="font-mono"
                      />
                      <button
                        type="button"
                        disabled={!manualDriveToken.trim()}
                        onClick={() => {
                          setManualDriveAccessToken(manualDriveToken);
                          setManualDriveToken('');
                        }}
                        className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-50"
                      >
                        適用
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {cloudProviderTab === 'dropbox' && (
                <div className="space-y-3">
                  <div className="font-bold">
                    Dropbox App Folder 連携（OAuth 2.0 PKCE ·{' '}
                    {effectiveDropboxToken ? 'トークン設定済' : '未接続'}）
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={dropboxClientId}
                        onChange={(e) => setDropboxClientId(e.target.value)}
                        placeholder="Dropbox App Key (Client ID)"
                        className="flex-1 min-w-[160px] min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                      />
                      <button
                        type="button"
                        disabled={!dropboxClientId.trim()}
                        onClick={async () => {
                          const res = await startDropboxPkceOAuth(dropboxClientId);
                          setCloudMsg(
                            res.ok
                              ? 'Dropbox PKCE 認可URLを生成しました（S256チャレンジ付与）。'
                              : res.error.message,
                          );
                        }}
                        className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-50"
                      >
                        PKCE認可URL生成
                      </button>
                    </div>
                    {byoOAuthPending?.provider === 'dropbox' && byoOAuthPending.codeVerifier && (
                      <div className="space-y-2">
                        <a
                          href={byoOAuthPending.authorizeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-3.5 rounded-lg bg-brand text-white font-semibold inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Dropbox PKCE 認可画面を開く
                        </a>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={dropboxAuthCode}
                            onChange={(e) => setDropboxAuthCode(e.target.value)}
                            placeholder="リダイレクト先の認可コード（code）を貼付"
                            className="flex-1 min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                          />
                          <button
                            type="button"
                            disabled={!dropboxAuthCode.trim()}
                            onClick={async () => {
                              const codeVerifier = byoOAuthPending.codeVerifier;
                              if (!codeVerifier) return;
                              const res = await completeDropboxPkceExchange({
                                clientId: byoOAuthPending.clientId,
                                code: dropboxAuthCode,
                                codeVerifier,
                                redirectUri: byoOAuthPending.redirectUri,
                              });
                              if (res.ok) setDropboxAuthCode('');
                              setCloudMsg(
                                res.ok
                                  ? 'Dropbox PKCE トークン交換が完了しました。'
                                  : res.error.message,
                              );
                            }}
                            className="min-h-[44px] px-3.5 rounded-lg bg-brand text-white font-semibold disabled:opacity-50"
                          >
                            トークン交換
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <MaskedSecretInput
                      value={dropboxToken}
                      onChange={(val) => {
                        setDropboxToken(val);
                        setManualDropboxAccessToken(val);
                      }}
                      placeholder="Dropbox アクセストークン（手動入力・任意）"
                      wrapperClassName="flex-1"
                      className="font-mono"
                    />
                    <button
                      type="button"
                      disabled={!effectiveDropboxToken}
                      onClick={() =>
                        requestConfirmation({
                          title: 'Dropbox App Folder へ暗号化バックアップを送信しますか？',
                          description:
                            '暗号化済み金庫ファイルを Dropbox App Folder へ上書き保存します。',
                          confirmLabel: 'Dropbox へ送信',
                          onConfirm: async () => {
                            const res = await syncEncryptedBackupToDropbox(effectiveDropboxToken);
                            setCloudMsg(
                              res.ok
                                ? `Dropbox 保存完了 (${res.value.pathDisplay})`
                                : res.error.message,
                            );
                          },
                        })
                      }
                      className="min-h-[44px] px-3.5 rounded-lg bg-brand text-white font-semibold whitespace-nowrap disabled:opacity-50"
                    >
                      Dropboxへ送信
                    </button>
                  </div>
                </div>
              )}

              {cloudProviderTab === 'r2' && (
                <div className="space-y-3">
                  <div className="font-bold">Cloudflare R2 / S3 互換（直接 SigV4 PUT）</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="url"
                      value={r2Cfg.endpointUrl}
                      onChange={(e) => setR2Cfg({ ...r2Cfg, endpointUrl: e.target.value })}
                      placeholder="https://<account>.r2.cloudflarestorage.com"
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <input
                      type="text"
                      value={r2Cfg.bucket}
                      onChange={(e) => setR2Cfg({ ...r2Cfg, bucket: e.target.value })}
                      placeholder="バケット名"
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <input
                      type="text"
                      value={r2Cfg.accessKeyId}
                      onChange={(e) => setR2Cfg({ ...r2Cfg, accessKeyId: e.target.value })}
                      placeholder="Access Key ID"
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <MaskedSecretInput
                      value={r2Cfg.secretAccessKey}
                      onChange={(val) => setR2Cfg({ ...r2Cfg, secretAccessKey: val })}
                      placeholder="Secret Access Key"
                      className="font-mono"
                    />
                  </div>
                  {r2UploadGuard && !r2UploadGuard.allowed && (
                    <div className="p-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-200">
                      {r2UploadGuard.reason}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void updateGlobalSettings({ r2Config: r2Cfg })}
                      className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
                    >
                      設定をE2EE保存
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(r2UploadGuard && !r2UploadGuard.allowed)}
                      onClick={() =>
                        requestConfirmation({
                          title: 'Cloudflare R2 / S3 へ暗号化バックアップを送信しますか？',
                          description:
                            'ブラウザ内で AWS SigV4 署名を生成し、暗号化済みバックアップを直接 PUT 送信します。',
                          confirmLabel: 'R2/S3 へ送信',
                          onConfirm: async () => {
                            const res = await syncEncryptedBackupToR2(r2Cfg);
                            setCloudMsg(
                              res.ok
                                ? `R2/S3 保存完了 (${res.value.etag || 'OK'})`
                                : res.error.message,
                            );
                          },
                        })
                      }
                      className="min-h-[44px] px-3.5 rounded-lg bg-brand text-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      R2/S3 へ送信
                    </button>
                  </div>
                  <details className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
                      R2 バケット用 CORS Policy JSON（コピペ手順）
                    </summary>
                    <div className="mt-2 space-y-2">
                      <pre className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono text-[11px] overflow-x-auto">
                        {R2_CORS_TEMPLATE}
                      </pre>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await safeCopyToClipboard(R2_CORS_TEMPLATE);
                          if (!res.ok) {
                            setCloudMsg(res.errorMessage);
                            return;
                          }
                          setCopiedCors(true);
                          window.setTimeout(() => setCopiedCors(false), 2000);
                        }}
                        className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5 font-medium"
                      >
                        {copiedCors ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" /> コピー済み
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> CORS JSONをコピー
                          </>
                        )}
                      </button>
                    </div>
                  </details>
                </div>
              )}

              {cloudProviderTab === 'byo-firebase' && (
                <div className="space-y-3">
                  <div className="font-bold flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-brand dark:text-sky-400" />
                    <span>BYO Firebase 動的接続（Mode C-1 · onSnapshot 双方向同期）</span>
                  </div>
                  <p className="text-slate-500">
                    接続モード: <strong className="font-mono">{header?.operationMode}</strong> ·
                    ログイン: {firebaseUser?.email ?? '未ログイン'} · リアルタイム購読:{' '}
                    <strong>{cloudSyncStatus.activeFirestoreLiveSync ? '稼働中' : '待機中'}</strong>
                  </p>
                  <textarea
                    rows={3}
                    value={byoFbJson}
                    onChange={(e) => setByoFbJson(e.target.value)}
                    placeholder='{"apiKey":"...","authDomain":"...","projectId":"..."}'
                    className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={byoFbDb}
                      onChange={(e) => setByoFbDb(e.target.value)}
                      placeholder="Database ID（任意）"
                      className="flex-1 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <button
                      type="button"
                      disabled={!byoFbJson.trim()}
                      onClick={async () => {
                        const res = await configureByoFirebase(
                          byoFbJson,
                          byoFbDb.trim() || undefined,
                        );
                        setCloudMsg(
                          res.ok
                            ? 'BYO Firebase へ動的接続しました（Mode C-1 へ切り替えると onSnapshot 双方向同期が自動開始されます）。'
                            : res.error.message,
                        );
                      }}
                      className="min-h-[44px] px-3.5 rounded-lg bg-brand text-white font-semibold disabled:opacity-50"
                    >
                      接続先切替
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Advanced Multi-Cloud Routing, Quotas, Cloud-to-Cloud Migration & Orphan Cleanup (Cloud Modes Only) */}
          {(modeVisibility.showByoCloudProviders || modeVisibility.showByoFirebaseConfig) && (
            <details className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-xs">
              <summary className="cursor-pointer text-sm font-bold text-slate-800 dark:text-slate-100 select-none">
                高度なクラウド管理（実残量一覧・ルーティング優先順位・クラウド間移行・孤立Blob整理）
              </summary>
              <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-6 space-y-3">
                  {/* Live Storage Quota Breakdown */}
                  <div className="space-y-1.5">
                    <div className="font-bold">各クラウド実残量（自動フェイルオーバー基準）</div>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {providerQuotas.map((q) => {
                        const srcLabel =
                          q.measurementSource === 'live-api'
                            ? '実測API'
                            : q.measurementSource === 'browser-estimate'
                              ? 'ブラウザ実測'
                              : q.measurementSource === 'configured-cap'
                                ? '上限試算'
                                : '未接続・未取得';
                        return (
                          <div
                            key={q.provider}
                            className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums"
                          >
                            <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                              {q.provider}
                              <span className="ml-2 font-sans font-normal text-slate-500">
                                {srcLabel}
                              </span>
                            </div>
                            <div className="font-mono text-slate-600 dark:text-slate-300">
                              {q.enabled && q.measurementSource !== 'unavailable' ? (
                                <>
                                  残 {formatQuotaBytes(q.remainingBytes)}
                                  {typeof q.totalBytes === 'number'
                                    ? ` / 全 ${formatQuotaBytes(q.totalBytes)}`
                                    : ''}
                                </>
                              ) : (
                                <span className="text-slate-400">
                                  利用不可（フェイルオーバー対象外）
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label htmlFor="cloud-priority" className="block font-medium">
                        保存先プロバイダ優先順位
                      </label>
                      <select
                        id="cloud-priority"
                        value={(globalData.cloudProviderPriority ?? ['google-drive'])[0]}
                        onChange={(e) => {
                          const top = parseOneOf(
                            e.target.value,
                            STORAGE_PROVIDER_OPTIONS,
                            'google-drive',
                          );
                          const rest: StorageProviderId[] = (
                            [
                              'google-drive',
                              'dropbox',
                              'r2-s3',
                              'indexeddb-local',
                            ] as StorageProviderId[]
                          ).filter((p) => p !== top);
                          void updateGlobalSettings({ cloudProviderPriority: [top, ...rest] });
                        }}
                        className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {BYO_STORAGE_CLOUD_ONLY_CATALOG.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="offload-threshold" className="block font-medium">
                        大容量バイナリ自動分離しきい値（CHK-B08）
                      </label>
                      <select
                        id="offload-threshold"
                        value={globalData.largeBinaryOffloadThresholdBytes ?? 262_144}
                        onChange={(e) =>
                          void updateGlobalSettings({
                            largeBinaryOffloadThresholdBytes: Number(e.target.value),
                          })
                        }
                        className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      >
                        <option value={65_536}>64 KiB 以上をクラウド分離</option>
                        <option value={262_144}>256 KiB 以上をクラウド分離（推奨）</option>
                        <option value={524_288}>512 KiB 以上をクラウド分離</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <label className="flex items-center gap-2 cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={Boolean(globalData.autoEtagSyncEnabled)}
                        onChange={(e) =>
                          void updateGlobalSettings({ autoEtagSyncEnabled: e.target.checked })
                        }
                      />
                      <span>Mode B で ETag 準リアルタイムポーリングを有効化</span>
                    </label>
                    <select
                      aria-label="ETagポーリング間隔"
                      value={globalData.autoEtagSyncIntervalSec ?? 60}
                      onChange={(e) =>
                        void updateGlobalSettings({
                          autoEtagSyncIntervalSec: Number(e.target.value),
                        })
                      }
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    >
                      <option value={30}>30秒間隔</option>
                      <option value={60}>60秒間隔</option>
                      <option value={180}>3分間隔</option>
                    </select>
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-4">
                  <div className="space-y-2">
                    <div className="text-sm font-bold flex items-center gap-1.5">
                      <ArrowLeftRight className="w-4 h-4 text-brand dark:text-sky-400" />
                      <span>クラウド間暗号化バイナリ移行（残容量・整合検証付）</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        aria-label="移行元ストレージ"
                        value={migrateSource}
                        onChange={(e) =>
                          setMigrateSource(
                            parseOneOf(e.target.value, STORAGE_PROVIDER_OPTIONS, 'indexeddb-local'),
                          )
                        }
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {BYO_STORAGE_MIGRATION_SOURCE_CATALOG.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="移行先ストレージ"
                        value={migrateTarget}
                        onChange={(e) =>
                          setMigrateTarget(
                            parseOneOf(e.target.value, STORAGE_PROVIDER_OPTIONS, 'google-drive'),
                          )
                        }
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {BYO_STORAGE_MIGRATION_TARGET_CATALOG.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={
                          migrateSource === migrateTarget ||
                          Boolean(migrationGuard && !migrationGuard.allowed)
                        }
                        onClick={() =>
                          requestConfirmation({
                            title: `暗号化バイナリを ${migrateSource} → ${migrateTarget} へ移行しますか？`,
                            description:
                              '残容量と単体サイズ上限を事前検証した上で、暗号化のまま移行先へ書き込み、成功後に参照先を切り替えます。',
                            confirmLabel: '移行を実行',
                            onConfirm: async () => {
                              const res = await migrateBlobsBetweenClouds(
                                migrateSource,
                                migrateTarget,
                              );
                              setCloudMsg(
                                res.ok
                                  ? `${res.value.migratedCount} 件（${(res.value.totalBytes / 1024).toFixed(1)} KiB）を ${res.value.targetProvider} へ移行しました。`
                                  : res.error.message,
                              );
                            },
                          })
                        }
                        className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        クラウド移行実行
                      </button>
                    </div>
                    {migrationGuard && !migrationGuard.allowed && (
                      <div className="p-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-200">
                        {migrationGuard.reason}
                      </div>
                    )}
                  </div>

                  {/* Orphan Blob Dry-Run Scan & Confirmed Delete */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="font-bold">未参照 孤立Blob の検出（Dry-run）＆ 確認付整理</div>
                    <div className="flex flex-wrap gap-2">
                      <select
                        aria-label="孤立Blob検査対象"
                        value={orphanProvider}
                        onChange={(e) =>
                          setOrphanProvider(
                            parseOneOf(e.target.value, STORAGE_PROVIDER_OPTIONS, 'indexeddb-local'),
                          )
                        }
                        className="flex-1 min-w-[160px] min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {BYO_STORAGE_SIMPLE_CATALOG.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={Boolean(orphanGuard && !orphanGuard.allowed)}
                        onClick={async () => {
                          const res = await scanOrCleanupOrphanBlobs(orphanProvider, true);
                          if (res.ok) {
                            setOrphanReport(res.value);
                            setCloudMsg(
                              `${res.value.provider} の孤立Blob Dry-run完了: ${res.value.orphanIds.length} 件検出`,
                            );
                          } else {
                            setCloudMsg(res.error.message);
                          }
                        }}
                        className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Dry-run 検出
                      </button>
                      <button
                        type="button"
                        disabled={!orphanReport || orphanReport.orphanIds.length === 0}
                        onClick={() =>
                          requestConfirmation({
                            title: `検出された孤立Blob ${orphanReport?.orphanIds.length ?? 0} 件を削除しますか？`,
                            description:
                              'いずれの事案・共通マスタからも参照されていない暗号化Blobのみを削除します。',
                            confirmLabel: '孤立Blobを削除',
                            tone: 'danger',
                            onConfirm: async () => {
                              const res = await scanOrCleanupOrphanBlobs(orphanProvider, false);
                              if (res.ok) {
                                setOrphanReport(res.value);
                                setCloudMsg(
                                  `${res.value.deletedCount} 件の孤立Blobを安全に削除しました。`,
                                );
                              } else {
                                setCloudMsg(res.error.message);
                              }
                            },
                          })
                        }
                        className="min-h-[44px] px-3.5 rounded-lg border border-red-300 text-red-700 dark:text-red-300 font-semibold disabled:opacity-40"
                      >
                        確認して削除
                      </button>
                    </div>
                    {orphanGuard && !orphanGuard.allowed && (
                      <div className="p-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-200">
                        {orphanGuard.reason}
                      </div>
                    )}
                    {orphanReport && (
                      <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        検査対象: {orphanReport.provider} · 孤立件数:{' '}
                        {orphanReport.orphanIds.length}件
                        {orphanReport.deletedCount > 0
                          ? `（削除済: ${orphanReport.deletedCount}件）`
                          : ''}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </details>
          )}
        </div>
      )}

      {/* TAB 1.5 / VIEW: GLOBAL LIBRARY (GLK) ASSETS & TEMPLATES */}
      {showGlobalLibrarySection && (
        <div className="space-y-5 text-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold flex items-center gap-1.5">
                <FolderArchive className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>共通マスタ領域（GLK暗号・全事案横断テンプレート／基礎証跡／基礎文書）</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                対象事案: {activeCase ? `${activeCase.id}` : '未選択'}
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              複数事案で使い回す本人確認資料・登記簿・共通書面雛形・AI指示プロンプトを GLK
              鍵で暗号化保管し、必要な事案へ2フェーズ移設または独立コピーできます。
            </p>
            {globalMasterMsg && (
              <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-slate-800 dark:text-slate-100">
                {globalMasterMsg}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Global Evidences (GLK E-) */}
            <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>共通基礎証跡（GLK · {globalEvidences.length}件）</span>
                </div>
                <button
                  type="button"
                  onClick={() => setGlEvFormOpen((prev) => !prev)}
                  className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {glEvFormOpen ? '追加フォームを閉じる' : '+ 共通基礎証跡を追加'}
                </button>
              </div>
              {(() => {
                const disc = workspaceFlowPolicy.resolveScreenFormDisclosure({
                  surface: 'settings',
                  subViewId: 'global-master',
                  existingRecordCount: globalEvidences.length,
                  userRequestedOpen: glEvFormOpen,
                });
                const open = disc.ok ? disc.value.showInlineForm : glEvFormOpen;
                return open ? (
                  <form
                    onSubmit={handleIngestGlobalEvidence}
                    className="space-y-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <input
                      type="file"
                      required
                      aria-label="共通基礎証跡ファイル"
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        setGlEvFile(f);
                        if (f && !glEvTitle) setGlEvTitle(f.name.replace(/\.[^.]+$/, ''));
                      }}
                      className="block w-full text-xs file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={glEvTitle}
                        onChange={(e) => setGlEvTitle(e.target.value)}
                        placeholder="タイトル（例：法人履歴事項全部証明書）"
                        className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <select
                        aria-label="共通証跡分類"
                        value={glEvCategory}
                        onChange={(e) =>
                          setGlEvCategory(
                            parseOneOf(e.target.value, EVIDENCE_CATEGORY_OPTIONS, 'unset'),
                          )
                        }
                        className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {GLOBAL_DOC_CATEGORY_CATALOG.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      value={glEvOcr}
                      onChange={(e) => setGlEvOcr(e.target.value)}
                      placeholder="OCR・メモ（任意）"
                      className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="submit"
                      disabled={!glEvFile}
                      className="w-full min-h-[44px] rounded-lg bg-brand text-white font-semibold disabled:opacity-50"
                    >
                      GLK暗号領域へ共通基礎証跡を保全
                    </button>
                  </form>
                ) : null;
              })()}

              {globalEvidences.length === 0 ? (
                <p className="text-slate-500 py-2">共通基礎証跡はまだありません。</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-60 overflow-y-auto">
                  {globalEvidences.map((ev) => (
                    <div key={ev.id} className="py-2.5 space-y-1.5">
                      <HumanFirstEntityTitle
                        title={maskText(ev.title)}
                        kindLabel="共通証跡"
                        entityId={ev.id}
                        displayMode="inline"
                        showSubtleId={true}
                      />
                      <div className="font-mono text-[11px] text-slate-500">
                        {livePseudonymMode ? ev.mimeType : ev.fileName} ·{' '}
                        {(ev.sizeBytes / 1024).toFixed(1)} KB · SHA-256:{' '}
                        {ev.hashes.sha256.slice(0, 12)}…
                      </div>
                      {activeCase && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleMigrateGlobalAssetToCase('evidence', ev.id, 'move')
                            }
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" /> 現事案へ移設
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleMigrateGlobalAssetToCase('evidence', ev.id, 'independent-copy')
                            }
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            現事案へ独立コピー
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Global Working Documents (GLK DOC-) */}
            <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold flex items-center gap-1.5">
                  <FilePlus2 className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>共通基礎文書（GLK · {globalDocuments.length}件）</span>
                </div>
                <button
                  type="button"
                  onClick={() => setGlDocFormOpen((prev) => !prev)}
                  className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {glDocFormOpen ? '作成フォームを閉じる' : '+ 共通基礎文書を作成'}
                </button>
              </div>
              {(() => {
                const disc = workspaceFlowPolicy.resolveScreenFormDisclosure({
                  surface: 'settings',
                  subViewId: 'global-master',
                  existingRecordCount: globalDocuments.length,
                  userRequestedOpen: glDocFormOpen,
                });
                const open = disc.ok ? disc.value.showInlineForm : glDocFormOpen;
                return open ? (
                  <form
                    onSubmit={handleCreateGlobalDoc}
                    className="space-y-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <input
                      type="text"
                      required
                      value={glDocTitle}
                      onChange={(e) => setGlDocTitle(e.target.value)}
                      placeholder="共通文書タイトル（例：標準取引条件メモ）"
                      className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <textarea
                      rows={3}
                      value={glDocBody}
                      onChange={(e) => setGlDocBody(e.target.value)}
                      placeholder="Markdown本文..."
                      className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    />
                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-lg bg-brand text-white font-semibold"
                    >
                      共通基礎文書を作成・GLK保存
                    </button>
                  </form>
                ) : null;
              })()}

              {globalDocuments.length === 0 ? (
                <p className="text-slate-500 py-2">共通基礎文書はまだありません。</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-60 overflow-y-auto">
                  {globalDocuments.map((doc) => (
                    <div key={doc.id} className="py-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <HumanFirstEntityTitle
                          title={maskText(doc.title)}
                          kindLabel="共通文書"
                          entityId={doc.id}
                          displayMode="inline"
                          showSubtleId={true}
                        />
                        <button
                          type="button"
                          aria-label={`${doc.id} を削除`}
                          onClick={() =>
                            requestConfirmation({
                              title: `共通基礎文書 ${doc.id} を削除しますか？`,
                              description: '共通マスタ（GLK）からこの文書を削除します。',
                              confirmLabel: '削除する',
                              tone: 'danger',
                              onConfirm: () => deleteGlobalWorkingDoc(doc.id),
                            })
                          }
                          className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {activeCase && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleMigrateGlobalAssetToCase('document', doc.id, 'move')
                            }
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" /> 現事案へ移設
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleMigrateGlobalAssetToCase('document', doc.id, 'independent-copy')
                            }
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            現事案へ独立コピー
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Global Document Templates & AI Prompt Library (TPL-) */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>書面テンプレート・AI指示集（GLK · {globalTemplates.length}件）</span>
              </div>
              <button
                type="button"
                onClick={() => setTplFormOpen((prev) => !prev)}
                className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover"
              >
                {tplFormOpen ? '作成フォームを閉じる' : '+ テンプレートを追加'}
              </button>
            </div>

            {(() => {
              const disc = workspaceFlowPolicy.resolveScreenFormDisclosure({
                surface: 'settings',
                subViewId: 'global-master',
                existingRecordCount: globalTemplates.length,
                userRequestedOpen: tplFormOpen,
              });
              const open = disc.ok ? disc.value.showInlineForm : tplFormOpen;
              return open ? (
                <form
                  onSubmit={handleSaveTemplate}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <select
                    aria-label="テンプレート種別"
                    value={tplKind}
                    onChange={(e) =>
                      setTplKind(
                        parseOneOf(
                          e.target.value,
                          GLOBAL_TEMPLATE_KIND_OPTIONS,
                          'document-template',
                        ),
                      )
                    }
                    className="md:col-span-3 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {TEMPLATE_KIND_CATALOG.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={tplCategory}
                    onChange={(e) => setTplCategory(e.target.value)}
                    placeholder="カテゴリ（例：内容証明・相談票）"
                    className="md:col-span-3 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    required
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                    placeholder="テンプレート名"
                    className="md:col-span-6 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <textarea
                    rows={3}
                    required
                    value={tplBody}
                    onChange={(e) => setTplBody(e.target.value)}
                    placeholder="テンプレート本文またはAI指示文..."
                    className="md:col-span-9 p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <button
                    type="submit"
                    className="md:col-span-3 min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold self-end"
                  >
                    テンプレート保存
                  </button>
                </form>
              ) : null;
            })()}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {globalTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">
                        <span className="font-mono text-brand dark:text-sky-300">{tpl.id}</span> ·{' '}
                        {tpl.title}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {tpl.kind === 'ai-prompt' ? 'AI指示集' : '書面テンプレート'} ·{' '}
                        {tpl.category}
                        {tpl.sourceDocumentId
                          ? ` · 元文書 ${tpl.sourceDocumentId}${tpl.sourceVersion ? ` v${tpl.sourceVersion}` : ''}`
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`${tpl.id} を削除`}
                      onClick={() => void deleteGlobalTemplate(tpl.id)}
                      className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 hover:text-red-600 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <pre className="p-2 rounded bg-slate-50 dark:bg-slate-950 font-mono text-[11px] whitespace-pre-wrap line-clamp-3">
                    {tpl.body}
                  </pre>
                  <div className="flex flex-wrap gap-2">
                    {tpl.kind === 'document-template' && activeCase && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await createDocumentFromGlobalTemplate({
                            templateId: tpl.id,
                          });
                          setGlobalMasterMsg(
                            res.ok
                              ? `テンプレート ${tpl.id} から現事案の新規文書 ${res.value.id} を作成しました（「証拠・文書」タブで編集できます）。`
                              : res.error.message,
                          );
                        }}
                        className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold"
                      >
                        現事案の新規文書へ適用
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await safeCopyToClipboard(tpl.body);
                        setGlobalMasterMsg(
                          res.ok
                            ? `${tpl.id} の本文をクリップボードへコピーしました。`
                            : res.errorMessage,
                        );
                      }}
                      className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" /> 本文コピー
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2 / VIEW: GLOBAL AI & PSEUDONYM DICTIONARY */}
      {showAiPseudoSection && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* BYO-AI Profiles */}
          <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>BYO-AI プロファイル管理（{globalData.aiProfiles.length}件）</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!activeCase}
                  title={!activeCase ? '先に事案を作成・選択してください' : undefined}
                  onClick={() => setAiLogViewerOpen(true)}
                  className={`${BUTTON_ROLE_CLASS.quietUtility} disabled:opacity-40`}
                >
                  <History className="w-4 h-4" />
                  相談ログ一覧
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (aiFormOpen) {
                      resetAiForm();
                      setAiFormOpen(false);
                    } else {
                      resetAiForm();
                      setAiFormOpen(true);
                    }
                  }}
                  className={BUTTON_ROLE_CLASS.primaryCreate}
                >
                  {aiFormOpen ? 'フォームを閉じる' : '+ AIプロファイルを追加'}
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {globalData.aiProfiles.map((p) => {
                const active = p.id === globalData.activeAiProfileId;
                const isRules = p.kind === 'browser-local-rules';
                return (
                  <div
                    key={p.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate">{p.label}</div>
                      <div className="font-mono text-[11px] text-slate-500 truncate">
                        {p.kind} · {p.model} · {p.baseUrl}
                      </div>
                      {!isRules && (
                        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          タイムアウト{' '}
                          {p.timeoutSeconds ??
                            (p.kind === 'cloud-openai'
                              ? AI_CLOUD_TIMEOUT_DEFAULT_SECONDS
                              : AI_LOCAL_TIMEOUT_DEFAULT_SECONDS)}
                          秒 · temp {p.temperature ?? AI_TEMPERATURE_BOUNDS.defaultValue} · ツール{' '}
                          {p.toolCallMode ?? 'auto'} · 最大{' '}
                          {p.maxToolRounds ?? AI_MAX_TOOL_ROUNDS_BOUNDS.defaultValue} ラウンド
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isRules && (
                        <>
                          <button
                            type="button"
                            disabled={aiTestBusyId !== null}
                            onClick={() => void handleRunAiConnectionTest(p)}
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Activity className="w-3.5 h-3.5" />
                            <span>{aiTestBusyId === p.id ? '診断中...' : '接続テスト'}</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${p.label} を編集`}
                            onClick={() => handleStartEditAiProfile(p)}
                            className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void setActiveAiProfile(p.id)}
                        className={`min-h-[44px] px-3 rounded-lg border font-medium ${
                          active
                            ? 'border-brand bg-brand text-white'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {active ? '使用中' : '選択'}
                      </button>
                      {p.id !== 'ai-browser-rules' && (
                        <button
                          type="button"
                          onClick={() => void deleteAiProfile(p.id)}
                          aria-label="AIプロファイル削除"
                          className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {aiFormOpen && (
              <section
                aria-label="BYO-AI プロファイル設定"
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="font-bold">
                  {editingAiProfileId
                    ? 'BYO-AI プロファイルを編集'
                    : '新規 BYO-AI プロファイルを追加'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={aiLabel}
                    onChange={(e) => setAiLabel(e.target.value)}
                    placeholder="表示名（例：自宅Ollama / 自分のOpenAI）"
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <select
                    aria-label="AI種別"
                    value={aiKind}
                    onChange={(e) => {
                      const nextKind = parseOneOf(
                        e.target.value,
                        AI_PROFILE_KIND_OPTIONS,
                        'cloud-openai',
                      );
                      setAiKind(nextKind);
                      if (!editingAiProfileId) {
                        setAiTimeoutSec(
                          nextKind === 'cloud-openai'
                            ? AI_CLOUD_TIMEOUT_DEFAULT_SECONDS
                            : AI_LOCAL_TIMEOUT_DEFAULT_SECONDS,
                        );
                      }
                    }}
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {AI_PROVIDER_KIND_CATALOG.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="url"
                    required
                    value={aiBaseUrl}
                    onChange={(e) => setAiBaseUrl(e.target.value)}
                    placeholder="Base URL（例: http://localhost:11434/v1）"
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    placeholder="モデル名"
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                </div>
                <MaskedSecretInput
                  value={aiApiKey}
                  onChange={setAiApiKey}
                  placeholder={
                    aiExistingApiKeyPresent
                      ? 'APIキー登録済（空欄のままなら既存キーを保持）'
                      : 'ご自身のAPIキー（ローカルLLMの場合は空欄可・金庫内E2EE保存）'
                  }
                  className="font-mono"
                />

                {/* Local-LLM-Ready Timeout & Inference Tuning Settings */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-brand dark:text-sky-400" />
                    <span>
                      タイムアウト・推論パラメータ設定（
                      {aiKind === 'local-openai'
                        ? 'ローカルLLM既定 300秒・最大 1800秒'
                        : 'クラウド既定 120秒・最大 600秒'}
                      ）
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {currentTimeoutBounds.presets.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setAiTimeoutSec(sec)}
                          className={`min-h-[44px] px-2.5 rounded-md border font-mono tabular-nums text-[11px] transition-colors ${
                            aiTimeoutSec === sec
                              ? 'border-brand dark:border-sky-400 bg-sky-50 dark:bg-sky-950/60 text-brand dark:text-sky-200 font-semibold'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {sec >= 60 ? `${sec / 60}分 (${sec}秒)` : `${sec}秒`}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <label className="space-y-1">
                        <span className="block text-[11px] font-medium">
                          応答タイムアウト（秒）
                        </span>
                        <input
                          type="number"
                          min={currentTimeoutBounds.min}
                          max={currentTimeoutBounds.max}
                          value={aiTimeoutSec}
                          onChange={(e) => setAiTimeoutSec(Number(e.target.value))}
                          className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[11px] font-medium">
                          Temperature (0.0〜2.0)
                        </span>
                        <input
                          type="number"
                          min={AI_TEMPERATURE_BOUNDS.min}
                          max={AI_TEMPERATURE_BOUNDS.max}
                          step={0.1}
                          value={aiTemperature}
                          onChange={(e) => setAiTemperature(Number(e.target.value))}
                          className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[11px] font-medium">
                          最大出力トークン（空欄=既定）
                        </span>
                        <input
                          type="number"
                          min={AI_MAX_TOKENS_BOUNDS.min}
                          max={AI_MAX_TOKENS_BOUNDS.max}
                          value={aiMaxTokensStr}
                          onChange={(e) => setAiMaxTokensStr(e.target.value)}
                          placeholder="モデル既定"
                          className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                        />
                      </label>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="space-y-1">
                      <span className="block text-[11px] font-medium">ツール呼出方式</span>
                      <select
                        value={aiToolCallMode}
                        onChange={(e) =>
                          setAiToolCallMode(
                            parseOneOf(e.target.value, AI_TOOL_CALL_MODE_OPTIONS, 'auto'),
                          )
                        }
                        className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {AI_TOOL_PROTOCOL_CATALOG.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] font-medium">
                        最大ツール往復数 (1〜12)
                      </span>
                      <input
                        type="number"
                        min={AI_MAX_TOOL_ROUNDS_BOUNDS.min}
                        max={AI_MAX_TOOL_ROUNDS_BOUNDS.max}
                        value={aiMaxToolRounds}
                        onChange={(e) => setAiMaxToolRounds(Number(e.target.value))}
                        className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] font-medium">履歴送信件数 (4〜50)</span>
                      <input
                        type="number"
                        min={AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.min}
                        max={AI_CONTEXT_WINDOW_MESSAGES_BOUNDS.max}
                        value={aiContextWindowMessages}
                        onChange={(e) => setAiContextWindowMessages(Number(e.target.value))}
                        className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                      />
                    </label>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="ai-custom-note" className="font-medium">
                        追加システムメモ（任意・最大 {AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS} 文字）
                      </label>
                      <span className="font-mono tabular-nums text-slate-400">
                        {aiCustomSystemNote.length}/{AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS}
                      </span>
                    </div>
                    <textarea
                      id="ai-custom-note"
                      rows={2}
                      maxLength={AI_CUSTOM_SYSTEM_NOTE_MAX_CHARS}
                      value={aiCustomSystemNote}
                      onChange={(e) => setAiCustomSystemNote(e.target.value)}
                      placeholder="例：箇条書きで簡潔に整理してください（弁護士法72条・安全制約より後ろに追記されます）"
                      className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!aiLabel.trim() || !aiBaseUrl.trim() || !aiModel.trim()}
                    onClick={() => void handleSaveAiProfile()}
                    className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {editingAiProfileId ? '変更を暗号化保存' : 'AIプロファイルを暗号化保存'}
                  </button>
                  <button
                    type="button"
                    disabled={aiTestBusyId !== null || !aiBaseUrl.trim() || !aiModel.trim()}
                    onClick={() => {
                      const existing = editingAiProfileId
                        ? globalData.aiProfiles.find((p) => p.id === editingAiProfileId)
                        : undefined;
                      const parsedMaxTokens = aiMaxTokensStr.trim()
                        ? Number.parseInt(aiMaxTokensStr.trim(), 10)
                        : null;
                      const draftProfile: RegisteredAiProfile = {
                        id: editingAiProfileId ?? 'ai-draft-test',
                        label: aiLabel.trim() || '入力中の設定',
                        kind: aiKind,
                        baseUrl: aiBaseUrl.trim(),
                        model: aiModel.trim(),
                        apiKey:
                          aiApiKey.trim().length > 0
                            ? aiApiKey.trim()
                            : existing?.apiKey?.trim() || undefined,
                        timeoutSeconds: aiTimeoutSec,
                        temperature: Number.isFinite(aiTemperature) ? aiTemperature : undefined,
                        maxTokens:
                          parsedMaxTokens !== null && Number.isFinite(parsedMaxTokens)
                            ? parsedMaxTokens
                            : null,
                        toolCallMode: aiToolCallMode,
                        maxToolRounds: aiMaxToolRounds,
                        contextWindowMessages: aiContextWindowMessages,
                        customSystemNote: aiCustomSystemNote.trim() || undefined,
                      };
                      void handleRunAiConnectionTest(draftProfile);
                    }}
                    className="min-h-[44px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>{aiTestBusyId ? '診断中...' : '保存前に4段階テスト'}</span>
                  </button>
                  {editingAiProfileId && (
                    <button
                      type="button"
                      onClick={() => {
                        resetAiForm();
                        setAiFormOpen(false);
                      }}
                      className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700"
                    >
                      キャンセル
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* 4-Stage Connection Test Diagnostic Result */}
            {(aiTestError || aiTestReport) && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 space-y-2.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">4段階接続診断結果：{aiTestTargetLabel ?? ''}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAiTestReport(null);
                      setAiTestError(null);
                    }}
                    className="min-h-[44px] px-2 text-slate-500 hover:underline"
                  >
                    閉じる
                  </button>
                </div>

                {aiTestError && (
                  <div className="p-2 rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200">
                    {aiTestError}
                  </div>
                )}

                {aiTestReport && (
                  <>
                    <div
                      className={`p-2 rounded border font-semibold ${
                        aiTestReport.overallStatus === 'ok'
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                          : aiTestReport.overallStatus === 'partial'
                            ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                            : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                      }`}
                    >
                      総合判定：
                      {aiTestReport.overallStatus === 'ok'
                        ? '接続成功'
                        : aiTestReport.overallStatus === 'partial'
                          ? '一部注意あり（疎通は成功）'
                          : '接続失敗'}
                      {aiTestReport.latencyMs !== null
                        ? ` · 応答 ${aiTestReport.latencyMs} ms`
                        : ''}
                      {' · '}
                      tools:{' '}
                      {aiTestReport.toolsSupport === 'native-supported'
                        ? 'ネイティブ対応'
                        : aiTestReport.toolsSupport === 'json-fallback-recommended'
                          ? 'JSONフォールバック推奨'
                          : 'スキップ'}
                    </div>

                    <ul className="space-y-1 font-mono text-[10px]">
                      {(
                        [
                          ['① URL正規化', aiTestReport.stages.urlNormalization],
                          ['② /models確認', aiTestReport.stages.modelsProbe],
                          ['③ 最小チャット疎通', aiTestReport.stages.chatCompletionProbe],
                          ['④ tools対応プローブ', aiTestReport.stages.toolsProbe],
                        ] as const
                      ).map(([label, st]) => (
                        <li key={label} className="flex items-start gap-2">
                          <span
                            className={
                              st.ok
                                ? 'text-emerald-700 dark:text-emerald-400 font-bold shrink-0'
                                : 'text-red-600 dark:text-red-400 font-bold shrink-0'
                            }
                          >
                            [{st.ok ? 'OK' : 'NG'}]
                          </span>
                          <span className="shrink-0 font-semibold">{label}:</span>
                          <span className="text-slate-600 dark:text-slate-300 break-all">
                            {st.detail}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {aiTestReport.suggestedV1BaseUrl && (
                      <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30">
                        <span>
                          /v1 パス補完候補：
                          <code className="font-mono">{aiTestReport.suggestedV1BaseUrl}</code>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            applyDiagnosticPatchToForm({
                              baseUrl: aiTestReport.suggestedV1BaseUrl ?? aiBaseUrl,
                            })
                          }
                          className="min-h-[44px] px-2.5 rounded bg-amber-700 text-white font-semibold"
                        >
                          URL欄へ適用
                        </button>
                      </div>
                    )}

                    {aiTestReport.availableModels.length > 0 && (
                      <div className="space-y-1">
                        <div className="font-semibold text-slate-600 dark:text-slate-400">
                          検出モデル一覧（クリックで入力欄へ選択）：
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {aiTestReport.availableModels.slice(0, 20).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => applyDiagnosticPatchToForm({ model: m })}
                              className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10px] hover:border-brand"
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {aiTestReport.diagnostic && (
                      <div className="p-2.5 rounded border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 space-y-1">
                        <div className="font-bold text-amber-950 dark:text-amber-100">
                          診断原因：{aiTestReport.diagnostic.summary}
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-amber-900 dark:text-amber-200">
                          {aiTestReport.diagnostic.remediationSteps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          {/* Pseudonym Dictionary */}
          <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold">
                仮名化ルール辞書（
                {globalData.pseudonymRules.length + (activeCase?.pseudonymRules.length ?? 0)}件）
              </div>
              <button
                type="button"
                onClick={() => setPseudoFormOpen((prev) => !prev)}
                className="min-h-[44px] px-3 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover"
              >
                {pseudoFormOpen ? '追加フォームを閉じる' : '+ 仮名ルールを追加'}
              </button>
            </div>
            {(() => {
              const totalRules =
                globalData.pseudonymRules.length + (activeCase?.pseudonymRules.length ?? 0);
              const disc = workspaceFlowPolicy.resolveScreenFormDisclosure({
                surface: 'settings',
                subViewId: 'global-ai',
                existingRecordCount: totalRules,
                userRequestedOpen: pseudoFormOpen,
              });
              const open = disc.ok ? disc.value.showInlineForm : pseudoFormOpen;
              return open ? (
                <form
                  onSubmit={handleAddRule}
                  className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <select
                    aria-label="ルール範囲"
                    value={prScope}
                    onChange={(e) =>
                      setPrScope(parseOneOf(e.target.value, DATA_SCOPE_OPTIONS, 'case'))
                    }
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {DATA_SCOPE_PERSONAL_CATALOG.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="カテゴリ"
                    value={prCat}
                    onChange={(e) =>
                      setPrCat(parseOneOf(e.target.value, PSEUDONYM_CATEGORY_OPTIONS, 'other'))
                    }
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    {PSEUDONYM_CATEGORY_CATALOG.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={prReal}
                    onChange={(e) => setPrReal(e.target.value)}
                    placeholder="元の語句（例：渋谷区○○1-2-3）"
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    required
                    value={prAlias}
                    onChange={(e) => setPrAlias(e.target.value)}
                    placeholder="仮名（例：住所A）"
                    className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    className="col-span-2 min-h-[44px] rounded-lg bg-brand text-white font-semibold"
                  >
                    仮名ルールを追加
                  </button>
                </form>
              ) : null;
            })()}

            {pseudoMigrateMsg && (
              <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[11px]">
                {pseudoMigrateMsg}
              </div>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {visiblePseudonymRules.map((r) => {
                const isGlobal = r.scope === 'global';
                const direction = isGlobal ? 'global-to-case' : 'case-to-global';
                const moveLabel = isGlobal ? '現事案へ移動' : '共通へ移動';
                const copyLabel = isGlobal ? '現事案へコピー' : '共通へコピー';
                return (
                  <div
                    key={r.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-slate-400">
                        [{isGlobal ? '共通GLK' : '事案CK'} · {r.category}]
                      </span>{' '}
                      <span>{r.realValue}</span> →{' '}
                      <strong className="text-brand dark:text-sky-300">{r.aliasValue}</strong>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {activeCase && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              requestConfirmation({
                                title: `仮名ルールを${isGlobal ? '現事案（CK）' : '共通辞書（GLK）'}へ移動しますか？`,
                                description: isGlobal
                                  ? '他事案で同じ語句が参照されている場合は安全のため移動を停止し、独立コピーをご案内します。'
                                  : '事案固有の仮名ルールを全事案共通（GLK）へ移動し、他事案でも再利用できるようにします。',
                                confirmLabel: moveLabel,
                                onConfirm: async () => {
                                  const res = await migratePseudonymRuleBidirectional({
                                    direction,
                                    mode: 'move',
                                    ruleId: r.id,
                                  });
                                  if (res.ok) {
                                    setPseudoMigrateMsg(
                                      `仮名ルールを${isGlobal ? '現事案（CK）' : '共通辞書（GLK）'}へ移動しました。`,
                                    );
                                    return;
                                  }
                                  if (res.error.code === 'MIGRATION_REFERENCED_BY_OTHER_CASES') {
                                    setPseudoMigrateMsg(
                                      `${res.error.message} 代わりに「${copyLabel}」をご利用ください。`,
                                    );
                                  } else {
                                    setPseudoMigrateMsg(res.error.message);
                                  }
                                },
                              })
                            }
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            {moveLabel}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await migratePseudonymRuleBidirectional({
                                direction,
                                mode: 'independent-copy',
                                ruleId: r.id,
                              });
                              setPseudoMigrateMsg(
                                res.ok
                                  ? `仮名ルールを${isGlobal ? '現事案（CK）' : '共通辞書（GLK）'}へ独立コピーしました（ID: ${res.value.targetRuleId}）。`
                                  : res.error.message,
                              );
                            }}
                            className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            {copyLabel}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void deletePseudonymRule(r.scope, r.id)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-red-600"
                        aria-label="仮名ルール削除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4 / VIEW: GLOBAL VAULT SECURITY */}
      {showVaultSecuritySection && (
        <div className="space-y-5">
          {/* Master Passphrase Re-Auth Timeout Policy */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>マスターパスフレーズ再認証の有効時間</span>
              </div>
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                上部ヘッダーからもパス入力なしで切替可能
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              他者が近くにいる環境では「毎回入力」が安全です。自宅など安全な環境では「5分 / 15分 /
              30分 / ロックまで無期限」へワンクリックで変更できます。
              この有効時間は「画面の一時カバー解除」「仮名から実名表示への切替」「機微操作の再認証」に共通適用されます（完全ロック解除とゴミ箱からの完全消去は常にパスフレーズが必要です）。
            </p>
            {reauthPolicyMsg && (
              <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
                {reauthPolicyMsg}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {REAUTH_PRESETS.map((preset) => {
                const selected = preset.preset === reauthTimeoutPreset;
                return (
                  <button
                    key={preset.preset}
                    type="button"
                    disabled={reauthPolicyBusy}
                    onClick={() => void handleSelectReauthPolicy(preset.preset)}
                    className={`min-h-[44px] p-2.5 rounded-lg border text-left transition-colors ${
                      selected
                        ? 'border-brand bg-sky-50/80 dark:border-sky-400 dark:bg-sky-950/50'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="font-semibold flex items-center justify-between gap-1">
                      <span>{preset.label}</span>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-brand dark:text-sky-400 shrink-0" />
                      )}
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 text-xs">
              <div className="text-sm font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>原本完全性一括監査（SHA-256 / SHA-512 再検証）</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400">
                現在の事案に保存されているすべての暗号化原本バイナリを復号し、登録時の SHA-256 /
                SHA-512 二重ハッシュと完全一致するか一括検証します。
              </p>
              <button
                type="button"
                onClick={async () => setAuditResult(await runIntegrityAudit())}
                className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold"
              >
                完全性監査を実行する
              </button>

              {auditResult && (
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1.5 font-mono">
                  <div>
                    検証完了: {auditResult.intactCount} / {auditResult.totalChecked} 件 正常（異常{' '}
                    {auditResult.issues.length} 件）
                  </div>
                  {auditResult.issues.map((iss) => (
                    <div key={iss.evidenceId} className="text-red-700 dark:text-red-400">
                      · {iss.evidenceId}: {iss.reason}
                    </div>
                  ))}
                </div>
              )}

              {/* Auto-lock Timer */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold">自動ロック（Zeroize）タイマー</div>
                  <div className="text-slate-600 dark:text-slate-400">
                    無操作時にメモリ内の復号鍵を自動消去します
                  </div>
                </div>
                <select
                  aria-label="自動ロック時間"
                  value={globalData.autoLockMinutes}
                  onChange={(e) =>
                    void updateGlobalSettings({ autoLockMinutes: Number(e.target.value) })
                  }
                  className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                >
                  <option value={5}>5分</option>
                  <option value={15}>15分</option>
                  <option value={30}>30分</option>
                  <option value={60}>60分</option>
                  <option value={120}>120分</option>
                </select>
              </div>

              {/* 4-level Background Auto-Lock Policy (passphrase-free) */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div>
                  <div className="font-bold">
                    バックグラウンド自動ロック（タブ非表示・アプリ切替時）
                  </div>
                  <div className="text-slate-600 dark:text-slate-400">
                    画面から離れた際のメモリ鍵消去タイミングをパスフレーズ入力なしで切替できます。なおタブ終了・画面離脱時は設定にかかわらず常に即時ゼロ消去されます。
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {backgroundLockPolicyOptions.map((opt) => {
                    const selected = opt.policy === backgroundLockPolicy;
                    return (
                      <button
                        key={opt.policy}
                        type="button"
                        disabled={bgLockBusy}
                        aria-pressed={selected}
                        onClick={async () => {
                          setBgLockBusy(true);
                          try {
                            await updateBackgroundLockPolicy(opt.policy as BackgroundLockPolicy);
                          } finally {
                            setBgLockBusy(false);
                          }
                        }}
                        className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'border-brand dark:border-sky-400 bg-sky-50/80 dark:bg-sky-950/50'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          {opt.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            <section className="lg:col-span-6 space-y-4">
              {/* Advanced Crypto Settings (Passphrase Change & Argon2id Tuning tucked behind details) */}
              <details className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-xs">
                <summary className="cursor-pointer text-sm font-bold text-slate-800 dark:text-slate-100 select-none">
                  高度な暗号設定（マスターパスフレーズ変更・Argon2id 鍵導出強度の調整）
                </summary>
                <div className="mt-4 space-y-4">
                  {/* Passphrase Change (MVK rewrap) */}
                  <form
                    onSubmit={handleChangePass}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-brand dark:text-sky-400" />
                      <span>マスターパスフレーズ変更（MVK再ラップのみ・高速）</span>
                    </div>
                    {passMsg && <div className="text-brand dark:text-sky-300">{passMsg}</div>}
                    <input
                      type="password"
                      required
                      value={curPass}
                      onChange={(e) => setCurPass(e.target.value)}
                      placeholder="現在のパスフレーズ"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      placeholder="新しいパスフレーズ（8文字以上）"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold"
                    >
                      パスフレーズを更新する
                    </button>
                  </form>

                  {/* Argon2id KDF Customization (MVK re-wrap only, no bulk file re-encryption) */}
                  <form
                    onSubmit={handleUpdateArgon2}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-brand dark:text-sky-400" />
                      <span>Argon2id 鍵導出強度の変更（MVK再ラップのみ）</span>
                    </div>
                    {header && (
                      <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                        現在の設定: {Math.round(header.argon2Params.memoryKiB / 1024)} MiB (
                        {header.argon2Params.memoryKiB} KiB) · {header.argon2Params.iterations}
                        回反復 · 並列{header.argon2Params.parallelism}
                      </div>
                    )}
                    {argon2Msg && <div className="text-brand dark:text-sky-300">{argon2Msg}</div>}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ARGON2_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setArgon2PresetId(preset.id);
                            setArgon2MemKiB(preset.params.memoryKiB);
                            setArgon2Iter(preset.params.iterations);
                            setArgon2Par(preset.params.parallelism);
                          }}
                          className={`min-h-[44px] text-left p-2.5 rounded-lg border transition-colors ${
                            argon2PresetId === preset.id
                              ? 'border-brand bg-sky-50/70 dark:border-sky-400 dark:bg-sky-950/40'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="font-semibold">{preset.label}</div>
                          <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                            {Math.round(preset.params.memoryKiB / 1024)} MiB /{' '}
                            {preset.params.iterations}回反復
                          </div>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setArgon2PresetId('custom')}
                        className={`min-h-[44px] text-left p-2.5 rounded-lg border transition-colors ${
                          argon2PresetId === 'custom'
                            ? 'border-brand bg-sky-50/70 dark:border-sky-400 dark:bg-sky-950/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="font-semibold">カスタム設定</div>
                        <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                          32〜256 MiB / 3〜16回反復
                        </div>
                      </button>
                    </div>
                    {argon2PresetId === 'custom' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <label className="space-y-1">
                          <span className="block font-medium">メモリ (KiB)</span>
                          <input
                            type="number"
                            min={ARGON2_MEMORY_KIB_BOUNDS.min}
                            max={ARGON2_MEMORY_KIB_BOUNDS.max}
                            step={ARGON2_MEMORY_KIB_BOUNDS.uiStepKiB}
                            value={argon2MemKiB}
                            onChange={(e) => setArgon2MemKiB(Number(e.target.value))}
                            className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block font-medium">反復回数</span>
                          <input
                            type="number"
                            min={ARGON2_ITERATIONS_BOUNDS.min}
                            max={ARGON2_ITERATIONS_BOUNDS.max}
                            step={1}
                            value={argon2Iter}
                            onChange={(e) => setArgon2Iter(Number(e.target.value))}
                            className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block font-medium">並列度</span>
                          <input
                            type="number"
                            min={ARGON2_PARALLELISM_BOUNDS.min}
                            max={ARGON2_PARALLELISM_BOUNDS.max}
                            step={1}
                            value={argon2Par}
                            onChange={(e) => setArgon2Par(Number(e.target.value))}
                            className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                          />
                        </label>
                      </div>
                    )}
                    <input
                      type="password"
                      required
                      value={argon2Pass}
                      onChange={(e) => setArgon2Pass(e.target.value)}
                      placeholder="本人確認用：現在のマスターパスフレーズ"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="submit"
                      disabled={argon2Busy || !argon2Pass}
                      className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold disabled:opacity-50"
                    >
                      {argon2Busy ? 'MVK再ラップ実行中...' : 'Argon2id 強度を更新する'}
                    </button>
                  </form>
                </div>
              </details>

              {/* Cryptographic Shredding (shown in legacy tab only; in v1.5 lives in workspace-settings) */}
              {!activeView && activeCase && (
                <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/70 rounded-xl p-4 space-y-2.5 text-xs">
                  <div className="text-sm font-bold text-red-700 dark:text-red-400">
                    暗号学的シュレッディング（事案鍵の完全破棄）
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">
                    現在の事案（{activeCase.id}）の独立暗号鍵（Case
                    Key）を破棄し、関連データを復元不能化します（事案が2件以上ある場合のみ実行可）。
                  </p>
                  <button
                    type="button"
                    disabled={cases.length <= 1}
                    onClick={() =>
                      requestConfirmation({
                        title: `事案 ${activeCase.id} を暗号学的シュレッディングしますか？`,
                        description:
                          'この操作は取り消せません。対象事案の Case Key および暗号化バイナリが完全に消去され、復元できなくなります。',
                        confirmLabel: '完全消去（復元不可）を実行',
                        tone: 'danger',
                        onConfirm: async () => {
                          await cryptographicShredCase(activeCase.id);
                        },
                      })
                    }
                    className="min-h-[44px] px-4 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800 disabled:opacity-40"
                  >
                    現在の事案を暗号学的シュレッディング
                  </button>
                </div>
              )}

              {/* Local Vault Full Deletion & Zeroization (Always Enabled even with 1 case) */}
              <div className="bg-white dark:bg-slate-900 border border-red-300 dark:border-red-900 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="text-sm font-bold text-red-700 dark:text-red-400">
                  この端末の暗号化金庫を完全削除（初期化）
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  このブラウザ内の暗号化金庫（全事案・共通ライブラリ・原本バイナリ・鍵ヘッダー）をすべて削除し、RAM
                  上の鍵を即座にゼロ消去して初期状態へ戻します。事案が1件のみの場合でも実行できます。データが必要な場合は事前に「同期・バックアップ」タブから{' '}
                  <code className="font-mono">.shokoban-vault</code> を書き出してください。
                </p>
                <button
                  type="button"
                  onClick={() =>
                    requestConfirmation({
                      title: 'この端末の暗号化金庫を完全削除しますか？',
                      description:
                        'この操作は取り消せません。このブラウザ内の全事案・共通ライブラリ・原本バイナリ・鍵ヘッダーが完全に消去され、RAM上の暗号鍵も即時ゼロ消去されます（外部クラウドへ書き出したバックアップファイルは削除されません）。',
                      confirmLabel: '金庫を完全削除して初期化',
                      tone: 'danger',
                      onConfirm: async () => {
                        await deleteLocalVault();
                      },
                    })
                  }
                  className="min-h-[44px] px-4 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800"
                >
                  この端末の金庫を完全削除する
                </button>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* VIEW: WORKSPACE TRASH (All 10 Entity Kinds: Restore / Visual Inspection + Passphrase Permanent Delete) */}
      {showTrashSection && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold flex items-center gap-1.5">
                <Trash2 className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>
                  ゴミ箱（{trashItems.length}件 · 全11種別 復元／現物目視確認つき完全消去）
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                ゴミ箱へ移動されたノード・原本・連絡履歴はキャンバスから非表示になりますが、作業に支障がない限りそのまま安全に保管されます。完全消去は必ず現物を目視確認＋マスターパスフレーズ検証後にのみ実行されます（AIからは完全消去できません）。
              </p>
            </div>
          </div>
          {trashMsg && (
            <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
              {trashMsg}
            </div>
          )}
          {trashItems.length === 0 ? (
            <p className="text-slate-600 dark:text-slate-400 py-4">
              現在のワークスペースにゴミ箱へ移動された記録はありません。
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {trashItems.map((item) => (
                <div
                  key={`${item.entityKind}_${item.entityId}`}
                  className="py-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <HumanFirstEntityTitle
                      title={maskText(item.title)}
                      kindLabel={item.entityKind}
                      entityId={item.entityId}
                      displayMode="inline"
                      showSubtleId={true}
                    />
                    {item.deletedAtIso && (
                      <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                        ゴミ箱移動日時: {item.deletedAtIso.slice(0, 19).replace('T', ' ')}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleRestoreTrashItem(item)}
                      className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 復元
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPermDeleteTarget({
                          entityKind: item.entityKind,
                          entityId: item.entityId,
                        })
                      }
                      className="min-h-[44px] px-3 rounded-lg border border-red-300 dark:border-red-900 text-red-700 dark:text-red-300 font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" /> 内容を確認して完全消去
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* INDEPENDENT GLOBAL E-GOV LAW CACHE (U-10 / O-04 -> B-02) */}
      {showLawCacheSection && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <EgovCachedLawsPanel
            items={lawCacheViewItems}
            kindOptions={EGOV_CACHE_KIND_CATALOG}
            selectedKind={lawCacheKindFilter}
            searchQuery={lawCacheSearchQuery}
            isLoading={lawCacheLoading}
            statusMessage={lawCacheMsg}
            onSelectKind={setLawCacheKindFilter}
            onSearchQueryChange={setLawCacheSearchQuery}
            onInspectItem={(cacheKey) => {
              const target = lawCacheItems.find((item) => item.cacheKey === cacheKey);
              if (target) {
                setLawCacheMsg(
                  `キャッシュ詳細: ${target.lawTitle ?? target.queryLabel}（種別: ${target.kind} · 取得: ${target.cachedAtIso.slice(0, 16).replace('T', ' ')}）`,
                );
              }
            }}
            onPinToCaseAsLawNode={async (cacheKey) => {
              const target = lawCacheItems.find((item) => item.cacheKey === cacheKey);
              if (target?.lawId) {
                await handlePinLawIdFromCache(target.lawId);
              }
            }}
            onPinSearchHitAsLawNode={handlePinLawIdFromCache}
            onRefreshItem={async (cacheKey) => {
              const target = lawCacheItems.find((item) => item.cacheKey === cacheKey);
              if (!target?.lawId) {
                setLawCacheMsg('法令本文キャッシュのみ再取得に対応しています。');
                return;
              }
              const res = await fetchEgovLawDocument(target.lawId, { forceRefresh: true });
              setLawCacheMsg(
                res.ok
                  ? `「${res.value.document.lawTitle}」を最新のe-Gov応答で更新しました。`
                  : res.error.message,
              );
              await loadLawCache();
            }}
            onDeleteItem={async (cacheKey) => {
              const res = await deleteEgovCacheEntry(cacheKey);
              setLawCacheMsg(
                res.ok ? `キャッシュ（${cacheKey}）を削除しました。` : res.error.message,
              );
              await loadLawCache();
            }}
            onClearAllCache={() => {
              requestConfirmation({
                title: 'グローバルe-Gov法令キャッシュを全消去しますか？',
                description:
                  '金庫外に共有保存されたe-Gov法令キャッシュのみ消去します。金庫内へ保存済みの法令スナップショット（LAW-）は消えません。',
                confirmLabel: 'キャッシュ全消去',
                tone: 'danger',
                onConfirm: async () => {
                  const res = await clearEgovCache();
                  setLawCacheMsg(
                    res.ok
                      ? 'グローバルe-Gov法令キャッシュをすべて消去しました。'
                      : res.error.message,
                  );
                  await loadLawCache();
                },
              });
            }}
          />
        </section>
      )}

      <AiConsultantLogViewer
        open={aiLogViewerOpen}
        onClose={() => setAiLogViewerOpen(false)}
        onResumeSession={() => {
          onOpenAiConsultant?.();
        }}
      />
      <TrashPermanentDeleteModal
        open={permDeleteTarget !== null}
        entityKind={permDeleteTarget?.entityKind ?? null}
        entityId={permDeleteTarget?.entityId ?? null}
        onClose={() => setPermDeleteTarget(null)}
        onDeleted={(deletedId) => {
          setTrashMsg(`${deletedId} を現物確認およびパスフレーズ検証後に完全消去しました。`);
        }}
      />
      <WorkspaceDeepCopyModal
        open={deepCopyModalOpen}
        sourceCase={activeCase}
        existingCaseIds={cases.map((c) => c.id)}
        maskText={maskText}
        onClose={() => setDeepCopyModalOpen(false)}
        onConfirmDeepCopy={async (options) => {
          const res = await deepCopyCaseWorkspace(options);
          if (res.ok) {
            setCaseMetaMsg(
              `ワークスペース「${res.value.newTitle}」(${res.value.newCaseId}) を独立複製しました（ファイル ${res.value.copiedBlobCount} 件）。`,
            );
          }
          return res;
        }}
      />
    </div>
  );
};
