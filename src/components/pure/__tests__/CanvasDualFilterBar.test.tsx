/**
 * U-06 CanvasDualFilterBar 純粋 UI 部品単体テスト（Phase 5 Red / v2.5 Rev.4）
 * 対象ケース: U06-C01, U06-C02, U06-F01, UXL1-13（REQ-146, REQ-148, REQ-149, REQ-155, REQ-156, REQ-176, REQ-181, REQ-183, REQ-186）
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  GRAPH_EDGE_ANCHOR_MODE_CATALOG,
  GRAPH_EDGE_KIND_CATALOG,
  GRAPH_NODE_KIND_CATALOG,
} from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { CanvasDualFilterBar } from '../CanvasDualFilterBar';
import type { RelationSheetNodePickerItem } from '../canvasDualFilterBar.contract';

const SAMPLE_PICKER_NODES: readonly RelationSheetNodePickerItem[] = [
  { nodeId: 'N-1', title: '賃貸借契約の締結', kindLabel: '契約・合意' },
  { nodeId: 'N-2', title: '修繕拒否の連絡', kindLabel: 'メッセージ' },
  { nodeId: 'N-3', title: '修繕義務違反の主張', kindLabel: '主張・争点' },
];

describe('U-06 CanvasDualFilterBar (REQ-146, REQ-149, REQ-155, REQ-176, REQ-183, REQ-186)', () => {
  it('[Confirmation] U06-C01 (v2.5 Rev.4): popover モードへ一元化され、常時25ボタン展開を廃止し省スペース「絞り込み」トリガー・案A実効件数(10/11⇔11/11)・関係線件数・44px・ゼロピルを描画する', () => {
    const defaultHtml = renderToStaticMarkup(
      <CanvasDualFilterBar
        layoutMode="popover"
        filterState={{
          visibleNodeKinds: GRAPH_NODE_KIND_CATALOG.map((o) => o.value),
          visibleEdgeKinds: GRAPH_EDGE_KIND_CATALOG.map((o) => o.value),
          showActorNodesOnMap: false,
          searchQuery: '',
          focusActorId: null,
        }}
        nodeKindOptions={GRAPH_NODE_KIND_CATALOG}
        edgeKindOptions={GRAPH_EDGE_KIND_CATALOG}
        defaultAnchorMode="auto"
        anchorModeOptions={GRAPH_EDGE_ANCHOR_MODE_CATALOG}
        nodeShownCount={10}
        nodeTotalCount={10}
        edgeShownCount={5}
        edgeTotalCount={5}
        nodeScopeMode="all-filtered"
        includedNodeIds={[]}
        availableNodesForPicker={SAMPLE_PICKER_NODES}
        onChangeNodeScopeMode={vi.fn()}
        onToggleIncludedNodeId={vi.fn()}
        onSetAllIncludedNodeIds={vi.fn()}
        onToggleNodeKind={vi.fn()}
        onSetAllNodeKinds={vi.fn()}
        onToggleEdgeKind={vi.fn()}
        onSetAllEdgeKinds={vi.fn()}
        onToggleShowActorNodes={vi.fn()}
        onChangeDefaultAnchorMode={vi.fn()}
        onSearchQueryChange={vi.fn()}
        onResetFilters={vi.fn()}
      />,
    );

    expect(defaultHtml).toContain('data-filter-layout-mode="popover"');
    expect(defaultHtml).toContain('絞り込み');
    expect(defaultHtml).toContain('aria-expanded="false"');
    expect(defaultHtml).toContain('min-h-[44px]');
    // 常時 25 ボタン展開が初期 DOM に露出していないこと
    expect(defaultHtml).not.toContain('裏付け・立証');
    expect(defaultHtml).not.toContain('rounded-full');
    expect(defaultHtml).not.toMatch(/\bh-[78]\b/);

    const actorOnHtml = renderToStaticMarkup(
      <CanvasDualFilterBar
        layoutMode="popover"
        filterState={{
          visibleNodeKinds: GRAPH_NODE_KIND_CATALOG.map((o) => o.value),
          visibleEdgeKinds: GRAPH_EDGE_KIND_CATALOG.map((o) => o.value),
          showActorNodesOnMap: true,
          searchQuery: '',
          focusActorId: null,
        }}
        nodeKindOptions={GRAPH_NODE_KIND_CATALOG}
        edgeKindOptions={GRAPH_EDGE_KIND_CATALOG}
        nodeShownCount={11}
        nodeTotalCount={11}
        edgeShownCount={5}
        edgeTotalCount={5}
        nodeScopeMode="all-filtered"
        includedNodeIds={[]}
        availableNodesForPicker={SAMPLE_PICKER_NODES}
        onChangeNodeScopeMode={vi.fn()}
        onToggleIncludedNodeId={vi.fn()}
        onSetAllIncludedNodeIds={vi.fn()}
        onToggleNodeKind={vi.fn()}
        onSetAllNodeKinds={vi.fn()}
        onToggleEdgeKind={vi.fn()}
        onSetAllEdgeKinds={vi.fn()}
        onToggleShowActorNodes={vi.fn()}
        onSearchQueryChange={vi.fn()}
        onResetFilters={vi.fn()}
      />,
    );
    expect(actorOnHtml).toContain('11/11');
  });

  it('[Confirmation] U06-C02 (v2.5 案2 REQ-183): selected-only モードの選択ノード件数表示と、UiPopoverPanel 内の案2ノード範囲ピッカー・全選択/全解除・基礎部品統一を検証する', () => {
    const selectedOnlyHtml = renderToStaticMarkup(
      <CanvasDualFilterBar
        layoutMode="popover"
        filterState={{
          visibleNodeKinds: GRAPH_NODE_KIND_CATALOG.map((o) => o.value),
          visibleEdgeKinds: GRAPH_EDGE_KIND_CATALOG.map((o) => o.value),
          showActorNodesOnMap: false,
          searchQuery: '',
          focusActorId: null,
        }}
        nodeKindOptions={GRAPH_NODE_KIND_CATALOG}
        edgeKindOptions={GRAPH_EDGE_KIND_CATALOG}
        defaultAnchorMode="border-port"
        anchorModeOptions={GRAPH_EDGE_ANCHOR_MODE_CATALOG}
        nodeShownCount={2}
        nodeTotalCount={3}
        edgeShownCount={1}
        edgeTotalCount={4}
        nodeScopeMode="selected-only"
        includedNodeIds={['N-1', 'N-2']}
        availableNodesForPicker={SAMPLE_PICKER_NODES}
        onChangeNodeScopeMode={vi.fn()}
        onToggleIncludedNodeId={vi.fn()}
        onSetAllIncludedNodeIds={vi.fn()}
        onToggleNodeKind={vi.fn()}
        onSetAllNodeKinds={vi.fn()}
        onToggleEdgeKind={vi.fn()}
        onSetAllEdgeKinds={vi.fn()}
        onToggleShowActorNodes={vi.fn()}
        onChangeDefaultAnchorMode={vi.fn()}
        onSearchQueryChange={vi.fn()}
        onResetFilters={vi.fn()}
      />,
    );

    expect(selectedOnlyHtml).toContain('選択ノード');
    expect(selectedOnlyHtml).toContain('2');
    expect(selectedOnlyHtml).not.toContain('rounded-full');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/CanvasDualFilterBar.tsx'),
      'utf8',
    );
    expect(src).toContain('UiPopoverPanel');
    expect(src).toContain('UiButton');
    expect(src).toContain('UiToggle');
    expect(src).toContain('UiTextField');
    expect(src).toContain('UiSelect');
    expect(src).toContain('selected-only');
    expect(src).toContain('all-filtered');
    expect(src).toContain('onChangeNodeScopeMode');
    expect(src).toContain('onToggleIncludedNodeId');
    expect(src).toContain('onSetAllIncludedNodeIds');
    expect(src).not.toMatch(/<button\b|<input\b|<select\b|<textarea\b/);
  });

  it('[Falsification #1/#3/#5/#7/#10/#11 / UXL1-13] U06-F01 (v2.5): selected-only で 0件・大容量5000件・XSS検索・重複 visibleNodeKinds を安全に処理し、純粋部品＆基礎部品規約を満たす', () => {
    const emptySelectedHtml = renderToStaticMarkup(
      <CanvasDualFilterBar
        layoutMode="popover"
        filterState={{
          visibleNodeKinds: ['fact', 'fact', 'context', 'document', 'message'],
          visibleEdgeKinds: ['supports', 'contradicts'],
          showActorNodesOnMap: false,
          searchQuery: '[.*+?^${}()|[\\]\\]<script>alert(1)</script>',
          focusActorId: null,
        }}
        nodeKindOptions={GRAPH_NODE_KIND_CATALOG}
        edgeKindOptions={GRAPH_EDGE_KIND_CATALOG}
        nodeShownCount={0}
        nodeTotalCount={5000}
        edgeShownCount={0}
        edgeTotalCount={12000}
        nodeScopeMode="selected-only"
        includedNodeIds={[]}
        availableNodesForPicker={[]}
        onChangeNodeScopeMode={vi.fn()}
        onToggleIncludedNodeId={vi.fn()}
        onSetAllIncludedNodeIds={vi.fn()}
        onToggleNodeKind={vi.fn()}
        onSetAllNodeKinds={vi.fn()}
        onToggleEdgeKind={vi.fn()}
        onSetAllEdgeKinds={vi.fn()}
        onToggleShowActorNodes={vi.fn()}
        onSearchQueryChange={vi.fn()}
        onResetFilters={vi.fn()}
      />,
    );
    expect(emptySelectedHtml).not.toContain('<script>alert(1)</script>');
    expect(emptySelectedHtml).not.toContain('rounded-full');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/CanvasDualFilterBar.tsx'),
      'utf8',
    );
    expect(src).toContain('選択中のノードがありません');
    expect(src).not.toMatch(/rounded-full|\bh-[78]\b|#[0-9a-fA-F]{3,8}|rgba\(/);
    expect(src).not.toMatch(/window\.|document\./);
  });
});
