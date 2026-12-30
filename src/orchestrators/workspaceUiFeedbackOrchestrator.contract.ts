/**
 * IF契約: O-05 WorkspaceUiFeedbackOrchestrator
 * 参照IF定義書: docs/interfaces/O05-workspace-ui-feedback-orchestrator.md
 * 所属抽象層: orchestrator (orchestrators)
 */

import type { NameDisplayMode, Result, ThemeMode } from '../domain/common/contracts';
import type {
  FontSizePreset,
  RootFontSizePx,
  VaultConfigPolicy,
} from '../domain/config/vaultConfigPolicy.contract';
import type {
  LiveLeakGuardPolicy,
  ThumbnailShieldDecision,
} from '../domain/privacy/liveLeakGuardPolicy.contract';
import type { PseudonymRule } from '../domain/privacy/pseudonymMappingEngine.contract';
import type {
  WorkspaceSectionId,
  WorkspaceSubTabId,
} from '../domain/search/vaultSearchIndexEngine.contract';

export type QuickActionKind =
  | 'upload-evidence'
  | 'new-document'
  | 'import-chat'
  | 'add-timeline-event'
  | 'add-transaction'
  | 'new-case';

export type QuickActionDestination =
  | {
      readonly kind: 'navigate';
      readonly section: WorkspaceSectionId;
      readonly subTab: WorkspaceSubTabId | null;
    }
  | {
      readonly kind: 'open-modal';
      readonly modal: 'new-case';
    };

export interface QuickActionDescriptor {
  readonly kind: QuickActionKind;
  readonly label: string;
  readonly description: string;
  readonly destination: QuickActionDestination;
}

export interface BackgroundTaskItem {
  readonly taskId: string;
  readonly displayLabel: string;
  readonly percent: number | null;
  readonly processedCount?: number;
  readonly totalCount?: number;
  readonly status: 'running' | 'completed' | 'failed';
  readonly errorSummary?: string;
}

export interface ConfirmDialogRequest {
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly tone: 'primary' | 'danger';
  readonly onConfirm: () => Promise<void> | void;
}

export interface WorkspaceUiFeedbackState {
  readonly displayMode: NameDisplayMode;
  readonly fontSize: FontSizePreset;
  readonly rootFontPx: RootFontSizePx;
  readonly theme: ThemeMode;
  readonly activeTasks: readonly BackgroundTaskItem[];
  readonly pendingConfirmDialog: ConfirmDialogRequest | null;
  readonly safeDocumentTitle: string;
  readonly temporarilyRevealedEvidenceIds: readonly string[];
  readonly quickActionSheetOpen: boolean;
  readonly pendingQuickAction: QuickActionKind | null;
}

export type TrackedTaskProgressReporter = (
  percent: number | null,
  counts?: { readonly processed: number; readonly total: number },
  rawStepLabel?: string,
) => void;

export interface WorkspaceUiFeedbackOrchestratorDeps {
  readonly liveLeakGuardPolicy: LiveLeakGuardPolicy;
  readonly vaultConfigPolicy: VaultConfigPolicy;
  readonly initialDisplayMode?: NameDisplayMode;
  readonly initialFontSize?: FontSizePreset;
  readonly initialTheme?: ThemeMode;
}

export interface WorkspaceUiFeedbackOrchestrator {
  getState(): WorkspaceUiFeedbackState;
  setNameDisplayMode(
    mode: NameDisplayMode,
    activeCaseTitle?: string,
    mergedRules?: readonly PseudonymRule[],
  ): void;
  evaluateThumbnailShield(
    evidenceId: string,
    mimeType: string,
    hasBurnedInRedactionPreview: boolean,
  ): ThumbnailShieldDecision;
  revealThumbnailTemporarily(evidenceId: string): void;
  setFontSize(preset: FontSizePreset): Result<void>;
  setTheme(theme: ThemeMode): void;
  beginTask(taskId: string, rawLabel: string): void;
  updateTaskProgress(
    taskId: string,
    percent: number | null,
    counts?: { readonly processed: number; readonly total: number },
    rawLabel?: string,
  ): void;
  finishTask(
    taskId: string,
    outcome: { readonly ok: true } | { readonly ok: false; readonly rawErrorMessage: string },
  ): void;
  runTrackedTask<T>(
    rawLabel: string,
    executor: (reportProgress: TrackedTaskProgressReporter) => Promise<Result<T>>,
  ): Promise<Result<T>>;
  dismissFinishedTasks(): void;
  requestConfirmation(req: ConfirmDialogRequest): void;
  dismissConfirmation(): void;
  listQuickActions(): readonly QuickActionDescriptor[];
  openQuickActionSheet(): void;
  closeQuickActionSheet(): void;
  triggerQuickAction(kind: QuickActionKind): void;
  consumePendingQuickAction(): QuickActionKind | null;
}
