import { describe, expect, it } from 'vitest';
import type { UnifiedShellViewId } from '../../config/workspaceFlowAndWindowPolicy.contract';
import { createWorkspaceSheetEngine } from '../workspaceSheetEngine';
import {
  DEFAULT_INITIAL_SHEET_ID,
  DEFAULT_INITIAL_SHEET_TITLE,
  MAX_WORKSPACE_SHEETS_PER_CASE,
  type OpenPageTabCollectionState,
  WORKSPACE_SHEET_KIND_CATALOG,
  WORKSPACE_SHEET_TITLE_MAX_LENGTH,
  type WorkspaceSheet,
  type WorkspaceSheetCollectionState,
  type WorkspaceSheetKind,
} from '../workspaceSheetEngine.contract';

const engine = createWorkspaceSheetEngine();
const NOW_ISO = '2026-12-29T00:00:00.000Z';
const LATER_ISO = '2026-12-29T01:00:00.000Z';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

describe('D-37 WorkspaceSheetEngine (Rev.1) — Stage A: Confirmation (D37-C01〜C14)', () => {
  it('D37-C01: listSheetKindCatalog & getSheetKindDescriptor return all 12 kinds in fixed order with 6 graphical / 6 non-graphical', () => {
    const catalog = engine.listSheetKindCatalog();
    expect(catalog).toHaveLength(12);
    expect(catalog).toEqual(WORKSPACE_SHEET_KIND_CATALOG);

    const graphicalCount = catalog.filter((d) => d.isGraphicalCanvas).length;
    const listCount = catalog.filter((d) => !d.isGraphicalCanvas).length;
    expect(graphicalCount).toBe(6);
    expect(listCount).toBe(6);

    const byCategory = {
      relation: catalog.filter((d) => d.category === 'relation').length,
      timeline: catalog.filter((d) => d.category === 'timeline').length,
      actor: catalog.filter((d) => d.category === 'actor').length,
      claims: catalog.filter((d) => d.category === 'claims').length,
    };
    expect(byCategory).toEqual({ relation: 1, timeline: 5, actor: 5, claims: 1 });

    for (const entry of catalog) {
      const desc = engine.getSheetKindDescriptor(entry.kind);
      expect(desc.ok).toBe(true);
      if (desc.ok) {
        expect(desc.value).toEqual(entry);
      }
    }
  });

  it('D37-C02: createDefaultSheetState initializes a single relation-map sheet', () => {
    const res = engine.createDefaultSheetState(NOW_ISO);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.value.sheets).toHaveLength(1);
    expect(res.value.activeSheetId).toBe(DEFAULT_INITIAL_SHEET_ID);
    expect(res.value.sheets[0]).toMatchObject({
      id: DEFAULT_INITIAL_SHEET_ID,
      sheetKind: 'relation-map',
      title: DEFAULT_INITIAL_SHEET_TITLE,
      order: 0,
      createdAtIso: NOW_ISO,
      updatedAtIso: NOW_ISO,
    });
  });

  it('D37-C03: normalizeSheetState migrates legacy Vault undefined/null/empty sheets without error', () => {
    for (const legacy of [undefined, null, [] as WorkspaceSheet[]]) {
      const res = engine.normalizeSheetState(legacy, undefined, NOW_ISO);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      expect(res.value.sheets).toHaveLength(1);
      expect(res.value.sheets[0]?.id).toBe(DEFAULT_INITIAL_SHEET_ID);
      expect(res.value.sheets[0]?.sheetKind).toBe('relation-map');
      expect(res.value.activeSheetId).toBe(DEFAULT_INITIAL_SHEET_ID);
    }
  });

  it('D37-C04: addSheet allows unlimited same-kind sheets across all 12 kinds with deterministic sequential numbering', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    expect(init.ok).toBe(true);
    if (!init.ok) return;
    let state = init.value;

    // Add 2 more relation-map sheets
    const r2 = engine.addSheet(state, {
      id: 'rel-2',
      sheetKind: 'relation-map',
      nowIso: LATER_ISO,
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    state = r2.value;
    expect(state.sheets[1]?.title).toBe('関係マップ (2)');
    expect(state.activeSheetId).toBe('rel-2');

    const r3 = engine.addSheet(state, {
      id: 'rel-3',
      sheetKind: 'relation-map',
      nowIso: LATER_ISO,
    });
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    state = r3.value;
    expect(state.sheets[2]?.title).toBe('関係マップ (3)');
    expect(state.activeSheetId).toBe('rel-3');

    // Add 2 timeline-swimlane sheets
    const t1 = engine.addSheet(state, {
      id: 'tl-1',
      sheetKind: 'timeline-swimlane',
      nowIso: LATER_ISO,
    });
    expect(t1.ok).toBe(true);
    if (!t1.ok) return;
    state = t1.value;
    expect(state.sheets[3]?.title).toBe('スイムレーン年表');

    const t2 = engine.addSheet(state, {
      id: 'tl-2',
      sheetKind: 'timeline-swimlane',
      nowIso: LATER_ISO,
    });
    expect(t2.ok).toBe(true);
    if (!t2.ok) return;
    state = t2.value;
    expect(state.sheets[4]?.title).toBe('スイムレーン年表 (2)');

    // Add remaining 10 kinds
    for (const desc of WORKSPACE_SHEET_KIND_CATALOG) {
      if (desc.kind === 'relation-map' || desc.kind === 'timeline-swimlane') continue;
      const added = engine.addSheet(state, {
        id: `kind-${desc.kind}`,
        sheetKind: desc.kind,
        nowIso: LATER_ISO,
      });
      expect(added.ok, `addSheet(${desc.kind})`).toBe(true);
      if (!added.ok) return;
      state = added.value;
    }
    expect(state.sheets).toHaveLength(15);
    expect(state.sheets.map((s) => s.order)).toEqual(state.sheets.map((_, i) => i));
  });

  it('D37-C05: addSheet reuses smallest unused sequential number after middle sheet deletion', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const r2 = engine.addSheet(init.value, {
      id: 'rel-2',
      sheetKind: 'relation-map',
      nowIso: NOW_ISO,
    });
    if (!r2.ok) throw new Error('r2 failed');
    const r3 = engine.addSheet(r2.value, {
      id: 'rel-3',
      sheetKind: 'relation-map',
      nowIso: NOW_ISO,
    });
    if (!r3.ok) throw new Error('r3 failed');

    const deleted = engine.deleteSheet(r3.value, 'rel-2');
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;

    const readded = engine.addSheet(deleted.value, {
      id: 'rel-4',
      sheetKind: 'relation-map',
      nowIso: LATER_ISO,
    });
    expect(readded.ok).toBe(true);
    if (!readded.ok) return;
    expect(readded.value.sheets.find((s) => s.id === 'rel-4')?.title).toBe('関係マップ (2)');
  });

  it('D37-C06: duplicateSheet inserts right after source, deep-copies viewConfig, and renumbers order', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const configured = engine.updateSheetViewConfig(
      init.value,
      DEFAULT_INITIAL_SHEET_ID,
      {
        nodeScopeMode: 'selected-only',
        includedNodeIds: ['n-1', 'n-2'],
        nodePositionsById: { 'n-1': { x: 100, y: 200 } },
        timelineGranularity: 'day',
      },
      NOW_ISO,
    );
    expect(configured.ok).toBe(true);
    if (!configured.ok) return;

    const withSecond = engine.addSheet(configured.value, {
      id: 'claims-1',
      sheetKind: 'claims-matrix',
      nowIso: NOW_ISO,
    });
    if (!withSecond.ok) throw new Error('add failed');

    const dup = engine.duplicateSheet(withSecond.value, {
      sourceSheetId: DEFAULT_INITIAL_SHEET_ID,
      newSheetId: 'rel-dup-1',
      nowIso: LATER_ISO,
    });
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;

    expect(dup.value.sheets.map((s) => s.id)).toEqual([
      DEFAULT_INITIAL_SHEET_ID,
      'rel-dup-1',
      'claims-1',
    ]);
    expect(dup.value.sheets.map((s) => s.order)).toEqual([0, 1, 2]);
    expect(dup.value.activeSheetId).toBe('rel-dup-1');

    const copied = dup.value.sheets[1]!;
    expect(copied.title).toBe('関係マップ のコピー');
    expect(copied.viewConfig.nodeScopeMode).toBe('selected-only');
    expect(copied.viewConfig.includedNodeIds).toEqual(['n-1', 'n-2']);
    expect(copied.viewConfig.nodePositionsById).toEqual({ 'n-1': { x: 100, y: 200 } });
    expect(copied.viewConfig.timelineGranularity).toBe('day');
    expect(copied.viewConfig.includedNodeIds).not.toBe(
      dup.value.sheets[0]!.viewConfig.includedNodeIds,
    );
    expect(copied.viewConfig.nodePositionsById).not.toBe(
      dup.value.sheets[0]!.viewConfig.nodePositionsById,
    );
  });

  it('D37-C07: renameSheet trims whitespace and updates updatedAtIso', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');

    const renamed = engine.renameSheet(
      init.value,
      DEFAULT_INITIAL_SHEET_ID,
      '  未払賃金マップ  ',
      LATER_ISO,
    );
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;
    expect(renamed.value.sheets[0]?.title).toBe('未払賃金マップ');
    expect(renamed.value.sheets[0]?.updatedAtIso).toBe(LATER_ISO);
    expect(renamed.value.sheets[0]?.createdAtIso).toBe(NOW_ISO);
  });

  it('D37-C08: reorderSheets moves items and renumbers order 0..n-1; identical index returns idempotent copy', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const s2 = engine.addSheet(init.value, {
      id: 's-2',
      sheetKind: 'timeline-swimlane',
      nowIso: NOW_ISO,
    });
    if (!s2.ok) throw new Error('s2 failed');
    const s3 = engine.addSheet(s2.value, {
      id: 's-3',
      sheetKind: 'claims-matrix',
      nowIso: NOW_ISO,
    });
    if (!s3.ok) throw new Error('s3 failed');

    const moved = engine.reorderSheets(s3.value, 0, 2, LATER_ISO);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.value.sheets.map((s) => s.id)).toEqual(['s-2', 's-3', DEFAULT_INITIAL_SHEET_ID]);
    expect(moved.value.sheets.map((s) => s.order)).toEqual([0, 1, 2]);

    const same = engine.reorderSheets(moved.value, 1, 1, LATER_ISO);
    expect(same.ok).toBe(true);
    if (!same.ok) return;
    expect(same.value.sheets.map((s) => s.id)).toEqual(['s-2', 's-3', DEFAULT_INITIAL_SHEET_ID]);
    expect(same.value).not.toBe(moved.value);
  });

  it('D37-C09: deleteSheet chooses remaining[Math.min(deletedIndex, remaining.length - 1)] as next activeSheetId', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const s2 = engine.addSheet(init.value, {
      id: 's-2',
      sheetKind: 'timeline-list',
      nowIso: NOW_ISO,
    });
    if (!s2.ok) throw new Error('s2 failed');
    const s3 = engine.addSheet(s2.value, {
      id: 's-3',
      sheetKind: 'claims-matrix',
      nowIso: NOW_ISO,
    });
    if (!s3.ok) throw new Error('s3 failed');

    // Delete last (active) -> moves to new last (s-2)
    const delLast = engine.deleteSheet(s3.value, 's-3');
    expect(delLast.ok).toBe(true);
    if (!delLast.ok) return;
    expect(delLast.value.activeSheetId).toBe('s-2');
    expect(delLast.value.sheets.map((s) => s.order)).toEqual([0, 1]);

    // Select first and delete first -> moves to index 0 (s-2)
    const selFirst = engine.selectSheet(s3.value, DEFAULT_INITIAL_SHEET_ID);
    expect(selFirst.ok).toBe(true);
    if (!selFirst.ok) return;
    const delFirst = engine.deleteSheet(selFirst.value, DEFAULT_INITIAL_SHEET_ID);
    expect(delFirst.ok).toBe(true);
    if (!delFirst.ok) return;
    expect(delFirst.value.activeSheetId).toBe('s-2');

    // Select middle (s-2) and delete middle -> moves to index 1 (s-3)
    const selMid = engine.selectSheet(s3.value, 's-2');
    if (!selMid.ok) return;
    const delMid = engine.deleteSheet(selMid.value, 's-2');
    expect(delMid.ok).toBe(true);
    if (!delMid.ok) return;
    expect(delMid.value.activeSheetId).toBe('s-3');
  });

  it('D37-C10: updateSheetViewConfig partially merges only the target sheet viewConfig', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const s2 = engine.addSheet(init.value, {
      id: 'tl-1',
      sheetKind: 'timeline-swimlane',
      nowIso: NOW_ISO,
    });
    if (!s2.ok) throw new Error('s2 failed');

    const updated = engine.updateSheetViewConfig(
      s2.value,
      'tl-1',
      {
        timelineGranularity: 'day',
        timelineZoomRange: { startRatio: 0.2, endRatio: 0.8 },
        focusActorId: 'ACT-1',
        claimsAdmissionFilter: 'denied',
      },
      LATER_ISO,
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    expect(updated.value.sheets[1]?.viewConfig).toMatchObject({
      timelineGranularity: 'day',
      timelineZoomRange: { startRatio: 0.2, endRatio: 0.8 },
      focusActorId: 'ACT-1',
      claimsAdmissionFilter: 'denied',
    });
    expect(updated.value.sheets[0]?.viewConfig.timelineGranularity).toBeUndefined();
  });

  it('D37-C11: setSheetNodePosition & resolveSheetNodePosition isolate relation-map coordinates per sheet with fallback', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const s2 = engine.addSheet(init.value, {
      id: 'rel-2',
      sheetKind: 'relation-map',
      nowIso: NOW_ISO,
    });
    if (!s2.ok) throw new Error('s2 failed');

    const moved = engine.setSheetNodePosition(
      s2.value,
      'rel-2',
      'node-1',
      { x: 420, y: 310 },
      LATER_ISO,
    );
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;

    const sheet1 = moved.value.sheets[0]!;
    const sheet2 = moved.value.sheets[1]!;
    expect(engine.resolveSheetNodePosition(sheet2, 'node-1', { x: 10, y: 20 })).toEqual({
      x: 420,
      y: 310,
    });
    expect(engine.resolveSheetNodePosition(sheet1, 'node-1', { x: 10, y: 20 })).toEqual({
      x: 10,
      y: 20,
    });
    expect(engine.resolveSheetNodePosition(sheet2, 'node-unset', { x: 55, y: 66 })).toEqual({
      x: 55,
      y: 66,
    });
  });

  it('D37-C12: isSpecializedPageTabView returns false only for graph and timeline, true for all specialized views', () => {
    expect(engine.isSpecializedPageTabView('graph')).toBe(false);
    expect(engine.isSpecializedPageTabView('timeline')).toBe(false);

    const specialized: readonly UnifiedShellViewId[] = [
      'evidence',
      'payments',
      'law-ai',
      'output',
      'workspace-settings',
      'workspace-trash',
      'cross-pseudonyms',
      'cross-actors',
      'cross-laws',
      'cross-assets',
      'cross-templates',
      'global-ai',
      'global-sync',
      'global-vault',
      'help-guide',
      'help-security',
      'help-modes',
      'help-faq',
      'overview',
      'guest-share',
    ];
    for (const viewId of specialized) {
      expect(engine.isSpecializedPageTabView(viewId), `viewId=${viewId}`).toBe(true);
    }
  });

  it('D37-C13: openOrFocusPageTab appends once and focuses without duplicating on re-open', () => {
    const empty: OpenPageTabCollectionState = { tabs: [], activePageViewId: null };
    const r1 = engine.openOrFocusPageTab(empty, 'evidence', '証跡・文書・チャット', NOW_ISO);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.value.tabs).toHaveLength(1);
    expect(r1.value.activePageViewId).toBe('evidence');

    const r2 = engine.openOrFocusPageTab(r1.value, 'payments', '金銭・損害精算', LATER_ISO);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.value.tabs).toHaveLength(2);
    expect(r2.value.activePageViewId).toBe('payments');

    const r3 = engine.openOrFocusPageTab(r2.value, 'evidence', '証跡・文書・チャット', LATER_ISO);
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    expect(r3.value.tabs).toHaveLength(2);
    expect(r3.value.activePageViewId).toBe('evidence');
  });

  it('D37-C14: reorderPageTabs, clearActivePageTab, and closePageTab transition deterministically', () => {
    const initial: OpenPageTabCollectionState = {
      tabs: [
        { viewId: 'evidence', title: '証跡', openedAtIso: NOW_ISO },
        { viewId: 'payments', title: '金銭', openedAtIso: NOW_ISO },
        { viewId: 'output', title: '提出', openedAtIso: NOW_ISO },
      ],
      activePageViewId: 'output',
    };

    const reordered = engine.reorderPageTabs(initial, 0, 2);
    expect(reordered.ok).toBe(true);
    if (!reordered.ok) return;
    expect(reordered.value.tabs.map((t) => t.viewId)).toEqual(['payments', 'output', 'evidence']);

    const cleared = engine.clearActivePageTab(reordered.value);
    expect(cleared.activePageViewId).toBeNull();
    expect(cleared.tabs).toHaveLength(3);

    // Close active last tab -> focuses left neighbor
    const closeEnd = engine.closePageTab(initial, 'output');
    expect(closeEnd.ok).toBe(true);
    if (!closeEnd.ok) return;
    expect(closeEnd.value.activePageViewId).toBe('payments');

    // Close remaining until 0 -> activePageViewId becomes null (returns to persistent sheet)
    const c2 = engine.closePageTab(closeEnd.value, 'payments');
    if (!c2.ok) return;
    expect(c2.value.activePageViewId).toBe('evidence');
    const c3 = engine.closePageTab(c2.value, 'evidence');
    expect(c3.ok).toBe(true);
    if (!c3.ok) return;
    expect(c3.value.tabs).toEqual([]);
    expect(c3.value.activePageViewId).toBeNull();
  });
});

describe('D-37 WorkspaceSheetEngine (Rev.1) — Stage B: Black-Box Falsification (D37-F01〜F12)', () => {
  it('D37-F01: rejects blank title/id/nodeId with INVALID_INPUT (no silent fallback)', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');

    for (const blank of ['', '   ', '\t\n']) {
      const r1 = engine.renameSheet(init.value, DEFAULT_INITIAL_SHEET_ID, blank, LATER_ISO);
      expect(!r1.ok && r1.error.code === 'INVALID_INPUT').toBe(true);
    }

    const blankId = engine.addSheet(init.value, {
      id: '  ',
      sheetKind: 'relation-map',
      nowIso: NOW_ISO,
    });
    expect(!blankId.ok && blankId.error.code === 'INVALID_INPUT').toBe(true);

    const blankTitle = engine.addSheet(init.value, {
      id: 's-new',
      sheetKind: 'relation-map',
      title: '   ',
      nowIso: NOW_ISO,
    });
    expect(!blankTitle.ok && blankTitle.error.code === 'INVALID_INPUT').toBe(true);

    const blankNode = engine.setSheetNodePosition(
      init.value,
      DEFAULT_INITIAL_SHEET_ID,
      ' ',
      { x: 10, y: 20 },
      NOW_ISO,
    );
    expect(!blankNode.ok && blankNode.error.code === 'INVALID_INPUT').toBe(true);
  });

  it('D37-F02: rejects non-specialized views/blank page tab titles (INVALID_INPUT) and missing IDs (NOT_FOUND)', () => {
    const emptyPages: OpenPageTabCollectionState = { tabs: [], activePageViewId: null };
    for (const nonSpec of ['graph', 'timeline'] as const) {
      const r = engine.openOrFocusPageTab(emptyPages, nonSpec, '関係マップ', NOW_ISO);
      expect(!r.ok && r.error.code === 'INVALID_INPUT').toBe(true);
    }
    const blankTitle = engine.openOrFocusPageTab(emptyPages, 'evidence', '  ', NOW_ISO);
    expect(!blankTitle.ok && blankTitle.error.code === 'INVALID_INPUT').toBe(true);

    const closeMissing = engine.closePageTab(emptyPages, 'evidence');
    expect(!closeMissing.ok && closeMissing.error.code === 'NOT_FOUND').toBe(true);

    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const missingCalls = [
      engine.selectSheet(init.value, 'missing-id'),
      engine.deleteSheet(init.value, 'missing-id'),
      engine.duplicateSheet(init.value, {
        sourceSheetId: 'missing-id',
        newSheetId: 'dup-1',
        nowIso: NOW_ISO,
      }),
      engine.renameSheet(init.value, 'missing-id', '新名称', NOW_ISO),
      engine.updateSheetViewConfig(init.value, 'missing-id', { searchQuery: 'x' }, NOW_ISO),
      engine.setSheetNodePosition(init.value, 'missing-id', 'n-1', { x: 1, y: 2 }, NOW_ISO),
    ];
    for (const res of missingCalls) {
      expect(!res.ok && res.error.code === 'NOT_FOUND').toBe(true);
    }
  });

  it('D37-F03: rejects 65th sheet via addSheet and duplicateSheet with INVARIANT_VIOLATION', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    let state = init.value;
    for (let i = 2; i <= MAX_WORKSPACE_SHEETS_PER_CASE; i += 1) {
      const res = engine.addSheet(state, {
        id: `sheet-${i}`,
        sheetKind: 'relation-map',
        nowIso: NOW_ISO,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.value;
    }
    expect(state.sheets).toHaveLength(MAX_WORKSPACE_SHEETS_PER_CASE);

    const add65 = engine.addSheet(state, {
      id: 'sheet-65',
      sheetKind: 'relation-map',
      nowIso: NOW_ISO,
    });
    expect(!add65.ok && add65.error.code === 'INVARIANT_VIOLATION').toBe(true);

    const dup65 = engine.duplicateSheet(state, {
      sourceSheetId: DEFAULT_INITIAL_SHEET_ID,
      newSheetId: 'sheet-dup-65',
      nowIso: NOW_ISO,
    });
    expect(!dup65.ok && dup65.error.code === 'INVARIANT_VIOLATION').toBe(true);
  });

  it('D37-F04: enforces 60-character title boundary (60 ok, 61 INVALID_INPUT)', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');

    const title60 = 'あ'.repeat(WORKSPACE_SHEET_TITLE_MAX_LENGTH);
    const title61 = 'あ'.repeat(WORKSPACE_SHEET_TITLE_MAX_LENGTH + 1);

    const okRename = engine.renameSheet(init.value, DEFAULT_INITIAL_SHEET_ID, title60, LATER_ISO);
    expect(okRename.ok).toBe(true);
    const ngRename = engine.renameSheet(init.value, DEFAULT_INITIAL_SHEET_ID, title61, LATER_ISO);
    expect(!ngRename.ok && ngRename.error.code === 'INVALID_INPUT').toBe(true);

    const okAdd = engine.addSheet(init.value, {
      id: 's-60',
      sheetKind: 'claims-matrix',
      title: title60,
      nowIso: LATER_ISO,
    });
    expect(okAdd.ok).toBe(true);
    const ngAdd = engine.addSheet(init.value, {
      id: 's-61',
      sheetKind: 'claims-matrix',
      title: title61,
      nowIso: LATER_ISO,
    });
    expect(!ngAdd.ok && ngAdd.error.code === 'INVALID_INPUT').toBe(true);
  });

  it('D37-F05: rejects out-of-range, negative, fractional, NaN, and Infinity indices in reorderSheets & reorderPageTabs', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const s2 = engine.addSheet(init.value, {
      id: 's-2',
      sheetKind: 'claims-matrix',
      nowIso: NOW_ISO,
    });
    if (!s2.ok) throw new Error('s2 failed');

    const badPairs: readonly [number, number][] = [
      [-1, 0],
      [0, 2],
      [1.5, 0],
      [Number.NaN, 0],
      [0, Number.POSITIVE_INFINITY],
    ];
    for (const [from, to] of badPairs) {
      const rSheet = engine.reorderSheets(s2.value, from, to, LATER_ISO);
      expect(!rSheet.ok && rSheet.error.code === 'INVALID_INPUT').toBe(true);
    }

    const pages: OpenPageTabCollectionState = {
      tabs: [
        { viewId: 'evidence', title: '証跡', openedAtIso: NOW_ISO },
        { viewId: 'payments', title: '金銭', openedAtIso: NOW_ISO },
      ],
      activePageViewId: 'evidence',
    };
    for (const [from, to] of badPairs) {
      const rPage = engine.reorderPageTabs(pages, from, to);
      expect(!rPage.ok && rPage.error.code === 'INVALID_INPUT').toBe(true);
    }
  });

  it('D37-F06: rejects invalid nodeScopeMode, non-finite camera/coords, and invalid timelineZoomRange', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');

    const badPatches = [
      { nodeScopeMode: 'custom' as never },
      { camera: { panX: Number.NaN, panY: 0, scale: 1 } },
      { camera: { panX: 0, panY: 0, scale: 0 } },
      { timelineZoomRange: { startRatio: -0.1, endRatio: 0.9 } },
      { timelineZoomRange: { startRatio: 0.1, endRatio: 1.1 } },
      { timelineZoomRange: { startRatio: 0.5, endRatio: 0.5 } },
      { timelineZoomRange: { startRatio: 0.8, endRatio: 0.2 } },
      { timelineZoomRange: { startRatio: Number.NaN, endRatio: 0.9 } },
    ];
    for (const patch of badPatches) {
      const r = engine.updateSheetViewConfig(
        init.value,
        DEFAULT_INITIAL_SHEET_ID,
        patch,
        LATER_ISO,
      );
      expect(!r.ok && r.error.code === 'INVALID_INPUT').toBe(true);
    }

    const badCoord = engine.setSheetNodePosition(
      init.value,
      DEFAULT_INITIAL_SHEET_ID,
      'n-1',
      { x: Number.POSITIVE_INFINITY, y: 10 },
      LATER_ISO,
    );
    expect(!badCoord.ok && badCoord.error.code === 'INVALID_INPUT').toBe(true);
  });

  it('D37-F07: rejects invalid ISO timestamps and safely clamps 58-char duplicated sheet titles <= 60 chars', () => {
    expect(!engine.createDefaultSheetState('invalid-date').ok).toBe(true);
    expect(!engine.createDefaultSheetState('').ok).toBe(true);

    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const badIsoAdd = engine.addSheet(init.value, {
      id: 's-bad-iso',
      sheetKind: 'claims-matrix',
      nowIso: '',
    });
    expect(!badIsoAdd.ok && badIsoAdd.error.code === 'INVALID_INPUT').toBe(true);

    const title58 = '契'.repeat(58);
    const renamed = engine.renameSheet(init.value, DEFAULT_INITIAL_SHEET_ID, title58, NOW_ISO);
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;

    const dup1 = engine.duplicateSheet(renamed.value, {
      sourceSheetId: DEFAULT_INITIAL_SHEET_ID,
      newSheetId: 'dup-1',
      nowIso: LATER_ISO,
    });
    expect(dup1.ok).toBe(true);
    if (!dup1.ok) return;
    expect(Array.from(dup1.value.sheets[1]!.title).length).toBeLessThanOrEqual(
      WORKSPACE_SHEET_TITLE_MAX_LENGTH,
    );
    expect(dup1.value.sheets[1]!.title).toContain('のコピー');

    const dup2 = engine.duplicateSheet(dup1.value, {
      sourceSheetId: DEFAULT_INITIAL_SHEET_ID,
      newSheetId: 'dup-2',
      nowIso: LATER_ISO,
    });
    expect(dup2.ok).toBe(true);
    if (!dup2.ok) return;
    const dup2Title = dup2.value.sheets.find((s) => s.id === 'dup-2')?.title ?? '';
    expect(Array.from(dup2Title).length).toBeLessThanOrEqual(WORKSPACE_SHEET_TITLE_MAX_LENGTH);
    expect(dup2Title).not.toBe(dup1.value.sheets[1]!.title);
  });

  it('D37-F08: rejects duplicate sheet ids on addSheet/duplicateSheet and unknown sheetKind on getSheetKindDescriptor', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');

    const dupAdd = engine.addSheet(init.value, {
      id: DEFAULT_INITIAL_SHEET_ID,
      sheetKind: 'claims-matrix',
      nowIso: LATER_ISO,
    });
    expect(!dupAdd.ok && dupAdd.error.code === 'INVALID_INPUT').toBe(true);

    const dupCopy = engine.duplicateSheet(init.value, {
      sourceSheetId: DEFAULT_INITIAL_SHEET_ID,
      newSheetId: DEFAULT_INITIAL_SHEET_ID,
      nowIso: LATER_ISO,
    });
    expect(!dupCopy.ok && dupCopy.error.code === 'INVALID_INPUT').toBe(true);

    const unknownKind = engine.getSheetKindDescriptor('unknown' as never);
    expect(!unknownKind.ok && unknownKind.error.code === 'INVALID_INPUT').toBe(true);
  });

  it('D37-F09: normalizeSheetState recovers corrupted arrays (unknown kinds, duplicate ids, missing activeSheetId, all-invalid)', () => {
    const corrupted: WorkspaceSheet[] = [
      {
        id: 's-bad-kind',
        sheetKind: 'non-existent' as WorkspaceSheetKind,
        title: '壊れた種別',
        order: 5,
        createdAtIso: NOW_ISO,
        updatedAtIso: NOW_ISO,
        viewConfig: {},
      },
      {
        id: 's-ok',
        sheetKind: 'timeline-swimlane',
        title: '有効年表',
        order: 9,
        createdAtIso: NOW_ISO,
        updatedAtIso: NOW_ISO,
        viewConfig: {},
      },
      {
        id: 's-ok',
        sheetKind: 'claims-matrix',
        title: '重複ID',
        order: 2,
        createdAtIso: NOW_ISO,
        updatedAtIso: NOW_ISO,
        viewConfig: {},
      },
    ];
    const recovered = engine.normalizeSheetState(corrupted, 'missing-active', NOW_ISO);
    expect(recovered.ok).toBe(true);
    if (!recovered.ok) return;
    expect(recovered.value.sheets).toHaveLength(1);
    expect(recovered.value.sheets[0]?.id).toBe('s-ok');
    expect(recovered.value.sheets[0]?.order).toBe(0);
    expect(recovered.value.activeSheetId).toBe('s-ok');

    const allBad = engine.normalizeSheetState([corrupted[0]!], 's-bad-kind', NOW_ISO);
    expect(allBad.ok).toBe(true);
    if (!allBad.ok) return;
    expect(allBad.value.sheets).toHaveLength(1);
    expect(allBad.value.sheets[0]?.id).toBe(DEFAULT_INITIAL_SHEET_ID);
    expect(allBad.value.sheets[0]?.sheetKind).toBe('relation-map');
  });

  it('D37-F10: deleteSheet protects the last remaining persistent sheet with INVARIANT_VIOLATION', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');

    const res = engine.deleteSheet(init.value, DEFAULT_INITIAL_SHEET_ID);
    expect(!res.ok && res.error.code === 'INVARIANT_VIOLATION').toBe(true);
  });

  it('D37-F11: setSheetNodePosition rejects all 11 non-relation-map sheet kinds with INVARIANT_VIOLATION', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');

    for (const desc of WORKSPACE_SHEET_KIND_CATALOG) {
      if (desc.kind === 'relation-map') continue;
      const added = engine.addSheet(init.value, {
        id: `test-${desc.kind}`,
        sheetKind: desc.kind,
        nowIso: NOW_ISO,
      });
      if (!added.ok) throw new Error(`add ${desc.kind} failed`);
      const res = engine.setSheetNodePosition(
        added.value,
        `test-${desc.kind}`,
        'n-1',
        { x: 100, y: 100 },
        LATER_ISO,
      );
      expect(!res.ok && res.error.code === 'INVARIANT_VIOLATION', `kind=${desc.kind}`).toBe(true);
    }
  });

  it('D37-F12: all mutation methods preserve deep immutability on frozen states and isolate duplicated viewConfigs', () => {
    const init = engine.createDefaultSheetState(NOW_ISO);
    if (!init.ok) throw new Error('init failed');
    const configured = engine.updateSheetViewConfig(
      init.value,
      DEFAULT_INITIAL_SHEET_ID,
      {
        nodeScopeMode: 'selected-only',
        includedNodeIds: ['n-1'],
        nodePositionsById: { 'n-1': { x: 10, y: 20 } },
      },
      NOW_ISO,
    );
    if (!configured.ok) throw new Error('config failed');

    const frozen: WorkspaceSheetCollectionState = deepFreeze(configured.value);

    const dup = engine.duplicateSheet(frozen, {
      sourceSheetId: DEFAULT_INITIAL_SHEET_ID,
      newSheetId: 'rel-copy',
      nowIso: LATER_ISO,
    });
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;

    const movedCopy = engine.setSheetNodePosition(
      deepFreeze(dup.value),
      'rel-copy',
      'n-1',
      { x: 999, y: 888 },
      LATER_ISO,
    );
    expect(movedCopy.ok).toBe(true);
    if (!movedCopy.ok) return;

    expect(frozen.sheets[0]?.viewConfig.nodePositionsById?.['n-1']).toEqual({ x: 10, y: 20 });
    expect(movedCopy.value.sheets[0]?.viewConfig.nodePositionsById?.['n-1']).toEqual({
      x: 10,
      y: 20,
    });
    expect(movedCopy.value.sheets[1]?.viewConfig.nodePositionsById?.['n-1']).toEqual({
      x: 999,
      y: 888,
    });
  });
});
