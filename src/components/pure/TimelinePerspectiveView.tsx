/**
 * 純粋 UI 部品 U-07: TimelinePerspectiveView (Rev.8)
 * 参照IF定義書: docs/interfaces/U07-timeline-perspective-view.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import { Calendar, Filter, Layers, MapPin, Pencil, Plus, Search } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import type {
  RelativeTemporalExpressionKind,
  Result,
  TemporalExpression,
} from '../../domain/common/contracts';
import {
  GRAPH_NODE_KIND_CATALOG,
  RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG,
  WORKSPACE_LAYER_Z_INDEX,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import {
  UiBadge,
  UiButton,
  UiCommandBar,
  UiDropdownMenu,
  UiEmptyState,
  UiNoticeBanner,
  UiPopoverPanel,
  UiSegmentedTabs,
  UiSelect,
  UiSurfaceCard,
  UiSvgClippedText,
  UiTextField,
} from '../primitives';
import { HumanFirstEntityTitle } from './HumanFirstEntityTitle';
import type {
  TimelinePerspectiveViewProps,
  TimelineTemporalAnchorOption,
} from './timelinePerspectiveView.contract';
import { UnifiedInteractiveCanvasViewport } from './UnifiedInteractiveCanvasViewport';

interface TrayTemporalDraft {
  readonly kind: RelativeTemporalExpressionKind;
  readonly lowerRefId: string;
  readonly upperRefId: string;
}

function isResultLike(value: unknown): value is Result<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'ok' in value &&
    typeof (value as { readonly ok?: unknown }).ok === 'boolean'
  );
}

export function TimelinePerspectiveView({
  activeSheetKind,
  viewModel,
  graphicalLayout,
  themeTokens,
  swimlaneGroupBy,
  swimlaneGroupByOptions,
  granularity,
  granularityOptions,
  nodeKindOptions,
  actorOptions,
  selectedKinds,
  selectedActorId,
  searchQuery,
  pinnedContextsCollapsed,
  selectedNodeId,
  zoomRange,
  relativeTemporalKindOptions = RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG,
  temporalAnchorOptions,
  onChangeSwimlaneGroupBy,
  onChangeZoomRange,
  onSelectItem,
  onTogglePinnedContexts,
  onChangeGranularity,
  onToggleKind,
  onSelectActor,
  onSearchQueryChange,
  onEditItem,
  onJumpToMap,
  onAddEvent,
  onAddContext,
  onAddDeadline,
  onSetTemporalExpression,
  onNotifyMessage,
}: TimelinePerspectiveViewProps): React.ReactElement {
  const [trayDrafts, setTrayDrafts] = useState<Readonly<Record<string, TrayTemporalDraft>>>({});
  const [activeRangeItemId, setActiveRangeItemId] = useState<string | null>(null);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);

  const datedItemsForOrder = viewModel.datedBuckets.flatMap((b) => b.items);
  const rangeItems = viewModel.rangeItems ?? [];
  const uncertaintyBands = graphicalLayout.uncertaintyBands ?? [];
  const verticalSplitRangeEntries = graphicalLayout.verticalSplitRangeEntries ?? [];
  const safeWidth = Number.isFinite(graphicalLayout.svgWidth)
    ? Math.max(320, graphicalLayout.svgWidth)
    : 960;
  const safeHeight = Number.isFinite(graphicalLayout.svgHeight)
    ? Math.max(200, graphicalLayout.svgHeight)
    : 320;
  const activeKindsSet = new Set(selectedKinds);
  const totalCount = viewModel.totalItemCount;
  const filteredCount = viewModel.filteredItemCount;
  const resolvedAxisMode =
    viewModel.axisMode ??
    graphicalLayout.axisMode ??
    (datedItemsForOrder.length > 0 || rangeItems.length > 0 ? 'calendar' : 'empty');
  const hasPlottableTimeline = resolvedAxisMode !== 'empty';
  const hasAnyItems =
    hasPlottableTimeline ||
    datedItemsForOrder.length > 0 ||
    rangeItems.length > 0 ||
    viewModel.undatedItems.length > 0 ||
    viewModel.pinnedContexts.length > 0;

  const kindLabelByKind = new Map(GRAPH_NODE_KIND_CATALOG.map((opt) => [opt.value, opt.label]));
  const derivedAnchorOptions: TimelineTemporalAnchorOption[] = (() => {
    if (temporalAnchorOptions.length > 0) {
      return [...temporalAnchorOptions];
    }
    const seen = new Set<string>();
    const options: TimelineTemporalAnchorOption[] = [];
    for (const item of [...datedItemsForOrder, ...rangeItems, ...viewModel.undatedItems]) {
      if (seen.has(item.refId)) continue;
      seen.add(item.refId);
      options.push({
        refId: item.refId,
        title: item.title,
        kindLabel: kindLabelByKind.get(item.kind) ?? item.kind,
        dateSummary: item.displayDateLabel ?? item.canonicalDateYmd ?? null,
      });
    }
    for (const ctx of viewModel.pinnedContexts) {
      if (seen.has(ctx.refId)) continue;
      seen.add(ctx.refId);
      options.push({
        refId: ctx.refId,
        title: ctx.title,
        kindLabel: kindLabelByKind.get('context') ?? '前提・背景',
        dateSummary: ctx.periodNote ?? null,
      });
    }
    return options;
  })();

  const highlightedSplitEntryIds = new Set<string>(
    activeRangeItemId
      ? (verticalSplitRangeEntries.find((entry) => entry.item.id === activeRangeItemId)
          ?.coveredEntryIds ?? [])
      : [],
  );

  const selectedEntrySummary = (() => {
    if (!selectedNodeId) return null;
    const pinned = viewModel.pinnedContexts.find((ctx) => ctx.id === selectedNodeId);
    if (pinned) {
      return {
        id: pinned.id,
        title: pinned.title,
        subtitle: pinned.periodNote ?? '前提・背景',
      };
    }
    const matched = [...datedItemsForOrder, ...rangeItems, ...viewModel.undatedItems].find(
      (item) => item.id === selectedNodeId,
    );
    if (matched) {
      return {
        id: matched.id,
        title: matched.title,
        subtitle: matched.displayDateLabel ?? matched.canonicalDateYmd ?? '時期未指定',
      };
    }
    return null;
  })();

  const getTrayDraft = (refId: string): TrayTemporalDraft =>
    trayDrafts[refId] ?? {
      kind: 'between',
      lowerRefId: '',
      upperRefId: '',
    };

  const updateTrayDraft = (refId: string, patch: Partial<TrayTemporalDraft>): void => {
    setTrayDrafts((prev) => {
      const current = prev[refId] ?? { kind: 'between', lowerRefId: '', upperRefId: '' };
      return {
        ...prev,
        [refId]: { ...current, ...patch },
      };
    });
  };

  const actorSelectOptions = [
    { value: '__all__', label: 'すべての関係者' },
    ...actorOptions.map((opt) => ({ value: opt.actorId, label: opt.displayName })),
  ];

  const activeFilterBadgeCount =
    (selectedKinds.length < nodeKindOptions.length ? 1 : 0) +
    (selectedActorId !== null ? 1 : 0) +
    (searchQuery.trim().length > 0 ? 1 : 0);

  const renderSelectedActionMiniBar = (): React.ReactElement | null => {
    if (!selectedEntrySummary) return null;
    return (
      <div
        data-timeline-selection-bar="true"
        style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud }}
        className="pointer-events-auto absolute bottom-3 left-3 flex max-w-[calc(100%-240px)] flex-wrap items-center gap-2 rounded-md border border-slate-300 bg-white/95 px-3 py-1.5 text-xs shadow-md backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
      >
        <div className="min-w-0 max-w-[260px]">
          <p
            title={selectedEntrySummary.title}
            className="truncate font-semibold text-slate-900 dark:text-slate-100"
          >
            {selectedEntrySummary.title}
          </p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {selectedEntrySummary.subtitle}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <UiButton
            variant="primary"
            size="sm"
            leadingIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onEditItem(selectedEntrySummary.id)}
          >
            編集
          </UiButton>
          <UiButton
            variant="secondary"
            size="sm"
            leadingIcon={<MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => onJumpToMap(selectedEntrySummary.id)}
          >
            関連図で表示
          </UiButton>
        </div>
      </div>
    );
  };

  const renderCommandBar = (): React.ReactElement => (
    <UiCommandBar
      ariaLabel="時系列ツールバー"
      leadingSlot={
        <div className="flex flex-wrap items-center gap-2">
          {activeSheetKind === 'timeline-swimlane' ? (
            <UiSelect
              ariaLabel="レーン分類"
              value={swimlaneGroupBy}
              options={swimlaneGroupByOptions}
              onChange={onChangeSwimlaneGroupBy}
              className="w-36"
            />
          ) : null}

          {activeSheetKind !== 'timeline-unplaced' ? (
            <UiSegmentedTabs
              ariaLabel="時間粒度"
              appearance="segmented"
              value={granularity}
              onChange={onChangeGranularity}
              options={granularityOptions.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
            />
          ) : null}

          <UiPopoverPanel
            open={filterPopoverOpen}
            onOpenChange={setFilterPopoverOpen}
            panelTitle="絞り込み"
            placement="bottom-start"
            layer="middle"
            panelWidthClassName="w-80 max-w-[calc(100vw-2rem)]"
            trigger={
              <UiButton
                variant={activeFilterBadgeCount > 0 ? 'accent' : 'secondary'}
                size="sm"
                active={filterPopoverOpen}
                ariaExpanded={filterPopoverOpen}
                leadingIcon={<Filter className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={() => setFilterPopoverOpen((prev) => !prev)}
              >
                {activeFilterBadgeCount > 0 ? `絞り込み (${activeFilterBadgeCount})` : '絞り込み'}
              </UiButton>
            }
          >
            <div className="space-y-3 text-xs">
              <UiTextField
                type="search"
                value={searchQuery}
                onChange={onSearchQueryChange}
                placeholder="出来事・前提を検索"
                ariaLabel="出来事・前提を検索"
                leadingIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
              />
              <UiSelect
                label="関係者フィルタ"
                ariaLabel="関係者フィルタ"
                value={selectedActorId ?? '__all__'}
                options={actorSelectOptions}
                onChange={(val) => onSelectActor(val === '__all__' ? null : val)}
              />
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-700 dark:text-slate-200">表示種別</p>
                <div className="flex flex-wrap gap-1">
                  {nodeKindOptions.map((opt) => {
                    const active = activeKindsSet.has(opt.value);
                    return (
                      <UiButton
                        key={opt.value}
                        variant={active ? 'primary' : 'secondary'}
                        size="sm"
                        active={active}
                        onClick={() => onToggleKind(opt.value)}
                      >
                        {opt.label}
                      </UiButton>
                    );
                  })}
                </div>
              </div>
            </div>
          </UiPopoverPanel>

          <UiPopoverPanel
            open={!pinnedContextsCollapsed}
            onOpenChange={() => onTogglePinnedContexts()}
            panelTitle={`前提事情・背景（${viewModel.pinnedContexts.length}件）`}
            placement="bottom-start"
            layer="middle"
            panelWidthClassName="w-96 max-w-[calc(100vw-2rem)]"
            trigger={
              <UiButton
                variant={!pinnedContextsCollapsed ? 'accent' : 'secondary'}
                size="sm"
                active={!pinnedContextsCollapsed}
                ariaExpanded={!pinnedContextsCollapsed}
                leadingIcon={<Layers className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={onTogglePinnedContexts}
              >
                前提事情 ({viewModel.pinnedContexts.length})
              </UiButton>
            }
          >
            {viewModel.pinnedContexts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                登録された前提事情はありません。
              </p>
            ) : (
              <div className="space-y-1.5">
                {viewModel.pinnedContexts.map((ctx) => {
                  const isSelected = selectedNodeId === ctx.id;
                  return (
                    <UiSurfaceCard
                      key={ctx.id}
                      padding="sm"
                      selected={isSelected}
                      interactive={true}
                      onClick={() => onSelectItem(ctx.id)}
                      onDoubleClick={() => onEditItem(ctx.id)}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <HumanFirstEntityTitle
                            title={ctx.title}
                            entityId={ctx.refId}
                            kindLabel={null}
                            displayMode="inline"
                            showSubtleId={false}
                          />
                          {ctx.periodNote ? (
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {ctx.periodNote}
                            </p>
                          ) : null}
                        </div>
                        <UiButton
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditItem(ctx.id);
                          }}
                        >
                          編集
                        </UiButton>
                      </div>
                    </UiSurfaceCard>
                  );
                })}
              </div>
            )}
          </UiPopoverPanel>
        </div>
      }
      trailingSlot={
        <div className="flex items-center gap-2">
          <UiBadge label={`${filteredCount}/${totalCount}件`} tone="neutral" />
          <UiDropdownMenu
            triggerLabel="追加"
            triggerAriaLabel="時系列項目を追加"
            triggerVariant="primary"
            triggerSize="sm"
            triggerIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            placement="bottom-end"
            layer="middle"
            menuWidthClassName="w-52"
            items={[
              {
                id: 'add-event',
                label: '出来事を追加',
                description: '日時・前後関係付きの事実を記録',
                onSelect: onAddEvent,
              },
              {
                id: 'add-context',
                label: '前提・背景を追加',
                description: '背景事情や継続条件を登録',
                onSelect: onAddContext,
              },
              {
                id: 'add-deadline',
                label: '期限を追加',
                description: '法定・提出・回答期限を登録',
                onSelect: onAddDeadline,
              },
            ]}
          />
        </div>
      }
    />
  );

  const renderUnplacedBoard = (): React.ReactElement => {
    if (viewModel.undatedItems.length === 0) {
      return (
        <div className="p-6">
          <UiEmptyState
            title="時期・順序未指定の項目はありません"
            description="すべての項目に日時または前後関係が設定されています。"
            icon={<Calendar className="h-5 w-5" aria-hidden="true" />}
            actions={[
              { label: '出来事を追加', primary: true, onClick: onAddEvent },
              { label: '期限を追加', onClick: onAddDeadline },
            ]}
          />
        </div>
      );
    }

    return (
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        <div className="mx-auto max-w-5xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              時期・順序未指定ボード（{viewModel.undatedItems.length}件）
            </h2>
          </div>
          <div className="space-y-2">
            {viewModel.undatedItems.map((item) => {
              const trayDraft = getTrayDraft(item.refId);
              const candidateAnchors = derivedAnchorOptions.filter(
                (opt) => opt.refId !== item.refId,
              );
              const lowerRefId = trayDraft.lowerRefId || candidateAnchors[0]?.refId || '';
              const upperRefId =
                trayDraft.upperRefId ||
                candidateAnchors.find((opt) => opt.refId !== lowerRefId)?.refId ||
                '';

              const lowerOptions = [
                { value: '', label: '基準を選択…' },
                ...candidateAnchors.map((opt) => ({
                  value: opt.refId,
                  label: `${opt.title}（${opt.kindLabel}）`,
                })),
              ];
              const upperOptions = [
                { value: '', label: '終了基準を選択…' },
                ...candidateAnchors
                  .filter((opt) => opt.refId !== lowerRefId)
                  .map((opt) => ({
                    value: opt.refId,
                    label: `${opt.title}（${opt.kindLabel}）`,
                  })),
              ];

              const handleApplyTrayTemporal = async (): Promise<void> => {
                if (trayDraft.kind === 'between') {
                  if (!lowerRefId || !upperRefId) {
                    onNotifyMessage('warn', '開始基準と終了基準の双方を選択してください。');
                    return;
                  }
                  if (lowerRefId === upperRefId) {
                    onNotifyMessage(
                      'error',
                      '開始基準と終了基準には異なる記録を選択してください。',
                    );
                    return;
                  }
                } else if (!lowerRefId) {
                  onNotifyMessage('warn', '基準となる記録を選択してください。');
                  return;
                }

                let expr: TemporalExpression;
                if (trayDraft.kind === 'between') {
                  expr = {
                    kind: 'between',
                    lower: { kind: 'entity', refId: lowerRefId },
                    upper: { kind: 'entity', refId: upperRefId },
                  };
                } else if (trayDraft.kind === 'after') {
                  expr = {
                    kind: 'after',
                    lower: { kind: 'entity', refId: lowerRefId },
                  };
                } else if (trayDraft.kind === 'before') {
                  expr = {
                    kind: 'before',
                    upper: { kind: 'entity', refId: lowerRefId },
                  };
                } else {
                  expr = {
                    kind: 'around',
                    anchor: { kind: 'entity', refId: lowerRefId },
                  };
                }

                try {
                  const res = await onSetTemporalExpression(item.refId, expr);
                  if (isResultLike(res)) {
                    if (!res.ok) {
                      onNotifyMessage('error', res.error.message);
                    } else {
                      onNotifyMessage('success', `「${item.title}」の時期を設定しました。`);
                    }
                  }
                } catch (err) {
                  const msg =
                    err instanceof Error && err.message.trim().length > 0
                      ? err.message
                      : '時期の設定中にエラーが発生しました。';
                  onNotifyMessage('error', msg);
                }
              };

              return (
                <UiSurfaceCard
                  key={item.id}
                  padding="sm"
                  selected={selectedNodeId === item.id}
                  interactive={true}
                  onClick={() => onSelectItem(item.id)}
                  onDoubleClick={() => onEditItem(item.id)}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <HumanFirstEntityTitle
                        title={item.title}
                        entityId={item.refId}
                        kindLabel={null}
                        displayMode="inline"
                        showSubtleId={true}
                      />
                      {item.inferredRangeLabel ? (
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.inferredRangeLabel}
                        </p>
                      ) : null}
                    </div>
                    {/* biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper prevents row selection click bubbling */}
                    {/* biome-ignore lint/a11y/useKeyWithClickEvents: inner UiSelect and UiButton controls handle keyboard events */}
                    <div
                      data-tray-temporal-editor={item.refId}
                      className="flex flex-wrap items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <UiSelect
                        ariaLabel={`${item.title || '無題の記録'}の相対順序・時期指定種別`}
                        value={trayDraft.kind}
                        options={relativeTemporalKindOptions}
                        onChange={(kind) => updateTrayDraft(item.refId, { kind })}
                        className="w-36"
                      />
                      <UiSelect
                        ariaLabel={`${item.title}の基準記録A`}
                        value={lowerRefId}
                        options={lowerOptions}
                        onChange={(val) => updateTrayDraft(item.refId, { lowerRefId: val })}
                        className="w-44"
                      />
                      {trayDraft.kind === 'between' ? (
                        <UiSelect
                          ariaLabel={`${item.title}の基準記録B`}
                          value={upperRefId}
                          options={upperOptions}
                          onChange={(val) => updateTrayDraft(item.refId, { upperRefId: val })}
                          className="w-44"
                        />
                      ) : null}
                      <UiButton
                        variant="primary"
                        size="sm"
                        onClick={() => void handleApplyTrayTemporal()}
                      >
                        設定
                      </UiButton>
                      <UiButton variant="secondary" size="sm" onClick={() => onEditItem(item.id)}>
                        {item.kind === 'fact' ? '編集' : '日時を設定（編集）'}
                      </UiButton>
                    </div>
                  </div>
                </UiSurfaceCard>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      data-timeline-sheet-kind={activeSheetKind}
      className="relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
      style={{
        backgroundColor: themeTokens.surfaceBg,
        color: themeTokens.primaryText,
      }}
    >
      {renderCommandBar()}

      {activeSheetKind === 'timeline-unplaced' ? (
        renderUnplacedBoard()
      ) : !hasAnyItems ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <UiEmptyState
            title="表示できる出来事や期限がまだ登録されていません"
            description="出来事・前提・期限を追加すると、この時系列シートに自動配置されます。"
            icon={<Calendar className="h-5 w-5" aria-hidden="true" />}
            actions={[
              { label: '最初の出来事を追加', primary: true, onClick: onAddEvent },
              { label: '前提・背景を追加', onClick: onAddContext },
              { label: '期限を追加', onClick: onAddDeadline },
            ]}
          />
        </div>
      ) : !hasPlottableTimeline ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <UiEmptyState
            title="日付付きの項目がまだありません"
            description="「未配置ボード」シートから日時や前後関係を設定するか、新しく出来事・期限を追加してください。"
            icon={<Calendar className="h-5 w-5" aria-hidden="true" />}
            actions={[
              { label: '出来事を追加', primary: true, onClick: onAddEvent },
              { label: '期限を追加', onClick: onAddDeadline },
            ]}
          />
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {resolvedAxisMode === 'relative-order' ? (
            <div className="shrink-0 px-3 pt-2">
              <UiNoticeBanner
                tone="info"
                message="日付未確定（前後・範囲順で表示中）：カレンダー日付が未入力でも、前後関係や範囲指定にもとづき時系列順で配置しています。"
              />
            </div>
          ) : null}

          {/* 1. スイムレーン時系列図 */}
          {activeSheetKind === 'timeline-swimlane' ? (
            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <UnifiedInteractiveCanvasViewport
                  ariaLabel="スイムレーン＋期間バー時系列タイムライン"
                  viewportTestId="timeline-swimlane-viewport"
                  panSurfaceMode="anywhere"
                  fullBleed={true}
                  contentBounds={{
                    minX: 0,
                    minY: 0,
                    width: safeWidth,
                    height: safeHeight,
                  }}
                  autoFitKey={[
                    activeSheetKind,
                    resolvedAxisMode,
                    swimlaneGroupBy,
                    zoomRange?.startRatio ?? 0,
                    zoomRange?.endRatio ?? 1,
                    granularity,
                    graphicalLayout.svgWidth,
                    graphicalLayout.svgHeight,
                    datedItemsForOrder.length,
                    uncertaintyBands.length,
                    graphicalLayout.minDateYmd ?? '',
                    graphicalLayout.maxDateYmd ?? '',
                    graphicalLayout.swimlanes.map((lane) => lane.laneId).join(','),
                  ].join('|')}
                  overlay={renderSelectedActionMiniBar()}
                >
                  <svg
                    aria-label="スイムレーン＋期間バー時系列タイムライン"
                    width={safeWidth}
                    height={safeHeight}
                    viewBox={`0 0 ${safeWidth} ${safeHeight}`}
                    className="block"
                  >
                    <title>スイムレーン＋期間バー時系列タイムライン</title>
                    <rect width={safeWidth} height={safeHeight} fill={themeTokens.surfaceBg} />

                    {graphicalLayout.swimlanes.map((lane) => (
                      <g key={lane.laneId}>
                        <rect
                          x={0}
                          y={lane.yPx}
                          width={safeWidth}
                          height={lane.heightPx}
                          fill={
                            lane.laneIndex % 2 === 0
                              ? themeTokens.swimlaneStripeEven
                              : themeTokens.swimlaneStripeOdd
                          }
                          stroke={themeTokens.gridLine}
                          strokeWidth={1}
                        />
                        <rect
                          x={0}
                          y={lane.yPx}
                          width={graphicalLayout.laneLabelWidthPx}
                          height={lane.heightPx}
                          fill={themeTokens.swimlaneHeaderBg}
                          stroke={themeTokens.surfaceBorder}
                          strokeWidth={1}
                        />
                        <UiSvgClippedText
                          text={lane.label}
                          x={10}
                          y={lane.yPx + Math.min(28, lane.heightPx / 2)}
                          maxWidthPx={Math.max(40, graphicalLayout.laneLabelWidthPx - 18)}
                          fontSizePx={12}
                          fontWeight={600}
                          fill={themeTokens.primaryText}
                          clipIdPrefix={`lane-${lane.laneId}`}
                        />
                      </g>
                    ))}

                    <line
                      x1={graphicalLayout.laneLabelWidthPx}
                      y1={28}
                      x2={safeWidth}
                      y2={28}
                      stroke={themeTokens.axisLine}
                      strokeWidth={1.5}
                    />
                    {graphicalLayout.axisTicks.map((tick) => (
                      <g key={tick.key} data-axis-tick="true">
                        <line
                          x1={tick.xPx}
                          y1={24}
                          x2={tick.xPx}
                          y2={safeHeight}
                          stroke={themeTokens.gridLine}
                          strokeDasharray="3 3"
                        />
                        <UiSvgClippedText
                          text={tick.label}
                          x={tick.xPx}
                          y={18}
                          maxWidthPx={110}
                          fontSizePx={11}
                          textAnchor="middle"
                          fill={themeTokens.axisText}
                          clipIdPrefix={`tick-${tick.key}`}
                        />
                      </g>
                    ))}

                    {graphicalLayout.gapBreaks.map((gap) => (
                      <g key={gap.id}>
                        <rect
                          x={gap.xPx}
                          y={30}
                          width={gap.widthPx}
                          height={safeHeight - 34}
                          fill={themeTokens.gapBreakFill}
                          stroke={themeTokens.gapBreakStroke}
                          strokeDasharray="4 2"
                        />
                        <UiSvgClippedText
                          text={gap.elapsedLabel}
                          x={gap.xPx + gap.widthPx / 2}
                          y={44}
                          maxWidthPx={Math.max(24, gap.widthPx - 4)}
                          fontSizePx={10}
                          textAnchor="middle"
                          fill={themeTokens.gapBreakText}
                          clipIdPrefix={`gap-${gap.id}`}
                        />
                      </g>
                    ))}

                    {graphicalLayout.ganttSpans.map((span) => {
                      const spanWidth = Math.max(48, span.widthPx);
                      return (
                        // biome-ignore lint/a11y/useSemanticElements: SVG <g> cannot be replaced with HTML button element
                        <g
                          key={span.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`${span.title}を編集`}
                          onClick={() => onSelectItem(span.id)}
                          onDoubleClick={() => onEditItem(span.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onEditItem(span.id);
                            }
                          }}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={span.startX}
                            y={span.yPx}
                            width={spanWidth}
                            height={22}
                            rx={3}
                            fill={themeTokens.ganttBarFill}
                            stroke={themeTokens.ganttBarStroke}
                            strokeWidth={1.5}
                          />
                          <UiSvgClippedText
                            text={span.title}
                            x={span.startX + 6}
                            y={span.yPx + 15}
                            maxWidthPx={Math.max(24, spanWidth - 12)}
                            fontSizePx={11}
                            fontWeight={600}
                            fill={themeTokens.ganttBarText}
                            clipIdPrefix={`gantt-${span.id}`}
                          />
                        </g>
                      );
                    })}

                    {graphicalLayout.referenceLines.map((line) => {
                      const stroke =
                        line.kind === 'today'
                          ? themeTokens.todayLineStroke
                          : line.urgency === 'overdue'
                            ? themeTokens.deadlineOverdueStroke
                            : line.urgency === 'urgent'
                              ? themeTokens.deadlineUrgentStroke
                              : themeTokens.deadlineLineStroke;
                      return (
                        <g key={line.id}>
                          <line
                            x1={line.xPx}
                            y1={28}
                            x2={line.xPx}
                            y2={safeHeight}
                            stroke={stroke}
                            strokeWidth={2}
                            strokeDasharray={line.kind === 'today' ? '5 3' : undefined}
                          />
                          <UiSvgClippedText
                            text={line.label}
                            x={line.xPx + 4}
                            y={42}
                            maxWidthPx={140}
                            fontSizePx={10}
                            fontWeight={700}
                            fill={stroke}
                            clipIdPrefix={`refline-${line.id}`}
                          />
                        </g>
                      );
                    })}

                    {graphicalLayout.crossLaneArrows.map((arrow) => (
                      <path
                        key={arrow.edgeId}
                        d={arrow.svgPathD}
                        fill="none"
                        stroke={themeTokens.edgeStrokeByKind[arrow.kind]}
                        strokeWidth={1.5}
                        opacity={0.75}
                      />
                    ))}

                    {uncertaintyBands.map((band) => {
                      const bandFill = band.hasConflict
                        ? (themeTokens.uncertaintyConflictFill ?? themeTokens.nodeCardBg)
                        : (themeTokens.uncertaintyBandFill ?? themeTokens.ganttBarFill);
                      const bandStroke = band.hasConflict
                        ? (themeTokens.uncertaintyConflictStroke ??
                          themeTokens.deadlineUrgentStroke)
                        : (themeTokens.uncertaintyBandStroke ?? themeTokens.ganttBarStroke);
                      const bandText = themeTokens.uncertaintyBandText ?? themeTokens.primaryText;
                      const bandWidth = Math.max(48, band.widthPx);
                      const bandTitle = `${band.openStart ? '← ' : ''}${band.item.title}${band.openEnd ? ' →' : ''}`;
                      const bandRange = `${band.rangeLabel}${band.hasConflict && band.conflictNote ? `（${band.conflictNote}）` : ''}`;
                      return (
                        // biome-ignore lint/a11y/useSemanticElements: SVG <g> cannot be replaced with HTML button element
                        <g
                          key={band.id}
                          data-uncertainty-band="true"
                          data-range-kind={band.rangeKind}
                          role="button"
                          tabIndex={0}
                          aria-label={`${band.item.title} ${band.rangeLabel} を選択`}
                          onClick={() => onSelectItem(band.item.id)}
                          onDoubleClick={() => onEditItem(band.item.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectItem(band.item.id);
                            }
                          }}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={band.startX}
                            y={band.yPx}
                            width={bandWidth}
                            height={band.heightPx}
                            rx={4}
                            fill={bandFill}
                            stroke={bandStroke}
                            strokeWidth={band.hasConflict ? 2 : 1.5}
                            strokeDasharray="6 4"
                          />
                          <UiSvgClippedText
                            text={bandTitle}
                            fullTooltipText={band.item.title}
                            x={band.startX + 8}
                            y={band.yPx + 15}
                            maxWidthPx={Math.max(24, bandWidth - 16)}
                            fontSizePx={11}
                            fontWeight={600}
                            fill={bandText}
                            clipIdPrefix={`band-title-${band.id}`}
                          />
                          <UiSvgClippedText
                            text={bandRange}
                            x={band.startX + 8}
                            y={band.yPx + 31}
                            maxWidthPx={Math.max(24, bandWidth - 16)}
                            fontSizePx={10}
                            fill={band.hasConflict ? bandStroke : themeTokens.mutedText}
                            clipIdPrefix={`band-range-${band.id}`}
                          />
                        </g>
                      );
                    })}

                    {graphicalLayout.swimlanes.flatMap((lane) =>
                      lane.events.map((ev) => {
                        const isSelected = selectedNodeId === ev.item.id;
                        const accent = themeTokens.nodeKindAccent[ev.item.kind];
                        const dateText =
                          ev.item.displayDateLabel ?? ev.item.canonicalDateYmd ?? '時期不明';
                        return (
                          // biome-ignore lint/a11y/useSemanticElements: SVG <g> cannot be replaced with HTML button element
                          <g
                            key={ev.item.id}
                            role="button"
                            tabIndex={0}
                            aria-label={`${dateText} ${ev.item.title} を選択`}
                            onClick={() => onSelectItem(ev.item.id)}
                            onDoubleClick={() => onEditItem(ev.item.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onSelectItem(ev.item.id);
                              }
                            }}
                            style={{ cursor: 'pointer' }}
                          >
                            <rect
                              x={ev.xPx}
                              y={ev.yPx}
                              width={ev.widthPx}
                              height={ev.heightPx}
                              rx={4}
                              fill={
                                isSelected ? themeTokens.nodeCardSelectedBg : themeTokens.nodeCardBg
                              }
                              stroke={
                                isSelected
                                  ? themeTokens.nodeCardSelectedBorder
                                  : themeTokens.nodeCardBorder
                              }
                              strokeWidth={isSelected ? 2 : 1}
                            />
                            <rect
                              x={ev.xPx}
                              y={ev.yPx}
                              width={4}
                              height={ev.heightPx}
                              rx={2}
                              fill={accent}
                            />
                            <UiSvgClippedText
                              text={dateText}
                              x={ev.xPx + 10}
                              y={ev.yPx + 18}
                              maxWidthPx={Math.max(24, ev.widthPx - 16)}
                              fontSizePx={10}
                              fill={themeTokens.mutedText}
                              clipIdPrefix={`ev-date-${ev.item.id}`}
                            />
                            <UiSvgClippedText
                              text={ev.item.title}
                              x={ev.xPx + 10}
                              y={ev.yPx + 36}
                              maxWidthPx={Math.max(24, ev.widthPx - 16)}
                              fontSizePx={11}
                              fontWeight={600}
                              fill={themeTokens.primaryText}
                              clipIdPrefix={`ev-title-${ev.item.id}`}
                            />
                          </g>
                        );
                      }),
                    )}
                  </svg>
                </UnifiedInteractiveCanvasViewport>
              </div>

              {onChangeZoomRange && graphicalLayout.densityBins.length > 0 ? (
                <div
                  className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px]"
                  style={{
                    backgroundColor: themeTokens.swimlaneHeaderBg,
                    borderColor: themeTokens.surfaceBorder,
                  }}
                >
                  <span className="text-slate-700 dark:text-slate-300">
                    {!zoomRange || (zoomRange.startRatio <= 0.001 && zoomRange.endRatio >= 0.999)
                      ? '表示範囲: 全期間'
                      : `表示範囲: ${Math.round(zoomRange.startRatio * 100)}%〜${Math.round(zoomRange.endRatio * 100)}%`}
                  </span>
                  <div className="flex items-center gap-1">
                    {zoomRange && (zoomRange.startRatio > 0.001 || zoomRange.endRatio < 0.999) ? (
                      <UiButton
                        variant="secondary"
                        size="sm"
                        onClick={() => onChangeZoomRange({ startRatio: 0, endRatio: 1 })}
                      >
                        全期間表示
                      </UiButton>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* 2. 垂直対比タイムライン */}
          {activeSheetKind === 'timeline-vertical' ? (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
              <div className="mx-auto max-w-5xl space-y-3">
                {verticalSplitRangeEntries.length > 0 ? (
                  <UiSurfaceCard padding="sm" className="border-dashed text-xs">
                    <h3 className="mb-2 font-semibold">
                      範囲指定項目（対象区間と連動・{verticalSplitRangeEntries.length}件）
                    </h3>
                    <div className="space-y-1.5">
                      {verticalSplitRangeEntries.map((rangeEntry) => {
                        const isActiveRange = activeRangeItemId === rangeEntry.item.id;
                        return (
                          <UiSurfaceCard
                            key={rangeEntry.item.id}
                            padding="sm"
                            selected={isActiveRange}
                            interactive={true}
                            onClick={() =>
                              setActiveRangeItemId((prev) =>
                                prev === rangeEntry.item.id ? null : rangeEntry.item.id,
                              )
                            }
                            onDoubleClick={() => onEditItem(rangeEntry.item.id)}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold [overflow-wrap:anywhere]">
                                  {rangeEntry.item.title}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {rangeEntry.rangeLabel}
                                  {rangeEntry.hasConflict && rangeEntry.conflictNote
                                    ? `（${rangeEntry.conflictNote}）`
                                    : ''}
                                </p>
                              </div>
                              {/* biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper prevents card selection bubbling */}
                              {/* biome-ignore lint/a11y/useKeyWithClickEvents: inner UiButton handles keyboard activation */}
                              <div
                                className="flex shrink-0 items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <UiButton
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => onEditItem(rangeEntry.item.id)}
                                >
                                  編集
                                </UiButton>
                                <UiButton
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => onJumpToMap(rangeEntry.item.id)}
                                >
                                  関連図
                                </UiButton>
                              </div>
                            </div>
                          </UiSurfaceCard>
                        );
                      })}
                    </div>
                  </UiSurfaceCard>
                ) : null}

                <div className="relative space-y-3">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px -translate-x-1/2"
                    style={{ backgroundColor: themeTokens.axisLine }}
                  />
                  {graphicalLayout.verticalSplitEntries.map((entry) => {
                    const isCoveredByActiveRange = highlightedSplitEntryIds.has(entry.item.id);
                    const isSelected = selectedNodeId === entry.item.id;
                    const cardContent = (
                      <UiSurfaceCard
                        padding="sm"
                        selected={isSelected || isCoveredByActiveRange}
                        interactive={true}
                        onClick={() => onSelectItem(entry.item.id)}
                        onDoubleClick={() => onEditItem(entry.item.id)}
                        className="text-left text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {entry.dateLabel}
                          </span>
                          {entry.elapsedGapLabel ? (
                            <UiBadge label={entry.elapsedGapLabel} tone="neutral" />
                          ) : null}
                        </div>
                        <div className="mt-1">
                          <HumanFirstEntityTitle
                            title={entry.item.title}
                            entityId={entry.item.refId}
                            kindLabel={null}
                            displayMode="inline"
                            showSubtleId={false}
                          />
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">
                          {entry.item.description}
                        </p>
                        {/* biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation wrapper prevents card selection bubbling */}
                        {/* biome-ignore lint/a11y/useKeyWithClickEvents: inner UiButton handles keyboard activation */}
                        <div className="mt-2 flex gap-1" onClick={(e) => e.stopPropagation()}>
                          <UiButton
                            variant="secondary"
                            size="sm"
                            leadingIcon={<Pencil className="h-3 w-3" aria-hidden="true" />}
                            onClick={() => onEditItem(entry.item.id)}
                          >
                            編集
                          </UiButton>
                          <UiButton
                            variant="secondary"
                            size="sm"
                            leadingIcon={<MapPin className="h-3 w-3" aria-hidden="true" />}
                            onClick={() => onJumpToMap(entry.item.id)}
                          >
                            関連図
                          </UiButton>
                        </div>
                      </UiSurfaceCard>
                    );

                    if (entry.side === 'center') {
                      return (
                        <div
                          key={entry.item.id}
                          data-split-side="center"
                          className="relative grid grid-cols-2"
                        >
                          <div className="col-span-2 mx-auto w-full max-w-md px-2">
                            {cardContent}
                          </div>
                        </div>
                      );
                    }
                    const isRight = entry.side === 'right';
                    return (
                      <div
                        key={entry.item.id}
                        data-split-side={isRight ? 'right' : 'left'}
                        className="grid grid-cols-2 gap-6"
                      >
                        <div className={isRight ? 'pointer-events-none opacity-0' : 'pr-2'}>
                          {!isRight ? cardContent : null}
                        </div>
                        <div className={!isRight ? 'pointer-events-none opacity-0' : 'pl-2'}>
                          {isRight ? cardContent : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {/* 3. 時系列一覧 */}
          {activeSheetKind === 'timeline-list' ? (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
              <div className="mx-auto max-w-5xl space-y-3">
                {viewModel.datedBuckets.map((bucket) => (
                  <UiSurfaceCard key={bucket.bucketKey} padding="none">
                    <header className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100">
                      {bucket.label}（{bucket.items.length}件）
                    </header>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {bucket.items.map((item) => {
                        const isSelected = selectedNodeId === item.id;
                        return (
                          // biome-ignore lint/a11y/noStaticElementInteractions: 行内に編集・関連図ボタンを含むため HTML button element に入れ子できず div にキーボード操作を付与する
                          <div
                            key={item.id}
                            // biome-ignore lint/a11y/noNoninteractiveTabindex: キーボードで項目選択できるようにフォーカス可能にする
                            tabIndex={0}
                            data-timeline-selected={isSelected ? 'true' : 'false'}
                            onClick={() => onSelectItem(item.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onSelectItem(item.id);
                              }
                            }}
                            onDoubleClick={() => onEditItem(item.id)}
                            className={[
                              'flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition-colors',
                              isSelected
                                ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/50',
                            ].join(' ')}
                          >
                            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-2">
                              <HumanFirstEntityTitle
                                title={item.title}
                                entityId={item.refId}
                                kindLabel={null}
                                displayMode="inline"
                                showSubtleId={false}
                              />
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {item.displayDateLabel ?? item.canonicalDateYmd}
                              </span>
                            </div>
                            {/* biome-ignore lint/a11y/noStaticElementInteractions: 子ボタン操作のクリック・キー伝播抑止ラッパー */}
                            <div
                              className="flex shrink-0 items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => e.stopPropagation()}
                            >
                              <UiButton
                                variant="secondary"
                                size="sm"
                                onClick={() => onEditItem(item.id)}
                              >
                                編集
                              </UiButton>
                              <UiButton
                                variant="secondary"
                                size="sm"
                                onClick={() => onJumpToMap(item.id)}
                              >
                                関連図
                              </UiButton>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </UiSurfaceCard>
                ))}

                {rangeItems.length > 0 ? (
                  <UiSurfaceCard padding="none" className="border-dashed">
                    <header className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100">
                      時期範囲指定（AとBの間・前後・同時期・{rangeItems.length}件）
                    </header>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {rangeItems.map((item) => (
                        // biome-ignore lint/a11y/noStaticElementInteractions: 行内に編集・関連図ボタンを含むため HTML button element に入れ子できず div にキーボード操作を付与する
                        <div
                          key={item.id}
                          // biome-ignore lint/a11y/noNoninteractiveTabindex: キーボードで項目選択できるようにフォーカス可能にする
                          tabIndex={0}
                          onClick={() => onSelectItem(item.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectItem(item.id);
                            }
                          }}
                          onDoubleClick={() => onEditItem(item.id)}
                          className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        >
                          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-2">
                            <HumanFirstEntityTitle
                              title={item.title}
                              entityId={item.refId}
                              kindLabel={null}
                              displayMode="inline"
                              showSubtleId={false}
                            />
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {item.rangeDisplayLabel ?? item.displayDateLabel ?? '時期範囲指定'}
                              {item.hasTemporalConflict && item.temporalConflictNote
                                ? `（${item.temporalConflictNote}）`
                                : ''}
                            </span>
                          </div>
                          {/* biome-ignore lint/a11y/noStaticElementInteractions: 子ボタン操作のクリック・キー伝播抑止ラッパー */}
                          <div
                            className="flex shrink-0 items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <UiButton
                              variant="secondary"
                              size="sm"
                              onClick={() => onEditItem(item.id)}
                            >
                              編集
                            </UiButton>
                            <UiButton
                              variant="secondary"
                              size="sm"
                              onClick={() => onJumpToMap(item.id)}
                            >
                              関連図
                            </UiButton>
                          </div>
                        </div>
                      ))}
                    </div>
                  </UiSurfaceCard>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
