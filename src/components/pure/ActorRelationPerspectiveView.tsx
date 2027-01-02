/**
 * 純粋 UI 部品 U-08: ActorRelationPerspectiveView (Rev.7)
 * 参照IF定義書: docs/interfaces/U08-actor-relation-perspective-view.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import { AlertTriangle, Download, PanelLeft, PanelRight, Plus, Search, Users } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import {
  UiBadge,
  UiButton,
  UiCommandBar,
  UiDropdownMenu,
  UiEmptyState,
  UiIconButton,
  UiNoticeBanner,
  UiSurfaceCard,
  UiSvgClippedText,
  UiTextField,
} from '../primitives';
import type { ActorRelationPerspectiveViewProps } from './actorRelationPerspectiveView.contract';
import { UnifiedInteractiveCanvasViewport } from './UnifiedInteractiveCanvasViewport';

export function ActorRelationPerspectiveView({
  activeSheetKind,
  viewModel,
  graphicalLayout,
  themeTokens,
  collapsedBranchIds = [],
  searchQuery = '',
  onToggleBranchCollapse,
  onSearchQueryChange,
  onSelectActor,
  onEditActor,
  onAddActor,
  onAddActorRelation,
  onEditRelation,
  onOpenActivityItem,
  onExportOrgChart,
}: ActorRelationPerspectiveViewProps): React.ReactElement {
  const [hoveredActorId, setHoveredActorId] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{
    readonly row: string;
    readonly col: string;
  } | null>(null);
  const [directoryOpen, setDirectoryOpen] = useState(true);
  const [dossierOpen, setDossierOpen] = useState(true);

  const collapsedSet = new Set(collapsedBranchIds);
  const orphanSet = new Set(viewModel.orphanActorIds);
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredDirectoryActors = normalizedQuery
    ? viewModel.actors.filter((a) =>
        `${a.displayName} ${a.roleLabel} ${a.kindLabel} ${a.actorId}`
          .toLowerCase()
          .includes(normalizedQuery),
      )
    : viewModel.actors;
  const selectedActor =
    viewModel.actors.find((a) => a.actorId === viewModel.selectedActorId) ?? null;

  return (
    <div
      data-actor-sheet-kind={activeSheetKind}
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
      style={{
        backgroundColor: themeTokens.surfaceBg,
        color: themeTokens.primaryText,
      }}
    >
      <UiCommandBar
        ariaLabel="人物・組織ツールバー"
        leadingSlot={
          <div className="flex flex-wrap items-center gap-2">
            <UiIconButton
              variant={directoryOpen ? 'accent' : 'secondary'}
              size="sm"
              active={directoryOpen}
              icon={<PanelLeft className="h-4 w-4" aria-hidden="true" />}
              ariaLabel="関係者一覧パネルを切替"
              onClick={() => setDirectoryOpen((prev) => !prev)}
            />
            {onSearchQueryChange ? (
              <UiTextField
                type="search"
                value={searchQuery}
                onChange={onSearchQueryChange}
                placeholder="人物・組織を検索"
                ariaLabel="人物・組織を検索"
                leadingIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                className="w-44"
              />
            ) : null}
          </div>
        }
        trailingSlot={
          <div className="flex flex-wrap items-center gap-1.5">
            {onExportOrgChart ? (
              <UiDropdownMenu
                triggerLabel="書き出し"
                triggerAriaLabel="組織図を書き出し"
                triggerVariant="secondary"
                triggerSize="sm"
                triggerIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
                disabled={viewModel.actors.length === 0}
                placement="bottom-end"
                layer="middle"
                menuWidthClassName="w-44"
                items={(['svg', 'png', 'pdf', 'mermaid'] as const).map((fmt) => ({
                  id: fmt,
                  label: fmt === 'mermaid' ? 'Mermaid形式' : `${fmt.toUpperCase()}形式`,
                  onSelect: () => onExportOrgChart(fmt),
                }))}
              />
            ) : null}
            <UiButton
              variant="primary"
              size="sm"
              leadingIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onAddActor}
            >
              人物を追加
            </UiButton>
            <UiButton
              variant="secondary"
              size="sm"
              onClick={() => onAddActorRelation(viewModel.selectedActorId ?? undefined)}
            >
              関係を追加
            </UiButton>
            <UiIconButton
              variant={dossierOpen ? 'accent' : 'secondary'}
              size="sm"
              active={dossierOpen}
              icon={<PanelRight className="h-4 w-4" aria-hidden="true" />}
              ariaLabel="人物詳細パネルを切替"
              onClick={() => setDossierOpen((prev) => !prev)}
            />
          </div>
        }
      />

      {viewModel.actors.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <UiEmptyState
            title="人物・組織がまだ登録されていません"
            description="最初の人物や組織を登録すると、組織図や相関図が表示されます。"
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            actions={[{ label: '最初の人物を登録', primary: true, onClick: onAddActor }]}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {directoryOpen ? (
            <aside
              data-actor-directory="true"
              className="flex w-56 shrink-0 flex-col gap-2 overflow-hidden border-r border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-1">
                <h3 className="truncate font-semibold text-slate-900 dark:text-slate-100">
                  関係者一覧（{filteredDirectoryActors.length}/{viewModel.actors.length}）
                </h3>
              </div>
              {viewModel.orphanActorIds.length > 0 ? (
                <UiNoticeBanner
                  tone="warn"
                  message={`孤立している人物・組織が ${viewModel.orphanActorIds.length} 件あります。`}
                />
              ) : null}
              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain">
                {filteredDirectoryActors.length === 0 ? (
                  <p className="py-2 text-[11px] text-slate-500 dark:text-slate-400">
                    一致する人物・組織がありません。
                  </p>
                ) : (
                  filteredDirectoryActors.map((actor) => {
                    const active = actor.actorId === viewModel.selectedActorId;
                    const isOrphan = orphanSet.has(actor.actorId);
                    return (
                      <UiSurfaceCard
                        key={actor.actorId}
                        padding="sm"
                        selected={active}
                        interactive={true}
                        onClick={() => onSelectActor(actor.actorId)}
                        onDoubleClick={() => onEditActor(actor.actorId)}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            title={actor.displayName}
                            className="min-w-0 flex-1 truncate font-medium text-slate-900 dark:text-slate-100"
                          >
                            {actor.displayName}
                          </span>
                          {isOrphan ? <UiBadge label="孤立" tone="warn" /> : null}
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                          {actor.roleLabel} ・ {actor.kindLabel}
                        </p>
                      </UiSurfaceCard>
                    );
                  })
                )}
              </div>
            </aside>
          ) : null}

          <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
            {activeSheetKind === 'actor-org-chart' ? (
              <UnifiedInteractiveCanvasViewport
                ariaLabel="組織図（直交・包含）"
                viewportTestId="actor-org-chart-viewport"
                panSurfaceMode="anywhere"
                fullBleed={true}
                contentBounds={{
                  minX: 0,
                  minY: 0,
                  width: Math.max(1, graphicalLayout.orgChart.svgWidth),
                  height: Math.max(1, graphicalLayout.orgChart.svgHeight),
                }}
                autoFitKey={activeSheetKind}
              >
                <svg
                  aria-label="組織図（直交・包含）"
                  width={graphicalLayout.orgChart.svgWidth}
                  height={graphicalLayout.orgChart.svgHeight}
                  viewBox={`0 0 ${graphicalLayout.orgChart.svgWidth} ${graphicalLayout.orgChart.svgHeight}`}
                  className="block"
                >
                  <title>組織図（直交・包含）</title>
                  <rect
                    width={graphicalLayout.orgChart.svgWidth}
                    height={graphicalLayout.orgChart.svgHeight}
                    fill={themeTokens.surfaceBg}
                  />
                  {graphicalLayout.orgChart.enclosureBoxes.map((box) => (
                    <g key={`enc-${box.actorId}`}>
                      <rect
                        x={box.x}
                        y={box.y}
                        width={box.width}
                        height={box.height}
                        rx={6}
                        fill={themeTokens.orgContainerBg}
                        stroke={themeTokens.orgContainerBorder}
                        strokeDasharray="4 3"
                      />
                      <UiSvgClippedText
                        text={box.label}
                        x={box.x + 10}
                        y={box.y + 18}
                        maxWidthPx={Math.max(40, box.width - 20)}
                        fontSizePx={11}
                        fontWeight={700}
                        fill={themeTokens.orgContainerTitleText}
                        clipIdPrefix={`org-enc-${box.actorId}`}
                      />
                    </g>
                  ))}
                  {graphicalLayout.orgChart.elbowConnectors.map((conn) => (
                    // biome-ignore lint/a11y/useSemanticElements: SVG <path> cannot be replaced with HTML button element
                    <path
                      key={conn.id}
                      d={conn.svgPathD}
                      fill="none"
                      stroke={
                        conn.style === 'dashed'
                          ? themeTokens.informalConnectorStroke
                          : themeTokens.elbowConnectorStroke
                      }
                      strokeWidth={1.8}
                      strokeDasharray={conn.style === 'dashed' ? '5 3' : undefined}
                      role="button"
                      tabIndex={0}
                      aria-label="関係線を編集"
                      onClick={() => onEditRelation(conn.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onEditRelation(conn.id);
                        }
                      }}
                      style={{ cursor: 'pointer' }}
                    />
                  ))}
                  {graphicalLayout.orgChart.nodeBoxes.map((node) => {
                    const rightPadding = node.hasChildren && onToggleBranchCollapse ? 32 : 16;
                    return (
                      <g key={node.actorId}>
                        {/* biome-ignore lint/a11y/useSemanticElements: SVG <g> cannot be replaced with HTML button element */}
                        <g
                          role="button"
                          tabIndex={0}
                          aria-label={`${node.displayName} ${node.roleLabel} ${node.kindLabel} を選択`}
                          onClick={() => onSelectActor(node.actorId)}
                          onDoubleClick={() => onEditActor(node.actorId)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectActor(node.actorId);
                            }
                          }}
                          style={{ cursor: 'pointer' }}
                        >
                          <rect
                            x={node.x}
                            y={node.y}
                            width={node.width}
                            height={node.height}
                            rx={4}
                            fill={
                              node.isSelected
                                ? themeTokens.nodeCardSelectedBg
                                : themeTokens.nodeCardBg
                            }
                            stroke={
                              node.isSelected
                                ? themeTokens.nodeCardSelectedBorder
                                : themeTokens.nodeCardBorder
                            }
                            strokeWidth={node.isSelected ? 2 : 1}
                          />
                          <UiSvgClippedText
                            text={node.displayName}
                            x={node.x + 10}
                            y={node.y + 24}
                            maxWidthPx={Math.max(40, node.width - rightPadding)}
                            fontSizePx={12}
                            fontWeight={700}
                            fill={themeTokens.primaryText}
                            clipIdPrefix={`org-name-${node.actorId}`}
                          />
                          <UiSvgClippedText
                            text={`${node.roleLabel} ・ ${node.kindLabel}`}
                            x={node.x + 10}
                            y={node.y + 44}
                            maxWidthPx={Math.max(40, node.width - 20)}
                            fontSizePx={10}
                            fill={themeTokens.mutedText}
                            clipIdPrefix={`org-role-${node.actorId}`}
                          />
                        </g>
                        {node.hasChildren && onToggleBranchCollapse ? (
                          // biome-ignore lint/a11y/useSemanticElements: SVG <text> cannot be replaced with HTML button element
                          <text
                            x={node.x + node.width - 20}
                            y={node.y + 24}
                            fontSize={12}
                            fill={themeTokens.primaryText}
                            role="button"
                            tabIndex={0}
                            aria-label={`${node.displayName}の配下を${collapsedSet.has(node.actorId) ? '展開' : '折りたたみ'}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleBranchCollapse(node.actorId);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                onToggleBranchCollapse(node.actorId);
                              }
                            }}
                          >
                            {collapsedSet.has(node.actorId) ? '▸' : '▾'}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </svg>
              </UnifiedInteractiveCanvasViewport>
            ) : null}

            {activeSheetKind === 'actor-sociogram' ? (
              <UnifiedInteractiveCanvasViewport
                ariaLabel="陣営ソシオグラム"
                viewportTestId="actor-sociogram-viewport"
                panSurfaceMode="anywhere"
                fullBleed={true}
                contentBounds={{
                  minX: 0,
                  minY: 0,
                  width: Math.max(1, graphicalLayout.sociogram.svgWidth),
                  height: Math.max(1, graphicalLayout.sociogram.svgHeight),
                }}
                autoFitKey={activeSheetKind}
              >
                <svg
                  aria-label="陣営ソシオグラム"
                  width={graphicalLayout.sociogram.svgWidth}
                  height={graphicalLayout.sociogram.svgHeight}
                  viewBox={`0 0 ${graphicalLayout.sociogram.svgWidth} ${graphicalLayout.sociogram.svgHeight}`}
                  className="block"
                >
                  <title>陣営ソシオグラム</title>
                  <rect
                    width={graphicalLayout.sociogram.svgWidth}
                    height={graphicalLayout.sociogram.svgHeight}
                    fill={themeTokens.surfaceBg}
                  />
                  {graphicalLayout.sociogram.factionZones.map((zone) => {
                    const bg =
                      zone.zone === 'self'
                        ? themeTokens.factionSelfBg
                        : zone.zone === 'opponent'
                          ? themeTokens.factionOpponentBg
                          : themeTokens.factionThirdBg;
                    const border =
                      zone.zone === 'self'
                        ? themeTokens.factionSelfBorder
                        : zone.zone === 'opponent'
                          ? themeTokens.factionOpponentBorder
                          : themeTokens.factionThirdBorder;
                    return (
                      <g key={zone.zone}>
                        <rect
                          x={zone.x}
                          y={zone.y}
                          width={zone.width}
                          height={zone.height}
                          rx={6}
                          fill={bg}
                          stroke={border}
                        />
                        <UiSvgClippedText
                          text={`${zone.label}（${zone.actorCount}）`}
                          x={zone.x + 12}
                          y={zone.y + 22}
                          maxWidthPx={Math.max(40, zone.width - 24)}
                          fontSizePx={12}
                          fontWeight={700}
                          fill={themeTokens.primaryText}
                          clipIdPrefix={`socio-zone-${zone.zone}`}
                        />
                      </g>
                    );
                  })}
                  {graphicalLayout.sociogram.edges.map((edge) => {
                    const isConnected =
                      hoveredActorId === null ||
                      edge.fromActorId === hoveredActorId ||
                      edge.toActorId === hoveredActorId;
                    return (
                      // biome-ignore lint/a11y/useSemanticElements: SVG <g> cannot be replaced with HTML button element
                      <g
                        key={edge.edgeId}
                        role="button"
                        tabIndex={0}
                        aria-label={`${edge.label || '関係'}を編集`}
                        onClick={() => onEditRelation(edge.edgeId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onEditRelation(edge.edgeId);
                          }
                        }}
                        opacity={isConnected ? 1 : 0.2}
                        style={{ cursor: 'pointer', transition: 'opacity 150ms ease' }}
                      >
                        <path
                          d={edge.svgPathD}
                          fill="none"
                          stroke={themeTokens.edgeStrokeByKind[edge.kind]}
                          strokeWidth={
                            hoveredActorId !== null && isConnected
                              ? edge.strokeWidthPx + 1
                              : edge.strokeWidthPx
                          }
                          strokeDasharray={edge.isDashed ? '5 3' : undefined}
                        />
                        <UiSvgClippedText
                          text={edge.label}
                          x={edge.labelX}
                          y={edge.labelY}
                          maxWidthPx={120}
                          fontSizePx={10}
                          textAnchor="middle"
                          fill={themeTokens.primaryText}
                          clipIdPrefix={`socio-edge-${edge.edgeId}`}
                        />
                      </g>
                    );
                  })}
                  {graphicalLayout.sociogram.nodes.map((node) => {
                    const isDirectlyHovered = hoveredActorId === node.actorId;
                    const isNeighbor =
                      hoveredActorId === null ||
                      isDirectlyHovered ||
                      graphicalLayout.sociogram.edges.some(
                        (e) =>
                          (e.fromActorId === hoveredActorId && e.toActorId === node.actorId) ||
                          (e.toActorId === hoveredActorId && e.fromActorId === node.actorId),
                      );
                    return (
                      // biome-ignore lint/a11y/useSemanticElements: SVG <g> cannot be replaced with HTML button element
                      <g
                        key={node.actorId}
                        data-sociogram-node="true"
                        role="button"
                        tabIndex={0}
                        aria-label={`${node.displayName}を選択`}
                        onClick={() => onSelectActor(node.actorId)}
                        onDoubleClick={() => onEditActor(node.actorId)}
                        onMouseEnter={() => setHoveredActorId(node.actorId)}
                        onMouseLeave={() => setHoveredActorId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectActor(node.actorId);
                          }
                        }}
                        opacity={isNeighbor ? 1 : 0.25}
                        style={{ cursor: 'pointer', transition: 'opacity 150ms ease' }}
                      >
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={node.radiusPx}
                          fill={
                            node.isSelected || isDirectlyHovered
                              ? themeTokens.nodeCardSelectedBg
                              : themeTokens.nodeCardBg
                          }
                          stroke={
                            node.isSelected || isDirectlyHovered
                              ? themeTokens.nodeCardSelectedBorder
                              : themeTokens.nodeCardBorder
                          }
                          strokeWidth={node.isSelected || isDirectlyHovered ? 2.5 : 1.5}
                        />
                        <UiSvgClippedText
                          text={node.displayName}
                          x={node.x}
                          y={node.y + node.radiusPx + 14}
                          maxWidthPx={120}
                          fontSizePx={11}
                          textAnchor="middle"
                          fill={themeTokens.primaryText}
                          clipIdPrefix={`socio-node-${node.actorId}`}
                        />
                      </g>
                    );
                  })}
                </svg>
              </UnifiedInteractiveCanvasViewport>
            ) : null}

            {activeSheetKind === 'actor-ego-network' ? (
              <UnifiedInteractiveCanvasViewport
                ariaLabel="エゴネットワーク同心円放射図"
                viewportTestId="actor-ego-network-viewport"
                panSurfaceMode="anywhere"
                fullBleed={true}
                contentBounds={{
                  minX: 0,
                  minY: 0,
                  width: Math.max(1, graphicalLayout.egoNetwork.svgWidth),
                  height: Math.max(1, graphicalLayout.egoNetwork.svgHeight),
                }}
                autoFitKey={`${activeSheetKind}:${viewModel.selectedActorId ?? ''}`}
              >
                <svg
                  aria-label="エゴネットワーク同心円放射図"
                  width={graphicalLayout.egoNetwork.svgWidth}
                  height={graphicalLayout.egoNetwork.svgHeight}
                  viewBox={`0 0 ${graphicalLayout.egoNetwork.svgWidth} ${graphicalLayout.egoNetwork.svgHeight}`}
                  className="block"
                >
                  <title>エゴネットワーク同心円放射図</title>
                  <rect
                    width={graphicalLayout.egoNetwork.svgWidth}
                    height={graphicalLayout.egoNetwork.svgHeight}
                    fill={themeTokens.surfaceBg}
                  />
                  <circle
                    cx={graphicalLayout.egoNetwork.centerX}
                    cy={graphicalLayout.egoNetwork.centerY}
                    r={graphicalLayout.egoNetwork.innerRingRadiusPx}
                    fill="none"
                    stroke={themeTokens.egoRingStroke}
                    strokeDasharray="4 4"
                  />
                  <circle
                    cx={graphicalLayout.egoNetwork.centerX}
                    cy={graphicalLayout.egoNetwork.centerY}
                    r={graphicalLayout.egoNetwork.outerRingRadiusPx}
                    fill="none"
                    stroke={themeTokens.egoRingStroke}
                    strokeDasharray="4 4"
                  />
                  {graphicalLayout.egoNetwork.edges.map((edge) => (
                    // biome-ignore lint/a11y/useSemanticElements: SVG <path> cannot be replaced with HTML button element
                    <path
                      key={edge.edgeId}
                      d={edge.svgPathD}
                      fill="none"
                      stroke={
                        edge.isAlterAlterTie
                          ? themeTokens.egoAlterArcStroke
                          : themeTokens.edgeStrokeByKind[edge.kind]
                      }
                      strokeWidth={1.6}
                      role="button"
                      tabIndex={0}
                      aria-label="関係線を編集"
                      onClick={() => onEditRelation(edge.edgeId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onEditRelation(edge.edgeId);
                        }
                      }}
                      style={{ cursor: 'pointer' }}
                    />
                  ))}
                  {graphicalLayout.egoNetwork.nodes.map((node) => (
                    // biome-ignore lint/a11y/useSemanticElements: SVG <g> cannot be replaced with HTML button element
                    <g
                      key={node.actorId}
                      role="button"
                      tabIndex={0}
                      aria-label={`${node.displayName}を選択`}
                      onClick={() => onSelectActor(node.actorId)}
                      onDoubleClick={() => onEditActor(node.actorId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectActor(node.actorId);
                        }
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.ring === 0 ? 28 : 20}
                        fill={node.ring === 0 ? themeTokens.egoCenterBg : themeTokens.nodeCardBg}
                        stroke={
                          node.ring === 0 ? themeTokens.egoCenterBorder : themeTokens.nodeCardBorder
                        }
                        strokeWidth={node.ring === 0 ? 2.5 : 1.5}
                      />
                      <UiSvgClippedText
                        text={node.displayName}
                        x={node.x}
                        y={node.y + (node.ring === 0 ? 42 : 34)}
                        maxWidthPx={120}
                        fontSizePx={11}
                        textAnchor="middle"
                        fill={themeTokens.primaryText}
                        clipIdPrefix={`ego-node-${node.actorId}`}
                      />
                    </g>
                  ))}
                </svg>
              </UnifiedInteractiveCanvasViewport>
            ) : null}

            {activeSheetKind === 'actor-heatmap' ? (
              <div className="h-full overflow-auto overscroll-contain p-3">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th
                        className="sticky top-0 left-0 border p-2 text-left"
                        style={{
                          zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud,
                          backgroundColor: themeTokens.swimlaneHeaderBg,
                          borderColor: themeTokens.surfaceBorder,
                        }}
                      >
                        送信＼受信
                      </th>
                      {graphicalLayout.heatmapMatrix.orderedActorIds.map((colId) => (
                        <th
                          key={colId}
                          className="sticky top-0 border p-2 text-center font-medium"
                          style={{
                            zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer,
                            backgroundColor:
                              hoveredCell?.col === colId
                                ? themeTokens.nodeCardSelectedBg
                                : themeTokens.swimlaneHeaderBg,
                            borderColor: themeTokens.surfaceBorder,
                          }}
                        >
                          {graphicalLayout.heatmapMatrix.actorMetaById[colId]?.displayName ?? colId}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {graphicalLayout.heatmapMatrix.orderedActorIds.map((rowId) => (
                      <tr key={rowId}>
                        <th
                          className="sticky left-0 border p-2 text-left font-medium"
                          style={{
                            zIndex: WORKSPACE_LAYER_Z_INDEX.canvasBackLayer,
                            backgroundColor:
                              hoveredCell?.row === rowId
                                ? themeTokens.nodeCardSelectedBg
                                : themeTokens.swimlaneHeaderBg,
                            borderColor: themeTokens.surfaceBorder,
                          }}
                        >
                          {graphicalLayout.heatmapMatrix.actorMetaById[rowId]?.displayName ?? rowId}
                        </th>
                        {graphicalLayout.heatmapMatrix.orderedActorIds.map((colId) => {
                          const cell = graphicalLayout.heatmapMatrix.cells.find(
                            (c) => c.fromActorId === rowId && c.toActorId === colId,
                          );
                          const level = cell?.intensityLevel ?? 0;
                          const label = cell?.relations.map((r) => r.label).join(' / ') ?? '';
                          const isCrosshair =
                            hoveredCell?.row === rowId || hoveredCell?.col === colId;
                          return (
                            <td
                              key={`${rowId}-${colId}`}
                              className="border p-1 text-center"
                              onMouseEnter={() => setHoveredCell({ row: rowId, col: colId })}
                              onMouseLeave={() => setHoveredCell(null)}
                              style={{
                                backgroundColor: isCrosshair
                                  ? themeTokens.nodeCardSelectedBg
                                  : themeTokens.heatmapScale[level],
                                borderColor: themeTokens.surfaceBorder,
                                color: themeTokens.primaryText,
                              }}
                            >
                              {cell?.relations[0] ? (
                                <UiButton
                                  variant="ghost"
                                  size="sm"
                                  fullWidth={true}
                                  onClick={() => {
                                    const first = cell.relations[0];
                                    if (first) onEditRelation(first.id);
                                  }}
                                >
                                  {`${cell.relationCount}件${label ? ` (${label})` : ''}`}
                                </UiButton>
                              ) : rowId === colId ? (
                                <span className="inline-flex min-h-[44px] items-center justify-center px-2 py-2 opacity-40">
                                  —
                                </span>
                              ) : (
                                <UiButton
                                  variant="ghost"
                                  size="sm"
                                  fullWidth={true}
                                  ariaLabel={`${graphicalLayout.heatmapMatrix.actorMetaById[rowId]?.displayName ?? rowId}から${graphicalLayout.heatmapMatrix.actorMetaById[colId]?.displayName ?? colId}への関係を追加`}
                                  onClick={() => onAddActorRelation(rowId)}
                                >
                                  + 追加
                                </UiButton>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>

          {dossierOpen ? (
            <aside className="flex w-72 shrink-0 flex-col overflow-y-auto overscroll-contain border-l border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
              {selectedActor ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3
                        title={selectedActor.displayName}
                        className="truncate text-sm font-bold text-slate-900 dark:text-slate-100"
                      >
                        {selectedActor.displayName}
                      </h3>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {selectedActor.roleLabel} ・ {selectedActor.kindLabel}
                      </p>
                    </div>
                    <UiButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onEditActor(selectedActor.actorId)}
                    >
                      編集
                    </UiButton>
                  </div>
                  <h4 className="border-t border-slate-200 pt-2 text-[11px] font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-300">
                    関連する出来事・証跡（{viewModel.selectedActorActivities.length}件）
                  </h4>
                  <div className="space-y-1.5">
                    {viewModel.selectedActorActivities.length === 0 ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        紐付いている出来事はありません。
                      </p>
                    ) : (
                      viewModel.selectedActorActivities.map((act) => (
                        <UiSurfaceCard
                          key={act.nodeId}
                          padding="sm"
                          interactive={true}
                          onClick={() => onOpenActivityItem(act.nodeId)}
                        >
                          <div className="font-medium text-slate-900 [overflow-wrap:anywhere] dark:text-slate-100">
                            {act.title}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            {act.canonicalDateYmd ?? '時期不明'}
                            <span className="ml-1.5 font-mono opacity-75">{act.refId}</span>
                          </div>
                        </UiSurfaceCard>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 opacity-60"
                    aria-hidden="true"
                  />
                  <span>
                    図上の人物・組織を選択すると、詳細と関連アクティビティが表示されます。
                  </span>
                </div>
              )}
            </aside>
          ) : null}
        </div>
      )}
    </div>
  );
}
