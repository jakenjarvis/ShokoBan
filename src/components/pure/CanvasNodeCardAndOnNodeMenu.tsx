/**
 * 純粋 UI 部品 U-04: CanvasNodeCardAndOnNodeMenu
 * 参照IF定義書: docs/interfaces/U04-canvas-node-card-and-on-node-menu.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import { FileText, Flag, Link2 } from 'lucide-react';
import type React from 'react';
import { UiBadge, UiButton, UiEmptyState, UiIconButton, UiSurfaceCard } from '../primitives';
import type {
  CanvasNodeCardAndOnNodeMenuProps,
  NodeConnectionsCompactPanelProps,
  NodeDetailCompactPanelProps,
  NodeFlagsCompactPanelProps,
} from './canvasNodeCardAndOnNodeMenu.contract';
import { HumanFirstEntityTitle } from './HumanFirstEntityTitle';

export function CanvasNodeCardAndOnNodeMenu({
  node,
  activeUtilityWindowKinds,
  onSelectNode,
  onDoubleClickNode,
  onLaunchUtilityWindow,
  onClickActorBadge,
}: CanvasNodeCardAndOnNodeMenuProps): React.ReactElement {
  const isConnectionsActive = activeUtilityWindowKinds.includes('node-connections');
  const isDetailActive = activeUtilityWindowKinds.includes('node-detail');
  const isFlagActive = activeUtilityWindowKinds.includes('node-flag');

  return (
    <article
      style={{ left: node.x, top: node.y, width: node.widthPx }}
      data-canvas-node="true"
      onClick={() => onSelectNode(node.nodeId)}
      onDoubleClick={() => onDoubleClickNode(node.nodeId)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelectNode(node.nodeId);
        }
      }}
      className="absolute min-w-0 max-w-full"
    >
      <UiSurfaceCard
        padding="sm"
        selected={node.isSelected}
        highlighted={node.isHighlighted}
        dimmed={node.isDimmed}
        interactive={true}
        className="shadow-sm"
      >
        <div className="mb-1 min-w-0 overflow-hidden text-sm">
          <HumanFirstEntityTitle
            title={node.title}
            entityId={node.refId}
            kindLabel={node.kindLabel}
            displayMode="stacked"
            showSubtleId={true}
          />
        </div>

        {node.dateLabel ? (
          <p className="mb-1 truncate text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {node.dateLabel}
          </p>
        ) : null}

        <p className="mb-2 line-clamp-2 text-xs text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">
          {node.summaryText}
        </p>

        {node.isMissingBacking ? (
          <div className="mb-2">
            <UiBadge label="裏付け未紐づけ" tone="warn" />
          </div>
        ) : null}

        {node.involvedActors.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2 dark:border-slate-800">
            {node.involvedActors.map((actor) => (
              <UiButton
                key={actor.actorId}
                variant="secondary"
                size="sm"
                onClick={(event) => {
                  event.stopPropagation();
                  onClickActorBadge(actor.actorId);
                }}
              >
                {actor.displayName}
              </UiButton>
            ))}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-1 border-t border-slate-200 pt-2 dark:border-slate-700">
          <UiIconButton
            variant={isConnectionsActive ? 'accent' : 'secondary'}
            size="sm"
            active={isConnectionsActive}
            icon={<Link2 className="h-4 w-4" aria-hidden="true" />}
            badgeCount={node.connectionCount}
            ariaLabel="接続関係を開く"
            title={`接続関係を開く（${node.connectionCount}件）`}
            onClick={(event) => {
              event.stopPropagation();
              onLaunchUtilityWindow(node.nodeId, 'node-connections');
            }}
          />

          <UiIconButton
            variant={isDetailActive ? 'accent' : 'secondary'}
            size="sm"
            active={isDetailActive}
            icon={<FileText className="h-4 w-4" aria-hidden="true" />}
            ariaLabel="詳細・逆引き・編集を開く"
            title="詳細・逆引き・編集を開く"
            onClick={(event) => {
              event.stopPropagation();
              onLaunchUtilityWindow(node.nodeId, 'node-detail');
            }}
          />

          <UiIconButton
            variant={isFlagActive || node.unresolvedFlagCount > 0 ? 'accent' : 'secondary'}
            size="sm"
            active={isFlagActive}
            icon={<Flag className="h-4 w-4" aria-hidden="true" />}
            badgeCount={node.unresolvedFlagCount}
            ariaLabel={
              node.unresolvedFlagCount > 0
                ? `要確認フラグ（未解決 ${node.unresolvedFlagCount}件）を開く`
                : '要確認フラグを開く'
            }
            onClick={(event) => {
              event.stopPropagation();
              onLaunchUtilityWindow(node.nodeId, 'node-flag');
            }}
          />
        </div>
      </UiSurfaceCard>
    </article>
  );
}

export function NodeConnectionsCompactPanel({
  nodeId,
  nodeTitle,
  connections,
  onAddEdgeFromNode,
  onEditEdge,
  onDeleteEdge,
  onFocusPeerNode,
}: NodeConnectionsCompactPanelProps): React.ReactElement {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
          {nodeTitle}
        </p>
        <UiButton variant="primary" size="sm" onClick={() => onAddEdgeFromNode(nodeId)}>
          関係線を追加
        </UiButton>
      </div>

      {connections.length === 0 ? (
        <UiEmptyState
          title="接続関係がありません"
          description="このノードにはまだ接続関係がありません。"
          actions={[]}
        />
      ) : (
        <ul className="space-y-2">
          {connections.map((item) => (
            <li key={item.edgeId}>
              <UiSurfaceCard padding="sm" className="text-xs">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 font-semibold text-slate-800 [overflow-wrap:anywhere] dark:text-slate-100">
                    {item.directionSymbol} {item.edgeKindLabel}
                    {item.edgeLabel ? `: ${item.edgeLabel}` : ''}
                  </span>
                  <UiButton
                    variant="ghost"
                    size="sm"
                    onClick={() => onFocusPeerNode(item.peerNodeId)}
                  >
                    {item.peerTitle}
                  </UiButton>
                </div>
                <div className="flex justify-end gap-2">
                  <UiButton variant="secondary" size="sm" onClick={() => onEditEdge(item.edgeId)}>
                    編集
                  </UiButton>
                  <UiButton variant="danger" size="sm" onClick={() => onDeleteEdge(item.edgeId)}>
                    削除
                  </UiButton>
                </div>
              </UiSurfaceCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NodeDetailCompactPanel({
  nodeId,
  refId,
  kindLabel,
  title,
  fullDescription,
  involvedActors,
  backlinks,
  onOpenFullEditor,
  onSendToAiConsultant,
  onSoftDeleteNode,
  onClickActorBadge,
  onFocusBacklink,
}: NodeDetailCompactPanelProps): React.ReactElement {
  return (
    <div className="space-y-3 text-xs">
      <div className="text-sm">
        <HumanFirstEntityTitle
          title={title}
          entityId={refId}
          kindLabel={kindLabel}
          displayMode="stacked"
          showSubtleId={true}
        />
      </div>
      <p className="whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere] dark:text-slate-300">
        {fullDescription}
      </p>

      {involvedActors.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {involvedActors.map((actor) => (
            <UiButton
              key={actor.actorId}
              variant="secondary"
              size="sm"
              onClick={() => onClickActorBadge(actor.actorId)}
            >
              {actor.displayName}
            </UiButton>
          ))}
        </div>
      ) : null}

      <div className="border-t border-slate-200 pt-2 dark:border-slate-700">
        <p className="mb-1 font-semibold text-slate-700 dark:text-slate-300">
          逆引き参照（{backlinks.length}）
        </p>
        {backlinks.length === 0 ? (
          <p className="text-slate-500 dark:text-slate-400">逆引き参照はありません。</p>
        ) : (
          <ul className="space-y-1">
            {backlinks.map((item) => (
              <li key={`${item.sourceId}-${item.targetRef}`}>
                <UiButton
                  variant="ghost"
                  size="sm"
                  fullWidth={true}
                  onClick={() => onFocusBacklink(item.sourceId)}
                  className="justify-start text-left"
                >
                  <span className="inline-flex min-w-0 flex-wrap items-baseline gap-1.5">
                    <HumanFirstEntityTitle
                      title={item.sourceTitle ?? ''}
                      entityId={item.sourceId}
                      kindLabel={item.sourceKindLabel}
                      displayMode="inline"
                      showSubtleId={true}
                    />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      ・{item.relationLabel}
                    </span>
                  </span>
                </UiButton>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-2 dark:border-slate-700">
        <UiButton variant="primary" size="sm" onClick={() => onOpenFullEditor(nodeId)}>
          全項目を編集
        </UiButton>
        <UiButton variant="secondary" size="sm" onClick={() => onSendToAiConsultant(nodeId)}>
          相談パネルへ渡す
        </UiButton>
        <UiButton variant="danger" size="sm" onClick={() => onSoftDeleteNode(nodeId)}>
          ゴミ箱へ
        </UiButton>
      </div>
    </div>
  );
}

export function NodeFlagsCompactPanel({
  nodeId,
  nodeTitle,
  flags,
  onToggleFlagResolved,
}: NodeFlagsCompactPanelProps): React.ReactElement {
  return (
    <div className="space-y-3 text-xs">
      <p className="font-semibold text-slate-800 [overflow-wrap:anywhere] dark:text-slate-200">
        {nodeTitle}
      </p>
      {flags.length === 0 ? (
        <UiEmptyState
          title="要確認フラグはありません"
          description="このノードに未解決の要確認フラグはありません。"
          actions={[]}
        />
      ) : (
        <ul className="space-y-2">
          {flags.map((flag) => (
            <li key={flag.id}>
              <UiSurfaceCard padding="sm" className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <UiBadge
                    label={flag.resolved ? '解決済' : '未解決'}
                    tone={flag.resolved ? 'success' : 'warn'}
                  />
                </div>
                <p className="text-slate-800 [overflow-wrap:anywhere] dark:text-slate-100">
                  {flag.note}
                </p>
                <UiButton
                  variant="secondary"
                  size="sm"
                  onClick={() => onToggleFlagResolved(nodeId, flag.id)}
                >
                  {flag.resolved ? '未解決に戻す' : '確認済みにする'}
                </UiButton>
              </UiSurfaceCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
