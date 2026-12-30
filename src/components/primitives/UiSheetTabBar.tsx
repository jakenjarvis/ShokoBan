/**
 * 純粋基礎 UI 部品: UiSheetTabBar
 * 所属抽象層: pure-logic-boundary (ui-primitives)
 */
import {
  AlertTriangle,
  CalendarClock,
  Copy,
  FileText,
  GanttChart,
  GitBranch,
  Grid2x2,
  List,
  MoreHorizontal,
  Network,
  Pencil,
  Plus,
  Radar,
  Scale,
  SplitSquareVertical,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  type DragEvent,
  type JSX,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { WORKSPACE_LAYER_Z_INDEX } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import {
  WORKSPACE_SHEET_KIND_CATALOG,
  WORKSPACE_SHEET_TITLE_MAX_LENGTH,
  type WorkspaceSheetCategory,
  type WorkspaceSheetKind,
} from '../../domain/graph/workspaceSheetEngine.contract';
import { UiDropdownMenu } from './UiDropdownMenu';
import type { UiDropdownMenuItem } from './uiDropdownMenu.contract';
import type { UiSheetTabBarProps } from './uiSheetTabBar.contract';

export type SheetTabZone = 'persistent' | 'page-tabs';

export interface SheetTabDropInput {
  readonly sourceZone: SheetTabZone;
  readonly sourceIndex: number;
  readonly targetZone: SheetTabZone;
  readonly targetIndex: number;
}

export type SheetTabDropDecision =
  | { readonly kind: 'reorder-sheets'; readonly fromIndex: number; readonly toIndex: number }
  | { readonly kind: 'reorder-page-tabs'; readonly fromIndex: number; readonly toIndex: number }
  | null;

export function resolveSheetTabDropDecision(input: SheetTabDropInput): SheetTabDropDecision {
  if (input.sourceZone !== input.targetZone) {
    return null;
  }
  if (
    !Number.isInteger(input.sourceIndex) ||
    !Number.isInteger(input.targetIndex) ||
    input.sourceIndex < 0 ||
    input.targetIndex < 0 ||
    input.sourceIndex === input.targetIndex
  ) {
    return null;
  }
  if (input.sourceZone === 'persistent') {
    return {
      kind: 'reorder-sheets',
      fromIndex: input.sourceIndex,
      toIndex: input.targetIndex,
    };
  }
  return {
    kind: 'reorder-page-tabs',
    fromIndex: input.sourceIndex,
    toIndex: input.targetIndex,
  };
}

const CATEGORY_TOP_BORDER_CLASS: Readonly<Record<WorkspaceSheetCategory, string>> = {
  relation: 'border-t-indigo-600 dark:border-t-indigo-400',
  timeline: 'border-t-sky-600 dark:border-t-sky-400',
  actor: 'border-t-purple-600 dark:border-t-purple-400',
  claims: 'border-t-emerald-600 dark:border-t-emerald-400',
};

function renderSheetKindIcon(kind: WorkspaceSheetKind): ReactNode {
  switch (kind) {
    case 'relation-map':
      return (
        <Network
          className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400"
          aria-hidden="true"
        />
      );
    case 'timeline-swimlane':
      return (
        <GanttChart
          className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400"
          aria-hidden="true"
        />
      );
    case 'timeline-vertical':
      return (
        <SplitSquareVertical
          className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400"
          aria-hidden="true"
        />
      );
    case 'timeline-list':
      return (
        <List className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
      );
    case 'timeline-deadlines':
      return (
        <CalendarClock
          className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden="true"
        />
      );
    case 'timeline-unplaced':
      return (
        <AlertTriangle
          className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden="true"
        />
      );
    case 'actor-org-chart':
      return (
        <GitBranch
          className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-purple-400"
          aria-hidden="true"
        />
      );
    case 'actor-sociogram':
      return (
        <Users
          className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-purple-400"
          aria-hidden="true"
        />
      );
    case 'actor-ego-network':
      return (
        <Radar
          className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-purple-400"
          aria-hidden="true"
        />
      );
    case 'actor-heatmap':
      return (
        <Grid2x2
          className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-purple-400"
          aria-hidden="true"
        />
      );
    case 'actor-dossier':
      return (
        <UserCheck
          className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-purple-400"
          aria-hidden="true"
        />
      );
    case 'claims-matrix':
      return (
        <Scale
          className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
      );
  }
}

function resolveCategoryByKind(kind: WorkspaceSheetKind): WorkspaceSheetCategory {
  if (kind === 'relation-map') return 'relation';
  if (kind.startsWith('timeline-')) return 'timeline';
  if (kind.startsWith('actor-')) return 'actor';
  return 'claims';
}

export function UiSheetTabBar({
  sheets,
  activeSheetId,
  openPageTabs,
  activePageViewId,
  sheetKindCatalog = WORKSPACE_SHEET_KIND_CATALOG,
  formatSheetTitle,
  onSelectSheet,
  onAddSheet,
  onRenameSheet,
  onDuplicateSheet,
  onDeleteSheet,
  onReorderSheets,
  onSelectPageTab,
  onClosePageTab,
  onReorderPageTabs,
  testId,
}: UiSheetTabBarProps): JSX.Element {
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [dragState, setDragState] = useState<{
    readonly zone: SheetTabZone;
    readonly index: number;
  } | null>(null);

  useEffect(() => {
    if (renamingSheetId) {
      renameInputRef.current?.focus();
    }
  }, [renamingSheetId]);

  const isLastSheetProtected = sheets.length <= 1;

  const beginRename = (sheetId: string, currentTitle: string): void => {
    setRenamingSheetId(sheetId);
    setRenameDraft(currentTitle);
  };

  const commitRename = (sheetId: string): void => {
    const trimmed = renameDraft.trim();
    if (trimmed.length > 0) {
      onRenameSheet(sheetId, trimmed);
    }
    setRenamingSheetId(null);
    setRenameDraft('');
  };

  const cancelRename = (): void => {
    setRenamingSheetId(null);
    setRenameDraft('');
  };

  const handleRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>, sheetId: string): void => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitRename(sheetId);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelRename();
    }
  };

  const handleDrop = (
    event: DragEvent<HTMLElement>,
    targetZone: SheetTabZone,
    targetIndex: number,
  ): void => {
    event.preventDefault();
    if (!dragState) {
      return;
    }
    const decision = resolveSheetTabDropDecision({
      sourceZone: dragState.zone,
      sourceIndex: dragState.index,
      targetZone,
      targetIndex,
    });
    setDragState(null);
    if (!decision) {
      return;
    }
    if (decision.kind === 'reorder-sheets') {
      onReorderSheets(decision.fromIndex, decision.toIndex);
    } else {
      onReorderPageTabs(decision.fromIndex, decision.toIndex);
    }
  };

  const addSheetItems: readonly UiDropdownMenuItem[] = sheetKindCatalog.map((descriptor) => ({
    id: `add-${descriptor.kind}`,
    label: descriptor.defaultTitle,
    description: descriptor.description,
    groupLabel: descriptor.categoryLabel,
    icon: renderSheetKindIcon(descriptor.kind),
    onSelect: () => onAddSheet(descriptor.kind),
  }));

  return (
    <nav
      aria-label="シートおよびページタブバー"
      data-testid={testId}
      style={{ zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud }}
      className="flex min-h-[44px] w-full shrink-0 items-center gap-1.5 border-t border-slate-200 bg-slate-100/95 px-2 py-0.5 dark:border-slate-800 dark:bg-slate-900/95"
    >
      <div
        data-sheet-zone="persistent"
        data-last-sheet-protected={isLastSheetProtected ? 'true' : 'false'}
        className="flex min-w-0 items-center gap-1 overflow-x-auto"
      >
        {sheets.map((sheet, index) => {
          const isActive = activePageViewId === null && sheet.id === activeSheetId;
          const displayTitle = formatSheetTitle(sheet.title);
          const category = resolveCategoryByKind(sheet.sheetKind);
          const isRenaming = renamingSheetId === sheet.id;

          const sheetMenuItems: readonly UiDropdownMenuItem[] = [
            {
              id: `rename-${sheet.id}`,
              label: '名称を変更',
              icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
              onSelect: () => beginRename(sheet.id, sheet.title),
            },
            {
              id: `duplicate-${sheet.id}`,
              label: 'シートを複製',
              icon: <Copy className="h-3.5 w-3.5" aria-hidden="true" />,
              onSelect: () => onDuplicateSheet(sheet.id),
            },
            {
              id: `delete-${sheet.id}`,
              label: 'シートを削除',
              description: isLastSheetProtected ? '最後の1枚は削除できません' : undefined,
              icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
              danger: true,
              disabled: isLastSheetProtected,
              onSelect: () => onDeleteSheet(sheet.id),
            },
          ];

          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: draggable tab group wrapper delegates keyboard/click focus to inner role="tab" button
            <div
              key={sheet.id}
              draggable={!isRenaming}
              onDragStart={() => setDragState({ zone: 'persistent', index })}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleDrop(e, 'persistent', index)}
              onDragEnd={() => setDragState(null)}
              className={[
                'group flex min-h-[44px] shrink-0 items-center rounded-t border border-b-0 border-t-2 transition-colors',
                CATEGORY_TOP_BORDER_CLASS[category],
                isActive
                  ? 'border-x-slate-300 bg-white text-slate-900 shadow-xs dark:border-x-slate-600 dark:bg-slate-800 dark:text-white'
                  : 'border-x-slate-200 bg-slate-50 text-slate-700 hover:bg-white dark:border-x-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
              ].join(' ')}
            >
              {isRenaming ? (
                <div className="flex items-center gap-1 px-2">
                  {renderSheetKindIcon(sheet.sheetKind)}
                  <input
                    ref={renameInputRef}
                    type="text"
                    value={renameDraft}
                    maxLength={WORKSPACE_SHEET_TITLE_MAX_LENGTH}
                    aria-label="シート名称を編集"
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => handleRenameKeyDown(e, sheet.id)}
                    onBlur={() => commitRename(sheet.id)}
                    className="min-h-[34px] w-32 rounded border border-brand bg-white px-2 text-xs text-slate-900 focus:outline-none dark:border-indigo-400 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  title={displayTitle}
                  onClick={() => onSelectSheet(sheet.id)}
                  onDoubleClick={() => beginRename(sheet.id, sheet.title)}
                  className="flex min-h-[44px] max-w-[190px] items-center gap-1.5 px-2.5 py-1.5 text-left text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
                >
                  {renderSheetKindIcon(sheet.sheetKind)}
                  <span className="truncate">{displayTitle}</span>
                </button>
              )}

              <div className="pr-0.5">
                <UiDropdownMenu
                  triggerLabel=""
                  triggerAriaLabel={`${displayTitle}の操作メニュー`}
                  triggerVariant="ghost"
                  triggerSize="sm"
                  triggerIcon={<MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
                  items={sheetMenuItems}
                  placement="top-end"
                  layer="middle"
                  menuWidthClassName="w-52"
                />
              </div>
            </div>
          );
        })}

        <div className="shrink-0 pl-0.5">
          <UiDropdownMenu
            triggerLabel="シート追加"
            triggerAriaLabel="新しいシートを追加"
            triggerVariant="secondary"
            triggerSize="sm"
            triggerIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            items={addSheetItems}
            placement="top-start"
            layer="middle"
            menuWidthClassName="w-72"
            triggerTestId="sheet-add-trigger"
          />
        </div>
      </div>

      {openPageTabs.length > 0 ? (
        <>
          <span
            data-sheet-zone-divider="true"
            aria-hidden="true"
            className="mx-1 h-7 w-px shrink-0 bg-slate-300 dark:bg-slate-600"
          />
          <div
            data-sheet-zone="page-tabs"
            className="flex min-w-0 items-center gap-1 overflow-x-auto"
          >
            {openPageTabs.map((tab, index) => {
              const isActive = activePageViewId === tab.viewId;
              const displayTitle = formatSheetTitle(tab.title);
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: draggable page tab wrapper delegates keyboard/click focus to inner role="tab" button
                <div
                  key={tab.viewId}
                  draggable
                  onDragStart={() => setDragState({ zone: 'page-tabs', index })}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDrop(e, 'page-tabs', index)}
                  onDragEnd={() => setDragState(null)}
                  className={[
                    'flex min-h-[44px] shrink-0 items-center rounded border border-dashed transition-colors',
                    isActive
                      ? 'border-brand border-b-2 border-b-brand bg-indigo-50/70 text-brand dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-200'
                      : 'border-slate-300 bg-slate-50/80 text-slate-600 hover:bg-white dark:border-slate-600 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800',
                  ].join(' ')}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    title={displayTitle}
                    onClick={() => onSelectPageTab(tab.viewId)}
                    className="flex min-h-[44px] max-w-[180px] items-center gap-1.5 pl-2.5 pr-1 text-left text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                    <span className="truncate">{displayTitle}</span>
                  </button>
                  <button
                    type="button"
                    data-close-page-tab={tab.viewId}
                    aria-label={`${displayTitle}タブを閉じる`}
                    onClick={() => onClosePageTab(tab.viewId)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-r text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      ) : null}
    </nav>
  );
}
