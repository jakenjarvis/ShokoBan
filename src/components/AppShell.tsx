import {
  AlertTriangle,
  Archive,
  Bell,
  BookOpen,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  Clock,
  Cloud,
  CloudCog,
  Compass,
  Copy,
  Eye,
  EyeOff,
  FileStack,
  FileText,
  FolderArchive,
  FolderKanban,
  GitBranch,
  HelpCircle,
  KeyRound,
  Lock,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Printer,
  Scale,
  Search,
  Settings,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import appCrestImg from '../assets/images/shokoban_app_icon_1796983560510.jpg';
import type { EntityKind } from '../domain/common/contracts';
import { vaultConfigPolicy } from '../domain/config/vaultConfigPolicy';
import type {
  BackgroundLockPolicy,
  ReauthTimeoutPreset,
} from '../domain/config/vaultConfigPolicy.contract';
import {
  type GlobalHeaderLeftMenuId,
  UNIFIED_SHELL_LAYOUT,
  type UnifiedShellViewId,
  type UnifiedSidebarScopeId,
  WORKSPACE_LAYER_Z_INDEX,
  type WorkspaceTabKey,
} from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { FontSizeScale } from '../domain/contracts';
import { CANONICAL_DISPUTE_TYPE_CATALOG } from '../domain/legal/disputeProcedureGuideEngine.contract';
import { pseudonymMappingEngine } from '../domain/privacy/pseudonymMappingEngine';
import { vaultSearchIndexEngine } from '../domain/search/vaultSearchIndexEngine';
import type {
  SearchableDocument,
  SearchFocusRoute,
} from '../domain/search/vaultSearchIndexEngine.contract';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useVault } from '../store/vaultStore';
import { AiConsultantPanel } from './AiConsultantPanel';
import { useModelessWindows } from './modeless/ModelessWindowContext';
import { PwaInstallControl } from './PwaInstallControl';
import {
  UiBadge,
  UiButton,
  UiDrawerPanel,
  UiEmptyState,
  UiGlobalMessageDock,
  type UiGlobalMessageDockMode,
  type UiGlobalMessageItem,
  UiIconButton,
  UiListRow,
  UiModalDialog,
  UiNoticeBanner,
  UiPopoverPanel,
  type UiSegmentedTabOption,
  UiSegmentedTabs,
  UiSheetTabBar,
  type UiSheetTabBarProps,
  UiSurfaceCard,
  UiTextField,
  UiToggle,
} from './primitives';
import { CreateWorkspaceModal } from './pure/CreateWorkspaceModal';
import type { CreateWorkspaceFormValues } from './pure/createWorkspaceModal.contract';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import { safeCopyToClipboard } from './ui/safeClipboard';
import { UNIFIED_SIDEBAR_CLASS } from './ui/unifiedShellStyles';
import { WorkspaceDeepCopyModal } from './WorkspaceDeepCopyModal';

export type WorkspaceTabId = WorkspaceTabKey;
export type { UnifiedShellViewId };

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'shokoban_sidebar_collapsed';
const DESKTOP_BREAKPOINT_PX = 1024;

const FONT_SIZE_OPTIONS: readonly UiSegmentedTabOption<FontSizeScale>[] = [
  { value: 'sm', label: '小 (14px)' },
  { value: 'md', label: '中 (16px)' },
  { value: 'lg', label: '大 (19px)' },
];

const VIEW_ICONS: Readonly<
  Record<UnifiedShellViewId, React.ComponentType<{ className?: string }>>
> = {
  graph: GitBranch,
  evidence: FileText,
  timeline: CalendarClock,
  payments: Wallet,
  'law-ai': Scale,
  output: Printer,
  'workspace-settings': Settings,
  'workspace-trash': Trash2,
  'cross-pseudonyms': EyeOff,
  'cross-actors': Users,
  'cross-laws': Scale,
  'cross-assets': FolderArchive,
  'cross-templates': FileStack,
  'global-ai': Sparkles,
  'global-sync': CloudCog,
  'global-vault': ShieldCheckIcon,
  'help-guide': BookOpen,
  'help-security': ShieldCheckIcon,
  'help-modes': Cloud,
  'help-faq': HelpCircle,
  overview: Compass,
  'guest-share': Share2,
};

function ShieldCheckIcon({ className }: { readonly className?: string }) {
  return <Lock className={className} />;
}

const SCOPE_ORDER: readonly UnifiedSidebarScopeId[] = [
  'workspace',
  'cross-scope',
  'global',
  'guide',
];

const ENTITY_KIND_LABELS: Readonly<Record<EntityKind, string>> = {
  evidence: '証跡原本',
  document: '作成文書',
  message: 'チャット',
  agreement: '契約・約定',
  transaction: '金銭取引',
  event: '時系列',
  context: '背景事情',
  claim: '主張・争点',
  actor: '人物・組織',
  law: '法令',
  deadline: '法的期限',
};

const MOBILE_QUICK_ACTIONS = [
  {
    kind: 'evidence-quick-ingest' as const,
    dedupeKey: 'mobile-quick-add-evidence',
    title: '原本証跡を追加',
    desc: '写真・PDF・領収書',
  },
  {
    kind: 'event-quick-record' as const,
    dedupeKey: 'mobile-quick-add-event',
    title: '出来事を記録',
    desc: '時系列・事実経過',
  },
  {
    kind: 'claim-editor' as const,
    dedupeKey: 'mobile-quick-add-claim',
    title: '主張・争点を追加',
    desc: '認否・根拠紐づけ',
  },
  {
    kind: 'actor-quick-register' as const,
    dedupeKey: 'mobile-quick-add-actor',
    title: '人物・法人を登録',
    desc: '関係者・口座メモ',
  },
  {
    kind: 'transaction-quick-record' as const,
    dedupeKey: 'mobile-quick-add-tx',
    title: '取引・入出金を記録',
    desc: '振込・未払・立替',
  },
  {
    kind: 'deadline-quick-record' as const,
    dedupeKey: 'mobile-quick-add-deadline',
    title: '法的期限を登録',
    desc: '時効・回答/提出期限',
  },
  {
    kind: 'doc-quick-create' as const,
    dedupeKey: 'mobile-quick-add-doc',
    title: '作成文書を新規作成',
    desc: 'メモ・陳述書・通知案',
  },
  {
    kind: 'chat-workbench' as const,
    dedupeKey: 'mobile-quick-add-chat',
    title: 'チャット履歴を取込',
    desc: 'LINE・メール差分抽出',
  },
] as const;

const REAUTH_PRESETS = vaultConfigPolicy.listReauthTimeoutPresets();
const AUTO_LOCK_PRESETS = vaultConfigPolicy.listAutoLockPresets();
const SECURITY_TIMER_ROLES = vaultConfigPolicy.describeSecurityTimerRoles();
const LOCK_MODE_DESCRIPTORS = vaultConfigPolicy.listLockModeDescriptors();

function readInitialSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function readIsDesktopViewport(): boolean {
  if (typeof window === 'undefined') return true;
  return window.innerWidth >= DESKTOP_BREAKPOINT_PX;
}

export interface AppShellProps {
  readonly activeView: UnifiedShellViewId;
  readonly onSelectView: (view: UnifiedShellViewId) => void;
  readonly onFocusSearchRoute?: (route: SearchFocusRoute) => void;
  readonly selectedNodeId?: string | null;
  readonly pendingExternalPrompt?: { readonly seq: number; readonly text: string } | null;
  readonly openAiConsultantToken?: number;
  readonly onSendToAiConsultant?: (text: string) => void;
  readonly onOpenAiConsultant?: () => void;
  readonly sheetTabBarProps?: Omit<UiSheetTabBarProps, 'testId'>;
  readonly globalMessages?: readonly UiGlobalMessageItem[];
  readonly messageDockMode?: UiGlobalMessageDockMode;
  readonly onChangeMessageDockMode?: (nextMode: UiGlobalMessageDockMode) => void;
  readonly onDismissGlobalMessage?: (messageId: string) => void;
  readonly onDismissAllGlobalMessages?: () => void;
  readonly onSidebarInsetChange?: (insetPx: number) => void;
  readonly children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeView,
  onSelectView,
  onFocusSearchRoute,
  selectedNodeId = null,
  pendingExternalPrompt = null,
  openAiConsultantToken = 0,
  onSendToAiConsultant,
  onOpenAiConsultant,
  sheetTabBarProps,
  globalMessages = [],
  messageDockMode,
  onChangeMessageDockMode,
  onDismissGlobalMessage,
  onDismissAllGlobalMessages,
  onSidebarInsetChange,
  children,
}) => {
  const { policy: flowPolicy, openWindow, setMaximizedRightInsetPx } = useModelessWindows();
  const sidebarItems = useMemo(() => flowPolicy.listUnifiedSidebarItems(), [flowPolicy]);
  const headerLeftMenus = useMemo(() => flowPolicy.listGlobalHeaderLeftMenus(), [flowPolicy]);
  const mobileBottomTabs = useMemo(() => flowPolicy.listMobileBottomTabs(), [flowPolicy]);

  const {
    isUnlocked,
    header,
    cases,
    activeCase,
    globalData,
    livePseudonymMode,
    setLivePseudonymMode,
    residualPiiWarnings,
    maskText,
    tasks,
    noticeBanner,
    clearNoticeBanner,
    recoveryKeyJustCreated,
    clearRecoveryKeyBanner,
    confirmDialog,
    closeConfirmDialog,
    selectCase,
    createCase,
    updateCaseMeta,
    deepCopyCaseWorkspace,
    lockVaultNow,
    isPrivacyCoverActive,
    activatePrivacyCover,
    dismissPrivacyCover,
    evaluateProtectedActionReauth,
    requestRealNameDisplay,
    updateGlobalSettings,
    cloudSyncStatus,
    providerQuotas,
    flushOfflineSyncQueue,
    syncConflicts,
    resolveSyncConflict,
    listCaseTrashItems,
    backgroundLockPolicy,
    updateBackgroundLockPolicy,
    reauthTimeoutPreset,
    changeReauthTimeoutPreset,
  } = useVault();

  const isOnline = useOnlineStatus();
  const pendingOfflineCount = cloudSyncStatus.pendingOfflineQueueCount ?? 0;
  const primaryLiveQuota = useMemo(
    () =>
      providerQuotas.find(
        (q) =>
          q.provider !== 'indexeddb' &&
          q.enabled &&
          q.measurementSource !== 'unavailable' &&
          q.remainingBytes > 0,
      ) ?? null,
    [providerQuotas],
  );

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialSidebarCollapsed);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(readIsDesktopViewport);
  const [internalDockMode, setInternalDockMode] = useState<UiGlobalMessageDockMode>('expanded');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileQuickDrawerOpen, setMobileQuickDrawerOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [openHeaderMenuId, setOpenHeaderMenuId] = useState<GlobalHeaderLeftMenuId | null>(null);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);

  const [realNamePassphrase, setRealNamePassphrase] = useState('');
  const [realNameBusy, setRealNameBusy] = useState(false);
  const [realNameError, setRealNameError] = useState<string | null>(null);
  const [coverPassphrase, setCoverPassphrase] = useState('');
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [reauthBusy, setReauthBusy] = useState(false);
  const [autoLockBusy, setAutoLockBusy] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [aiConsultantOpen, setAiConsultantOpen] = useState(false);
  const [newCaseOpen, setNewCaseOpen] = useState(false);
  const [newCaseSubmitting, setNewCaseSubmitting] = useState(false);
  const [newCaseError, setNewCaseError] = useState<string | null>(null);
  const [deepCopyOpen, setDeepCopyOpen] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [recoveryCopyError, setRecoveryCopyError] = useState<string | null>(null);
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);
  const [recoveryModalOpen, setRecoveryModalOpen] = useState(false);
  const [taskDetailsOpen, setTaskDetailsOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [conflictSheetOpen, setConflictSheetOpen] = useState(false);
  const [conflictBusyId, setConflictBusyId] = useState<string | null>(null);
  const themeTransitionTimerRef = useRef<number | null>(null);

  const effectiveDockMode = messageDockMode ?? internalDockMode;
  const handleChangeDockMode = useCallback(
    (nextMode: UiGlobalMessageDockMode) => {
      if (onChangeMessageDockMode) {
        onChangeMessageDockMode(nextMode);
      } else {
        setInternalDockMode(nextMode);
      }
    },
    [onChangeMessageDockMode],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setIsDesktopViewport(window.innerWidth >= DESKTOP_BREAKPOINT_PX);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const effectiveSidebarInsetPx = useMemo(() => {
    if (!isDesktopViewport) return 0;
    return sidebarCollapsed
      ? UNIFIED_SHELL_LAYOUT.sidebarCollapsedWidthPx
      : UNIFIED_SHELL_LAYOUT.sidebarExpandedWidthPx;
  }, [isDesktopViewport, sidebarCollapsed]);

  useEffect(() => {
    onSidebarInsetChange?.(effectiveSidebarInsetPx);
  }, [effectiveSidebarInsetPx, onSidebarInsetChange]);

  useEffect(() => {
    setMaximizedRightInsetPx(isUnlocked && aiConsultantOpen ? 420 : 0);
  }, [isUnlocked, aiConsultantOpen, setMaximizedRightInsetPx]);

  useEffect(() => {
    if (isUnlocked && openAiConsultantToken > 0) {
      setAiConsultantOpen(true);
    }
  }, [isUnlocked, openAiConsultantToken]);

  useEffect(() => {
    if (isUnlocked && pendingExternalPrompt && pendingExternalPrompt.seq > 0) {
      setAiConsultantOpen(true);
    }
  }, [isUnlocked, pendingExternalPrompt]);

  useEffect(() => {
    if (recoveryKeyJustCreated) {
      setRecoveryModalOpen(true);
    } else {
      setRecoveryModalOpen(false);
    }
  }, [recoveryKeyJustCreated]);

  useEffect(() => {
    return () => {
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current);
      }
    };
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      let storageSkipped = false;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
      } catch {
        storageSkipped = true;
      }
      void storageSkipped;
      return next;
    });
  };

  const unresolvedConflicts = useMemo(
    () => syncConflicts.filter((c) => !c.resolved),
    [syncConflicts],
  );

  const totalTrashCount = useMemo(() => {
    if (!isUnlocked || !activeCase) return 0;
    const baseCount = listCaseTrashItems().length;
    const deletedMsgCount = activeCase.messages.filter((m) => m.softDeleted === true).length;
    return baseCount + deletedMsgCount;
  }, [isUnlocked, activeCase, listCaseTrashItems]);

  const activeCaseDisplayTitle = useMemo(() => {
    if (!activeCase) return null;
    return livePseudonymMode ? `事案 [${activeCase.id}]` : activeCase.title;
  }, [activeCase, livePseudonymMode]);

  const currentNavItem = useMemo(
    () => sidebarItems.find((item) => item.viewId === activeView) ?? sidebarItems[0],
    [sidebarItems, activeView],
  );

  const siblingNavItems = useMemo(
    () => sidebarItems.filter((item) => item.scope === currentNavItem?.scope),
    [sidebarItems, currentNavItem],
  );

  const currentReauthDescriptor = useMemo(
    () => REAUTH_PRESETS.find((p) => p.preset === reauthTimeoutPreset) ?? REAUTH_PRESETS[0],
    [reauthTimeoutPreset],
  );

  const modeQuietLabel = useMemo(() => {
    switch (header?.operationMode) {
      case 'byo-cloud':
        return 'Mode B · BYOクラウド連携';
      case 'byo-firebase':
        return 'Mode C-1 · BYO Firebase同期';
      case 'owner-firebase':
        return 'Mode C-2 · オーナーFirebase同期';
      default:
        return 'Mode A · ローカル完結中';
    }
  }, [header?.operationMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isUnlocked && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setDisplayMenuOpen(false);
        setWorkspaceMenuOpen(false);
        setOpenHeaderMenuId(null);
        setRealNamePassphrase('');
        setRealNameError(null);
        setNewCaseOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isUnlocked]);

  const combinedMessages = useMemo<readonly UiGlobalMessageItem[]>(() => {
    const list: UiGlobalMessageItem[] = [];

    if (tasks.length > 0) {
      const top = tasks[0];
      const countText = top.totalCount ? `${top.currentCount ?? 0}/${top.totalCount} · ` : '';
      const extra = tasks.length > 1 ? `（他 ${tasks.length - 1} 件）` : '';
      list.push({
        id: 'shell-tasks',
        tone: top.status === 'error' ? 'error' : 'info',
        text: `${maskText(top.displayLabel)}${extra}（${countText}${top.percent}%）`,
        actionLabel: '詳細',
        onAction: () => setTaskDetailsOpen(true),
        dismissible: false,
      });
    }

    if (isUnlocked && unresolvedConflicts.length > 0) {
      list.push({
        id: 'shell-sync-conflicts',
        tone: 'error',
        text: `同期競合を検知（${unresolvedConflicts.length}件・非破壊保全済）：自動上書きは行わず双方を保持しています。採用する版を選択してください。`,
        actionLabel: '競合を確認・回復',
        onAction: () => setConflictSheetOpen(true),
        dismissible: false,
      });
    }

    if (isUnlocked && livePseudonymMode && residualPiiWarnings.length > 0) {
      const kinds = Array.from(new Set(residualPiiWarnings.map((w) => w.kind))).join(', ');
      list.push({
        id: 'shell-residual-pii',
        tone: 'warn',
        text: `残存PII警告：仮名辞書未登録の個人情報パターンを ${residualPiiWarnings.length} 件検出しました（種別：${kinds}）。`,
        actionLabel: '仮名ルール横断管理へ追加',
        onAction: () => onSelectView('cross-pseudonyms'),
        dismissible: false,
      });
    }

    if (!isOnline) {
      list.push({
        id: 'shell-offline',
        tone: 'warn',
        text:
          pendingOfflineCount > 0
            ? `オフライン動作中です。ローカル暗号化金庫への記録・編集は継続できます（未送信キュー ${pendingOfflineCount} 件・回線復旧時に自動再送）。`
            : 'オフライン動作中です。ローカル暗号化金庫への記録・編集はそのまま継続できます。',
        dismissible: false,
      });
    }

    if (isUnlocked && isOnline && pendingOfflineCount > 0) {
      list.push({
        id: 'shell-offline-queue',
        tone: 'info',
        text: `未送信の暗号化同期キューが ${pendingOfflineCount} 件残っています。`,
        actionLabel: '今すぐ再送',
        onAction: () => {
          void flushOfflineSyncQueue();
        },
        dismissible: false,
      });
    }

    if (recoveryKeyJustCreated) {
      list.push({
        id: 'shell-recovery-key',
        tone: 'warn',
        text: '24語リカバリーキー（256-bit）を必ず紙またはオフライン媒体へ控えてください（閉じると再表示できません）。',
        actionLabel: '24語を確認・控え',
        onAction: () => setRecoveryModalOpen(true),
        dismissible: false,
      });
    }

    if (noticeBanner) {
      list.push({
        id: 'shell-notice-banner',
        tone:
          noticeBanner.tone === 'error' ? 'error' : noticeBanner.tone === 'warn' ? 'warn' : 'info',
        text: maskText(noticeBanner.message),
        dismissible: true,
      });
    }

    for (const msg of globalMessages) {
      list.push({
        ...msg,
        text: maskText(msg.text),
      });
    }

    return list;
  }, [
    tasks,
    isUnlocked,
    unresolvedConflicts.length,
    livePseudonymMode,
    residualPiiWarnings,
    isOnline,
    pendingOfflineCount,
    recoveryKeyJustCreated,
    noticeBanner,
    globalMessages,
    maskText,
    onSelectView,
    flushOfflineSyncQueue,
  ]);

  const messageDockOffsetClass =
    effectiveDockMode === 'hidden' || combinedMessages.length === 0
      ? ''
      : effectiveDockMode === 'collapsed'
        ? 'pt-[52px]'
        : combinedMessages.length === 1
          ? 'pt-[124px] md:pt-[72px]'
          : 'pt-[128px] md:pt-[112px]';

  const handleDismissMessage = useCallback(
    (messageId: string) => {
      if (messageId === 'shell-notice-banner') {
        clearNoticeBanner();
        return;
      }
      onDismissGlobalMessage?.(messageId);
    },
    [clearNoticeBanner, onDismissGlobalMessage],
  );

  const handleDismissAllMessages = useCallback(() => {
    if (noticeBanner) {
      clearNoticeBanner();
    }
    onDismissAllGlobalMessages?.();
  }, [noticeBanner, clearNoticeBanner, onDismissAllGlobalMessages]);

  // Cross-entity global search index (all 11 entity kinds, masked under Live Pseudonym Mode)
  const searchIndex = useMemo(() => {
    if (!isUnlocked || !activeCase) return null;
    const docs: SearchableDocument[] = [];
    const caseId = activeCase.id;
    const actorOverrides = activeCase.actorOverrides ?? {};

    for (const e of activeCase.evidences) {
      docs.push({
        id: e.id,
        entityKind: 'evidence',
        caseId,
        title: maskText(e.title),
        bodyText: maskText(e.ocrText),
        tags: [e.category, ...(e.groupKey ? [e.groupKey] : [])],
        softDeleted: Boolean(e.softDeleted),
      });
    }
    for (const d of activeCase.documents) {
      docs.push({
        id: d.id,
        entityKind: 'document',
        caseId,
        title: maskText(d.title),
        bodyText: maskText(d.content),
        tags: [d.docKind],
        softDeleted: Boolean(d.softDeleted),
      });
    }
    for (const m of activeCase.messages) {
      const maskedBody = maskText(m.body);
      docs.push({
        id: m.id,
        entityKind: 'message',
        caseId,
        title: maskedBody.slice(0, 60) || m.id,
        bodyText: maskedBody,
        tags: [m.platform, maskText(m.senderRaw)],
        softDeleted: Boolean(m.softDeleted),
      });
    }
    for (const agr of activeCase.agreements) {
      docs.push({
        id: agr.id,
        entityKind: 'agreement',
        caseId,
        title: maskText(agr.title),
        bodyText: maskText(
          [
            agr.scheduleType,
            String(agr.amountYen),
            agr.startDateYmd,
            agr.basisEvidenceId ?? '',
            agr.terminationClauseRef ?? '',
          ]
            .filter(Boolean)
            .join(' '),
        ),
        tags: [agr.scheduleType ?? 'installment'],
        softDeleted: Boolean(agr.softDeleted),
      });
    }
    for (const tx of activeCase.transactions) {
      const memo = maskText(tx.memo ?? '');
      docs.push({
        id: tx.id,
        entityKind: 'transaction',
        caseId,
        title: `${tx.amountYen.toLocaleString('ja-JP')}円 · ${memo || tx.kind}`,
        bodyText: `${tx.amountYen} ${tx.dueDateYmd ?? ''} ${tx.actualDateYmd ?? ''} ${memo} ${tx.evidenceRef ?? ''}`,
        tags: [tx.kind],
        softDeleted: Boolean(tx.softDeleted),
      });
    }
    for (const ev of activeCase.timelineEvents) {
      docs.push({
        id: ev.id,
        entityKind: 'event',
        caseId,
        title: maskText(ev.title),
        bodyText: `${ev.occurredAt ?? ''} ${maskText(ev.description)}`,
        tags: ev.linkedRefs,
        softDeleted: Boolean(ev.softDeleted),
      });
    }
    for (const ctx of activeCase.contexts ?? []) {
      docs.push({
        id: ctx.id,
        entityKind: 'context',
        caseId,
        title: maskText(ctx.title),
        bodyText: `${maskText(ctx.description)} ${maskText(ctx.periodNote ?? '')}`.trim(),
        tags: [ctx.category, ...(ctx.evidenceIds ?? []), ...(ctx.involvedActorIds ?? [])],
        softDeleted: Boolean(ctx.softDeleted),
      });
    }
    for (const clm of activeCase.claims ?? []) {
      docs.push({
        id: clm.claimId,
        entityKind: 'claim',
        caseId,
        title: maskText(clm.title),
        bodyText: `${maskText(clm.statement)} ${maskText(clm.rebuttalNote ?? '')}`,
        tags: [clm.side, clm.admissionStatus, ...clm.linkedRefs],
        softDeleted: Boolean(clm.softDeleted),
      });
    }
    for (const a of [...globalData.actors, ...activeCase.actors]) {
      const ov = actorOverrides[a.id];
      const resolved = pseudonymMappingEngine.resolveActorCaseOverride({
        actorId: a.id,
        realName: a.realName,
        globalAliasName: a.aliasName,
        globalRoleLabel: a.roleLabel,
        caseAliasNameOverride: ov?.aliasNameOverride,
        caseRoleLabelOverride: ov?.roleLabelOverride,
      });
      const effectiveAlias = resolved.ok ? resolved.value.effectiveAliasName : a.aliasName;
      const effectiveRole = resolved.ok ? resolved.value.effectiveRoleLabel : a.roleLabel;
      const displayTitle = livePseudonymMode ? effectiveAlias : `${a.realName} (${effectiveAlias})`;
      docs.push({
        id: a.id,
        entityKind: 'actor',
        caseId,
        title: displayTitle,
        bodyText: maskText(effectiveRole),
        tags: [a.scope, a.kind],
        softDeleted: Boolean(a.softDeleted),
      });
    }
    for (const l of [...globalData.lawBookmarks, ...activeCase.lawRefs]) {
      docs.push({
        id: l.snapshot.lawRefId,
        entityKind: 'law',
        caseId,
        title: `${l.snapshot.lawTitle} ${l.snapshot.articleNum}`,
        bodyText: `${l.snapshot.lawNum} ${l.snapshot.articleCaption} ${l.snapshot.paragraphs.join(' ')}`,
        tags: [l.snapshot.lawId],
        softDeleted: Boolean(l.softDeleted),
      });
    }
    for (const ddl of activeCase.deadlines) {
      docs.push({
        id: ddl.id,
        entityKind: 'deadline',
        caseId,
        title: maskText(ddl.title),
        bodyText: `${ddl.dueDateYmd} ${ddl.lawRef ?? ''} ${ddl.originEventId ?? ''}`,
        tags: [ddl.category],
        softDeleted: Boolean(ddl.softDeleted),
      });
    }

    const built = vaultSearchIndexEngine.buildSearchIndex(
      caseId,
      livePseudonymMode ? 'pseudonym' : 'real-name',
      docs,
    );
    return built.ok ? built.value : null;
  }, [
    isUnlocked,
    activeCase,
    globalData.actors,
    globalData.lawBookmarks,
    livePseudonymMode,
    maskText,
  ]);

  const searchResults = useMemo(() => {
    if (!searchIndex || !searchQuery.trim()) return [];
    const res = vaultSearchIndexEngine.querySearchIndex(searchIndex, {
      query: searchQuery,
      includeSoftDeleted: false,
      limit: 24,
    });
    return res.ok ? res.value : [];
  }, [searchIndex, searchQuery]);

  const handleCreateCaseSubmit = async (values: CreateWorkspaceFormValues) => {
    setNewCaseError(null);
    setNewCaseSubmitting(true);
    try {
      const res = await createCase(values.title, values.disputeType);
      if (!res.ok) {
        setNewCaseError(res.error.message);
        return;
      }
      if (values.summary.trim().length > 0) {
        await updateCaseMeta({ summary: values.summary.trim() });
      }
      setNewCaseOpen(false);
      onSelectView('graph');
    } finally {
      setNewCaseSubmitting(false);
    }
  };

  const handleSelectReauthPreset = async (nextPreset: ReauthTimeoutPreset) => {
    setReauthBusy(true);
    try {
      const res = await changeReauthTimeoutPreset(nextPreset);
      if (res.ok) {
        setOpenHeaderMenuId(null);
      }
    } finally {
      setReauthBusy(false);
    }
  };

  const revealRealNameNeedsPassphrase = evaluateProtectedActionReauth('reveal-real-names');
  const handleRevealRealNames = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setRealNameError(null);
    setRealNameBusy(true);
    try {
      const res = await requestRealNameDisplay(
        revealRealNameNeedsPassphrase ? realNamePassphrase : undefined,
      );
      if (!res.ok) {
        setRealNameError(res.error.message);
        return;
      }
      setRealNamePassphrase('');
      setOpenHeaderMenuId(null);
    } finally {
      setRealNameBusy(false);
    }
  };

  const dismissCoverNeedsPassphrase = evaluateProtectedActionReauth('dismiss-privacy-cover');
  const handleDismissPrivacyCover = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setCoverError(null);
    setCoverBusy(true);
    try {
      const res = await dismissPrivacyCover(
        dismissCoverNeedsPassphrase ? coverPassphrase : undefined,
      );
      if (!res.ok) {
        setCoverError(res.error.message);
        return;
      }
      setCoverPassphrase('');
    } finally {
      setCoverBusy(false);
    }
  };

  const setFontSize = (size: FontSizeScale) => {
    void updateGlobalSettings({ fontSize: size });
  };

  const handleSelectAutoLockMinutes = async (minutes: number) => {
    setAutoLockBusy(true);
    try {
      await updateGlobalSettings({ autoLockMinutes: minutes });
    } finally {
      setAutoLockBusy(false);
    }
  };

  const handleSelectBackgroundLockPolicy = async (policy: BackgroundLockPolicy) => {
    setAutoLockBusy(true);
    try {
      await updateBackgroundLockPolicy(policy);
    } finally {
      setAutoLockBusy(false);
    }
  };

  const toggleDarkMode = () => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timing = vaultConfigPolicy.resolveThemeTransitionTiming(prefersReducedMotion);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.add('theme-transitioning');
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current);
      }
      themeTransitionTimerRef.current = window.setTimeout(() => {
        document.documentElement.classList.remove('theme-transitioning');
        themeTransitionTimerRef.current = null;
      }, timing.cleanupMs);
    }
    void updateGlobalSettings({ darkMode: !globalData.darkMode });
  };

  const isFullBleedCanvas = isUnlocked && activeView === 'graph';
  const isFullWidthEmbed =
    activeView === 'overview' ||
    activeView === 'help-guide' ||
    activeView === 'help-security' ||
    activeView === 'help-modes' ||
    activeView === 'help-faq' ||
    activeView === 'guest-share' ||
    !isUnlocked;

  const groupedSidebarItems = useMemo(() => {
    return SCOPE_ORDER.map((scope) => {
      const items = sidebarItems.filter((item) => item.scope === scope);
      return {
        scope,
        scopeLabel: items[0]?.scopeLabel ?? scope,
        items,
      };
    }).filter((group) => group.items.length > 0);
  }, [sidebarItems]);

  const handleNavClick = (viewId: UnifiedShellViewId) => {
    onSelectView(viewId);
    setMobileDrawerOpen(false);
    setWorkspaceMenuOpen(false);
    setOpenHeaderMenuId(null);
  };

  const handleHeaderMenuOpenChange = (menuId: GlobalHeaderLeftMenuId, nextOpen: boolean) => {
    setDisplayMenuOpen(false);
    setWorkspaceMenuOpen(false);
    setRealNameError(null);
    setRealNamePassphrase('');
    setOpenHeaderMenuId(nextOpen ? menuId : null);
  };

  const renderSidebarInner = (collapsed: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full min-h-0">
      <div className="h-[52px] shrink-0 px-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-1">
        <UiButton
          variant="ghost"
          size="sm"
          onClick={() => handleNavClick(isUnlocked ? 'graph' : 'overview')}
          title="証拠番"
          ariaLabel={collapsed ? '証拠番トップへ戻る' : undefined}
          className={`flex-1 min-w-0 px-1.5 ${collapsed ? 'justify-center' : 'justify-start'}`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <img
              src={appCrestImg}
              alt=""
              aria-hidden="true"
              className="w-7 h-7 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            {!collapsed && (
              <span className="min-w-0 text-left">
                <span className="block text-sm font-bold tracking-tight text-brand dark:text-sky-300 truncate">
                  証拠番
                </span>
                <span
                  aria-hidden="true"
                  className="block text-[10px] font-normal text-slate-500 dark:text-slate-400 truncate"
                >
                  ゼロ知識E2EE 証拠整理
                </span>
              </span>
            )}
          </span>
        </UiButton>
        {!isMobileDrawer && (
          <UiIconButton
            variant="ghost"
            size="sm"
            ariaLabel={collapsed ? 'サイドバーを展開' : 'サイドバーを折りたたむ'}
            title={collapsed ? 'サイドバーを展開' : 'サイドバーを折りたたむ'}
            onClick={toggleSidebarCollapsed}
            icon={
              collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )
            }
          />
        )}
      </div>

      {/* Prominent Workspace Switcher Block */}
      <div className="px-2.5 py-2.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
        {isUnlocked ? (
          <div className="space-y-1.5">
            {collapsed ? (
              <UiIconButton
                variant="secondary"
                size="md"
                ariaLabel="ワークスペースを切り替え・管理"
                title={activeCaseDisplayTitle ?? 'ワークスペース選択'}
                icon={<FolderKanban className="w-4 h-4" />}
                onClick={() => {
                  setOpenHeaderMenuId(null);
                  setDisplayMenuOpen(false);
                  toggleSidebarCollapsed();
                  setWorkspaceMenuOpen(true);
                }}
                className="w-full"
              />
            ) : (
              <div className="w-full min-w-0 [&>*:first-child]:flex [&>*:first-child]:w-full">
                <UiPopoverPanel
                  open={workspaceMenuOpen}
                  onOpenChange={(next) => {
                    setOpenHeaderMenuId(null);
                    setDisplayMenuOpen(false);
                    setWorkspaceMenuOpen(next);
                  }}
                  placement="bottom-start"
                  layer="foreground"
                  panelTitle={`ワークスペース切替（${cases.length}件）`}
                  panelWidthClassName="w-64"
                  trigger={
                    <UiButton
                      variant="secondary"
                      size="md"
                      fullWidth
                      ariaExpanded={workspaceMenuOpen}
                      title={activeCaseDisplayTitle ?? 'ワークスペース選択'}
                      onClick={() => {
                        setOpenHeaderMenuId(null);
                        setDisplayMenuOpen(false);
                        setWorkspaceMenuOpen((prev) => !prev);
                      }}
                      trailingIcon={
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                            workspaceMenuOpen ? 'rotate-180' : ''
                          }`}
                        />
                      }
                      className="min-w-0 max-w-full justify-between overflow-hidden text-left"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          <FolderKanban className="w-3 h-3 text-brand dark:text-sky-400 shrink-0" />
                          <span className="truncate">ワークスペース（{cases.length}件）</span>
                        </span>
                        <span className="block text-xs font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                          {activeCaseDisplayTitle ?? '未選択'}
                        </span>
                      </span>
                    </UiButton>
                  }
                >
                  <div className="space-y-2">
                    <div className="max-h-56 overflow-y-auto overscroll-contain space-y-1">
                      {cases.map((c) => {
                        const selected = c.id === activeCase?.id;
                        const label = livePseudonymMode ? `事案 [${c.id}]` : c.title;
                        return (
                          <UiListRow
                            key={c.id}
                            interactive
                            selected={selected}
                            onClick={() => {
                              selectCase(c.id);
                              setWorkspaceMenuOpen(false);
                            }}
                            contentSlot={
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {label}
                                </div>
                              </div>
                            }
                            trailingSlot={
                              selected ? (
                                <Check className="w-3.5 h-3.5 text-brand dark:text-sky-300" />
                              ) : undefined
                            }
                          />
                        );
                      })}
                    </div>
                    <div className="border-t border-slate-200 dark:border-slate-800 pt-2 space-y-1.5">
                      <UiButton
                        variant="primary"
                        size="sm"
                        fullWidth
                        leadingIcon={<Plus className="w-3.5 h-3.5" />}
                        onClick={() => {
                          setWorkspaceMenuOpen(false);
                          setNewCaseOpen(true);
                        }}
                      >
                        新規ワークスペースを作成
                      </UiButton>
                      <span data-workspace-deepcopy-trigger="sidebar" className="block">
                        <UiButton
                          variant="secondary"
                          size="sm"
                          fullWidth
                          disabled={!activeCase}
                          leadingIcon={<Copy className="w-3.5 h-3.5" />}
                          onClick={() => {
                            setWorkspaceMenuOpen(false);
                            setMobileDrawerOpen(false);
                            setDeepCopyOpen(true);
                          }}
                        >
                          このワークスペースを完全コピー…
                        </UiButton>
                      </span>
                      <UiButton
                        variant="ghost"
                        size="sm"
                        fullWidth
                        leadingIcon={<Settings className="w-3.5 h-3.5" />}
                        onClick={() => handleNavClick('workspace-settings')}
                      >
                        現在のワークスペース設定を開く
                      </UiButton>
                    </div>
                  </div>
                </UiPopoverPanel>
              </div>
            )}

            {!collapsed && (
              <div className="grid grid-cols-2 gap-1.5">
                <UiButton
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Plus className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setWorkspaceMenuOpen(false);
                    setNewCaseOpen(true);
                  }}
                >
                  新規作成
                </UiButton>
                <UiButton
                  variant="secondary"
                  size="sm"
                  leadingIcon={<Settings className="w-3.5 h-3.5" />}
                  onClick={() => handleNavClick('workspace-settings')}
                >
                  事案設定
                </UiButton>
              </div>
            )}
          </div>
        ) : (
          <UiButton
            variant="accent"
            size="sm"
            fullWidth
            leadingIcon={<Lock className="w-4 h-4" />}
            title="金庫を解錠または新規作成"
            onClick={() => handleNavClick('graph')}
          >
            {!collapsed ? '金庫ロック中 · 解錠 / 作成' : ''}
          </UiButton>
        )}
      </div>

      {/* 4-Scope Flat Navigation Tree */}
      <nav
        aria-label="統合サイドバーナビゲーション"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1"
      >
        {groupedSidebarItems.map((group, groupIndex) => (
          <div key={group.scope} className="mb-1">
            {collapsed ? (
              groupIndex > 0 ? (
                <div className="my-2 mx-2.5 border-t border-slate-200 dark:border-slate-800" />
              ) : null
            ) : (
              <div className={UNIFIED_SIDEBAR_CLASS.sectionHeading}>{group.scopeLabel}</div>
            )}
            <div className="space-y-0.5 px-1.5">
              {group.items.map((item) => {
                const Icon = VIEW_ICONS[item.viewId] ?? Archive;
                const active = activeView === item.viewId;
                const lockedHint = !isUnlocked && item.requiresUnlockedVault;
                return collapsed ? (
                  <UiIconButton
                    key={item.viewId}
                    variant={active ? 'accent' : 'ghost'}
                    size="sm"
                    active={active}
                    ariaLabel={`${item.scopeLabel} / ${item.label}`}
                    title={`${item.scopeLabel} / ${item.label} — ${item.description}`}
                    onClick={() => handleNavClick(item.viewId)}
                    icon={<Icon className="w-4 h-4" />}
                    className="w-full"
                  />
                ) : (
                  <UiButton
                    key={item.viewId}
                    variant={active ? 'accent' : 'ghost'}
                    size="sm"
                    active={active}
                    fullWidth
                    title={item.description}
                    leadingIcon={<Icon className="w-4 h-4 shrink-0" />}
                    trailingIcon={
                      item.viewId === 'workspace-trash' && isUnlocked && totalTrashCount > 0 ? (
                        <UiBadge tone="neutral" label={String(totalTrashCount)} />
                      ) : lockedHint ? (
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                      ) : undefined
                    }
                    onClick={() => handleNavClick(item.viewId)}
                    className="justify-between text-left"
                  >
                    <span className="truncate flex-1">{item.label}</span>
                  </UiButton>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div className="h-dvh w-full overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* ==================================================================== */}
      {/* FOREGROUND TOP LAYER (z=40): Global Navigation Header                */}
      {/* ==================================================================== */}
      <header
        style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav }}
        className="h-[52px] shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-2 sm:px-3 flex items-center justify-between gap-1 sm:gap-2 relative"
      >
        {/* ZONE 1 (LEFT): Mobile Menu + 6 Explanatory Popover Menus */}
        <div data-header-zone="left" className="flex items-center gap-1 min-w-0 shrink-0 lg:shrink">
          <UiIconButton
            variant="ghost"
            size="md"
            ariaLabel="ナビゲーションメニューを開く"
            ariaExpanded={mobileDrawerOpen}
            onClick={() => setMobileDrawerOpen(true)}
            icon={<Menu className="w-5 h-5" />}
            className="lg:hidden"
          />

          {isUnlocked &&
            headerLeftMenus.map((spec) => {
              const isOpen = openHeaderMenuId === spec.id;

              const triggerNode = (() => {
                if (spec.id === 'lock') {
                  return (
                    <UiIconButton
                      variant={isOpen ? 'accent' : 'secondary'}
                      size="sm"
                      active={isOpen}
                      ariaLabel={spec.ariaLabel}
                      ariaExpanded={isOpen}
                      title={`${spec.title} — ${spec.description}`}
                      onClick={() => handleHeaderMenuOpenChange('lock', !isOpen)}
                      icon={<Lock className="w-4 h-4" />}
                    />
                  );
                }
                if (spec.id === 'name-display') {
                  return (
                    <UiIconButton
                      variant={livePseudonymMode || isOpen ? 'accent' : 'secondary'}
                      size="sm"
                      active={livePseudonymMode || isOpen}
                      ariaLabel={spec.ariaLabel}
                      ariaExpanded={isOpen}
                      title={`${spec.title}（現在：${livePseudonymMode ? 'ライブ仮名 ON' : '実名表示中'}）`}
                      onClick={() => handleHeaderMenuOpenChange('name-display', !isOpen)}
                      icon={
                        livePseudonymMode ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )
                      }
                    />
                  );
                }
                if (spec.id === 'reauth') {
                  return (
                    <UiIconButton
                      variant={
                        isOpen || reauthTimeoutPreset === 'until-lock' ? 'accent' : 'secondary'
                      }
                      size="sm"
                      active={isOpen}
                      ariaLabel={spec.ariaLabel}
                      ariaExpanded={isOpen}
                      title={`${spec.title}（現在：${currentReauthDescriptor.label}）`}
                      onClick={() => handleHeaderMenuOpenChange('reauth', !isOpen)}
                      icon={<Clock className="w-4 h-4" />}
                      className="hidden sm:inline-flex"
                    />
                  );
                }
                if (spec.id === 'auto-lock') {
                  return (
                    <UiIconButton
                      variant={isOpen ? 'accent' : 'secondary'}
                      size="sm"
                      active={isOpen}
                      ariaLabel={spec.ariaLabel}
                      ariaExpanded={isOpen}
                      title={`${spec.title}（現在：無操作 ${globalData.autoLockMinutes} 分で自動ロック）`}
                      onClick={() => handleHeaderMenuOpenChange('auto-lock', !isOpen)}
                      icon={<Timer className="w-4 h-4" />}
                      className="hidden sm:inline-flex"
                    />
                  );
                }
                if (spec.id === 'workspace') {
                  return (
                    <UiButton
                      variant={isOpen ? 'accent' : 'secondary'}
                      size="sm"
                      active={isOpen}
                      ariaLabel={`${activeCaseDisplayTitle ?? '未選択'} — ${spec.ariaLabel}`}
                      ariaExpanded={isOpen}
                      title={activeCaseDisplayTitle ?? spec.title}
                      onClick={() => handleHeaderMenuOpenChange('workspace', !isOpen)}
                      leadingIcon={<FolderKanban className="w-3.5 h-3.5 shrink-0" />}
                      trailingIcon={<ChevronDown className="w-3 h-3 shrink-0 opacity-70" />}
                      className="hidden sm:inline-flex max-w-[160px] xl:max-w-[200px]"
                    >
                      <span className="truncate">{activeCaseDisplayTitle ?? '未選択'}</span>
                    </UiButton>
                  );
                }
                return (
                  <UiButton
                    variant={isOpen ? 'accent' : 'ghost'}
                    size="sm"
                    active={isOpen}
                    ariaLabel={`${currentNavItem?.label ?? 'メニュー'} — ${spec.ariaLabel}`}
                    ariaExpanded={isOpen}
                    title={currentNavItem?.label ?? spec.title}
                    onClick={() => handleHeaderMenuOpenChange('current-menu', !isOpen)}
                    trailingIcon={<ChevronDown className="w-3 h-3 shrink-0 opacity-70" />}
                    className="hidden md:inline-flex max-w-[170px]"
                  >
                    <span className="truncate">{currentNavItem?.label ?? 'メニュー'}</span>
                  </UiButton>
                );
              })();

              const menuWrapperClass =
                spec.id === 'reauth' || spec.id === 'auto-lock' || spec.id === 'workspace'
                  ? 'hidden sm:inline-flex'
                  : spec.id === 'current-menu'
                    ? 'hidden md:inline-flex'
                    : 'inline-flex';

              return (
                <div key={spec.id} data-header-menu-id={spec.id} className={menuWrapperClass}>
                  <UiPopoverPanel
                    open={isOpen}
                    onOpenChange={(next) => handleHeaderMenuOpenChange(spec.id, next)}
                    placement="bottom-start"
                    layer="foreground"
                    panelTitle={spec.title}
                    panelWidthClassName="w-80 max-w-[calc(100vw-24px)]"
                    trigger={triggerNode}
                  >
                    <div className="space-y-2.5 text-xs">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        {spec.description}
                      </p>

                      {spec.id === 'lock' && (
                        <div className="space-y-2">
                          {LOCK_MODE_DESCRIPTORS.map((desc) => (
                            <UiListRow
                              key={desc.kind}
                              interactive
                              onClick={() => {
                                setOpenHeaderMenuId(null);
                                if (desc.kind === 'privacy-cover') {
                                  activatePrivacyCover();
                                } else {
                                  lockVaultNow();
                                }
                              }}
                              contentSlot={
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {desc.label}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                    {desc.summary}
                                  </div>
                                </div>
                              }
                            />
                          ))}
                        </div>
                      )}

                      {spec.id === 'name-display' && (
                        <div className="space-y-2.5">
                          <UiListRow
                            interactive
                            selected={livePseudonymMode}
                            onClick={() => {
                              setLivePseudonymMode(true);
                              setOpenHeaderMenuId(null);
                            }}
                            contentSlot={
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  ライブ仮名表示（実名マスク ON）
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                  画面共有・相談時に実名・口座・連絡先を即座に仮名へ置換します（パスフレーズ不要）。
                                </div>
                              </div>
                            }
                            trailingSlot={
                              livePseudonymMode ? (
                                <Check className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                              ) : undefined
                            }
                          />

                          {!livePseudonymMode ? (
                            <UiNoticeBanner tone="info" message="現在：実名表示中です。" />
                          ) : revealRealNameNeedsPassphrase ? (
                            <form onSubmit={handleRevealRealNames} className="space-y-2">
                              <UiTextField
                                type="password"
                                required
                                autoComplete="current-password"
                                label="実名表示へ戻す（本人確認が必要）"
                                ariaLabel="実名表示へ戻すマスターパスフレーズ"
                                value={realNamePassphrase}
                                onChange={setRealNamePassphrase}
                                placeholder="マスターパスフレーズを入力"
                                error={realNameError}
                                helperText="再認証有効時間が切れているため、マスターパスフレーズを入力してください。"
                              />
                              <UiButton
                                type="submit"
                                variant="primary"
                                size="sm"
                                fullWidth
                                loading={realNameBusy}
                                disabled={realNameBusy || !realNamePassphrase.trim()}
                              >
                                {realNameBusy ? '確認中...' : '確認して実名表示へ切替'}
                              </UiButton>
                            </form>
                          ) : (
                            <UiListRow
                              interactive
                              onClick={() => void handleRevealRealNames()}
                              contentSlot={
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    実名表示へ切り替える（再認証有効時間内）
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                    {`現在設定（${currentReauthDescriptor.label}）の有効時間内のため、このまま実名表示へ戻せます。`}
                                  </div>
                                </div>
                              }
                            />
                          )}
                        </div>
                      )}

                      {spec.id === 'reauth' && (
                        <div className="space-y-1.5">
                          {REAUTH_PRESETS.map((preset) => {
                            const selected = preset.preset === reauthTimeoutPreset;
                            return (
                              <UiListRow
                                key={preset.preset}
                                interactive
                                selected={selected}
                                onClick={() => {
                                  if (!reauthBusy) {
                                    void handleSelectReauthPreset(preset.preset);
                                  }
                                }}
                                contentSlot={
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                      {preset.label}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                      {preset.description}
                                    </div>
                                  </div>
                                }
                                trailingSlot={
                                  selected ? (
                                    <Check className="w-4 h-4 text-brand dark:text-sky-400" />
                                  ) : undefined
                                }
                              />
                            );
                          })}
                          <UiNoticeBanner
                            tone="warn"
                            message={`隣の「${SECURITY_TIMER_ROLES.autoLockTitle}」との違い：${SECURITY_TIMER_ROLES.reauthDifferenceNote}`}
                          />
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200 dark:border-slate-800">
                            ※
                            適用対象：画面の一時目隠し解除・仮名から実名表示切替・AI削除承認。ゴミ箱からの完全消去は常にパスフレーズ入力が必要です。
                          </p>
                        </div>
                      )}

                      {spec.id === 'auto-lock' && (
                        <div className="space-y-2.5">
                          <UiSurfaceCard padding="sm">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {SECURITY_TIMER_ROLES.autoLockTitle}（現在：
                              {globalData.autoLockMinutes}分）
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug mt-1">
                              {SECURITY_TIMER_ROLES.autoLockSummary}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-1">
                              {SECURITY_TIMER_ROLES.autoLockBehavior}
                            </p>
                          </UiSurfaceCard>

                          <UiNoticeBanner
                            tone="warn"
                            message={`隣の「${SECURITY_TIMER_ROLES.reauthTitle}」との違い：${SECURITY_TIMER_ROLES.reauthDifferenceNote}`}
                          />

                          <div className="space-y-1.5">
                            {AUTO_LOCK_PRESETS.map((preset) => {
                              const selected = globalData.autoLockMinutes === preset.minutes;
                              return (
                                <UiListRow
                                  key={preset.minutes}
                                  interactive
                                  selected={selected}
                                  onClick={() => {
                                    if (!autoLockBusy) {
                                      void handleSelectAutoLockMinutes(preset.minutes);
                                    }
                                  }}
                                  contentSlot={
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                        {preset.label}
                                      </div>
                                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                        {preset.description}
                                      </div>
                                    </div>
                                  }
                                  trailingSlot={
                                    selected ? (
                                      <Check className="w-4 h-4 text-brand dark:text-sky-400" />
                                    ) : undefined
                                  }
                                />
                              );
                            })}
                          </div>

                          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                            <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">
                              バックグラウンド自動ロック（タブ非表示・アプリ切替時）
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              {vaultConfigPolicy.listBackgroundLockPolicies().map((opt) => {
                                const selected = opt.policy === backgroundLockPolicy;
                                return (
                                  <UiButton
                                    key={opt.policy}
                                    variant={selected ? 'accent' : 'secondary'}
                                    size="sm"
                                    active={selected}
                                    disabled={autoLockBusy}
                                    onClick={() =>
                                      void handleSelectBackgroundLockPolicy(opt.policy)
                                    }
                                  >
                                    {opt.label}
                                  </UiButton>
                                );
                              })}
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                              ※ タブを閉じる・ページ離脱時は設定にかかわらず常に即時ゼロ消去します。
                            </p>
                          </div>

                          <UiButton
                            variant="secondary"
                            size="sm"
                            fullWidth
                            onClick={() => handleNavClick('global-vault')}
                          >
                            金庫・セキュリティ設定で詳細設定を開く
                          </UiButton>
                        </div>
                      )}

                      {spec.id === 'workspace' && (
                        <div className="space-y-2">
                          <div className="max-h-52 overflow-y-auto overscroll-contain space-y-1">
                            {cases.map((c) => {
                              const selected = c.id === activeCase?.id;
                              const label = livePseudonymMode ? `事案 [${c.id}]` : c.title;
                              return (
                                <UiListRow
                                  key={c.id}
                                  interactive
                                  selected={selected}
                                  onClick={() => {
                                    selectCase(c.id);
                                    setOpenHeaderMenuId(null);
                                  }}
                                  contentSlot={
                                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {label}
                                    </div>
                                  }
                                  trailingSlot={
                                    selected ? <Check className="w-4 h-4 shrink-0" /> : undefined
                                  }
                                />
                              );
                            })}
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex gap-1.5">
                              <UiButton
                                variant="primary"
                                size="sm"
                                fullWidth
                                leadingIcon={<Plus className="w-3.5 h-3.5" />}
                                onClick={() => {
                                  setOpenHeaderMenuId(null);
                                  setNewCaseOpen(true);
                                }}
                              >
                                新規作成
                              </UiButton>
                              <UiButton
                                variant="secondary"
                                size="sm"
                                onClick={() => handleNavClick('workspace-settings')}
                              >
                                事案設定
                              </UiButton>
                            </div>
                            <span data-workspace-deepcopy-trigger="header" className="block">
                              <UiButton
                                variant="secondary"
                                size="sm"
                                fullWidth
                                disabled={!activeCase}
                                leadingIcon={<Copy className="w-3.5 h-3.5" />}
                                onClick={() => {
                                  setOpenHeaderMenuId(null);
                                  setDeepCopyOpen(true);
                                }}
                              >
                                このワークスペースを完全コピー…
                              </UiButton>
                            </span>
                          </div>
                        </div>
                      )}

                      {spec.id === 'current-menu' && (
                        <div className="space-y-2">
                          {currentNavItem && (
                            <UiSurfaceCard padding="sm">
                              <div className="text-[10px] font-semibold text-slate-500">
                                {currentNavItem.scopeLabel}
                              </div>
                              <div className="font-bold text-slate-900 dark:text-white">
                                {currentNavItem.label}
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                {currentNavItem.description}
                              </div>
                            </UiSurfaceCard>
                          )}
                          <div className="space-y-1 max-h-52 overflow-y-auto overscroll-contain">
                            {siblingNavItems.map((item) => (
                              <UiListRow
                                key={item.viewId}
                                interactive
                                selected={item.viewId === activeView}
                                onClick={() => handleNavClick(item.viewId)}
                                contentSlot={
                                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {item.label}
                                  </div>
                                }
                                trailingSlot={
                                  item.viewId === activeView ? (
                                    <Check className="w-3.5 h-3.5 shrink-0" />
                                  ) : undefined
                                }
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </UiPopoverPanel>
                </div>
              );
            })}
        </div>

        {/* ZONE 2 (CENTER): Responsive Search Trigger */}
        <div
          data-header-zone="center"
          className="flex-1 flex items-center justify-center min-w-0 px-1 sm:px-2"
        >
          {isUnlocked && (
            <>
              <div className="hidden md:flex w-full max-w-md">
                <UiButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setSearchOpen(true)}
                  leadingIcon={<Search className="w-3.5 h-3.5 shrink-0 text-slate-400" />}
                  trailingIcon={
                    <span
                      aria-hidden="true"
                      className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
                    >
                      ⌘K
                    </span>
                  }
                  className="w-full max-w-md justify-between text-slate-500 dark:text-slate-400 font-normal"
                >
                  <span className="truncate">ID・証拠・出来事・金額・人物を横断検索...</span>
                </UiButton>
              </div>
              <div className="md:hidden">
                <UiIconButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setSearchOpen(true)}
                  ariaLabel="横断検索を開く"
                  icon={<Search className="w-4 h-4" />}
                />
              </div>
            </>
          )}
        </div>

        {/* ZONE 3 (RIGHT): Message Dock Toggle + AI Consultant + Settings */}
        <div data-header-zone="right" className="flex items-center gap-1.5 shrink-0">
          <UiIconButton
            variant={
              effectiveDockMode !== 'hidden' && combinedMessages.length > 0 ? 'accent' : 'ghost'
            }
            size="sm"
            active={effectiveDockMode !== 'hidden' && combinedMessages.length > 0}
            badgeCount={combinedMessages.length}
            ariaLabel="メッセージ通知エリアの表示切替"
            title={
              combinedMessages.length === 0
                ? 'メッセージ通知（0件）'
                : effectiveDockMode === 'hidden'
                  ? `メッセージ通知を表示（${combinedMessages.length}件）`
                  : `メッセージ通知を非表示（${combinedMessages.length}件）`
            }
            icon={<Bell className="w-4 h-4" />}
            onClick={() => {
              if (effectiveDockMode === 'hidden') {
                handleChangeDockMode('expanded');
              } else {
                handleChangeDockMode('hidden');
              }
            }}
          />

          {isUnlocked && (
            <UiButton
              variant={aiConsultantOpen ? 'primary' : 'secondary'}
              size="sm"
              active={aiConsultantOpen}
              ariaLabel="AI相談パネルを開閉"
              title="AI相談（操作ヘルプ・e-Gov原本検索・ノード整理支援）"
              leadingIcon={<Bot className="w-4 h-4 shrink-0" />}
              className="min-w-[44px]"
              onClick={() => {
                if (!aiConsultantOpen && onOpenAiConsultant) {
                  onOpenAiConsultant();
                } else {
                  setAiConsultantOpen((prev) => !prev);
                }
              }}
            >
              <span className="hidden sm:inline">AI相談</span>
            </UiButton>
          )}

          <UiPopoverPanel
            open={displayMenuOpen}
            onOpenChange={(next) => {
              setOpenHeaderMenuId(null);
              setWorkspaceMenuOpen(false);
              setDisplayMenuOpen(next);
            }}
            placement="bottom-end"
            layer="foreground"
            panelTitle="表示・環境設定"
            panelWidthClassName="w-72"
            trigger={
              <UiButton
                variant="ghost"
                size="sm"
                ariaLabel="表示・環境設定を開く"
                ariaExpanded={displayMenuOpen}
                leadingIcon={<SlidersHorizontal className="w-4 h-4 shrink-0" />}
                className="min-w-[44px]"
                onClick={() => {
                  setOpenHeaderMenuId(null);
                  setWorkspaceMenuOpen(false);
                  setDisplayMenuOpen((prev) => !prev);
                }}
              >
                <span className="hidden sm:inline">設定</span>
              </UiButton>
            }
          >
            <div className="space-y-3 text-xs">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  文字サイズ（3段階）
                </div>
                <UiSegmentedTabs
                  ariaLabel="文字サイズ切替"
                  appearance="segmented"
                  value={globalData.fontSize}
                  onChange={setFontSize}
                  options={FONT_SIZE_OPTIONS}
                />
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    配色テーマ
                  </div>
                  <div className="text-[10px] text-slate-400">約5秒で目に優しく徐変切替</div>
                </div>
                <UiButton
                  variant="secondary"
                  size="sm"
                  leadingIcon={
                    globalData.darkMode ? (
                      <Sun className="w-3.5 h-3.5" />
                    ) : (
                      <Moon className="w-3.5 h-3.5" />
                    )
                  }
                  onClick={toggleDarkMode}
                >
                  {globalData.darkMode ? 'ライトへ切替' : 'ダークへ切替'}
                </UiButton>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  運用モード：{modeQuietLabel}
                </div>
                {isUnlocked && header?.operationMode !== 'local' && primaryLiveQuota && (
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                    <span className="truncate">{primaryLiveQuota.provider}</span>
                    <span className="shrink-0">
                      残{' '}
                      {primaryLiveQuota.remainingBytes >= 1024 ** 3
                        ? `${(primaryLiveQuota.remainingBytes / 1024 ** 3).toFixed(1)} GiB`
                        : `${Math.round(primaryLiveQuota.remainingBytes / 1024 ** 2)} MiB`}
                    </span>
                  </div>
                )}
                {isUnlocked && (
                  <UiButton
                    variant="secondary"
                    size="sm"
                    fullWidth
                    onClick={() => {
                      setDisplayMenuOpen(false);
                      handleNavClick('global-vault');
                    }}
                  >
                    金庫・セキュリティ設定を開く
                  </UiButton>
                )}
                <PwaInstallControl variant="compact" />
              </div>
            </div>
          </UiPopoverPanel>
        </div>
      </header>

      {/* ==================================================================== */}
      {/* FOREGROUND MESSAGE DOCK (z=38): Sidebar-Tracking 1-3 Line Area       */}
      {/* ==================================================================== */}
      <UiGlobalMessageDock
        messages={combinedMessages}
        mode={effectiveDockMode}
        onChangeMode={handleChangeDockMode}
        onDismissMessage={handleDismissMessage}
        onDismissAll={handleDismissAllMessages}
        sidebarInsetPx={effectiveSidebarInsetPx}
        testId="global-message-dock"
      />

      {/* ==================================================================== */}
      {/* WORKSPACE BODY: Foreground Left Sidebar | Back/Middle Stage | AI     */}
      {/* ==================================================================== */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <aside
          aria-label="左階層サイドバー"
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundSidebar }}
          className={`hidden lg:flex relative ${UNIFIED_SIDEBAR_CLASS.container(sidebarCollapsed)}`}
        >
          {renderSidebarInner(sidebarCollapsed, false)}
        </aside>

        <div
          className={`flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden relative ${messageDockOffsetClass}`}
        >
          <main
            style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer }}
            className={
              isFullBleedCanvas
                ? 'flex-1 min-h-0 relative w-full overflow-hidden'
                : 'flex-1 min-h-0 overflow-y-auto overscroll-contain relative'
            }
          >
            {isFullBleedCanvas ? (
              children
            ) : isFullWidthEmbed ? (
              <div className="w-full min-h-full">{children}</div>
            ) : (
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 pb-20 lg:pb-12">{children}</div>
            )}
          </main>

          {isUnlocked && sheetTabBarProps && (
            <UiSheetTabBar {...sheetTabBarProps} testId="workspace-sheet-tab-bar" />
          )}
        </div>

        <AiConsultantPanel
          open={isUnlocked && aiConsultantOpen}
          onClose={() => setAiConsultantOpen(false)}
          selectedNodeId={selectedNodeId}
          onOpenAiSettings={() => onSelectView('global-ai')}
          pendingExternalPrompt={pendingExternalPrompt}
        />
      </div>

      {/* Mobile Bottom Tab Bar (lg:hidden, touch target >= 44px) */}
      {isUnlocked && (
        <nav
          aria-label="モバイル下部ナビゲーション"
          style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav }}
          className="lg:hidden shrink-0 chrome-bottomnav pb-safe border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-5"
        >
          {mobileBottomTabs.map((tab) => {
            const active = tab.targetViewId !== null && activeView === tab.targetViewId;
            const TabIcon = tab.isQuickAddAction
              ? Plus
              : tab.targetViewId
                ? (VIEW_ICONS[tab.targetViewId] ?? GitBranch)
                : GitBranch;
            return (
              <UiButton
                key={tab.id}
                variant={
                  tab.isQuickAddAction
                    ? mobileQuickDrawerOpen
                      ? 'primary'
                      : 'accent'
                    : active
                      ? 'accent'
                      : 'ghost'
                }
                size="sm"
                active={tab.isQuickAddAction ? mobileQuickDrawerOpen : active}
                ariaLabel={tab.label}
                onClick={() => {
                  if (tab.isQuickAddAction) {
                    setMobileQuickDrawerOpen((prev) => !prev);
                    return;
                  }
                  setMobileQuickDrawerOpen(false);
                  if (tab.targetViewId) {
                    handleNavClick(tab.targetViewId);
                  }
                }}
                className="flex-col gap-0.5 rounded-none px-1 py-1.5 text-[10px]"
              >
                <TabIcon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full">{tab.label}</span>
              </UiButton>
            );
          })}
        </nav>
      )}

      {/* Mobile Bottom Sheet Quick Registration Drawer */}
      <UiDrawerPanel
        open={isUnlocked && mobileQuickDrawerOpen}
        side="bottom"
        layer="foreground"
        title="新しい記録を追加"
        onClose={() => setMobileQuickDrawerOpen(false)}
        testId="mobile-quick-drawer"
        className="lg:hidden"
      >
        <div data-mobile-quick-drawer="true" className="grid grid-cols-2 gap-2 text-xs">
          {MOBILE_QUICK_ACTIONS.map((item) => (
            <UiListRow
              key={item.dedupeKey}
              interactive
              onClick={() => {
                setMobileQuickDrawerOpen(false);
                openWindow({
                  dedupeKey: item.dedupeKey,
                  kind: item.kind,
                  title: item.title,
                });
              }}
              contentSlot={
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5 line-clamp-2">
                    {item.desc}
                  </div>
                </div>
              }
            />
          ))}
        </div>
      </UiDrawerPanel>

      {/* Mobile Slide-Over Left Sidebar Drawer (< lg) */}
      <UiDrawerPanel
        open={mobileDrawerOpen}
        side="left"
        layer="foreground"
        title="ナビゲーションメニュー"
        widthPx={272}
        onClose={() => setMobileDrawerOpen(false)}
        testId="mobile-sidebar-drawer"
        className="lg:hidden"
      >
        {renderSidebarInner(false, true)}
      </UiDrawerPanel>

      {/* Privacy Cover Full-Viewport Modal (Non-Zeroizing Screen Shield) */}
      <UiModalDialog
        open={isUnlocked && isPrivacyCoverActive}
        title="画面を一時目隠し中"
        subtitle={`離席・覗き見防止のため画面内容を隠しています（再認証有効時間：${currentReauthDescriptor.label}）。`}
        size="md"
        closeOnBackdropClick={false}
        onClose={() => {
          if (!dismissCoverNeedsPassphrase) {
            void handleDismissPrivacyCover();
          }
        }}
        testId="privacy-cover-modal"
      >
        <div className="space-y-3 text-xs text-slate-900 dark:text-slate-100">
          {dismissCoverNeedsPassphrase ? (
            <form onSubmit={handleDismissPrivacyCover} className="space-y-3">
              <UiTextField
                type="password"
                required
                autoComplete="current-password"
                label="マスターパスフレーズ"
                ariaLabel="目隠し解除用マスターパスフレーズ"
                value={coverPassphrase}
                onChange={setCoverPassphrase}
                placeholder="マスターパスフレーズを入力して解除"
                error={coverError}
              />
              <UiButton
                type="submit"
                variant="primary"
                size="md"
                fullWidth
                loading={coverBusy}
                disabled={coverBusy || !coverPassphrase.trim()}
              >
                {coverBusy ? '確認中...' : '確認して作業画面へ戻る'}
              </UiButton>
            </form>
          ) : (
            <UiButton
              variant="primary"
              size="md"
              fullWidth
              loading={coverBusy}
              disabled={coverBusy}
              onClick={() => void handleDismissPrivacyCover()}
            >
              目隠しを解除して作業へ戻る（再認証有効時間内）
            </UiButton>
          )}

          <UiButton variant="danger" size="md" fullWidth onClick={() => lockVaultNow()}>
            金庫を完全ロックする（メモリ上の鍵を消去）
          </UiButton>
        </div>
      </UiModalDialog>

      {/* Global Search Modal (Cmd+K) */}
      <UiModalDialog
        open={searchOpen && isUnlocked}
        title="全11種エンティティ横断検索"
        size="lg"
        onClose={() => setSearchOpen(false)}
        testId="global-search-modal"
      >
        <section data-search-modal="true" aria-label="横断検索モーダル" className="space-y-3">
          <UiTextField
            type="search"
            ariaLabel="横断検索キーワード"
            value={searchQuery}
            onChange={setSearchQuery}
            leadingIcon={<Search className="w-4 h-4 text-slate-400" />}
            placeholder="全11種ID（E-/DOC-/MSG-/AGR-/TX-/EVT-/CTX-/CLM-/ACT-/LAW-/DDL-）またはキーワードで横断検索..."
            autoFocus
          />
          <div className="max-h-80 overflow-y-auto overscroll-contain space-y-1.5">
            {searchQuery.trim() === '' ? (
              <p className="p-2 text-xs text-slate-500">
                例：<code className="font-mono">E-001</code>、
                <code className="font-mono">DOC-001</code>、
                <code className="font-mono">CTX-001</code>、
                <code className="font-mono">CLM-001</code>、
                <code className="font-mono">AGR-001</code>、
                <code className="font-mono">DDL-001</code>、金額、人物名、法令名を入力
              </p>
            ) : searchResults.length === 0 ? (
              <UiEmptyState
                title="一致する記録は見つかりませんでした"
                description="キーワードを変えるか、AI相談に整理ポイントを質問できます。"
                actions={
                  onSendToAiConsultant
                    ? [
                        {
                          label: 'このキーワードについてAI相談へ聞く',
                          primary: true,
                          onClick: () => {
                            onSendToAiConsultant(
                              `横断検索「${maskText(searchQuery.trim())}」に関連する整理ポイントを教えてください。`,
                            );
                            setSearchOpen(false);
                            setSearchQuery('');
                          },
                        },
                      ]
                    : []
                }
              />
            ) : (
              searchResults.map((hit) => (
                <UiSurfaceCard
                  key={`${hit.entityKind}_${hit.id}`}
                  padding="sm"
                  interactive
                  onClick={() => {
                    const routeRes = vaultSearchIndexEngine.resolveFocusRoute({
                      id: hit.id,
                      entityKind: hit.entityKind,
                    });
                    if (routeRes.ok) {
                      if (onFocusSearchRoute) {
                        onFocusSearchRoute(routeRes.value);
                      } else {
                        onSelectView('graph');
                      }
                    }
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                >
                  <div className="min-w-0 space-y-0.5">
                    <HumanFirstEntityTitle
                      title={hit.displayTitle}
                      entityId={hit.id}
                      kindLabel={ENTITY_KIND_LABELS[hit.entityKind]}
                      displayMode="compact"
                      showSubtleId={true}
                    />
                    {hit.snippet && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {hit.snippet}
                      </div>
                    )}
                  </div>
                </UiSurfaceCard>
              ))
            )}
          </div>
        </section>
      </UiModalDialog>

      {/* Background Task Details Modal */}
      <UiModalDialog
        open={taskDetailsOpen && tasks.length > 0}
        title="バックグラウンド処理の進行状況"
        size="md"
        onClose={() => setTaskDetailsOpen(false)}
      >
        <div className="space-y-2 text-xs">
          {tasks.map((t) => (
            <UiSurfaceCard key={t.id} padding="sm">
              <div className="flex items-center justify-between gap-2 font-mono">
                <span className="truncate font-sans font-semibold text-slate-900 dark:text-slate-100">
                  {maskText(t.displayLabel)}
                </span>
                <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-300">
                  {t.status} · {t.totalCount ? `${t.currentCount ?? 0}/${t.totalCount} · ` : ''}
                  {t.percent}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${t.status === 'error' ? 'bg-red-500' : 'bg-brand dark:bg-sky-400'}`}
                  style={{ width: `${t.percent}%` }}
                />
              </div>
            </UiSurfaceCard>
          ))}
        </div>
      </UiModalDialog>

      {/* Recovery Key Confirmation Modal */}
      <UiModalDialog
        open={Boolean(recoveryKeyJustCreated) && recoveryModalOpen}
        title="24語リカバリーキー（256-bit）の保管"
        subtitle="必ず紙またはオフライン媒体へ控えてください（閉じると再表示できません）。"
        size="lg"
        closeOnBackdropClick={false}
        onClose={() => setRecoveryModalOpen(false)}
      >
        {recoveryKeyJustCreated && (
          <div className="space-y-3 text-xs">
            <div className="flex items-start gap-2.5">
              <KeyRound className="w-4 h-4 text-amber-700 dark:text-amber-300 mt-0.5 shrink-0" />
              <code className="block flex-1 font-mono text-xs bg-slate-50 dark:bg-slate-950 px-3 py-2.5 rounded-lg border border-amber-300 dark:border-amber-800 break-words select-all leading-relaxed">
                {recoveryKeyJustCreated}
              </code>
            </div>
            <UiToggle
              checked={recoveryConfirmed}
              onChange={setRecoveryConfirmed}
              label="24語リカバリーキーを安全な場所へ控え終えました"
            />
            {recoveryCopyError && <UiNoticeBanner tone="error" message={recoveryCopyError} />}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <UiButton
                variant="primary"
                size="sm"
                onClick={async () => {
                  setRecoveryCopyError(null);
                  const res = await safeCopyToClipboard(recoveryKeyJustCreated);
                  if (res.ok) {
                    setCopiedRecovery(true);
                  } else {
                    setRecoveryCopyError(res.errorMessage);
                  }
                }}
              >
                {copiedRecovery ? 'コピー済み' : '24語をコピー'}
              </UiButton>
              <UiButton
                variant="secondary"
                size="sm"
                disabled={!recoveryConfirmed}
                onClick={() => {
                  setRecoveryConfirmed(false);
                  setRecoveryModalOpen(false);
                  clearRecoveryKeyBanner();
                }}
              >
                確認して閉じる
              </UiButton>
            </div>
          </div>
        )}
      </UiModalDialog>

      {/* New Workspace (Case) Modal */}
      <CreateWorkspaceModal
        isOpen={newCaseOpen && isUnlocked}
        zIndex={WORKSPACE_LAYER_Z_INDEX.foregroundModal}
        disputeTypeOptions={CANONICAL_DISPUTE_TYPE_CATALOG}
        initialDisputeType="unset"
        isSubmitting={newCaseSubmitting}
        errorMessage={newCaseError}
        onSubmit={handleCreateCaseSubmit}
        onClose={() => {
          setNewCaseError(null);
          setNewCaseOpen(false);
        }}
      />

      {/* Sync Conflict Recovery Modal */}
      <UiModalDialog
        open={conflictSheetOpen}
        title={`同期競合の非破壊回復（${unresolvedConflicts.length}件）`}
        size="lg"
        onClose={() => setConflictSheetOpen(false)}
      >
        {unresolvedConflicts.length === 0 ? (
          <UiEmptyState
            title="未解決の同期競合はありません"
            description="すべての同期競合は解決済みです。"
            actions={[]}
          />
        ) : (
          <div className="space-y-3 text-xs">
            {unresolvedConflicts.map((conf) => (
              <UiSurfaceCard key={conf.id} padding="md">
                <div className="space-y-2">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {maskText(conf.summary)}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    ローカル rev {conf.localRevision} / リモート rev {conf.remoteRevision} · 保全ID:{' '}
                    {conf.conflictBackupChunkId}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <UiButton
                      variant="primary"
                      size="sm"
                      disabled={conflictBusyId === conf.id}
                      onClick={async () => {
                        setConflictBusyId(conf.id);
                        try {
                          await resolveSyncConflict(conf.id, 'keep-local');
                        } finally {
                          setConflictBusyId(null);
                        }
                      }}
                    >
                      ローカル版を維持
                    </UiButton>
                    <UiButton
                      variant="secondary"
                      size="sm"
                      disabled={conflictBusyId === conf.id}
                      onClick={async () => {
                        setConflictBusyId(conf.id);
                        try {
                          await resolveSyncConflict(conf.id, 'adopt-remote');
                        } finally {
                          setConflictBusyId(null);
                        }
                      }}
                    >
                      リモート版を採用
                    </UiButton>
                  </div>
                </div>
              </UiSurfaceCard>
            ))}
          </div>
        )}
      </UiModalDialog>

      {/* Global In-App Confirmation Modal */}
      <UiModalDialog
        open={Boolean(confirmDialog)}
        title={confirmDialog?.title ?? '確認'}
        size="sm"
        onClose={closeConfirmDialog}
        footer={
          confirmDialog ? (
            <div className="flex justify-end gap-2">
              <UiButton
                variant="secondary"
                size="sm"
                disabled={confirmBusy}
                onClick={closeConfirmDialog}
              >
                キャンセル
              </UiButton>
              <UiButton
                variant={confirmDialog.tone === 'danger' ? 'danger' : 'primary'}
                size="sm"
                loading={confirmBusy}
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmDialog.onConfirm();
                  } finally {
                    setConfirmBusy(false);
                    closeConfirmDialog();
                  }
                }}
              >
                {confirmBusy ? '実行中...' : confirmDialog.confirmLabel}
              </UiButton>
            </div>
          ) : undefined
        }
      >
        {confirmDialog && (
          <div className="flex items-start gap-3">
            <AlertTriangle
              className={`w-5 h-5 mt-0.5 shrink-0 ${
                confirmDialog.tone === 'danger' ? 'text-red-600' : 'text-brand dark:text-sky-400'
              }`}
            />
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-wrap">
              {confirmDialog.description}
            </p>
          </div>
        )}
      </UiModalDialog>

      <WorkspaceDeepCopyModal
        open={isUnlocked && deepCopyOpen}
        sourceCase={activeCase}
        existingCaseIds={cases.map((c) => c.id)}
        maskText={maskText}
        onClose={() => setDeepCopyOpen(false)}
        onConfirmDeepCopy={async (options) => {
          const res = await deepCopyCaseWorkspace(options);
          if (res.ok) {
            selectCase(res.value.newCaseId);
            onSelectView('graph');
          }
          return res;
        }}
      />
    </div>
  );
};
