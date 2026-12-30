import { describe, expect, it, vi } from 'vitest';
import { vaultConfigPolicy } from '../../domain/config/vaultConfigPolicy';
import type { FontSizePreset } from '../../domain/config/vaultConfigPolicy.contract';
import { liveLeakGuardPolicy } from '../../domain/privacy/liveLeakGuardPolicy';
import type { PseudonymRule } from '../../domain/privacy/pseudonymMappingEngine.contract';
import { createWorkspaceUiFeedbackOrchestrator } from '../workspaceUiFeedbackOrchestrator';

const SAMPLE_RULES: readonly PseudonymRule[] = [
  {
    id: 'r-1',
    scope: 'case',
    sourceText: '山田太郎',
    replacementText: '甲氏',
    category: 'person',
  },
];

describe('O-05 WorkspaceUiFeedbackOrchestrator (Phase 4 Red)', () => {
  it('O05-C01: enforces neutral document title and masks operational task labels and errors in pseudonym mode', () => {
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });

    orchestrator.setNameDisplayMode('pseudonym', '山田太郎 損害賠償請求事件', SAMPLE_RULES);
    expect(orchestrator.getState().safeDocumentTitle).toBe(
      liveLeakGuardPolicy.resolveNeutralDocumentTitle(),
    );

    orchestrator.beginTask('task-ocr', '山田太郎の契約書PDFを解析中');
    orchestrator.updateTaskProgress(
      'task-ocr',
      50,
      { processed: 1, total: 2 },
      '山田太郎の2ページ目を解析中',
    );
    orchestrator.finishTask('task-ocr', {
      ok: false,
      rawErrorMessage: '山田太郎のファイル読込に失敗しました',
    });

    const task = orchestrator.getState().activeTasks.find((t) => t.taskId === 'task-ocr');
    expect(task).toBeDefined();
    expect(task?.displayLabel).not.toContain('山田太郎');
    expect(task?.displayLabel).toContain('甲氏');
    expect(task?.status).toBe('failed');
    expect(task?.errorSummary).not.toContain('山田太郎');
    expect(task?.errorSummary).toContain('甲氏');
  });

  it('O05-C02: blurs unredacted thumbnails in pseudonym mode, allows scoped temporary reveal, and resets on mode toggle', () => {
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });

    orchestrator.setNameDisplayMode('pseudonym', '事案A', SAMPLE_RULES);
    const beforeReveal = orchestrator.evaluateThumbnailShield('E-001', 'image/png', false);
    expect(beforeReveal.mustBlur).toBe(true);

    orchestrator.revealThumbnailTemporarily('E-001');
    const afterRevealTarget = orchestrator.evaluateThumbnailShield('E-001', 'image/png', false);
    const afterRevealOther = orchestrator.evaluateThumbnailShield('E-002', 'image/png', false);
    expect(afterRevealTarget.mustBlur).toBe(false);
    expect(afterRevealOther.mustBlur).toBe(true);

    orchestrator.setNameDisplayMode('real-name', '事案A', SAMPLE_RULES);
    expect(orchestrator.getState().temporarilyRevealedEvidenceIds).toHaveLength(0);

    orchestrator.setNameDisplayMode('pseudonym', '事案A', SAMPLE_RULES);
    expect(orchestrator.evaluateThumbnailShield('E-001', 'image/png', false).mustBlur).toBe(true);
  });

  it('O05-C03: updates 3-step fontSize, theme, and in-app confirm dialog without window.confirm', () => {
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });

    expect(orchestrator.setFontSize('small-14').ok).toBe(true);
    expect(orchestrator.getState().fontSize).toBe('small-14');
    expect(orchestrator.setFontSize('large-19').ok).toBe(true);
    expect(orchestrator.getState().fontSize).toBe('large-19');

    orchestrator.setTheme('dark');
    expect(orchestrator.getState().theme).toBe('dark');

    const onConfirm = vi.fn();
    orchestrator.requestConfirmation({
      title: '事案を完全消去しますか',
      description: 'Case Key を破棄すると復元できません。',
      confirmLabel: '完全消去する',
      tone: 'danger',
      onConfirm,
    });
    expect(orchestrator.getState().pendingConfirmDialog?.title).toBe('事案を完全消去しますか');

    orchestrator.dismissConfirmation();
    expect(orchestrator.getState().pendingConfirmDialog).toBeNull();
  });

  it('O05-F01: rejects invalid FontSizePreset via D-30 with INVALID_INPUT', () => {
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });

    const invalidPreset = 'huge-32' as unknown as FontSizePreset;
    const res = orchestrator.setFontSize(invalidPreset);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('INVALID_INPUT');
    }
  });

  it('O05-F02: isolates failure of one concurrent task without disturbing other running tasks', () => {
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });

    orchestrator.setNameDisplayMode('pseudonym', '事案A', SAMPLE_RULES);
    orchestrator.beginTask('task-1', '同期処理');
    orchestrator.beginTask('task-2', '山田太郎のバックアップ処理');

    orchestrator.finishTask('task-2', {
      ok: false,
      rawErrorMessage: '山田太郎の保存先でタイムアウト',
    });

    const tasks = orchestrator.getState().activeTasks;
    const t1 = tasks.find((t) => t.taskId === 'task-1');
    const t2 = tasks.find((t) => t.taskId === 'task-2');
    expect(t1?.status).toBe('running');
    expect(t2?.status).toBe('failed');
    expect(t2?.errorSummary).not.toContain('山田太郎');
  });

  it('[Confirmation] O05-C04: synchronizes fontSize and rootFontPx (14/16/19) on initialization and setFontSize', () => {
    // Arrange & Act
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
      initialFontSize: 'large-19',
    });

    // Assert initial state
    expect(orchestrator.getState().fontSize).toBe('large-19');
    expect(orchestrator.getState().rootFontPx).toBe(19);

    // Act & Assert transitions
    expect(orchestrator.setFontSize('small-14').ok).toBe(true);
    expect(orchestrator.getState().fontSize).toBe('small-14');
    expect(orchestrator.getState().rootFontPx).toBe(14);

    expect(orchestrator.setFontSize('medium-16').ok).toBe(true);
    expect(orchestrator.getState().fontSize).toBe('medium-16');
    expect(orchestrator.getState().rootFontPx).toBe(16);
  });

  it('[Confirmation] O05-C05: runTrackedTask tracks monotonic taskId, progress updates, ok/err completion with pseudonym masking, and dismissFinishedTasks preserves running tasks', async () => {
    // Arrange
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });
    orchestrator.setNameDisplayMode('pseudonym', '山田太郎 損害賠償', SAMPLE_RULES);

    // Act: successful tracked task
    const okRes = await orchestrator.runTrackedTask('山田太郎のPDF作成', async (report) => {
      report(40, { processed: 2, total: 5 }, '山田太郎の2頁目を処理中');
      const runningTask = orchestrator.getState().activeTasks[0];
      expect(runningTask?.status).toBe('running');
      expect(runningTask?.percent).toBe(40);
      expect(runningTask?.displayLabel).toContain('甲氏');
      expect(runningTask?.displayLabel).not.toContain('山田太郎');
      return { ok: true, value: 'pdf-ready' };
    });

    // Act: domain-error tracked task
    const errRes = await orchestrator.runTrackedTask('山田太郎の同期', async () => ({
      ok: false as const,
      error: { code: 'TIMEOUT' as const, message: '山田太郎の同期がタイムアウト' },
    }));

    // Assert both finished with distinct monotonic taskIds
    expect(okRes).toEqual({ ok: true, value: 'pdf-ready' });
    expect(errRes.ok).toBe(false);
    const tasksAfter = orchestrator.getState().activeTasks;
    expect(tasksAfter).toHaveLength(2);
    expect(tasksAfter[0]?.taskId).not.toBe(tasksAfter[1]?.taskId);
    expect(tasksAfter[0]?.status).toBe('completed');
    expect(tasksAfter[1]?.status).toBe('failed');
    expect(tasksAfter[1]?.errorSummary).toContain('甲氏');
    expect(tasksAfter[1]?.errorSummary).not.toContain('山田太郎');

    // Start a third running task, then dismiss finished
    orchestrator.beginTask('manual-running', '継続中タスク');
    orchestrator.dismissFinishedTasks();
    expect(orchestrator.getState().activeTasks).toHaveLength(1);
    expect(orchestrator.getState().activeTasks[0]?.taskId).toBe('manual-running');
    expect(orchestrator.getState().activeTasks[0]?.status).toBe('running');
  });

  it('[Confirmation] O05-C06: listQuickActions exposes canonical D-06 destinations and quick action sheet triggers/consumes once', () => {
    // Arrange
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });

    // Act
    const actions = orchestrator.listQuickActions();

    // Assert canonical 6 descriptors
    expect(actions.map((a) => [a.kind, a.destination])).toEqual([
      ['upload-evidence', { kind: 'navigate', section: 'evidence', subTab: 'originals' }],
      ['new-document', { kind: 'navigate', section: 'evidence', subTab: 'documents' }],
      ['import-chat', { kind: 'navigate', section: 'evidence', subTab: 'chats' }],
      ['add-timeline-event', { kind: 'navigate', section: 'timeline', subTab: 'timeline' }],
      ['add-transaction', { kind: 'navigate', section: 'payments', subTab: 'transactions' }],
      ['new-case', { kind: 'open-modal', modal: 'new-case' }],
    ]);

    // Open -> trigger -> auto-close + consume once
    expect(orchestrator.getState().quickActionSheetOpen).toBe(false);
    orchestrator.openQuickActionSheet();
    expect(orchestrator.getState().quickActionSheetOpen).toBe(true);

    orchestrator.triggerQuickAction('upload-evidence');
    expect(orchestrator.getState().quickActionSheetOpen).toBe(false);
    expect(orchestrator.getState().pendingQuickAction).toBe('upload-evidence');

    expect(orchestrator.consumePendingQuickAction()).toBe('upload-evidence');
    expect(orchestrator.getState().pendingQuickAction).toBeNull();
    expect(orchestrator.consumePendingQuickAction()).toBeNull();
  });

  it('[Falsification #1/#3] O05-F03: falls back to medium-16/16px on invalid initialFontSize and preserves state on invalid setFontSize', () => {
    // Arrange
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
      initialFontSize: 'giant-99' as unknown as FontSizePreset,
    });

    // Assert safe fallback
    expect(orchestrator.getState().fontSize).toBe('medium-16');
    expect(orchestrator.getState().rootFontPx).toBe(16);

    // Change to small-14, then attempt invalid update
    expect(orchestrator.setFontSize('small-14').ok).toBe(true);
    const badRes = orchestrator.setFontSize('bad-size' as unknown as FontSizePreset);
    expect(badRes.ok).toBe(false);
    expect(orchestrator.getState().fontSize).toBe('small-14');
    expect(orchestrator.getState().rootFontPx).toBe(14);
  });

  it('[Falsification #1/#6/#8/#11] O05-F04: runTrackedTask normalizes blank label, prevents infinite spinner on throw, and masks BOTH task.errorSummary and Result.error.message in pseudonym mode', async () => {
    // Arrange
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });
    orchestrator.setNameDisplayMode('pseudonym', '事案A', SAMPLE_RULES);

    // Act
    const res = await orchestrator.runTrackedTask('   ', async () => {
      throw new Error('山田太郎の保存処理が墜落しました');
    });

    // Assert
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('EXTERNAL_IO_ERROR');
      expect(res.error.message).not.toContain('山田太郎');
      expect(res.error.message).toContain('甲氏');
    }
    const task = orchestrator.getState().activeTasks[0];
    expect(task?.displayLabel).toBe('処理中');
    expect(task?.status).toBe('failed');
    expect(task?.errorSummary).not.toContain('山田太郎');
    expect(task?.errorSummary).toContain('甲氏');
  });

  it('[Falsification #1/#4/#5/#7] O05-F05: runTrackedTask uses fallback message on empty throw, protects concurrent running tasks on dismiss, and keeps consumePendingQuickAction idempotent', async () => {
    // Arrange
    const orchestrator = createWorkspaceUiFeedbackOrchestrator({
      liveLeakGuardPolicy,
      vaultConfigPolicy,
    });

    // Start a concurrent task that stays running
    let resolveRunning: () => void = () => undefined;
    const runningPromise = orchestrator.runTrackedTask('並行同期', async () => {
      await new Promise<void>((resolve) => {
        resolveRunning = resolve;
      });
      return { ok: true as const, value: 'done' };
    });

    // Act: throw empty string in second task
    const emptyErrRes = await orchestrator.runTrackedTask('空エラー検証', async () => {
      throw '';
    });

    // Assert fallback message
    expect(emptyErrRes.ok).toBe(false);
    if (!emptyErrRes.ok) {
      expect(emptyErrRes.error.code).toBe('EXTERNAL_IO_ERROR');
      expect(emptyErrRes.error.message).toBe('予期せぬエラーが発生しました。');
    }

    // Dismiss finished while first task is still running
    orchestrator.dismissFinishedTasks();
    expect(orchestrator.getState().activeTasks).toHaveLength(1);
    expect(orchestrator.getState().activeTasks[0]?.status).toBe('running');

    // Clean up concurrent task
    resolveRunning();
    await runningPromise;
    expect(orchestrator.getState().activeTasks[0]?.status).toBe('completed');

    // Idempotent null consumption & closeQuickActionSheet when already closed
    orchestrator.closeQuickActionSheet();
    expect(orchestrator.getState().quickActionSheetOpen).toBe(false);
    expect(orchestrator.consumePendingQuickAction()).toBeNull();
  });
});
