import {
  AlertTriangle,
  ArrowLeftRight,
  Clock,
  Edit3,
  Network,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import type { EntityKind } from '../domain/common/contracts';
import { createWorkspaceFlowAndWindowPolicy } from '../domain/config/workspaceFlowAndWindowPolicy';
import {
  ACTOR_DISPLAY_MODE_CATALOG,
  type ActorGraphicalDisplayMode,
  type CatalogOption,
  GRAPH_EDGE_KIND_CATALOG,
  GRAPH_NODE_KIND_CATALOG,
  TIMELINE_DISPLAY_MODE_CATALOG,
  TIMELINE_SWIMLANE_GROUP_BY_CATALOG,
  type TimelineDisplayMode,
  type TimelineSwimlaneGroupBy,
  WORKSPACE_PREF_STORAGE_KEYS,
} from '../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { DataScope, GraphEdge, GraphNode, LegalDeadline } from '../domain/contracts';
import { createNodeMultiPerspectiveLayoutEngine } from '../domain/graph/nodeMultiPerspectiveLayoutEngine';
import type {
  PerspectiveNodeKind,
  TimelineZoomGranularity,
} from '../domain/graph/nodeMultiPerspectiveLayoutEngine.contract';
import { orgAndRelationChartEngine } from '../domain/graph/orgAndRelationChartEngine';
import type {
  ActorNodeRecord,
  ActorRelationRecord,
} from '../domain/graph/orgAndRelationChartEngine.contract';
import type { ActorGraphicalSheetKind } from '../domain/graph/workspaceSheetEngine.contract';
import { pseudonymMappingEngine } from '../domain/privacy/pseudonymMappingEngine';
import type { WorkspaceSubTabId } from '../domain/search/vaultSearchIndexEngine.contract';
import { legalDeadlineEngine } from '../domain/timeline/legalDeadlineEngine';
import type { ActorRecord } from '../store/contracts';
import {
  browserTextSheetRasterizerPort,
  createCourtPdfExportAdapter,
  defaultBrowserOcrAndPdfInspectAdapter,
  triggerBrowserDownload,
} from '../store/runtime/uiAdapterBridge';
import { useVault } from '../store/vaultStore';
import { BacklinkInspectorPanel } from './BacklinkInspectorPanel';
import {
  buildActiveActorMap,
  buildActorPerspectiveInputsFromCase,
  buildPerspectiveInputsFromCase,
  TIMELINE_GRANULARITY_CATALOG,
} from './graph/nodeGraphViewMappers';
import { ORG_EDGE_KIND_CATALOG } from './modeless/entityDraftMappers';
import { useModelessWindows } from './modeless/ModelessWindowContext';
import {
  UiBadge,
  UiButton,
  UiEmptyState,
  type UiGlobalMessageTone,
  UiIconButton,
  UiListRow,
  UiNoticeBanner,
  UiSegmentedTabs,
  UiSelect,
  UiSurfaceCard,
  UiTextArea,
  UiTextField,
} from './primitives';
import { ActorRelationPerspectiveView } from './pure/ActorRelationPerspectiveView';
import type { ActorOrgChartExportFormat } from './pure/actorRelationPerspectiveView.contract';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import { TimelinePerspectiveView } from './pure/TimelinePerspectiveView';
import type {
  TimelinePerspectiveSheetKind,
  TimelineZoomRange,
} from './pure/timelinePerspectiveView.contract';

const sharedPerspectiveEngine = createNodeMultiPerspectiveLayoutEngine();
const sharedFlowPolicy = createWorkspaceFlowAndWindowPolicy();

function readStoredTimelineDisplayMode(): TimelineDisplayMode {
  if (typeof window === 'undefined') return 'swimlane-gantt';
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PREF_STORAGE_KEYS.TIMELINE_DISPLAY_MODE);
    return TIMELINE_DISPLAY_MODE_CATALOG.some((o) => o.value === raw)
      ? (raw as TimelineDisplayMode)
      : 'swimlane-gantt';
  } catch {
    return 'swimlane-gantt';
  }
}

function readStoredTimelineSwimlaneGroupBy(): TimelineSwimlaneGroupBy {
  if (typeof window === 'undefined') return 'actor';
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PREF_STORAGE_KEYS.TIMELINE_SWIMLANE_GROUP_BY);
    return TIMELINE_SWIMLANE_GROUP_BY_CATALOG.some((o) => o.value === raw)
      ? (raw as TimelineSwimlaneGroupBy)
      : 'actor';
  } catch {
    return 'actor';
  }
}

function readStoredActorDisplayMode(): ActorGraphicalDisplayMode {
  if (typeof window === 'undefined') return 'org-chart-svg';
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PREF_STORAGE_KEYS.ACTOR_DISPLAY_MODE);
    return ACTOR_DISPLAY_MODE_CATALOG.some((o) => o.value === raw)
      ? (raw as ActorGraphicalDisplayMode)
      : 'org-chart-svg';
  } catch {
    return 'org-chart-svg';
  }
}

function toTimelineSheetKind(mode: TimelineDisplayMode): TimelinePerspectiveSheetKind {
  switch (mode) {
    case 'vertical-split':
      return 'timeline-vertical';
    case 'compact-list':
      return 'timeline-list';
    default:
      return 'timeline-swimlane';
  }
}

function toActorSheetKind(mode: ActorGraphicalDisplayMode): ActorGraphicalSheetKind {
  switch (mode) {
    case 'sociogram-svg':
      return 'actor-sociogram';
    case 'ego-network-svg':
      return 'actor-ego-network';
    case 'heatmap-matrix':
      return 'actor-heatmap';
    default:
      return 'actor-org-chart';
  }
}

const EDGE_TYPE_LABELS: Readonly<Record<GraphEdge['type'], string>> = Object.fromEntries(
  GRAPH_EDGE_KIND_CATALOG.map((o) => [o.value, o.label]),
) as Record<GraphEdge['type'], string>;

const DATA_SCOPE_CATALOG: readonly CatalogOption<DataScope>[] = [
  { value: 'case', label: 'この事案専用（Case Key）' },
  { value: 'global', label: '全事案共通（GLK）' },
] as const;

function resolveEntityKindFromRefId(refId: string): GraphNode['type'] | null {
  if (refId.startsWith('EVT-')) return 'fact';
  if (refId.startsWith('CTX-')) return 'context';
  if (refId.startsWith('CLM-')) return 'claim';
  if (refId.startsWith('E-')) return 'evidence';
  if (refId.startsWith('DOC-')) return 'document';
  if (refId.startsWith('MSG-')) return 'message';
  if (refId.startsWith('AGR-')) return 'agreement';
  if (refId.startsWith('TX-')) return 'transaction';
  if (refId.startsWith('DDL-')) return 'deadline';
  if (refId.startsWith('ACT-')) return 'actor';
  if (refId.startsWith('LAW-')) return 'law';
  return null;
}

function parsePeriodLabel(periodLabel?: string): {
  readonly validFromYmd?: string;
  readonly validToYmd?: string;
} {
  if (!periodLabel) return {};
  const [fromRaw, toRaw] = periodLabel.split(/[〜~]/);
  const validFromYmd = fromRaw?.trim() || undefined;
  const validToYmd = toRaw?.trim() || undefined;
  return { validFromYmd, validToYmd };
}

const ACTOR_KIND_OPTIONS: readonly CatalogOption<ActorRecord['kind']>[] = [
  { value: 'unset', label: '未分類（後で分類・AI判定可）' },
  { value: 'person', label: '個人' },
  { value: 'organization', label: '法人・会社・団体' },
  { value: 'department', label: '部署・店舗・支店' },
  { value: 'public-agency', label: '官公庁・裁判所・自治体' },
  { value: 'professional', label: '専門家（弁護士・医師等）' },
  { value: 'account-anonymous', label: 'オンラインアカウント・匿名' },
  { value: 'other', label: 'その他' },
];

const DEADLINE_CATEGORY_OPTIONS: readonly CatalogOption<LegalDeadline['category']>[] = [
  { value: 'unset', label: '未分類（後で分類・AI判定可）' },
  { value: 'notice-response', label: '回答・催告期限' },
  { value: 'payment-due', label: '支払・履行期限' },
  { value: 'statute-of-limitations', label: '消滅時効' },
  { value: 'exclusion-period', label: '除斥期間' },
  { value: 'cooling-off', label: 'クーリング・オフ' },
  { value: 'contract-cancellation', label: '契約解除・更新期限' },
  { value: 'submission', label: '書面提出期限' },
  { value: 'court-date', label: '裁判・調停期日' },
  { value: 'appeal', label: '控訴・異議申立期限' },
  { value: 'other', label: 'その他期限' },
];

export interface TimelinePersonOrgViewProps {
  readonly sheetMode?: 'timeline-deadlines' | 'actor-dossier' | null;
  readonly focusedEntityId?: string | null;
  readonly focusedSubTab?: WorkspaceSubTabId | 'person-view' | 'org' | null;
  readonly focusSeq?: number;
  readonly requestedFormat?: ActorOrgChartExportFormat;
  readonly onJumpToGraph?: (refId: string) => void;
  readonly onNotifyMessage?: (tone: UiGlobalMessageTone, message: string) => void;
}

export const TimelinePersonOrgView: React.FC<TimelinePersonOrgViewProps> = ({
  sheetMode = null,
  focusedEntityId,
  focusedSubTab,
  focusSeq,
  requestedFormat,
  onJumpToGraph,
  onNotifyMessage,
}) => {
  const {
    activeCase,
    globalData,
    livePseudonymMode,
    maskText,
    getCurrentIso,
    runTrackedTask,
    requestConfirmation,
    updateEntityTemporalExpression,
    addLegalDeadline,
    addActor,
    addGraphEdge,
    deleteGraphEdge,
    migrateActorBidirectional,
    setCaseActorOverride,
    transitionEntityTrashState,
  } = useVault();

  const browserCourtPdfAdapter = useMemo(
    () =>
      createCourtPdfExportAdapter({
        textSheetRasterizer: browserTextSheetRasterizerPort,
      }),
    [],
  );

  const { openWindow } = useModelessWindows();

  const [subTab, setSubTab] = useState<'timeline' | 'actors' | 'person-view' | 'org'>(() =>
    sheetMode === 'actor-dossier' ? 'person-view' : 'timeline',
  );
  const [dossierTab, setDossierTab] = useState<'person-view' | 'actors'>('person-view');
  const [selectedTimelineNodeId, setSelectedTimelineNodeId] = useState<string | null>(null);
  const [sharedGranularity, setSharedGranularity] = useState<TimelineZoomGranularity>('month');
  const [sharedTimelineKinds, setSharedTimelineKinds] = useState<readonly PerspectiveNodeKind[]>(
    [],
  );
  const [sharedTimelineActorId, setSharedTimelineActorId] = useState<string | null>(null);
  const [sharedTimelineQuery, setSharedTimelineQuery] = useState('');
  const [sharedPinnedCollapsed, setSharedPinnedCollapsed] = useState(false);
  const [sharedActorDisplayMode] = useState<ActorGraphicalDisplayMode>(readStoredActorDisplayMode);
  const [sharedTimelineDisplayMode] = useState<TimelineDisplayMode>(readStoredTimelineDisplayMode);
  const [sharedSwimlaneGroupBy, setSharedSwimlaneGroupBy] = useState<TimelineSwimlaneGroupBy>(
    readStoredTimelineSwimlaneGroupBy,
  );
  const [sharedTimelineZoomRange, setSharedTimelineZoomRange] = useState<TimelineZoomRange>({
    startRatio: 0,
    endRatio: 1,
  });
  const [sharedCollapsedBranchIds, setSharedCollapsedBranchIds] = useState<readonly string[]>([]);
  const [sharedActorSearchQuery, setSharedActorSearchQuery] = useState('');

  // Dedicated panel toggles
  const [deadlineFormOpen, setDeadlineFormOpen] = useState(false);
  const [actorFormOpen, setActorFormOpen] = useState(false);
  const [orgFormOpen, setOrgFormOpen] = useState(false);

  // Deadline form
  const [ddlTitle, setDdlTitle] = useState('');
  const [ddlDate, setDdlDate] = useState('');
  const [ddlCategory, setDdlCategory] = useState<LegalDeadline['category']>('unset');
  const [ddlStartRef, setDdlStartRef] = useState('');
  const [ddlLawRef, setDdlLawRef] = useState('');

  // Actor form
  const [actorScope, setActorScope] = useState<DataScope>('case');
  const [actorKind, setActorKind] = useState<ActorRecord['kind']>('person');
  const [actorReal, setActorReal] = useState('');
  const [actorAlias, setActorAlias] = useState('');
  const [actorRole, setActorRole] = useState('');
  const [actorBankAccountMemo, setActorBankAccountMemo] = useState('');
  const [actorNotes, setActorNotes] = useState('');
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [selectedPersonId, setSelectedPersonId] = useState<string>('');
  const [overrideEditingActorId, setOverrideEditingActorId] = useState<string | null>(null);
  const [overrideAliasInput, setOverrideAliasInput] = useState('');
  const [overrideRoleInput, setOverrideRoleInput] = useState('');
  const [overrideFeedback, setOverrideFeedback] = useState<string | null>(null);

  // Org chart export, direct relation registration & PNG/PDF export
  const [mermaidPreview, setMermaidPreview] = useState<string | null>(null);
  const [orgFromActorId, setOrgFromActorId] = useState('');
  const [orgToActorId, setOrgToActorId] = useState('');
  const [orgEdgeType, setOrgEdgeType] = useState<'hierarchy' | 'relation' | 'money-flow'>(
    'relation',
  );
  const [orgEdgeLabel, setOrgEdgeLabel] = useState('');
  const [orgValidFromYmd, setOrgValidFromYmd] = useState('');
  const [orgValidToYmd, setOrgValidToYmd] = useState('');
  const [orgBasisRefs, setOrgBasisRefs] = useState('');
  const [orgFormError, setOrgFormError] = useState<string | null>(null);
  const [orgExportError, setOrgExportError] = useState<string | null>(null);
  const [orgExportBusy, setOrgExportBusy] = useState(false);

  const notify = (tone: UiGlobalMessageTone, message: string) => {
    onNotifyMessage?.(tone, message);
  };

  useEffect(() => {
    if (!focusedEntityId && !focusedSubTab) return;
    const behavior: ScrollBehavior = focusSeq && focusSeq > 0 ? 'smooth' : 'auto';
    if (sheetMode === 'actor-dossier') {
      if (focusedSubTab === 'actors') {
        setDossierTab('actors');
      } else {
        setDossierTab('person-view');
        if (focusedEntityId) setSelectedPersonId(focusedEntityId);
      }
    } else if (!sheetMode) {
      if (focusedSubTab === 'org') {
        setSubTab('org');
      } else if (focusedSubTab === 'person-view') {
        setSubTab('person-view');
        if (focusedEntityId) setSelectedPersonId(focusedEntityId);
      } else if (
        focusedSubTab === 'timeline' ||
        focusedSubTab === 'deadlines' ||
        focusedEntityId?.startsWith('EVT-') ||
        focusedEntityId?.startsWith('DDL-')
      ) {
        setSubTab('timeline');
      } else if (focusedSubTab === 'actors' || focusedEntityId?.startsWith('ACT-')) {
        setSubTab('person-view');
        if (focusedEntityId) setSelectedPersonId(focusedEntityId);
      }
    }
    if (!focusedEntityId) return;
    const timer = window.setTimeout(() => {
      const target = document.querySelector(`[data-entity-id="${CSS.escape(focusedEntityId)}"]`);
      target?.scrollIntoView({ behavior, block: 'center' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusedEntityId, focusedSubTab, focusSeq, sheetMode]);

  const allActors = useMemo(
    () => [
      ...globalData.actors.filter((a) => !a.softDeleted),
      ...(activeCase?.actors ?? []).filter((a) => !a.softDeleted),
    ],
    [globalData.actors, activeCase],
  );

  const resolvedActorMap = useMemo(() => {
    const map = new Map<
      string,
      {
        readonly effectiveAliasName: string;
        readonly effectiveRoleLabel: string;
        readonly hasAliasOverride: boolean;
        readonly hasRoleOverride: boolean;
      }
    >();
    const overrides = activeCase?.actorOverrides ?? {};
    for (const a of allActors) {
      const ov = a.scope === 'global' ? overrides[a.id] : undefined;
      const res = pseudonymMappingEngine.resolveActorCaseOverride({
        actorId: a.id,
        realName: a.realName,
        globalAliasName: a.aliasName,
        globalRoleLabel: a.roleLabel,
        caseAliasNameOverride: ov?.aliasNameOverride,
        caseRoleLabelOverride: ov?.roleLabelOverride,
      });
      if (res.ok) {
        map.set(a.id, res.value);
      } else {
        map.set(a.id, {
          effectiveAliasName: a.aliasName,
          effectiveRoleLabel: a.roleLabel,
          hasAliasOverride: false,
          hasRoleOverride: false,
        });
      }
    }
    return map;
  }, [allActors, activeCase?.actorOverrides]);

  const actorSelectOptions = useMemo<readonly CatalogOption<string>[]>(() => {
    if (allActors.length === 0) {
      return [{ value: '', label: '人物未登録' }];
    }
    return allActors.map((a) => {
      const eff = resolvedActorMap.get(a.id);
      const displayName = livePseudonymMode ? (eff?.effectiveAliasName ?? a.aliasName) : a.realName;
      return {
        value: a.id,
        label: `${a.id} · ${displayName} (${eff?.effectiveRoleLabel ?? a.roleLabel})`,
      };
    });
  }, [allActors, resolvedActorMap, livePseudonymMode]);

  const orgActorSelectOptions = useMemo<readonly CatalogOption<string>[]>(
    () => [
      { value: '', label: 'アクターを選択' },
      ...allActors.map((a) => {
        const eff = resolvedActorMap.get(a.id);
        const displayName = livePseudonymMode
          ? (eff?.effectiveAliasName ?? a.aliasName)
          : a.realName;
        return {
          value: a.id,
          label: `${a.id} · ${displayName}`,
        };
      }),
    ],
    [allActors, resolvedActorMap, livePseudonymMode],
  );

  const orgAudit = useMemo(() => {
    if (!activeCase) return null;
    const actorNodes = allActors.map((a, idx) => {
      const eff = resolvedActorMap.get(a.id);
      return {
        id: a.id,
        type: 'actor' as const,
        refId: a.id,
        label: livePseudonymMode ? (eff?.effectiveAliasName ?? a.aliasName) : a.realName,
        x: 40 + (idx % 3) * 230,
        y: 48 + Math.floor(idx / 3) * 116,
      };
    });
    const orgEdges = activeCase.graphEdges.filter(
      (e) => e.type === 'hierarchy' || e.type === 'relation' || e.type === 'money-flow',
    );
    const parentByChild = new Map<string, string>();
    for (const edge of orgEdges) {
      if (edge.type === 'hierarchy' && !parentByChild.has(edge.targetId)) {
        parentByChild.set(edge.targetId, edge.sourceId);
      }
    }
    const d18Actors: ActorNodeRecord[] = allActors.map((a) => {
      const eff = resolvedActorMap.get(a.id);
      return {
        actorId: a.id,
        displayName: livePseudonymMode ? (eff?.effectiveAliasName ?? a.aliasName) : a.realName,
        kind: a.kind === 'person' ? 'person' : 'organization',
        roleTitle: eff?.effectiveRoleLabel ?? a.roleLabel,
        parentOrgActorId: parentByChild.get(a.id) ?? null,
      };
    });
    const d18Relations: ActorRelationRecord[] = orgEdges.map((ed) => {
      const period = parsePeriodLabel(ed.periodLabel);
      return {
        relationId: ed.id,
        fromActorId: ed.sourceId,
        toActorId: ed.targetId,
        relationType: maskText(ed.label || ed.type),
        validFromYmd: period.validFromYmd,
        validToYmd: period.validToYmd,
        basisEntityIds: ed.basisRefs,
      };
    });
    const d18Audit = orgAndRelationChartEngine.auditOrgAndRelations(d18Actors, d18Relations);
    const warningsSet = new Set<string>(d18Audit.ok ? d18Audit.value.warnings : []);
    return {
      nodes: actorNodes,
      edges: orgEdges,
      d18Actors,
      d18Relations,
      warnings: [...warningsSet],
    };
  }, [activeCase, allActors, livePseudonymMode, resolvedActorMap, maskText]);

  const exportChartMode: 'org-hierarchy' | 'actor-network' =
    sharedActorDisplayMode === 'org-chart-svg' ? 'org-hierarchy' : 'actor-network';

  const activeDeadlines = useMemo(
    () => (activeCase?.deadlines ?? []).filter((d) => !d.softDeleted),
    [activeCase?.deadlines],
  );

  const todayYmd = useMemo(() => getCurrentIso().slice(0, 10), [getCurrentIso]);

  const sharedActiveNodes = useMemo(
    () => (activeCase?.graphNodes ?? []).filter((n) => n.softDeleted !== true),
    [activeCase?.graphNodes],
  );
  const sharedActiveNodeIds = useMemo(
    () => new Set(sharedActiveNodes.map((n) => n.id)),
    [sharedActiveNodes],
  );
  const sharedActiveEdges = useMemo(
    () =>
      (activeCase?.graphEdges ?? []).filter(
        (e) => sharedActiveNodeIds.has(e.sourceId) && sharedActiveNodeIds.has(e.targetId),
      ),
    [activeCase?.graphEdges, sharedActiveNodeIds],
  );
  const sharedActorMap = useMemo(() => {
    if (!activeCase) return new Map();
    return buildActiveActorMap(activeCase, globalData, livePseudonymMode, maskText);
  }, [activeCase, globalData, livePseudonymMode, maskText]);
  const sharedPerspectiveInputs = useMemo(() => {
    if (!activeCase) return { nodes: [], edges: [], summaryByNodeId: new Map<string, string>() };
    return buildPerspectiveInputsFromCase({
      activeCase,
      nodes: sharedActiveNodes,
      edges: sharedActiveEdges,
      maskText,
      todayYmd,
      edgeKindLabelMap: EDGE_TYPE_LABELS,
      includeUnplacedRecords: true,
    });
  }, [activeCase, sharedActiveNodes, sharedActiveEdges, maskText, todayYmd]);

  const sharedTimelineVm = useMemo(() => {
    const res = sharedPerspectiveEngine.projectTimelinePerspectiveViewModel({
      nodes: sharedPerspectiveInputs.nodes,
      edges: sharedPerspectiveInputs.edges,
      granularity: sharedGranularity,
      filterKinds: sharedTimelineKinds,
      filterActorId: sharedTimelineActorId,
      searchQuery: sharedTimelineQuery,
    });
    return res.ok ? res.value : null;
  }, [
    sharedPerspectiveInputs.nodes,
    sharedPerspectiveInputs.edges,
    sharedGranularity,
    sharedTimelineKinds,
    sharedTimelineActorId,
    sharedTimelineQuery,
  ]);

  const sharedTemporalAnchorOptions = useMemo(() => {
    const kindLabelMap = new Map(GRAPH_NODE_KIND_CATALOG.map((o) => [o.value, o.label]));
    const seen = new Set<string>();
    const options: Array<{
      readonly refId: string;
      readonly title: string;
      readonly kindLabel: string;
      readonly dateSummary: string | null;
    }> = [];
    for (const node of sharedPerspectiveInputs.nodes) {
      if (node.kind === 'actor' || node.kind === 'law') continue;
      if (seen.has(node.refId)) continue;
      seen.add(node.refId);
      options.push({
        refId: node.refId,
        title: node.label,
        kindLabel: kindLabelMap.get(node.kind) ?? node.kind,
        dateSummary: node.displayDateLabel ?? node.canonicalDateYmd ?? null,
      });
    }
    return options;
  }, [sharedPerspectiveInputs.nodes]);

  const perspectiveThemeTokens = useMemo(
    () => sharedFlowPolicy.resolvePerspectiveSvgThemeTokens(globalData.darkMode),
    [globalData.darkMode],
  );

  const sharedActorNamesById = useMemo<Readonly<Record<string, string>>>(() => {
    const map: Record<string, string> = {};
    for (const actor of sharedActorMap.values()) {
      map[actor.actorId] = actor.displayName;
    }
    return map;
  }, [sharedActorMap]);

  const sharedTimelineGraphicalLayout = useMemo(() => {
    if (!sharedTimelineVm) return null;
    const res = sharedPerspectiveEngine.computeGraphicalTimelineLayout({
      viewModel: sharedTimelineVm,
      edges: sharedPerspectiveInputs.edges,
      actorNamesById: sharedActorNamesById,
      swimlaneGroupBy: sharedSwimlaneGroupBy,
      todayYmd,
      zoomStartRatio: sharedTimelineZoomRange.startRatio,
      zoomEndRatio: sharedTimelineZoomRange.endRatio,
    });
    return res.ok ? res.value : null;
  }, [
    sharedTimelineVm,
    sharedPerspectiveInputs.edges,
    sharedActorNamesById,
    sharedSwimlaneGroupBy,
    todayYmd,
    sharedTimelineZoomRange,
  ]);

  const sharedActorPerspectiveVm = useMemo(() => {
    if (!activeCase) return null;
    const actorInputs = buildActorPerspectiveInputsFromCase(
      activeCase,
      sharedActorMap,
      sharedActiveEdges,
    );
    const res = sharedPerspectiveEngine.projectActorRelationPerspectiveViewModel({
      actors: actorInputs,
      nodes: sharedPerspectiveInputs.nodes,
      edges: sharedPerspectiveInputs.edges,
      selectedActorId: selectedPersonId || null,
    });
    return res.ok ? res.value : null;
  }, [activeCase, sharedActorMap, sharedActiveEdges, sharedPerspectiveInputs, selectedPersonId]);

  const sharedActorGraphicalLayout = useMemo(() => {
    if (!sharedActorPerspectiveVm) return null;
    const res = sharedPerspectiveEngine.computeGraphicalActorRelationLayout({
      viewModel: sharedActorPerspectiveVm,
      collapsedBranchIds: sharedCollapsedBranchIds,
      selectedActorId: selectedPersonId || null,
    });
    return res.ok ? res.value : null;
  }, [sharedActorPerspectiveVm, sharedCollapsedBranchIds, selectedPersonId]);

  const evaluatedDeadlines = useMemo(() => {
    if (activeDeadlines.length === 0) return new Map();
    const mapped = activeDeadlines.map((d) => ({
      deadlineId: d.id,
      title: d.title,
      category:
        d.category === 'statute-of-limitations'
          ? ('statute-of-limitations' as const)
          : d.category === 'court-date'
            ? ('court-hearing' as const)
            : d.category === 'appeal'
              ? ('submission-due' as const)
              : ('notice-response' as const),
      dueDateYmd: d.dueDateYmd,
      triggerEntityId: d.originEventId,
      basisLawId: d.lawRef,
      completed: false,
    }));
    const res = legalDeadlineEngine.evaluateDeadlines(mapped, todayYmd);
    if (!res.ok) return new Map();
    return new Map(res.value.map((e) => [e.deadlineId, e]));
  }, [activeDeadlines, todayYmd]);

  const selectedPerson = useMemo(
    () => allActors.find((a) => a.id === selectedPersonId) ?? allActors[0] ?? null,
    [allActors, selectedPersonId],
  );

  const personDossier = useMemo(() => {
    if (!activeCase || !selectedPerson) return null;
    const matchText = (t: string) =>
      t.includes(selectedPerson.id) ||
      t.includes(selectedPerson.realName) ||
      t.includes(selectedPerson.aliasName) ||
      selectedPerson.chatAliases.some((al) => al && t.includes(al));

    const events = activeCase.timelineEvents.filter(
      (e) =>
        !e.softDeleted &&
        (e.involvedActorIds.includes(selectedPerson.id) ||
          e.linkedRefs.includes(selectedPerson.id) ||
          matchText(e.title) ||
          matchText(e.description)),
    );
    const messages = activeCase.messages.filter(
      (m) => m.actorId === selectedPerson.id || matchText(m.senderRaw) || matchText(m.body),
    );
    const agreements = activeCase.agreements.filter(
      (a) =>
        !a.softDeleted &&
        (a.payerActorId === selectedPerson.id ||
          a.payeeActorId === selectedPerson.id ||
          matchText(a.title)),
    );
    const transactions = activeCase.transactions.filter(
      (t) =>
        !t.softDeleted &&
        (t.payerActorId === selectedPerson.id ||
          t.payeeActorId === selectedPerson.id ||
          matchText(t.memo ?? '')),
    );
    const evidences = activeCase.evidences.filter(
      (e) => !e.softDeleted && (matchText(e.title) || matchText(e.ocrText)),
    );
    const documents = activeCase.documents.filter(
      (d) =>
        !d.softDeleted &&
        (d.linkedRefs.includes(selectedPerson.id) || matchText(d.title) || matchText(d.content)),
    );
    const claims = (activeCase.claims ?? []).filter(
      (c) =>
        !c.softDeleted &&
        (c.linkedRefs.includes(selectedPerson.id) || matchText(c.title) || matchText(c.statement)),
    );
    const edges = activeCase.graphEdges.filter(
      (edge) => edge.sourceId === selectedPerson.id || edge.targetId === selectedPerson.id,
    );

    const linkedEntityIdsByKind: Readonly<Record<EntityKind, readonly string[]>> = {
      evidence: evidences.map((e) => e.id),
      document: documents.map((d) => d.id),
      event: events.map((e) => e.id),
      context: [],
      message: messages.map((m) => m.id),
      agreement: agreements.map((a) => a.id),
      transaction: transactions.map((t) => t.id),
      actor: [selectedPerson.id],
      claim: claims.map((c) => c.claimId),
      law: [],
      deadline: [],
    };
    const d18Aggregated = orgAndRelationChartEngine.aggregateActorDossier(
      selectedPerson.id,
      allActors.map((a) => {
        const eff = resolvedActorMap.get(a.id);
        return {
          actorId: a.id,
          kind: a.kind === 'person' ? 'person' : 'organization',
          displayName: livePseudonymMode ? (eff?.effectiveAliasName ?? a.aliasName) : a.realName,
          roleTitle: eff?.effectiveRoleLabel ?? a.roleLabel,
        };
      }),
      edges.map((ed) => {
        const period = parsePeriodLabel(ed.periodLabel);
        return {
          relationId: ed.id,
          fromActorId: ed.sourceId,
          toActorId: ed.targetId,
          relationType: ed.label || ed.type,
          validFromYmd: period.validFromYmd,
          validToYmd: period.validToYmd,
          basisEntityIds: ed.basisRefs,
        };
      }),
      linkedEntityIdsByKind,
    );

    return {
      events,
      messages,
      agreements,
      transactions,
      evidences,
      documents,
      claims,
      edges,
      linkedCounts: d18Aggregated.ok ? d18Aggregated.value.linkedCounts : null,
    };
  }, [activeCase, selectedPerson, allActors, resolvedActorMap, livePseudonymMode]);

  if (!activeCase) return null;

  const openActorEditor = (actorId: string) => {
    openWindow({
      dedupeKey: `actor-editor:${actorId}`,
      kind: 'actor-editor',
      title: `人物・法人を編集 (${actorId})`,
      originRefId: actorId,
      preferredWidth: 520,
      preferredHeight: 520,
      payload: { editingActorId: actorId },
    });
  };

  const openEntityEditorForRef = (refId: string) => {
    const placed = sharedActiveNodes.find((n) => n.refId === refId || n.id === refId);
    if (placed) {
      openWindow({
        dedupeKey: `entity-full-editor:${placed.id}`,
        kind: 'entity-full-editor',
        title: `項目を編集 (${placed.refId})`,
        originNodeId: placed.id,
        originRefId: placed.refId,
        preferredWidth: 520,
        preferredHeight: 540,
        payload: { editingNodeId: placed.id },
      });
      return;
    }
    if (refId.startsWith('ACT-')) {
      openActorEditor(refId);
      return;
    }
    const entityKind = resolveEntityKindFromRefId(refId);
    if (!entityKind) return;
    openWindow({
      dedupeKey: `entity-full-editor:${refId}`,
      kind: 'entity-full-editor',
      title: `項目を編集 (${refId})`,
      originRefId: refId,
      preferredWidth: 520,
      preferredHeight: 540,
      payload: {
        editingEntityKind: entityKind,
        editingEntityRefId: refId,
      },
    });
  };

  const handleAddDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ddlTitle.trim() || !ddlDate) return;
    await addLegalDeadline({
      title: ddlTitle.trim(),
      dueDateYmd: ddlDate,
      category: ddlCategory,
      originEventId: ddlStartRef.trim() || undefined,
      lawRef: ddlLawRef.trim() || undefined,
    });
    setDdlTitle('');
    setDdlDate('');
    setDdlStartRef('');
    setDdlLawRef('');
    notify('success', '法的期限を登録しました。');
  };

  const handleAddActor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actorReal.trim() || !actorAlias.trim()) return;
    await addActor(actorScope, {
      kind: actorKind,
      realName: actorReal.trim(),
      aliasName: actorAlias.trim(),
      roleLabel: actorRole.trim() || '関係者',
      bankAccountMemo: actorBankAccountMemo.trim() || undefined,
      chatAliases: [],
      notes: actorNotes.trim(),
    });
    setActorReal('');
    setActorAlias('');
    setActorRole('');
    setActorBankAccountMemo('');
    setActorNotes('');
    notify('success', '人物・法人マスタを登録しました。');
  };

  const handleBidirectionalMigrate = (
    actorId: string,
    direction: 'case-to-global' | 'global-to-case',
  ) => {
    setMigrationError(null);
    requestConfirmation({
      title:
        direction === 'case-to-global'
          ? `人物 ${actorId} を「共通マスタ（GLK領域）」へ移設しますか？`
          : `人物 ${actorId} を「この事案専用（Case Key領域）」へ移設しますか？`,
      description:
        '暗号鍵領域を跨ぐ2フェーズ再暗号化移設を実行します。他事案から参照中の共通人物を直接移動しようとした場合は自動で保護ブロックされます。',
      confirmLabel: '2フェーズ移設を実行',
      onConfirm: async () => {
        const res = await migrateActorBidirectional({
          direction,
          actorId,
          targetCaseId: activeCase.id,
          forceCopyIfShared: false,
        });
        if (!res.ok) {
          if (res.error.code === 'MIGRATION_REFERENCED_BY_OTHER_CASES') {
            setMigrationError(
              `${res.error.message}（「安全コピー化」ボタンで共通を残したままコピーできます）`,
            );
          } else {
            setMigrationError(res.error.message);
          }
          notify('warn', res.error.message);
        } else {
          notify('success', '人物マスタの移設が完了しました。');
        }
      },
    });
  };

  const rasterizeCurrentOrgChartPng = async (): Promise<Uint8Array | null> => {
    if (!orgAudit) return null;
    const svgRes = orgAndRelationChartEngine.generateChartSvgMarkup(
      exportChartMode,
      orgAudit.d18Actors,
      orgAudit.d18Relations,
    );
    if (!svgRes.ok) {
      setOrgExportError(svgRes.error.message);
      return null;
    }
    const pngRes = await defaultBrowserOcrAndPdfInspectAdapter.rasterizeSvgToPng({
      svgMarkup: svgRes.value.svgMarkup,
      widthPx: Math.max(1200, svgRes.value.widthPx),
      heightPx: Math.max(680, svgRes.value.heightPx),
      backgroundHex: sharedFlowPolicy.resolveCanvasSvgThemeTokens(false).edgeLabelBackground,
    });
    if (!pngRes.ok) {
      setOrgExportError(pngRes.error.message);
      return null;
    }
    return pngRes.value.pngBytes;
  };

  const handleOrgChartExport = async (format: ActorOrgChartExportFormat) => {
    if (!orgAudit || !activeCase || orgAudit.d18Actors.length === 0) return;
    setOrgExportError(null);
    if (format === 'svg') {
      const svgRes = orgAndRelationChartEngine.generateChartSvgMarkup(
        exportChartMode,
        orgAudit.d18Actors,
        orgAudit.d18Relations,
      );
      if (!svgRes.ok) {
        setOrgExportError(svgRes.error.message);
        return;
      }
      triggerBrowserDownload(
        svgRes.value.svgMarkup,
        `shokoban_org_chart_${exportChartMode}.svg`,
        'image/svg+xml;charset=utf-8',
      );
      return;
    }
    if (format === 'mermaid') {
      const res = orgAndRelationChartEngine.generateChartExports(
        exportChartMode,
        orgAudit.d18Actors,
        orgAudit.d18Relations,
      );
      setMermaidPreview(
        res.ok
          ? `${res.value.mermaidCode}\n\n${res.value.markdownRelationTable}`
          : res.error.message,
      );
      return;
    }
    setOrgExportBusy(true);
    try {
      if (format === 'png') {
        await runTrackedTask('組織図・相関図 PNG 画像出力', async (setPct) => {
          setPct(35);
          const pngBytes = await rasterizeCurrentOrgChartPng();
          setPct(90);
          if (!pngBytes) return;
          triggerBrowserDownload(
            pngBytes,
            `shokoban_org_chart_${exportChartMode}.png`,
            'image/png',
          );
        });
        return;
      }
      await runTrackedTask('組織図・相関図 PDF 出力（日本語対応）', async (setPct) => {
        setPct(30);
        const pngBytes = await rasterizeCurrentOrgChartPng();
        if (!pngBytes) return;
        setPct(70);
        const actorNameById = new Map(orgAudit.d18Actors.map((a) => [a.actorId, a.displayName]));
        const pdfRes = await browserCourtPdfAdapter.generateChartPdf({
          title:
            exportChartMode === 'org-hierarchy' ? '事実ベース組織階層図' : '事実ベース人物相関図',
          subtitle: `事案: ${maskText(activeCase.title)} / 出力日: ${todayYmd}`,
          svgOrPngBytes: pngBytes,
          relationSummaryLines: orgAudit.d18Relations.map((rel) => {
            const fromLabel = actorNameById.get(rel.fromActorId) ?? rel.fromActorId;
            const toLabel = actorNameById.get(rel.toActorId) ?? rel.toActorId;
            const period =
              rel.validFromYmd || rel.validToYmd
                ? ` (${rel.validFromYmd ?? ''}〜${rel.validToYmd ?? ''})`
                : '';
            const basis =
              rel.basisEntityIds.length > 0
                ? `根拠: ${rel.basisEntityIds.join(', ')}`
                : '【要裏付け】';
            return `${rel.relationId}: ${fromLabel} → ${toLabel} [${rel.relationType}]${period} / ${basis}`;
          }),
        });
        setPct(95);
        if (!pdfRes.ok) {
          setOrgExportError(pdfRes.error.message);
          return;
        }
        triggerBrowserDownload(
          pdfRes.value,
          `shokoban_org_chart_${exportChartMode}.pdf`,
          'application/pdf',
        );
      });
    } finally {
      setOrgExportBusy(false);
    }
  };

  const timelineTotalCount = sharedTimelineVm
    ? sharedTimelineVm.totalItemCount
    : activeDeadlines.length;

  const renderDeadlinesPanel = () => (
    <UiSurfaceCard padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
          <span>法的期限・消滅時効・支払期日の管理 ({activeDeadlines.length}件)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <UiButton
            variant="primary"
            size="sm"
            leadingIcon={<Plus className="w-3.5 h-3.5" />}
            onClick={() =>
              openWindow({
                dedupeKey: 'add:deadline-quick-record',
                kind: 'deadline-quick-record',
                title: '法的期限を登録',
              })
            }
          >
            法的期限を登録
          </UiButton>
          <UiButton
            variant="secondary"
            size="sm"
            active={deadlineFormOpen}
            onClick={() => setDeadlineFormOpen((prev) => !prev)}
          >
            {deadlineFormOpen ? '簡易登録フォームを閉じる' : 'この場で期限を直接追加'}
          </UiButton>
        </div>
      </div>

      {deadlineFormOpen && (
        <form
          onSubmit={handleAddDeadline}
          className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
        >
          <div className="grid grid-cols-1 @[480px]:grid-cols-2 gap-2">
            <UiTextField
              type="date"
              required
              ariaLabel="期限日"
              value={ddlDate}
              onChange={setDdlDate}
            />
            <UiSelect
              ariaLabel="期限種別"
              value={ddlCategory}
              options={DEADLINE_CATEGORY_OPTIONS}
              onChange={setDdlCategory}
            />
          </div>
          <div className="grid grid-cols-1 @[480px]:grid-cols-2 gap-2">
            <UiTextField
              ariaLabel="起算イベントID"
              value={ddlStartRef}
              onChange={setDdlStartRef}
              placeholder="起算イベントID（例：EVT-...）"
            />
            <UiTextField
              ariaLabel="根拠法令ID"
              value={ddlLawRef}
              onChange={setDdlLawRef}
              placeholder="根拠法令ID（例：LAW-001）"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[200px]">
              <UiTextField
                required
                ariaLabel="期限名"
                value={ddlTitle}
                onChange={setDdlTitle}
                placeholder="期限名（例：内容証明の回答期限）"
              />
            </div>
            <UiButton type="submit" variant="primary" size="md">
              期限を登録
            </UiButton>
          </div>
        </form>
      )}

      {activeDeadlines.length === 0 ? (
        <UiEmptyState
          title="登録済みの法的期限はありません"
          description="消滅時効・内容証明の回答期限・裁判期日などがある場合は、法的期限を登録してカウントダウン管理できます。"
          actions={[
            {
              label: '法的期限を登録',
              primary: true,
              onClick: () =>
                openWindow({
                  dedupeKey: 'add:deadline-quick-record',
                  kind: 'deadline-quick-record',
                  title: '法的期限を登録',
                }),
            },
          ]}
        />
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {activeDeadlines.map((d) => {
            const evalInfo = evaluatedDeadlines.get(d.id);
            const urgencyTone =
              evalInfo?.urgency === 'overdue' || evalInfo?.urgency === 'critical-7d'
                ? 'danger'
                : evalInfo?.urgency === 'warning-30d'
                  ? 'warn'
                  : 'neutral';
            const isFocusedDdl = focusedEntityId === d.id;
            return (
              <div key={d.id} data-entity-id={d.id}>
                <UiListRow
                  selected={isFocusedDdl}
                  interactive
                  onDoubleClick={() => openEntityEditorForRef(d.id)}
                  contentSlot={
                    <div className="min-w-0 space-y-0.5">
                      <HumanFirstEntityTitle
                        title={maskText(d.title)}
                        entityId={d.id}
                        kindLabel="法的期限"
                        displayMode="compact"
                        showSubtleId={true}
                      />
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {d.dueDateYmd}
                        {d.originEventId ? ` · 起算: ${d.originEventId}` : ''}
                        {d.lawRef ? ` · 根拠: ${d.lawRef}` : ''}
                      </div>
                    </div>
                  }
                  trailingSlot={
                    <div className="flex items-center gap-1.5 shrink-0">
                      <UiBadge
                        tone={urgencyTone}
                        label={
                          evalInfo
                            ? evalInfo.remainingDays < 0
                              ? `${Math.abs(evalInfo.remainingDays)}日超過`
                              : `残 ${evalInfo.remainingDays}日`
                            : d.dueDateYmd
                        }
                      />
                      <UiButton
                        variant="secondary"
                        size="sm"
                        onClick={() => openEntityEditorForRef(d.id)}
                      >
                        編集
                      </UiButton>
                      <UiIconButton
                        variant="ghost"
                        size="sm"
                        ariaLabel={`${maskText(d.title)} をゴミ箱へ移動`}
                        icon={<Trash2 className="w-3.5 h-3.5 text-slate-500 hover:text-red-600" />}
                        onClick={() =>
                          requestConfirmation({
                            title: `法的期限「${maskText(d.title)}」をゴミ箱へ移動しますか？`,
                            description:
                              '論理削除としてゴミ箱へ移動します。いつでも統合ゴミ箱から復元できます。',
                            confirmLabel: 'ゴミ箱へ移動',
                            onConfirm: async () => {
                              await transitionEntityTrashState({
                                entityKind: 'deadline',
                                entityId: d.id,
                                action: 'move-to-trash',
                              });
                            },
                          })
                        }
                      />
                    </div>
                  }
                />
              </div>
            );
          })}
          <p className="pt-2 text-[11px] text-slate-500 dark:text-slate-400">
            ※
            時効・期限日数は一般的な目安です。中断・更新・完成猶予事由の法的判断は必ず弁護士へご確認ください。
          </p>
        </div>
      )}
    </UiSurfaceCard>
  );

  const renderActorsMasterPanel = () => (
    <div className="grid grid-cols-1 @[840px]:grid-cols-12 gap-5 items-start">
      {actorFormOpen && (
        <UiSurfaceCard padding="md" className="@[840px]:col-span-5">
          <form onSubmit={handleAddActor} className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-sm font-bold">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>人物・法人マスタを登録</span>
              </div>
              {allActors.length > 0 && (
                <UiButton variant="secondary" size="sm" onClick={() => setActorFormOpen(false)}>
                  閉じる
                </UiButton>
              )}
            </div>

            <div className="grid grid-cols-1 @[420px]:grid-cols-2 gap-2">
              <UiSelect
                ariaLabel="登録スコープ"
                value={actorScope}
                options={DATA_SCOPE_CATALOG}
                onChange={setActorScope}
              />
              <UiSelect
                ariaLabel="属性種別"
                value={actorKind}
                options={ACTOR_KIND_OPTIONS}
                onChange={setActorKind}
              />
            </div>

            <div className="grid grid-cols-1 @[420px]:grid-cols-2 gap-2">
              <UiTextField
                required
                ariaLabel="実名"
                value={actorReal}
                onChange={setActorReal}
                placeholder="実名（例：山田太郎）"
              />
              <UiTextField
                required
                ariaLabel="仮名"
                value={actorAlias}
                onChange={setActorAlias}
                placeholder="仮名（例：相手方A）"
              />
            </div>

            <UiTextField
              ariaLabel="立場・役割"
              value={actorRole}
              onChange={setActorRole}
              placeholder="中立的立場・役割（例：契約相手・仲介者・目撃者）"
            />
            <UiTextField
              ariaLabel="振込先口座メモ"
              value={actorBankAccountMemo}
              onChange={setActorBankAccountMemo}
              placeholder="振込先口座・金融機関メモ（任意・ライブ仮名保護対象）"
            />
            <UiTextArea
              rows={2}
              ariaLabel="備考・連絡先メモ"
              value={actorNotes}
              onChange={setActorNotes}
              placeholder="備考・連絡先メモ..."
            />
            <UiButton type="submit" variant="primary" size="md" fullWidth>
              人物マスタを暗号化登録（ライブ仮名辞書へ自動連動）
            </UiButton>
          </form>
        </UiSurfaceCard>
      )}

      <UiSurfaceCard
        padding="md"
        className={`${actorFormOpen ? '@[840px]:col-span-7' : '@[840px]:col-span-12'} space-y-3`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
            登録済み人物・法人マスタ（{allActors.length}件 · 双方向移設・事案別上書き対応）
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <UiButton
              variant="primary"
              size="sm"
              leadingIcon={<UserPlus className="w-3.5 h-3.5" />}
              onClick={() =>
                openWindow({
                  dedupeKey: 'actor-quick:actors',
                  kind: 'actor-quick-register',
                  title: '人物・法人を登録',
                })
              }
            >
              人物・法人を登録
            </UiButton>
            <UiButton
              variant="secondary"
              size="sm"
              active={actorFormOpen}
              onClick={() => setActorFormOpen((prev) => !prev)}
            >
              {actorFormOpen ? '詳細フォームを閉じる' : '詳細登録フォーム'}
            </UiButton>
          </div>
        </div>
        {migrationError && (
          <UiNoticeBanner
            tone="warn"
            message={migrationError}
            onDismiss={() => setMigrationError(null)}
          />
        )}
        {overrideFeedback && (
          <UiNoticeBanner
            tone="info"
            message={overrideFeedback}
            onDismiss={() => setOverrideFeedback(null)}
          />
        )}
        {allActors.length === 0 ? (
          <UiEmptyState
            title="人物・法人マスタが未登録です"
            description="関係者を登録すると、ライブ仮名辞書・関係マップ・人物ドシエへ自動連動します。"
            actions={[
              {
                label: '人物・法人を登録',
                primary: true,
                onClick: () =>
                  openWindow({
                    dedupeKey: 'actor-quick:actors',
                    kind: 'actor-quick-register',
                    title: '人物・法人を登録',
                  }),
              },
            ]}
          />
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {allActors.map((a) => {
              const eff = resolvedActorMap.get(a.id);
              const effectiveAlias = eff?.effectiveAliasName ?? a.aliasName;
              const effectiveRole = eff?.effectiveRoleLabel ?? a.roleLabel;
              const hasOverride = Boolean(eff?.hasAliasOverride || eff?.hasRoleOverride);
              const isEditingOverride = overrideEditingActorId === a.id;
              return (
                <div
                  key={a.id}
                  data-entity-id={a.id}
                  className={`py-3 space-y-2.5 ${
                    focusedEntityId === a.id
                      ? 'px-2 rounded-lg bg-sky-50/70 dark:bg-sky-950/40 ring-1 ring-brand'
                      : ''
                  }`}
                >
                  <div className="flex flex-col @[480px]:flex-row @[480px]:items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <HumanFirstEntityTitle
                        title={
                          livePseudonymMode
                            ? effectiveAlias
                            : `${a.realName}（仮名: ${effectiveAlias}）`
                        }
                        entityId={a.id}
                        kindLabel={a.scope === 'global' ? '共通' : '事案専用'}
                        displayMode="inline"
                        showSubtleId={true}
                      />
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {hasOverride
                          ? `${effectiveRole} · [この事案で個別上書き中]（共通既定: ${a.aliasName} / ${a.roleLabel}）`
                          : effectiveRole}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <UiButton
                        variant="secondary"
                        size="sm"
                        leadingIcon={<Edit3 className="w-3.5 h-3.5" />}
                        onClick={() => openActorEditor(a.id)}
                      >
                        編集
                      </UiButton>
                      <UiButton
                        variant="accent"
                        size="sm"
                        onClick={() => {
                          setSelectedPersonId(a.id);
                          if (sheetMode === 'actor-dossier') {
                            setDossierTab('person-view');
                          } else {
                            setSubTab('person-view');
                          }
                        }}
                      >
                        人物別ドシエ
                      </UiButton>
                      {onJumpToGraph && (
                        <UiButton variant="secondary" size="sm" onClick={() => onJumpToGraph(a.id)}>
                          マップで表示
                        </UiButton>
                      )}
                    </div>
                  </div>
                  <details className="text-[11px] text-slate-500">
                    <summary className="cursor-pointer select-none py-1 hover:text-slate-700 dark:hover:text-slate-300">
                      移設・事案別上書き・削除（GLK ⇄ Case Key）
                    </summary>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
                      {a.scope === 'global' && (
                        <UiButton
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setOverrideFeedback(null);
                            if (isEditingOverride) {
                              setOverrideEditingActorId(null);
                              return;
                            }
                            const currentOv = activeCase.actorOverrides?.[a.id];
                            setOverrideEditingActorId(a.id);
                            setOverrideAliasInput(currentOv?.aliasNameOverride ?? '');
                            setOverrideRoleInput(currentOv?.roleLabelOverride ?? '');
                          }}
                        >
                          {isEditingOverride ? '上書き編集を閉じる' : '事案別仮名・役割上書き'}
                        </UiButton>
                      )}
                      <UiButton
                        variant="secondary"
                        size="sm"
                        leadingIcon={<ArrowLeftRight className="w-3.5 h-3.5" />}
                        onClick={() =>
                          handleBidirectionalMigrate(
                            a.id,
                            a.scope === 'case' ? 'case-to-global' : 'global-to-case',
                          )
                        }
                      >
                        {a.scope === 'case' ? '共通へ昇格' : '事案別へ移設'}
                      </UiButton>
                      {a.scope === 'global' && (
                        <UiButton
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            void migrateActorBidirectional({
                              direction: 'global-to-case',
                              actorId: a.id,
                              targetCaseId: activeCase.id,
                              forceCopyIfShared: true,
                            })
                          }
                        >
                          安全コピー化
                        </UiButton>
                      )}
                      {a.scope === 'case' && (
                        <UiButton
                          variant="danger"
                          size="sm"
                          leadingIcon={<Trash2 className="w-3.5 h-3.5" />}
                          ariaLabel={`${a.id} をゴミ箱へ移動`}
                          onClick={() =>
                            requestConfirmation({
                              title: `事案人物 ${a.id} をゴミ箱へ移動しますか？`,
                              description:
                                '論理削除としてゴミ箱へ移動します。いつでも統合ゴミ箱から復元できます。',
                              confirmLabel: 'ゴミ箱へ移動',
                              onConfirm: async () => {
                                await transitionEntityTrashState({
                                  entityKind: 'actor',
                                  entityId: a.id,
                                  action: 'move-to-trash',
                                });
                              },
                            })
                          }
                        >
                          ゴミ箱へ移動
                        </UiButton>
                      )}
                    </div>
                  </details>

                  {a.scope === 'global' && isEditingOverride && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        現事案（{activeCase.id}
                        ）専用の仮名・役割上書き（共通マスタの元データは変更しません）
                      </div>
                      <div className="grid grid-cols-1 @[480px]:grid-cols-2 gap-2">
                        <UiTextField
                          ariaLabel="事案専用仮名"
                          value={overrideAliasInput}
                          onChange={setOverrideAliasInput}
                          placeholder={`事案専用仮名（空欄時は共通「${a.aliasName}」）`}
                        />
                        <UiTextField
                          ariaLabel="事案専用役割"
                          value={overrideRoleInput}
                          onChange={setOverrideRoleInput}
                          placeholder={`事案専用役割（空欄時は共通「${a.roleLabel}」）`}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <UiButton
                          variant="primary"
                          size="sm"
                          onClick={async () => {
                            const aliasTrim = overrideAliasInput.trim();
                            const roleTrim = overrideRoleInput.trim();
                            const payload =
                              aliasTrim || roleTrim
                                ? {
                                    aliasNameOverride: aliasTrim || undefined,
                                    roleLabelOverride: roleTrim || undefined,
                                  }
                                : null;
                            const res = await setCaseActorOverride(a.id, payload);
                            if (res.ok) {
                              setOverrideEditingActorId(null);
                              setOverrideFeedback(
                                payload
                                  ? `${a.id} の事案別仮名・役割上書きを保存しました（ライブ仮名辞書・AI送信マスクへ自動反映）。`
                                  : `${a.id} の事案別上書きを解除し共通既定へ戻しました。`,
                              );
                            } else {
                              setOverrideFeedback(res.error.message);
                            }
                          }}
                        >
                          上書きを保存
                        </UiButton>
                        {hasOverride && (
                          <UiButton
                            variant="secondary"
                            size="sm"
                            onClick={async () => {
                              const res = await setCaseActorOverride(a.id, null);
                              if (res.ok) {
                                setOverrideEditingActorId(null);
                                setOverrideFeedback(
                                  `${a.id} の事案別上書きを解除し共通既定へ戻しました。`,
                                );
                              }
                            }}
                          >
                            上書きを解除
                          </UiButton>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </UiSurfaceCard>
    </div>
  );

  const renderPersonDossierPanel = () => (
    <UiSurfaceCard padding="md" className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <UserCheck className="w-4 h-4 text-brand dark:text-sky-400 shrink-0" />
          <span>人物別ドシエ（発言・金銭・出来事・証跡・関係線を横断集約）</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[220px]">
            <UiSelect
              ariaLabel="対象人物を選択"
              value={selectedPerson?.id ?? ''}
              options={actorSelectOptions}
              onChange={setSelectedPersonId}
            />
          </div>
          {selectedPerson && (
            <>
              <UiButton
                variant="primary"
                size="sm"
                leadingIcon={<Edit3 className="w-3.5 h-3.5" />}
                onClick={() => openActorEditor(selectedPerson.id)}
              >
                この人物を編集
              </UiButton>
              <UiButton
                variant="accent"
                size="sm"
                onClick={() =>
                  openWindow({
                    dedupeKey: `evt-quick:${selectedPerson.id}`,
                    kind: 'event-quick-record',
                    title: `出来事を記録（${selectedPerson.id}）`,
                    originRefId: selectedPerson.id,
                  })
                }
              >
                + 出来事
              </UiButton>
              <UiButton
                variant="secondary"
                size="sm"
                onClick={() =>
                  openWindow({
                    dedupeKey: `tx-quick:${selectedPerson.id}`,
                    kind: 'transaction-quick-record',
                    title: `取引を記録（${selectedPerson.id}）`,
                    originRefId: selectedPerson.id,
                  })
                }
              >
                + 取引
              </UiButton>
              <UiButton
                variant="secondary"
                size="sm"
                onClick={() =>
                  openWindow({
                    dedupeKey: `org-rel:${selectedPerson.id}`,
                    kind: 'org-relation-record',
                    title: `関係線を登録（${selectedPerson.id}）`,
                    originRefId: selectedPerson.id,
                  })
                }
              >
                + 関係線
              </UiButton>
              {onJumpToGraph && (
                <UiButton
                  variant="secondary"
                  size="sm"
                  onClick={() => onJumpToGraph(selectedPerson.id)}
                >
                  マップで表示
                </UiButton>
              )}
            </>
          )}
        </div>
      </div>

      {!selectedPerson || !personDossier ? (
        <UiEmptyState
          title="表示できる人物が登録されていません"
          description="人物・法人マスタを登録すると、その人物に紐づくすべての記録を横断的に一覧・編集できます。"
          actions={[
            {
              label: '人物・法人を登録',
              primary: true,
              onClick: () =>
                openWindow({
                  dedupeKey: 'actor-quick:dossier',
                  kind: 'actor-quick-register',
                  title: '人物・法人を登録',
                }),
            },
          ]}
        />
      ) : (
        <div className="space-y-4">
          {selectedPerson.bankAccountMemo && (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                振込先口座メモ：
              </span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {maskText(selectedPerson.bankAccountMemo)}
              </span>
            </div>
          )}
          <BacklinkInspectorPanel
            activeCase={activeCase}
            targetEntityId={selectedPerson.id}
            maskText={maskText}
            onJumpToEntity={onJumpToGraph}
            compact
          />
          <div className="grid grid-cols-1 @[620px]:grid-cols-2 gap-4">
            <UiSurfaceCard padding="sm" className="space-y-1.5">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                関連する出来事 ({personDossier.events.length}件)
              </div>
              {personDossier.events.length === 0 ? (
                <p className="text-slate-500">該当なし</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {personDossier.events.map((ev) => (
                    <UiListRow
                      key={ev.id}
                      interactive
                      onClick={() => openEntityEditorForRef(ev.id)}
                      contentSlot={
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 [overflow-wrap:anywhere]">
                            {maskText(ev.title)}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {ev.id} ({ev.occurredAt ?? '時期未定'})
                          </div>
                        </div>
                      }
                    />
                  ))}
                </div>
              )}
            </UiSurfaceCard>

            <UiSurfaceCard padding="sm" className="space-y-1.5">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                チャット発言 ({personDossier.messages.length}件)
              </div>
              {personDossier.messages.length === 0 ? (
                <p className="text-slate-500">該当なし</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {personDossier.messages.slice(0, 8).map((m) => (
                    <UiListRow
                      key={m.id}
                      interactive
                      onClick={() => openEntityEditorForRef(m.id)}
                      contentSlot={
                        <div className="min-w-0 text-[11px] [overflow-wrap:anywhere]">
                          <span className="font-mono text-slate-400 mr-1.5">{m.id}</span>
                          <span>{maskText(m.body)}</span>
                        </div>
                      }
                    />
                  ))}
                </div>
              )}
            </UiSurfaceCard>

            <UiSurfaceCard padding="sm" className="space-y-1.5">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                契約・合意 ({personDossier.agreements.length}件) / 金銭取引 (
                {personDossier.transactions.length}件)
              </div>
              {personDossier.agreements.length === 0 && personDossier.transactions.length === 0 ? (
                <p className="text-slate-500">該当なし</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {personDossier.agreements.map((agr) => (
                    <UiListRow
                      key={agr.id}
                      interactive
                      onClick={() => openEntityEditorForRef(agr.id)}
                      contentSlot={
                        <div className="min-w-0 text-[11px] text-brand dark:text-sky-300 [overflow-wrap:anywhere]">
                          <span className="font-mono mr-1">{agr.id}</span>
                          <span>
                            {maskText(agr.title)} (¥{agr.amountYen.toLocaleString()} ×{' '}
                            {agr.totalInstallments}回)
                          </span>
                        </div>
                      }
                    />
                  ))}
                  {personDossier.transactions.map((tx) => (
                    <UiListRow
                      key={tx.id}
                      interactive
                      onClick={() => openEntityEditorForRef(tx.id)}
                      contentSlot={
                        <div className="min-w-0 text-[11px] [overflow-wrap:anywhere]">
                          <span className="font-mono mr-1">{tx.id}</span>
                          <span>
                            ¥{tx.amountYen.toLocaleString()} ({maskText(tx.memo ?? tx.kind)})
                          </span>
                        </div>
                      }
                    />
                  ))}
                </div>
              )}
            </UiSurfaceCard>

            <UiSurfaceCard padding="sm" className="space-y-1.5">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                原本証跡 ({personDossier.evidences.length}件) / 作成文書 (
                {personDossier.documents.length}件) / 主張 ({personDossier.claims.length}件) /
                関係線 ({personDossier.edges.length}件)
              </div>
              {personDossier.evidences.length === 0 &&
              personDossier.documents.length === 0 &&
              personDossier.claims.length === 0 &&
              personDossier.edges.length === 0 ? (
                <p className="text-slate-500">該当なし</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {personDossier.evidences.map((ev) => (
                    <UiListRow
                      key={ev.id}
                      interactive
                      onClick={() => openEntityEditorForRef(ev.id)}
                      contentSlot={
                        <div className="min-w-0 text-[11px] [overflow-wrap:anywhere]">
                          <span className="font-mono mr-1">{ev.id}</span>
                          <span>{maskText(ev.title)}</span>
                        </div>
                      }
                    />
                  ))}
                  {personDossier.documents.map((doc) => (
                    <UiListRow
                      key={doc.id}
                      interactive
                      onClick={() => openEntityEditorForRef(doc.id)}
                      contentSlot={
                        <div className="min-w-0 text-[11px] text-slate-700 dark:text-slate-300 [overflow-wrap:anywhere]">
                          <span className="font-mono mr-1">{doc.id}</span>
                          <span>{maskText(doc.title)}</span>
                        </div>
                      }
                    />
                  ))}
                  {personDossier.claims.map((clm) => (
                    <UiListRow
                      key={clm.claimId}
                      interactive
                      onClick={() => openEntityEditorForRef(clm.claimId)}
                      contentSlot={
                        <div className="min-w-0 text-[11px] text-violet-700 dark:text-violet-300 [overflow-wrap:anywhere]">
                          <span className="font-mono mr-1">{clm.claimId}</span>
                          <span>{maskText(clm.title)}</span>
                        </div>
                      }
                    />
                  ))}
                  {personDossier.edges.map((ed) => (
                    <UiListRow
                      key={ed.id}
                      interactive
                      onClick={() =>
                        openWindow({
                          dedupeKey: `edge-editor:${ed.id}`,
                          kind: 'edge-editor',
                          title: '関係線を編集',
                          preferredWidth: 460,
                          preferredHeight: 480,
                          payload: { editingEdgeId: ed.id },
                        })
                      }
                      contentSlot={
                        <div className="min-w-0 font-mono text-[11px] text-brand dark:text-sky-300 [overflow-wrap:anywhere]">
                          [{ed.type}] {ed.sourceId} → {ed.targetId}{' '}
                          {ed.basisRefs.length > 0
                            ? `(根拠: ${ed.basisRefs.join(',')})`
                            : '(根拠未設定)'}
                        </div>
                      }
                    />
                  ))}
                </div>
              )}
            </UiSurfaceCard>
          </div>
        </div>
      )}
    </UiSurfaceCard>
  );

  // Dedicated sheet mode: Legal Deadlines
  if (sheetMode === 'timeline-deadlines') {
    return <div className="@container space-y-4">{renderDeadlinesPanel()}</div>;
  }

  // Dedicated sheet mode: Actor Dossier & Master
  if (sheetMode === 'actor-dossier') {
    return (
      <div className="@container space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <UiSegmentedTabs
            ariaLabel="人物ドシエ・マスタ切替"
            appearance="underline"
            value={dossierTab}
            onChange={setDossierTab}
            options={[
              { value: 'person-view', label: '人物別ドシエ' },
              { value: 'actors', label: '人物・法人マスタ管理', count: allActors.length },
            ]}
          />
          <UiButton
            variant="primary"
            size="sm"
            leadingIcon={<UserPlus className="w-3.5 h-3.5" />}
            onClick={() =>
              openWindow({
                dedupeKey: 'actor-quick:sheet',
                kind: 'actor-quick-register',
                title: '人物・法人を登録',
              })
            }
          >
            人物・法人を登録
          </UiButton>
        </div>
        {dossierTab === 'person-view' ? renderPersonDossierPanel() : renderActorsMasterPanel()}
      </div>
    );
  }

  return (
    <div className="@container space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <UiSegmentedTabs
          ariaLabel="時系列・人物・組織図切替"
          appearance="underline"
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: 'timeline', label: '統合時系列・法的期限', count: timelineTotalCount },
            { value: 'actors', label: '人物・法人マスタ', count: allActors.length },
            { value: 'person-view', label: '人物別ビュー' },
            { value: 'org', label: '事実ベース組織図・相関図' },
          ]}
        />
      </div>

      {/* TAB 1: TIMELINE & DEADLINES */}
      {subTab === 'timeline' && (
        <div className="space-y-5">
          {sharedTimelineVm && sharedTimelineGraphicalLayout && (
            <TimelinePerspectiveView
              activeSheetKind={toTimelineSheetKind(sharedTimelineDisplayMode)}
              viewModel={sharedTimelineVm}
              graphicalLayout={sharedTimelineGraphicalLayout}
              themeTokens={perspectiveThemeTokens}
              swimlaneGroupBy={sharedSwimlaneGroupBy}
              swimlaneGroupByOptions={TIMELINE_SWIMLANE_GROUP_BY_CATALOG}
              granularity={sharedGranularity}
              granularityOptions={TIMELINE_GRANULARITY_CATALOG}
              nodeKindOptions={GRAPH_NODE_KIND_CATALOG}
              actorOptions={[...sharedActorMap.values()].map((a) => ({
                actorId: a.actorId,
                displayName: a.displayName,
              }))}
              selectedKinds={sharedTimelineKinds}
              selectedActorId={sharedTimelineActorId}
              searchQuery={sharedTimelineQuery}
              selectedNodeId={selectedTimelineNodeId}
              pinnedContextsCollapsed={sharedPinnedCollapsed}
              zoomRange={sharedTimelineZoomRange}
              temporalAnchorOptions={sharedTemporalAnchorOptions}
              onSelectItem={setSelectedTimelineNodeId}
              onSetTemporalExpression={async (refId, expression) => {
                const res = await updateEntityTemporalExpression({
                  entityRefId: refId,
                  temporalExpression: expression,
                });
                if (!res.ok) {
                  notify('error', res.error.message);
                  return {
                    ok: false as const,
                    error: { code: 'INVALID_INPUT' as const, message: res.error.message },
                  };
                }
                return { ok: true as const, value: res.value };
              }}
              onNotifyMessage={notify}
              onChangeSwimlaneGroupBy={(groupBy) => {
                setSharedSwimlaneGroupBy(groupBy);
                try {
                  window.localStorage.setItem(
                    WORKSPACE_PREF_STORAGE_KEYS.TIMELINE_SWIMLANE_GROUP_BY,
                    groupBy,
                  );
                } catch {
                  console.warn('スイムレーン軸の設定をブラウザに保存できませんでした。');
                }
              }}
              onChangeZoomRange={setSharedTimelineZoomRange}
              onTogglePinnedContexts={() => setSharedPinnedCollapsed((v) => !v)}
              onChangeGranularity={setSharedGranularity}
              onToggleKind={(kind) =>
                setSharedTimelineKinds((prev) =>
                  prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind],
                )
              }
              onSelectActor={setSharedTimelineActorId}
              onSearchQueryChange={setSharedTimelineQuery}
              onEditItem={(nodeId) => {
                if (nodeId.startsWith('unplaced:')) {
                  const refId = nodeId.slice('unplaced:'.length);
                  openEntityEditorForRef(refId);
                  return;
                }
                const target = sharedActiveNodes.find((n) => n.id === nodeId);
                if (!target) return;
                openWindow({
                  dedupeKey: `entity-full-editor:${target.id}`,
                  kind: 'entity-full-editor',
                  title: `項目を編集 (${target.refId})`,
                  originNodeId: target.id,
                  originRefId: target.refId,
                  preferredWidth: 520,
                  preferredHeight: 540,
                  payload: { editingNodeId: target.id },
                });
              }}
              onJumpToMap={(nodeId) => {
                if (nodeId.startsWith('unplaced:')) {
                  const refId = nodeId.slice('unplaced:'.length);
                  const isPlaced = sharedActiveNodes.some((n) => n.refId === refId);
                  if (isPlaced && onJumpToGraph) {
                    onJumpToGraph(refId);
                  } else {
                    openEntityEditorForRef(refId);
                  }
                  return;
                }
                const target = sharedActiveNodes.find((n) => n.id === nodeId);
                if (!target) return;
                if (onJumpToGraph) {
                  onJumpToGraph(target.refId);
                } else {
                  openEntityEditorForRef(target.refId);
                }
              }}
              onAddEvent={() =>
                openWindow({
                  dedupeKey: 'add:event-quick-record',
                  kind: 'event-quick-record',
                  title: '出来事を記録',
                })
              }
              onAddContext={() =>
                openWindow({
                  dedupeKey: 'add:context-quick-record',
                  kind: 'context-quick-record',
                  title: '前提・背景事情を記録',
                })
              }
              onAddDeadline={() =>
                openWindow({
                  dedupeKey: 'add:deadline-quick-record',
                  kind: 'deadline-quick-record',
                  title: '法的期限を登録',
                })
              }
            />
          )}

          {renderDeadlinesPanel()}
        </div>
      )}

      {/* TAB 2: ACTORS & BIDIRECTIONAL MIGRATION */}
      {subTab === 'actors' && renderActorsMasterPanel()}

      {/* TAB 3: PERSON-CENTRIC VIEW */}
      {subTab === 'person-view' && renderPersonDossierPanel()}

      {/* TAB 4: FACT-BASED ORG CHART & RELATION GRAPH */}
      {subTab === 'org' && orgAudit && (
        <div className="space-y-4">
          {sharedActorPerspectiveVm && sharedActorGraphicalLayout && (
            <ActorRelationPerspectiveView
              activeSheetKind={toActorSheetKind(sharedActorDisplayMode)}
              viewModel={sharedActorPerspectiveVm}
              graphicalLayout={sharedActorGraphicalLayout}
              themeTokens={perspectiveThemeTokens}
              collapsedBranchIds={sharedCollapsedBranchIds}
              searchQuery={sharedActorSearchQuery}
              onToggleBranchCollapse={(actorId) =>
                setSharedCollapsedBranchIds((prev) =>
                  prev.includes(actorId) ? prev.filter((id) => id !== actorId) : [...prev, actorId],
                )
              }
              onSearchQueryChange={setSharedActorSearchQuery}
              onSelectActor={(actorId) => setSelectedPersonId(actorId)}
              onEditActor={openActorEditor}
              onAddActor={() =>
                openWindow({
                  dedupeKey: 'add:actor-quick-register',
                  kind: 'actor-quick-register',
                  title: '人物・法人を登録',
                })
              }
              onAddActorRelation={(fromActorId) => {
                openWindow({
                  dedupeKey: `org-relation:${fromActorId ?? 'new'}`,
                  kind: 'org-relation-record',
                  title: '組織・相関の関係線を登録',
                  preferredWidth: 480,
                  preferredHeight: 500,
                  payload: { prefillFromActorId: fromActorId ?? '' },
                });
              }}
              onEditRelation={(edgeId) =>
                openWindow({
                  dedupeKey: `edge-editor:${edgeId}`,
                  kind: 'edge-editor',
                  title: '関係線を編集',
                  preferredWidth: 460,
                  preferredHeight: 480,
                  payload: { editingEdgeId: edgeId },
                })
              }
              onOpenActivityItem={(nodeId) => {
                if (nodeId.startsWith('unplaced:')) {
                  const refId = nodeId.slice('unplaced:'.length);
                  const isPlaced = sharedActiveNodes.some((n) => n.refId === refId);
                  if (isPlaced && onJumpToGraph) {
                    onJumpToGraph(refId);
                  } else {
                    openEntityEditorForRef(refId);
                  }
                  return;
                }
                const target = sharedActiveNodes.find((n) => n.id === nodeId);
                if (!target) return;
                if (onJumpToGraph) {
                  onJumpToGraph(target.refId);
                } else {
                  openEntityEditorForRef(target.refId);
                }
              }}
              onExportOrgChart={(format) => {
                void handleOrgChartExport(format);
              }}
            />
          )}

          <UiSurfaceCard padding="md" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Network className="w-4 h-4 text-brand dark:text-sky-400" />
                <span>関係線登録・監査警告・出力管理</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <UiButton
                  variant="primary"
                  size="sm"
                  leadingIcon={<Plus className="w-3.5 h-3.5" />}
                  onClick={() =>
                    openWindow({
                      dedupeKey: 'org-rel:org-tab',
                      kind: 'org-relation-record',
                      title: '組織・相関の関係線を登録',
                    })
                  }
                >
                  関係線を登録
                </UiButton>
                <UiButton
                  variant="secondary"
                  size="sm"
                  active={orgFormOpen}
                  onClick={() => setOrgFormOpen((prev) => !prev)}
                >
                  {orgFormOpen ? '詳細フォームを閉じる' : '詳細登録フォーム'}
                </UiButton>
              </div>
            </div>

            {requestedFormat && (
              <UiNoticeBanner
                tone="info"
                message={`要求された出力形式: ${requestedFormat.toUpperCase()}`}
                actionLabel={`${requestedFormat.toUpperCase()}形式で出力`}
                onAction={() => {
                  if (!orgExportBusy) void handleOrgChartExport(requestedFormat);
                }}
              />
            )}
            {orgExportBusy && (
              <p className="text-xs text-slate-500 dark:text-slate-400">図表を出力中です…</p>
            )}
            {orgExportError && (
              <UiNoticeBanner
                tone="error"
                message={orgExportError}
                onDismiss={() => setOrgExportError(null)}
              />
            )}
            {orgAudit.warnings.length > 0 && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 space-y-1 text-xs text-amber-900 dark:text-amber-200">
                {orgAudit.warnings.map((w) => (
                  <div key={w} className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {orgFormOpen && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setOrgFormError(null);
                  if (!orgFromActorId || !orgToActorId) {
                    setOrgFormError('起点・終点の人物/組織を選択してください。');
                    return;
                  }
                  const parsedBasis = orgBasisRefs
                    .split(/[\s,]+/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                  const candidateAudit = orgAndRelationChartEngine.auditOrgAndRelations(
                    allActors.map((a) => {
                      const eff = resolvedActorMap.get(a.id);
                      return {
                        actorId: a.id,
                        displayName: livePseudonymMode
                          ? (eff?.effectiveAliasName ?? a.aliasName)
                          : a.realName,
                        kind: a.kind === 'person' ? 'person' : 'organization',
                        roleTitle: eff?.effectiveRoleLabel ?? a.roleLabel,
                      };
                    }),
                    [
                      {
                        relationId: 'REL-PREVIEW',
                        fromActorId: orgFromActorId,
                        toActorId: orgToActorId,
                        relationType: orgEdgeLabel.trim() || orgEdgeType,
                        validFromYmd: orgValidFromYmd || undefined,
                        validToYmd: orgValidToYmd || undefined,
                        basisEntityIds: parsedBasis,
                      },
                    ],
                  );
                  if (!candidateAudit.ok) {
                    setOrgFormError(candidateAudit.error.message);
                    return;
                  }
                  if (candidateAudit.value.invalidPeriodRelationIds.length > 0) {
                    setOrgFormError(
                      '有効期間の開始日〜終了日が逆転または不正形式です。確認してください。',
                    );
                    return;
                  }
                  const periodLabel =
                    orgValidFromYmd || orgValidToYmd
                      ? `${orgValidFromYmd || ''}〜${orgValidToYmd || ''}`
                      : undefined;
                  await addGraphEdge({
                    sourceId: orgFromActorId,
                    targetId: orgToActorId,
                    type: orgEdgeType,
                    label: orgEdgeLabel.trim() || orgEdgeType,
                    basisRefs: parsedBasis,
                    periodLabel,
                  });
                  setOrgEdgeLabel('');
                  setOrgValidFromYmd('');
                  setOrgValidToYmd('');
                  setOrgBasisRefs('');
                }}
                className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
              >
                <div className="font-bold">期間・根拠ID付き関係線を直接登録</div>
                {orgFormError && (
                  <UiNoticeBanner
                    tone="error"
                    message={orgFormError}
                    onDismiss={() => setOrgFormError(null)}
                  />
                )}
                <div className="grid grid-cols-1 @[640px]:grid-cols-12 gap-2">
                  <div className="@[640px]:col-span-4">
                    <UiSelect
                      ariaLabel="関係起点アクター"
                      value={orgFromActorId}
                      options={orgActorSelectOptions}
                      onChange={setOrgFromActorId}
                    />
                  </div>
                  <div className="@[640px]:col-span-4">
                    <UiSelect
                      ariaLabel="関係種別"
                      value={orgEdgeType}
                      options={ORG_EDGE_KIND_CATALOG}
                      onChange={setOrgEdgeType}
                    />
                  </div>
                  <div className="@[640px]:col-span-4">
                    <UiSelect
                      ariaLabel="関係終点アクター"
                      value={orgToActorId}
                      options={orgActorSelectOptions}
                      onChange={setOrgToActorId}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 @[640px]:grid-cols-12 gap-2 items-center">
                  <div className="@[640px]:col-span-4">
                    <UiTextField
                      ariaLabel="関係内容"
                      value={orgEdgeLabel}
                      onChange={setOrgEdgeLabel}
                      placeholder="関係内容（例：元請・下請 / 直属上司 / 連帯保証人）"
                    />
                  </div>
                  <div className="@[640px]:col-span-2">
                    <UiTextField
                      type="date"
                      ariaLabel="関係開始日"
                      value={orgValidFromYmd}
                      onChange={setOrgValidFromYmd}
                    />
                  </div>
                  <div className="@[640px]:col-span-2">
                    <UiTextField
                      type="date"
                      ariaLabel="関係終了日"
                      value={orgValidToYmd}
                      onChange={setOrgValidToYmd}
                    />
                  </div>
                  <div className="@[640px]:col-span-2">
                    <UiTextField
                      ariaLabel="根拠ID"
                      value={orgBasisRefs}
                      onChange={setOrgBasisRefs}
                      placeholder="根拠ID（例: E-001）"
                    />
                  </div>
                  <div className="@[640px]:col-span-2">
                    <UiButton
                      type="submit"
                      variant="primary"
                      size="md"
                      fullWidth
                      disabled={!orgFromActorId || !orgToActorId}
                      leadingIcon={<Plus className="w-3.5 h-3.5" />}
                    >
                      関係線登録
                    </UiButton>
                  </div>
                </div>
              </form>
            )}

            {orgAudit.edges.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs">
                <div className="font-bold">
                  登録済み関係・役職期間変遷（{orgAudit.edges.length}件）
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {orgAudit.edges.map((ed) => {
                    const fromActor = allActors.find((a) => a.id === ed.sourceId);
                    const toActor = allActors.find((a) => a.id === ed.targetId);
                    const fromEff = fromActor ? resolvedActorMap.get(fromActor.id) : null;
                    const toEff = toActor ? resolvedActorMap.get(toActor.id) : null;
                    const fromLabel = fromActor
                      ? livePseudonymMode
                        ? (fromEff?.effectiveAliasName ?? fromActor.aliasName)
                        : fromActor.realName
                      : ed.sourceId;
                    const toLabel = toActor
                      ? livePseudonymMode
                        ? (toEff?.effectiveAliasName ?? toActor.aliasName)
                        : toActor.realName
                      : ed.targetId;
                    return (
                      <UiListRow
                        key={ed.id}
                        contentSlot={
                          <div className="space-y-0.5 min-w-0">
                            <div className="[overflow-wrap:anywhere]">
                              <span className="font-mono text-brand dark:text-sky-300">
                                {ed.sourceId}
                              </span>{' '}
                              ({fromLabel}) →{' '}
                              <span className="font-mono text-brand dark:text-sky-300">
                                {ed.targetId}
                              </span>{' '}
                              ({toLabel}) · <strong>{maskText(ed.label || ed.type)}</strong>
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 flex flex-wrap gap-x-3">
                              <span>期間: {ed.periodLabel || '期間未指定'}</span>
                              <span
                                className={
                                  ed.basisRefs.length === 0
                                    ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                    : ''
                                }
                              >
                                根拠:{' '}
                                {ed.basisRefs.length > 0
                                  ? ed.basisRefs.join(', ')
                                  : '未設定（要裏付け）'}
                              </span>
                            </div>
                          </div>
                        }
                        trailingSlot={
                          <UiIconButton
                            variant="ghost"
                            size="sm"
                            ariaLabel={`関係線 ${ed.id} を削除`}
                            icon={
                              <Trash2 className="w-3.5 h-3.5 text-slate-500 hover:text-red-600" />
                            }
                            onClick={() => void deleteGraphEdge(ed.id)}
                          />
                        }
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {mermaidPreview && (
              <pre className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono text-xs overflow-x-auto">
                {mermaidPreview}
              </pre>
            )}
          </UiSurfaceCard>
        </div>
      )}
    </div>
  );
};
