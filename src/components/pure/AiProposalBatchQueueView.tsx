/**
 * 実装: U-12 AiProposalBatchQueueView & AiPendingProposalsStickyBar
 * 参照IF定義書: docs/interfaces/U12-ai-proposal-batch-queue-view.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */

import {
  ArrowDown,
  Check,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiBadge, UiButton, UiSelect, UiSurfaceCard, UiTextField, UiToggle } from '../primitives';
import type { UiBadgeTone } from '../primitives/uiBadgeAndSvgText.contract';
import type {
  AiPendingProposalsStickyBarProps,
  AiProposalBatchQueueViewProps,
  AiProposalQueueItemViewModel,
} from './aiProposalBatchQueueView.contract';

interface ProposalGroupBucket {
  readonly key: string;
  readonly label: string;
  readonly isIsolated: boolean;
  readonly items: readonly AiProposalQueueItemViewModel[];
}

function groupQueueItems(
  items: readonly AiProposalQueueItemViewModel[],
): readonly ProposalGroupBucket[] {
  const buckets = new Map<
    string,
    { label: string; isIsolated: boolean; items: AiProposalQueueItemViewModel[] }
  >();
  for (const item of items) {
    const isIsolated = item.safetyTier !== 'standard-graph';
    const key = isIsolated ? `__isolated__:${item.safetyTier}` : item.groupKey;
    const label = isIsolated ? `個別承認必須・${item.groupLabel}` : item.groupLabel;
    const existing = buckets.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      buckets.set(key, { label, isIsolated, items: [item] });
    }
  }
  const ordered = Array.from(buckets.entries()).map(([key, bucket]) => ({
    key,
    label: bucket.label,
    isIsolated: bucket.isIsolated,
    items: bucket.items,
  }));
  ordered.sort((a, b) => Number(a.isIsolated) - Number(b.isIsolated));
  return ordered;
}

function statusLabelOf(status: AiProposalQueueItemViewModel['status']): string {
  switch (status) {
    case 'applied':
      return '反映済';
    case 'rejected':
      return '却下';
    case 'undone':
      return '取消済';
    default:
      return '未確認';
  }
}

function statusToneOf(status: AiProposalQueueItemViewModel['status']): UiBadgeTone {
  switch (status) {
    case 'applied':
      return 'success';
    case 'rejected':
      return 'neutral';
    case 'undone':
      return 'warn';
    default:
      return 'brand';
  }
}

export function AiProposalBatchQueueView({
  messageId,
  items,
  groupingThreshold,
  busyProposalId,
  isBatchApplying,
  reauthTargetProposalId,
  reauthPassphrase,
  reauthError,
  onReauthPassphraseChange,
  onSubmitReauthApprove,
  onCancelReauth,
  onApproveOne,
  onRejectOne,
  onUndoOne,
  onApproveBatch,
  onRejectBatch,
  onUndoBatch,
}: AiProposalBatchQueueViewProps) {
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [expandedRowIds, setExpandedRowIds] = useState<ReadonlySet<string>>(() => new Set());
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [groupFilterKey, setGroupFilterKey] = useState<string>('all');

  const allGroups = useMemo(() => groupQueueItems(items), [items]);
  const filterOptions = useMemo(
    () => allGroups.map((g) => ({ key: g.key, label: g.label, count: g.items.length })),
    [allGroups],
  );
  const visibleItems = useMemo(
    () =>
      groupFilterKey === 'all'
        ? items
        : (allGroups.find((g) => g.key === groupFilterKey)?.items ?? items),
    [allGroups, groupFilterKey, items],
  );

  const pendingStandardIds = useMemo(
    () =>
      items
        .filter((it) => it.status === 'pending' && it.safetyTier === 'standard-graph')
        .map((it) => it.proposalId),
    [items],
  );
  const visiblePendingStandardIds = useMemo(
    () =>
      visibleItems
        .filter((it) => it.status === 'pending' && it.safetyTier === 'standard-graph')
        .map((it) => it.proposalId),
    [visibleItems],
  );
  const pendingAllIds = useMemo(
    () => items.filter((it) => it.status === 'pending').map((it) => it.proposalId),
    [items],
  );
  const appliedUndoableIds = useMemo(
    () => items.filter((it) => it.status === 'applied' && it.canUndo).map((it) => it.proposalId),
    [items],
  );
  const selectedStandardIds = useMemo(
    () => pendingStandardIds.filter((id) => selectedIds.has(id)),
    [pendingStandardIds, selectedIds],
  );

  const shouldGroup = visibleItems.length >= groupingThreshold;
  const groups = useMemo(() => groupQueueItems(visibleItems), [visibleItems]);
  const allVisibleSelected =
    visiblePendingStandardIds.length > 0 &&
    visiblePendingStandardIds.every((id) => selectedIds.has(id));
  const collapsibleGroupKeys = useMemo(
    () => groups.filter((g) => !g.isIsolated).map((g) => g.key),
    [groups],
  );
  const allGroupsExpanded =
    collapsibleGroupKeys.length > 0 && collapsibleGroupKeys.every((k) => expandedGroupKeys.has(k));
  const explicitCount = useMemo(
    () =>
      items.filter(
        (it) => it.status === 'pending' && it.safetyTier === 'explicit-approval-required',
      ).length,
    [items],
  );
  const destructiveCount = useMemo(
    () =>
      items.filter((it) => it.status === 'pending' && it.safetyTier === 'destructive-soft-delete')
        .length,
    [items],
  );

  if (items.length === 0) {
    return null;
  }

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRowExpanded = (id: string) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroupExpanded = (key: string) => {
    setExpandedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectGroup = (ids: readonly string[]) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const everySelected = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (everySelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    toggleSelectGroup(visiblePendingStandardIds);
  };

  const toggleExpandAll = () => {
    if (shouldGroup) {
      setExpandedGroupKeys(allGroupsExpanded ? new Set() : new Set(collapsibleGroupKeys));
    } else {
      const allRowsExpanded =
        visibleItems.length > 0 && visibleItems.every((it) => expandedRowIds.has(it.proposalId));
      setExpandedRowIds(
        allRowsExpanded ? new Set() : new Set(visibleItems.map((it) => it.proposalId)),
      );
    }
  };

  const filterSelectOptions = [
    { value: 'all', label: `すべて (${items.length})` },
    ...filterOptions.map((opt) => ({
      value: opt.key,
      label: `${opt.label} (${opt.count})`,
    })),
  ];

  const renderActionBar = (position: 'top' | 'bottom') => (
    <div
      data-testid={`proposal-action-bar-${position}`}
      style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer }}
      className={`sticky flex flex-wrap items-center justify-between gap-1.5 bg-slate-50/95 px-2.5 py-1.5 text-xs backdrop-blur dark:bg-slate-900/95 ${
        position === 'top'
          ? 'top-0 border-b border-slate-200 dark:border-slate-700'
          : 'bottom-0 border-t border-slate-200 dark:border-slate-700'
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-slate-600 dark:text-slate-300">
        <UiBadge label={`通常${pendingStandardIds.length}件`} tone="neutral" />
        {explicitCount > 0 ? <UiBadge label={`個別確認${explicitCount}件`} tone="warn" /> : null}
        {destructiveCount > 0 ? (
          <UiBadge label={`削除${destructiveCount}件`} tone="danger" />
        ) : null}
        {position === 'top' && filterOptions.length >= 2 ? (
          <UiSelect
            ariaLabel="提案種別フィルタ"
            value={groupFilterKey}
            options={filterSelectOptions}
            onChange={setGroupFilterKey}
            className="w-40"
          />
        ) : null}
        {position === 'top' && visiblePendingStandardIds.length > 0 ? (
          <UiButton variant="secondary" size="sm" onClick={toggleSelectAllVisible}>
            {allVisibleSelected ? '全解除' : '全選択'}
          </UiButton>
        ) : null}
        {position === 'top' && visibleItems.length > 0 ? (
          <UiButton variant="secondary" size="sm" onClick={toggleExpandAll}>
            {allGroupsExpanded ? 'すべて折りたたむ' : 'すべて展開'}
          </UiButton>
        ) : null}
        {appliedUndoableIds.length >= 2 && onUndoBatch ? (
          <UiButton
            variant="secondary"
            size="sm"
            disabled={isBatchApplying}
            leadingIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onUndoBatch(messageId, appliedUndoableIds)}
          >
            まとめて取り消す ({appliedUndoableIds.length})
          </UiButton>
        ) : null}
      </div>

      {pendingAllIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {pendingStandardIds.length > 0 ? (
            <>
              <UiButton
                variant="secondary"
                size="sm"
                disabled={isBatchApplying || selectedStandardIds.length === 0}
                onClick={() => onApproveBatch(messageId, selectedStandardIds)}
              >
                選択中を反映 ({selectedStandardIds.length})
              </UiButton>
              <UiButton
                variant="secondary"
                size="sm"
                disabled={isBatchApplying || selectedStandardIds.length === 0}
                onClick={() => onRejectBatch(messageId, selectedStandardIds)}
              >
                選択中を却下 ({selectedStandardIds.length})
              </UiButton>
              <UiButton
                variant="primary"
                size="sm"
                disabled={isBatchApplying}
                leadingIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => onApproveBatch(messageId, pendingStandardIds)}
              >
                すべて反映 ({pendingStandardIds.length})
              </UiButton>
            </>
          ) : null}
          <UiButton
            variant="secondary"
            size="sm"
            disabled={isBatchApplying}
            onClick={() => onRejectBatch(messageId, pendingAllIds)}
          >
            すべて却下
          </UiButton>
        </div>
      ) : null}
    </div>
  );

  const renderItemRow = (item: AiProposalQueueItemViewModel) => {
    const isRowExpanded = expandedRowIds.has(item.proposalId);
    const isBusy = busyProposalId === item.proposalId || isBatchApplying;
    const isStandard = item.safetyTier === 'standard-graph';
    const isReauthOpen = reauthTargetProposalId === item.proposalId;
    const truncatedSummary =
      item.summary.length > 120 ? `${item.summary.slice(0, 119)}…` : item.summary;

    return (
      <div
        key={item.proposalId}
        data-proposal-id={item.proposalId}
        className="border-b border-slate-100 last:border-b-0 dark:border-slate-800"
      >
        <div className="flex min-h-[44px] items-center gap-1.5 px-2 py-1 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50">
          {isStandard && item.status === 'pending' ? (
            <UiToggle
              variant="checkbox"
              checked={selectedIds.has(item.proposalId)}
              onChange={() => toggleSelected(item.proposalId)}
              label=""
              className="shrink-0"
            />
          ) : (
            <span className="inline-block w-6 shrink-0" aria-hidden="true" />
          )}

          <UiButton
            variant="ghost"
            size="sm"
            ariaExpanded={isRowExpanded}
            onClick={() => toggleRowExpanded(item.proposalId)}
            leadingIcon={
              isRowExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              )
            }
            className="min-w-0 flex-1 justify-start text-left"
          >
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <UiBadge label={item.kindBadgeLabel} tone="neutral" />
              {!isStandard ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 text-rose-700 dark:text-rose-300">
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  個別承認必須
                </span>
              ) : null}
              <span className="min-w-0 truncate">{truncatedSummary}</span>
            </span>
          </UiButton>

          <UiBadge label={statusLabelOf(item.status)} tone={statusToneOf(item.status)} />

          {item.status === 'pending' ? (
            <div className="flex shrink-0 items-center gap-1">
              <UiButton
                variant="primary"
                size="sm"
                disabled={isBusy}
                onClick={() => onApproveOne(messageId, item.proposalId)}
              >
                承認
              </UiButton>
              <UiButton
                variant="secondary"
                size="sm"
                disabled={isBusy}
                onClick={() => onRejectOne(messageId, item.proposalId)}
              >
                却下
              </UiButton>
            </div>
          ) : null}

          {item.status === 'applied' && item.canUndo ? (
            <UiButton
              variant="secondary"
              size="sm"
              disabled={isBusy}
              leadingIcon={<RotateCcw className="h-3 w-3" aria-hidden="true" />}
              onClick={() => onUndoOne(messageId, item.proposalId)}
            >
              戻す
            </UiButton>
          ) : null}
        </div>

        {isRowExpanded ? (
          <div className="space-y-1 border-t border-slate-100 bg-slate-50/70 px-8 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
            <p className="font-medium text-slate-800 [overflow-wrap:anywhere] dark:text-slate-100">
              {item.summary}
            </p>
            {(() => {
              const seen = new Map<string, number>();
              return item.detailLines.map((line) => {
                const count = (seen.get(line) ?? 0) + 1;
                seen.set(line, count);
                return (
                  <p
                    key={`${item.proposalId}:${line}:${count}`}
                    className="[overflow-wrap:anywhere]"
                  >
                    {line}
                  </p>
                );
              });
            })()}
            {item.reason ? (
              <p className="text-slate-500 dark:text-slate-400">理由: {item.reason}</p>
            ) : null}
          </div>
        ) : null}

        {isReauthOpen ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-rose-200 bg-rose-50 px-3 py-2 text-xs dark:border-rose-800 dark:bg-rose-950/40">
            <UiTextField
              type="password"
              value={reauthPassphrase}
              onChange={onReauthPassphraseChange}
              placeholder="マスターパスフレーズを入力"
              ariaLabel="マスターパスフレーズを入力"
              error={reauthError ?? undefined}
              className="min-w-[180px] flex-1"
            />
            <UiButton
              variant="danger"
              size="sm"
              onClick={() => onSubmitReauthApprove(messageId, item.proposalId)}
            >
              確認して実行
            </UiButton>
            <UiButton variant="secondary" size="sm" onClick={onCancelReauth}>
              キャンセル
            </UiButton>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <UiSurfaceCard padding="none" testId="ai-proposal-batch-queue" className="mt-2">
      {renderActionBar('top')}
      <div className="max-h-[340px] overflow-y-auto overscroll-contain">
        {!shouldGroup
          ? visibleItems.map(renderItemRow)
          : groups.map((group) => {
              const isOpen = group.isIsolated || expandedGroupKeys.has(group.key);
              const groupPendingStandardIds = group.items
                .filter((it) => it.status === 'pending' && it.safetyTier === 'standard-graph')
                .map((it) => it.proposalId);
              const allGroupSelected =
                groupPendingStandardIds.length > 0 &&
                groupPendingStandardIds.every((id) => selectedIds.has(id));
              return (
                <div
                  key={group.key}
                  className="border-b border-slate-200 last:border-b-0 dark:border-slate-700"
                >
                  <div
                    className={`flex min-h-[44px] items-center justify-between gap-2 px-2.5 py-1 text-xs ${
                      group.isIsolated
                        ? 'bg-rose-50/70 text-rose-900 dark:bg-rose-950/30 dark:text-rose-200'
                        : 'bg-slate-100/70 text-slate-800 dark:bg-slate-800/70 dark:text-slate-200'
                    }`}
                  >
                    <UiButton
                      variant="ghost"
                      size="sm"
                      ariaExpanded={isOpen}
                      leadingIcon={
                        isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )
                      }
                      onClick={() => toggleGroupExpanded(group.key)}
                      className="min-w-0 flex-1 justify-start text-left"
                    >
                      {group.label} ({group.items.length}件)
                    </UiButton>
                    {!group.isIsolated && groupPendingStandardIds.length > 0 ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <UiButton
                          variant="secondary"
                          size="sm"
                          onClick={() => toggleSelectGroup(groupPendingStandardIds)}
                        >
                          {allGroupSelected ? 'グループ解除' : 'グループ選択'}
                        </UiButton>
                        <UiButton
                          variant="accent"
                          size="sm"
                          disabled={isBatchApplying}
                          onClick={() => onApproveBatch(messageId, groupPendingStandardIds)}
                        >
                          このグループを反映
                        </UiButton>
                      </div>
                    ) : null}
                  </div>
                  {isOpen ? <div>{group.items.map(renderItemRow)}</div> : null}
                </div>
              );
            })}
      </div>
      {visibleItems.length >= 4 ? renderActionBar('bottom') : null}
    </UiSurfaceCard>
  );
}

export function AiPendingProposalsStickyBar({
  totalPendingCount,
  standardPendingCount,
  explicitPendingCount,
  destructivePendingCount,
  kindBreakdown,
  isBatchApplying,
  onApproveAllStandard,
  onRejectAllPending,
  onJumpToLatestQueue,
}: AiPendingProposalsStickyBarProps) {
  const [confirmRejectAll, setConfirmRejectAll] = useState(false);

  if (totalPendingCount <= 0) {
    return null;
  }

  return (
    <div
      data-testid="ai-pending-proposals-sticky-bar"
      className="flex flex-wrap items-center justify-between gap-2 border-t border-indigo-200 bg-indigo-50/95 px-3 py-1.5 text-xs text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/90 dark:text-indigo-100"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="font-semibold">未確認提案 {totalPendingCount} 件</span>
        {kindBreakdown.slice(0, 4).map((entry) => (
          <UiBadge key={entry.key} label={`${entry.label} ${entry.count}`} tone="brand" />
        ))}
        {explicitPendingCount > 0 || destructivePendingCount > 0 ? (
          <UiBadge
            label={`個別承認必須 ${explicitPendingCount + destructivePendingCount} 件`}
            tone="danger"
          />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <UiButton
          variant="secondary"
          size="sm"
          leadingIcon={<ArrowDown className="h-3 w-3" aria-hidden="true" />}
          onClick={onJumpToLatestQueue}
        >
          一覧へ移動
        </UiButton>
        {standardPendingCount > 0 && !confirmRejectAll ? (
          <UiButton
            variant="primary"
            size="sm"
            disabled={isBatchApplying}
            leadingIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={onApproveAllStandard}
          >
            未承認をすべて反映 ({standardPendingCount})
          </UiButton>
        ) : null}
        {confirmRejectAll ? (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
              {totalPendingCount}件を却下しますか？
            </span>
            <UiButton variant="secondary" size="sm" onClick={() => setConfirmRejectAll(false)}>
              キャンセル
            </UiButton>
            <UiButton
              variant="danger"
              size="sm"
              disabled={isBatchApplying}
              onClick={() => {
                setConfirmRejectAll(false);
                onRejectAllPending();
              }}
            >
              却下を確定
            </UiButton>
          </div>
        ) : (
          <UiButton
            variant="secondary"
            size="sm"
            disabled={isBatchApplying}
            leadingIcon={<X className="h-3 w-3" aria-hidden="true" />}
            onClick={() => setConfirmRejectAll(true)}
          >
            すべて却下
          </UiButton>
        )}
      </div>
    </div>
  );
}
