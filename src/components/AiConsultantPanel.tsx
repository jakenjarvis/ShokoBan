/**
 * 右端ドック型 AI 相談サイドパネル
 * - デスクトップ: ビューポート固定右端（既定 400px / ドラッグリサイズ 340..680px / 閉時は0px）
 * - モバイル: 下部〜全面シート（44px タッチ領域準拠）
 * - ゼロピル規律準拠（rounded-full / border-l-4 不使用）
 */
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Eye,
  GripVertical,
  History,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { aiConsultantToolEngine } from '../domain/ai/aiConsultantToolEngine';
import {
  AI_COMPOSER_DEFAULT_HEIGHT_PX,
  AI_COMPOSER_MAX_HEIGHT_PX,
  AI_COMPOSER_MIN_HEIGHT_PX,
  AI_CONSULTANT_PANEL_DEFAULT_WIDTH_PX,
  AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT,
  AI_PROPOSAL_GROUPING_THRESHOLD,
  type AiHearingPresetId,
  type AiWriteProposal,
} from '../domain/ai/aiConsultantToolEngine.contract';
import { createWorkspaceFlowAndWindowPolicy } from '../domain/config/workspaceFlowAndWindowPolicy';
import {
  WORKSPACE_LAYER_Z_INDEX,
  WORKSPACE_PREF_STORAGE_KEYS,
} from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { AiConsultantProposalRecord, AiConsultantThreadMessage } from '../store/contracts';
import { ensureAiConsultantSessions } from '../store/slices/useAiLegalSlice';
import { useVault } from '../store/vaultStore';
import { AiConsultantLogViewer } from './AiConsultantLogViewer';
import {
  UiBadge,
  UiButton,
  UiDrawerPanel,
  UiIconButton,
  UiNoticeBanner,
  UiSurfaceCard,
  UiTextArea,
} from './primitives';
import { AiComposerResizeHandle, AiComposerSettingsBar } from './pure/AiComposerSettingsBar';
import {
  AiPendingProposalsStickyBar,
  AiProposalBatchQueueView,
} from './pure/AiProposalBatchQueueView';
import type { AiComposerProfileOption } from './pure/aiComposerSettingsBar.contract';
import type {
  AiProposalKindCountEntry,
  AiProposalQueueItemViewModel,
} from './pure/aiProposalBatchQueueView.contract';
import { SafeMarkdownContent } from './ui/SafeMarkdownContent';
import { safeCopyToClipboard } from './ui/safeClipboard';

const FLOW_POLICY = createWorkspaceFlowAndWindowPolicy();
const PRESETS = aiConsultantToolEngine.listHearingPresets();

function readStoredComposerHeightPx(): number {
  if (typeof window === 'undefined') return AI_COMPOSER_DEFAULT_HEIGHT_PX;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PREF_STORAGE_KEYS.AI_COMPOSER_HEIGHT_PX);
    if (!raw) return AI_COMPOSER_DEFAULT_HEIGHT_PX;
    const parsed = Number(raw);
    return aiConsultantToolEngine.computeComposerHeightPx(parsed, window.innerHeight);
  } catch {
    return AI_COMPOSER_DEFAULT_HEIGHT_PX;
  }
}

const NODE_KIND_LABELS: Readonly<Record<string, string>> = {
  fact: '出来事 EVT',
  context: '前提・背景 CTX',
  claim: '主張 CLM',
  actor: '人物・組織 ACT',
  deadline: '期限 DDL',
  agreement: '契約 AGR',
  transaction: '取引 TX',
  document: '文書 DOC',
  message: '連絡履歴 MSG',
  evidence: '証跡 E',
  law: '法令 LAW',
};

function resolveProposalGroupMeta(proposal: AiWriteProposal): {
  readonly groupKey: string;
  readonly groupLabel: string;
} {
  if (proposal.safetyTier === 'destructive-soft-delete') {
    return { groupKey: 'safety-destructive', groupLabel: '削除・解除（個別承認必須）' };
  }
  if (proposal.safetyTier === 'explicit-approval-required') {
    return { groupKey: 'safety-explicit', groupLabel: '明示承認必須' };
  }
  const payload = proposal.payload;
  switch (payload.kind) {
    case 'create-node':
      return {
        groupKey: `create:${payload.nodeKind}`,
        groupLabel: `新規追加: ${NODE_KIND_LABELS[payload.nodeKind] ?? payload.nodeKind}`,
      };
    case 'create-law-node':
      return { groupKey: 'create:law', groupLabel: '新規追加: 法令 LAW' };
    case 'update-node':
      return { groupKey: 'update-node', groupLabel: '既存項目更新' };
    case 'connect-edge':
      return { groupKey: 'connect-edge', groupLabel: '関係線接続' };
    case 'update-edge':
      return { groupKey: 'update-edge', groupLabel: '関係線更新' };
    case 'update-case-meta':
      return { groupKey: 'update-case-meta', groupLabel: '事案メタ・メモ更新' };
    case 'update-evidence-presentation-meta':
      return { groupKey: 'update-evidence-meta', groupLabel: '証跡整理メタ更新' };
    default:
      return { groupKey: `tool:${payload.kind}`, groupLabel: describeProposalBadge(proposal) };
  }
}

function describeProposalBadge(proposal: AiWriteProposal): string {
  const payload = proposal.payload;
  switch (payload.kind) {
    case 'create-law-node':
      return 'e-Gov確認済 法令追加';
    case 'create-node':
      return `新規追加 (${NODE_KIND_LABELS[payload.nodeKind] ?? payload.nodeKind})`;
    case 'update-node':
      return '既存更新';
    case 'connect-edge':
      return `エッジ接続 (${payload.edgeType})`;
    case 'update-case-meta':
      return '事案メタ・メモ更新';
    case 'select-court':
      return '提出先裁判所変更';
    case 'draft-paper-certified-mail':
      return '書面内容証明ドラフト';
    case 'draft-e-certified-mail':
      return 'e内容証明ドラフト';
    case 'upsert-pseudonym-rule':
      return '仮名辞書ルール更新';
    case 'update-evidence-presentation-meta':
      return `証跡整理メタ (${payload.evidenceId})`;
    case 'soft-delete-node':
      return 'ゴミ箱へ移動提案（復元可）';
    case 'disconnect-edge':
      return '接続解除提案（Undo可）';
    case 'update-edge':
      return '関係線更新提案（Undo可）';
  }
}

interface ProposalPreviewLine {
  readonly id: string;
  readonly text: string;
}

function renderProposalPreviewLines(
  proposal: AiWriteProposal,
  maskText: (raw: string) => string,
): readonly ProposalPreviewLine[] {
  const payload = proposal.payload;
  switch (payload.kind) {
    case 'create-law-node':
      return [
        {
          id: 'law-title',
          text: `${payload.lawTitle}（${payload.lawNum}）${payload.lawArticleNum ? ` 第${payload.lawArticleNum}条` : ''}`,
        },
        { id: 'law-attribution', text: payload.lawOfficialAttribution },
      ];
    case 'update-case-meta': {
      const parts: ProposalPreviewLine[] = [];
      if (payload.title !== undefined) {
        parts.push({ id: 'title', text: `件名: ${maskText(payload.title)}` });
      }
      if (payload.disputeType !== undefined) {
        parts.push({ id: 'dispute-type', text: `類型: ${payload.disputeType}` });
      }
      if (payload.summary !== undefined) {
        parts.push({ id: 'summary', text: `要約: ${maskText(payload.summary.slice(0, 80))}` });
      }
      if (payload.hearingCheatSheet !== undefined) {
        parts.push({ id: 'hearing-cheat-sheet', text: '期日カンペ更新あり' });
      }
      if (payload.enforcementMemo !== undefined) {
        parts.push({ id: 'enforcement-memo', text: '強制執行メモ更新あり' });
      }
      return parts;
    }
    case 'select-court':
      return [
        {
          id: 'court-name',
          text: `${payload.resolvedCourt.courtName}（${payload.resolvedCourt.prefecture}）`,
        },
        {
          id: 'court-meta',
          text: `予納郵券目安: ¥${payload.resolvedCourt.postageHintYen.toLocaleString()} / 区分: ${payload.resolvedCourt.courtKind}`,
        },
      ];
    case 'draft-paper-certified-mail':
      return [
        {
          id: 'paper-stats',
          text: `書面 20字×26行: ${payload.totalPages}枚 / 計${payload.totalCharacters}字`,
        },
        { id: 'paper-excerpt', text: maskText(payload.draftText.slice(0, 100)) },
      ];
    case 'draft-e-certified-mail':
      return [
        {
          id: 'ecert-plan',
          text: `e内容証明: ${payload.compliancePlan.estimatedPages}/${payload.compliancePlan.maxAllowedPages}枚 · ${payload.compliancePlan.compliant ? '規格適合' : '要修正'}`,
        },
        { id: 'ecert-title', text: `件名: ${maskText(payload.draft.title)}` },
      ];
    case 'upsert-pseudonym-rule':
      return [
        {
          id: 'pseudonym-entry',
          text: `区分: ${payload.category} · 仮名: ${payload.aliasValue}`,
        },
        { id: 'pseudonym-reason', text: `理由: ${maskText(payload.reason)}` },
      ];
    case 'update-evidence-presentation-meta': {
      const parts: ProposalPreviewLine[] = [
        { id: 'target', text: `対象: ${payload.evidenceId}（原本バイナリ・ハッシュ不変）` },
      ];
      if (payload.title !== undefined) {
        parts.push({ id: 'title', text: `表示名: ${maskText(payload.title)}` });
      }
      if (payload.groupKey !== undefined) {
        parts.push({
          id: 'group-key',
          text: `枝番グループ: ${payload.groupKey.length > 0 ? maskText(payload.groupKey) : '（解除）'}`,
        });
      }
      if (payload.branchIndex !== undefined) {
        parts.push({ id: 'branch-index', text: `枝番: ${payload.branchIndex}` });
      }
      return parts;
    }
    case 'soft-delete-node':
      return [
        {
          id: 'soft-delete-target',
          text: `対象ノード: ${payload.targetRefId ?? payload.targetNodeId}`,
        },
        { id: 'soft-delete-reason', text: `理由: ${maskText(payload.reason)}` },
        {
          id: 'soft-delete-safe-note',
          text: '原本データ・関連線は非破壊保持（ゴミ箱から復元・1クリックUndo可）',
        },
      ];
    case 'disconnect-edge':
      return [
        {
          id: 'disconnect-target',
          text: `対象接続: ${payload.fromNodeId} → ${payload.toNodeId}${payload.edgeType ? ` (${payload.edgeType})` : ''}`,
        },
        { id: 'disconnect-reason', text: `理由: ${maskText(payload.reason)}` },
      ];
    default:
      return [];
  }
}

export interface AiConsultantPanelProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly selectedNodeId?: string | null;
  readonly onOpenAiSettings?: () => void;
  readonly pendingExternalPrompt?: { readonly seq: number; readonly text: string } | null;
}

export const AiConsultantPanel: React.FC<AiConsultantPanelProps> = ({
  open,
  onClose,
  selectedNodeId = null,
  onOpenAiSettings,
  pendingExternalPrompt = null,
}) => {
  const {
    isUnlocked,
    activeCase,
    globalData,
    maskText,
    getCurrentEpochMs,
    setActiveAiProfile,
    runAiConsultantTurn,
    startNewAiConsultantSession,
    compactActiveAiConsultantSession,
    retryFailedAiConsultantMessage,
    applyAiProposal,
    applyAiProposalsBatch,
    rejectAiProposal,
    rejectAiProposalsBatch,
    applyAllPendingStandardAiProposals,
    rejectAllPendingAiProposals,
    undoAiProposal,
    undoAiProposalsBatch,
    isAiRequestRunning,
    aiRequestStartedAtMs,
    liveToolActivities,
    cancelActiveAiRequest,
    evaluateReauthRequired,
    verifyVaultMasterPassphrase,
  } = useVault();

  const [panelWidthPx, setPanelWidthPx] = useState<number>(AI_CONSULTANT_PANEL_DEFAULT_WIDTH_PX);
  const [composerHeightPx, setComposerHeightPx] = useState<number>(readStoredComposerHeightPx);
  const [liveActivityExpanded, setLiveActivityExpanded] = useState(false);
  const [inputText, setInputText] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<AiHearingPresetId | undefined>(
    undefined,
  );
  const [localPseudonymize, setLocalPseudonymize] = useState(true);
  const [cloudSessionConsentProfileId, setCloudSessionConsentProfileId] = useState<string | null>(
    null,
  );
  const [autoApplyProposals, setAutoApplyProposals] = useState(false);
  const [sending, setSending] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [pendingCloudAction, setPendingCloudAction] = useState<
    | { readonly kind: 'send'; readonly text: string; readonly presetId?: AiHearingPresetId }
    | { readonly kind: 'retry'; readonly failedMessageId: string }
    | { readonly kind: 'compact' }
    | null
  >(null);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [reauthProposalTarget, setReauthProposalTarget] = useState<{
    readonly messageId: string;
    readonly proposalId: string;
  } | null>(null);
  const [reauthPassphrase, setReauthPassphrase] = useState('');
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [logViewerOpen, setLogViewerOpen] = useState(false);
  const [sourceModeByMsgId, setSourceModeByMsgId] = useState<Readonly<Record<string, boolean>>>({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const lastAppliedExternalPromptSeqRef = useRef<number>(0);

  useEffect(() => {
    if (!pendingExternalPrompt) return;
    if (pendingExternalPrompt.seq <= lastAppliedExternalPromptSeqRef.current) return;
    lastAppliedExternalPromptSeqRef.current = pendingExternalPrompt.seq;
    const incoming = pendingExternalPrompt.text.trim();
    if (!incoming) return;
    setInputText((prev) => (prev.trim() ? `${prev}\n\n${incoming}` : incoming));
  }, [pendingExternalPrompt]);

  const handleCopyMessage = useCallback(
    async (msgId: string, rawContent: string) => {
      const res = await safeCopyToClipboard(maskText(rawContent));
      if (!res.ok) {
        setErrorMsg(res.errorMessage);
        return;
      }
      setCopiedMsgId(msgId);
      window.setTimeout(() => {
        setCopiedMsgId((current) => (current === msgId ? null : current));
      }, 1800);
    },
    [maskText],
  );

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const queueRefsByMsgId = useRef<Map<string, HTMLDivElement>>(new Map());
  const resizeDragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const localRequestStartedAtRef = useRef<number | null>(null);

  const isRunningNow = sending || isAiRequestRunning;

  useEffect(() => {
    if (!isRunningNow) {
      localRequestStartedAtRef.current = null;
      setElapsedSeconds(0);
      return;
    }
    const baseMs = aiRequestStartedAtMs ?? localRequestStartedAtRef.current ?? getCurrentEpochMs();
    localRequestStartedAtRef.current = baseMs;
    const tick = () => {
      setElapsedSeconds(Math.max(0, Math.floor((getCurrentEpochMs() - baseMs) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [isRunningNow, aiRequestStartedAtMs, getCurrentEpochMs]);

  const usableProfiles = useMemo(
    () => globalData.aiProfiles.filter((p) => p.kind !== 'browser-local-rules'),
    [globalData.aiProfiles],
  );

  const selectedProfile = useMemo(() => {
    const active = globalData.aiProfiles.find((p) => p.id === globalData.activeAiProfileId);
    if (active && active.kind !== 'browser-local-rules') return active;
    return usableProfiles[0] ?? null;
  }, [globalData.aiProfiles, globalData.activeAiProfileId, usableProfiles]);

  const isCloudProfile = selectedProfile?.kind === 'cloud-openai';
  const effectivePseudonymize = isCloudProfile ? true : localPseudonymize;

  const ensuredSessions = useMemo(() => {
    if (!activeCase) return null;
    return ensureAiConsultantSessions(activeCase, activeCase.updatedAtIso);
  }, [activeCase]);

  const activeSession = useMemo(() => {
    if (!ensuredSessions) return null;
    return (
      ensuredSessions.sessions.find((s) => s.sessionId === ensuredSessions.activeSessionId) ??
      ensuredSessions.sessions[0] ??
      null
    );
  }, [ensuredSessions]);

  const thread: readonly AiConsultantThreadMessage[] = useMemo(
    () => activeSession?.messages ?? [],
    [activeSession?.messages],
  );

  const composerProfileOptions = useMemo<readonly AiComposerProfileOption[]>(
    () =>
      usableProfiles.map((p) => ({
        id: p.id,
        label: p.label,
        model: p.model,
        isLocal: p.kind === 'local-openai',
      })),
    [usableProfiles],
  );

  const pendingStickySummary = useMemo(() => {
    let totalPendingCount = 0;
    let standardPendingCount = 0;
    let explicitPendingCount = 0;
    let destructivePendingCount = 0;
    let latestQueueMessageId: string | null = null;
    const countMap = new Map<string, { label: string; count: number }>();

    for (const msg of thread) {
      if (msg.role !== 'assistant' || !msg.proposals) continue;
      for (const rec of msg.proposals) {
        if (rec.status !== 'pending') continue;
        totalPendingCount += 1;
        latestQueueMessageId = msg.id;
        if (rec.proposal.safetyTier === 'destructive-soft-delete') {
          destructivePendingCount += 1;
        } else if (rec.proposal.safetyTier === 'explicit-approval-required') {
          explicitPendingCount += 1;
        } else {
          standardPendingCount += 1;
        }
        const meta = resolveProposalGroupMeta(rec.proposal);
        const existing = countMap.get(meta.groupKey);
        if (existing) {
          existing.count += 1;
        } else {
          countMap.set(meta.groupKey, { label: meta.groupLabel, count: 1 });
        }
      }
    }

    const kindBreakdown: readonly AiProposalKindCountEntry[] = [...countMap.entries()].map(
      ([key, val]) => ({ key, label: val.label, count: val.count }),
    );
    return {
      totalPendingCount,
      standardPendingCount,
      explicitPendingCount,
      destructivePendingCount,
      kindBreakdown,
      latestQueueMessageId,
    };
  }, [thread]);

  const sessionLengthStatus = useMemo(() => {
    const res = aiConsultantToolEngine.evaluateSessionLengthStatus(
      thread.map((m) => ({
        content: m.content,
        ...(m.deliveryStatus ? { deliveryStatus: m.deliveryStatus } : {}),
      })),
    );
    return res.ok ? res.value : null;
  }, [thread]);

  const guardResult = useMemo(() => {
    const res = FLOW_POLICY.evaluateActionPreconditions({
      action: 'ai-consultant',
      isVaultUnlocked: isUnlocked,
      hasActiveCase: Boolean(activeCase),
      hasRegisteredLlmProfile: Boolean(selectedProfile),
    });
    return res.ok ? res.value : null;
  }, [isUnlocked, activeCase, selectedProfile]);

  const isSendBlocked = Boolean(guardResult && !guardResult.allowed);

  useEffect(() => {
    if (open && (thread.length > 0 || sending)) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, thread.length, sending]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!resizeDragRef.current) return;
      const delta = resizeDragRef.current.startX - e.clientX;
      setPanelWidthPx(
        aiConsultantToolEngine.computePanelWidth(resizeDragRef.current.startWidth + delta),
      );
    };
    const handlePointerUp = () => {
      resizeDragRef.current = null;
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  const executeSend = useCallback(
    (text: string, presetId?: AiHearingPresetId, cloudApproved = false) => {
      const trimmed = text.trim();
      if (!trimmed || !selectedProfile || isSendBlocked) return;
      // Clear composer immediately and defer AI turn until next paint frame
      setInputText('');
      setSending(true);
      setErrorMsg(null);
      const dispatch = () => {
        void (async () => {
          try {
            const res = await runAiConsultantTurn({
              userMessage: trimmed,
              profileId: selectedProfile.id,
              ...(presetId ? { presetId } : {}),
              ...(selectedNodeId ? { selectedNodeId } : {}),
              pseudonymizeBeforeSend: effectivePseudonymize,
              cloudSendApproved: cloudApproved,
              autoApplyProposals,
            });
            if (!res.ok) {
              if (res.error.code === 'ABORTED') {
                setInfoMsg('AI応答を中断しました。');
              } else {
                setErrorMsg(res.error.message);
              }
            }
          } finally {
            setSending(false);
          }
        })();
      };
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(dispatch);
      } else {
        dispatch();
      }
    },
    [
      selectedProfile,
      isSendBlocked,
      runAiConsultantTurn,
      selectedNodeId,
      effectivePseudonymize,
      autoApplyProposals,
    ],
  );

  const handleRequestSend = useCallback(
    (text: string, presetId?: AiHearingPresetId) => {
      const trimmed = text.trim();
      if (!trimmed || isSendBlocked || !selectedProfile) return;
      if (isCloudProfile && cloudSessionConsentProfileId !== selectedProfile.id) {
        setSelectedPresetId(presetId);
        setPendingCloudAction({ kind: 'send', text: trimmed, ...(presetId ? { presetId } : {}) });
        return;
      }
      executeSend(trimmed, presetId, isCloudProfile);
    },
    [isSendBlocked, selectedProfile, isCloudProfile, cloudSessionConsentProfileId, executeSend],
  );

  const executeRetryFailed = useCallback(
    async (failedMessageId: string, cloudApproved: boolean) => {
      if (isSendBlocked || !selectedProfile) return;
      setSending(true);
      setErrorMsg(null);
      try {
        const res = await retryFailedAiConsultantMessage(failedMessageId, {
          profileId: selectedProfile.id,
          ...(selectedPresetId ? { presetId: selectedPresetId } : {}),
          ...(selectedNodeId ? { selectedNodeId } : {}),
          pseudonymizeBeforeSend: effectivePseudonymize,
          cloudSendApproved: cloudApproved,
          autoApplyProposals,
        });
        if (!res.ok) {
          if (res.error.code === 'ABORTED') {
            setInfoMsg('AI応答を中断しました。');
          } else {
            setErrorMsg(res.error.message);
          }
        }
      } finally {
        setSending(false);
      }
    },
    [
      isSendBlocked,
      selectedProfile,
      retryFailedAiConsultantMessage,
      selectedPresetId,
      selectedNodeId,
      effectivePseudonymize,
      autoApplyProposals,
    ],
  );

  const handleRetryFailed = useCallback(
    async (failedMessageId: string) => {
      if (isSendBlocked || !selectedProfile) return;
      if (isCloudProfile && cloudSessionConsentProfileId !== selectedProfile.id) {
        setPendingCloudAction({ kind: 'retry', failedMessageId });
        return;
      }
      await executeRetryFailed(failedMessageId, isCloudProfile);
    },
    [
      isSendBlocked,
      selectedProfile,
      isCloudProfile,
      cloudSessionConsentProfileId,
      executeRetryFailed,
    ],
  );

  const handleStartNewSession = useCallback(async () => {
    await startNewAiConsultantSession();
    setErrorMsg(null);
    setInfoMsg('現在の相談をログへアーカイブし、新しい相談を開始しました。');
  }, [startNewAiConsultantSession]);

  const executeCompactSession = useCallback(
    async (cloudApproved: boolean) => {
      setCompacting(true);
      setErrorMsg(null);
      setInfoMsg(null);
      try {
        const res = await compactActiveAiConsultantSession({
          ...(selectedProfile ? { profileId: selectedProfile.id } : {}),
          pseudonymizeBeforeSend: effectivePseudonymize,
          cloudSendApproved: cloudApproved,
        });
        if (!res.ok) {
          setErrorMsg(res.error.message);
          return;
        }
        setInfoMsg(
          res.value.method === 'llm'
            ? '会話を要約して新しい相談セッションへ引き継ぎました。'
            : '定型フォールバック要約で新しい相談セッションへ引き継ぎました。',
        );
      } finally {
        setCompacting(false);
      }
    },
    [compactActiveAiConsultantSession, selectedProfile, effectivePseudonymize],
  );

  const handleCompactSession = useCallback(async () => {
    if (selectedProfile && isCloudProfile && cloudSessionConsentProfileId !== selectedProfile.id) {
      setPendingCloudAction({ kind: 'compact' });
      return;
    }
    await executeCompactSession(Boolean(selectedProfile && isCloudProfile));
  }, [selectedProfile, isCloudProfile, cloudSessionConsentProfileId, executeCompactSession]);

  const handleApplyOne = async (
    messageId: string,
    proposalId: string,
    safetyTier?: AiWriteProposal['safetyTier'],
  ) => {
    if (safetyTier === 'destructive-soft-delete' && evaluateReauthRequired()) {
      setReauthProposalTarget({ messageId, proposalId });
      setReauthPassphrase('');
      setReauthError(null);
      return;
    }
    setBusyProposalId(proposalId);
    setErrorMsg(null);
    try {
      const res = await applyAiProposal(messageId, proposalId);
      if (!res.ok) setErrorMsg(res.error.message);
    } finally {
      setBusyProposalId(null);
    }
  };

  const persistComposerHeight = useCallback((nextHeightPx: number) => {
    const viewportCap = typeof window !== 'undefined' ? window.innerHeight : undefined;
    const clamped = aiConsultantToolEngine.computeComposerHeightPx(nextHeightPx, viewportCap);
    setComposerHeightPx(clamped);
    try {
      window.localStorage.setItem(
        WORKSPACE_PREF_STORAGE_KEYS.AI_COMPOSER_HEIGHT_PX,
        String(clamped),
      );
    } catch {
      console.warn('入力欄の高さ設定をブラウザに保存できませんでした。');
    }
  }, []);

  const handleBatchApplyIds = async (messageId: string, proposalIds: readonly string[]) => {
    if (proposalIds.length === 0) return;
    setBusyProposalId(`batch_${messageId}`);
    setErrorMsg(null);
    try {
      const res = await applyAiProposalsBatch(messageId, proposalIds);
      if (!res.ok) {
        setErrorMsg(res.error.message);
      } else {
        setInfoMsg(`${res.value}件の提案をまとめて反映しました。`);
      }
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleBatchRejectIds = async (messageId: string, proposalIds: readonly string[]) => {
    if (proposalIds.length === 0) return;
    setBusyProposalId(`batch_${messageId}`);
    setErrorMsg(null);
    try {
      await rejectAiProposalsBatch(messageId, proposalIds);
      setInfoMsg(`${proposalIds.length}件の提案を却下しました。`);
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleBatchUndoIds = async (messageId: string, proposalIds: readonly string[]) => {
    if (proposalIds.length === 0) return;
    setBusyProposalId(`batch_${messageId}`);
    setErrorMsg(null);
    try {
      const res = await undoAiProposalsBatch(messageId, proposalIds);
      if (!res.ok) {
        setErrorMsg(res.error.message);
      } else {
        setInfoMsg(`${res.value}件の反映を取り消しました。`);
      }
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleApproveAllStandard = async () => {
    setBusyProposalId('batch_all_pending');
    setErrorMsg(null);
    try {
      const res = await applyAllPendingStandardAiProposals();
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      const skipSuffix =
        res.value.skippedCount > 0 ? `（個別承認必須など ${res.value.skippedCount}件は保留）` : '';
      setInfoMsg(`${res.value.appliedCount}件の標準提案を一括反映しました${skipSuffix}。`);
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleRejectAllPending = async () => {
    setBusyProposalId('batch_all_pending');
    setErrorMsg(null);
    try {
      const rejectedCount = await rejectAllPendingAiProposals();
      setInfoMsg(`未承認の提案 ${rejectedCount}件をすべて却下しました。`);
    } finally {
      setBusyProposalId(null);
    }
  };

  const handleJumpToLatestQueue = () => {
    const targetId = pendingStickySummary.latestQueueMessageId;
    if (!targetId) return;
    queueRefsByMsgId.current.get(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleUndoOne = async (messageId: string, proposalId: string) => {
    setBusyProposalId(proposalId);
    setErrorMsg(null);
    try {
      const res = await undoAiProposal(messageId, proposalId);
      if (!res.ok) setErrorMsg(res.error.message);
    } finally {
      setBusyProposalId(null);
    }
  };

  const toQueueItemViewModel = useCallback(
    (
      messageId: string,
      rec: AiConsultantProposalRecord,
      declaredTempIds: ReadonlySet<string>,
    ): AiProposalQueueItemViewModel => {
      const meta = resolveProposalGroupMeta(rec.proposal);
      const previewLines = renderProposalPreviewLines(rec.proposal, maskText);
      const payload = rec.proposal.payload;
      const isTempIdDependent = Boolean(
        (payload.kind === 'connect-edge' &&
          (declaredTempIds.has(payload.fromNodeId) || declaredTempIds.has(payload.toNodeId))) ||
          (payload.kind === 'create-node' &&
            ((payload.connectToNodeId !== undefined &&
              declaredTempIds.has(payload.connectToNodeId)) ||
              (payload.involvedActorIds ?? []).some((aid) => declaredTempIds.has(aid)))) ||
          (payload.kind === 'create-law-node' &&
            payload.connectToNodeId !== undefined &&
            declaredTempIds.has(payload.connectToNodeId)) ||
          (payload.kind === 'update-node' &&
            (declaredTempIds.has(payload.targetNodeId) ||
              (payload.involvedActorIds ?? []).some((aid) => declaredTempIds.has(aid)))),
      );
      const detailLines: string[] = previewLines.map((line) => line.text);
      if (
        (payload.kind === 'create-node' || payload.kind === 'update-node') &&
        detailLines.length === 0
      ) {
        if (payload.description?.trim()) {
          detailLines.push(maskText(payload.description.trim().slice(0, 140)));
        }
        if (payload.occurredAt?.trim()) {
          detailLines.push(`発生日時: ${payload.occurredAt.trim()}`);
        }
        if (payload.endDateYmd?.trim()) {
          detailLines.push(`終了日: ${payload.endDateYmd.trim()}`);
        }
      }
      const payloadReason =
        'reason' in payload && typeof payload.reason === 'string' && payload.reason.trim()
          ? maskText(payload.reason.trim())
          : undefined;
      return {
        proposalId: rec.proposal.proposalId,
        messageId,
        toolName: rec.proposal.toolName,
        safetyTier: rec.proposal.safetyTier,
        status: rec.status,
        kindBadgeLabel: describeProposalBadge(rec.proposal),
        groupKey: meta.groupKey,
        groupLabel: meta.groupLabel,
        summary: maskText(rec.proposal.summary),
        detailLines,
        ...(payloadReason ? { reason: payloadReason } : {}),
        requiresReauth:
          rec.proposal.safetyTier === 'destructive-soft-delete' && evaluateReauthRequired(),
        canUndo: rec.status === 'applied' && Boolean(rec.undoRef),
        isTempIdDependent,
      };
    },
    [maskText, evaluateReauthRequired],
  );

  if (!open) return null;

  const composerRows = Math.max(2, Math.min(12, Math.round(composerHeightPx / 24)));

  const drawerHeaderActions = (
    <div className="flex items-center gap-1">
      <UiButton
        variant="ghost"
        size="sm"
        leadingIcon={<MessageSquarePlus className="h-4 w-4" />}
        ariaLabel="新規相談を開始"
        title="現在の相談をアーカイブして新しい相談を開始"
        onClick={() => void handleStartNewSession()}
      >
        <span className="hidden sm:inline">新規</span>
      </UiButton>
      <UiButton
        variant="ghost"
        size="sm"
        leadingIcon={<History className="h-4 w-4" />}
        ariaLabel="相談履歴一覧を開く"
        title="全セッションの相談ログを閲覧・検索・出力"
        onClick={() => setLogViewerOpen(true)}
      >
        <span className="hidden sm:inline">履歴</span>
      </UiButton>
    </div>
  );

  const drawerFooter = (
    <div className="-mx-3.5 -my-2.5 flex flex-col">
      {pendingCloudAction && selectedProfile ? (
        <div className="space-y-2 border-b border-amber-300 bg-amber-50 p-3 text-xs dark:border-amber-800 dark:bg-amber-950/70">
          <div className="font-bold text-amber-950 dark:text-amber-100">
            外部クラウドAIへの仮名化送信確認
          </div>
          <p className="text-[11px] leading-relaxed text-amber-900 dark:text-amber-200">
            送信先：<code className="font-mono">{selectedProfile.baseUrl}</code>（モデル:{' '}
            <code className="font-mono">{selectedProfile.model}</code>）。仮名化を強制適用したうえで
            {pendingCloudAction.kind === 'compact'
              ? '引き継ぎ要約（Compaction）を実行します。'
              : pendingCloudAction.kind === 'retry'
                ? '失敗メッセージを再送信します。'
                : '送信します。'}
          </p>
          <div className="flex flex-wrap justify-end gap-1.5">
            <UiButton variant="secondary" size="sm" onClick={() => setPendingCloudAction(null)}>
              キャンセル
            </UiButton>
            <UiButton
              variant="primary"
              size="sm"
              onClick={() => {
                const action = pendingCloudAction;
                setPendingCloudAction(null);
                if (action.kind === 'send') {
                  executeSend(action.text, action.presetId ?? selectedPresetId, true);
                  return;
                }
                if (action.kind === 'retry') {
                  void executeRetryFailed(action.failedMessageId, true);
                  return;
                }
                void executeCompactSession(true);
              }}
            >
              1回のみ承認送信
            </UiButton>
            <UiButton
              variant="accent"
              size="sm"
              onClick={() => {
                const action = pendingCloudAction;
                setCloudSessionConsentProfileId(selectedProfile.id);
                setPendingCloudAction(null);
                if (action.kind === 'send') {
                  executeSend(action.text, action.presetId ?? selectedPresetId, true);
                  return;
                }
                if (action.kind === 'retry') {
                  void executeRetryFailed(action.failedMessageId, true);
                  return;
                }
                void executeCompactSession(true);
              }}
            >
              セッション中許可
            </UiButton>
          </div>
        </div>
      ) : null}

      <AiPendingProposalsStickyBar
        totalPendingCount={pendingStickySummary.totalPendingCount}
        standardPendingCount={pendingStickySummary.standardPendingCount}
        explicitPendingCount={pendingStickySummary.explicitPendingCount}
        destructivePendingCount={pendingStickySummary.destructivePendingCount}
        kindBreakdown={pendingStickySummary.kindBreakdown}
        isBatchApplying={busyProposalId === 'batch_all_pending'}
        onApproveAllStandard={() => void handleApproveAllStandard()}
        onRejectAllPending={() => void handleRejectAllPending()}
        onJumpToLatestQueue={handleJumpToLatestQueue}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleRequestSend(inputText, selectedPresetId);
        }}
        className="shrink-0 bg-white dark:bg-slate-900"
      >
        <AiComposerResizeHandle
          heightPx={composerHeightPx}
          minHeightPx={AI_COMPOSER_MIN_HEIGHT_PX}
          maxHeightPx={AI_COMPOSER_MAX_HEIGHT_PX}
          onResizeHeight={persistComposerHeight}
          onResetHeight={() => persistComposerHeight(AI_COMPOSER_DEFAULT_HEIGHT_PX)}
        />
        <div className="space-y-1.5 px-2.5 pb-2">
          <div className="flex items-end gap-1.5">
            <UiTextArea
              ariaLabel="AIへの相談メッセージ"
              rows={composerRows}
              disabled={isSendBlocked}
              value={inputText}
              onChange={setInputText}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleRequestSend(inputText, selectedPresetId);
                }
              }}
              placeholder={
                isSendBlocked
                  ? 'LLMプロファイル登録後に相談を開始できます...'
                  : '操作方法を質問・状況を相談・条文をe-Gov確認・ノード整理を依頼...'
              }
              className="flex-1"
            />
            {isRunningNow ? (
              <UiIconButton
                variant="danger"
                size="md"
                icon={<Square className="h-4 w-4 fill-current" />}
                ariaLabel="AI応答を中断"
                title="AI応答を中断"
                onClick={cancelActiveAiRequest}
              />
            ) : (
              <UiIconButton
                variant="primary"
                size="md"
                type="submit"
                disabled={isSendBlocked || !inputText.trim()}
                icon={<Send className="h-4 w-4" />}
                ariaLabel="送信"
                title="送信"
              />
            )}
          </div>
          <AiComposerSettingsBar
            profiles={composerProfileOptions}
            selectedProfileId={selectedProfile?.id ?? ''}
            isCloudProfile={isCloudProfile}
            pseudonymizeBeforeSend={effectivePseudonymize}
            autoApplyProposals={autoApplyProposals}
            popoverZIndex={WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover}
            disabled={isRunningNow}
            onSelectProfile={(profileId) => {
              setCloudSessionConsentProfileId(null);
              void setActiveAiProfile(profileId);
            }}
            onOpenAiSettings={() => onOpenAiSettings?.()}
            onChangePseudonymize={(next) => {
              setLocalPseudonymize(isCloudProfile ? true : next);
            }}
            onChangeAutoApply={setAutoApplyProposals}
          />
          <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ChevronDown className="h-3 w-3" /> Shift+Enter で改行
            </span>
            <span>
              {ensuredSessions ? `全${ensuredSessions.sessions.length}セッション · ` : ''}
              E2EE金庫に保管
            </span>
          </div>
        </div>
      </form>
    </div>
  );

  return (
    <>
      <UiDrawerPanel
        open={open}
        side="right"
        layer="middle"
        title="AI相談・整理"
        subtitle="e-Gov連携"
        widthPx={panelWidthPx}
        onClose={onClose}
        headerActions={drawerHeaderActions}
        footer={drawerFooter}
        testId="ai-consultant-drawer"
        className="relative"
      >
        {/* biome-ignore lint/a11y/useSemanticElements: interactive panel resize handle contains GripVertical icon child */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-valuenow={panelWidthPx}
          aria-valuemin={320}
          aria-valuemax={720}
          aria-label="AI相談パネル幅を調整"
          title="ドラッグまたは左右キーでパネル幅を調整"
          tabIndex={0}
          onPointerDown={(e) => {
            resizeDragRef.current = { startX: e.clientX, startWidth: panelWidthPx };
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              setPanelWidthPx((prev) => aiConsultantToolEngine.computePanelWidth(prev + 24));
            } else if (e.key === 'ArrowRight') {
              setPanelWidthPx((prev) => aiConsultantToolEngine.computePanelWidth(prev - 24));
            }
          }}
          className="absolute bottom-0 left-0 top-0 hidden w-2.5 cursor-col-resize items-center justify-center bg-transparent hover:bg-sky-500/20 focus:bg-sky-500/30 focus:outline-none lg:flex"
        >
          <GripVertical className="h-3 w-3 text-slate-400" />
        </div>

        <div className="space-y-3 text-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-brand dark:text-sky-300">
            <Bot className="h-4 w-4 shrink-0" />
            <span>客観的事実の整理・根拠確認</span>
          </div>

          <UiNoticeBanner
            tone="info"
            title="免責（弁護士法72条）"
            message="事実整理・証跡収集・e-Gov原本参照の補助です。法的判断や代理助言ではありません。"
          />

          {guardResult && !guardResult.allowed ? (
            <UiNoticeBanner
              tone="warn"
              title="この機能は現在利用できません"
              message={guardResult.reason ?? '実行前提条件が満たされていません。'}
              actionLabel={
                onOpenAiSettings
                  ? (guardResult.remediation?.label ?? '設定画面で登録する')
                  : undefined
              }
              onAction={onOpenAiSettings}
            />
          ) : null}

          {activeSession?.handoffSummary ? (
            <details className="rounded-lg border border-sky-200 bg-sky-50/70 p-2.5 text-[11px] dark:border-sky-800 dark:bg-sky-950/30">
              <summary className="cursor-pointer select-none font-semibold text-sky-900 dark:text-sky-200">
                前の相談セッションからの引き継ぎ要点
              </summary>
              <div className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-300">
                {maskText(activeSession.handoffSummary)}
              </div>
            </details>
          ) : null}

          {sessionLengthStatus?.shouldRecommendCompaction ? (
            <UiNoticeBanner
              tone="warn"
              title="セッション長目安を超過"
              message={`${sessionLengthStatus.messageCount}件 / ${sessionLengthStatus.totalChars.toLocaleString()}文字（目安 ${sessionLengthStatus.messageThreshold}件・${sessionLengthStatus.charThreshold.toLocaleString()}文字）。回答精度維持のため、要点を引き継いだ新セッションへの移行をおすすめします。`}
              actionLabel={compacting ? '要約・引き継ぎ中...' : '要点を引き継いで新しい相談を開始'}
              onAction={() => {
                if (!compacting && !sending) {
                  void handleCompactSession();
                }
              }}
            />
          ) : null}

          {thread.length === 0 ? (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-500">ヒアリングを開始</div>
              {PRESETS.map((preset) => (
                <UiSurfaceCard
                  key={preset.id}
                  padding="sm"
                  interactive={!(sending || isSendBlocked)}
                  dimmed={sending || isSendBlocked}
                  onClick={() => {
                    if (sending || isSendBlocked) return;
                    setSelectedPresetId(preset.id);
                    handleRequestSend(preset.starterUserMessage, preset.id);
                  }}
                >
                  <div className="space-y-0.5 text-left">
                    <div className="flex items-center gap-1.5 font-semibold text-brand dark:text-sky-300">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span>{preset.label}</span>
                    </div>
                    <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                      {preset.description}
                    </p>
                  </div>
                </UiSurfaceCard>
              ))}
            </div>
          ) : null}

          {thread.map((msg) => {
            const isUser = msg.role === 'user';
            const isPending = isUser && msg.deliveryStatus === 'sending';
            const isFailed = isUser && msg.deliveryStatus === 'failed';
            return (
              <div
                key={msg.id}
                className={`space-y-2 rounded-lg border p-2.5 ${
                  isUser
                    ? isFailed
                      ? 'ml-6 border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-100'
                      : 'ml-6 border-brand bg-brand text-white'
                    : 'mr-2 border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950'
                }`}
              >
                {isUser ? (
                  <div className="space-y-1.5">
                    <div className="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">
                      {maskText(msg.content)}
                    </div>
                    <div className="flex justify-end">
                      <UiButton
                        variant={isFailed ? 'secondary' : 'ghost'}
                        size="sm"
                        leadingIcon={
                          copiedMsgId === msg.id ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )
                        }
                        ariaLabel="発言をコピー"
                        onClick={() => void handleCopyMessage(msg.id, msg.content)}
                        className={isFailed ? '' : 'text-white hover:bg-white/20'}
                      >
                        {copiedMsgId === msg.id ? 'コピー済' : 'コピー'}
                      </UiButton>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200/80 pb-1.5 dark:border-slate-800">
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        AI回答
                      </span>
                      <div className="flex items-center gap-1">
                        <UiButton
                          variant="secondary"
                          size="sm"
                          leadingIcon={
                            sourceModeByMsgId[msg.id] ? (
                              <Eye className="h-3 w-3" />
                            ) : (
                              <Code2 className="h-3 w-3" />
                            )
                          }
                          ariaLabel={
                            sourceModeByMsgId[msg.id]
                              ? 'プレビュー表示へ切替'
                              : 'Markdownソース表示へ切替'
                          }
                          onClick={() =>
                            setSourceModeByMsgId((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                          }
                        >
                          {sourceModeByMsgId[msg.id] ? 'プレビュー' : 'ソース'}
                        </UiButton>
                        <UiButton
                          variant="secondary"
                          size="sm"
                          leadingIcon={
                            copiedMsgId === msg.id ? (
                              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )
                          }
                          ariaLabel="回答をクリップボードにコピー"
                          onClick={() => void handleCopyMessage(msg.id, msg.content)}
                        >
                          {copiedMsgId === msg.id ? 'コピー済' : 'コピー'}
                        </UiButton>
                      </div>
                    </div>
                    {sourceModeByMsgId[msg.id] ? (
                      <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded border border-slate-200 bg-white p-2 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                        {maskText(msg.content)}
                      </pre>
                    ) : (
                      <SafeMarkdownContent markdown={maskText(msg.content)} />
                    )}
                  </div>
                )}

                {isPending ? (
                  <div className="font-mono text-[10px] opacity-80">送信済 · AI応答待ち...</div>
                ) : null}

                {isFailed ? (
                  <div className="space-y-1.5 border-t border-rose-200 pt-1.5 text-[11px] dark:border-rose-800">
                    <div className="text-rose-800 dark:text-rose-200">
                      送信失敗：{maskText(msg.deliveryError ?? 'AI応答の取得に失敗しました。')}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <UiButton
                        variant="primary"
                        size="sm"
                        disabled={sending || isSendBlocked}
                        leadingIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={() => void handleRetryFailed(msg.id)}
                      >
                        再送信
                      </UiButton>
                      <UiButton
                        variant="secondary"
                        size="sm"
                        onClick={() => setInputText(msg.content)}
                      >
                        入力欄へ戻す
                      </UiButton>
                    </div>
                  </div>
                ) : null}

                {!isUser &&
                ((msg.egovVerifiedLawIds && msg.egovVerifiedLawIds.length > 0) ||
                  (msg.residualPiiWarningCount ?? 0) > 0) ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {msg.egovVerifiedLawIds?.map((lawId) => (
                      <UiBadge key={lawId} label={`e-Gov確認済: ${lawId}`} tone="success" />
                    ))}
                    {(msg.residualPiiWarningCount ?? 0) > 0 ? (
                      <UiBadge label={`残存PII検知 ${msg.residualPiiWarningCount}件`} tone="warn" />
                    ) : null}
                  </div>
                ) : null}

                {!isUser && msg.toolTrace && msg.toolTrace.length > 0 ? (
                  <details className="border-t border-slate-200 pt-1.5 text-[11px] dark:border-slate-800">
                    <summary className="flex cursor-pointer select-none items-center gap-1 font-medium text-slate-600 dark:text-slate-400">
                      <ChevronRight className="h-3 w-3" />
                      <span>ツール実行ログ（{msg.toolTrace.length}件）</span>
                    </summary>
                    <div className="mt-1.5 space-y-1 pl-2">
                      {msg.toolTrace.map((t) => (
                        <div
                          key={t.callId}
                          className="font-mono text-[10px] text-slate-600 dark:text-slate-400"
                        >
                          <span
                            className={
                              t.status === 'rejected'
                                ? 'text-red-600 dark:text-red-400'
                                : t.status === 'proposed'
                                  ? 'text-sky-700 dark:text-sky-300'
                                  : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            [{t.status}]
                          </span>{' '}
                          {t.toolName}: {maskText(t.summary)}
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}

                {!isUser && msg.proposals && msg.proposals.length > 0 ? (
                  <div
                    ref={(el) => {
                      if (el) {
                        queueRefsByMsgId.current.set(msg.id, el);
                      } else {
                        queueRefsByMsgId.current.delete(msg.id);
                      }
                    }}
                    className="border-t border-slate-200 pt-2 dark:border-slate-800"
                  >
                    <AiProposalBatchQueueView
                      messageId={msg.id}
                      items={(() => {
                        const declaredTempIds = new Set<string>();
                        for (const r of msg.proposals) {
                          const pl = r.proposal.payload;
                          if (
                            (pl.kind === 'create-node' || pl.kind === 'create-law-node') &&
                            pl.tempId
                          ) {
                            declaredTempIds.add(pl.tempId);
                          }
                        }
                        return msg.proposals.map((rec) =>
                          toQueueItemViewModel(msg.id, rec, declaredTempIds),
                        );
                      })()}
                      groupingThreshold={AI_PROPOSAL_GROUPING_THRESHOLD}
                      busyProposalId={busyProposalId}
                      isBatchApplying={
                        busyProposalId === `batch_${msg.id}` ||
                        busyProposalId === 'batch_all_pending'
                      }
                      reauthTargetProposalId={
                        reauthProposalTarget?.messageId === msg.id
                          ? reauthProposalTarget.proposalId
                          : null
                      }
                      reauthPassphrase={reauthPassphrase}
                      reauthError={reauthError}
                      onReauthPassphraseChange={setReauthPassphrase}
                      onSubmitReauthApprove={(messageId, proposalId) => {
                        void (async () => {
                          if (!reauthPassphrase.trim()) return;
                          setBusyProposalId(proposalId);
                          setReauthError(null);
                          setErrorMsg(null);
                          try {
                            const verified = await verifyVaultMasterPassphrase(reauthPassphrase);
                            if (!verified.ok) {
                              setReauthError(verified.error.message);
                              return;
                            }
                            const res = await applyAiProposal(messageId, proposalId);
                            if (!res.ok) {
                              setReauthError(res.error.message);
                              return;
                            }
                            setReauthProposalTarget(null);
                            setReauthPassphrase('');
                          } finally {
                            setBusyProposalId(null);
                          }
                        })();
                      }}
                      onCancelReauth={() => {
                        setReauthProposalTarget(null);
                        setReauthPassphrase('');
                        setReauthError(null);
                      }}
                      onApproveOne={(messageId, proposalId) => {
                        const rec = msg.proposals?.find(
                          (p) => p.proposal.proposalId === proposalId,
                        );
                        void handleApplyOne(messageId, proposalId, rec?.proposal.safetyTier);
                      }}
                      onRejectOne={(messageId, proposalId) => {
                        void rejectAiProposal(messageId, proposalId);
                      }}
                      onUndoOne={(messageId, proposalId) => {
                        void handleUndoOne(messageId, proposalId);
                      }}
                      onApproveBatch={(messageId, proposalIds) => {
                        void handleBatchApplyIds(messageId, proposalIds);
                      }}
                      onRejectBatch={(messageId, proposalIds) => {
                        void handleBatchRejectIds(messageId, proposalIds);
                      }}
                      onUndoBatch={(messageId, proposalIds) => {
                        void handleBatchUndoIds(messageId, proposalIds);
                      }}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}

          {isRunningNow ? (
            <UiSurfaceCard
              padding="sm"
              className="border-sky-200 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/40"
            >
              <div className="space-y-2 text-xs text-sky-900 dark:text-sky-200">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>応答を生成中...</span>
                    </div>
                    <div className="font-mono text-[11px] tabular-nums text-sky-700 dark:text-sky-300">
                      経過時間: {elapsedSeconds} 秒
                      {selectedProfile?.timeoutSeconds
                        ? ` / 上限 ${selectedProfile.timeoutSeconds} 秒`
                        : ''}
                    </div>
                  </div>
                  <UiButton
                    variant="danger"
                    size="sm"
                    leadingIcon={<Square className="h-3 w-3 fill-current" />}
                    onClick={cancelActiveAiRequest}
                  >
                    中断
                  </UiButton>
                </div>
                {liveToolActivities.length > 0
                  ? (() => {
                      const hiddenCount = Math.max(
                        0,
                        liveToolActivities.length - AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT,
                      );
                      const visibleActivities = liveActivityExpanded
                        ? liveToolActivities
                        : liveToolActivities.slice(-AI_LIVE_TOOL_ACTIVITY_COMPACT_VISIBLE_COUNT);
                      return (
                        <div
                          aria-live="polite"
                          className="space-y-1 border-t border-sky-200/80 pt-1.5 dark:border-sky-800/80"
                        >
                          {hiddenCount > 0 ? (
                            <UiButton
                              variant="ghost"
                              size="sm"
                              onClick={() => setLiveActivityExpanded((v) => !v)}
                            >
                              {liveActivityExpanded
                                ? '直近5件のみ表示に戻す'
                                : `ほか ${hiddenCount}件のツール実行履歴を表示`}
                            </UiButton>
                          ) : null}
                          {visibleActivities.map((activity) => (
                            <div
                              key={activity.callId}
                              className="flex items-center gap-1.5 text-[11px] text-sky-900 dark:text-sky-100"
                            >
                              {activity.phase === 'started' ? (
                                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-sky-700 dark:text-sky-300" />
                              ) : activity.phase === 'rejected' ? (
                                <AlertTriangle className="h-3 w-3 shrink-0 text-amber-700 dark:text-amber-300" />
                              ) : (
                                <Check className="h-3 w-3 shrink-0 text-emerald-700 dark:text-emerald-400" />
                              )}
                              <span className="truncate">{maskText(activity.displayMessage)}</span>
                            </div>
                          ))}
                        </div>
                      );
                    })()
                  : null}
              </div>
            </UiSurfaceCard>
          ) : null}

          {infoMsg ? (
            <UiNoticeBanner tone="info" message={infoMsg} onDismiss={() => setInfoMsg(null)} />
          ) : null}

          {errorMsg ? (
            <UiNoticeBanner
              tone="error"
              message={maskText(errorMsg)}
              onDismiss={() => setErrorMsg(null)}
            />
          ) : null}

          <div ref={listEndRef} />
        </div>
      </UiDrawerPanel>

      <AiConsultantLogViewer open={logViewerOpen} onClose={() => setLogViewerOpen(false)} />
    </>
  );
};
