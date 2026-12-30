/**
 * 実装: O-05 WorkspaceUiFeedbackOrchestrator
 * 参照IF定義書: docs/interfaces/O05-workspace-ui-feedback-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type { NameDisplayMode, Result, ThemeMode } from '../domain/common/contracts';
import type { FontSizePreset, RootFontSizePx } from '../domain/config/vaultConfigPolicy.contract';
import type { ThumbnailShieldDecision } from '../domain/privacy/liveLeakGuardPolicy.contract';
import type { PseudonymRule } from '../domain/privacy/pseudonymMappingEngine.contract';
import type {
  BackgroundTaskItem,
  ConfirmDialogRequest,
  QuickActionDescriptor,
  QuickActionKind,
  TrackedTaskProgressReporter,
  WorkspaceUiFeedbackOrchestrator,
  WorkspaceUiFeedbackOrchestratorDeps,
  WorkspaceUiFeedbackState,
} from './workspaceUiFeedbackOrchestrator.contract';

const DEFAULT_TITLE = '証拠番';
const DEFAULT_TASK_LABEL = '処理中';
const DEFAULT_UNEXPECTED_ERROR = '予期せぬエラーが発生しました。';

const QUICK_ACTION_DESCRIPTORS: readonly QuickActionDescriptor[] = [
  {
    kind: 'upload-evidence',
    label: '原本証跡を登録',
    description: 'PDF・画像・音声・メールなどの原本を二重ハッシュ付で保全します。',
    destination: { kind: 'navigate', section: 'evidence', subTab: 'originals' },
  },
  {
    kind: 'new-document',
    label: '作成文書を追加',
    description: 'Markdown 文書や訴状・内容証明のドラフトを作成します。',
    destination: { kind: 'navigate', section: 'evidence', subTab: 'documents' },
  },
  {
    kind: 'import-chat',
    label: 'チャット履歴を取込',
    description: 'LINE・Slack・メール等の履歴を取込み、改変・削除差分を検証します。',
    destination: { kind: 'navigate', section: 'evidence', subTab: 'chats' },
  },
  {
    kind: 'add-timeline-event',
    label: '出来事・期限を記録',
    description: '時系列イベントや法的期限を監査履歴付で追加します。',
    destination: { kind: 'navigate', section: 'timeline', subTab: 'timeline' },
  },
  {
    kind: 'add-transaction',
    label: '入出金・通帳を登録',
    description: '支払実績・予定・通帳明細を整数円台帳へ記録します。',
    destination: { kind: 'navigate', section: 'payments', subTab: 'transactions' },
  },
  {
    kind: 'new-case',
    label: '新しい事案を作成',
    description: '独立した Case Key を持つ新規事案を作成します。',
    destination: { kind: 'open-modal', modal: 'new-case' },
  },
] as const;

function sanitizeTextIfPseudonym(
  displayMode: NameDisplayMode,
  rawText: string,
  rules: readonly PseudonymRule[],
  deps: WorkspaceUiFeedbackOrchestratorDeps,
): string {
  if (displayMode !== 'pseudonym') {
    return rawText;
  }
  const sanitized = deps.liveLeakGuardPolicy.sanitizeOperationalText(rawText, rules);
  return sanitized.ok ? sanitized.value : '処理中（仮名保護）';
}

function extractRawErrorMessage(thrown: unknown): string {
  if (thrown instanceof Error) {
    const trimmed = thrown.message.trim();
    return trimmed.length > 0 ? trimmed : DEFAULT_UNEXPECTED_ERROR;
  }
  if (typeof thrown === 'string') {
    const trimmed = thrown.trim();
    return trimmed.length > 0 ? trimmed : DEFAULT_UNEXPECTED_ERROR;
  }
  return DEFAULT_UNEXPECTED_ERROR;
}

export function createWorkspaceUiFeedbackOrchestrator(
  deps: WorkspaceUiFeedbackOrchestratorDeps,
): WorkspaceUiFeedbackOrchestrator {
  let displayMode: NameDisplayMode = deps.initialDisplayMode ?? 'real-name';
  const initialFontRes = deps.vaultConfigPolicy.validateFontSizePreset(
    deps.initialFontSize ?? 'medium-16',
  );
  let fontSize: FontSizePreset = initialFontRes.ok ? initialFontRes.value.preset : 'medium-16';
  let rootFontPx: RootFontSizePx = initialFontRes.ok ? initialFontRes.value.rootFontPx : 16;
  let theme: ThemeMode = deps.initialTheme ?? 'system';
  let activeTasks: BackgroundTaskItem[] = [];
  let pendingConfirmDialog: ConfirmDialogRequest | null = null;
  let mergedRules: readonly PseudonymRule[] = [];
  let temporarilyRevealedEvidenceIds: string[] = [];
  let quickActionSheetOpen = false;
  let pendingQuickAction: QuickActionKind | null = null;
  let trackedTaskSeq = 0;
  let safeDocumentTitle: string =
    displayMode === 'pseudonym'
      ? deps.liveLeakGuardPolicy.resolveNeutralDocumentTitle()
      : DEFAULT_TITLE;

  const getState = (): WorkspaceUiFeedbackState => ({
    displayMode,
    fontSize,
    rootFontPx,
    theme,
    activeTasks: [...activeTasks],
    pendingConfirmDialog,
    safeDocumentTitle,
    temporarilyRevealedEvidenceIds: [...temporarilyRevealedEvidenceIds],
    quickActionSheetOpen,
    pendingQuickAction,
  });

  const setNameDisplayMode = (
    mode: NameDisplayMode,
    activeCaseTitle?: string,
    nextRules?: readonly PseudonymRule[],
  ): void => {
    displayMode = mode;
    if (nextRules !== undefined) {
      mergedRules = [...nextRules];
    }
    temporarilyRevealedEvidenceIds = [];

    if (mode === 'pseudonym') {
      safeDocumentTitle = deps.liveLeakGuardPolicy.resolveNeutralDocumentTitle();
      activeTasks = activeTasks.map((task) => ({
        ...task,
        displayLabel: sanitizeTextIfPseudonym(mode, task.displayLabel, mergedRules, deps),
        errorSummary:
          task.errorSummary !== undefined
            ? sanitizeTextIfPseudonym(mode, task.errorSummary, mergedRules, deps)
            : undefined,
      }));
      return;
    }

    const trimmedTitle = activeCaseTitle?.trim();
    safeDocumentTitle = trimmedTitle ? `${trimmedTitle} - ${DEFAULT_TITLE}` : DEFAULT_TITLE;
  };

  const evaluateThumbnailShield = (
    evidenceId: string,
    mimeType: string,
    hasBurnedInRedactionPreview: boolean,
  ): ThumbnailShieldDecision => {
    if (displayMode !== 'pseudonym') {
      return { mustBlur: false, reason: null };
    }
    if (temporarilyRevealedEvidenceIds.includes(evidenceId)) {
      return { mustBlur: false, reason: null };
    }
    return deps.liveLeakGuardPolicy.evaluateThumbnailShield({
      mimeType,
      hasBurnedInRedactionPreview,
    });
  };

  const revealThumbnailTemporarily = (evidenceId: string): void => {
    if (!evidenceId.trim()) return;
    if (!temporarilyRevealedEvidenceIds.includes(evidenceId)) {
      temporarilyRevealedEvidenceIds = [...temporarilyRevealedEvidenceIds, evidenceId];
    }
  };

  const setFontSize = (preset: FontSizePreset): Result<void> => {
    const check = deps.vaultConfigPolicy.validateFontSizePreset(preset);
    if (!check.ok) {
      return check;
    }
    fontSize = check.value.preset;
    rootFontPx = check.value.rootFontPx;
    return { ok: true, value: undefined };
  };

  const setTheme = (nextTheme: ThemeMode): void => {
    theme = nextTheme;
  };

  const beginTask = (taskId: string, rawLabel: string): void => {
    const normalizedLabel = rawLabel.trim().length > 0 ? rawLabel : DEFAULT_TASK_LABEL;
    const displayLabel = sanitizeTextIfPseudonym(displayMode, normalizedLabel, mergedRules, deps);
    const nextItem: BackgroundTaskItem = {
      taskId,
      displayLabel,
      percent: null,
      status: 'running',
    };
    const existsIndex = activeTasks.findIndex((t) => t.taskId === taskId);
    if (existsIndex >= 0) {
      activeTasks = activeTasks.map((t, idx) => (idx === existsIndex ? nextItem : t));
      return;
    }
    activeTasks = [...activeTasks, nextItem];
  };

  const updateTaskProgress = (
    taskId: string,
    percent: number | null,
    counts?: { readonly processed: number; readonly total: number },
    rawLabel?: string,
  ): void => {
    const clampedPercent =
      percent === null ? null : Math.max(0, Math.min(100, Math.round(percent)));
    activeTasks = activeTasks.map((task) => {
      if (task.taskId !== taskId) return task;
      return {
        ...task,
        percent: clampedPercent,
        processedCount: counts?.processed ?? task.processedCount,
        totalCount: counts?.total ?? task.totalCount,
        displayLabel:
          rawLabel !== undefined
            ? sanitizeTextIfPseudonym(
                displayMode,
                rawLabel.trim().length > 0 ? rawLabel : DEFAULT_TASK_LABEL,
                mergedRules,
                deps,
              )
            : task.displayLabel,
      };
    });
  };

  const finishTask = (
    taskId: string,
    outcome: { readonly ok: true } | { readonly ok: false; readonly rawErrorMessage: string },
  ): void => {
    activeTasks = activeTasks.map((task) => {
      if (task.taskId !== taskId) return task;
      if (outcome.ok) {
        return {
          ...task,
          percent: 100,
          status: 'completed',
          errorSummary: undefined,
        };
      }
      return {
        ...task,
        status: 'failed',
        errorSummary: sanitizeTextIfPseudonym(
          displayMode,
          outcome.rawErrorMessage,
          mergedRules,
          deps,
        ),
      };
    });
  };

  const runTrackedTask = async <T>(
    rawLabel: string,
    executor: (reportProgress: TrackedTaskProgressReporter) => Promise<Result<T>>,
  ): Promise<Result<T>> => {
    trackedTaskSeq += 1;
    const taskId = `tracked-task-${trackedTaskSeq}`;
    const normalizedLabel = rawLabel.trim().length > 0 ? rawLabel : DEFAULT_TASK_LABEL;
    beginTask(taskId, normalizedLabel);

    const reportProgress: TrackedTaskProgressReporter = (percent, counts, rawStepLabel) => {
      updateTaskProgress(taskId, percent, counts, rawStepLabel);
    };

    try {
      const result = await executor(reportProgress);
      if (result.ok) {
        finishTask(taskId, { ok: true });
      } else {
        finishTask(taskId, { ok: false, rawErrorMessage: result.error.message });
      }
      return result;
    } catch (thrown: unknown) {
      const rawError = extractRawErrorMessage(thrown);
      const safeErrorMessage = sanitizeTextIfPseudonym(displayMode, rawError, mergedRules, deps);
      finishTask(taskId, { ok: false, rawErrorMessage: safeErrorMessage });
      return {
        ok: false,
        error: {
          code: 'EXTERNAL_IO_ERROR',
          message: safeErrorMessage,
        },
      };
    }
  };

  const dismissFinishedTasks = (): void => {
    activeTasks = activeTasks.filter((task) => task.status === 'running');
  };

  const requestConfirmation = (req: ConfirmDialogRequest): void => {
    pendingConfirmDialog = req;
  };

  const dismissConfirmation = (): void => {
    pendingConfirmDialog = null;
  };

  const listQuickActions = (): readonly QuickActionDescriptor[] =>
    QUICK_ACTION_DESCRIPTORS.map((item) => ({
      ...item,
      destination: { ...item.destination },
    }));

  const openQuickActionSheet = (): void => {
    quickActionSheetOpen = true;
  };

  const closeQuickActionSheet = (): void => {
    quickActionSheetOpen = false;
  };

  const triggerQuickAction = (kind: QuickActionKind): void => {
    pendingQuickAction = kind;
    quickActionSheetOpen = false;
  };

  const consumePendingQuickAction = (): QuickActionKind | null => {
    const current = pendingQuickAction;
    pendingQuickAction = null;
    return current;
  };

  return {
    getState,
    setNameDisplayMode,
    evaluateThumbnailShield,
    revealThumbnailTemporarily,
    setFontSize,
    setTheme,
    beginTask,
    updateTaskProgress,
    finishTask,
    runTrackedTask,
    dismissFinishedTasks,
    requestConfirmation,
    dismissConfirmation,
    listQuickActions,
    openQuickActionSheet,
    closeQuickActionSheet,
    triggerQuickAction,
    consumePendingQuickAction,
  };
}
