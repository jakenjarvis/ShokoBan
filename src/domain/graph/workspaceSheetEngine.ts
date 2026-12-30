/**
 * 部品 D-37: WorkspaceSheetEngine (Rev.1)
 * 参照IF定義書: docs/interfaces/D37-workspace-sheet-engine.md
 * 所属抽象層: pure-logic-boundary (domain-graph)
 * 要件: REQ-183, REQ-184, REQ-185
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import type { UnifiedShellViewId } from '../config/workspaceFlowAndWindowPolicy.contract';
import {
  type CreateWorkspaceSheetInput,
  DEFAULT_INITIAL_SHEET_ID,
  DEFAULT_INITIAL_SHEET_TITLE,
  type DuplicateWorkspaceSheetInput,
  MAX_WORKSPACE_SHEETS_PER_CASE,
  type OpenPageTab,
  type OpenPageTabCollectionState,
  type RelationSheetNodeScopeMode,
  type SheetNodeCoord,
  WORKSPACE_SHEET_KIND_CATALOG,
  WORKSPACE_SHEET_TITLE_MAX_LENGTH,
  type WorkspaceSheet,
  type WorkspaceSheetCollectionState,
  type WorkspaceSheetEngine,
  type WorkspaceSheetKind,
  type WorkspaceSheetKindDescriptor,
  type WorkspaceSheetViewConfig,
} from './workspaceSheetEngine.contract';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(
  code: DomainErrorCode,
  message: string,
  extra?: { readonly field?: string },
): Result<T> {
  return {
    ok: false,
    error: {
      code,
      message,
      ...(extra?.field ? { field: extra.field } : {}),
    },
  };
}

const SHEET_DESCRIPTOR_BY_KIND: ReadonlyMap<WorkspaceSheetKind, WorkspaceSheetKindDescriptor> =
  new Map(WORKSPACE_SHEET_KIND_CATALOG.map((item) => [item.kind, item]));

const VALID_NODE_SCOPE_MODES = new Set<RelationSheetNodeScopeMode>([
  'all-filtered',
  'selected-only',
]);

const VALID_CLAIMS_ADMISSION_FILTERS = new Set<
  NonNullable<WorkspaceSheetViewConfig['claimsAdmissionFilter']>
>(['all', 'pending', 'admitted', 'denied', 'unknown']);

const VALID_TIMELINE_GROUP_BY = new Set(['actor', 'kind']);
const VALID_TIMELINE_GRANULARITIES = new Set(['year', 'month', 'day', 'detail']);

const ISO_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (!ISO_TIMESTAMP_REGEX.test(trimmed)) {
    return false;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed);
}

function charLength(text: string): number {
  return Array.from(text).length;
}

function sliceChars(text: string, maxChars: number): string {
  return Array.from(text).slice(0, Math.max(0, maxChars)).join('');
}

function isFiniteCoord(coord: unknown): coord is SheetNodeCoord {
  if (!coord || typeof coord !== 'object' || Array.isArray(coord)) {
    return false;
  }
  const candidate = coord as Record<string, unknown>;
  return (
    typeof candidate.x === 'number' &&
    Number.isFinite(candidate.x) &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.y)
  );
}

function deepCloneViewConfig(
  config: WorkspaceSheetViewConfig | undefined,
): WorkspaceSheetViewConfig {
  if (!config || typeof config !== 'object') {
    return {};
  }
  const next: {
    camera?: WorkspaceSheetViewConfig['camera'];
    visibleNodeKinds?: readonly NonNullable<WorkspaceSheetViewConfig['visibleNodeKinds']>[number][];
    visibleEdgeKinds?: readonly NonNullable<WorkspaceSheetViewConfig['visibleEdgeKinds']>[number][];
    showActorNodesOnMap?: boolean;
    defaultEdgeAnchorMode?: WorkspaceSheetViewConfig['defaultEdgeAnchorMode'];
    searchQuery?: string;
    nodeScopeMode?: RelationSheetNodeScopeMode;
    includedNodeIds?: readonly string[];
    nodePositionsById?: Record<string, SheetNodeCoord>;
    timelineSwimlaneGroupBy?: WorkspaceSheetViewConfig['timelineSwimlaneGroupBy'];
    timelineGranularity?: WorkspaceSheetViewConfig['timelineGranularity'];
    timelineSelectedKinds?: WorkspaceSheetViewConfig['timelineSelectedKinds'];
    timelineSelectedActorId?: string | null;
    timelineZoomRange?: WorkspaceSheetViewConfig['timelineZoomRange'];
    pinnedContextsCollapsed?: boolean;
    focusActorId?: string | null;
    collapsedBranchIds?: readonly string[];
    claimsAdmissionFilter?: WorkspaceSheetViewConfig['claimsAdmissionFilter'];
  } = {};

  if (config.camera) {
    next.camera = {
      panX: config.camera.panX,
      panY: config.camera.panY,
      scale: config.camera.scale,
    };
  }
  if (config.visibleNodeKinds) {
    next.visibleNodeKinds = [...config.visibleNodeKinds];
  }
  if (config.visibleEdgeKinds) {
    next.visibleEdgeKinds = [...config.visibleEdgeKinds];
  }
  if (config.showActorNodesOnMap !== undefined) {
    next.showActorNodesOnMap = config.showActorNodesOnMap;
  }
  if (config.defaultEdgeAnchorMode !== undefined) {
    next.defaultEdgeAnchorMode = config.defaultEdgeAnchorMode;
  }
  if (config.searchQuery !== undefined) {
    next.searchQuery = config.searchQuery;
  }
  if (config.nodeScopeMode !== undefined) {
    next.nodeScopeMode = config.nodeScopeMode;
  }
  if (config.includedNodeIds) {
    next.includedNodeIds = [...config.includedNodeIds];
  }
  if (config.nodePositionsById) {
    const clonedPositions: Record<string, SheetNodeCoord> = {};
    for (const [nodeId, coord] of Object.entries(config.nodePositionsById)) {
      if (isFiniteCoord(coord)) {
        clonedPositions[nodeId] = { x: coord.x, y: coord.y };
      }
    }
    next.nodePositionsById = clonedPositions;
  }
  if (config.timelineSwimlaneGroupBy !== undefined) {
    next.timelineSwimlaneGroupBy = config.timelineSwimlaneGroupBy;
  }
  if (config.timelineGranularity !== undefined) {
    next.timelineGranularity = config.timelineGranularity;
  }
  if (config.timelineSelectedKinds) {
    next.timelineSelectedKinds = [...config.timelineSelectedKinds];
  }
  if (config.timelineSelectedActorId !== undefined) {
    next.timelineSelectedActorId = config.timelineSelectedActorId;
  }
  if (config.timelineZoomRange) {
    next.timelineZoomRange = {
      startRatio: config.timelineZoomRange.startRatio,
      endRatio: config.timelineZoomRange.endRatio,
    };
  }
  if (config.pinnedContextsCollapsed !== undefined) {
    next.pinnedContextsCollapsed = config.pinnedContextsCollapsed;
  }
  if (config.focusActorId !== undefined) {
    next.focusActorId = config.focusActorId;
  }
  if (config.collapsedBranchIds) {
    next.collapsedBranchIds = [...config.collapsedBranchIds];
  }
  if (config.claimsAdmissionFilter !== undefined) {
    next.claimsAdmissionFilter = config.claimsAdmissionFilter;
  }
  return next;
}

function deepCloneSheet(sheet: WorkspaceSheet, orderOverride?: number): WorkspaceSheet {
  return {
    id: sheet.id,
    sheetKind: sheet.sheetKind,
    title: sheet.title,
    order: orderOverride ?? sheet.order,
    createdAtIso: sheet.createdAtIso,
    updatedAtIso: sheet.updatedAtIso,
    viewConfig: deepCloneViewConfig(sheet.viewConfig),
  };
}

function validateViewConfigPatch(
  patch: Partial<WorkspaceSheetViewConfig> | undefined,
): Result<Partial<WorkspaceSheetViewConfig>> {
  if (patch === undefined) {
    return ok({});
  }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return err('INVALID_INPUT', 'viewConfig must be an object.', { field: 'viewConfig' });
  }
  if (patch.nodeScopeMode !== undefined && !VALID_NODE_SCOPE_MODES.has(patch.nodeScopeMode)) {
    return err('INVALID_INPUT', 'Unsupported nodeScopeMode.', { field: 'nodeScopeMode' });
  }
  if (patch.camera !== undefined) {
    const cam = patch.camera;
    if (
      !cam ||
      typeof cam !== 'object' ||
      typeof cam.panX !== 'number' ||
      !Number.isFinite(cam.panX) ||
      typeof cam.panY !== 'number' ||
      !Number.isFinite(cam.panY) ||
      typeof cam.scale !== 'number' ||
      !Number.isFinite(cam.scale) ||
      cam.scale <= 0
    ) {
      return err('INVALID_INPUT', 'camera must have finite panX/panY and positive scale.', {
        field: 'camera',
      });
    }
  }
  if (patch.nodePositionsById !== undefined) {
    if (
      !patch.nodePositionsById ||
      typeof patch.nodePositionsById !== 'object' ||
      Array.isArray(patch.nodePositionsById)
    ) {
      return err('INVALID_INPUT', 'nodePositionsById must be an object.', {
        field: 'nodePositionsById',
      });
    }
    for (const [nodeId, coord] of Object.entries(patch.nodePositionsById)) {
      if (nodeId.trim().length === 0 || !isFiniteCoord(coord)) {
        return err('INVALID_INPUT', 'nodePositionsById contains invalid nodeId or coordinate.', {
          field: 'nodePositionsById',
        });
      }
    }
  }
  if (patch.timelineZoomRange !== undefined) {
    const range = patch.timelineZoomRange;
    if (
      !range ||
      typeof range !== 'object' ||
      typeof range.startRatio !== 'number' ||
      !Number.isFinite(range.startRatio) ||
      typeof range.endRatio !== 'number' ||
      !Number.isFinite(range.endRatio) ||
      range.startRatio < 0 ||
      range.endRatio > 1 ||
      range.startRatio >= range.endRatio
    ) {
      return err(
        'INVALID_INPUT',
        'timelineZoomRange must satisfy 0 <= startRatio < endRatio <= 1.',
        { field: 'timelineZoomRange' },
      );
    }
  }
  if (
    patch.timelineSwimlaneGroupBy !== undefined &&
    !VALID_TIMELINE_GROUP_BY.has(patch.timelineSwimlaneGroupBy)
  ) {
    return err('INVALID_INPUT', 'Unsupported timelineSwimlaneGroupBy.', {
      field: 'timelineSwimlaneGroupBy',
    });
  }
  if (
    patch.timelineGranularity !== undefined &&
    !VALID_TIMELINE_GRANULARITIES.has(patch.timelineGranularity)
  ) {
    return err('INVALID_INPUT', 'Unsupported timelineGranularity.', {
      field: 'timelineGranularity',
    });
  }
  if (
    patch.claimsAdmissionFilter !== undefined &&
    !VALID_CLAIMS_ADMISSION_FILTERS.has(patch.claimsAdmissionFilter)
  ) {
    return err('INVALID_INPUT', 'Unsupported claimsAdmissionFilter.', {
      field: 'claimsAdmissionFilter',
    });
  }
  if (
    patch.includedNodeIds !== undefined &&
    (!Array.isArray(patch.includedNodeIds) ||
      patch.includedNodeIds.some((id) => typeof id !== 'string' || id.trim().length === 0))
  ) {
    return err('INVALID_INPUT', 'includedNodeIds must be an array of non-empty strings.', {
      field: 'includedNodeIds',
    });
  }
  return ok(patch);
}

function validateSheetTitle(rawTitle: unknown, field = 'title'): Result<string> {
  if (typeof rawTitle !== 'string') {
    return err('INVALID_INPUT', 'Sheet title must be a string.', { field });
  }
  const trimmed = rawTitle.trim();
  if (trimmed.length === 0) {
    return err('INVALID_INPUT', 'Sheet title must not be blank.', { field });
  }
  if (charLength(trimmed) > WORKSPACE_SHEET_TITLE_MAX_LENGTH) {
    return err(
      'INVALID_INPUT',
      `Sheet title must not exceed ${WORKSPACE_SHEET_TITLE_MAX_LENGTH} characters.`,
      { field },
    );
  }
  return ok(trimmed);
}

function resolveDefaultSequentialTitle(
  existingSheets: readonly WorkspaceSheet[],
  baseTitle: string,
): string {
  const existingTitles = new Set(existingSheets.map((sheet) => sheet.title));
  if (!existingTitles.has(baseTitle)) {
    return baseTitle;
  }
  for (let n = 2; n <= MAX_WORKSPACE_SHEETS_PER_CASE + 10; n += 1) {
    const suffix = ` (${n})`;
    const maxBaseLen = WORKSPACE_SHEET_TITLE_MAX_LENGTH - charLength(suffix);
    const candidate = `${sliceChars(baseTitle, maxBaseLen)}${suffix}`;
    if (!existingTitles.has(candidate)) {
      return candidate;
    }
  }
  return `${sliceChars(baseTitle, WORKSPACE_SHEET_TITLE_MAX_LENGTH - 5)} (99)`;
}

function resolveDuplicatedTitle(
  existingSheets: readonly WorkspaceSheet[],
  sourceTitle: string,
): string {
  const existingTitles = new Set(existingSheets.map((sheet) => sheet.title));
  const firstSuffix = ' のコピー';
  const firstBase = sliceChars(
    sourceTitle,
    WORKSPACE_SHEET_TITLE_MAX_LENGTH - charLength(firstSuffix),
  );
  const firstCandidate = `${firstBase}${firstSuffix}`;
  if (!existingTitles.has(firstCandidate)) {
    return firstCandidate;
  }
  for (let n = 2; n <= MAX_WORKSPACE_SHEETS_PER_CASE + 10; n += 1) {
    const suffix = ` のコピー (${n})`;
    const base = sliceChars(sourceTitle, WORKSPACE_SHEET_TITLE_MAX_LENGTH - charLength(suffix));
    const candidate = `${base}${suffix}`;
    if (!existingTitles.has(candidate)) {
      return candidate;
    }
  }
  return firstCandidate;
}

function isValidIndex(index: unknown, length: number): index is number {
  return (
    typeof index === 'number' &&
    Number.isFinite(index) &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < length
  );
}

export function listSheetKindCatalog(): readonly WorkspaceSheetKindDescriptor[] {
  return WORKSPACE_SHEET_KIND_CATALOG.map((item) => ({ ...item }));
}

export function getSheetKindDescriptor(
  kind: WorkspaceSheetKind,
): Result<WorkspaceSheetKindDescriptor> {
  const found = SHEET_DESCRIPTOR_BY_KIND.get(kind);
  if (!found) {
    return err('INVALID_INPUT', `Unsupported WorkspaceSheetKind: ${String(kind)}`, {
      field: 'sheetKind',
    });
  }
  return ok({ ...found });
}

export function createDefaultSheetState(nowIso: string): Result<WorkspaceSheetCollectionState> {
  if (!isValidIsoTimestamp(nowIso)) {
    return err('INVALID_INPUT', 'nowIso must be a valid ISO-8601 timestamp.', { field: 'nowIso' });
  }
  const initialSheet: WorkspaceSheet = {
    id: DEFAULT_INITIAL_SHEET_ID,
    sheetKind: 'relation-map',
    title: DEFAULT_INITIAL_SHEET_TITLE,
    order: 0,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    viewConfig: {},
  };
  return ok({
    sheets: [initialSheet],
    activeSheetId: DEFAULT_INITIAL_SHEET_ID,
  });
}

export function normalizeSheetState(
  sheets: readonly WorkspaceSheet[] | undefined | null,
  activeSheetId: string | null | undefined,
  fallbackNowIso: string,
): Result<WorkspaceSheetCollectionState> {
  if (!isValidIsoTimestamp(fallbackNowIso)) {
    return err('INVALID_INPUT', 'fallbackNowIso must be a valid ISO-8601 timestamp.', {
      field: 'fallbackNowIso',
    });
  }
  if (!Array.isArray(sheets) || sheets.length === 0) {
    return createDefaultSheetState(fallbackNowIso);
  }

  const seenIds = new Set<string>();
  const validCandidates: WorkspaceSheet[] = [];

  for (const raw of sheets) {
    if (!raw || typeof raw !== 'object') {
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (id.length === 0 || seenIds.has(id)) {
      continue;
    }
    const desc = SHEET_DESCRIPTOR_BY_KIND.get(raw.sheetKind);
    if (!desc) {
      continue;
    }
    seenIds.add(id);

    const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
    const safeTitle =
      rawTitle.length > 0
        ? sliceChars(rawTitle, WORKSPACE_SHEET_TITLE_MAX_LENGTH)
        : desc.defaultTitle;
    const createdAtIso = isValidIsoTimestamp(raw.createdAtIso) ? raw.createdAtIso : fallbackNowIso;
    const updatedAtIso = isValidIsoTimestamp(raw.updatedAtIso) ? raw.updatedAtIso : createdAtIso;
    const rawOrder =
      typeof raw.order === 'number' && Number.isFinite(raw.order)
        ? raw.order
        : validCandidates.length;

    const validatedConfig = validateViewConfigPatch(raw.viewConfig);
    validCandidates.push({
      id,
      sheetKind: raw.sheetKind,
      title: safeTitle,
      order: rawOrder,
      createdAtIso,
      updatedAtIso,
      viewConfig: validatedConfig.ok ? deepCloneViewConfig(validatedConfig.value) : {},
    });

    if (validCandidates.length >= MAX_WORKSPACE_SHEETS_PER_CASE) {
      break;
    }
  }

  if (validCandidates.length === 0) {
    return createDefaultSheetState(fallbackNowIso);
  }

  const sorted = [...validCandidates]
    .sort((a, b) => a.order - b.order)
    .map((sheet, idx) => deepCloneSheet(sheet, idx));

  const trimmedActive = typeof activeSheetId === 'string' ? activeSheetId.trim() : '';
  const hasActive = trimmedActive.length > 0 && sorted.some((s) => s.id === trimmedActive);
  return ok({
    sheets: sorted,
    activeSheetId: hasActive ? trimmedActive : sorted[0]!.id,
  });
}

export function addSheet(
  state: WorkspaceSheetCollectionState,
  input: CreateWorkspaceSheetInput,
): Result<WorkspaceSheetCollectionState> {
  if (!state || !Array.isArray(state.sheets)) {
    return err('INVALID_INPUT', 'state must be a valid WorkspaceSheetCollectionState.', {
      field: 'state',
    });
  }
  if (!input || typeof input !== 'object') {
    return err('INVALID_INPUT', 'input must be an object.', { field: 'input' });
  }
  if (state.sheets.length >= MAX_WORKSPACE_SHEETS_PER_CASE) {
    return err(
      'INVARIANT_VIOLATION',
      `Cannot exceed ${MAX_WORKSPACE_SHEETS_PER_CASE} workspace sheets per case.`,
    );
  }
  if (typeof input.id !== 'string' || input.id.trim().length === 0) {
    return err('INVALID_INPUT', 'Sheet id must be a non-empty string.', { field: 'id' });
  }
  const trimmedId = input.id.trim();
  if (state.sheets.some((s) => s.id === trimmedId)) {
    return err('INVALID_INPUT', `Sheet id "${trimmedId}" already exists.`, { field: 'id' });
  }
  const desc = SHEET_DESCRIPTOR_BY_KIND.get(input.sheetKind);
  if (!desc) {
    return err('INVALID_INPUT', `Unsupported WorkspaceSheetKind: ${String(input.sheetKind)}`, {
      field: 'sheetKind',
    });
  }
  if (!isValidIsoTimestamp(input.nowIso)) {
    return err('INVALID_INPUT', 'nowIso must be a valid ISO-8601 timestamp.', { field: 'nowIso' });
  }

  let resolvedTitle: string;
  if (input.title !== undefined) {
    const validatedTitle = validateSheetTitle(input.title, 'title');
    if (!validatedTitle.ok) {
      return validatedTitle;
    }
    resolvedTitle = validatedTitle.value;
  } else {
    resolvedTitle = resolveDefaultSequentialTitle(state.sheets, desc.defaultTitle);
  }

  const validatedConfig = validateViewConfigPatch(input.initialViewConfig);
  if (!validatedConfig.ok) {
    return validatedConfig;
  }

  const existingCloned = state.sheets.map((s, idx) => deepCloneSheet(s, idx));
  const nextSheet: WorkspaceSheet = {
    id: trimmedId,
    sheetKind: input.sheetKind,
    title: resolvedTitle,
    order: existingCloned.length,
    createdAtIso: input.nowIso,
    updatedAtIso: input.nowIso,
    viewConfig: deepCloneViewConfig(validatedConfig.value),
  };

  return ok({
    sheets: [...existingCloned, nextSheet],
    activeSheetId: nextSheet.id,
  });
}

export function duplicateSheet(
  state: WorkspaceSheetCollectionState,
  input: DuplicateWorkspaceSheetInput,
): Result<WorkspaceSheetCollectionState> {
  if (!state || !Array.isArray(state.sheets)) {
    return err('INVALID_INPUT', 'state must be a valid WorkspaceSheetCollectionState.', {
      field: 'state',
    });
  }
  if (!input || typeof input !== 'object') {
    return err('INVALID_INPUT', 'input must be an object.', { field: 'input' });
  }
  if (state.sheets.length >= MAX_WORKSPACE_SHEETS_PER_CASE) {
    return err(
      'INVARIANT_VIOLATION',
      `Cannot exceed ${MAX_WORKSPACE_SHEETS_PER_CASE} workspace sheets per case.`,
    );
  }
  if (typeof input.sourceSheetId !== 'string' || input.sourceSheetId.trim().length === 0) {
    return err('INVALID_INPUT', 'sourceSheetId must be a non-empty string.', {
      field: 'sourceSheetId',
    });
  }
  if (typeof input.newSheetId !== 'string' || input.newSheetId.trim().length === 0) {
    return err('INVALID_INPUT', 'newSheetId must be a non-empty string.', {
      field: 'newSheetId',
    });
  }
  const newId = input.newSheetId.trim();
  if (state.sheets.some((s) => s.id === newId)) {
    return err('INVALID_INPUT', `Sheet id "${newId}" already exists.`, { field: 'newSheetId' });
  }
  if (!isValidIsoTimestamp(input.nowIso)) {
    return err('INVALID_INPUT', 'nowIso must be a valid ISO-8601 timestamp.', { field: 'nowIso' });
  }

  const sourceIndex = state.sheets.findIndex((s) => s.id === input.sourceSheetId);
  if (sourceIndex === -1) {
    return err('NOT_FOUND', `Sheet "${input.sourceSheetId}" was not found.`, {
      field: 'sourceSheetId',
    });
  }
  const source = state.sheets[sourceIndex]!;
  const duplicatedTitle = resolveDuplicatedTitle(state.sheets, source.title);
  const duplicatedSheet: WorkspaceSheet = {
    id: newId,
    sheetKind: source.sheetKind,
    title: duplicatedTitle,
    order: sourceIndex + 1,
    createdAtIso: input.nowIso,
    updatedAtIso: input.nowIso,
    viewConfig: deepCloneViewConfig(source.viewConfig),
  };

  const nextList: WorkspaceSheet[] = [];
  for (let i = 0; i < state.sheets.length; i += 1) {
    nextList.push(deepCloneSheet(state.sheets[i]!, nextList.length));
    if (i === sourceIndex) {
      nextList.push(deepCloneSheet(duplicatedSheet, nextList.length));
    }
  }

  return ok({
    sheets: nextList,
    activeSheetId: newId,
  });
}

export function renameSheet(
  state: WorkspaceSheetCollectionState,
  sheetId: string,
  nextTitle: string,
  nowIso: string,
): Result<WorkspaceSheetCollectionState> {
  if (!state || !Array.isArray(state.sheets)) {
    return err('INVALID_INPUT', 'state must be a valid WorkspaceSheetCollectionState.', {
      field: 'state',
    });
  }
  if (typeof sheetId !== 'string' || sheetId.trim().length === 0) {
    return err('INVALID_INPUT', 'sheetId must be a non-empty string.', { field: 'sheetId' });
  }
  const validatedTitle = validateSheetTitle(nextTitle, 'nextTitle');
  if (!validatedTitle.ok) {
    return validatedTitle;
  }
  if (!isValidIsoTimestamp(nowIso)) {
    return err('INVALID_INPUT', 'nowIso must be a valid ISO-8601 timestamp.', { field: 'nowIso' });
  }
  const targetIndex = state.sheets.findIndex((s) => s.id === sheetId);
  if (targetIndex === -1) {
    return err('NOT_FOUND', `Sheet "${sheetId}" was not found.`, { field: 'sheetId' });
  }

  const nextSheets = state.sheets.map((sheet, idx) => {
    const cloned = deepCloneSheet(sheet, idx);
    if (idx !== targetIndex) {
      return cloned;
    }
    return {
      ...cloned,
      title: validatedTitle.value,
      updatedAtIso: nowIso,
    };
  });

  return ok({
    sheets: nextSheets,
    activeSheetId: state.activeSheetId,
  });
}

export function reorderSheets(
  state: WorkspaceSheetCollectionState,
  fromIndex: number,
  toIndex: number,
  nowIso: string,
): Result<WorkspaceSheetCollectionState> {
  if (!state || !Array.isArray(state.sheets)) {
    return err('INVALID_INPUT', 'state must be a valid WorkspaceSheetCollectionState.', {
      field: 'state',
    });
  }
  if (!isValidIsoTimestamp(nowIso)) {
    return err('INVALID_INPUT', 'nowIso must be a valid ISO-8601 timestamp.', { field: 'nowIso' });
  }
  if (!isValidIndex(fromIndex, state.sheets.length)) {
    return err('INVALID_INPUT', 'fromIndex is out of bounds.', { field: 'fromIndex' });
  }
  if (!isValidIndex(toIndex, state.sheets.length)) {
    return err('INVALID_INPUT', 'toIndex is out of bounds.', { field: 'toIndex' });
  }

  const cloned = state.sheets.map((s, idx) => deepCloneSheet(s, idx));
  if (fromIndex === toIndex) {
    return ok({
      sheets: cloned,
      activeSheetId: state.activeSheetId,
    });
  }

  const [moved] = cloned.splice(fromIndex, 1);
  if (!moved) {
    return err('INVALID_INPUT', 'Unable to move sheet at fromIndex.', { field: 'fromIndex' });
  }
  cloned.splice(toIndex, 0, {
    ...moved,
    updatedAtIso: nowIso,
  });

  const renumbered = cloned.map((sheet, idx) => deepCloneSheet(sheet, idx));
  return ok({
    sheets: renumbered,
    activeSheetId: state.activeSheetId,
  });
}

export function deleteSheet(
  state: WorkspaceSheetCollectionState,
  sheetId: string,
): Result<WorkspaceSheetCollectionState> {
  if (!state || !Array.isArray(state.sheets)) {
    return err('INVALID_INPUT', 'state must be a valid WorkspaceSheetCollectionState.', {
      field: 'state',
    });
  }
  if (typeof sheetId !== 'string' || sheetId.trim().length === 0) {
    return err('INVALID_INPUT', 'sheetId must be a non-empty string.', { field: 'sheetId' });
  }
  const targetIndex = state.sheets.findIndex((s) => s.id === sheetId);
  if (targetIndex === -1) {
    return err('NOT_FOUND', `Sheet "${sheetId}" was not found.`, { field: 'sheetId' });
  }
  if (state.sheets.length <= 1) {
    return err('INVARIANT_VIOLATION', 'Cannot delete the last remaining workspace sheet.');
  }

  const remaining = state.sheets
    .filter((_, idx) => idx !== targetIndex)
    .map((sheet, idx) => deepCloneSheet(sheet, idx));

  const nextActiveId =
    state.activeSheetId === sheetId
      ? remaining[Math.min(targetIndex, remaining.length - 1)]!.id
      : state.activeSheetId;

  return ok({
    sheets: remaining,
    activeSheetId: nextActiveId,
  });
}

export function selectSheet(
  state: WorkspaceSheetCollectionState,
  sheetId: string,
): Result<WorkspaceSheetCollectionState> {
  if (!state || !Array.isArray(state.sheets)) {
    return err('INVALID_INPUT', 'state must be a valid WorkspaceSheetCollectionState.', {
      field: 'state',
    });
  }
  if (typeof sheetId !== 'string' || sheetId.trim().length === 0) {
    return err('INVALID_INPUT', 'sheetId must be a non-empty string.', { field: 'sheetId' });
  }
  if (!state.sheets.some((s) => s.id === sheetId)) {
    return err('NOT_FOUND', `Sheet "${sheetId}" was not found.`, { field: 'sheetId' });
  }

  return ok({
    sheets: state.sheets.map((s, idx) => deepCloneSheet(s, idx)),
    activeSheetId: sheetId,
  });
}

export function updateSheetViewConfig(
  state: WorkspaceSheetCollectionState,
  sheetId: string,
  patch: Partial<WorkspaceSheetViewConfig>,
  nowIso: string,
): Result<WorkspaceSheetCollectionState> {
  if (!state || !Array.isArray(state.sheets)) {
    return err('INVALID_INPUT', 'state must be a valid WorkspaceSheetCollectionState.', {
      field: 'state',
    });
  }
  if (typeof sheetId !== 'string' || sheetId.trim().length === 0) {
    return err('INVALID_INPUT', 'sheetId must be a non-empty string.', { field: 'sheetId' });
  }
  if (!isValidIsoTimestamp(nowIso)) {
    return err('INVALID_INPUT', 'nowIso must be a valid ISO-8601 timestamp.', { field: 'nowIso' });
  }
  const validatedPatch = validateViewConfigPatch(patch);
  if (!validatedPatch.ok) {
    return validatedPatch;
  }
  const targetIndex = state.sheets.findIndex((s) => s.id === sheetId);
  if (targetIndex === -1) {
    return err('NOT_FOUND', `Sheet "${sheetId}" was not found.`, { field: 'sheetId' });
  }

  const nextSheets = state.sheets.map((sheet, idx) => {
    const cloned = deepCloneSheet(sheet, idx);
    if (idx !== targetIndex) {
      return cloned;
    }
    const merged: WorkspaceSheetViewConfig = deepCloneViewConfig({
      ...cloned.viewConfig,
      ...validatedPatch.value,
    });
    return {
      ...cloned,
      updatedAtIso: nowIso,
      viewConfig: merged,
    };
  });

  return ok({
    sheets: nextSheets,
    activeSheetId: state.activeSheetId,
  });
}

export function setSheetNodePosition(
  state: WorkspaceSheetCollectionState,
  sheetId: string,
  nodeId: string,
  coord: SheetNodeCoord,
  nowIso: string,
): Result<WorkspaceSheetCollectionState> {
  if (!state || !Array.isArray(state.sheets)) {
    return err('INVALID_INPUT', 'state must be a valid WorkspaceSheetCollectionState.', {
      field: 'state',
    });
  }
  if (typeof sheetId !== 'string' || sheetId.trim().length === 0) {
    return err('INVALID_INPUT', 'sheetId must be a non-empty string.', { field: 'sheetId' });
  }
  if (typeof nodeId !== 'string' || nodeId.trim().length === 0) {
    return err('INVALID_INPUT', 'nodeId must be a non-empty string.', { field: 'nodeId' });
  }
  if (!isFiniteCoord(coord)) {
    return err('INVALID_INPUT', 'coord must have finite x and y numbers.', { field: 'coord' });
  }
  if (!isValidIsoTimestamp(nowIso)) {
    return err('INVALID_INPUT', 'nowIso must be a valid ISO-8601 timestamp.', { field: 'nowIso' });
  }
  const targetIndex = state.sheets.findIndex((s) => s.id === sheetId);
  if (targetIndex === -1) {
    return err('NOT_FOUND', `Sheet "${sheetId}" was not found.`, { field: 'sheetId' });
  }
  const target = state.sheets[targetIndex]!;
  if (target.sheetKind !== 'relation-map') {
    return err(
      'INVARIANT_VIOLATION',
      'Sheet-specific node coordinates are only supported on relation-map sheets.',
      { field: 'sheetKind' },
    );
  }

  const trimmedNodeId = nodeId.trim();
  const nextSheets = state.sheets.map((sheet, idx) => {
    const cloned = deepCloneSheet(sheet, idx);
    if (idx !== targetIndex) {
      return cloned;
    }
    const nextPositions: Record<string, SheetNodeCoord> = {
      ...(cloned.viewConfig.nodePositionsById ?? {}),
      [trimmedNodeId]: { x: coord.x, y: coord.y },
    };
    return {
      ...cloned,
      updatedAtIso: nowIso,
      viewConfig: {
        ...cloned.viewConfig,
        nodePositionsById: nextPositions,
      },
    };
  });

  return ok({
    sheets: nextSheets,
    activeSheetId: state.activeSheetId,
  });
}

export function resolveSheetNodePosition(
  sheet: WorkspaceSheet,
  nodeId: string,
  fallbackCoord: SheetNodeCoord,
): SheetNodeCoord {
  const custom = sheet?.viewConfig?.nodePositionsById?.[nodeId];
  if (isFiniteCoord(custom)) {
    return { x: custom.x, y: custom.y };
  }
  return { x: fallbackCoord.x, y: fallbackCoord.y };
}

export function isSpecializedPageTabView(viewId: UnifiedShellViewId): boolean {
  return viewId !== 'graph' && viewId !== 'timeline';
}

export function openOrFocusPageTab(
  state: OpenPageTabCollectionState,
  viewId: UnifiedShellViewId,
  title: string,
  nowIso: string,
): Result<OpenPageTabCollectionState> {
  if (!state || !Array.isArray(state.tabs)) {
    return err('INVALID_INPUT', 'state must be a valid OpenPageTabCollectionState.', {
      field: 'state',
    });
  }
  if (typeof viewId !== 'string' || !isSpecializedPageTabView(viewId)) {
    return err(
      'INVALID_INPUT',
      `View "${String(viewId)}" is managed as a persistent sheet, not a specialized page tab.`,
      { field: 'viewId' },
    );
  }
  if (typeof title !== 'string' || title.trim().length === 0) {
    return err('INVALID_INPUT', 'Page tab title must not be blank.', { field: 'title' });
  }
  if (!isValidIsoTimestamp(nowIso)) {
    return err('INVALID_INPUT', 'nowIso must be a valid ISO-8601 timestamp.', { field: 'nowIso' });
  }

  const trimmedTitle = sliceChars(title.trim(), WORKSPACE_SHEET_TITLE_MAX_LENGTH);
  const existingIndex = state.tabs.findIndex((tab) => tab.viewId === viewId);
  if (existingIndex !== -1) {
    const clonedTabs: OpenPageTab[] = state.tabs.map((tab, idx) =>
      idx === existingIndex ? { ...tab, title: trimmedTitle } : { ...tab },
    );
    return ok({
      tabs: clonedTabs,
      activePageViewId: viewId,
    });
  }

  const clonedTabs: OpenPageTab[] = [
    ...state.tabs.map((tab) => ({ ...tab })),
    {
      viewId,
      title: trimmedTitle,
      openedAtIso: nowIso,
    },
  ];
  return ok({
    tabs: clonedTabs,
    activePageViewId: viewId,
  });
}

export function closePageTab(
  state: OpenPageTabCollectionState,
  viewId: UnifiedShellViewId,
): Result<OpenPageTabCollectionState> {
  if (!state || !Array.isArray(state.tabs)) {
    return err('INVALID_INPUT', 'state must be a valid OpenPageTabCollectionState.', {
      field: 'state',
    });
  }
  const targetIndex = state.tabs.findIndex((tab) => tab.viewId === viewId);
  if (targetIndex === -1) {
    return err('NOT_FOUND', `Page tab "${String(viewId)}" is not open.`, { field: 'viewId' });
  }

  const remaining = state.tabs.filter((_, idx) => idx !== targetIndex).map((tab) => ({ ...tab }));

  let nextActive: UnifiedShellViewId | null = state.activePageViewId;
  if (state.activePageViewId === viewId) {
    if (remaining.length === 0) {
      nextActive = null;
    } else {
      const nextIdx = Math.min(targetIndex, remaining.length - 1);
      nextActive = remaining[nextIdx]!.viewId;
    }
  }

  return ok({
    tabs: remaining,
    activePageViewId: nextActive,
  });
}

export function reorderPageTabs(
  state: OpenPageTabCollectionState,
  fromIndex: number,
  toIndex: number,
): Result<OpenPageTabCollectionState> {
  if (!state || !Array.isArray(state.tabs)) {
    return err('INVALID_INPUT', 'state must be a valid OpenPageTabCollectionState.', {
      field: 'state',
    });
  }
  if (!isValidIndex(fromIndex, state.tabs.length)) {
    return err('INVALID_INPUT', 'fromIndex is out of bounds.', { field: 'fromIndex' });
  }
  if (!isValidIndex(toIndex, state.tabs.length)) {
    return err('INVALID_INPUT', 'toIndex is out of bounds.', { field: 'toIndex' });
  }

  const cloned = state.tabs.map((tab) => ({ ...tab }));
  if (fromIndex !== toIndex) {
    const [moved] = cloned.splice(fromIndex, 1);
    if (moved) {
      cloned.splice(toIndex, 0, moved);
    }
  }

  return ok({
    tabs: cloned,
    activePageViewId: state.activePageViewId,
  });
}

export function clearActivePageTab(state: OpenPageTabCollectionState): OpenPageTabCollectionState {
  return {
    tabs: (state?.tabs ?? []).map((tab) => ({ ...tab })),
    activePageViewId: null,
  };
}

export function createWorkspaceSheetEngine(): WorkspaceSheetEngine {
  return {
    listSheetKindCatalog,
    getSheetKindDescriptor,
    createDefaultSheetState,
    normalizeSheetState,
    addSheet,
    duplicateSheet,
    renameSheet,
    reorderSheets,
    deleteSheet,
    selectSheet,
    updateSheetViewConfig,
    setSheetNodePosition,
    resolveSheetNodePosition,
    openOrFocusPageTab,
    closePageTab,
    reorderPageTabs,
    clearActivePageTab,
    isSpecializedPageTabView,
  };
}
