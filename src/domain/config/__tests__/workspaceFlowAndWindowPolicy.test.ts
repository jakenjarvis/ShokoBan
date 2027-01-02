import { describe, expect, it } from 'vitest';
import type { OperationMode } from '../../common/contracts';
import { createWorkspaceFlowAndWindowPolicy } from '../workspaceFlowAndWindowPolicy';
import {
  ACTOR_DISPLAY_MODE_CATALOG,
  type ActionPreconditionInput,
  type AppSurfaceId,
  type AppTopPage,
  CANVAS_DEFAULT_ZOOM,
  CANVAS_DRAG_MOVE_THRESHOLD_PX,
  CANVAS_FIT_DEFAULT_MAX_SCALE,
  CANVAS_FIT_DEFAULT_PADDING_PX,
  CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX,
  CANVAS_HUD_TOP_SAFE_BOTH_FLOATING_PX,
  CANVAS_HUD_TOP_SAFE_ONE_FLOATING_PX,
  CANVAS_HUD_TOP_SAFE_PX,
  CANVAS_KEYBOARD_PAN_STEP_PX,
  CANVAS_MAX_ZOOM,
  CANVAS_MIN_ZOOM,
  CANVAS_NODE_MIN_MARGIN_PX,
  CANVAS_SHIFT_WHEEL_PAN_FACTOR,
  CANVAS_ZOOM_STEP,
  type CanvasCameraOffset,
  type CanvasFitBoundsInput,
  type CanvasFloatingMenuId,
  type CanvasHudDockState,
  type CanvasMenuDockMode,
  type CanvasPerspectiveMode,
  type CanvasWheelRoutingInput,
  type CanvasZoomInput,
  type CaseWorkflowMetrics,
  COMPACT_WORKBENCH_HEIGHT_PX,
  COMPACT_WORKBENCH_WIDTH_PX,
  DEFAULT_CANVAS_HUD_DOCK_STATE,
  DEFAULT_MODELESS_HEIGHT_PX,
  DEFAULT_MODELESS_WIDTH_PX,
  type EntryPageRouteInput,
  type GraphNodeKind,
  INTERACTIVE_CANVAS_WHEEL_BEHAVIOR_CATALOG,
  type InteractiveViewportWheelInput,
  MAX_CONCURRENT_MODELESS_WINDOWS,
  MODELESS_BASE_Z_INDEX,
  MODELESS_CASCADE_STEP_PX,
  MODELESS_MAX_HEIGHT_PX,
  MODELESS_MAX_WIDTH_PX,
  MODELESS_MIN_HEIGHT_PX,
  MODELESS_MIN_VISIBLE_HEADER_PX,
  MODELESS_MIN_WIDTH_PX,
  MODELESS_TILE_GAP_PX,
  MODELESS_TOP_SAFE_PX,
  MODELESS_VIEWPORT_MARGIN_PX,
  type ModelessWindowInstance,
  type ModelessWindowKind,
  type ModeSettingsVisibilityInput,
  type NodeDragDeltaInput,
  type AnchoredPopoverLayoutInput,
  type AnchoredPopoverPlacement,
  type OpenModelessWindowRequest,
  POPOVER_MAX_VIEWPORT_HEIGHT_RATIO,
  POPOVER_MIN_HEIGHT_PX,
  POPOVER_TRIGGER_GAP_PX,
  POPOVER_VIEWPORT_MARGIN_PX,
  RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG,
  TEMPORAL_BOUND_KIND_CATALOG,
  TEMPORAL_EXPRESSION_KIND_CATALOG,
  TIMELINE_DISPLAY_MODE_CATALOG,
  TIMELINE_SWIMLANE_GROUP_BY_CATALOG,
  type ToolbarButtonGroupRole,
  type UserScenarioId,
  type ViewportRect,
  WORKSPACE_LAYER_Z_INDEX,
  WORKSPACE_PREF_STORAGE_KEYS,
  type WorkspaceTabKey,
} from '../workspaceFlowAndWindowPolicy.contract';

const policy = createWorkspaceFlowAndWindowPolicy();

const DESKTOP_VIEWPORT: ViewportRect = { width: 1440, height: 900 };

const HEALTHY_METRICS: CaseWorkflowMetrics = {
  nodeCount: 8,
  claimCount: 3,
  unbackedClaimCount: 0,
  evidenceCount: 5,
  eventCount: 4,
  transactionCount: 2,
  overdueDeadlineCount: 0,
};

function makeWindowRequest(
  overrides: Partial<OpenModelessWindowRequest> = {},
): OpenModelessWindowRequest {
  return {
    id: 'win-1',
    dedupeKey: 'claim-editor:new',
    kind: 'claim-editor',
    title: '主張を起票',
    originNodeId: null,
    originRefId: null,
    ...overrides,
  };
}

describe('D-33 WorkspaceFlowAndWindowPolicy (Rev.3) — Stage A: Confirmation', () => {
  it('D33-C01: listNavigationDescriptors returns all 4 tabs across 4 groups with graph as sole primary workspace', () => {
    const items = policy.listNavigationDescriptors();
    const expectedTabs: WorkspaceTabKey[] = ['graph', 'payments', 'output', 'settings'];

    expect(items).toHaveLength(4);
    expect(items.map((item) => item.tab)).toEqual(expectedTabs);
    expect(new Set(items.map((item) => item.group))).toEqual(
      new Set(['organize', 'finance', 'output', 'manage']),
    );

    const primaryItems = items.filter((item) => item.isPrimaryWorkspace);
    expect(primaryItems).toHaveLength(1);
    expect(primaryItems[0]?.tab).toBe('graph');
    expect(primaryItems[0]?.group).toBe('organize');
    for (const item of items) {
      expect(item.label.trim().length).toBeGreaterThan(0);
      expect(item.shortLabel.trim().length).toBeGreaterThan(0);
      expect(item.responsibilitySummary.trim().length).toBeGreaterThan(0);
    }
  });

  it('D33-C02: listUserScenarios returns all 8 unique scenarios mapped deterministically to 4 tabs', () => {
    const scenarios = policy.listUserScenarios();
    const expectedMap: Record<
      UserScenarioId,
      {
        targetTab: WorkspaceTabKey;
        targetSubTab: string | null;
        quickModelessKind: ModelessWindowKind | null;
      }
    > = {
      'intake-first-case': {
        targetTab: 'graph',
        targetSubTab: 'relation',
        quickModelessKind: 'event-quick-record',
      },
      'build-claims-and-proof': {
        targetTab: 'graph',
        targetSubTab: 'claims',
        quickModelessKind: 'claim-editor',
      },
      'collect-originals-and-chat': {
        targetTab: 'graph',
        targetSubTab: 'relation',
        quickModelessKind: 'evidence-quick-ingest',
      },
      'organize-timeline-and-actors': {
        targetTab: 'graph',
        targetSubTab: 'timeline',
        quickModelessKind: 'event-quick-record',
      },
      'reconcile-money-and-damages': {
        targetTab: 'payments',
        targetSubTab: 'ledger',
        quickModelessKind: 'transaction-quick-record',
      },
      'research-law-and-ai-audit': {
        targetTab: 'graph',
        targetSubTab: 'claims',
        quickModelessKind: 'law-research',
      },
      'prepare-submission-and-share': {
        targetTab: 'output',
        targetSubTab: 'package',
        quickModelessKind: null,
      },
      'manage-vault-and-sync': {
        targetTab: 'settings',
        targetSubTab: 'sync',
        quickModelessKind: null,
      },
    };

    expect(scenarios).toHaveLength(8);
    expect(new Set(scenarios.map((s) => s.id))).toEqual(new Set(Object.keys(expectedMap)));
    for (const scenario of scenarios) {
      const expected = expectedMap[scenario.id];
      expect(scenario.targetTab).toBe(expected.targetTab);
      expect(scenario.targetSubTab).toBe(expected.targetSubTab);
      expect(scenario.quickModelessKind).toBe(expected.quickModelessKind);
      expect(scenario.title.trim().length).toBeGreaterThan(0);
      expect(scenario.userGoal.trim().length).toBeGreaterThan(0);
      expect(scenario.whenToUse.trim().length).toBeGreaterThan(0);
    }
  });

  it('D33-C03: recommendScenarios prioritizes overdue deadlines, empty canvas, unbacked claims, and supplements healthy cases', () => {
    const urgent = policy.recommendScenarios({
      nodeCount: 0,
      claimCount: 0,
      unbackedClaimCount: 2,
      evidenceCount: 0,
      eventCount: 0,
      transactionCount: 0,
      overdueDeadlineCount: 1,
    });
    expect(urgent.ok).toBe(true);
    if (!urgent.ok) return;
    expect(urgent.value).toHaveLength(4);
    expect(urgent.value.map((r) => r.scenario.id)).toEqual([
      'organize-timeline-and-actors',
      'intake-first-case',
      'build-claims-and-proof',
      'collect-originals-and-chat',
    ]);
    expect(urgent.value.every((r) => r.priority === 'high')).toBe(true);

    const healthy = policy.recommendScenarios(HEALTHY_METRICS);
    expect(healthy.ok).toBe(true);
    if (!healthy.ok) return;
    expect(healthy.value.map((r) => r.scenario.id)).toEqual([
      'research-law-and-ai-audit',
      'prepare-submission-and-share',
    ]);
    expect(healthy.value.every((r) => r.priority === 'normal')).toBe(true);
  });

  it('D33-C04: listNodeContextActions binds all 10 GraphNodeKinds to node-native modeless workbenches and valid 4 tabs only', () => {
    const validTabs = new Set<WorkspaceTabKey>(['graph', 'payments', 'output', 'settings']);
    const expectedWorkbenchByKind: Partial<Record<GraphNodeKind, ModelessWindowKind>> = {
      evidence: 'evidence-workbench',
      document: 'document-workbench',
      message: 'chat-workbench',
      actor: 'actor-dossier',
      law: 'law-research',
      claim: 'claim-editor',
      fact: 'event-quick-record',
      deadline: 'deadline-quick-record',
      agreement: 'agreement-quick-register',
      transaction: 'transaction-quick-record',
    };

    const allContexts: readonly (GraphNodeKind | 'canvas-empty')[] = [
      'claim',
      'fact',
      'evidence',
      'document',
      'message',
      'actor',
      'agreement',
      'transaction',
      'law',
      'deadline',
      'canvas-empty',
    ];

    for (const context of allContexts) {
      const result = policy.listNodeContextActions(context);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.value.length).toBeGreaterThanOrEqual(2);
      expect(result.value.some((action) => action.launch.kind === 'modeless-window')).toBe(true);

      for (const action of result.value) {
        if (action.launch.kind === 'navigate-detail') {
          expect(validTabs.has(action.launch.targetTab)).toBe(true);
        }
      }

      if (context !== 'canvas-empty') {
        const expectedWorkbench = expectedWorkbenchByKind[context];
        if (expectedWorkbench) {
          expect(
            result.value.some(
              (a) =>
                a.launch.kind === 'modeless-window' && a.launch.windowKind === expectedWorkbench,
            ),
          ).toBe(true);
        }
      }
    }

    const claimActions = policy.listNodeContextActions('claim');
    expect(claimActions.ok).toBe(true);
    if (claimActions.ok) {
      expect(
        claimActions.value.some(
          (a) =>
            a.launch.kind === 'modeless-window' && a.launch.windowKind === 'ai-checklist-workbench',
        ),
      ).toBe(true);
    }

    for (const moneyKind of ['agreement', 'transaction'] as const) {
      const moneyActions = policy.listNodeContextActions(moneyKind);
      expect(moneyActions.ok).toBe(true);
      if (moneyActions.ok) {
        expect(
          moneyActions.value.some(
            (a) => a.launch.kind === 'navigate-detail' && a.launch.targetTab === 'payments',
          ),
        ).toBe(true);
      }
    }
  });

  it('D33-C05: openModelessWindow creates cascaded bounded windows immutably with minimized=false and maximized=false', () => {
    const initial: readonly ModelessWindowInstance[] = [];
    const firstResult = policy.openModelessWindow(initial, makeWindowRequest(), DESKTOP_VIEWPORT);
    expect(firstResult.ok).toBe(true);
    if (!firstResult.ok) return;
    expect(initial).toHaveLength(0);
    expect(firstResult.value).toHaveLength(1);

    const first = firstResult.value[0];
    expect(first.zIndex).toBe(MODELESS_BASE_Z_INDEX);
    expect(first.minimized).toBe(false);
    expect(first.maximized).toBe(false);
    expect(first.bounds.width).toBe(DEFAULT_MODELESS_WIDTH_PX);
    expect(first.bounds.height).toBe(DEFAULT_MODELESS_HEIGHT_PX);
    expect(first.bounds.x).toBe(DESKTOP_VIEWPORT.width - DEFAULT_MODELESS_WIDTH_PX - 24);
    expect(first.bounds.y).toBe(MODELESS_TOP_SAFE_PX + 16);

    const secondResult = policy.openModelessWindow(
      firstResult.value,
      makeWindowRequest({
        id: 'win-2',
        dedupeKey: 'evidence:quick',
        kind: 'evidence-quick-ingest',
        title: '原本証跡を追加',
      }),
      DESKTOP_VIEWPORT,
    );
    expect(secondResult.ok).toBe(true);
    if (!secondResult.ok) return;
    const second = secondResult.value[1];
    expect(second.zIndex).toBe(MODELESS_BASE_Z_INDEX + 1);
    expect(second.maximized).toBe(false);
    expect(second.bounds.x).toBe(first.bounds.x - MODELESS_CASCADE_STEP_PX);
    expect(second.bounds.y).toBe(first.bounds.y + MODELESS_CASCADE_STEP_PX);
  });

  it('D33-C06: openModelessWindow reuses existing dedupeKey without evicting when full and preserves maximized state', () => {
    let windows: readonly ModelessWindowInstance[] = [];
    for (let i = 1; i <= MAX_CONCURRENT_MODELESS_WINDOWS; i += 1) {
      const opened = policy.openModelessWindow(
        windows,
        makeWindowRequest({ id: `win-${i}`, dedupeKey: `key-${i}`, title: `Window ${i}` }),
        DESKTOP_VIEWPORT,
      );
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;
      windows = opened.value;
    }

    const maximized = policy.toggleMaximizeModelessWindow(windows, 'win-1', DESKTOP_VIEWPORT);
    expect(maximized.ok).toBe(true);
    if (!maximized.ok) return;

    const reopened = policy.openModelessWindow(
      maximized.value,
      makeWindowRequest({
        id: 'win-ignored-duplicate-key',
        dedupeKey: 'key-1',
        title: 'Updated Window 1',
      }),
      { width: 640, height: 480 },
    );
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) return;

    expect(reopened.value).toHaveLength(MAX_CONCURRENT_MODELESS_WINDOWS);
    const target = reopened.value.find((w) => w.dedupeKey === 'key-1');
    expect(target?.id).toBe('win-1');
    expect(target?.title).toBe('Updated Window 1');
    expect(target?.minimized).toBe(false);
    expect(target?.maximized).toBe(true);
    expect((target?.bounds.x ?? 0) + (target?.bounds.width ?? 0)).toBeLessThanOrEqual(
      640 - MODELESS_VIEWPORT_MARGIN_PX,
    );
  });

  it('D33-C07: openModelessWindow enforces MAX_CONCURRENT_MODELESS_WINDOWS evicting minimized lowest-zIndex first', () => {
    let windows: readonly ModelessWindowInstance[] = [];
    for (let i = 1; i <= MAX_CONCURRENT_MODELESS_WINDOWS; i += 1) {
      const opened = policy.openModelessWindow(
        windows,
        makeWindowRequest({ id: `w-${i}`, dedupeKey: `k-${i}`, title: `W ${i}` }),
        DESKTOP_VIEWPORT,
      );
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;
      windows = opened.value;
    }

    const withMin = policy.toggleMinimizeModelessWindow(windows, 'w-3');
    expect(withMin.ok).toBe(true);
    if (!withMin.ok) return;

    const overflow1 = MAX_CONCURRENT_MODELESS_WINDOWS + 1;
    const afterFifth = policy.openModelessWindow(
      withMin.value,
      makeWindowRequest({
        id: `w-${overflow1}`,
        dedupeKey: `k-${overflow1}`,
        title: `W ${overflow1}`,
      }),
      DESKTOP_VIEWPORT,
    );
    expect(afterFifth.ok).toBe(true);
    if (!afterFifth.ok) return;
    expect(afterFifth.value.map((w) => w.id)).not.toContain('w-3');
    expect(afterFifth.value.map((w) => w.id)).toContain(`w-${overflow1}`);

    const overflow2 = MAX_CONCURRENT_MODELESS_WINDOWS + 2;
    const afterSixth = policy.openModelessWindow(
      afterFifth.value,
      makeWindowRequest({
        id: `w-${overflow2}`,
        dedupeKey: `k-${overflow2}`,
        title: `W ${overflow2}`,
      }),
      DESKTOP_VIEWPORT,
    );
    expect(afterSixth.ok).toBe(true);
    if (!afterSixth.ok) return;
    expect(afterSixth.value.map((w) => w.id)).not.toContain('w-1');
    expect(afterSixth.value.map((w) => w.id)).toContain(`w-${overflow2}`);
  });

  it('D33-C08: focus, maximize, unmaximize, move (unmaximizes), minimize (clears maximize & keeps z), restore, and close', () => {
    const r1 = policy.openModelessWindow(
      [],
      makeWindowRequest({ id: 'a', dedupeKey: 'ka' }),
      DESKTOP_VIEWPORT,
    );
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    const r2 = policy.openModelessWindow(
      r1.value,
      makeWindowRequest({ id: 'b', dedupeKey: 'kb' }),
      DESKTOP_VIEWPORT,
    );
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;

    const origBoundsA = r2.value.find((w) => w.id === 'a')?.bounds;

    const maxA = policy.toggleMaximizeModelessWindow(r2.value, 'a', DESKTOP_VIEWPORT);
    expect(maxA.ok).toBe(true);
    if (!maxA.ok) return;
    const aMax = maxA.value.find((w) => w.id === 'a');
    expect(aMax?.maximized).toBe(true);
    expect(aMax?.minimized).toBe(false);
    expect(aMax?.bounds).toEqual(origBoundsA);
    expect(aMax && aMax.zIndex > (maxA.value.find((w) => w.id === 'b')?.zIndex ?? 0)).toBe(true);

    // Dragging a maximized window exits maximized mode
    const movedA = policy.moveModelessWindow(maxA.value, 'a', 240, 180, DESKTOP_VIEWPORT);
    expect(movedA.ok).toBe(true);
    if (!movedA.ok) return;
    expect(movedA.value.find((w) => w.id === 'a')?.maximized).toBe(false);
    expect(movedA.value.find((w) => w.id === 'a')?.bounds).toMatchObject({ x: 240, y: 180 });

    // Maximize b, then minimize b -> clears maximized and preserves zIndex
    const maxB = policy.toggleMaximizeModelessWindow(movedA.value, 'b', DESKTOP_VIEWPORT);
    expect(maxB.ok).toBe(true);
    if (!maxB.ok) return;
    const zBeforeMinB = maxB.value.find((w) => w.id === 'b')?.zIndex;

    const minB = policy.toggleMinimizeModelessWindow(maxB.value, 'b');
    expect(minB.ok).toBe(true);
    if (!minB.ok) return;
    expect(minB.value.find((w) => w.id === 'b')?.minimized).toBe(true);
    expect(minB.value.find((w) => w.id === 'b')?.maximized).toBe(false);
    expect(minB.value.find((w) => w.id === 'b')?.zIndex).toBe(zBeforeMinB);

    // Un-maximizing restores clamped bounds on smaller viewport
    const maxA2 = policy.toggleMaximizeModelessWindow(minB.value, 'a', DESKTOP_VIEWPORT);
    expect(maxA2.ok).toBe(true);
    if (!maxA2.ok) return;
    const unmaxA = policy.toggleMaximizeModelessWindow(maxA2.value, 'a', {
      width: 500,
      height: 420,
    });
    expect(unmaxA.ok).toBe(true);
    if (!unmaxA.ok) return;
    const aRestored = unmaxA.value.find((w) => w.id === 'a');
    expect(aRestored?.maximized).toBe(false);
    expect((aRestored?.bounds.x ?? 0) + (aRestored?.bounds.width ?? 0)).toBeLessThanOrEqual(
      500 - MODELESS_VIEWPORT_MARGIN_PX,
    );

    const closed = policy.closeModelessWindow(unmaxA.value, 'a');
    expect(closed.ok).toBe(true);
    if (!closed.ok) return;
    expect(closed.value.map((w) => w.id)).toEqual(['b']);
  });

  it('D33-C09: resolveCanvasSurfaceVisibility always shows canvas, forbids inline creation forms, and enforces exclusive drawers', () => {
    const idle = policy.resolveCanvasSurfaceVisibility({
      selectedNodeId: null,
      activeDrawer: 'none',
    });
    expect(idle.ok).toBe(true);
    if (idle.ok) {
      expect(idle.value).toEqual({
        showNodeCanvas: true,
        showInlineCreationForms: false,
        showNodeActionBar: false,
        showNodeInspector: false,
        showNodeListDrawer: false,
        showAuditDrawer: false,
        showChecklistAiDrawer: false,
      });
    }

    const withChecklist = policy.resolveCanvasSurfaceVisibility({
      selectedNodeId: 'node_1',
      activeDrawer: 'checklist-ai',
    });
    expect(withChecklist.ok).toBe(true);
    if (withChecklist.ok) {
      expect(withChecklist.value).toEqual({
        showNodeCanvas: true,
        showInlineCreationForms: false,
        showNodeActionBar: true,
        showNodeInspector: false,
        showNodeListDrawer: false,
        showAuditDrawer: false,
        showChecklistAiDrawer: true,
      });
    }
  });

  it('D33-C10: listScreenWorkflowSpecs covers all 7 surfaces with Rev.3 deterministic sub-views', () => {
    const specs = policy.listScreenWorkflowSpecs();
    const expectedSurfaces: AppSurfaceId[] = [
      'landing',
      'vault-gate',
      'help',
      'graph',
      'payments',
      'output',
      'settings',
    ];
    expect(specs.map((s) => s.surface).sort()).toEqual([...expectedSurfaces].sort());
    expect(new Set(specs.map((s) => s.surface)).size).toBe(7);

    const expectedSubViews: Record<AppSurfaceId, readonly string[]> = {
      landing: ['overview'],
      'vault-gate': ['unlock', 'create', 'recover'],
      help: ['guide', 'tech-spec', 'self-host', 'disclaimer'],
      graph: ['relation', 'timeline', 'actor', 'claims'],
      payments: ['ledger', 'contracts', 'bank-import'],
      output: ['certified', 'e-certified', 'package', 'share', 'hearing'],
      settings: ['sync', 'global-master', 'ai-pseudo', 'security-trash'],
    };

    for (const surface of expectedSurfaces) {
      const res = policy.getScreenWorkflowSpec(surface);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      expect(res.value.subViews.map((sv) => sv.id)).toEqual(expectedSubViews[surface]);
      expect(res.value.alwaysVisibleItems.length).toBeGreaterThanOrEqual(1);
      expect(res.value.onDemandItems.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('D33-C11: resolveScreenFormDisclosure enforces graph inline-form ban and never/when-empty rules', () => {
    const graphTimeline = policy.resolveScreenFormDisclosure({
      surface: 'graph',
      subViewId: 'timeline',
      existingRecordCount: 0,
      userRequestedOpen: true,
    });
    expect(graphTimeline.ok).toBe(true);
    if (graphTimeline.ok) {
      expect(graphTimeline.value).toEqual({
        showInlineForm: false,
        showEmptyStateCta: true,
        preferModelessLaunch: true,
        showAdvancedDisclosure: false,
      });
    }

    const gateCreateEmpty = policy.resolveScreenFormDisclosure({
      surface: 'vault-gate',
      subViewId: 'create',
      existingRecordCount: 0,
      userRequestedOpen: false,
    });
    expect(gateCreateEmpty.ok).toBe(true);
    if (gateCreateEmpty.ok) {
      expect(gateCreateEmpty.value.showInlineForm).toBe(true);
      expect(gateCreateEmpty.value.preferModelessLaunch).toBe(false);
      expect(gateCreateEmpty.value.showAdvancedDisclosure).toBe(false);
    }

    const paymentsLedger = policy.resolveScreenFormDisclosure({
      surface: 'payments',
      subViewId: 'ledger',
      existingRecordCount: 0,
      userRequestedOpen: false,
    });
    expect(paymentsLedger.ok).toBe(true);
    if (paymentsLedger.ok) {
      expect(paymentsLedger.value.showInlineForm).toBe(false);
      expect(paymentsLedger.value.preferModelessLaunch).toBe(true);
    }
  });

  it.each<{
    label: string;
    input: EntryPageRouteInput;
    expected:
      | { activePage: 'landing'; redirected: false }
      | { activePage: 'help'; redirected: false; returnToPage: 'landing' | 'app' }
      | {
          activePage: 'app';
          redirected: boolean;
          gateMode: 'create-only' | 'unlock-only' | 'workspace';
        };
  }>([
    {
      label: 'first-time visitor stays on landing',
      input: { requestedPage: 'landing', hasExistingVault: false, isUnlocked: false },
      expected: { activePage: 'landing', redirected: false },
    },
    {
      label: 'returning locked user auto-redirects landing -> app unlock-only',
      input: { requestedPage: 'landing', hasExistingVault: true, isUnlocked: false },
      expected: { activePage: 'app', redirected: true, gateMode: 'unlock-only' },
    },
    {
      label: 'unlocked user auto-redirects landing -> app workspace',
      input: { requestedPage: 'landing', hasExistingVault: true, isUnlocked: true },
      expected: { activePage: 'app', redirected: true, gateMode: 'workspace' },
    },
    {
      label: 'returning user with explicitStayOnLanding stays on landing',
      input: {
        requestedPage: 'landing',
        hasExistingVault: true,
        isUnlocked: true,
        explicitStayOnLanding: true,
      },
      expected: { activePage: 'landing', redirected: false },
    },
    {
      label: 'new user navigating to app gets create-only gate',
      input: { requestedPage: 'app', hasExistingVault: false, isUnlocked: false },
      expected: { activePage: 'app', redirected: false, gateMode: 'create-only' },
    },
    {
      label: 'returning user navigating to app gets unlock-only gate',
      input: { requestedPage: 'app', hasExistingVault: true, isUnlocked: false },
      expected: { activePage: 'app', redirected: false, gateMode: 'unlock-only' },
    },
    {
      label: 'help page for new user returns to landing',
      input: { requestedPage: 'help', hasExistingVault: false, isUnlocked: false },
      expected: { activePage: 'help', redirected: false, returnToPage: 'landing' },
    },
    {
      label: 'help page for returning user returns to app',
      input: { requestedPage: 'help', hasExistingVault: true, isUnlocked: false },
      expected: { activePage: 'help', redirected: false, returnToPage: 'app' },
    },
  ])('D33-C12: resolveEntryPageRoute — $label', ({ input, expected }) => {
    const res = policy.resolveEntryPageRoute(input);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toEqual(expected);
    }
  });

  it.each<{
    label: string;
    input: ModeSettingsVisibilityInput;
    expected: {
      showLocalBackup: true;
      showByoCloudProviders: boolean;
      showByoFirebaseConfig: boolean;
      showOwnerFirebaseAuth: boolean;
      showCloudSyncActions: boolean;
      showCaseCloudOverride: boolean;
    };
  }>([
    {
      label: 'Mode A hides all cloud settings even if provider count > 0',
      input: { operationMode: 'mode-a-local', configuredCloudProviderCount: 2 },
      expected: {
        showLocalBackup: true,
        showByoCloudProviders: false,
        showByoFirebaseConfig: false,
        showOwnerFirebaseAuth: false,
        showCloudSyncActions: false,
        showCaseCloudOverride: false,
      },
    },
    {
      label: 'Mode B with 0 providers shows BYO cloud setup without sync actions',
      input: { operationMode: 'mode-b-byo-cloud', configuredCloudProviderCount: 0 },
      expected: {
        showLocalBackup: true,
        showByoCloudProviders: true,
        showByoFirebaseConfig: false,
        showOwnerFirebaseAuth: false,
        showCloudSyncActions: false,
        showCaseCloudOverride: false,
      },
    },
    {
      label: 'Mode B with 1 provider enables sync but hides case override',
      input: { operationMode: 'mode-b-byo-cloud', configuredCloudProviderCount: 1 },
      expected: {
        showLocalBackup: true,
        showByoCloudProviders: true,
        showByoFirebaseConfig: false,
        showOwnerFirebaseAuth: false,
        showCloudSyncActions: true,
        showCaseCloudOverride: false,
      },
    },
    {
      label: 'Mode B with 2 providers enables case cloud override',
      input: { operationMode: 'mode-b-byo-cloud', configuredCloudProviderCount: 2 },
      expected: {
        showLocalBackup: true,
        showByoCloudProviders: true,
        showByoFirebaseConfig: false,
        showOwnerFirebaseAuth: false,
        showCloudSyncActions: true,
        showCaseCloudOverride: true,
      },
    },
    {
      label: 'Mode C-1 shows BYO Firebase + optional cloud offload',
      input: { operationMode: 'mode-c1-byo-firebase', configuredCloudProviderCount: 2 },
      expected: {
        showLocalBackup: true,
        showByoCloudProviders: true,
        showByoFirebaseConfig: true,
        showOwnerFirebaseAuth: false,
        showCloudSyncActions: true,
        showCaseCloudOverride: true,
      },
    },
    {
      label: 'Mode C-2 shows owner Firebase auth only',
      input: { operationMode: 'mode-c2-owner-firebase', configuredCloudProviderCount: 0 },
      expected: {
        showLocalBackup: true,
        showByoCloudProviders: false,
        showByoFirebaseConfig: false,
        showOwnerFirebaseAuth: true,
        showCloudSyncActions: true,
        showCaseCloudOverride: false,
      },
    },
  ])('D33-C13: resolveModeSettingsVisibility — $label', ({ input, expected }) => {
    const res = policy.resolveModeSettingsVisibility(input);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toEqual(expected);
    }
  });

  it('D33-C15: openModelessWindow supports all 22 ModelessWindowKinds including timeline-workbench and org-chart-workbench', () => {
    const all28Kinds: ModelessWindowKind[] = [
      'claim-editor',
      'evidence-quick-ingest',
      'event-quick-record',
      'context-quick-record',
      'deadline-quick-record',
      'actor-quick-register',
      'agreement-quick-register',
      'transaction-quick-record',
      'org-relation-record',
      'doc-quick-create',
      'entity-full-editor',
      'edge-editor',
      'actor-editor',
      'node-connections',
      'node-detail',
      'edge-connect',
      'node-flag',
      'existing-entity-place',
      'mermaid-export',
      'scenario-guide',
      'evidence-workbench',
      'document-workbench',
      'chat-workbench',
      'actor-dossier',
      'timeline-workbench',
      'org-chart-workbench',
      'law-research',
      'ai-checklist-workbench',
    ];

    const graphSpec = policy.getScreenWorkflowSpec('graph');
    expect(graphSpec.ok).toBe(true);
    if (graphSpec.ok) {
      expect(new Set(graphSpec.value.contextualModelessKinds)).toEqual(new Set(all28Kinds));
      expect(graphSpec.value.contextualModelessKinds).toHaveLength(28);
    }

    const all22Kinds = all28Kinds;

    for (const kind of all22Kinds) {
      const opened = policy.openModelessWindow(
        [],
        makeWindowRequest({ id: `win-${kind}`, dedupeKey: `key-${kind}`, kind }),
        DESKTOP_VIEWPORT,
      );
      expect(opened.ok).toBe(true);
      if (opened.ok) {
        expect(opened.value[0].kind).toBe(kind);
        expect(opened.value[0].maximized).toBe(false);
      }
    }
  });

  it('D33-C16: fact actions include timeline-workbench and actor actions include org-chart-workbench', () => {
    const factActions = policy.listNodeContextActions('fact');
    expect(factActions.ok).toBe(true);
    if (factActions.ok) {
      expect(
        factActions.value.some(
          (a) =>
            a.launch.kind === 'modeless-window' && a.launch.windowKind === 'timeline-workbench',
        ),
      ).toBe(true);
    }

    const actorActions = policy.listNodeContextActions('actor');
    expect(actorActions.ok).toBe(true);
    if (actorActions.ok) {
      expect(
        actorActions.value.some(
          (a) =>
            a.launch.kind === 'modeless-window' && a.launch.windowKind === 'org-chart-workbench',
        ),
      ).toBe(true);
    }
  });

  it('D33-C17: resolveCanvasInteractionPolicy enables free node drag only in relation perspective and background pan in all 4 perspectives', () => {
    const cases: readonly { perspective: CanvasPerspectiveMode; expectedDrag: boolean }[] = [
      { perspective: 'relation', expectedDrag: true },
      { perspective: 'timeline', expectedDrag: false },
      { perspective: 'actor', expectedDrag: false },
      { perspective: 'claims', expectedDrag: false },
    ];

    for (const c of cases) {
      const res = policy.resolveCanvasInteractionPolicy(c.perspective);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.perspective).toBe(c.perspective);
        expect(res.value.allowFreeNodeDrag).toBe(c.expectedDrag);
        expect(res.value.allowBackgroundPan).toBe(true);
        expect(res.value.minNodeMarginPx).toBe(CANVAS_NODE_MIN_MARGIN_PX);
        expect(res.value.dragThresholdPx).toBe(CANVAS_DRAG_MOVE_THRESHOLD_PX);
        expect(res.value.modeHint.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('D33-C18: computeDraggedNodePosition applies pure pointer + scroll delta, integer rounding, margin clamping, and strict threshold', () => {
    // Normal drag with in-frame scroll offset change (immune to container width reflow)
    const scrolledDrag = policy.computeDraggedNodePosition({
      originX: 120,
      originY: 80,
      startClientX: 300,
      startClientY: 200,
      currentClientX: 345.4,
      currentClientY: 219.6,
      startScrollLeft: 40,
      startScrollTop: 10,
      currentScrollLeft: 100,
      currentScrollTop: 35,
    });
    expect(scrolledDrag.ok).toBe(true);
    if (scrolledDrag.ok) {
      // deltaX = 45.4 + 60 = 105.4 -> round(225.4) = 225
      // deltaY = 19.6 + 25 = 44.6 -> round(124.6) = 125
      expect(scrolledDrag.value).toEqual({ x: 225, y: 125, moved: true });
    }

    // Threshold boundary: delta === 3 -> moved: false; delta === 4 -> moved: true
    const atThreshold = policy.computeDraggedNodePosition({
      originX: 100,
      originY: 100,
      startClientX: 200,
      startClientY: 200,
      currentClientX: 203,
      currentClientY: 197,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
    });
    expect(atThreshold.ok).toBe(true);
    if (atThreshold.ok) {
      expect(atThreshold.value).toEqual({ x: 103, y: 97, moved: false });
    }

    const overThreshold = policy.computeDraggedNodePosition({
      originX: 100,
      originY: 100,
      startClientX: 200,
      startClientY: 200,
      currentClientX: 204,
      currentClientY: 200,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
    });
    expect(overThreshold.ok).toBe(true);
    if (overThreshold.ok) {
      expect(overThreshold.value).toEqual({ x: 104, y: 100, moved: true });
    }

    // Explicit minMarginPx (including 0 boundary and custom 24)
    const customMargin = policy.computeDraggedNodePosition({
      originX: 30,
      originY: 30,
      startClientX: 100,
      startClientY: 100,
      currentClientX: 70,
      currentClientY: 70,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
      minMarginPx: 24,
    });
    expect(customMargin.ok).toBe(true);
    if (customMargin.ok) {
      expect(customMargin.value).toEqual({ x: 24, y: 24, moved: true });
    }

    const zeroMargin = policy.computeDraggedNodePosition({
      originX: 10,
      originY: 10,
      startClientX: 100,
      startClientY: 100,
      currentClientX: 80,
      currentClientY: 95,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
      minMarginPx: 0,
    });
    expect(zeroMargin.ok).toBe(true);
    if (zeroMargin.ok) {
      expect(zeroMargin.value).toEqual({ x: 0, y: 5, moved: true });
    }
  });

  it('D33-C19 (Rev.9 / v1.3 D33-C21): listToolbarButtonGroups returns all 9 semantic roles with non-button separation for nav/filter/toggles/quiet-utility', () => {
    const groups = policy.listToolbarButtonGroups();
    const expectedOrder: readonly ToolbarButtonGroupRole[] = [
      'nav-segment',
      'primary-create',
      'workbench-launch',
      'panel-toggle',
      'filter-toggle',
      'export-utility',
      'quiet-utility',
      'privacy-toggle',
      'danger-action',
    ];

    expect(groups).toHaveLength(9);
    expect(new Set(groups.map((g) => g.role))).toEqual(new Set(expectedOrder));

    const byRole = new Map(groups.map((g) => [g.role, g]));
    for (const group of groups) {
      expect(group.label.trim().length).toBeGreaterThan(0);
      expect(group.purposeSummary.trim().length).toBeGreaterThan(0);
    }

    expect(byRole.get('nav-segment')).toMatchObject({
      presentation: 'underline-tab',
      isButtonShape: false,
      containerStyle: 'underline-tab-bar',
      visualTone: 'underline-navy',
      maxPrimaryPerBar: null,
    });
    expect(byRole.get('nav-segment')?.visualTone).not.toBe('navy-solid');
    expect(byRole.get('filter-toggle')).toMatchObject({
      presentation: 'inline-filter',
      isButtonShape: false,
      containerStyle: 'inline-filter-strip',
      visualTone: 'inline-filter',
      maxPrimaryPerBar: null,
    });
    expect(byRole.get('panel-toggle')).toMatchObject({
      presentation: 'toggle-switch',
      isButtonShape: false,
      containerStyle: 'switch-or-link',
      visualTone: 'switch-slate',
      maxPrimaryPerBar: null,
    });
    expect(byRole.get('privacy-toggle')).toMatchObject({
      presentation: 'toggle-switch',
      isButtonShape: false,
      containerStyle: 'switch-or-link',
      visualTone: 'switch-amber',
      maxPrimaryPerBar: null,
    });
    expect(byRole.get('quiet-utility')).toMatchObject({
      presentation: 'ghost-link',
      isButtonShape: false,
      containerStyle: 'ghost-link',
      visualTone: 'ghost-quiet',
      maxPrimaryPerBar: null,
    });
    expect(byRole.get('primary-create')).toMatchObject({
      presentation: 'action-button',
      isButtonShape: true,
      containerStyle: 'standalone',
      visualTone: 'navy-solid',
      maxPrimaryPerBar: 1,
    });
    expect(byRole.get('workbench-launch')).toMatchObject({
      presentation: 'action-button',
      isButtonShape: true,
      containerStyle: 'standalone',
      visualTone: 'indigo-tint',
      maxPrimaryPerBar: null,
    });
    expect(byRole.get('export-utility')).toMatchObject({
      presentation: 'action-button',
      isButtonShape: true,
      containerStyle: 'utility-divider',
      visualTone: 'dashed-quiet',
      maxPrimaryPerBar: null,
    });
    expect(byRole.get('danger-action')).toMatchObject({
      presentation: 'action-button',
      isButtonShape: true,
      containerStyle: 'standalone',
      visualTone: 'rose-danger',
      maxPrimaryPerBar: null,
    });
  });
});

describe('D-33 WorkspaceFlowAndWindowPolicy (Rev.3) — Stage B: Falsification', () => {
  it('D33-F01: recommendScenarios rejects non-object, negative, float, NaN, and Infinity metrics', () => {
    expect(policy.recommendScenarios(null as unknown as CaseWorkflowMetrics).ok).toBe(false);
    const invalidCases: CaseWorkflowMetrics[] = [
      { ...HEALTHY_METRICS, nodeCount: -1 },
      { ...HEALTHY_METRICS, claimCount: 1.5 },
      { ...HEALTHY_METRICS, unbackedClaimCount: Number.NaN },
      { ...HEALTHY_METRICS, overdueDeadlineCount: Number.POSITIVE_INFINITY },
    ];
    for (const metrics of invalidCases) {
      const result = policy.recommendScenarios(metrics);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('INVALID_INPUT');
    }
  });

  it('D33-F02: listNodeContextActions rejects unknown, empty, and null contexts', () => {
    for (const bad of ['', 'unknown-kind', 'claim ', null, undefined]) {
      const result = policy.listNodeContextActions(bad as unknown as GraphNodeKind);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_INPUT');
        expect(result.error.field).toBe('context');
      }
    }
  });

  it('D33-F03: openModelessWindow rejects blank fields, unknown kind, invalid dimensions/viewport, and duplicate id', () => {
    const existingRes = policy.openModelessWindow(
      [],
      makeWindowRequest({ id: 'win-1', dedupeKey: 'k-1' }),
      DESKTOP_VIEWPORT,
    );
    expect(existingRes.ok).toBe(true);
    if (!existingRes.ok) return;

    const badCalls = [
      () => policy.openModelessWindow([], makeWindowRequest({ id: '   ' }), DESKTOP_VIEWPORT),
      () => policy.openModelessWindow([], makeWindowRequest({ dedupeKey: '' }), DESKTOP_VIEWPORT),
      () => policy.openModelessWindow([], makeWindowRequest({ title: '\t' }), DESKTOP_VIEWPORT),
      () =>
        policy.openModelessWindow(
          [],
          makeWindowRequest({ kind: 'invalid-kind' as unknown as ModelessWindowKind }),
          DESKTOP_VIEWPORT,
        ),
      () =>
        policy.openModelessWindow([], makeWindowRequest({ preferredWidth: 0 }), DESKTOP_VIEWPORT),
      () =>
        policy.openModelessWindow(
          [],
          makeWindowRequest({ preferredHeight: Number.NaN }),
          DESKTOP_VIEWPORT,
        ),
      () => policy.openModelessWindow([], makeWindowRequest(), { width: 0, height: 800 }),
      () => policy.openModelessWindow([], makeWindowRequest(), { width: 800, height: -10 }),
      () =>
        policy.openModelessWindow(
          existingRes.value,
          makeWindowRequest({ id: 'win-1', dedupeKey: 'different-key' }),
          DESKTOP_VIEWPORT,
        ),
    ];

    for (const invoke of badCalls) {
      const res = invoke();
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }
  });

  it('D33-F04: clamps bounds inside tiny mobile viewport on open, move, and unmaximize', () => {
    const tinyViewport: ViewportRect = { width: 320, height: 568 };
    const opened = policy.openModelessWindow(
      [],
      makeWindowRequest({ preferredWidth: 900, preferredHeight: 900 }),
      tinyViewport,
    );
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const win = opened.value[0];
    expect(win.bounds.width).toBeLessThanOrEqual(
      tinyViewport.width - MODELESS_VIEWPORT_MARGIN_PX * 2,
    );
    expect(win.bounds.height).toBeLessThanOrEqual(
      tinyViewport.height - MODELESS_TOP_SAFE_PX - MODELESS_VIEWPORT_MARGIN_PX,
    );

    const movedExtreme = policy.moveModelessWindow(
      opened.value,
      win.id,
      -9999,
      99999,
      tinyViewport,
    );
    expect(movedExtreme.ok).toBe(true);
    if (!movedExtreme.ok) return;
    expect(movedExtreme.value[0].bounds.x).toBe(MODELESS_VIEWPORT_MARGIN_PX);
    expect(movedExtreme.value[0].bounds.y).toBe(
      tinyViewport.height - MODELESS_MIN_VISIBLE_HEADER_PX,
    );
  });

  it('D33-F05: window mutations distinguish blank windowId (INVALID_INPUT) from unknown windowId (NOT_FOUND)', () => {
    const opened = policy.openModelessWindow(
      [],
      makeWindowRequest({ id: 'w-1' }),
      DESKTOP_VIEWPORT,
    );
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    for (const res of [
      policy.focusModelessWindow(opened.value, '   '),
      policy.moveModelessWindow(opened.value, '', 100, 100, DESKTOP_VIEWPORT),
      policy.toggleMinimizeModelessWindow(opened.value, ' '),
      policy.toggleMaximizeModelessWindow(opened.value, '', DESKTOP_VIEWPORT),
      policy.closeModelessWindow(opened.value, ''),
    ]) {
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }

    for (const res of [
      policy.focusModelessWindow(opened.value, 'non-existent'),
      policy.moveModelessWindow(opened.value, 'non-existent', 100, 100, DESKTOP_VIEWPORT),
      policy.toggleMinimizeModelessWindow(opened.value, 'non-existent'),
      policy.toggleMaximizeModelessWindow(opened.value, 'non-existent', DESKTOP_VIEWPORT),
      policy.closeModelessWindow(opened.value, 'non-existent'),
    ]) {
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('NOT_FOUND');
    }

    const badViewportMax = policy.toggleMaximizeModelessWindow(opened.value, 'w-1', {
      width: -10,
      height: 600,
    });
    expect(badViewportMax.ok).toBe(false);
    if (!badViewportMax.ok) expect(badViewportMax.error.code).toBe('INVALID_INPUT');
  });

  it('D33-F06: resolveCanvasSurfaceVisibility treats whitespace selectedNodeId as unselected and rejects legacy drawer names', () => {
    const whitespace = policy.resolveCanvasSurfaceVisibility({
      selectedNodeId: '   ',
      activeDrawer: 'node-list',
    });
    expect(whitespace.ok).toBe(true);
    if (whitespace.ok) {
      expect(whitespace.value.showNodeActionBar).toBe(false);
      expect(whitespace.value.showNodeListDrawer).toBe(true);
    }

    for (const legacyDrawer of ['ledger', 'scenarios', 'unknown']) {
      const res = policy.resolveCanvasSurfaceVisibility({
        selectedNodeId: null,
        activeDrawer: legacyDrawer as unknown as 'none',
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('activeDrawer');
      }
    }
  });

  it('D33-F07: resolveEntryPageRoute rejects invalid inputs', () => {
    const badInputs = [
      null,
      { requestedPage: 'unknown' as AppTopPage, hasExistingVault: false, isUnlocked: false },
      {
        requestedPage: 'landing' as AppTopPage,
        hasExistingVault: 'yes' as unknown as boolean,
        isUnlocked: false,
      },
      {
        requestedPage: 'landing' as AppTopPage,
        hasExistingVault: false,
        isUnlocked: 1 as unknown as boolean,
      },
      {
        requestedPage: 'landing' as AppTopPage,
        hasExistingVault: true,
        isUnlocked: false,
        explicitStayOnLanding: 'true' as unknown as boolean,
      },
    ];
    for (const input of badInputs) {
      const res = policy.resolveEntryPageRoute(input as EntryPageRouteInput);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }
  });

  it('D33-F08: resolveModeSettingsVisibility rejects invalid operationMode or provider counts', () => {
    const badInputs = [
      null,
      { operationMode: 'mode-x' as OperationMode, configuredCloudProviderCount: 0 },
      { operationMode: 'mode-b-byo-cloud' as OperationMode, configuredCloudProviderCount: -1 },
      { operationMode: 'mode-b-byo-cloud' as OperationMode, configuredCloudProviderCount: 1.5 },
      {
        operationMode: 'mode-b-byo-cloud' as OperationMode,
        configuredCloudProviderCount: Number.NaN,
      },
    ];
    for (const input of badInputs) {
      const res = policy.resolveModeSettingsVisibility(input as ModeSettingsVisibilityInput);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }
  });

  it('D33-F09: getScreenWorkflowSpec and resolveScreenFormDisclosure reject retired surfaces and cross-screen subViewIds', () => {
    for (const retired of ['evidence', 'timeline', 'law-ai', '', null]) {
      const res = policy.getScreenWorkflowSpec(retired as unknown as AppSurfaceId);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('surface');
      }
    }

    const crossSub = policy.resolveScreenFormDisclosure({
      surface: 'payments',
      subViewId: 'sync',
      existingRecordCount: 0,
      userRequestedOpen: false,
    });
    expect(crossSub.ok).toBe(false);
    if (!crossSub.ok) expect(crossSub.error.field).toBe('subViewId');

    const badCount = policy.resolveScreenFormDisclosure({
      surface: 'payments',
      subViewId: 'ledger',
      existingRecordCount: -2,
      userRequestedOpen: false,
    });
    expect(badCount.ok).toBe(false);
    if (!badCount.ok) expect(badCount.error.field).toBe('existingRecordCount');
  });

  it('D33-F10: user-facing policy copy never uses inappropriate 本体 wording', () => {
    const texts: string[] = [];
    for (const nav of policy.listNavigationDescriptors()) {
      texts.push(nav.groupLabel, nav.label, nav.shortLabel, nav.responsibilitySummary);
    }
    for (const spec of policy.listScreenWorkflowSpecs()) {
      texts.push(
        spec.title,
        spec.primarySurfaceSummary,
        ...spec.alwaysVisibleItems,
        ...spec.onDemandItems,
        ...spec.subViews.flatMap((sv) => [sv.label, sv.responsibility]),
      );
    }
    for (const scenario of policy.listUserScenarios()) {
      texts.push(scenario.title, scenario.userGoal, scenario.whenToUse);
    }
    const contexts: readonly (GraphNodeKind | 'canvas-empty')[] = [
      'claim',
      'fact',
      'evidence',
      'document',
      'message',
      'actor',
      'agreement',
      'transaction',
      'law',
      'deadline',
      'canvas-empty',
    ];
    for (const ctx of contexts) {
      const res = policy.listNodeContextActions(ctx);
      if (res.ok) {
        for (const action of res.value) {
          texts.push(action.label, action.description);
        }
      }
    }

    const offending = texts.filter((text) => text.includes('本体'));
    expect(offending).toEqual([]);
  });

  it('D33-F11: resolveCanvasInteractionPolicy rejects unknown or non-string perspectives', () => {
    for (const bad of ['kanban', '', 'relation ', null, undefined, 123]) {
      const res = policy.resolveCanvasInteractionPolicy(bad as unknown as CanvasPerspectiveMode);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('perspective');
      }
    }
  });

  it('D33-F12: computeDraggedNodePosition rejects non-object, non-finite coordinates, and negative minMarginPx', () => {
    const validBase: NodeDragDeltaInput = {
      originX: 100,
      originY: 100,
      startClientX: 200,
      startClientY: 200,
      currentClientX: 220,
      currentClientY: 220,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
    };

    const badInputs: readonly unknown[] = [
      null,
      undefined,
      [],
      { ...validBase, originX: Number.NaN },
      { ...validBase, originY: Number.POSITIVE_INFINITY },
      { ...validBase, startClientX: Number.NEGATIVE_INFINITY },
      { ...validBase, currentClientY: '220' },
      { ...validBase, currentScrollLeft: Number.NaN },
      { ...validBase, minMarginPx: -1 },
      { ...validBase, minMarginPx: Number.NaN },
    ];

    for (const bad of badInputs) {
      const res = policy.computeDraggedNodePosition(bad as NodeDragDeltaInput);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
      }
    }
  });

  it('D33-F13: computeDraggedNodePosition clamps extreme negative drags to minMarginPx and button group labels contain no 本体 copy', () => {
    const clamped = policy.computeDraggedNodePosition({
      originX: 50,
      originY: 50,
      startClientX: 500,
      startClientY: 500,
      currentClientX: -50,
      currentClientY: -200,
      startScrollLeft: 100,
      startScrollTop: 100,
      currentScrollLeft: 0,
      currentScrollTop: 0,
    });
    expect(clamped.ok).toBe(true);
    if (clamped.ok) {
      expect(clamped.value).toEqual({
        x: CANVAS_NODE_MIN_MARGIN_PX,
        y: CANVAS_NODE_MIN_MARGIN_PX,
        moved: true,
      });
    }

    const tinyMoveOnNegativeOrigin = policy.computeDraggedNodePosition({
      originX: -10,
      originY: -5,
      startClientX: 100,
      startClientY: 100,
      currentClientX: 102,
      currentClientY: 101,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
    });
    expect(tinyMoveOnNegativeOrigin.ok).toBe(true);
    if (tinyMoveOnNegativeOrigin.ok) {
      expect(tinyMoveOnNegativeOrigin.value).toEqual({
        x: CANVAS_NODE_MIN_MARGIN_PX,
        y: CANVAS_NODE_MIN_MARGIN_PX,
        moved: false,
      });
    }

    const groupTexts = policy.listToolbarButtonGroups().flatMap((g) => [g.label, g.purposeSummary]);
    expect(groupTexts.filter((t) => t.includes('本体'))).toEqual([]);
  });

  it('D33-C20: compact default dimensions and strict 8-tier WORKSPACE_LAYER_Z_INDEX hierarchy guarantee submenus stay above filter bar and canvas windows stay below floating menus and global nav', () => {
    expect(DEFAULT_MODELESS_WIDTH_PX).toBe(420);
    expect(DEFAULT_MODELESS_HEIGHT_PX).toBe(480);
    expect(COMPACT_WORKBENCH_WIDTH_PX).toBe(540);
    expect(COMPACT_WORKBENCH_HEIGHT_PX).toBe(520);
    expect(CANVAS_HUD_TOP_SAFE_PX).toBe(164);
    expect(MODELESS_TILE_GAP_PX).toBe(16);

    expect(WORKSPACE_LAYER_Z_INDEX).toEqual({
      canvasBackLayer: 10,
      canvasMiddleHud: 20,
      canvasMiddlePanel: 25,
      canvasMiddlePopover: 28,
      foregroundSidebar: 35,
      foregroundMessageDock: 38,
      foregroundGlobalNav: 40,
      foregroundGlobalPopover: 45,
      foregroundModal: 50,
      canvasWorld: 10,
      canvas: 10,
      canvasAuxHud: 20,
      canvasInlineHud: 20,
      floatingHudSecondary: 20,
      floatingHud: 20,
      modelessWindow: 25,
      viewportWindows: 25,
      floatingPopover: 28,
      commandPopover: 28,
      sidebar: 35,
      globalNav: 40,
      mobileDrawer: 45,
      headerPopover: 45,
      globalNavPopover: 45,
      modal: 50,
    });
    expect(WORKSPACE_LAYER_Z_INDEX.canvasBackLayer).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundSidebar,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.foregroundSidebar).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundModal,
    );
  });

  it('D33-C21: openCanvasModelessWindow tiles compact windows side-by-side in world coordinates with camera offset, wraps rows on narrower viewports, preserves world bounds on dedupe reuse, and evicts over max', () => {
    const camera: CanvasCameraOffset = { panX: -320, panY: -180 };
    let windows: readonly ModelessWindowInstance[] = [];

    for (let i = 0; i < 3; i += 1) {
      const opened = policy.openCanvasModelessWindow(
        windows,
        makeWindowRequest({
          id: `cwin-${i + 1}`,
          dedupeKey: `canvas-key-${i + 1}`,
          title: `比較窓 ${i + 1}`,
        }),
        DESKTOP_VIEWPORT,
        camera,
      );
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;
      windows = opened.value;
    }

    expect(windows).toHaveLength(3);
    const stepX = DEFAULT_MODELESS_WIDTH_PX + MODELESS_TILE_GAP_PX;
    expect(windows[0].bounds).toEqual({
      x: MODELESS_VIEWPORT_MARGIN_PX - camera.panX,
      y: CANVAS_HUD_TOP_SAFE_PX - camera.panY,
      width: DEFAULT_MODELESS_WIDTH_PX,
      height: DEFAULT_MODELESS_HEIGHT_PX,
    });
    expect(windows[1].bounds.x).toBe(MODELESS_VIEWPORT_MARGIN_PX + stepX - camera.panX);
    expect(windows[1].bounds.y).toBe(CANVAS_HUD_TOP_SAFE_PX - camera.panY);
    expect(windows[2].bounds.x).toBe(MODELESS_VIEWPORT_MARGIN_PX + stepX * 2 - camera.panX);
    expect(windows[2].bounds.y).toBe(CANVAS_HUD_TOP_SAFE_PX - camera.panY);

    // Move first window to negative world coordinates, then reopen same dedupeKey -> world bounds must stay intact
    const moved = policy.moveCanvasModelessWindow(windows, 'cwin-1', -450, -240);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const reopened = policy.openCanvasModelessWindow(
      moved.value,
      makeWindowRequest({
        id: 'cwin-ignored',
        dedupeKey: 'canvas-key-1',
        title: '比較窓 1 更新',
      }),
      DESKTOP_VIEWPORT,
      { panX: 500, panY: 500 },
    );
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) return;
    const reused = reopened.value.find((w) => w.id === 'cwin-1');
    expect(reused?.title).toBe('比較窓 1 更新');
    expect(reused?.bounds.x).toBe(-450);
    expect(reused?.bounds.y).toBe(-240);

    // Mid-width viewport (1140px) with 540px workbench fits 2 columns -> 3rd wraps to row 1
    let narrowWins: readonly ModelessWindowInstance[] = [];
    for (let i = 0; i < 3; i += 1) {
      const res = policy.openCanvasModelessWindow(
        narrowWins,
        makeWindowRequest({
          id: `nwin-${i + 1}`,
          dedupeKey: `narrow-key-${i + 1}`,
          kind: 'evidence-workbench',
          title: `作業台 ${i + 1}`,
          preferredWidth: COMPACT_WORKBENCH_WIDTH_PX,
          preferredHeight: COMPACT_WORKBENCH_HEIGHT_PX,
        }),
        { width: 1140, height: 800 },
        { panX: 0, panY: 0 },
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      narrowWins = res.value;
    }
    expect(narrowWins[0].bounds.x).toBe(MODELESS_VIEWPORT_MARGIN_PX);
    expect(narrowWins[1].bounds.x).toBe(
      MODELESS_VIEWPORT_MARGIN_PX + COMPACT_WORKBENCH_WIDTH_PX + MODELESS_TILE_GAP_PX,
    );
    expect(narrowWins[2].bounds.x).toBe(MODELESS_VIEWPORT_MARGIN_PX);
    expect(narrowWins[2].bounds.y).toBe(CANVAS_HUD_TOP_SAFE_PX + MODELESS_CASCADE_STEP_PX * 2);

    // Eviction when exceeding MAX_CONCURRENT_MODELESS_WINDOWS
    let fullWins: readonly ModelessWindowInstance[] = [];
    for (let i = 0; i <= MAX_CONCURRENT_MODELESS_WINDOWS; i += 1) {
      const res = policy.openCanvasModelessWindow(
        fullWins,
        makeWindowRequest({
          id: `fwin-${i + 1}`,
          dedupeKey: `full-key-${i + 1}`,
          title: `窓 ${i + 1}`,
        }),
        DESKTOP_VIEWPORT,
        { panX: 0, panY: 0 },
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      fullWins = res.value;
    }
    expect(fullWins).toHaveLength(MAX_CONCURRENT_MODELESS_WINDOWS);
    expect(fullWins.some((w) => w.id === 'fwin-1')).toBe(false);
    expect(fullWins.some((w) => w.id === `fwin-${MAX_CONCURRENT_MODELESS_WINDOWS + 1}`)).toBe(true);
  });

  it('D33-C22: moveCanvasModelessWindow moves freely across negative and large positive world coordinates and toggleMaximizeCanvasModelessWindow preserves negative world bounds', () => {
    const opened = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'cwin-free', dedupeKey: 'free-1', title: '自由移動窓' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0 },
    );
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const movedNeg = policy.moveCanvasModelessWindow(opened.value, 'cwin-free', -640.4, -280.6);
    expect(movedNeg.ok).toBe(true);
    if (!movedNeg.ok) return;
    expect(movedNeg.value[0].bounds).toEqual({
      x: -640,
      y: -281,
      width: DEFAULT_MODELESS_WIDTH_PX,
      height: DEFAULT_MODELESS_HEIGHT_PX,
    });
    expect(movedNeg.value[0].zIndex).toBe(opened.value[0].zIndex);
    expect(movedNeg.value[0].minimized).toBe(false);

    // Maximize then restore preserves negative world coordinates without clamping to viewport
    const maximized = policy.toggleMaximizeCanvasModelessWindow(movedNeg.value, 'cwin-free');
    expect(maximized.ok).toBe(true);
    if (!maximized.ok) return;
    expect(maximized.value[0].maximized).toBe(true);
    expect(maximized.value[0].bounds.x).toBe(-640);
    expect(maximized.value[0].bounds.y).toBe(-281);

    // Dragging while maximized unmaximizes and moves freely to large positive coordinates
    const movedLarge = policy.moveCanvasModelessWindow(maximized.value, 'cwin-free', 3200, 1950);
    expect(movedLarge.ok).toBe(true);
    if (!movedLarge.ok) return;
    expect(movedLarge.value[0].maximized).toBe(false);
    expect(movedLarge.value[0].bounds.x).toBe(3200);
    expect(movedLarge.value[0].bounds.y).toBe(1950);

    // Toggle maximize on -> off preserves large world coordinates
    const max2 = policy.toggleMaximizeCanvasModelessWindow(movedLarge.value, 'cwin-free');
    expect(max2.ok).toBe(true);
    if (!max2.ok) return;
    const restored = policy.toggleMaximizeCanvasModelessWindow(max2.value, 'cwin-free');
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value[0].maximized).toBe(false);
    expect(restored.value[0].bounds.x).toBe(3200);
    expect(restored.value[0].bounds.y).toBe(1950);
  });

  it('D33-C23: computeDraggedNodePosition allows negative infinite-canvas coordinates when allowNegativeCoords is true and preserves clamping when false or omitted', () => {
    const baseInput: NodeDragDeltaInput = {
      originX: 40,
      originY: 60,
      startClientX: 300,
      startClientY: 300,
      currentClientX: 60,
      currentClientY: 110,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
    };

    const unbounded = policy.computeDraggedNodePosition({
      ...baseInput,
      allowNegativeCoords: true,
    });
    expect(unbounded.ok).toBe(true);
    if (unbounded.ok) {
      expect(unbounded.value).toEqual({ x: -200, y: -130, moved: true });
    }

    const clampedDefault = policy.computeDraggedNodePosition(baseInput);
    expect(clampedDefault.ok).toBe(true);
    if (clampedDefault.ok) {
      expect(clampedDefault.value).toEqual({
        x: CANVAS_NODE_MIN_MARGIN_PX,
        y: CANVAS_NODE_MIN_MARGIN_PX,
        moved: true,
      });
    }

    const clampedExplicitFalse = policy.computeDraggedNodePosition({
      ...baseInput,
      allowNegativeCoords: false,
    });
    expect(clampedExplicitFalse.ok).toBe(true);
    if (clampedExplicitFalse.ok) {
      expect(clampedExplicitFalse.value).toEqual({
        x: CANVAS_NODE_MIN_MARGIN_PX,
        y: CANVAS_NODE_MIN_MARGIN_PX,
        moved: true,
      });
    }
  });

  it('D33-F14: openCanvasModelessWindow rejects invalid camera offsets, invalid viewports, empty request fields, and duplicate ids', () => {
    const badCameras: readonly unknown[] = [
      null,
      undefined,
      { panX: Number.NaN, panY: 0 },
      { panX: 0, panY: Number.POSITIVE_INFINITY },
      { panX: '0', panY: 0 },
    ];
    for (const badCamera of badCameras) {
      const res = policy.openCanvasModelessWindow(
        [],
        makeWindowRequest(),
        DESKTOP_VIEWPORT,
        badCamera as CanvasCameraOffset,
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('camera');
      }
    }

    const badViewport = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest(),
      { width: 0, height: 800 },
      { panX: 0, panY: 0 },
    );
    expect(badViewport.ok).toBe(false);
    if (!badViewport.ok) {
      expect(badViewport.error.code).toBe('INVALID_INPUT');
      expect(badViewport.error.field).toBe('viewport');
    }

    const first = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'dup-1', dedupeKey: 'k1' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0 },
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const dupId = policy.openCanvasModelessWindow(
      first.value,
      makeWindowRequest({ id: 'dup-1', dedupeKey: 'k2' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0 },
    );
    expect(dupId.ok).toBe(false);
    if (!dupId.ok) {
      expect(dupId.error.code).toBe('INVALID_INPUT');
      expect(dupId.error.field).toBe('id');
    }
  });

  it('D33-F15: moveCanvasModelessWindow, toggleMaximizeCanvasModelessWindow, and computeDraggedNodePosition reject invalid ids, missing windows, non-finite coords, non-boolean allowNegativeCoords, and negative minMarginPx immutably', () => {
    const opened = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'cwin-guard', dedupeKey: 'guard-1' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0 },
    );
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const snapshot = structuredClone(opened.value);

    const emptyIdMove = policy.moveCanvasModelessWindow(opened.value, '   ', 10, 20);
    expect(emptyIdMove.ok).toBe(false);
    if (!emptyIdMove.ok) expect(emptyIdMove.error.code).toBe('INVALID_INPUT');

    const missingMove = policy.moveCanvasModelessWindow(opened.value, 'does-not-exist', 10, 20);
    expect(missingMove.ok).toBe(false);
    if (!missingMove.ok) expect(missingMove.error.code).toBe('NOT_FOUND');

    const badPos = policy.moveCanvasModelessWindow(opened.value, 'cwin-guard', Number.NaN, 10);
    expect(badPos.ok).toBe(false);
    if (!badPos.ok) {
      expect(badPos.error.code).toBe('INVALID_INPUT');
      expect(badPos.error.field).toBe('position');
    }

    const emptyIdMax = policy.toggleMaximizeCanvasModelessWindow(opened.value, '');
    expect(emptyIdMax.ok).toBe(false);
    if (!emptyIdMax.ok) expect(emptyIdMax.error.code).toBe('INVALID_INPUT');

    const missingMax = policy.toggleMaximizeCanvasModelessWindow(opened.value, 'unknown-id');
    expect(missingMax.ok).toBe(false);
    if (!missingMax.ok) expect(missingMax.error.code).toBe('NOT_FOUND');

    // Original array must be completely untouched
    expect(opened.value).toEqual(snapshot);

    const badAllowNeg = policy.computeDraggedNodePosition({
      originX: 0,
      originY: 0,
      startClientX: 0,
      startClientY: 0,
      currentClientX: 10,
      currentClientY: 10,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
      allowNegativeCoords: 'yes' as unknown as boolean,
    });
    expect(badAllowNeg.ok).toBe(false);
    if (!badAllowNeg.ok) {
      expect(badAllowNeg.error.code).toBe('INVALID_INPUT');
      expect(badAllowNeg.error.field).toBe('allowNegativeCoords');
    }

    const badMarginWithAllowNeg = policy.computeDraggedNodePosition({
      originX: 0,
      originY: 0,
      startClientX: 0,
      startClientY: 0,
      currentClientX: 10,
      currentClientY: 10,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
      minMarginPx: -1,
      allowNegativeCoords: true,
    });
    expect(badMarginWithAllowNeg.ok).toBe(false);
    if (!badMarginWithAllowNeg.ok) {
      expect(badMarginWithAllowNeg.error.code).toBe('INVALID_INPUT');
      expect(badMarginWithAllowNeg.error.field).toBe('minMarginPx');
    }
  });

  // ===========================================================================
  // D-33 Rev.7: Canvas Zoom, Right-Drag Pan Policy, Scale-Aware Drag/Tiling, Resizing
  // ===========================================================================
  it('D33-C24: Rev.7 constants and right-drag pan + zoom canvas interaction policies match specification across all 4 perspectives', () => {
    expect(DEFAULT_MODELESS_WIDTH_PX).toBe(420);
    expect(DEFAULT_MODELESS_HEIGHT_PX).toBe(480);
    expect(COMPACT_WORKBENCH_WIDTH_PX).toBe(540);
    expect(COMPACT_WORKBENCH_HEIGHT_PX).toBe(520);
    expect(MODELESS_MIN_WIDTH_PX).toBe(340);
    expect(MODELESS_MIN_HEIGHT_PX).toBe(260);
    expect(MODELESS_MAX_WIDTH_PX).toBe(1400);
    expect(MODELESS_MAX_HEIGHT_PX).toBe(1100);
    expect(CANVAS_MIN_ZOOM).toBe(0.2);
    expect(CANVAS_MAX_ZOOM).toBe(3.0);
    expect(CANVAS_DEFAULT_ZOOM).toBe(1.0);
    expect(CANVAS_ZOOM_STEP).toBe(0.15);

    const perspectives: readonly CanvasPerspectiveMode[] = [
      'relation',
      'timeline',
      'actor',
      'claims',
    ];
    for (const perspective of perspectives) {
      const res = policy.resolveCanvasInteractionPolicy(perspective);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.panTriggerButton).toBe('primary-or-secondary');
      expect(res.value.allowPrimaryBackgroundPan).toBe(true);
      expect(res.value.allowMiddleDragPan).toBe(true);
      expect(res.value.allowSpaceDragPan).toBe(true);
      expect(res.value.allowPinchZoom).toBe(true);
      expect(res.value.allowCanvasZoom).toBe(true);
      expect(res.value.minZoom).toBe(0.2);
      expect(res.value.maxZoom).toBe(3.0);
      expect(res.value.modeHint).toContain('右ドラッグ');
      expect(res.value.modeHint).toContain('拡大縮小');
    }
  });

  it('D33-C25: zoomCanvasCamera anchors the world point under cursor, clamps bounds [0.2, 3.0], and defaults omitted scale to 1.0', () => {
    // Anchor (500, 400) with camera pan (100, 200) scale 1.0 -> world = (400, 200)
    // Zooming to 1.5 -> nextPanX = 500 - 400 * 1.5 = -100, nextPanY = 400 - 200 * 1.5 = 100
    const zoomedIn = policy.zoomCanvasCamera({
      camera: { panX: 100, panY: 200 },
      nextScale: 1.5,
      anchorClientX: 500,
      anchorClientY: 400,
    });
    expect(zoomedIn.ok).toBe(true);
    if (!zoomedIn.ok) return;
    expect(zoomedIn.value).toEqual({ panX: -100, panY: 100, scale: 1.5 });

    // Zoom back out from 1.5 -> 0.5 around same anchor (500, 400) -> world stays (400, 200)
    // nextPanX = 500 - 400 * 0.5 = 300, nextPanY = 400 - 200 * 0.5 = 300
    const zoomedOut = policy.zoomCanvasCamera({
      camera: zoomedIn.value,
      nextScale: 0.5,
      anchorClientX: 500,
      anchorClientY: 400,
    });
    expect(zoomedOut.ok).toBe(true);
    if (!zoomedOut.ok) return;
    expect(zoomedOut.value).toEqual({ panX: 300, panY: 300, scale: 0.5 });

    // Clamp below min (0.05 -> 0.2) and above max (5.0 -> 3.0)
    const minClamped = policy.zoomCanvasCamera({
      camera: { panX: 0, panY: 0, scale: 1 },
      nextScale: 0.05,
      anchorClientX: 400,
      anchorClientY: 300,
    });
    expect(minClamped.ok).toBe(true);
    if (minClamped.ok) {
      expect(minClamped.value.scale).toBe(CANVAS_MIN_ZOOM);
    }

    const maxClamped = policy.zoomCanvasCamera({
      camera: { panX: 0, panY: 0, scale: 1 },
      nextScale: 5.0,
      anchorClientX: 400,
      anchorClientY: 300,
    });
    expect(maxClamped.ok).toBe(true);
    if (maxClamped.ok) {
      expect(maxClamped.value.scale).toBe(CANVAS_MAX_ZOOM);
    }
  });

  it('D33-C26: computeDraggedNodePosition divides pointer delta by canvasScale while evaluating moved threshold in physical screen pixels', () => {
    const baseDrag: NodeDragDeltaInput = {
      originX: 100,
      originY: 200,
      startClientX: 300,
      startClientY: 300,
      currentClientX: 350,
      currentClientY: 340,
      startScrollLeft: 0,
      startScrollTop: 0,
      currentScrollLeft: 0,
      currentScrollTop: 0,
      allowNegativeCoords: true,
    };

    // At 0.5x zoom, 50px screen drag = 100px world travel; 40px screen drag = 80px world travel
    const zoomedOutDrag = policy.computeDraggedNodePosition({
      ...baseDrag,
      canvasScale: 0.5,
    });
    expect(zoomedOutDrag.ok).toBe(true);
    if (zoomedOutDrag.ok) {
      expect(zoomedOutDrag.value).toEqual({ x: 200, y: 280, moved: true });
    }

    // At 2.0x zoom, 50px screen drag = 25px world travel; 40px screen drag = 20px world travel
    const zoomedInDrag = policy.computeDraggedNodePosition({
      ...baseDrag,
      canvasScale: 2.0,
    });
    expect(zoomedInDrag.ok).toBe(true);
    if (zoomedInDrag.ok) {
      expect(zoomedInDrag.value).toEqual({ x: 125, y: 220, moved: true });
    }

    // Threshold check: 3px physical screen move at 0.25x zoom (12px world) is still moved: false; 4px is moved: true
    const microMove = policy.computeDraggedNodePosition({
      ...baseDrag,
      currentClientX: 303,
      currentClientY: 300,
      canvasScale: 0.25,
    });
    expect(microMove.ok).toBe(true);
    if (microMove.ok) {
      expect(microMove.value.moved).toBe(false);
    }

    const overThreshold = policy.computeDraggedNodePosition({
      ...baseDrag,
      currentClientX: 304,
      currentClientY: 300,
      canvasScale: 2.0,
    });
    expect(overThreshold.ok).toBe(true);
    if (overThreshold.ok) {
      expect(overThreshold.value.moved).toBe(true);
    }
  });

  it('D33-C27: openCanvasModelessWindow tiles windows cleanly in world space without overlap or excess gap under 0.5x and 2.0x canvas zoom', () => {
    // At 0.5x zoom on 1440px viewport, usableWorldWidth = (1440 - 24) / 0.5 = 2832 -> fits multiple columns cleanly
    const camOut: CanvasCameraOffset = { panX: -100, panY: 80, scale: 0.5 };
    const out1 = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'zout-1', dedupeKey: 'zo-1' }),
      DESKTOP_VIEWPORT,
      camOut,
    );
    expect(out1.ok).toBe(true);
    if (!out1.ok) return;
    const out2 = policy.openCanvasModelessWindow(
      out1.value,
      makeWindowRequest({ id: 'zout-2', dedupeKey: 'zo-2' }),
      DESKTOP_VIEWPORT,
      camOut,
    );
    expect(out2.ok).toBe(true);
    if (!out2.ok) return;

    const baseWorldXOut = (MODELESS_VIEWPORT_MARGIN_PX - camOut.panX) / 0.5;
    const baseWorldYOut = (CANVAS_HUD_TOP_SAFE_PX - camOut.panY) / 0.5;
    expect(out2.value[0].bounds.x).toBe(Math.round(baseWorldXOut));
    expect(out2.value[0].bounds.y).toBe(Math.round(baseWorldYOut));
    // Exact world spacing = width + MODELESS_TILE_GAP_PX (no giant gap!)
    expect(out2.value[1].bounds.x - out2.value[0].bounds.x).toBe(
      DEFAULT_MODELESS_WIDTH_PX + MODELESS_TILE_GAP_PX,
    );

    // At 2.0x zoom on 1440px viewport, usableWorldWidth = 1416 / 2 = 708 -> only 1 column of 420px fits -> 2nd wraps to row 1 (zero overlap!)
    const camIn: CanvasCameraOffset = { panX: 40, panY: 60, scale: 2.0 };
    const in1 = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'zin-1', dedupeKey: 'zi-1' }),
      DESKTOP_VIEWPORT,
      camIn,
    );
    expect(in1.ok).toBe(true);
    if (!in1.ok) return;
    const in2 = policy.openCanvasModelessWindow(
      in1.value,
      makeWindowRequest({ id: 'zin-2', dedupeKey: 'zi-2' }),
      DESKTOP_VIEWPORT,
      camIn,
    );
    expect(in2.ok).toBe(true);
    if (!in2.ok) return;

    expect(in2.value[1].bounds.x).toBe(in2.value[0].bounds.x);
    expect(in2.value[1].bounds.y).toBe(in2.value[0].bounds.y + MODELESS_CASCADE_STEP_PX * 2);
  });

  it('D33-C28: resizeCanvasModelessWindow and resizeModelessWindow clamp dimensions, clear maximized, preserve coordinates/clamping, and keep input immutable', () => {
    // 1. Canvas resize
    const openedCanvas = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'rc-1', dedupeKey: 'rc-k1' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0 },
    );
    expect(openedCanvas.ok).toBe(true);
    if (!openedCanvas.ok) return;
    const movedNeg = policy.moveCanvasModelessWindow(openedCanvas.value, 'rc-1', -320, -140);
    expect(movedNeg.ok).toBe(true);
    if (!movedNeg.ok) return;
    const maxedCanvas = policy.toggleMaximizeCanvasModelessWindow(movedNeg.value, 'rc-1');
    expect(maxedCanvas.ok).toBe(true);
    if (!maxedCanvas.ok) return;
    const snapshotCanvas = structuredClone(maxedCanvas.value);

    const resizedNormal = policy.resizeCanvasModelessWindow(
      maxedCanvas.value,
      'rc-1',
      760.4,
      610.6,
    );
    expect(resizedNormal.ok).toBe(true);
    if (!resizedNormal.ok) return;
    expect(resizedNormal.value[0].maximized).toBe(false);
    expect(resizedNormal.value[0].bounds).toEqual({
      x: -320,
      y: -140,
      width: 760,
      height: 611,
    });
    expect(resizedNormal.value[0].zIndex).toBe(maxedCanvas.value[0].zIndex);
    expect(maxedCanvas.value).toEqual(snapshotCanvas);

    // Clamp below min & above max
    const clampedMin = policy.resizeCanvasModelessWindow(resizedNormal.value, 'rc-1', 120, 90);
    expect(clampedMin.ok).toBe(true);
    if (clampedMin.ok) {
      expect(clampedMin.value[0].bounds.width).toBe(MODELESS_MIN_WIDTH_PX);
      expect(clampedMin.value[0].bounds.height).toBe(MODELESS_MIN_HEIGHT_PX);
    }

    const clampedMax = policy.resizeCanvasModelessWindow(resizedNormal.value, 'rc-1', 2600, 1900);
    expect(clampedMax.ok).toBe(true);
    if (clampedMax.ok) {
      expect(clampedMax.value[0].bounds.width).toBe(MODELESS_MAX_WIDTH_PX);
      expect(clampedMax.value[0].bounds.height).toBe(MODELESS_MAX_HEIGHT_PX);
    }

    // 2. Viewport resize (re-clamps x/y inside viewport when expanding near right/bottom edge)
    const openedVp = policy.openModelessWindow(
      [],
      makeWindowRequest({ id: 'rv-1', dedupeKey: 'rv-k1' }),
      DESKTOP_VIEWPORT,
    );
    expect(openedVp.ok).toBe(true);
    if (!openedVp.ok) return;
    const nearEdge = policy.moveModelessWindow(openedVp.value, 'rv-1', 1350, 820, DESKTOP_VIEWPORT);
    expect(nearEdge.ok).toBe(true);
    if (!nearEdge.ok) return;

    const resizedVp = policy.resizeModelessWindow(
      nearEdge.value,
      'rv-1',
      820,
      640,
      DESKTOP_VIEWPORT,
    );
    expect(resizedVp.ok).toBe(true);
    if (!resizedVp.ok) return;
    expect(resizedVp.value[0].maximized).toBe(false);
    expect(resizedVp.value[0].bounds.width).toBe(820);
    expect(resizedVp.value[0].bounds.height).toBe(640);
    // Clamped inside viewport right/bottom safety margins
    expect(resizedVp.value[0].bounds.x).toBeLessThanOrEqual(
      DESKTOP_VIEWPORT.width - MODELESS_MIN_VISIBLE_HEADER_PX,
    );
    expect(resizedVp.value[0].bounds.y).toBeGreaterThanOrEqual(MODELESS_TOP_SAFE_PX);
  });

  it('D33-F16: zoomCanvasCamera rejects non-object inputs, invalid cameras, non-positive/non-finite nextScale, and non-finite anchor coords', () => {
    const nonObj = policy.zoomCanvasCamera(null as unknown as CanvasZoomInput);
    expect(nonObj.ok).toBe(false);
    if (!nonObj.ok) {
      expect(nonObj.error.code).toBe('INVALID_INPUT');
      expect(nonObj.error.field).toBe('input');
    }

    const badCameras: readonly unknown[] = [
      null,
      { panX: Number.NaN, panY: 0 },
      { panX: 0, panY: 0, scale: 0 },
      { panX: 0, panY: 0, scale: -0.5 },
      { panX: 0, panY: 0, scale: Number.POSITIVE_INFINITY },
    ];
    for (const badCam of badCameras) {
      const res = policy.zoomCanvasCamera({
        camera: badCam as CanvasCameraOffset,
        nextScale: 1.2,
        anchorClientX: 100,
        anchorClientY: 100,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('camera');
      }
    }

    for (const badScale of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const res = policy.zoomCanvasCamera({
        camera: { panX: 0, panY: 0, scale: 1 },
        nextScale: badScale,
        anchorClientX: 100,
        anchorClientY: 100,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('nextScale');
      }
    }

    const badAnchor = policy.zoomCanvasCamera({
      camera: { panX: 0, panY: 0, scale: 1 },
      nextScale: 1.2,
      anchorClientX: Number.NaN,
      anchorClientY: 100,
    });
    expect(badAnchor.ok).toBe(false);
    if (!badAnchor.ok) {
      expect(badAnchor.error.code).toBe('INVALID_INPUT');
      expect(badAnchor.error.field).toBe('anchor');
    }
  });

  it('D33-F17: computeDraggedNodePosition and openCanvasModelessWindow reject invalid positive/finite scale values', () => {
    for (const badScale of [
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '1' as unknown as number,
    ]) {
      const dragRes = policy.computeDraggedNodePosition({
        originX: 0,
        originY: 0,
        startClientX: 0,
        startClientY: 0,
        currentClientX: 20,
        currentClientY: 20,
        startScrollLeft: 0,
        startScrollTop: 0,
        currentScrollLeft: 0,
        currentScrollTop: 0,
        canvasScale: badScale,
      });
      expect(dragRes.ok).toBe(false);
      if (!dragRes.ok) {
        expect(dragRes.error.code).toBe('INVALID_INPUT');
        expect(dragRes.error.field).toBe('canvasScale');
      }

      const openRes = policy.openCanvasModelessWindow([], makeWindowRequest(), DESKTOP_VIEWPORT, {
        panX: 0,
        panY: 0,
        scale: badScale,
      });
      expect(openRes.ok).toBe(false);
      if (!openRes.ok) {
        expect(openRes.error.code).toBe('INVALID_INPUT');
        expect(openRes.error.field).toBe('camera');
      }
    }
  });

  it('D33-F18: resizeCanvasModelessWindow and resizeModelessWindow reject empty/missing ids, non-positive/non-finite sizes, and invalid viewports immutably', () => {
    const opened = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'rs-guard', dedupeKey: 'rs-g1' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0 },
    );
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const snapshot = structuredClone(opened.value);

    const emptyIdCanvas = policy.resizeCanvasModelessWindow(opened.value, ' ', 500, 400);
    expect(emptyIdCanvas.ok).toBe(false);
    if (!emptyIdCanvas.ok) expect(emptyIdCanvas.error.code).toBe('INVALID_INPUT');

    const missingCanvas = policy.resizeCanvasModelessWindow(opened.value, 'missing-id', 500, 400);
    expect(missingCanvas.ok).toBe(false);
    if (!missingCanvas.ok) expect(missingCanvas.error.code).toBe('NOT_FOUND');

    for (const [w, h] of [
      [0, 400],
      [-100, 400],
      [500, Number.NaN],
      [Number.POSITIVE_INFINITY, 400],
    ] as const) {
      const badCanvas = policy.resizeCanvasModelessWindow(opened.value, 'rs-guard', w, h);
      expect(badCanvas.ok).toBe(false);
      if (!badCanvas.ok) {
        expect(badCanvas.error.code).toBe('INVALID_INPUT');
        expect(badCanvas.error.field).toBe('size');
      }
      const badVp = policy.resizeModelessWindow(opened.value, 'rs-guard', w, h, DESKTOP_VIEWPORT);
      expect(badVp.ok).toBe(false);
      if (!badVp.ok) {
        expect(badVp.error.code).toBe('INVALID_INPUT');
        expect(badVp.error.field).toBe('size');
      }
    }

    const badVpRect = policy.resizeModelessWindow(opened.value, 'rs-guard', 500, 400, {
      width: 0,
      height: 800,
    });
    expect(badVpRect.ok).toBe(false);
    if (!badVpRect.ok) {
      expect(badVpRect.error.code).toBe('INVALID_INPUT');
      expect(badVpRect.error.field).toBe('viewport');
    }

    const missingVp = policy.resizeModelessWindow(
      opened.value,
      'missing-vp-id',
      500,
      400,
      DESKTOP_VIEWPORT,
    );
    expect(missingVp.ok).toBe(false);
    if (!missingVp.ok) expect(missingVp.error.code).toBe('NOT_FOUND');

    expect(opened.value).toEqual(snapshot);
  });

  // ===========================================================================
  // D-33 Rev.8: Independent 2-Menu Global Nav Docking & Dynamic Canvas Top Safe Offset
  // ===========================================================================
  it('D33-C29: Rev.8 default dock state and top safe constants default both menus to docked and return fresh immutable instances', () => {
    expect(DEFAULT_CANVAS_HUD_DOCK_STATE).toEqual({ toolbar: 'docked', filter: 'docked' });
    expect(CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX).toBe(104);
    expect(CANVAS_HUD_TOP_SAFE_ONE_FLOATING_PX).toBe(146);
    expect(CANVAS_HUD_TOP_SAFE_BOTH_FLOATING_PX).toBe(196);

    const first = policy.resolveInitialCanvasHudDockState();
    const second = policy.resolveInitialCanvasHudDockState();
    expect(first).toEqual({ toolbar: 'docked', filter: 'docked' });
    expect(second).toEqual({ toolbar: 'docked', filter: 'docked' });
    expect(first).not.toBe(second);
    expect(first).not.toBe(DEFAULT_CANVAS_HUD_DOCK_STATE);
  });

  it('D33-C30: setCanvasHudMenuDock updates only the specified menu independently without mutating input', () => {
    const initial: CanvasHudDockState = { toolbar: 'docked', filter: 'docked' };
    const snapshot = structuredClone(initial);

    const floatToolbar = policy.setCanvasHudMenuDock(initial, 'toolbar', 'floating');
    expect(floatToolbar.ok).toBe(true);
    if (!floatToolbar.ok) return;
    expect(floatToolbar.value).toEqual({ toolbar: 'floating', filter: 'docked' });
    expect(initial).toEqual(snapshot);

    const floatFilter = policy.setCanvasHudMenuDock(initial, 'filter', 'floating');
    expect(floatFilter.ok).toBe(true);
    if (!floatFilter.ok) return;
    expect(floatFilter.value).toEqual({ toolbar: 'docked', filter: 'floating' });

    const idempotent = policy.setCanvasHudMenuDock(floatToolbar.value, 'toolbar', 'floating');
    expect(idempotent.ok).toBe(true);
    if (!idempotent.ok) return;
    expect(idempotent.value).toEqual({ toolbar: 'floating', filter: 'docked' });
    expect(idempotent.value).not.toBe(floatToolbar.value);
  });

  it('D33-C31: toggleCanvasHudMenuDock independently cycles each of the 2 menus through all 4 dock states immutably', () => {
    const s0: CanvasHudDockState = { toolbar: 'docked', filter: 'docked' };
    const s0Snap = structuredClone(s0);

    const s1 = policy.toggleCanvasHudMenuDock(s0, 'toolbar');
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;
    expect(s1.value).toEqual({ toolbar: 'floating', filter: 'docked' });

    const s2 = policy.toggleCanvasHudMenuDock(s1.value, 'filter');
    expect(s2.ok).toBe(true);
    if (!s2.ok) return;
    expect(s2.value).toEqual({ toolbar: 'floating', filter: 'floating' });

    const s3 = policy.toggleCanvasHudMenuDock(s2.value, 'toolbar');
    expect(s3.ok).toBe(true);
    if (!s3.ok) return;
    expect(s3.value).toEqual({ toolbar: 'docked', filter: 'floating' });

    const s4 = policy.toggleCanvasHudMenuDock(s3.value, 'filter');
    expect(s4.ok).toBe(true);
    if (!s4.ok) return;
    expect(s4.value).toEqual({ toolbar: 'docked', filter: 'docked' });
    expect(s0).toEqual(s0Snap);
  });

  it('D33-C32: computeCanvasHudTopSafePx resolves exact safe top offset across all 4 dock state combinations', () => {
    const cases: readonly { readonly state: CanvasHudDockState; readonly expected: number }[] = [
      { state: { toolbar: 'docked', filter: 'docked' }, expected: 104 },
      { state: { toolbar: 'floating', filter: 'docked' }, expected: 146 },
      { state: { toolbar: 'docked', filter: 'floating' }, expected: 146 },
      { state: { toolbar: 'floating', filter: 'floating' }, expected: 196 },
    ];

    for (const c of cases) {
      const res = policy.computeCanvasHudTopSafePx(c.state);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value).toBe(c.expected);
      }
    }
  });

  it('D33-C33: openCanvasModelessWindow respects optional topSafePx across zoom levels, defaults to CANVAS_HUD_TOP_SAFE_PX, and preserves world bounds on dedupe reuse', () => {
    const dockedOpen = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'top-1', dedupeKey: 'top-key-1', title: '収納時窓' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0, scale: 1 },
      CANVAS_HUD_TOP_SAFE_BOTH_DOCKED_PX,
    );
    expect(dockedOpen.ok).toBe(true);
    if (!dockedOpen.ok) return;
    expect(dockedOpen.value[0].bounds.y).toBe(104);

    // At 0.5x zoom with panY = 20, topSafePx = 196 -> baseWorldY = (196 - 20) / 0.5 = 352
    const floatingZoomedOpen = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'top-2', dedupeKey: 'top-key-2', title: '展開ズーム窓' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 20, scale: 0.5 },
      CANVAS_HUD_TOP_SAFE_BOTH_FLOATING_PX,
    );
    expect(floatingZoomedOpen.ok).toBe(true);
    if (!floatingZoomedOpen.ok) return;
    expect(floatingZoomedOpen.value[0].bounds.y).toBe(352);

    // Omitting topSafePx falls back to CANVAS_HUD_TOP_SAFE_PX (164)
    const defaultOpen = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'top-3', dedupeKey: 'top-key-3', title: '既定窓' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0, scale: 1 },
    );
    expect(defaultOpen.ok).toBe(true);
    if (!defaultOpen.ok) return;
    expect(defaultOpen.value[0].bounds.y).toBe(CANVAS_HUD_TOP_SAFE_PX);

    // Reopening existing dedupeKey with valid topSafePx preserves its existing world y
    const reused = policy.openCanvasModelessWindow(
      dockedOpen.value,
      makeWindowRequest({ id: 'top-1-ignored', dedupeKey: 'top-key-1', title: '更新後' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0, scale: 1 },
      CANVAS_HUD_TOP_SAFE_BOTH_FLOATING_PX,
    );
    expect(reused.ok).toBe(true);
    if (!reused.ok) return;
    expect(reused.value[0].bounds.y).toBe(104);
    expect(reused.value[0].title).toBe('更新後');
  });

  it('D33-F19: setCanvasHudMenuDock rejects malformed dockState, invalid menuId, and invalid mode with INVALID_INPUT', () => {
    const badStates: readonly unknown[] = [
      null,
      undefined,
      'docked',
      [],
      { toolbar: 'hidden', filter: 'docked' },
      { toolbar: 'docked' },
    ];
    for (const badState of badStates) {
      const res = policy.setCanvasHudMenuDock(
        badState as CanvasHudDockState,
        'toolbar',
        'floating',
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('dockState');
      }
    }

    for (const badMenuId of ['', 'search', 'global'] as const) {
      const res = policy.setCanvasHudMenuDock(
        DEFAULT_CANVAS_HUD_DOCK_STATE,
        badMenuId as CanvasFloatingMenuId,
        'floating',
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('menuId');
      }
    }

    for (const badMode of ['', 'hidden', 'collapsed'] as const) {
      const res = policy.setCanvasHudMenuDock(
        DEFAULT_CANVAS_HUD_DOCK_STATE,
        'filter',
        badMode as CanvasMenuDockMode,
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('mode');
      }
    }
  });

  it('D33-F20: toggleCanvasHudMenuDock and computeCanvasHudTopSafePx reject invalid dockState and menuId', () => {
    const badStates: readonly unknown[] = [
      null,
      undefined,
      42,
      [],
      { toolbar: 'docked', filter: 'invalid' },
    ];
    for (const badState of badStates) {
      const toggleRes = policy.toggleCanvasHudMenuDock(badState as CanvasHudDockState, 'toolbar');
      expect(toggleRes.ok).toBe(false);
      if (!toggleRes.ok) {
        expect(toggleRes.error.code).toBe('INVALID_INPUT');
        expect(toggleRes.error.field).toBe('dockState');
      }

      const safeRes = policy.computeCanvasHudTopSafePx(badState as CanvasHudDockState);
      expect(safeRes.ok).toBe(false);
      if (!safeRes.ok) {
        expect(safeRes.error.code).toBe('INVALID_INPUT');
        expect(safeRes.error.field).toBe('dockState');
      }
    }

    for (const badMenuId of ['', 'unknown'] as const) {
      const toggleRes = policy.toggleCanvasHudMenuDock(
        DEFAULT_CANVAS_HUD_DOCK_STATE,
        badMenuId as CanvasFloatingMenuId,
      );
      expect(toggleRes.ok).toBe(false);
      if (!toggleRes.ok) {
        expect(toggleRes.error.code).toBe('INVALID_INPUT');
        expect(toggleRes.error.field).toBe('menuId');
      }
    }
  });

  it('D33-F21: openCanvasModelessWindow rejects invalid topSafePx on both fresh open and existing dedupeKey reuse', () => {
    const existing = policy.openCanvasModelessWindow(
      [],
      makeWindowRequest({ id: 'exist-top', dedupeKey: 'exist-top-key' }),
      DESKTOP_VIEWPORT,
      { panX: 0, panY: 0, scale: 1 },
    );
    expect(existing.ok).toBe(true);
    if (!existing.ok) return;

    const badTopSafeValues: readonly unknown[] = [
      0,
      -10,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '104',
    ];

    for (const badTopSafe of badTopSafeValues) {
      const freshRes = policy.openCanvasModelessWindow(
        [],
        makeWindowRequest({ id: 'fresh-top', dedupeKey: 'fresh-top-key' }),
        DESKTOP_VIEWPORT,
        { panX: 0, panY: 0, scale: 1 },
        badTopSafe as number,
      );
      expect(freshRes.ok).toBe(false);
      if (!freshRes.ok) {
        expect(freshRes.error.code).toBe('INVALID_INPUT');
        expect(freshRes.error.field).toBe('topSafePx');
      }

      const reuseRes = policy.openCanvasModelessWindow(
        existing.value,
        makeWindowRequest({ id: 'reuse-ignored', dedupeKey: 'exist-top-key' }),
        DESKTOP_VIEWPORT,
        { panX: 0, panY: 0, scale: 1 },
        badTopSafe as number,
      );
      expect(reuseRes.ok).toBe(false);
      if (!reuseRes.ok) {
        expect(reuseRes.error.code).toBe('INVALID_INPUT');
        expect(reuseRes.error.field).toBe('topSafePx');
      }
    }
  });
});

describe('D-33 Rev.9 (v1.3 REQ-097) — evaluateActionPreconditions', () => {
  it('v1.3 D33-C22: evaluates AI precondition guards (ai-consultant, byo-ai-ocr, canvas-ai-diff, law-ai-insight)', () => {
    const okConsult = policy.evaluateActionPreconditions({
      action: 'ai-consultant',
      isVaultUnlocked: true,
      hasActiveCase: true,
      hasRegisteredLlmProfile: true,
    });
    expect(okConsult.ok && okConsult.value.allowed).toBe(true);

    const noLlmConsult = policy.evaluateActionPreconditions({
      action: 'ai-consultant',
      isVaultUnlocked: true,
      hasActiveCase: true,
      hasRegisteredLlmProfile: false,
    });
    expect(noLlmConsult.ok && !noLlmConsult.value.allowed).toBe(true);
    if (noLlmConsult.ok && !noLlmConsult.value.allowed) {
      expect(noLlmConsult.value.remediation?.targetTab).toBe('settings');
      expect(noLlmConsult.value.remediation?.targetSubTab).toBe('ai-pseudo');
    }

    const lockedConsult = policy.evaluateActionPreconditions({
      action: 'ai-consultant',
      isVaultUnlocked: false,
      hasActiveCase: false,
      hasRegisteredLlmProfile: false,
    });
    expect(lockedConsult.ok && !lockedConsult.value.allowed).toBe(true);

    const noCaseConsult = policy.evaluateActionPreconditions({
      action: 'ai-consultant',
      isVaultUnlocked: true,
      hasActiveCase: false,
      hasRegisteredLlmProfile: true,
    });
    expect(noCaseConsult.ok && !noCaseConsult.value.allowed).toBe(true);

    // byo-ai-ocr
    expect(
      policy.evaluateActionPreconditions({
        action: 'byo-ai-ocr',
        hasRegisteredLlmProfile: true,
        sourceKind: 'text-only',
        draftTextLength: 10,
        isImageOrPdfEvidence: false,
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'byo-ai-ocr',
        hasRegisteredLlmProfile: true,
        sourceKind: 'image-only',
        draftTextLength: 0,
        isImageOrPdfEvidence: true,
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'byo-ai-ocr',
        hasRegisteredLlmProfile: true,
        sourceKind: 'image-and-text',
        draftTextLength: 5,
        isImageOrPdfEvidence: true,
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'byo-ai-ocr',
        hasRegisteredLlmProfile: false,
        sourceKind: 'text-only',
        draftTextLength: 10,
        isImageOrPdfEvidence: false,
      }),
    ).toMatchObject({
      ok: true,
      value: { allowed: false, remediation: { targetTab: 'settings', targetSubTab: 'ai-pseudo' } },
    });
    expect(
      policy.evaluateActionPreconditions({
        action: 'byo-ai-ocr',
        hasRegisteredLlmProfile: true,
        sourceKind: 'image-only',
        draftTextLength: 10,
        isImageOrPdfEvidence: false,
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'byo-ai-ocr',
        hasRegisteredLlmProfile: true,
        sourceKind: 'text-only',
        draftTextLength: 0,
        isImageOrPdfEvidence: true,
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });

    // canvas-ai-diff
    expect(
      policy.evaluateActionPreconditions({
        action: 'canvas-ai-diff',
        hasRegisteredLlmProfile: true,
        hasDocumentSelected: true,
        instructionLength: 12,
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'canvas-ai-diff',
        hasRegisteredLlmProfile: true,
        hasDocumentSelected: false,
        instructionLength: 12,
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'canvas-ai-diff',
        hasRegisteredLlmProfile: false,
        hasDocumentSelected: true,
        instructionLength: 12,
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'canvas-ai-diff',
        hasRegisteredLlmProfile: true,
        hasDocumentSelected: true,
        instructionLength: 0,
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });

    // law-ai-insight
    const lawLive = policy.evaluateActionPreconditions({
      action: 'law-ai-insight',
      hasRegisteredLlmProfile: true,
      usesLocalRuleFallback: true,
      sourceTextLength: 20,
    });
    expect(lawLive.ok && lawLive.value.allowed && lawLive.value.notice === undefined).toBe(true);

    const lawFallback = policy.evaluateActionPreconditions({
      action: 'law-ai-insight',
      hasRegisteredLlmProfile: false,
      usesLocalRuleFallback: true,
      sourceTextLength: 20,
    });
    expect(lawFallback.ok && lawFallback.value.allowed).toBe(true);
    if (lawFallback.ok && lawFallback.value.allowed) {
      expect(lawFallback.value.notice?.trim().length).toBeGreaterThan(0);
      expect(lawFallback.value.remediation?.targetTab).toBe('settings');
    }

    const lawNoLlmNoFallback = policy.evaluateActionPreconditions({
      action: 'law-ai-insight',
      hasRegisteredLlmProfile: false,
      usesLocalRuleFallback: false,
      sourceTextLength: 20,
    });
    expect(lawNoLlmNoFallback.ok && !lawNoLlmNoFallback.value.allowed).toBe(true);

    const lawEmptyText = policy.evaluateActionPreconditions({
      action: 'law-ai-insight',
      hasRegisteredLlmProfile: true,
      usesLocalRuleFallback: true,
      sourceTextLength: 0,
    });
    expect(lawEmptyText.ok && !lawEmptyText.value.allowed).toBe(true);
  });

  it('v1.3 D33-C23: evaluates submission, share, cloud, and node-connect precondition guards', () => {
    // scoped-share-create
    expect(
      policy.evaluateActionPreconditions({
        action: 'scoped-share-create',
        deliveryMode: 'firestore-link',
        operationMode: 'mode-c1-byo-firebase',
        isFirebaseAuthenticated: true,
        attachmentSelectionKind: 'all',
        selectedAttachmentCount: 1,
        totalAttachmentBytes: 1000,
        maxAttachmentBytes: 350000,
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });

    const blockedModeA = policy.evaluateActionPreconditions({
      action: 'scoped-share-create',
      deliveryMode: 'firestore-link',
      operationMode: 'mode-a-local',
      isFirebaseAuthenticated: false,
      attachmentSelectionKind: 'none',
      selectedAttachmentCount: 0,
      totalAttachmentBytes: 0,
      maxAttachmentBytes: 350000,
    });
    expect(blockedModeA.ok && !blockedModeA.value.allowed).toBe(true);
    if (blockedModeA.ok && !blockedModeA.value.allowed) {
      expect(blockedModeA.value.blockedOptionIds).toContain('firestore-link');
    }

    const unauthC2 = policy.evaluateActionPreconditions({
      action: 'scoped-share-create',
      deliveryMode: 'firestore-link',
      operationMode: 'mode-c2-owner-firebase',
      isFirebaseAuthenticated: false,
      attachmentSelectionKind: 'none',
      selectedAttachmentCount: 0,
      totalAttachmentBytes: 0,
      maxAttachmentBytes: 350000,
    });
    expect(unauthC2.ok && !unauthC2.value.allowed).toBe(true);
    if (unauthC2.ok && !unauthC2.value.allowed) {
      expect(unauthC2.value.remediation?.targetTab).toBe('settings');
      expect(unauthC2.value.remediation?.targetSubTab).toBe('sync');
    }

    expect(
      policy.evaluateActionPreconditions({
        action: 'scoped-share-create',
        deliveryMode: 'offline-html',
        operationMode: 'mode-a-local',
        isFirebaseAuthenticated: false,
        attachmentSelectionKind: 'selected',
        selectedAttachmentCount: 1,
        totalAttachmentBytes: 100,
        maxAttachmentBytes: 350000,
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });

    expect(
      policy.evaluateActionPreconditions({
        action: 'scoped-share-create',
        deliveryMode: 'offline-html',
        operationMode: 'mode-a-local',
        isFirebaseAuthenticated: false,
        attachmentSelectionKind: 'selected',
        selectedAttachmentCount: 0,
        totalAttachmentBytes: 0,
        maxAttachmentBytes: 350000,
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });

    // mints-zip-export
    expect(
      policy.evaluateActionPreconditions({
        action: 'mints-zip-export',
        passwordProtectedEvidenceIds: [],
        targetEvidenceCount: 2,
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });

    const mintsPw = policy.evaluateActionPreconditions({
      action: 'mints-zip-export',
      passwordProtectedEvidenceIds: ['E-001', 'E-004'],
      targetEvidenceCount: 3,
    });
    expect(mintsPw.ok && !mintsPw.value.allowed).toBe(true);
    if (mintsPw.ok && !mintsPw.value.allowed) {
      expect(mintsPw.value.reason).toContain('E-001');
      expect(mintsPw.value.reason).toContain('E-004');
    }

    expect(
      policy.evaluateActionPreconditions({
        action: 'mints-zip-export',
        passwordProtectedEvidenceIds: [],
        targetEvidenceCount: 0,
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });

    // r2-backup-upload
    expect(
      policy.evaluateActionPreconditions({
        action: 'r2-backup-upload',
        endpoint: 'https://example.r2.cloudflarestorage.com',
        bucket: 'vault',
        accessKeyId: 'AKIA123',
        secretAccessKey: 'secret',
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });

    const r2Missing = policy.evaluateActionPreconditions({
      action: 'r2-backup-upload',
      endpoint: 'https://example.r2.cloudflarestorage.com',
      bucket: '   ',
      accessKeyId: '',
      secretAccessKey: 'secret',
    });
    expect(r2Missing.ok && !r2Missing.value.allowed).toBe(true);
    if (r2Missing.ok && !r2Missing.value.allowed) {
      expect(r2Missing.value.missingFields).toEqual(['bucket', 'accessKeyId']);
    }

    // cloud-migration
    expect(
      policy.evaluateActionPreconditions({
        action: 'cloud-migration',
        connectedProviders: ['gdrive', 'dropbox'],
        sourceProvider: 'gdrive',
        targetProvider: 'dropbox',
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'cloud-migration',
        connectedProviders: ['gdrive'],
        sourceProvider: 'gdrive',
        targetProvider: 'dropbox',
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'cloud-migration',
        connectedProviders: ['gdrive', 'dropbox'],
        sourceProvider: 'gdrive',
        targetProvider: 'gdrive',
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });

    // orphan-blob-dry-run
    expect(
      policy.evaluateActionPreconditions({
        action: 'orphan-blob-dry-run',
        connectedProviders: ['r2'],
        targetProvider: 'r2',
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'orphan-blob-dry-run',
        connectedProviders: [],
        targetProvider: 'r2',
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });

    // node-connect-form
    expect(
      policy.evaluateActionPreconditions({
        action: 'node-connect-form',
        availableNodeCount: 2,
        fromNodeId: 'n1',
        toNodeId: 'n2',
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'node-connect-form',
        availableNodeCount: 1,
        fromNodeId: 'n1',
        toNodeId: '',
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });
    expect(
      policy.evaluateActionPreconditions({
        action: 'node-connect-form',
        availableNodeCount: 2,
        fromNodeId: 'n1',
        toNodeId: 'n1',
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });
  });

  it('v1.3 D33-F11: rejects malformed precondition inputs with INVALID_INPUT and ignores blank passwordProtectedEvidenceIds entries', () => {
    const badInputs: readonly unknown[] = [
      null,
      'invalid',
      { action: 'unknown-action' },
      {
        action: 'byo-ai-ocr',
        hasRegisteredLlmProfile: true,
        sourceKind: 'text-only',
        draftTextLength: -1,
        isImageOrPdfEvidence: false,
      },
      {
        action: 'canvas-ai-diff',
        hasRegisteredLlmProfile: true,
        hasDocumentSelected: true,
        instructionLength: 1.5,
      },
      {
        action: 'scoped-share-create',
        deliveryMode: 'email',
        operationMode: 'mode-a-local',
        isFirebaseAuthenticated: false,
        attachmentSelectionKind: 'all',
        selectedAttachmentCount: 0,
        totalAttachmentBytes: 0,
        maxAttachmentBytes: 100,
      },
      {
        action: 'scoped-share-create',
        deliveryMode: 'offline-html',
        operationMode: 'mode-a-local',
        isFirebaseAuthenticated: false,
        attachmentSelectionKind: 'all',
        selectedAttachmentCount: 0,
        totalAttachmentBytes: -10,
        maxAttachmentBytes: 100,
      },
      {
        action: 'scoped-share-create',
        deliveryMode: 'offline-html',
        operationMode: 'mode-a-local',
        isFirebaseAuthenticated: false,
        attachmentSelectionKind: 'all',
        selectedAttachmentCount: 0,
        totalAttachmentBytes: 0,
        maxAttachmentBytes: 0,
      },
      {
        action: 'mints-zip-export',
        passwordProtectedEvidenceIds: ['E-001', 123],
        targetEvidenceCount: Number.NaN,
      },
      {
        action: 'node-connect-form',
        availableNodeCount: -1,
        fromNodeId: 'a',
        toNodeId: 'b',
      },
    ];

    for (const bad of badInputs) {
      const res = policy.evaluateActionPreconditions(bad as ActionPreconditionInput);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }

    const blankOnlyIds = policy.evaluateActionPreconditions({
      action: 'mints-zip-export',
      passwordProtectedEvidenceIds: ['   ', ''],
      targetEvidenceCount: 1,
    });
    expect(blankOnlyIds).toMatchObject({ ok: true, value: { allowed: true } });
  });

  it('v1.3 D33-F12: enforces exact byte cap boundary, ignores bytes when selection is none, and deduplicates connectedProviders', () => {
    expect(
      policy.evaluateActionPreconditions({
        action: 'scoped-share-create',
        deliveryMode: 'offline-html',
        operationMode: 'mode-a-local',
        isFirebaseAuthenticated: false,
        attachmentSelectionKind: 'all',
        selectedAttachmentCount: 1,
        totalAttachmentBytes: 350_000,
        maxAttachmentBytes: 350_000,
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });

    expect(
      policy.evaluateActionPreconditions({
        action: 'scoped-share-create',
        deliveryMode: 'offline-html',
        operationMode: 'mode-a-local',
        isFirebaseAuthenticated: false,
        attachmentSelectionKind: 'all',
        selectedAttachmentCount: 1,
        totalAttachmentBytes: 350_001,
        maxAttachmentBytes: 350_000,
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });

    expect(
      policy.evaluateActionPreconditions({
        action: 'scoped-share-create',
        deliveryMode: 'offline-html',
        operationMode: 'mode-a-local',
        isFirebaseAuthenticated: false,
        attachmentSelectionKind: 'none',
        selectedAttachmentCount: 0,
        totalAttachmentBytes: 999_999,
        maxAttachmentBytes: 350_000,
      }),
    ).toMatchObject({ ok: true, value: { allowed: true } });

    expect(
      policy.evaluateActionPreconditions({
        action: 'cloud-migration',
        connectedProviders: ['gdrive', 'gdrive'],
        sourceProvider: 'gdrive',
        targetProvider: 'dropbox',
      }),
    ).toMatchObject({ ok: true, value: { allowed: false } });
  });
});

describe('D-33 WorkspaceFlowAndWindowPolicy (v1.5→v1.6 Rev.12 — REQ-104..107, 115, 118..120, 122, 128)', () => {
  it('[Confirmation] D33-C25 (v1.6同期): listUnifiedSidebarItems returns exact 22 items across 4 scopes without 内部ID/本体 copy, with strict layout & Z-Index constants', async () => {
    const { UNIFIED_SHELL_LAYOUT } = await import('../workspaceFlowAndWindowPolicy.contract');
    expect(UNIFIED_SHELL_LAYOUT).toEqual({
      headerHeightPx: 52,
      sidebarExpandedWidthPx: 256,
      sidebarCollapsedWidthPx: 56,
      sheetTabBarHeightPx: 44,
      messageDockMaxHeightPx: 108,
      canvasStageTopSafePx: 16,
      mobileBottomBarHeightPx: 64,
      mobileStickyMaxViewportRatio: 0.15,
      minTouchTargetPx: 44,
    });

    expect(WORKSPACE_LAYER_Z_INDEX.canvasInlineHud).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.viewportWindows,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.canvasInlineHud).toBe(
      WORKSPACE_LAYER_Z_INDEX.floatingHudSecondary,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.commandPopover).toBe(WORKSPACE_LAYER_Z_INDEX.floatingPopover);
    expect(WORKSPACE_LAYER_Z_INDEX.viewportWindows).toBeLessThan(WORKSPACE_LAYER_Z_INDEX.sidebar);
    expect(WORKSPACE_LAYER_Z_INDEX.globalNav).toBeLessThan(WORKSPACE_LAYER_Z_INDEX.mobileDrawer);
    expect(WORKSPACE_LAYER_Z_INDEX.mobileDrawer).toBe(WORKSPACE_LAYER_Z_INDEX.headerPopover);
    expect(WORKSPACE_LAYER_Z_INDEX.headerPopover).toBe(WORKSPACE_LAYER_Z_INDEX.globalNavPopover);
    expect(WORKSPACE_LAYER_Z_INDEX.headerPopover).toBeLessThan(WORKSPACE_LAYER_Z_INDEX.modal);

    const items = policy.listUnifiedSidebarItems();
    expect(items).toHaveLength(22);
    expect(new Set(items.map((i) => i.viewId)).size).toBe(22);

    expect(items.filter((i) => i.scope === 'workspace').map((i) => i.viewId)).toEqual([
      'graph',
      'evidence',
      'timeline',
      'payments',
      'law-ai',
      'output',
      'workspace-settings',
      'workspace-trash',
    ]);
    expect(items.filter((i) => i.scope === 'cross-scope').map((i) => i.viewId)).toEqual([
      'cross-pseudonyms',
      'cross-actors',
      'cross-laws',
      'cross-assets',
      'cross-templates',
    ]);
    expect(items.filter((i) => i.scope === 'global').map((i) => i.viewId)).toEqual([
      'global-ai',
      'global-sync',
      'global-vault',
    ]);
    expect(items.filter((i) => i.scope === 'guide').map((i) => i.viewId)).toEqual([
      'help-guide',
      'help-security',
      'help-modes',
      'help-faq',
      'overview',
      'guest-share',
    ]);

    const forbiddenPattern = /REQ-\d+|\b[DOBA]-\d{2}\b|Phase\s*\d|\bSSOT\b|Rev\.\d+|本体/;
    for (const item of items) {
      expect(item.label.trim().length).toBeGreaterThan(0);
      expect(item.shortLabel.trim().length).toBeGreaterThan(0);
      expect(item.description.trim().length).toBeGreaterThan(0);
      expect(item.label).not.toMatch(forbiddenPattern);
      expect(item.description).not.toMatch(forbiddenPattern);
      if (item.scope === 'workspace' || item.scope === 'cross-scope' || item.scope === 'global') {
        expect(item.requiresUnlockedVault).toBe(true);
        expect(item.urlPath).toBe('/app');
      } else {
        expect(item.requiresUnlockedVault).toBe(false);
      }
    }

    const byId = new Map(items.map((i) => [i.viewId, i]));
    expect(byId.get('overview')?.urlPath).toBe('/');
    expect(byId.get('help-guide')?.urlPath).toBe('/help');
    expect(byId.get('help-security')?.urlPath).toBe('/help');
    expect(byId.get('help-modes')?.urlPath).toBe('/help');
    expect(byId.get('help-faq')?.urlPath).toBe('/help');
    expect(byId.get('guest-share')?.urlPath).toBe('/app');
  });

  it.each([
    ['graph', undefined, 'graph'],
    ['payments', undefined, 'payments'],
    ['output', undefined, 'output'],
    ['settings', 'sync', 'global-sync'],
    ['settings', 'global-master', 'cross-actors'],
    ['settings', 'ai-pseudo', 'global-ai'],
    ['settings', 'security-trash', 'global-vault'],
    ['settings', 'workspace-settings', 'workspace-settings'],
    ['settings', 'workspace-trash', 'workspace-trash'],
    ['settings', undefined, 'global-sync'],
    ['settings', null, 'global-sync'],
    ['settings', 'unknown-subtab', 'global-sync'],
  ] as const)(
    '[Confirmation] D33-C26 (v1.6同期): resolveUnifiedViewFromLegacyTarget(%s, %s) -> %s',
    (tab, subTab, expected) => {
      const res = policy.resolveUnifiedViewFromLegacyTarget(tab, subTab);
      expect(res).toEqual({ ok: true, value: expected });
    },
  );

  it('[Confirmation] D33-C27 (v1.6同期): buildUnifiedBreadcrumb renders all 4 scopes, trimmed case title, optional subViewLabel, and single current tail', () => {
    const unlockedWorkspace = policy.buildUnifiedBreadcrumb({
      viewId: 'output',
      activeCaseTitle: '  敷金返還請求  ',
      isVaultUnlocked: true,
      subViewLabel: '  e内容証明  ',
    });
    expect(unlockedWorkspace.ok).toBe(true);
    if (unlockedWorkspace.ok) {
      expect(unlockedWorkspace.value.segments).toEqual([
        { label: '敷金返還請求', targetViewId: 'graph', isCurrent: false },
        { label: '提出・催告・共有', targetViewId: 'output', isCurrent: false },
        { label: 'e内容証明', isCurrent: true },
      ]);
      expect(unlockedWorkspace.value.fullText).toBe('敷金返還請求 / 提出・催告・共有 / e内容証明');
    }

    const crossScopeView = policy.buildUnifiedBreadcrumb({
      viewId: 'cross-pseudonyms',
      isVaultUnlocked: true,
    });
    expect(crossScopeView.ok).toBe(true);
    if (crossScopeView.ok) {
      expect(crossScopeView.value.segments[0]).toMatchObject({
        label: '共通 ⇄ 事案（横断管理）',
        targetViewId: 'cross-pseudonyms',
        isCurrent: false,
      });
      expect(crossScopeView.value.segments[1]?.isCurrent).toBe(true);
    }

    const globalView = policy.buildUnifiedBreadcrumb({
      viewId: 'global-ai',
      isVaultUnlocked: true,
    });
    expect(globalView.ok).toBe(true);
    if (globalView.ok) {
      expect(globalView.value.segments[0]?.label).toBe('全体設定・金庫');
      expect(globalView.value.segments[1]?.isCurrent).toBe(true);
    }

    const guideView = policy.buildUnifiedBreadcrumb({
      viewId: 'help-guide',
      isVaultUnlocked: false,
    });
    expect(guideView.ok).toBe(true);
    if (guideView.ok) {
      expect(guideView.value.segments[0]?.label).toBe('操作ガイド・概要');
      expect(guideView.value.segments[1]?.isCurrent).toBe(true);
    }
  });

  it('[Confirmation] D33-C28 (v1.6同期): resolveUnifiedShellInitialView preserves entry redirects and accepts only vault-requiring lastUnlockedViewId', () => {
    expect(
      policy.resolveUnifiedShellInitialView({
        requestedPage: 'help',
        hasExistingVault: true,
        isUnlocked: true,
        lastUnlockedViewId: 'payments',
      }),
    ).toEqual({
      ok: true,
      value: {
        activeViewId: 'help-guide',
        activeUrlPath: '/help',
        redirected: false,
        gateMode: null,
      },
    });

    expect(
      policy.resolveUnifiedShellInitialView({
        requestedPage: 'landing',
        hasExistingVault: true,
        isUnlocked: true,
        lastUnlockedViewId: 'cross-pseudonyms',
      }),
    ).toEqual({
      ok: true,
      value: {
        activeViewId: 'cross-pseudonyms',
        activeUrlPath: '/app',
        redirected: true,
        gateMode: 'workspace',
      },
    });

    expect(
      policy.resolveUnifiedShellInitialView({
        requestedPage: 'landing',
        hasExistingVault: true,
        isUnlocked: false,
      }),
    ).toEqual({
      ok: true,
      value: {
        activeViewId: 'graph',
        activeUrlPath: '/app',
        redirected: true,
        gateMode: 'unlock-only',
      },
    });

    expect(
      policy.resolveUnifiedShellInitialView({
        requestedPage: 'landing',
        hasExistingVault: true,
        isUnlocked: true,
        explicitStayOnLanding: true,
      }),
    ).toEqual({
      ok: true,
      value: { activeViewId: 'overview', activeUrlPath: '/', redirected: false, gateMode: null },
    });

    expect(
      policy.resolveUnifiedShellInitialView({
        requestedPage: 'app',
        hasExistingVault: true,
        isUnlocked: true,
        lastUnlockedViewId: 'overview',
      }),
    ).toEqual({
      ok: true,
      value: {
        activeViewId: 'graph',
        activeUrlPath: '/app',
        redirected: false,
        gateMode: 'workspace',
      },
    });

    expect(
      policy.resolveUnifiedShellInitialView({
        requestedPage: 'app',
        hasExistingVault: false,
        isUnlocked: false,
      }),
    ).toEqual({
      ok: true,
      value: {
        activeViewId: 'graph',
        activeUrlPath: '/app',
        redirected: false,
        gateMode: 'create-only',
      },
    });
  });

  it('[Confirmation] D33-C29: resolveShellPresentationMode isolates pre-vault TOP/Help/Gate/GuestShare without workspace sidebar or header', () => {
    expect(
      policy.resolveShellPresentationMode({
        requestedPage: 'landing',
        hasExistingVault: false,
        isUnlocked: false,
      }),
    ).toEqual({
      ok: true,
      value: {
        presentation: 'standalone-landing',
        showWorkspaceSidebar: false,
        showWorkspaceHeader: false,
        defaultViewId: 'overview',
        gateMode: null,
      },
    });

    expect(
      policy.resolveShellPresentationMode({
        requestedPage: 'help',
        hasExistingVault: false,
        isUnlocked: false,
      }),
    ).toEqual({
      ok: true,
      value: {
        presentation: 'standalone-help',
        showWorkspaceSidebar: false,
        showWorkspaceHeader: false,
        defaultViewId: 'help-guide',
        gateMode: null,
      },
    });

    expect(
      policy.resolveShellPresentationMode({
        requestedPage: 'app',
        hasExistingVault: false,
        isUnlocked: false,
      }),
    ).toEqual({
      ok: true,
      value: {
        presentation: 'standalone-vault-gate',
        showWorkspaceSidebar: false,
        showWorkspaceHeader: false,
        defaultViewId: 'graph',
        gateMode: 'create-only',
      },
    });

    expect(
      policy.resolveShellPresentationMode({
        requestedPage: 'landing',
        hasExistingVault: true,
        isUnlocked: false,
      }),
    ).toEqual({
      ok: true,
      value: {
        presentation: 'standalone-vault-gate',
        showWorkspaceSidebar: false,
        showWorkspaceHeader: false,
        defaultViewId: 'graph',
        gateMode: 'unlock-only',
      },
    });

    expect(
      policy.resolveShellPresentationMode({
        requestedPage: 'app',
        hasExistingVault: false,
        isUnlocked: false,
        requestedGuestShare: true,
      }),
    ).toEqual({
      ok: true,
      value: {
        presentation: 'standalone-guest-share',
        showWorkspaceSidebar: false,
        showWorkspaceHeader: false,
        defaultViewId: 'guest-share',
        gateMode: null,
      },
    });

    expect(
      policy.resolveShellPresentationMode({
        requestedPage: 'app',
        hasExistingVault: true,
        isUnlocked: true,
      }),
    ).toEqual({
      ok: true,
      value: {
        presentation: 'unified-workspace-shell',
        showWorkspaceSidebar: true,
        showWorkspaceHeader: true,
        defaultViewId: 'graph',
        gateMode: 'workspace',
      },
    });
  });

  it('[Confirmation] D33-C30 / D33-C31 / D33-C32 (v1.7): listGlobalHeaderLeftMenus returns exact 6 ordered explanatory menus (auto-lock right after reauth, 0 immediate actions) and listMobileBottomTabs returns 5 tabs with >=44px touch targets', () => {
    const leftMenus = policy.listGlobalHeaderLeftMenus();
    expect(leftMenus.map((m) => [m.order, m.id, m.iconOnly])).toEqual([
      [1, 'lock', true],
      [2, 'name-display', true],
      [3, 'reauth', true],
      [4, 'auto-lock', true],
      [5, 'workspace', false],
      [6, 'current-menu', false],
    ]);
    const forbiddenPattern = /REQ-\d+|\b[DOBA]-\d{2}\b|Phase\s*\d|\bSSOT\b|Rev\.\d+|本体/;
    for (const menu of leftMenus) {
      expect(menu.triggersImmediateAction).toBe(false);
      expect(menu.opensExplanatoryMenu).toBe(true);
      expect(menu.title.trim().length).toBeGreaterThan(0);
      expect(menu.description.trim().length).toBeGreaterThan(0);
      expect(`${menu.ariaLabel}\n${menu.title}\n${menu.description}`).not.toMatch(forbiddenPattern);
    }

    const mobileTabs = policy.listMobileBottomTabs();
    expect(mobileTabs).toHaveLength(5);
    expect(mobileTabs.filter((t) => t.isQuickAddAction)).toHaveLength(1);
    expect(mobileTabs.every((t) => t.minTouchTargetPx >= 44)).toBe(true);
  });

  it('[Confirmation] D33-C32 (v2.5 Rev.18 同期): 9-tier strict 3-layer spatial z-index keeps middle-layer panels below foreground 3 elements and resolveOverviewPresentationMode separates standalone LP vs embedded guide', () => {
    expect(Object.keys(WORKSPACE_LAYER_Z_INDEX)).toHaveLength(25);
    expect(WORKSPACE_LAYER_Z_INDEX.modelessWindow).toBeLessThan(WORKSPACE_LAYER_Z_INDEX.sidebar);
    expect(WORKSPACE_LAYER_Z_INDEX.sidebar).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock).toBeLessThan(
      WORKSPACE_LAYER_Z_INDEX.globalNav,
    );
    expect(WORKSPACE_LAYER_Z_INDEX.globalNav).toBeLessThan(WORKSPACE_LAYER_Z_INDEX.headerPopover);
    expect(WORKSPACE_LAYER_Z_INDEX.headerPopover).toBe(WORKSPACE_LAYER_Z_INDEX.globalNavPopover);
    expect(WORKSPACE_LAYER_Z_INDEX.headerPopover).toBeLessThan(WORKSPACE_LAYER_Z_INDEX.modal);

    const standalone = policy.resolveOverviewPresentationMode(false);
    expect(standalone).toEqual({
      ok: true,
      value: {
        mode: 'standalone-landing-page',
        showMarketingHero: true,
        showPrimaryLandingCta: true,
        showStandaloneFooter: true,
        useCompactDocumentContainer: false,
        maxWidthClass: 'max-w-6xl',
      },
    });

    const embedded = policy.resolveOverviewPresentationMode(true);
    expect(embedded).toEqual({
      ok: true,
      value: {
        mode: 'embedded-guide-document',
        showMarketingHero: false,
        showPrimaryLandingCta: false,
        showStandaloneFooter: false,
        useCompactDocumentContainer: true,
        maxWidthClass: 'max-w-5xl',
      },
    });
  });

  it('[Falsification #1/#3] D33-F15 (v1.7 REQ-130): resolveOverviewPresentationMode rejects non-boolean inputs with INVALID_INPUT', () => {
    for (const invalid of [undefined, null, 'true', 1, {}] as const) {
      const res = policy.resolveOverviewPresentationMode(invalid as unknown as boolean);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('INVALID_INPUT');
        expect(res.error.field).toBe('embeddedInUnifiedShell');
      }
    }
  });

  it('[Falsification #1/#3/#5] D33-F13 / D33-F14b: rejects invalid inputs for unified shell helpers & resolveShellPresentationMode and defends immutability', () => {
    const itemsA = policy.listUnifiedSidebarItems();
    const mutable = itemsA as unknown as Array<Record<string, unknown>>;
    mutable.push({ viewId: 'injected' });
    expect(policy.listUnifiedSidebarItems()).toHaveLength(22);

    const badLegacyTab = policy.resolveUnifiedViewFromLegacyTarget('unknown' as never);
    expect(badLegacyTab.ok).toBe(false);
    if (!badLegacyTab.ok) {
      expect(badLegacyTab.error.code).toBe('INVALID_INPUT');
      expect(badLegacyTab.error.field).toBe('targetTab');
    }

    const badLegacySub = policy.resolveUnifiedViewFromLegacyTarget('settings', 123 as never);
    expect(badLegacySub.ok).toBe(false);
    if (!badLegacySub.ok) {
      expect(badLegacySub.error.code).toBe('INVALID_INPUT');
      expect(badLegacySub.error.field).toBe('targetSubTab');
    }

    const badBreadcrumbs: readonly unknown[] = [
      null,
      { viewId: 'invalid-view', isVaultUnlocked: true },
      { viewId: 'graph', isVaultUnlocked: 'yes' },
      { viewId: 'graph', isVaultUnlocked: true, activeCaseTitle: 42 },
      { viewId: 'graph', isVaultUnlocked: true, subViewLabel: 42 },
    ];
    for (const bad of badBreadcrumbs) {
      const res = policy.buildUnifiedBreadcrumb(bad as never);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }

    const badInitials: readonly unknown[] = [
      null,
      { requestedPage: 'bad', hasExistingVault: false, isUnlocked: false },
      { requestedPage: 'app', hasExistingVault: 'no', isUnlocked: false },
      { requestedPage: 'app', hasExistingVault: false, isUnlocked: 1 },
      {
        requestedPage: 'app',
        hasExistingVault: true,
        isUnlocked: true,
        lastUnlockedViewId: 'not-a-view',
      },
    ];
    for (const bad of badInitials) {
      const res = policy.resolveUnifiedShellInitialView(bad as never);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }

    const badPresentations: readonly unknown[] = [
      null,
      { requestedPage: 'bad', hasExistingVault: false, isUnlocked: false },
      { requestedPage: 'app', hasExistingVault: 'no', isUnlocked: false },
      { requestedPage: 'app', hasExistingVault: false, isUnlocked: 'yes' },
      {
        requestedPage: 'app',
        hasExistingVault: false,
        isUnlocked: false,
        requestedGuestShare: 'yes',
      },
    ];
    for (const bad of badPresentations) {
      const res = policy.resolveShellPresentationMode(bad as never);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
    }
  });

  describe('[v1.9] REQ-147/154/155 4配置窓・8段階Z-Index・テーマSVGトークン', () => {
    it('[Confirmation] D33-C30: 8段階Z-Index単調増加・showNodeInspector=false・4配置切替・インセット除外最大化・SVGテーマトークン', async () => {
      const contracts = await import('../workspaceFlowAndWindowPolicy.contract');
      const z = contracts.WORKSPACE_LAYER_Z_INDEX;
      expect(z.canvasWorld).toBeLessThan(z.canvasAuxHud);
      expect(z.canvasAuxHud).toBeLessThan(z.modelessWindow);
      expect(z.modelessWindow).toBeLessThan(z.floatingPopover);
      expect(z.floatingPopover).toBeLessThan(z.sidebar);
      expect(z.sidebar).toBeLessThan(z.foregroundMessageDock);
      expect(z.foregroundMessageDock).toBeLessThan(z.globalNav);
      expect(z.globalNav).toBeLessThan(z.headerPopover);
      expect(z.headerPopover).toBeLessThan(z.modal);

      expect(contracts.MAX_CONCURRENT_MODELESS_WINDOWS).toBe(6);

      const vis = policy.resolveCanvasSurfaceVisibility({
        selectedNodeId: 'N-1',
        activeDrawer: 'none',
      });
      expect(vis.ok).toBe(true);
      if (vis.ok) expect(vis.value.showNodeInspector).toBe(false);

      const opened = policy.openModelessWindow(
        [],
        {
          id: 'w1',
          dedupeKey: 'node-detail:N-1',
          kind: 'node-detail',
          title: '詳細',
          originNodeId: 'N-1',
          placement: 'canvas',
        },
        { width: 1280, height: 800 },
      );
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;

      const docked = policy.setModelessWindowPlacement(opened.value, 'w1', 'dock-right', {
        width: 1280,
        height: 800,
      });
      expect(docked.ok).toBe(true);
      if (!docked.ok) return;
      expect(docked.value[0]?.placement).toBe('dock-right');

      const resized = policy.resizeDockedModelessWindow(docked.value, 'w1', 420, {
        width: 1280,
        height: 800,
      });
      expect(resized.ok).toBe(true);
      if (resized.ok) expect(resized.value[0]?.dockSizePx).toBe(420);

      const maxBounds = policy.computeMaximizedModelessBounds(
        { width: 1280, height: 800 },
        { topInsetPx: 52, leftInsetPx: 256, rightInsetPx: 400 },
      );
      expect(maxBounds.ok).toBe(true);
      if (maxBounds.ok) {
        expect(maxBounds.value.x).toBe(256);
        expect(maxBounds.value.y).toBe(52);
        expect(maxBounds.value.width).toBe(1280 - 256 - 400);
      }

      const lightTokens = policy.resolveCanvasSvgThemeTokens(false);
      const darkTokens = policy.resolveCanvasSvgThemeTokens(true);
      expect(lightTokens.edgeLabelBackground).not.toBe(darkTokens.edgeLabelBackground);
      expect(lightTokens.edgeLabelText).not.toBe(darkTokens.edgeLabelText);
    });

    it('[Falsification] D33-F18: 7窓目での6窓上限維持と極小ビューポートの負寸防止クランプ', () => {
      let current: import('../workspaceFlowAndWindowPolicy.contract').ModelessWindowInstance[] = [];
      for (let i = 1; i <= 7; i += 1) {
        const res = policy.openModelessWindow(
          current,
          {
            id: `w${i}`,
            dedupeKey: `k${i}`,
            kind: 'node-detail',
            title: `窓${i}`,
          },
          { width: 1280, height: 800 },
        );
        expect(res.ok).toBe(true);
        if (res.ok) current = [...res.value];
      }
      expect(current.length).toBeLessThanOrEqual(6);

      const tiny = policy.computeMaximizedModelessBounds(
        { width: 320, height: 240 },
        { topInsetPx: 100, leftInsetPx: 300, rightInsetPx: 300 },
      );
      expect(tiny.ok).toBe(true);
      if (tiny.ok) {
        expect(tiny.value.width).toBeGreaterThan(0);
        expect(tiny.value.height).toBeGreaterThan(0);
      }
    });
  });

  describe('v2.0 (REQ-157/158/159/162) マウスホイール・SVG テーマトークン・新カタログ', () => {
    it('[Confirmation] D33-C31: evaluateCanvasWheelRouting の 6 段階優先分岐を全経路検証', () => {
      const base: CanvasWheelRoutingInput = {
        perspective: 'relation',
        deltaY: -120,
        isInsideModelessWindow: false,
        isInsideScrollableChild: false,
        isInsideOverlayOrHud: false,
      };

      // ① non-relation perspective always allows native scroll
      for (const perspective of ['timeline', 'actor', 'claims'] as const) {
        const res = policy.evaluateCanvasWheelRouting({ ...base, perspective });
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.value).toEqual({
            action: 'allow-native-scroll',
            shouldPreventDefault: false,
            reason: 'non-relation-perspective',
          });
        }
      }

      // ② inside modeless window
      const inWindow = policy.evaluateCanvasWheelRouting({
        ...base,
        isInsideModelessWindow: true,
      });
      expect(inWindow.ok).toBe(true);
      if (inWindow.ok) {
        expect(inWindow.value.action).toBe('allow-native-scroll');
        if (inWindow.value.action === 'allow-native-scroll') {
          expect(inWindow.value.reason).toBe('inside-modeless-window');
        }
      }

      // ③ inside overlay/HUD
      const inOverlay = policy.evaluateCanvasWheelRouting({
        ...base,
        isInsideOverlayOrHud: true,
      });
      expect(inOverlay.ok).toBe(true);
      if (inOverlay.ok) {
        expect(inOverlay.value.action).toBe('allow-native-scroll');
        if (inOverlay.value.action === 'allow-native-scroll') {
          expect(inOverlay.value.reason).toBe('inside-overlay-or-hud');
        }
      }

      // ④ inside scrollable child
      const inChild = policy.evaluateCanvasWheelRouting({
        ...base,
        isInsideScrollableChild: true,
      });
      expect(inChild.ok).toBe(true);
      if (inChild.ok) {
        expect(inChild.value.action).toBe('allow-native-scroll');
        if (inChild.value.action === 'allow-native-scroll') {
          expect(inChild.value.reason).toBe('inside-scrollable-child');
        }
      }

      // ⑤ deltaY === 0
      const zeroDelta = policy.evaluateCanvasWheelRouting({ ...base, deltaY: 0 });
      expect(zeroDelta.ok).toBe(true);
      if (zeroDelta.ok) {
        expect(zeroDelta.value.action).toBe('allow-native-scroll');
        if (zeroDelta.value.action === 'allow-native-scroll') {
          expect(zeroDelta.value.reason).toBe('zero-delta');
        }
      }

      // ⑥ relation zoom in / zoom out
      const zoomIn = policy.evaluateCanvasWheelRouting({ ...base, deltaY: -100 });
      const zoomOut = policy.evaluateCanvasWheelRouting({ ...base, deltaY: 100 });
      expect(zoomIn.ok).toBe(true);
      expect(zoomOut.ok).toBe(true);
      if (zoomIn.ok && zoomIn.value.action === 'zoom-canvas') {
        expect(zoomIn.value.shouldPreventDefault).toBe(true);
        expect(zoomIn.value.zoomFactor).toBeCloseTo(1.1, 5);
      } else {
        throw new Error('Expected zoom-canvas for negative deltaY');
      }
      if (zoomOut.ok && zoomOut.value.action === 'zoom-canvas') {
        expect(zoomOut.value.shouldPreventDefault).toBe(true);
        expect(zoomOut.value.zoomFactor).toBeCloseTo(0.9, 5);
      } else {
        throw new Error('Expected zoom-canvas for positive deltaY');
      }
    });

    it('[Confirmation] D33-C32: resolvePerspectiveSvgThemeTokens のライト/ダーク全キー網羅・分化検証', () => {
      const light = policy.resolvePerspectiveSvgThemeTokens(false);
      const dark = policy.resolvePerspectiveSvgThemeTokens(true);

      expect(light.isDarkMode).toBe(false);
      expect(dark.isDarkMode).toBe(true);
      expect(light.surfaceBg).not.toBe(dark.surfaceBg);
      expect(light.primaryText).not.toBe(dark.primaryText);
      expect(light.surfaceBorder).not.toBe(dark.surfaceBorder);
      expect(light.heatmapScale).toHaveLength(5);
      expect(dark.heatmapScale).toHaveLength(5);
      expect(light.heatmapScale[0]).not.toBe(dark.heatmapScale[0]);

      const expectedNodeKinds: GraphNodeKind[] = [
        'claim',
        'fact',
        'context',
        'evidence',
        'document',
        'message',
        'actor',
        'agreement',
        'transaction',
        'law',
        'deadline',
      ];
      for (const kind of expectedNodeKinds) {
        expect(light.nodeKindAccent[kind].length).toBeGreaterThan(0);
        expect(dark.nodeKindAccent[kind].length).toBeGreaterThan(0);
      }

      const expectedEdgeKinds = [
        'unset',
        'supports',
        'contradicts',
        'money-flow',
        'legal-basis',
        'hierarchy',
        'causes',
        'timeline-next',
        'communication',
        'affiliated',
        'involves',
        'relation',
      ] as const;
      for (const kind of expectedEdgeKinds) {
        expect(light.edgeStrokeByKind[kind].length).toBeGreaterThan(0);
        expect(dark.edgeStrokeByKind[kind].length).toBeGreaterThan(0);
      }
    });

    it('[Confirmation] D33-C33: 3 カタログおよび WORKSPACE_PREF_STORAGE_KEYS 全 7 キー検証', () => {
      expect(TIMELINE_DISPLAY_MODE_CATALOG.map((o) => o.value)).toEqual([
        'swimlane-gantt',
        'vertical-split',
        'compact-list',
      ]);
      expect(TIMELINE_SWIMLANE_GROUP_BY_CATALOG.map((o) => o.value)).toEqual(['actor', 'kind']);
      expect(ACTOR_DISPLAY_MODE_CATALOG.map((o) => o.value)).toEqual([
        'org-chart-svg',
        'sociogram-svg',
        'ego-network-svg',
        'heatmap-matrix',
      ]);

      for (const opt of [
        ...TIMELINE_DISPLAY_MODE_CATALOG,
        ...TIMELINE_SWIMLANE_GROUP_BY_CATALOG,
        ...ACTOR_DISPLAY_MODE_CATALOG,
      ]) {
        expect(opt.label.trim().length).toBeGreaterThan(0);
        expect(opt.label).not.toMatch(/REQ-\d+|D-\d{2}|U-\d{2}|O-\d{2}/);
      }

      const keys = Object.keys(WORKSPACE_PREF_STORAGE_KEYS);
      expect(keys.sort()).toEqual(
        [
          'SHOW_ACTOR_NODES_ON_MAP',
          'DEFAULT_EDGE_ANCHOR_MODE',
          'HUD_DOCK_STATE',
          'TIMELINE_DISPLAY_MODE',
          'TIMELINE_SWIMLANE_GROUP_BY',
          'ACTOR_DISPLAY_MODE',
          'AI_COMPOSER_HEIGHT_PX',
        ].sort(),
      );
      const values = Object.values(WORKSPACE_PREF_STORAGE_KEYS);
      expect(new Set(values).size).toBe(7);
    });

    it('[Falsification] D33-F19: evaluateCanvasWheelRouting は不正入力 4 種を INVALID_INPUT＋field で拒否する', () => {
      const invalidNull = policy.evaluateCanvasWheelRouting(
        null as unknown as CanvasWheelRoutingInput,
      );
      expect(invalidNull.ok).toBe(false);
      if (!invalidNull.ok) expect(invalidNull.error.code).toBe('INVALID_INPUT');

      const invalidPerspective = policy.evaluateCanvasWheelRouting({
        perspective: 'actors' as unknown as CanvasPerspectiveMode,
        deltaY: -10,
        isInsideModelessWindow: false,
        isInsideScrollableChild: false,
        isInsideOverlayOrHud: false,
      });
      expect(invalidPerspective.ok).toBe(false);
      if (!invalidPerspective.ok) {
        expect(invalidPerspective.error.code).toBe('INVALID_INPUT');
        expect(invalidPerspective.error.field).toBe('perspective');
      }

      for (const badDelta of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const res = policy.evaluateCanvasWheelRouting({
          perspective: 'relation',
          deltaY: badDelta,
          isInsideModelessWindow: false,
          isInsideScrollableChild: false,
          isInsideOverlayOrHud: false,
        });
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe('deltaY');
        }
      }

      const badFlag = policy.evaluateCanvasWheelRouting({
        perspective: 'relation',
        deltaY: 10,
        isInsideModelessWindow: 'true' as unknown as boolean,
        isInsideScrollableChild: false,
        isInsideOverlayOrHud: false,
      });
      expect(badFlag.ok).toBe(false);
      if (!badFlag.ok) {
        expect(badFlag.error.code).toBe('INVALID_INPUT');
        expect(badFlag.error.field).toBe('isInsideModelessWindow');
      }
    });

    it('[Falsification] D33-F20: resolvePerspectiveSvgThemeTokens と新カタログは決定論的かつ独立している', () => {
      const first = policy.resolvePerspectiveSvgThemeTokens(false);
      const second = policy.resolvePerspectiveSvgThemeTokens(false);
      expect(first).toEqual(second);
      expect(first).not.toBe(second);
      expect(first.heatmapScale).not.toBe(second.heatmapScale);
      expect(first.nodeKindAccent).not.toBe(second.nodeKindAccent);
    });
  });

  // ===========================================================================
  // D-33 Rev.16 (v2.1 REQ-163〜REQ-165): U-14 共通カメラ定数・フィット・ホイール判定
  // ===========================================================================
  describe('D-33 Rev.16 (v2.1 REQ-163〜REQ-165) — U-14 common interactive canvas contracts', () => {
    it('D33-C34: 新ズーム範囲定数・全 4 視点操作ポリシー・14 種目カタログ・7 キーを維持する', () => {
      expect(CANVAS_MIN_ZOOM).toBe(0.2);
      expect(CANVAS_MAX_ZOOM).toBe(3.0);
      expect(CANVAS_DEFAULT_ZOOM).toBe(1.0);
      expect(CANVAS_ZOOM_STEP).toBe(0.15);
      expect(CANVAS_FIT_DEFAULT_PADDING_PX).toBe(24);
      expect(CANVAS_FIT_DEFAULT_MAX_SCALE).toBe(1.0);
      expect(CANVAS_KEYBOARD_PAN_STEP_PX).toBe(64);
      expect(CANVAS_SHIFT_WHEEL_PAN_FACTOR).toBe(1.0);

      for (const perspective of ['relation', 'timeline', 'actor', 'claims'] as const) {
        const res = policy.resolveCanvasInteractionPolicy(perspective);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.value.allowPrimaryBackgroundPan).toBe(true);
        expect(res.value.allowMiddleDragPan).toBe(true);
        expect(res.value.allowSpaceDragPan).toBe(true);
        expect(res.value.allowPinchZoom).toBe(true);
        expect(res.value.panTriggerButton).toBe('primary-or-secondary');
        expect(res.value.minZoom).toBe(0.2);
        expect(res.value.maxZoom).toBe(3.0);
        expect(res.value.allowFreeNodeDrag).toBe(perspective === 'relation');
        expect(res.value.modeHint.trim().length).toBeGreaterThan(0);
      }

      const clampedLow = policy.zoomCanvasCamera({
        camera: { panX: 0, panY: 0, scale: 1 },
        nextScale: 0.05,
        anchorClientX: 100,
        anchorClientY: 100,
      });
      const clampedHigh = policy.zoomCanvasCamera({
        camera: { panX: 0, panY: 0, scale: 1 },
        nextScale: 9.0,
        anchorClientX: 100,
        anchorClientY: 100,
      });
      expect(clampedLow.ok && clampedLow.value.scale).toBe(0.2);
      expect(clampedHigh.ok && clampedHigh.value.scale).toBe(3.0);

      expect(INTERACTIVE_CANVAS_WHEEL_BEHAVIOR_CATALOG.map((o) => o.value)).toEqual([
        'zoom',
        'scroll-unless-modifier',
      ]);
      for (const opt of INTERACTIVE_CANVAS_WHEEL_BEHAVIOR_CATALOG) {
        expect(opt.label.trim().length).toBeGreaterThan(0);
        expect(opt.label).not.toMatch(/REQ-\d+|D-\d{2}|U-\d{2}|O-\d{2}/);
      }
      expect(new Set(Object.values(WORKSPACE_PREF_STORAGE_KEYS)).size).toBe(7);
    });

    it('D33-C35: computeFitBoundsCamera は標準・負座標・インセット・maxScale・最小倍率クランプを正確に算出する', () => {
      const standard = policy.computeFitBoundsCamera({
        contentBounds: { minX: 0, minY: 0, width: 1600, height: 800 },
        viewport: { width: 960, height: 520 },
      });
      expect(standard.ok).toBe(true);
      if (!standard.ok) return;
      expect(standard.value.scale).toBe(0.57);
      expect(standard.value.panX).toBe(Math.round(24 + 912 / 2 - 800 * 0.57));
      expect(standard.value.panY).toBe(Math.round(24 + 472 / 2 - 400 * 0.57));

      const negative = policy.computeFitBoundsCamera({
        contentBounds: { minX: -400, minY: -200, width: 800, height: 400 },
        viewport: { width: 960, height: 520 },
      });
      expect(negative.ok).toBe(true);
      if (!negative.ok) return;
      expect(negative.value.scale).toBe(1.0);
      expect(negative.value.panX).toBe(480);
      expect(negative.value.panY).toBe(260);

      const withInsets = policy.computeFitBoundsCamera({
        contentBounds: { minX: 0, minY: 0, width: 800, height: 400 },
        viewport: { width: 1000, height: 600 },
        insets: { topPx: 104, leftPx: 16, rightPx: 16, bottomPx: 16 },
      });
      expect(withInsets.ok).toBe(true);
      if (!withInsets.ok) return;
      // usableW = 1000 - 32 - 48 = 920, usableH = 600 - 120 - 48 = 432 -> scale = min(920/800, 432/400, 1.0) = 1.0
      expect(withInsets.value.scale).toBe(1.0);
      expect(withInsets.value.panX).toBe(100);
      expect(withInsets.value.panY).toBe(144);

      const smallDefault = policy.computeFitBoundsCamera({
        contentBounds: { minX: 0, minY: 0, width: 200, height: 100 },
        viewport: { width: 960, height: 520 },
      });
      expect(smallDefault.ok && smallDefault.value.scale).toBe(1.0);

      const smallExpanded = policy.computeFitBoundsCamera({
        contentBounds: { minX: 0, minY: 0, width: 200, height: 100 },
        viewport: { width: 960, height: 520 },
        maxScale: 2.5,
      });
      expect(smallExpanded.ok && smallExpanded.value.scale).toBe(2.5);

      const huge = policy.computeFitBoundsCamera({
        contentBounds: { minX: 0, minY: 0, width: 20000, height: 10000 },
        viewport: { width: 960, height: 520 },
      });
      expect(huge.ok && huge.value.scale).toBe(CANVAS_MIN_ZOOM);
    });

    it('D33-C36: evaluateInteractiveViewportWheel は全 7 段階優先順位を決定論的に判定する', () => {
      const base: InteractiveViewportWheelInput = {
        wheelBehavior: 'zoom',
        deltaX: 0,
        deltaY: -100,
        ctrlOrMetaKey: false,
        shiftKey: false,
        isInsideModelessWindow: false,
        isInsideScrollableChild: false,
        isInsideOverlayOrHud: false,
      };

      const r1 = policy.evaluateInteractiveViewportWheel({
        ...base,
        isInsideModelessWindow: true,
        shiftKey: true,
        ctrlOrMetaKey: true,
      });
      expect(r1.ok && r1.value).toEqual({
        action: 'allow-native-scroll',
        shouldPreventDefault: false,
        reason: 'inside-modeless-window',
      });

      const r2 = policy.evaluateInteractiveViewportWheel({ ...base, isInsideOverlayOrHud: true });
      expect(r2.ok && r2.value).toEqual({
        action: 'allow-native-scroll',
        shouldPreventDefault: false,
        reason: 'inside-overlay-or-hud',
      });

      const r3 = policy.evaluateInteractiveViewportWheel({
        ...base,
        isInsideScrollableChild: true,
      });
      expect(r3.ok && r3.value).toEqual({
        action: 'allow-native-scroll',
        shouldPreventDefault: false,
        reason: 'inside-scrollable-child',
      });

      const r4a = policy.evaluateInteractiveViewportWheel({
        ...base,
        shiftKey: true,
        deltaX: 80,
        deltaY: 0,
      });
      expect(r4a.ok && r4a.value).toEqual({
        action: 'pan',
        shouldPreventDefault: true,
        deltaPanX: -80,
        deltaPanY: 0,
      });

      const r4b = policy.evaluateInteractiveViewportWheel({
        ...base,
        shiftKey: true,
        deltaX: 0,
        deltaY: 120,
      });
      expect(r4b.ok && r4b.value).toEqual({
        action: 'pan',
        shouldPreventDefault: true,
        deltaPanX: -120,
        deltaPanY: 0,
      });

      const r4zero = policy.evaluateInteractiveViewportWheel({
        ...base,
        shiftKey: true,
        deltaX: 0,
        deltaY: 0,
      });
      expect(r4zero.ok && r4zero.value).toEqual({
        action: 'allow-native-scroll',
        shouldPreventDefault: false,
        reason: 'zero-delta',
      });

      const r5 = policy.evaluateInteractiveViewportWheel({
        ...base,
        shiftKey: true,
        ctrlOrMetaKey: true,
        deltaY: -100,
      });
      expect(r5.ok && r5.value).toEqual({
        action: 'zoom',
        shouldPreventDefault: true,
        zoomFactor: 1.1,
      });

      const r6 = policy.evaluateInteractiveViewportWheel({
        ...base,
        wheelBehavior: 'scroll-unless-modifier',
        ctrlOrMetaKey: false,
      });
      expect(r6.ok && r6.value).toEqual({
        action: 'allow-native-scroll',
        shouldPreventDefault: false,
        reason: 'scroll-mode-without-modifier',
      });

      const r7 = policy.evaluateInteractiveViewportWheel({
        ...base,
        wheelBehavior: 'scroll-unless-modifier',
        ctrlOrMetaKey: true,
        deltaY: 100,
      });
      expect(r7.ok && r7.value).toEqual({
        action: 'zoom',
        shouldPreventDefault: true,
        zoomFactor: 0.9,
      });

      const r8 = policy.evaluateInteractiveViewportWheel({ ...base, deltaY: 0 });
      expect(r8.ok && r8.value).toEqual({
        action: 'allow-native-scroll',
        shouldPreventDefault: false,
        reason: 'zero-delta',
      });

      const r9In = policy.evaluateInteractiveViewportWheel({ ...base, deltaY: -100 });
      const r9Out = policy.evaluateInteractiveViewportWheel({ ...base, deltaY: 100 });
      expect(r9In.ok && r9In.value).toEqual({
        action: 'zoom',
        shouldPreventDefault: true,
        zoomFactor: 1.1,
      });
      expect(r9Out.ok && r9Out.value).toEqual({
        action: 'zoom',
        shouldPreventDefault: true,
        zoomFactor: 0.9,
      });
    });

    it('[Falsification] D33-F21: computeFitBoundsCamera は破壊入力 7 種を INVALID_INPUT で遮断し極小余白を安全処理する', () => {
      const valid: CanvasFitBoundsInput = {
        contentBounds: { minX: 0, minY: 0, width: 400, height: 200 },
        viewport: { width: 800, height: 600 },
      };

      const badInput = policy.computeFitBoundsCamera(null as unknown as CanvasFitBoundsInput);
      expect(
        !badInput.ok && badInput.error.code === 'INVALID_INPUT' && badInput.error.field === 'input',
      ).toBe(true);

      for (const badBounds of [
        { minX: Number.NaN, minY: 0, width: 100, height: 100 },
        { minX: 0, minY: 0, width: 0, height: 100 },
        { minX: 0, minY: 0, width: 100, height: -5 },
      ]) {
        const res = policy.computeFitBoundsCamera({ ...valid, contentBounds: badBounds });
        expect(
          !res.ok && res.error.code === 'INVALID_INPUT' && res.error.field === 'contentBounds',
        ).toBe(true);
      }

      const badVp = policy.computeFitBoundsCamera({
        ...valid,
        viewport: { width: 0, height: 400 },
      });
      expect(
        !badVp.ok && badVp.error.code === 'INVALID_INPUT' && badVp.error.field === 'viewport',
      ).toBe(true);

      const badPad = policy.computeFitBoundsCamera({ ...valid, paddingPx: -1 });
      expect(
        !badPad.ok && badPad.error.code === 'INVALID_INPUT' && badPad.error.field === 'paddingPx',
      ).toBe(true);

      const badInsets = policy.computeFitBoundsCamera({ ...valid, insets: { topPx: -10 } });
      expect(
        !badInsets.ok &&
          badInsets.error.code === 'INVALID_INPUT' &&
          badInsets.error.field === 'insets',
      ).toBe(true);

      const badMin = policy.computeFitBoundsCamera({ ...valid, minScale: 0 });
      expect(
        !badMin.ok && badMin.error.code === 'INVALID_INPUT' && badMin.error.field === 'minScale',
      ).toBe(true);

      const badMax = policy.computeFitBoundsCamera({ ...valid, maxScale: Number.NaN });
      expect(
        !badMax.ok && badMax.error.code === 'INVALID_INPUT' && badMax.error.field === 'maxScale',
      ).toBe(true);

      for (const range of [
        { minScale: 1.5, maxScale: 0.8 },
        { minScale: 4.0, maxScale: 5.0 },
        { minScale: 0.05, maxScale: 0.1 },
      ]) {
        const res = policy.computeFitBoundsCamera({ ...valid, ...range });
        expect(
          !res.ok && res.error.code === 'INVALID_INPUT' && res.error.field === 'scaleRange',
        ).toBe(true);
      }

      const tinyUsable = policy.computeFitBoundsCamera({
        contentBounds: { minX: 0, minY: 0, width: 1000, height: 1000 },
        viewport: { width: 40, height: 40 },
        paddingPx: 50,
        insets: { topPx: 100, leftPx: 100 },
      });
      expect(tinyUsable.ok).toBe(true);
      if (tinyUsable.ok) {
        expect(Number.isFinite(tinyUsable.value.scale)).toBe(true);
        expect(Number.isFinite(tinyUsable.value.panX)).toBe(true);
        expect(Number.isFinite(tinyUsable.value.panY)).toBe(true);
      }
    });

    it('[Falsification] D33-F22: evaluateInteractiveViewportWheel は不正入力を INVALID_INPUT＋field で拒否する', () => {
      const valid: InteractiveViewportWheelInput = {
        wheelBehavior: 'zoom',
        deltaX: 0,
        deltaY: 10,
        ctrlOrMetaKey: false,
        shiftKey: false,
        isInsideModelessWindow: false,
        isInsideScrollableChild: false,
        isInsideOverlayOrHud: false,
      };

      const badNull = policy.evaluateInteractiveViewportWheel(
        null as unknown as InteractiveViewportWheelInput,
      );
      expect(
        !badNull.ok && badNull.error.code === 'INVALID_INPUT' && badNull.error.field === 'input',
      ).toBe(true);

      const badBehavior = policy.evaluateInteractiveViewportWheel({
        ...valid,
        wheelBehavior: 'pan' as unknown as InteractiveViewportWheelInput['wheelBehavior'],
      });
      expect(
        !badBehavior.ok &&
          badBehavior.error.code === 'INVALID_INPUT' &&
          badBehavior.error.field === 'wheelBehavior',
      ).toBe(true);

      const badDx = policy.evaluateInteractiveViewportWheel({ ...valid, deltaX: Number.NaN });
      expect(
        !badDx.ok && badDx.error.code === 'INVALID_INPUT' && badDx.error.field === 'deltaX',
      ).toBe(true);

      const badDy = policy.evaluateInteractiveViewportWheel({
        ...valid,
        deltaY: Number.NEGATIVE_INFINITY,
      });
      expect(
        !badDy.ok && badDy.error.code === 'INVALID_INPUT' && badDy.error.field === 'deltaY',
      ).toBe(true);

      for (const flag of [
        'ctrlOrMetaKey',
        'shiftKey',
        'isInsideModelessWindow',
        'isInsideScrollableChild',
        'isInsideOverlayOrHud',
      ] as const) {
        const res = policy.evaluateInteractiveViewportWheel({
          ...valid,
          [flag]: 'yes' as unknown as boolean,
        });
        expect(!res.ok && res.error.code === 'INVALID_INPUT' && res.error.field === flag).toBe(
          true,
        );
      }
    });
  });

  describe('[v2.3] D-33 Rev.17: 日時表現カタログ3種・存在可能範囲SVGトークン6種・タイトル最優先ラベル (REQ-170, REQ-172, REQ-173, REQ-174)', () => {
    it('[Confirmation] D33-C01 (v2.3): 日時表現正本カタログ3種が全種重複ゼロかつ非空日本語ラベルを持つ', () => {
      expect(TEMPORAL_EXPRESSION_KIND_CATALOG).toHaveLength(10);
      expect(RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG).toHaveLength(4);
      expect(TEMPORAL_BOUND_KIND_CATALOG).toHaveLength(2);

      for (const catalog of [
        TEMPORAL_EXPRESSION_KIND_CATALOG,
        RELATIVE_TEMPORAL_EXPRESSION_KIND_CATALOG,
        TEMPORAL_BOUND_KIND_CATALOG,
      ]) {
        const values = catalog.map((item) => item.value);
        expect(new Set(values).size).toBe(values.length);
        for (const item of catalog) {
          expect(item.label.trim().length).toBeGreaterThan(0);
        }
      }
    });

    it('[Confirmation] D33-C02 (v2.3): resolvePerspectiveSvgThemeTokens が存在可能範囲用6トークンをライト/ダーク両モードで必須返却する', () => {
      const light = policy.resolvePerspectiveSvgThemeTokens(false);
      const dark = policy.resolvePerspectiveSvgThemeTokens(true);

      const keys = [
        'uncertaintyBandFill',
        'uncertaintyBandStroke',
        'uncertaintyBandText',
        'uncertaintyConflictFill',
        'uncertaintyConflictStroke',
        'uncertaintyBracketStroke',
      ] as const;

      for (const key of keys) {
        expect(typeof light[key], `light.${key}`).toBe('string');
        expect(light[key].trim().length, `light.${key}`).toBeGreaterThan(0);
        expect(typeof dark[key], `dark.${key}`).toBe('string');
        expect(dark[key].trim().length, `dark.${key}`).toBeGreaterThan(0);
      }
      expect(light.uncertaintyBandFill).not.toBe(dark.uncertaintyBandFill);
    });

    it('[Confirmation] D33-C03 / D33-C04 (v2.3): formatHumanFirstEntityLabel はタイトル（種別）最優先整形を行い ID 先頭連結を排除する', () => {
      expect(typeof policy.formatHumanFirstEntityLabel).toBe('function');
      if (!policy.formatHumanFirstEntityLabel) return;

      expect(
        policy.formatHumanFirstEntityLabel({
          title: '敷金返還請求',
          kindLabel: '主張',
        }),
      ).toBe('敷金返還請求（主張）');

      expect(
        policy.formatHumanFirstEntityLabel({
          title: '敷金返還請求',
          kindLabel: null,
        }),
      ).toBe('敷金返還請求');
    });

    it('[Falsification #1/#11] D33-F01 / D33-F02 (v2.3): formatHumanFirstEntityLabel は空/空白タイトルを安全フォールバックし管理ID露出ゼロを保つ', () => {
      expect(typeof policy.formatHumanFirstEntityLabel).toBe('function');
      if (!policy.formatHumanFirstEntityLabel) return;

      expect(policy.formatHumanFirstEntityLabel({ title: '' })).toBe('無題の記録');
      expect(policy.formatHumanFirstEntityLabel({ title: '   ', kindLabel: '出来事' })).toBe(
        '無題の記録（出来事）',
      );
      expect(
        policy.formatHumanFirstEntityLabel({
          title: '',
          kindLabel: '証跡',
          fallbackLabel: '名称未設定の証跡',
        }),
      ).toBe('名称未設定の証跡（証跡）');
    });
  });

  describe('[v2.5] D-33 Rev.18: 厳密 3 層空間シェル 9 段階 Z-Index ＆ resolveModelessWindowLaunchPlacement (REQ-182, REQ-185)', () => {
    it('[Confirmation] D33-C01 / D33-C02 (v2.5): 9 段階正規 Z-Index 単調増加・MODELESS_BASE_Z_INDEX=25・UNIFIED_SHELL_LAYOUT 契約定数', async () => {
      const contracts = await import('../workspaceFlowAndWindowPolicy.contract');
      const z = contracts.WORKSPACE_LAYER_Z_INDEX;
      expect(contracts.MODELESS_BASE_Z_INDEX).toBe(25);
      expect([
        z.canvasBackLayer,
        z.canvasMiddleHud,
        z.canvasMiddlePanel,
        z.canvasMiddlePopover,
        z.foregroundSidebar,
        z.foregroundMessageDock,
        z.foregroundGlobalNav,
        z.foregroundGlobalPopover,
        z.foregroundModal,
      ]).toEqual([10, 20, 25, 28, 35, 38, 40, 45, 50]);

      expect(contracts.UNIFIED_SHELL_LAYOUT).toMatchObject({
        headerHeightPx: 52,
        sidebarExpandedWidthPx: 256,
        sidebarCollapsedWidthPx: 56,
        sheetTabBarHeightPx: 44,
        messageDockMaxHeightPx: 108,
        minTouchTargetPx: 44,
      });
    });

    it('[Confirmation] D33-C03 / D33-C04 / D33-C05 / D33-C06 (v2.5): resolveModelessWindowLaunchPlacement が relation-map のみ canvas+originSheetId を許可し、他 11 種/ページタブ/作業台は viewport を返す', () => {
      const rel = policy.resolveModelessWindowLaunchPlacement({
        requestedPlacement: 'canvas',
        isPageTabActive: false,
        activeSheetKind: 'relation-map',
        activeSheetId: 'sheet-1',
        launchedFromWorkbenchWindow: false,
      });
      expect(rel).toEqual({
        ok: true,
        value: { placement: 'canvas', originSheetId: 'sheet-1' },
      });

      const nonRelationKinds = [
        'timeline-swimlane',
        'timeline-vertical',
        'timeline-list',
        'timeline-deadlines',
        'timeline-unplaced',
        'actor-org-chart',
        'actor-sociogram',
        'actor-ego-network',
        'actor-heatmap',
        'actor-dossier',
        'claims-matrix',
      ] as const;
      for (const kind of nonRelationKinds) {
        const res = policy.resolveModelessWindowLaunchPlacement({
          requestedPlacement: 'canvas',
          isPageTabActive: false,
          activeSheetKind: kind,
          activeSheetId: `sheet-${kind}`,
          launchedFromWorkbenchWindow: false,
        });
        expect(res, `kind=${kind}`).toEqual({
          ok: true,
          value: { placement: 'viewport', originSheetId: null },
        });
      }

      expect(
        policy.resolveModelessWindowLaunchPlacement({
          requestedPlacement: 'canvas',
          isPageTabActive: true,
          activeSheetKind: 'relation-map',
          activeSheetId: 'sheet-1',
          launchedFromWorkbenchWindow: false,
        }),
      ).toEqual({ ok: true, value: { placement: 'viewport', originSheetId: null } });

      expect(
        policy.resolveModelessWindowLaunchPlacement({
          requestedPlacement: 'canvas',
          isPageTabActive: false,
          activeSheetKind: 'relation-map',
          activeSheetId: 'sheet-1',
          launchedFromWorkbenchWindow: true,
        }),
      ).toEqual({ ok: true, value: { placement: 'viewport', originSheetId: null } });

      for (const explicit of ['viewport', 'dock-left', 'dock-right', 'dock-bottom'] as const) {
        expect(
          policy.resolveModelessWindowLaunchPlacement({
            requestedPlacement: explicit,
            isPageTabActive: false,
            activeSheetKind: 'relation-map',
            activeSheetId: 'sheet-1',
            launchedFromWorkbenchWindow: false,
          }),
        ).toEqual({ ok: true, value: { placement: explicit, originSheetId: null } });
      }

      // openCanvasModelessWindow preserves originSheetId
      const openedCanvas = policy.openCanvasModelessWindow(
        [],
        makeWindowRequest({
          id: 'cw-origin',
          dedupeKey: 'cw-origin',
          placement: 'canvas',
          originSheetId: 'sheet-rel-2',
        }),
        DESKTOP_VIEWPORT,
        { panX: 0, panY: 0, scale: 1 },
      );
      expect(openedCanvas.ok).toBe(true);
      if (openedCanvas.ok) {
        expect(openedCanvas.value[0]?.originSheetId).toBe('sheet-rel-2');
      }
    });

    it('[Falsification] D33-F01 / D33-F02 / D33-F03 / D33-F04 / D33-F05 (v2.5): 不正配置・不正シート種別拒否、空 activeSheetId 安全フォールバック、Alt+ホイール非存在、互換 Z-Index 順序不変', () => {
      const badPlacement = policy.resolveModelessWindowLaunchPlacement({
        requestedPlacement: 'floating' as never,
        isPageTabActive: false,
        activeSheetKind: 'relation-map',
        activeSheetId: 'sheet-1',
        launchedFromWorkbenchWindow: false,
      });
      expect(!badPlacement.ok && badPlacement.error.code === 'INVALID_INPUT').toBe(true);

      const badKind = policy.resolveModelessWindowLaunchPlacement({
        requestedPlacement: 'canvas',
        isPageTabActive: false,
        activeSheetKind: 'bad-kind' as never,
        activeSheetId: 'sheet-1',
        launchedFromWorkbenchWindow: false,
      });
      expect(!badKind.ok && badKind.error.code === 'INVALID_INPUT').toBe(true);

      for (const emptyId of [null, '', '   ']) {
        const res = policy.resolveModelessWindowLaunchPlacement({
          requestedPlacement: 'canvas',
          isPageTabActive: false,
          activeSheetKind: 'relation-map',
          activeSheetId: emptyId,
          launchedFromWorkbenchWindow: false,
        });
        expect(res).toEqual({ ok: true, value: { placement: 'viewport', originSheetId: null } });
      }

      // D33-F03: Wheel evaluation has no Alt+Wheel scroll restriction branch
      const wheelRes = policy.evaluateInteractiveViewportWheel({
        wheelBehavior: 'zoom',
        deltaX: 0,
        deltaY: -120,
        ctrlOrMetaKey: false,
        shiftKey: false,
        isInsideModelessWindow: false,
        isInsideScrollableChild: false,
        isInsideOverlayOrHud: false,
      });
      expect(wheelRes.ok && wheelRes.value.action === 'zoom').toBe(true);

      // D33-F04: Compatibility alias monotonic check
      expect(WORKSPACE_LAYER_Z_INDEX.modelessWindow).toBeLessThan(
        WORKSPACE_LAYER_Z_INDEX.floatingPopover,
      );
      expect(WORKSPACE_LAYER_Z_INDEX.floatingPopover).toBeLessThan(WORKSPACE_LAYER_Z_INDEX.sidebar);
      expect(WORKSPACE_LAYER_Z_INDEX.sidebar).toBeLessThan(
        WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock,
      );
      expect(WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock).toBeLessThan(
        WORKSPACE_LAYER_Z_INDEX.globalNav,
      );
      expect(WORKSPACE_LAYER_Z_INDEX.globalNav).toBeLessThan(WORKSPACE_LAYER_Z_INDEX.headerPopover);
      expect(WORKSPACE_LAYER_Z_INDEX.headerPopover).toBeLessThan(WORKSPACE_LAYER_Z_INDEX.modal);

      // D33-F05: setModelessWindowPlacement preserves immutability & originSheetId on canvas -> viewport/dock
      const cWin = policy.openCanvasModelessWindow(
        [],
        makeWindowRequest({
          id: 'w-immut',
          dedupeKey: 'k-immut',
          placement: 'canvas',
          originSheetId: 'sheet-a',
        }),
        DESKTOP_VIEWPORT,
        { panX: 0, panY: 0, scale: 1 },
      );
      expect(cWin.ok).toBe(true);
      if (cWin.ok) {
        const moved = policy.setModelessWindowPlacement(
          cWin.value,
          'w-immut',
          'dock-right',
          DESKTOP_VIEWPORT,
        );
        expect(moved.ok).toBe(true);
        if (moved.ok) {
          expect(moved.value[0]?.placement).toBe('dock-right');
          expect(cWin.value[0]?.placement).toBe('canvas');
        }
      }
    });
  });

  describe('Rev.19 (v2.7) — Anchored Popover Flip & Viewport Clamping (REQ-194)', () => {
    it('[Confirmation] D33-V27-C01: exports canonical POPOVER_* layout constants', () => {
      expect(POPOVER_VIEWPORT_MARGIN_PX).toBe(8);
      expect(POPOVER_TRIGGER_GAP_PX).toBe(4);
      expect(POPOVER_MIN_HEIGHT_PX).toBe(96);
      expect(POPOVER_MAX_VIEWPORT_HEIGHT_RATIO).toBe(0.7);
    });

    it.each<{
      placement: AnchoredPopoverPlacement;
      expectedLeft: number;
      expectedTop: number;
    }>([
      { placement: 'bottom-start', expectedLeft: 500, expectedTop: 408 },
      { placement: 'bottom-end', expectedLeft: 360, expectedTop: 408 },
      { placement: 'top-start', expectedLeft: 500, expectedTop: 136 },
      { placement: 'top-end', expectedLeft: 360, expectedTop: 136 },
    ])(
      '[Confirmation] D33-V27-C02: computeAnchoredPopoverLayout places $placement without flipping when viewport has ample room',
      ({ placement, expectedLeft, expectedTop }) => {
        const res = policy.computeAnchoredPopoverLayout({
          triggerRect: { left: 500, top: 360, width: 120, height: 44 },
          popoverSize: { width: 260, height: 220 },
          viewport: { width: 1280, height: 800 },
          preferredPlacement: placement,
        });
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.value.resolvedPlacement).toBe(placement);
        expect(res.value.flippedVertically).toBe(false);
        expect(res.value.left).toBe(expectedLeft);
        expect(res.value.top).toBe(expectedTop);
        expect(res.value.maxWidth).toBe(1280 - POPOVER_VIEWPORT_MARGIN_PX * 2);
        expect(res.value.maxHeight).toBeGreaterThanOrEqual(220);
      },
    );

    it('[Confirmation] D33-V27-C03: flips bottom-start to top-start when trigger is near bottom edge', () => {
      const res = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 100, top: 756, width: 120, height: 44 },
        popoverSize: { width: 240, height: 260 },
        viewport: { width: 1280, height: 800 },
        preferredPlacement: 'bottom-start',
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.resolvedPlacement).toBe('top-start');
      expect(res.value.flippedVertically).toBe(true);
      expect(res.value.top).toBe(492);
      expect(res.value.top + 260).toBeLessThanOrEqual(800);
    });

    it('[Confirmation] D33-V27-C04: flips top-end to bottom-end when trigger is near top edge', () => {
      const res = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 900, top: 4, width: 100, height: 44 },
        popoverSize: { width: 280, height: 240 },
        viewport: { width: 1280, height: 800 },
        preferredPlacement: 'top-end',
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.resolvedPlacement).toBe('bottom-end');
      expect(res.value.flippedVertically).toBe(true);
      expect(res.value.top).toBe(52);
      expect(res.value.top + 240).toBeLessThanOrEqual(800);
    });

    it('[Confirmation] D33-V27-C05: clamps left coordinate horizontally at both right and left edges', () => {
      const rightEdge = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 1180, top: 80, width: 80, height: 44 },
        popoverSize: { width: 300, height: 200 },
        viewport: { width: 1280, height: 800 },
        preferredPlacement: 'bottom-start',
      });
      expect(rightEdge.ok).toBe(true);
      if (rightEdge.ok) {
        expect(rightEdge.value.left).toBe(972);
        expect(rightEdge.value.left + 300).toBeLessThanOrEqual(1280);
      }

      const leftEdge = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 8, top: 80, width: 44, height: 44 },
        popoverSize: { width: 300, height: 200 },
        viewport: { width: 1280, height: 800 },
        preferredPlacement: 'bottom-end',
      });
      expect(leftEdge.ok).toBe(true);
      if (leftEdge.ok) {
        expect(leftEdge.value.left).toBe(8);
        expect(leftEdge.value.left).toBeGreaterThanOrEqual(0);
      }
    });

    it('[Confirmation] D33-V27-C06: constrains width and left inside 375x812 mobile viewport', () => {
      const res = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 310, top: 10, width: 52, height: 44 },
        popoverSize: { width: 420, height: 320 },
        viewport: { width: 375, height: 812 },
        preferredPlacement: 'bottom-end',
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.maxWidth).toBe(359);
      expect(res.value.left).toBe(8);
      expect(res.value.left + res.value.maxWidth).toBeLessThanOrEqual(375);
    });

    it('[Confirmation] D33-V27-C07: caps tall popover maxHeight by globalMaxHeight ratio and keeps inside viewport', () => {
      const res = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 100, top: 60, width: 100, height: 44 },
        popoverSize: { width: 280, height: 900 },
        viewport: { width: 1280, height: 800 },
        preferredPlacement: 'bottom-start',
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.maxHeight).toBe(Math.floor(800 * POPOVER_MAX_VIEWPORT_HEIGHT_RATIO));
      expect(res.value.top + res.value.maxHeight).toBeLessThanOrEqual(800);
    });

    it('[Confirmation] D33-V27-C08: respects explicit marginPx, gapPx, and maxHeightRatio overrides', () => {
      const res = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 200, top: 100, width: 100, height: 40 },
        popoverSize: { width: 260, height: 500 },
        viewport: { width: 1000, height: 800 },
        preferredPlacement: 'bottom-start',
        marginPx: 12,
        gapPx: 8,
        maxHeightRatio: 0.5,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.maxWidth).toBe(1000 - 24);
      expect(res.value.top).toBe(148);
      expect(res.value.maxHeight).toBeLessThanOrEqual(400);
    });

    it.each<{ label: string; input: AnchoredPopoverLayoutInput; expectedField: string }>([
      {
        label: 'viewport.width === 0',
        input: {
          triggerRect: { left: 10, top: 10, width: 40, height: 40 },
          popoverSize: { width: 200, height: 150 },
          viewport: { width: 0, height: 800 },
          preferredPlacement: 'bottom-start',
        },
        expectedField: 'viewport',
      },
      {
        label: 'viewport.height === -10',
        input: {
          triggerRect: { left: 10, top: 10, width: 40, height: 40 },
          popoverSize: { width: 200, height: 150 },
          viewport: { width: 1280, height: -10 },
          preferredPlacement: 'bottom-start',
        },
        expectedField: 'viewport',
      },
      {
        label: 'viewport.width === NaN',
        input: {
          triggerRect: { left: 10, top: 10, width: 40, height: 40 },
          popoverSize: { width: 200, height: 150 },
          viewport: { width: Number.NaN, height: 800 },
          preferredPlacement: 'bottom-start',
        },
        expectedField: 'viewport',
      },
      {
        label: 'viewport.height === Infinity',
        input: {
          triggerRect: { left: 10, top: 10, width: 40, height: 40 },
          popoverSize: { width: 200, height: 150 },
          viewport: { width: 1280, height: Number.POSITIVE_INFINITY },
          preferredPlacement: 'bottom-start',
        },
        expectedField: 'viewport',
      },
      {
        label: 'popoverSize.width === 0',
        input: {
          triggerRect: { left: 10, top: 10, width: 40, height: 40 },
          popoverSize: { width: 0, height: 150 },
          viewport: { width: 1280, height: 800 },
          preferredPlacement: 'bottom-start',
        },
        expectedField: 'popoverSize',
      },
      {
        label: 'popoverSize.height === -1',
        input: {
          triggerRect: { left: 10, top: 10, width: 40, height: 40 },
          popoverSize: { width: 200, height: -1 },
          viewport: { width: 1280, height: 800 },
          preferredPlacement: 'bottom-start',
        },
        expectedField: 'popoverSize',
      },
      {
        label: 'triggerRect.width === -1',
        input: {
          triggerRect: { left: 10, top: 10, width: -1, height: 40 },
          popoverSize: { width: 200, height: 150 },
          viewport: { width: 1280, height: 800 },
          preferredPlacement: 'bottom-start',
        },
        expectedField: 'triggerRect',
      },
      {
        label: 'triggerRect.left === NaN',
        input: {
          triggerRect: { left: Number.NaN, top: 10, width: 40, height: 40 },
          popoverSize: { width: 200, height: 150 },
          viewport: { width: 1280, height: 800 },
          preferredPlacement: 'bottom-start',
        },
        expectedField: 'triggerRect',
      },
      {
        label: 'triggerRect.top === Infinity',
        input: {
          triggerRect: { left: 10, top: Number.POSITIVE_INFINITY, width: 40, height: 40 },
          popoverSize: { width: 200, height: 150 },
          viewport: { width: 1280, height: 800 },
          preferredPlacement: 'bottom-start',
        },
        expectedField: 'triggerRect',
      },
    ])(
      '[Falsification #1/#2] D33-V27-F01: rejects non-finite or non-positive geometry ($label)',
      ({ input, expectedField }) => {
        const res = policy.computeAnchoredPopoverLayout(input);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe(expectedField);
        }
      },
    );

    it('[Falsification #2/#3] D33-V27-F02: rejects invalid placement/marginPx/gapPx/maxHeightRatio and accepts exact valid boundaries (0, 1)', () => {
      const base: AnchoredPopoverLayoutInput = {
        triggerRect: { left: 100, top: 100, width: 60, height: 40 },
        popoverSize: { width: 200, height: 160 },
        viewport: { width: 1280, height: 800 },
        preferredPlacement: 'bottom-start',
      };

      const badCases: readonly { input: AnchoredPopoverLayoutInput; field: string }[] = [
        {
          input: { ...base, preferredPlacement: 'center' as AnchoredPopoverPlacement },
          field: 'preferredPlacement',
        },
        { input: { ...base, marginPx: -1 }, field: 'marginPx' },
        { input: { ...base, marginPx: Number.NaN }, field: 'marginPx' },
        { input: { ...base, gapPx: -4 }, field: 'gapPx' },
        { input: { ...base, maxHeightRatio: 0 }, field: 'maxHeightRatio' },
        { input: { ...base, maxHeightRatio: -0.2 }, field: 'maxHeightRatio' },
        { input: { ...base, maxHeightRatio: 1.01 }, field: 'maxHeightRatio' },
        { input: { ...base, maxHeightRatio: Number.POSITIVE_INFINITY }, field: 'maxHeightRatio' },
      ];

      for (const c of badCases) {
        const res = policy.computeAnchoredPopoverLayout(c.input);
        expect(res.ok, c.field).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
          expect(res.error.field).toBe(c.field);
        }
      }

      const boundaryOk = policy.computeAnchoredPopoverLayout({
        ...base,
        marginPx: 0,
        gapPx: 0,
        maxHeightRatio: 1,
      });
      expect(boundaryOk.ok).toBe(true);
    });

    it('[Falsification #2] D33-V27-F03: maintains strict viewport containment even on tiny 20x20 / 10x10 / 320x480 viewports', () => {
      const tinyCases: readonly AnchoredPopoverLayoutInput[] = [
        {
          triggerRect: { left: 5, top: 5, width: 10, height: 10 },
          popoverSize: { width: 300, height: 300 },
          viewport: { width: 20, height: 20 },
          preferredPlacement: 'bottom-start',
          marginPx: 8,
        },
        {
          triggerRect: { left: 2, top: 2, width: 6, height: 6 },
          popoverSize: { width: 300, height: 300 },
          viewport: { width: 10, height: 10 },
          preferredPlacement: 'top-end',
          marginPx: 8,
        },
        {
          triggerRect: { left: 280, top: 440, width: 40, height: 40 },
          popoverSize: { width: 360, height: 500 },
          viewport: { width: 320, height: 480 },
          preferredPlacement: 'bottom-end',
        },
      ];

      for (const input of tinyCases) {
        const res = policy.computeAnchoredPopoverLayout(input);
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        const effectiveW = Math.min(input.popoverSize.width, res.value.maxWidth);
        const effectiveH = Math.min(input.popoverSize.height, res.value.maxHeight);
        expect(res.value.maxWidth).toBeGreaterThanOrEqual(1);
        expect(res.value.maxHeight).toBeGreaterThanOrEqual(1);
        expect(res.value.left).toBeGreaterThanOrEqual(0);
        expect(res.value.left + effectiveW).toBeLessThanOrEqual(input.viewport.width);
        expect(res.value.top).toBeGreaterThanOrEqual(0);
        expect(res.value.top + effectiveH).toBeLessThanOrEqual(input.viewport.height);
      }
    });

    it('[Falsification #2/#10] D33-V27-F04: strictly clamps offscreen triggers and oversized 2000x2000 popovers inside viewport', () => {
      const offscreenTriggers = [
        { left: -500, top: -300, width: 40, height: 40 },
        { left: 3000, top: 2000, width: 40, height: 40 },
      ];
      for (const triggerRect of offscreenTriggers) {
        const res = policy.computeAnchoredPopoverLayout({
          triggerRect,
          popoverSize: { width: 2000, height: 2000 },
          viewport: { width: 1280, height: 800 },
          preferredPlacement: 'bottom-start',
        });
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        const effectiveW = Math.min(2000, res.value.maxWidth);
        const effectiveH = Math.min(2000, res.value.maxHeight);
        expect(res.value.left).toBeGreaterThanOrEqual(0);
        expect(res.value.left + effectiveW).toBeLessThanOrEqual(1280);
        expect(res.value.top).toBeGreaterThanOrEqual(0);
        expect(res.value.top + effectiveH).toBeLessThanOrEqual(800);
      }
    });

    it('[Falsification #2] D33-V27-F05: handles flip tie-break without redundant flip and falls back to globalMaxHeight when both sides < 96px', () => {
      // Exact tie: viewport 400, trigger top 180 height 40 -> above = 180 - 8 - 4 = 168, below = 400 - 220 - 8 - 4 = 168
      const tieRes = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 100, top: 180, width: 80, height: 40 },
        popoverSize: { width: 220, height: 220 },
        viewport: { width: 1280, height: 400 },
        preferredPlacement: 'bottom-start',
      });
      expect(tieRes.ok).toBe(true);
      if (tieRes.ok) {
        expect(tieRes.value.flippedVertically).toBe(false);
        expect(tieRes.value.resolvedPlacement).toBe('bottom-start');
      }

      // Strictly larger opposite side triggers flip
      const flipRes = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 100, top: 181, width: 80, height: 40 },
        popoverSize: { width: 220, height: 220 },
        viewport: { width: 1280, height: 400 },
        preferredPlacement: 'bottom-start',
      });
      expect(flipRes.ok).toBe(true);
      if (flipRes.ok) {
        expect(flipRes.value.flippedVertically).toBe(true);
        expect(flipRes.value.resolvedPlacement).toBe('top-start');
      }

      // Both sides < 96px (viewport height 200, trigger top 80 height 40 -> above=68, below=68) -> maxHeight falls back to globalMaxHeight=140
      const narrowBoth = policy.computeAnchoredPopoverLayout({
        triggerRect: { left: 100, top: 80, width: 80, height: 40 },
        popoverSize: { width: 220, height: 200 },
        viewport: { width: 1280, height: 200 },
        preferredPlacement: 'bottom-start',
      });
      expect(narrowBoth.ok).toBe(true);
      if (narrowBoth.ok) {
        expect(narrowBoth.value.maxHeight).toBe(
          Math.floor(200 * POPOVER_MAX_VIEWPORT_HEIGHT_RATIO),
        );
        expect(narrowBoth.value.top + narrowBoth.value.maxHeight).toBeLessThanOrEqual(200);
      }
    });
  });
});
