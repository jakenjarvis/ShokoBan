/**
 * 純粋 UI 部品 U-06: CanvasDualFilterBar (Rev.4)
 * 参照IF定義書: docs/interfaces/U06-canvas-dual-filter-bar.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import { Filter, RotateCcw, Search } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import { RELATION_SHEET_NODE_SCOPE_CATALOG } from '../../domain/graph/workspaceSheetEngine.contract';
import {
  UiBadge,
  UiButton,
  UiPopoverPanel,
  UiSegmentedTabs,
  UiSelect,
  UiTextField,
  UiToggle,
} from '../primitives';
import type { CanvasDualFilterBarProps } from './canvasDualFilterBar.contract';

export function CanvasDualFilterBar({
  layoutMode,
  filterState,
  nodeKindOptions,
  edgeKindOptions,
  defaultAnchorMode,
  anchorModeOptions,
  nodeShownCount,
  nodeTotalCount,
  edgeShownCount,
  edgeTotalCount,
  nodeScopeMode,
  includedNodeIds,
  availableNodesForPicker,
  onChangeNodeScopeMode,
  onToggleIncludedNodeId,
  onSetAllIncludedNodeIds,
  onToggleNodeKind,
  onSetAllNodeKinds,
  onToggleEdgeKind,
  onSetAllEdgeKinds,
  onToggleShowActorNodes,
  onChangeDefaultAnchorMode,
  onSearchQueryChange,
  onResetFilters,
}: CanvasDualFilterBarProps): React.ReactElement {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  const effectiveVisibleNodeKinds = filterState.showActorNodesOnMap
    ? filterState.visibleNodeKinds
    : filterState.visibleNodeKinds.filter((kind) => kind !== 'actor');

  const selectedNodeKindCount = nodeKindOptions.filter((opt) =>
    effectiveVisibleNodeKinds.includes(opt.value),
  ).length;
  const totalNodeKindCount = nodeKindOptions.length;

  const selectedEdgeKindCount = edgeKindOptions.filter((opt) =>
    filterState.visibleEdgeKinds.includes(opt.value),
  ).length;
  const totalEdgeKindCount = edgeKindOptions.length;

  const allNonActorSelected = nodeKindOptions
    .filter((opt) => opt.value !== 'actor')
    .every((opt) => filterState.visibleNodeKinds.includes(opt.value));
  const allEdgesSelected = edgeKindOptions.every((opt) =>
    filterState.visibleEdgeKinds.includes(opt.value),
  );
  const isDefaultFilterState =
    !filterState.showActorNodesOnMap &&
    filterState.searchQuery.trim().length === 0 &&
    filterState.focusActorId === null &&
    allNonActorSelected &&
    allEdgesSelected &&
    nodeScopeMode === 'all-filtered';

  const activeFilterCount =
    (allNonActorSelected ? 0 : 1) +
    (allEdgesSelected ? 0 : 1) +
    (filterState.showActorNodesOnMap ? 1 : 0) +
    (filterState.searchQuery.trim().length > 0 ? 1 : 0) +
    (filterState.focusActorId !== null ? 1 : 0) +
    (nodeScopeMode === 'selected-only' ? 1 : 0);

  const includedSet = new Set(includedNodeIds);
  const normalizedPickerQuery = pickerSearch.trim().toLowerCase();
  const filteredPickerNodes =
    normalizedPickerQuery.length === 0
      ? availableNodesForPicker
      : availableNodesForPicker.filter(
          (item) =>
            item.title.toLowerCase().includes(normalizedPickerQuery) ||
            item.kindLabel.toLowerCase().includes(normalizedPickerQuery),
        );

  return (
    <section
      aria-label="ノードと関係線の絞り込みバー"
      data-filter-layout-mode={layoutMode}
      className="flex flex-wrap items-center gap-2 text-xs"
    >
      <div className="flex items-center gap-1.5 tabular-nums text-slate-600 dark:text-slate-300">
        <UiBadge label={`ノード ${nodeShownCount}/${nodeTotalCount}`} tone="neutral" />
        <UiBadge label={`関係線 ${edgeShownCount}/${edgeTotalCount}`} tone="neutral" />
        {nodeScopeMode === 'selected-only' ? (
          <UiBadge label={`選択ノード ${includedNodeIds.length}件`} tone="brand" />
        ) : null}
      </div>

      <UiTextField
        type="search"
        value={filterState.searchQuery}
        onChange={onSearchQueryChange}
        placeholder="ノード・関係線を検索"
        ariaLabel="ノード・関係線を検索"
        leadingIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
        className="w-44 sm:w-52"
      />

      <UiPopoverPanel
        open={popoverOpen}
        onOpenChange={setPopoverOpen}
        panelTitle="絞り込み・ボード表示範囲"
        placement="bottom-end"
        layer="middle"
        panelWidthClassName="w-[440px] max-w-[calc(100vw-2rem)]"
        headerActions={
          <UiButton
            variant="ghost"
            size="sm"
            disabled={isDefaultFilterState}
            leadingIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => {
              onResetFilters();
              setPopoverOpen(false);
            }}
          >
            リセット
          </UiButton>
        }
        trigger={
          <UiButton
            variant={activeFilterCount > 0 ? 'accent' : 'secondary'}
            size="sm"
            active={popoverOpen}
            ariaExpanded={popoverOpen}
            leadingIcon={<Filter className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={() => setPopoverOpen((prev) => !prev)}
          >
            {activeFilterCount > 0 ? `絞り込み (${activeFilterCount})` : '絞り込み'}
          </UiButton>
        }
      >
        <div className="space-y-4 text-xs">
          {/* シート表示範囲（案 2） */}
          <div className="space-y-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                このシートの表示対象
              </span>
              {nodeScopeMode === 'selected-only' ? (
                <UiBadge label={`選択中 ${includedNodeIds.length}件`} tone="brand" />
              ) : null}
            </div>
            <UiSegmentedTabs
              ariaLabel="シート表示対象モード"
              appearance="segmented"
              value={nodeScopeMode}
              onChange={onChangeNodeScopeMode}
              options={RELATION_SHEET_NODE_SCOPE_CATALOG.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
            />

            {nodeScopeMode === 'selected-only' ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <UiTextField
                    type="search"
                    value={pickerSearch}
                    onChange={setPickerSearch}
                    placeholder="表示するノードを検索..."
                    ariaLabel="表示対象ノードを検索"
                    className="flex-1"
                  />
                  <UiButton
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onSetAllIncludedNodeIds(availableNodesForPicker.map((item) => item.nodeId))
                    }
                  >
                    全選択
                  </UiButton>
                  <UiButton
                    variant="secondary"
                    size="sm"
                    onClick={() => onSetAllIncludedNodeIds([])}
                  >
                    全解除
                  </UiButton>
                </div>
                <div className="max-h-40 space-y-1 overflow-y-auto rounded border border-slate-200 p-2 dark:border-slate-700">
                  {includedNodeIds.length === 0 ? (
                    <p className="py-1 text-amber-700 dark:text-amber-300">
                      選択中のノードがありません（表示したいノードにチェックを入れてください）。
                    </p>
                  ) : null}
                  {filteredPickerNodes.length === 0 ? (
                    <p className="py-1 text-slate-500 dark:text-slate-400">
                      該当するノードがありません。
                    </p>
                  ) : (
                    filteredPickerNodes.map((item) => (
                      <UiToggle
                        key={item.nodeId}
                        variant="checkbox"
                        checked={includedSet.has(item.nodeId)}
                        onChange={() => onToggleIncludedNodeId(item.nodeId)}
                        label={item.title || '無題の記録'}
                        description={item.kindLabel}
                        className="w-full"
                      />
                    ))
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {/* 人物ノード表示・既定アンカー方式 */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <UiToggle
              variant="switch"
              checked={filterState.showActorNodesOnMap}
              onChange={onToggleShowActorNodes}
              label="人物ノード表示"
            />

            {anchorModeOptions && anchorModeOptions.length > 0 && onChangeDefaultAnchorMode ? (
              <UiSelect
                ariaLabel="既定アンカー方式"
                value={defaultAnchorMode ?? anchorModeOptions[0]!.value}
                options={anchorModeOptions}
                onChange={onChangeDefaultAnchorMode}
                className="w-44"
              />
            ) : null}
          </div>

          {/* ノード種別 */}
          <div className="space-y-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                ノード種別 ({selectedNodeKindCount}/{totalNodeKindCount})
              </span>
              <div className="flex items-center gap-1">
                <UiButton variant="ghost" size="sm" onClick={() => onSetAllNodeKinds(true)}>
                  全表示
                </UiButton>
                <UiButton variant="ghost" size="sm" onClick={() => onSetAllNodeKinds(false)}>
                  全非表示
                </UiButton>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {nodeKindOptions.map((option) => {
                const visible = effectiveVisibleNodeKinds.includes(option.value);
                return (
                  <UiButton
                    key={option.value}
                    variant={visible ? 'primary' : 'secondary'}
                    size="sm"
                    active={visible}
                    onClick={() => {
                      if (option.value === 'actor' && !filterState.showActorNodesOnMap) {
                        onToggleShowActorNodes(true);
                        if (!filterState.visibleNodeKinds.includes('actor')) {
                          onToggleNodeKind('actor');
                        }
                        return;
                      }
                      onToggleNodeKind(option.value);
                    }}
                  >
                    {option.label}
                  </UiButton>
                );
              })}
            </div>
          </div>

          {/* 関係線種別 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                関係線種別 ({selectedEdgeKindCount}/{totalEdgeKindCount})
              </span>
              <div className="flex items-center gap-1">
                <UiButton variant="ghost" size="sm" onClick={() => onSetAllEdgeKinds(true)}>
                  全表示
                </UiButton>
                <UiButton variant="ghost" size="sm" onClick={() => onSetAllEdgeKinds(false)}>
                  全非表示
                </UiButton>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {edgeKindOptions.map((option) => {
                const visible = filterState.visibleEdgeKinds.includes(option.value);
                return (
                  <UiButton
                    key={option.value}
                    variant={visible ? 'accent' : 'secondary'}
                    size="sm"
                    active={visible}
                    onClick={() => onToggleEdgeKind(option.value)}
                  >
                    {option.label}
                  </UiButton>
                );
              })}
            </div>
          </div>
        </div>
      </UiPopoverPanel>
    </section>
  );
}
