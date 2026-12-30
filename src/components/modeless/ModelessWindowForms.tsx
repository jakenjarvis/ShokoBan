import { ArrowRight, Check, Compass, Copy, Upload } from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import type { ContextCategory, TemporalExpression } from '../../domain/common/contracts';
import {
  type AutoConnectEdgeSpec,
  type CaseWorkflowMetrics,
  type CatalogOption,
  CLAIM_ADMISSION_STATUS_CATALOG,
  CLAIM_SIDE_CATALOG,
  CONTEXT_CATEGORY_CATALOG,
  GRAPH_EDGE_ANCHOR_MODE_CATALOG,
  GRAPH_EDGE_DIRECTION_CATALOG,
  GRAPH_EDGE_KIND_CATALOG,
  type GraphEdgeKind,
  type GraphNodeKind,
  type ModelessWindowInstance,
  TEMPORAL_BOUND_KIND_CATALOG,
  TEMPORAL_EXPRESSION_KIND_CATALOG,
  type UserScenarioDescriptor,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  FinancialTransaction,
  GraphEdge,
  LegalDeadline,
  PaymentAgreement,
  TimePrecision,
} from '../../domain/contracts';
import { CANONICAL_LEGAL_DEADLINE_CATEGORIES } from '../../domain/timeline/legalDeadlineEngine.contract';
import type {
  ActorRecord,
  ClaimAdmissionStatus,
  ClaimSide,
  EvidenceRecord,
} from '../../store/contracts';
import { useVault } from '../../store/vaultStore';
import { AiAndLawView } from '../AiAndLawView';
import { EvidenceWorkspaceView } from '../EvidenceWorkspaceView';
import {
  UiBadge,
  UiButton,
  UiListRow,
  UiNoticeBanner,
  UiSelect,
  UiSurfaceCard,
  UiTextArea,
  UiTextField,
} from '../primitives';
import {
  NodeConnectionsCompactPanel,
  NodeDetailCompactPanel,
  NodeFlagsCompactPanel,
} from '../pure/CanvasNodeCardAndOnNodeMenu';
import type {
  NodeCardActorBadge,
  NodeCardBacklinkItem,
  NodeCardConnectionItem,
  NodeCardFlagItem,
} from '../pure/canvasNodeCardAndOnNodeMenu.contract';
import { EntityFullEditorForm } from '../pure/EntityFullEditorForm';
import type { EntityFullEditorDraft } from '../pure/entityFullEditorForm.contract';
import { GraphEdgeEditorForm } from '../pure/GraphEdgeEditorForm';
import type {
  EdgeEditorNodeOption,
  GraphEdgeEditorDraft,
} from '../pure/graphEdgeEditorForm.contract';
import { HumanFirstEntityTitle } from '../pure/HumanFirstEntityTitle';
import {
  evaluateTemporalExpressionPickerValidation,
  UnifiedTemporalExpressionPicker,
} from '../pure/UnifiedTemporalExpressionPicker';
import type { TemporalPickerAnchorOption } from '../pure/unifiedTemporalExpressionPicker.contract';
import { TimelinePersonOrgView } from '../TimelinePersonOrgView';
import { safeCopyToClipboard } from '../ui/safeClipboard';
import {
  ACTOR_KIND_CATALOG,
  buildAvailableTemporalAnchors,
  buildEditorActorOptions,
  buildEntityDraftFromCase,
  ENTITY_EDITOR_CATALOGS,
  EVIDENCE_CATEGORY_CATALOG,
  FLAG_SEVERITY_CATALOG,
  NODE_KIND_LABEL_MAP,
  ORG_EDGE_KIND_CATALOG,
  PAYMENT_SCHEDULE_CATALOG,
  TRANSACTION_KIND_CATALOG,
} from './entityDraftMappers';
import { type ModelessWindowPayload, useModelessWindows } from './ModelessWindowContext';

const EDGE_LABELS: Readonly<Record<GraphEdgeKind, string>> = Object.fromEntries(
  GRAPH_EDGE_KIND_CATALOG.map((item) => [item.value, item.label]),
) as Readonly<Record<GraphEdgeKind, string>>;

const LABEL_CLASS = 'mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300';

const DEADLINE_CATEGORY_SELECT_OPTIONS: readonly CatalogOption<LegalDeadline['category']>[] =
  CANONICAL_LEGAL_DEADLINE_CATEGORIES.map((item) => ({
    value: item.value as LegalDeadline['category'],
    label: item.label,
  }));

interface FormCommonProps {
  readonly instance: ModelessWindowInstance;
  readonly payload?: ModelessWindowPayload;
  readonly onClose: () => void;
}

function computePlacement(
  existingCount: number,
  originPos?: { readonly x: number; readonly y: number },
): { x: number; y: number } {
  if (originPos) {
    return {
      x: Math.max(24, Math.min(760, Math.round(originPos.x + 215))),
      y: Math.max(24, Math.min(440, Math.round(originPos.y + ((existingCount % 3) - 1) * 56))),
    };
  }
  return {
    x: 44 + (existingCount % 4) * 195,
    y: 44 + Math.floor(existingCount / 4) * 116,
  };
}

async function connectIfRequested(
  addGraphEdge: (edge: Omit<GraphEdge, 'id'>) => Promise<void>,
  originNodeId: string | null,
  newNodeId: string | null | undefined,
  autoConnect?: AutoConnectEdgeSpec,
): Promise<void> {
  if (!originNodeId || !newNodeId || !autoConnect || originNodeId === newNodeId) {
    return;
  }
  const sourceId = autoConnect.direction === 'from-origin-to-new' ? originNodeId : newNodeId;
  const targetId = autoConnect.direction === 'from-origin-to-new' ? newNodeId : originNodeId;
  await addGraphEdge({
    sourceId,
    targetId,
    type: autoConnect.edgeType,
    label: EDGE_LABELS[autoConnect.edgeType],
    basisRefs: [],
  });
}

const DEFAULT_UNKNOWN_TEMPORAL: TemporalExpression = { kind: 'unknown' };

function toTemporalPickerAnchors(
  activeCase: Parameters<typeof buildAvailableTemporalAnchors>[0] | null,
  maskText: (text: string) => string,
): readonly TemporalPickerAnchorOption[] {
  if (!activeCase) return [];
  return buildAvailableTemporalAnchors(activeCase, maskText).map((anchor) => ({
    refId: anchor.refId,
    title: anchor.title,
    kindLabel: anchor.kindLabel,
    dateSummary: anchor.dateSummary ?? null,
  }));
}

function deriveLegacyEventDateFromExpression(expr: TemporalExpression): {
  readonly precision: TimePrecision;
  readonly occurredAt: string | null;
} {
  if (
    expr.kind === 'second' ||
    expr.kind === 'minute' ||
    expr.kind === 'day' ||
    expr.kind === 'month' ||
    expr.kind === 'year'
  ) {
    const precision: TimePrecision = expr.kind === 'day' ? 'date' : expr.kind;
    return { precision, occurredAt: expr.dateText.trim() || null };
  }
  if (expr.kind === 'between') {
    const lowerDate = expr.lower.kind === 'date' ? expr.lower.dateText.trim() : '';
    const upperDate = expr.upper.kind === 'date' ? expr.upper.dateText.trim() : '';
    const text = lowerDate || upperDate || null;
    return { precision: text ? 'date' : 'unknown', occurredAt: text };
  }
  if (expr.kind === 'after') {
    const text = expr.lower.kind === 'date' ? expr.lower.dateText.trim() : '';
    return { precision: text ? 'date' : 'unknown', occurredAt: text || null };
  }
  if (expr.kind === 'before') {
    const text = expr.upper.kind === 'date' ? expr.upper.dateText.trim() : '';
    return { precision: text ? 'date' : 'unknown', occurredAt: text || null };
  }
  if (expr.kind === 'around') {
    const text = expr.anchor.kind === 'date' ? expr.anchor.dateText.trim() : '';
    return { precision: text ? 'date' : 'unknown', occurredAt: text || null };
  }
  return { precision: 'unknown', occurredAt: null };
}

function extractYmdFromTemporalExpression(expr: TemporalExpression): string | null {
  const matchYmd = (raw: string): string | null => {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
    return m ? m[1] : null;
  };
  if (
    expr.kind === 'second' ||
    expr.kind === 'minute' ||
    expr.kind === 'day' ||
    expr.kind === 'month' ||
    expr.kind === 'year'
  ) {
    return matchYmd(expr.dateText);
  }
  if (expr.kind === 'between') {
    if (expr.lower.kind === 'date') {
      const m = matchYmd(expr.lower.dateText);
      if (m) return m;
    }
    if (expr.upper.kind === 'date') {
      return matchYmd(expr.upper.dateText);
    }
    return null;
  }
  if (expr.kind === 'after') {
    return expr.lower.kind === 'date' ? matchYmd(expr.lower.dateText) : null;
  }
  if (expr.kind === 'before') {
    return expr.upper.kind === 'date' ? matchYmd(expr.upper.dateText) : null;
  }
  if (expr.kind === 'around') {
    return expr.anchor.kind === 'date' ? matchYmd(expr.anchor.dateText) : null;
  }
  return null;
}

const AutoConnectNotice: React.FC<{
  readonly originLabel?: string;
  readonly originRefId?: string | null;
  readonly autoConnect?: AutoConnectEdgeSpec;
}> = ({ originLabel, originRefId, autoConnect }) => {
  if (!autoConnect) return null;
  return (
    <div className="space-y-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
      {originLabel ? (
        <HumanFirstEntityTitle
          title={originLabel}
          entityId={originRefId ?? ''}
          kindLabel={null}
          displayMode="compact"
          showSubtleId={Boolean(originRefId)}
        />
      ) : null}
      <div>
        保存と同時に{originLabel ? '上記ノード' : '起点ノード'}と
        <span className="font-semibold">「{EDGE_LABELS[autoConnect.edgeType]}」</span>
        で自動接続します。
      </div>
    </div>
  );
};

// ============================================================================
// Full 11-Entity Editor Panel (entity-full-editor / actor-editor)
// ============================================================================
const EntityFullEditorPanel: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const {
    activeCase,
    globalData,
    livePseudonymMode,
    maskText,
    editTimelineEvent,
    upsertContext,
    upsertClaim,
    updateActor,
    updateEvidenceMetadata,
    updateWorkingDocContent,
    updateMessageMetadata,
    updateAgreement,
    updateFinancialTransaction,
    updateLegalDeadline,
    updateLawExplanation,
    updateEntityTemporalExpression,
    addGraphNode,
    softDeleteGraphNode,
  } = useVault();
  const { openWindow } = useModelessWindows();

  const targetNode = useMemo(() => {
    if (!activeCase) return null;
    if (payload?.editingNodeId) {
      return activeCase.graphNodes.find((n) => n.id === payload.editingNodeId) ?? null;
    }
    if (instance.originNodeId) {
      return activeCase.graphNodes.find((n) => n.id === instance.originNodeId) ?? null;
    }
    if (payload?.editingEntityRefId) {
      return activeCase.graphNodes.find((n) => n.refId === payload.editingEntityRefId) ?? null;
    }
    return null;
  }, [activeCase, payload?.editingNodeId, payload?.editingEntityRefId, instance.originNodeId]);

  const resolvedKind: GraphNodeKind | null =
    payload?.editingEntityKind ??
    targetNode?.type ??
    (instance.kind === 'actor-editor' ? 'actor' : null);
  const resolvedRefId: string | null =
    payload?.editingEntityRefId ??
    payload?.editingActorId ??
    targetNode?.refId ??
    instance.originRefId ??
    null;

  const initialDraft = useMemo(() => {
    if (!activeCase || !resolvedKind || !resolvedRefId) return null;
    return buildEntityDraftFromCase({
      activeCase,
      globalActors: globalData.actors,
      kind: resolvedKind,
      refId: resolvedRefId,
    });
  }, [activeCase, globalData.actors, resolvedKind, resolvedRefId]);

  const [draft, setDraft] = useState<EntityFullEditorDraft | null>(initialDraft);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft(initialDraft);
    setErrorMessage(null);
  }, [initialDraft]);

  const availableActors = useMemo(
    () =>
      buildEditorActorOptions(
        globalData.actors,
        activeCase?.actors ?? [],
        livePseudonymMode,
        maskText,
      ),
    [globalData.actors, activeCase?.actors, livePseudonymMode, maskText],
  );

  const availableTemporalAnchors = useMemo(
    () => (activeCase ? buildAvailableTemporalAnchors(activeCase, maskText) : []),
    [activeCase, maskText],
  );

  if (!activeCase || !draft) {
    return (
      <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
        <p>編集対象のエンティティが見つかりません（既に削除または移動された可能性があります）。</p>
        <UiButton variant="primary" size="md" fullWidth onClick={onClose}>
          閉じる
        </UiButton>
      </div>
    );
  }

  const handleSave = async (finalDraft: EntityFullEditorDraft) => {
    setErrorMessage(null);
    setIsSaving(true);
    try {
      switch (finalDraft.kind) {
        case 'fact': {
          const res = await editTimelineEvent(
            finalDraft.refId,
            {
              title: finalDraft.title.trim(),
              description: finalDraft.description,
              precision: finalDraft.precision,
              occurredAt:
                finalDraft.precision === 'unknown' ? null : finalDraft.occurredAt.trim() || null,
              temporalExpression: finalDraft.temporalExpression ?? undefined,
              involvedActorIds: finalDraft.involvedActorIds,
              linkedRefs: finalDraft.linkedRefs,
            },
            finalDraft.editReason.trim() || undefined,
          );
          if (!res.ok) {
            setErrorMessage(res.error.message);
            return;
          }
          break;
        }
        case 'context': {
          const res = await upsertContext({
            contextId: finalDraft.refId,
            title: finalDraft.title.trim(),
            description: finalDraft.description,
            category: finalDraft.category,
            periodNote: finalDraft.periodNote.trim() || undefined,
            temporalExpression: finalDraft.temporalExpression ?? undefined,
            involvedActorIds: finalDraft.involvedActorIds,
            linkedRefs: finalDraft.linkedRefs,
          });
          if (!res.ok) {
            setErrorMessage(res.error.message);
            return;
          }
          break;
        }
        case 'claim': {
          const res = await upsertClaim({
            claimId: finalDraft.refId,
            side: finalDraft.side,
            title: finalDraft.title.trim(),
            statement: finalDraft.description,
            admissionStatus: finalDraft.admissionStatus,
            referenceDateYmd: finalDraft.referenceDateYmd.trim() || null,
            temporalExpression: finalDraft.temporalExpression ?? undefined,
            rebuttalNote: finalDraft.rebuttalNote.trim() || undefined,
            involvedActorIds: finalDraft.involvedActorIds,
            linkedRefs: finalDraft.linkedRefs,
          });
          if (!res.ok) {
            setErrorMessage(res.error.message);
            return;
          }
          break;
        }
        case 'actor': {
          const inGlobal = globalData.actors.some((a) => a.id === finalDraft.refId);
          await updateActor(inGlobal ? 'global' : 'case', finalDraft.refId, {
            realName: finalDraft.displayName.trim(),
            aliasName: finalDraft.aliasDisplayName.trim(),
            roleLabel: finalDraft.roleLabel.trim(),
            kind: finalDraft.actorKind,
            parentActorId: finalDraft.parentActorId.trim() || undefined,
            bankAccountMemo: finalDraft.bankAccountMemo.trim() || undefined,
            notes: finalDraft.notes,
          });
          break;
        }
        case 'evidence': {
          const parsedBranch = Number.parseInt(finalDraft.branchIndex, 10);
          const res = await updateEvidenceMetadata(finalDraft.refId, {
            title: finalDraft.title.trim(),
            category: finalDraft.category,
            description: finalDraft.description,
            groupKey: finalDraft.groupKey.trim() || undefined,
            branchIndex:
              Number.isInteger(parsedBranch) && parsedBranch > 0 ? parsedBranch : undefined,
            involvedActorIds: finalDraft.involvedActorIds,
            linkedRefs: finalDraft.linkedRefs,
          });
          if (!res.ok) {
            setErrorMessage(res.error.message);
            return;
          }
          if (finalDraft.temporalExpression !== undefined) {
            const tempRes = await updateEntityTemporalExpression({
              entityRefId: finalDraft.refId,
              temporalExpression: finalDraft.temporalExpression,
            });
            if (!tempRes.ok) {
              setErrorMessage(tempRes.error.message);
              return;
            }
          }
          break;
        }
        case 'document': {
          await updateWorkingDocContent(
            finalDraft.refId,
            finalDraft.bodyMarkdown,
            finalDraft.title.trim(),
          );
          if (finalDraft.temporalExpression !== undefined) {
            const tempRes = await updateEntityTemporalExpression({
              entityRefId: finalDraft.refId,
              temporalExpression: finalDraft.temporalExpression,
            });
            if (!tempRes.ok) {
              setErrorMessage(tempRes.error.message);
              return;
            }
          }
          break;
        }
        case 'message': {
          const res = await updateMessageMetadata({
            messageId: finalDraft.refId,
            title: finalDraft.title.trim(),
            memo: finalDraft.memo,
            temporalExpression: finalDraft.temporalExpression ?? undefined,
            involvedActorIds: finalDraft.involvedActorIds,
            linkedRefs: finalDraft.linkedRefs,
          });
          if (!res.ok) {
            setErrorMessage(res.error.message);
            return;
          }
          break;
        }
        case 'agreement': {
          const amountYen = Number.parseInt(finalDraft.amountYen.replace(/[,，\s]/g, ''), 10);
          if (!Number.isInteger(amountYen) || amountYen <= 0) {
            setErrorMessage('金額は1円以上の整数で入力してください。');
            return;
          }
          const totalInst = Number.parseInt(finalDraft.totalInstallments, 10);
          const dueDay = Number.parseInt(finalDraft.dueDayOfMonth, 10);
          const interestBps = Number.parseInt(finalDraft.annualInterestRateBps, 10);
          const res = await updateAgreement(finalDraft.refId, {
            title: finalDraft.title.trim(),
            description: finalDraft.description,
            startDateYmd: finalDraft.startDateYmd,
            maturityDateYmd: finalDraft.maturityDateYmd.trim() || undefined,
            scheduleType: finalDraft.scheduleType,
            amountYen,
            totalInstallments: Number.isInteger(totalInst) && totalInst > 0 ? totalInst : undefined,
            dueDayOfMonth:
              Number.isInteger(dueDay) && dueDay >= 1 && dueDay <= 31 ? dueDay : undefined,
            annualInterestRateBps:
              Number.isInteger(interestBps) && interestBps >= 0 ? interestBps : 300,
            payerActorId: finalDraft.payerActorId.trim() || undefined,
            payeeActorId: finalDraft.payeeActorId.trim() || undefined,
            involvedActorIds: finalDraft.involvedActorIds,
            basisEvidenceId: finalDraft.linkedRefs[0] || undefined,
          });
          if (!res.ok) {
            setErrorMessage(res.error.message);
            return;
          }
          if (finalDraft.temporalExpression !== undefined) {
            const tempRes = await updateEntityTemporalExpression({
              entityRefId: finalDraft.refId,
              temporalExpression: finalDraft.temporalExpression,
            });
            if (!tempRes.ok) {
              setErrorMessage(tempRes.error.message);
              return;
            }
          }
          break;
        }
        case 'transaction': {
          const amountYen = Number.parseInt(finalDraft.amountYen.replace(/[,，\s]/g, ''), 10);
          if (!Number.isInteger(amountYen) || amountYen <= 0) {
            setErrorMessage('金額は1円以上の整数で入力してください。');
            return;
          }
          const res = await updateFinancialTransaction(finalDraft.refId, {
            title: finalDraft.title.trim(),
            kind: finalDraft.transactionKind,
            amountYen,
            dueDateYmd: finalDraft.dueDateYmd.trim() || undefined,
            actualDateYmd: finalDraft.actualDateYmd.trim() || undefined,
            payerActorId: finalDraft.payerActorId.trim() || undefined,
            payeeActorId: finalDraft.payeeActorId.trim() || undefined,
            memo: finalDraft.memo,
            involvedActorIds: finalDraft.involvedActorIds,
            evidenceRef: finalDraft.linkedRefs.find((r) => r.startsWith('E-')) || undefined,
            messageRef: finalDraft.linkedRefs.find((r) => r.startsWith('MSG-')) || undefined,
          });
          if (!res.ok) {
            setErrorMessage(res.error.message);
            return;
          }
          if (finalDraft.temporalExpression !== undefined) {
            const tempRes = await updateEntityTemporalExpression({
              entityRefId: finalDraft.refId,
              temporalExpression: finalDraft.temporalExpression,
            });
            if (!tempRes.ok) {
              setErrorMessage(tempRes.error.message);
              return;
            }
          }
          break;
        }
        case 'deadline': {
          const res = await updateLegalDeadline(finalDraft.refId, {
            title: finalDraft.title.trim(),
            description: finalDraft.description,
            category: finalDraft.category as LegalDeadline['category'],
            dueDateYmd: finalDraft.dueDateYmd,
            lawRef: finalDraft.lawRef.trim() || undefined,
            involvedActorIds: finalDraft.involvedActorIds,
          });
          if (!res.ok) {
            setErrorMessage(res.error.message);
            return;
          }
          if (finalDraft.temporalExpression !== undefined) {
            const tempRes = await updateEntityTemporalExpression({
              entityRefId: finalDraft.refId,
              temporalExpression: finalDraft.temporalExpression,
            });
            if (!tempRes.ok) {
              setErrorMessage(tempRes.error.message);
              return;
            }
          }
          break;
        }
        case 'law': {
          const inGlobal = globalData.lawBookmarks.some(
            (l) => l.snapshot.lawRefId === finalDraft.refId,
          );
          await updateLawExplanation(
            inGlobal ? 'global' : 'case',
            finalDraft.refId,
            finalDraft.description,
          );
          break;
        }
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenOriginView =
    draft.kind === 'evidence'
      ? () =>
          openWindow({
            dedupeKey: `workbench:evidence:${draft.refId}`,
            kind: 'evidence-workbench',
            title: `原本証跡 (${draft.refId})`,
            originRefId: draft.refId,
            launchedFromWorkbenchWindow: true,
            payload: { focusedEntityId: draft.refId },
          })
      : draft.kind === 'message'
        ? () =>
            openWindow({
              dedupeKey: `workbench:chat:${draft.refId}`,
              kind: 'chat-workbench',
              title: `チャット原本 (${draft.refId})`,
              originRefId: draft.refId,
              launchedFromWorkbenchWindow: true,
              payload: { focusedEntityId: draft.refId },
            })
        : undefined;

  const handlePlaceOnMap =
    !targetNode && draft.kind !== 'actor'
      ? async () => {
          setIsSaving(true);
          try {
            const pos = computePlacement(activeCase.graphNodes.length, payload?.originNodePosition);
            await addGraphNode({
              type: draft.kind,
              refId: draft.refId,
              label: draft.title.trim() || draft.refId,
              x: pos.x,
              y: pos.y,
            });
          } finally {
            setIsSaving(false);
          }
        }
      : undefined;

  return (
    <EntityFullEditorForm
      draft={draft}
      availableActors={availableActors}
      availableTemporalAnchors={availableTemporalAnchors}
      catalogs={ENTITY_EDITOR_CATALOGS}
      isSaving={isSaving}
      errorMessage={errorMessage}
      isPlacedOnMap={Boolean(targetNode)}
      onChange={setDraft}
      onSave={handleSave}
      onCancel={onClose}
      onPlaceOnMap={handlePlaceOnMap}
      onSoftDelete={
        targetNode
          ? async () => {
              await softDeleteGraphNode(targetNode.id);
              onClose();
            }
          : undefined
      }
      onOpenOriginView={handleOpenOriginView}
    />
  );
};

// ============================================================================
// Context Quick Record Form
// ============================================================================
const ContextQuickRecordForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const { activeCase, maskText, upsertContext, updateEntityTemporalExpression, addGraphEdge } =
    useVault();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ContextCategory>('property-condition');
  const [periodNote, setPeriodNote] = useState('');
  const [description, setDescription] = useState('');
  const [temporalExpression, setTemporalExpression] =
    useState<TemporalExpression>(DEFAULT_UNKNOWN_TEMPORAL);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const temporalAnchors = useMemo(
    () => toTemporalPickerAnchors(activeCase, maskText),
    [activeCase, maskText],
  );
  const temporalValidation = useMemo(
    () => evaluateTemporalExpressionPickerValidation(temporalExpression, null),
    [temporalExpression],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    if (!title.trim()) {
      setErrorText('前提・背景事情のタイトルを入力してください。');
      return;
    }
    if (!temporalValidation.isValid) {
      setErrorText(temporalValidation.errorMessage ?? '発生時期・順序の入力を確認してください。');
      return;
    }
    setSubmitting(true);
    try {
      const res = await upsertContext({
        title: title.trim(),
        description: description.trim(),
        category,
        periodNote: periodNote.trim() || undefined,
        temporalExpression: temporalExpression.kind !== 'unknown' ? temporalExpression : undefined,
        linkedRefs: instance.originRefId ? [instance.originRefId] : [],
      });
      if (!res.ok) {
        setErrorText(res.error.message);
        return;
      }
      if (temporalExpression.kind !== 'unknown') {
        const tempRes = await updateEntityTemporalExpression({
          entityRefId: res.value.context.id,
          temporalExpression,
        });
        if (!tempRes.ok) {
          setErrorText(tempRes.error.message);
          return;
        }
      }
      await connectIfRequested(
        addGraphEdge,
        instance.originNodeId,
        res.value.graphNodeId,
        payload?.autoConnectEdge,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <AutoConnectNotice
        originLabel={payload?.originNodeLabel}
        originRefId={instance.originRefId}
        autoConnect={payload?.autoConnectEdge}
      />
      <UiTextField
        label="前提・背景事情タイトル"
        ariaLabel="前提・背景事情タイトル"
        value={title}
        onChange={setTitle}
        placeholder="例: 物件は築25年の木造アパートで入居前から雨漏りがあった"
      />
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiSelect
          label="背景カテゴリ"
          ariaLabel="背景カテゴリ"
          value={category}
          options={CONTEXT_CATEGORY_CATALOG}
          onChange={setCategory}
        />
        <UiTextField
          label="対象期間・状態メモ（任意）"
          ariaLabel="対象期間・状態メモ"
          value={periodNote}
          onChange={setPeriodNote}
          placeholder="例: 2022年4月〜継続中"
        />
      </div>
      <UnifiedTemporalExpressionPicker
        value={temporalExpression}
        onChange={setTemporalExpression}
        anchorOptions={temporalAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={submitting}
        externalValidationError={null}
        compact={true}
      />
      <UiTextArea
        label="詳細説明"
        ariaLabel="詳細説明"
        rows={3}
        value={description}
        onChange={setDescription}
        placeholder="時系列の上段・争点整理の前提として共有したい事情を記述"
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton
        type="submit"
        variant="primary"
        size="md"
        fullWidth
        disabled={submitting || !temporalValidation.isValid}
      >
        {submitting ? '保存中...' : '前提・背景を登録してマップへ配置'}
      </UiButton>
    </form>
  );
};

// ============================================================================
// Graph Edge Create / Edit Form Panel (edge-editor / edge-connect)
// ============================================================================
const EdgeEditorPanel: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const {
    activeCase,
    globalData,
    livePseudonymMode,
    addGraphEdge,
    updateFactGraphEdge,
    deleteGraphEdge,
    maskText,
  } = useVault();
  const nodes = (activeCase?.graphNodes ?? []).filter((n) => n.softDeleted !== true);
  const editingEdge = useMemo(
    () =>
      payload?.editingEdgeId
        ? ((activeCase?.graphEdges ?? []).find((e) => e.id === payload.editingEdgeId) ?? null)
        : null,
    [activeCase?.graphEdges, payload?.editingEdgeId],
  );

  const activeActors = useMemo(
    () =>
      [...globalData.actors, ...(activeCase?.actors ?? [])].filter((a) => a.softDeleted !== true),
    [globalData.actors, activeCase?.actors],
  );

  const nodeOptions = useMemo<readonly EdgeEditorNodeOption[]>(() => {
    const seen = new Set<string>();
    const options: EdgeEditorNodeOption[] = [];
    for (const n of nodes) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      options.push({
        nodeId: n.id,
        refId: n.refId,
        label: maskText(n.label),
        kindLabel: NODE_KIND_LABEL_MAP[n.type] ?? n.type,
      });
    }
    for (const actor of activeActors) {
      if (seen.has(actor.id)) continue;
      seen.add(actor.id);
      options.push({
        nodeId: actor.id,
        refId: actor.id,
        label: livePseudonymMode ? actor.aliasName : maskText(actor.realName),
        kindLabel: NODE_KIND_LABEL_MAP.actor ?? '人物・法人',
      });
    }
    return options;
  }, [nodes, activeActors, livePseudonymMode, maskText]);

  const showExtendedFields = useMemo(() => {
    if (!editingEdge) return true;
    return (
      editingEdge.sourceId.startsWith('ACT-') ||
      editingEdge.targetId.startsWith('ACT-') ||
      editingEdge.type === 'hierarchy' ||
      editingEdge.type === 'relation' ||
      editingEdge.type === 'money-flow' ||
      Boolean(editingEdge.periodLabel) ||
      (editingEdge.basisRefs?.length ?? 0) > 0
    );
  }, [editingEdge]);

  const [draft, setDraft] = useState<GraphEdgeEditorDraft>(() => {
    if (editingEdge) {
      return {
        edgeId: editingEdge.id,
        fromNodeId: editingEdge.sourceId,
        toNodeId: editingEdge.targetId,
        kind: editingEdge.type,
        label: editingEdge.label ?? '',
        direction: editingEdge.direction ?? 'directed',
        anchorMode: editingEdge.anchorMode ?? 'auto',
        periodLabel: editingEdge.periodLabel ?? '',
        basisRefsText: (editingEdge.basisRefs ?? []).join(', '),
      };
    }
    const defaultFrom =
      payload?.prefillEdgeSourceId ?? instance.originNodeId ?? nodeOptions[0]?.nodeId ?? '';
    const defaultTo =
      payload?.prefillEdgeTargetId ??
      nodeOptions.find((n) => n.nodeId !== defaultFrom)?.nodeId ??
      '';
    return {
      fromNodeId: defaultFrom,
      toNodeId: defaultTo,
      kind: payload?.prefillEdgeType ?? 'supports',
      label: '',
      direction: 'directed',
      anchorMode: 'auto',
      periodLabel: '',
      basisRefsText: '',
    };
  });
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFlipDirection = () => {
    setDraft((prev) => ({
      ...prev,
      fromNodeId: prev.toNodeId,
      toNodeId: prev.fromNodeId,
    }));
  };

  const handleSave = async (finalDraft: GraphEdgeEditorDraft) => {
    setErrorMessage(null);
    if (
      !finalDraft.fromNodeId ||
      !finalDraft.toNodeId ||
      finalDraft.fromNodeId === finalDraft.toNodeId
    ) {
      setErrorMessage('異なる接続元と接続先ノードを選択してください。');
      return;
    }
    const parsedBasisRefs = (finalDraft.basisRefsText ?? '')
      .split(/[\s,、]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const trimmedPeriod = (finalDraft.periodLabel ?? '').trim();
    setIsSaving(true);
    try {
      if (editingEdge) {
        const res = await updateFactGraphEdge({
          edgeId: editingEdge.id,
          patch: {
            sourceId: finalDraft.fromNodeId,
            targetId: finalDraft.toNodeId,
            type: finalDraft.kind,
            label: finalDraft.label.trim() || EDGE_LABELS[finalDraft.kind],
            direction: finalDraft.direction,
            anchorMode: finalDraft.anchorMode,
            periodLabel: trimmedPeriod ? trimmedPeriod : null,
            basisRefs: parsedBasisRefs,
          },
        });
        if (!res.ok) {
          setErrorMessage(res.error.message);
          return;
        }
      } else {
        await addGraphEdge({
          sourceId: finalDraft.fromNodeId,
          targetId: finalDraft.toNodeId,
          type: finalDraft.kind,
          label: finalDraft.label.trim() || EDGE_LABELS[finalDraft.kind],
          direction: finalDraft.direction,
          anchorMode: finalDraft.anchorMode,
          periodLabel: trimmedPeriod || undefined,
          basisRefs: parsedBasisRefs,
        });
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <GraphEdgeEditorForm
      mode={editingEdge ? 'edit' : 'create'}
      draft={draft}
      nodeOptions={nodeOptions}
      edgeKindOptions={GRAPH_EDGE_KIND_CATALOG}
      directionOptions={GRAPH_EDGE_DIRECTION_CATALOG}
      anchorModeOptions={GRAPH_EDGE_ANCHOR_MODE_CATALOG}
      showExtendedFields={showExtendedFields}
      isSaving={isSaving}
      errorMessage={errorMessage}
      onChange={setDraft}
      onFlipDirection={handleFlipDirection}
      onSave={handleSave}
      onDelete={
        editingEdge
          ? async () => {
              await deleteGraphEdge(editingEdge.id);
              onClose();
            }
          : undefined
      }
      onCancel={onClose}
    />
  );
};

// ============================================================================
// Companion Compact Utility Panels (node-connections / node-detail / node-flag)
// ============================================================================
const NodeConnectionsPanel: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const { activeCase, deleteGraphEdge, maskText } = useVault();
  const { openWindow, jumpToGraph } = useModelessWindows();
  const nodeId = instance.originNodeId ?? payload?.editingNodeId ?? '';
  const node = (activeCase?.graphNodes ?? []).find((n) => n.id === nodeId);

  const connections = useMemo<readonly NodeCardConnectionItem[]>(() => {
    if (!activeCase || !node) return [];
    const nodeById = new Map(activeCase.graphNodes.map((n) => [n.id, n]));
    const list: NodeCardConnectionItem[] = [];
    for (const edge of activeCase.graphEdges) {
      if (edge.sourceId !== node.id && edge.targetId !== node.id) continue;
      const isOutgoing = edge.sourceId === node.id;
      const peerId = isOutgoing ? edge.targetId : edge.sourceId;
      const peer = nodeById.get(peerId);
      const directionSymbol: NodeCardConnectionItem['directionSymbol'] =
        edge.direction === 'bidirectional'
          ? '↔'
          : edge.direction === 'undirected'
            ? '—'
            : isOutgoing
              ? '→'
              : '←';
      list.push({
        edgeId: edge.id,
        directionSymbol,
        edgeKindLabel: EDGE_LABELS[edge.type] ?? edge.type,
        edgeLabel: maskText(edge.label ?? ''),
        peerNodeId: peerId,
        peerTitle: peer ? maskText(peer.label) : peerId,
      });
    }
    return list;
  }, [activeCase, node, maskText]);

  if (!node) {
    return (
      <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
        <p>対象ノードが見つかりません。</p>
        <UiButton variant="primary" size="md" fullWidth onClick={onClose}>
          閉じる
        </UiButton>
      </div>
    );
  }

  return (
    <NodeConnectionsCompactPanel
      nodeId={node.id}
      nodeTitle={maskText(node.label)}
      connections={connections}
      onAddEdgeFromNode={(fromNodeId) =>
        openWindow({
          dedupeKey: `edge-create:${fromNodeId}`,
          kind: 'edge-editor',
          title: '関係線を追加',
          originNodeId: fromNodeId,
          launchedFromWorkbenchWindow: true,
          payload: { prefillEdgeSourceId: fromNodeId },
        })
      }
      onEditEdge={(edgeId) =>
        openWindow({
          dedupeKey: `edge-edit:${edgeId}`,
          kind: 'edge-editor',
          title: '関係線を編集',
          originNodeId: node.id,
          launchedFromWorkbenchWindow: true,
          payload: { editingEdgeId: edgeId },
        })
      }
      onDeleteEdge={(edgeId) => {
        void deleteGraphEdge(edgeId);
      }}
      onFocusPeerNode={(peerNodeId) => {
        if (payload?.onFocusPeerNode) {
          payload.onFocusPeerNode(peerNodeId);
        } else {
          jumpToGraph(peerNodeId);
        }
      }}
    />
  );
};

const NodeDetailPanel: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const { activeCase, globalData, livePseudonymMode, maskText, softDeleteGraphNode } = useVault();
  const { openWindow, jumpToGraph, sendToAiConsultant } = useModelessWindows();
  const nodeId = instance.originNodeId ?? payload?.editingNodeId ?? '';
  const node = (activeCase?.graphNodes ?? []).find((n) => n.id === nodeId);

  const detail = useMemo(() => {
    if (!activeCase || !node) return null;
    const draft = buildEntityDraftFromCase({
      activeCase,
      globalActors: globalData.actors,
      kind: node.type,
      refId: node.refId,
    });
    const fullDescription =
      draft && 'description' in draft
        ? maskText(draft.description)
        : draft?.kind === 'message'
          ? maskText(draft.bodyReadOnly)
          : draft?.kind === 'transaction'
            ? maskText(draft.memo)
            : draft?.kind === 'actor'
              ? maskText(draft.notes)
              : '';
    const involvedIds =
      draft && 'involvedActorIds' in draft ? draft.involvedActorIds : ([] as readonly string[]);
    const allActors = [...globalData.actors, ...activeCase.actors].filter(
      (a) => a.softDeleted !== true,
    );
    const involvedActors: NodeCardActorBadge[] = involvedIds
      .map((id) => allActors.find((a) => a.id === id))
      .filter((a): a is ActorRecord => Boolean(a))
      .map((a) => ({
        actorId: a.id,
        displayName: livePseudonymMode ? a.aliasName : maskText(a.realName),
        roleLabel: maskText(a.roleLabel),
      }));

    const backlinks: NodeCardBacklinkItem[] = [];
    for (const edge of activeCase.graphEdges) {
      if (edge.sourceId === node.id || edge.targetId === node.id) {
        const peerId = edge.sourceId === node.id ? edge.targetId : edge.sourceId;
        const peer = activeCase.graphNodes.find((n) => n.id === peerId);
        if (peer) {
          backlinks.push({
            sourceId: peer.id,
            sourceTitle: maskText(peer.label),
            sourceKindLabel: NODE_KIND_LABEL_MAP[peer.type] ?? peer.type,
            relationLabel: EDGE_LABELS[edge.type] ?? edge.type,
            targetRef: `${maskText(peer.label)}`,
          });
        }
      }
    }
    return { fullDescription, involvedActors, backlinks };
  }, [activeCase, globalData.actors, node, livePseudonymMode, maskText]);

  if (!node || !detail) {
    return (
      <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
        <p>対象ノードの詳細が見つかりません。</p>
        <UiButton variant="primary" size="md" fullWidth onClick={onClose}>
          閉じる
        </UiButton>
      </div>
    );
  }

  return (
    <NodeDetailCompactPanel
      nodeId={node.id}
      refId={node.refId}
      kindLabel={NODE_KIND_LABEL_MAP[node.type] ?? node.type}
      title={maskText(node.label)}
      fullDescription={detail.fullDescription}
      involvedActors={detail.involvedActors}
      backlinks={detail.backlinks}
      onOpenFullEditor={(targetNodeId) =>
        openWindow({
          dedupeKey: `entity-edit:${node.refId}`,
          kind: node.type === 'actor' ? 'actor-editor' : 'entity-full-editor',
          title: `編集: ${maskText(node.label)}`,
          originNodeId: targetNodeId,
          originRefId: node.refId,
          preferredWidth: 520,
          preferredHeight: 560,
          launchedFromWorkbenchWindow: true,
          payload: {
            editingNodeId: targetNodeId,
            editingEntityKind: node.type,
            editingEntityRefId: node.refId,
          },
        })
      }
      onSendToAiConsultant={(targetNodeId) => {
        if (payload?.onSendNodeToAi) {
          payload.onSendNodeToAi(targetNodeId);
        } else {
          const prompt = `次のノードについて客観的な事実整理・立証不足の確認をお願いします。\n[${node.refId}] ${maskText(node.label)}${detail.fullDescription ? `\n${detail.fullDescription}` : ''}`;
          sendToAiConsultant(prompt);
        }
      }}
      onSoftDeleteNode={async (targetNodeId) => {
        await softDeleteGraphNode(targetNodeId);
        onClose();
      }}
      onClickActorBadge={(actorId) =>
        openWindow({
          dedupeKey: `actor-edit:${actorId}`,
          kind: 'actor-editor',
          title: `人物編集 (${actorId})`,
          originRefId: actorId,
          preferredWidth: 480,
          preferredHeight: 520,
          launchedFromWorkbenchWindow: true,
          payload: {
            editingEntityKind: 'actor',
            editingEntityRefId: actorId,
          },
        })
      }
      onFocusBacklink={(peerNodeId) => {
        if (payload?.onFocusPeerNode) {
          payload.onFocusPeerNode(peerNodeId);
        } else {
          jumpToGraph(peerNodeId);
        }
      }}
    />
  );
};

const ClaimEditorForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const { activeCase, maskText, upsertClaim, updateEntityTemporalExpression, addGraphEdge } =
    useVault();
  const existing = useMemo(
    () =>
      payload?.editingClaimId
        ? (activeCase?.claims ?? []).find(
            (c) => c.claimId === payload.editingClaimId && c.softDeleted !== true,
          )
        : undefined,
    [activeCase?.claims, payload?.editingClaimId],
  );

  const [side, setSide] = useState<ClaimSide>(
    existing?.side ?? payload?.prefillClaimSide ?? 'self-claim',
  );
  const [title, setTitle] = useState(existing?.title ?? '');
  const [statement, setStatement] = useState(existing?.statement ?? '');
  const [admissionStatus, setAdmissionStatus] = useState<ClaimAdmissionStatus>(
    existing?.admissionStatus ?? 'pending',
  );
  const [referenceDateYmd, setReferenceDateYmd] = useState(existing?.referenceDateYmd ?? '');
  const [temporalExpression, setTemporalExpression] = useState<TemporalExpression>(
    () =>
      existing?.temporalExpression ??
      (existing?.referenceDateYmd
        ? { kind: 'day', dateText: existing.referenceDateYmd }
        : DEFAULT_UNKNOWN_TEMPORAL),
  );
  const [linkedRefsText, setLinkedRefsText] = useState(
    existing?.linkedRefs.join(', ') ?? (instance.originRefId ? instance.originRefId : ''),
  );
  const [rebuttalNote, setRebuttalNote] = useState(existing?.rebuttalNote ?? '');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const temporalAnchors = useMemo(
    () => toTemporalPickerAnchors(activeCase, maskText),
    [activeCase, maskText],
  );
  const temporalValidation = useMemo(
    () => evaluateTemporalExpressionPickerValidation(temporalExpression, existing?.claimId ?? null),
    [temporalExpression, existing?.claimId],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    if (!title.trim() || !statement.trim()) {
      setErrorText('主張タイトルと要旨を入力してください。');
      return;
    }
    if (!temporalValidation.isValid) {
      setErrorText(temporalValidation.errorMessage ?? '発生時期・順序の入力を確認してください。');
      return;
    }
    setSubmitting(true);
    try {
      const refs = linkedRefsText
        .split(/[\s,、]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const effectiveRefDate =
        referenceDateYmd.trim() || extractYmdFromTemporalExpression(temporalExpression);
      const res = await upsertClaim({
        claimId: existing?.claimId,
        side,
        title: title.trim(),
        statement: statement.trim(),
        admissionStatus,
        referenceDateYmd: effectiveRefDate,
        temporalExpression: temporalExpression.kind !== 'unknown' ? temporalExpression : undefined,
        linkedRefs: refs,
        rebuttalNote: rebuttalNote.trim() || undefined,
      });
      if (!res.ok) {
        setErrorText(res.error.message);
        return;
      }
      if (temporalExpression.kind !== 'unknown' || existing) {
        const tempRes = await updateEntityTemporalExpression({
          entityRefId: res.value.claim.claimId,
          temporalExpression,
        });
        if (!tempRes.ok) {
          setErrorText(tempRes.error.message);
          return;
        }
      }
      if (!existing && res.value.graphNodeId) {
        await connectIfRequested(
          addGraphEdge,
          instance.originNodeId,
          res.value.graphNodeId,
          payload?.autoConnectEdge,
        );
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <AutoConnectNotice
        originLabel={payload?.originNodeLabel}
        originRefId={instance.originRefId}
        autoConnect={payload?.autoConnectEdge}
      />
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiSelect
          label="主張の主体"
          ariaLabel="主張の主体"
          value={side}
          options={CLAIM_SIDE_CATALOG}
          onChange={setSide}
        />
        <UiSelect
          label="認否ステータス"
          ariaLabel="認否ステータス"
          value={admissionStatus}
          options={CLAIM_ADMISSION_STATUS_CATALOG}
          onChange={setAdmissionStatus}
        />
      </div>
      <UiTextField
        label="主張タイトル（ノード表示名）"
        ariaLabel="主張タイトル"
        value={title}
        onChange={setTitle}
        placeholder="例: 敷金15万円の返還合意が成立した"
      />
      <UiTextArea
        label="主張の具体的な要旨"
        ariaLabel="主張の具体的な要旨"
        rows={3}
        value={statement}
        onChange={setStatement}
        placeholder="いつ・誰が・どのような合意や事実を主張しているかを客観的に記述"
      />
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiTextField
          type="date"
          label="基準日（任意）"
          ariaLabel="基準日"
          value={referenceDateYmd}
          onChange={setReferenceDateYmd}
        />
        <UiTextField
          label="根拠参照ID（任意）"
          ariaLabel="根拠参照ID"
          value={linkedRefsText}
          onChange={setLinkedRefsText}
          placeholder="例: E-001, EVT-..."
        />
      </div>
      <UnifiedTemporalExpressionPicker
        value={temporalExpression}
        onChange={setTemporalExpression}
        anchorOptions={temporalAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={existing?.claimId ?? null}
        disabled={submitting}
        externalValidationError={null}
        compact={true}
      />
      <UiTextField
        label="反論・確認メモ（任意）"
        ariaLabel="反論・確認メモ"
        value={rebuttalNote}
        onChange={setRebuttalNote}
        placeholder="相手方反論や追加確認ポイント"
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton
        type="submit"
        variant="primary"
        size="md"
        fullWidth
        disabled={submitting || !temporalValidation.isValid}
      >
        {submitting
          ? '暗号化保存中...'
          : existing
            ? '主張を更新してマップへ反映'
            : '主張を起票してマップへ配置'}
      </UiButton>
    </form>
  );
};

const EvidenceQuickIngestForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const {
    activeCase,
    maskText,
    ingestEvidenceFile,
    updateEntityTemporalExpression,
    addGraphNode,
    addGraphEdge,
  } = useVault();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<EvidenceRecord['category']>('unset');
  const [ocrText, setOcrText] = useState('');
  const [temporalExpression, setTemporalExpression] =
    useState<TemporalExpression>(DEFAULT_UNKNOWN_TEMPORAL);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const temporalAnchors = useMemo(
    () => toTemporalPickerAnchors(activeCase, maskText),
    [activeCase, maskText],
  );
  const temporalValidation = useMemo(
    () => evaluateTemporalExpressionPickerValidation(temporalExpression, null),
    [temporalExpression],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    if (!file) {
      setErrorText('保全する原本ファイルを選択してください。');
      return;
    }
    if (!temporalValidation.isValid) {
      setErrorText(temporalValidation.errorMessage ?? '発生時期・順序の入力を確認してください。');
      return;
    }
    setSubmitting(true);
    try {
      const finalTitle = title.trim() || file.name;
      const res = await ingestEvidenceFile({
        file,
        title: finalTitle,
        category,
        ocrText: ocrText.trim() || undefined,
      });
      if (!res.ok) {
        setErrorText(res.error.message);
        return;
      }
      if (temporalExpression.kind !== 'unknown') {
        const tempRes = await updateEntityTemporalExpression({
          entityRefId: res.value.evidence.id,
          temporalExpression,
        });
        if (!tempRes.ok) {
          setErrorText(tempRes.error.message);
          return;
        }
      }
      const pos = computePlacement(activeCase?.graphNodes.length ?? 0, payload?.originNodePosition);
      const createdNode = await addGraphNode({
        type: 'evidence',
        refId: res.value.evidence.id,
        label: res.value.evidence.title,
        x: pos.x,
        y: pos.y,
      });
      await connectIfRequested(
        addGraphEdge,
        instance.originNodeId,
        createdNode?.id,
        payload?.autoConnectEdge,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <AutoConnectNotice
        originLabel={payload?.originNodeLabel}
        originRefId={instance.originRefId}
        autoConnect={payload?.autoConnectEdge}
      />
      <div>
        <span className={LABEL_CLASS}>原本ファイル（1バイトも改変せずハッシュ保全）</span>
        <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 hover:border-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
          <Upload className="h-4 w-4 shrink-0" />
          <span className="truncate">
            {file ? file.name : 'ファイルを選択（PDF / 画像 / 音声 等）'}
          </span>
          <input
            type="file"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0] ?? null;
              setFile(picked);
              if (picked && !title.trim()) {
                setTitle(picked.name.replace(/\.[^.]+$/, ''));
              }
            }}
          />
        </label>
      </div>
      <UiTextField
        label="証跡タイトル"
        ariaLabel="証跡タイトル"
        value={title}
        onChange={setTitle}
        placeholder="例: 賃貸借契約書（2024年4月締結）"
      />
      <UiSelect
        label="種別"
        ariaLabel="種別"
        value={category}
        options={EVIDENCE_CATEGORY_CATALOG}
        onChange={setCategory}
      />
      <UnifiedTemporalExpressionPicker
        value={temporalExpression}
        onChange={setTemporalExpression}
        anchorOptions={temporalAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={submitting}
        externalValidationError={null}
        compact={true}
      />
      <UiTextArea
        label="検索用メモ・抜粋テキスト（任意）"
        ariaLabel="検索用メモ・抜粋テキスト"
        rows={2}
        value={ocrText}
        onChange={setOcrText}
        placeholder="後からキーワード検索しやすい要点を記入"
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton
        type="submit"
        variant="primary"
        size="md"
        fullWidth
        disabled={submitting || !temporalValidation.isValid}
      >
        {submitting ? 'ハッシュ計算・暗号化保存中...' : '原本を保全してマップへ配置'}
      </UiButton>
    </form>
  );
};

const EventQuickRecordForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const {
    activeCase,
    maskText,
    addTimelineEvent,
    updateEntityTemporalExpression,
    addGraphNode,
    addGraphEdge,
  } = useVault();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [temporalExpression, setTemporalExpression] =
    useState<TemporalExpression>(DEFAULT_UNKNOWN_TEMPORAL);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const temporalAnchors = useMemo(
    () => toTemporalPickerAnchors(activeCase, maskText),
    [activeCase, maskText],
  );
  const temporalValidation = useMemo(
    () => evaluateTemporalExpressionPickerValidation(temporalExpression, null),
    [temporalExpression],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    if (!title.trim()) {
      setErrorText('出来事のタイトルを入力してください。');
      return;
    }
    if (!temporalValidation.isValid) {
      setErrorText(temporalValidation.errorMessage ?? '発生時期・順序の入力を確認してください。');
      return;
    }
    setSubmitting(true);
    try {
      const legacy = deriveLegacyEventDateFromExpression(temporalExpression);
      const res = await addTimelineEvent({
        title: title.trim(),
        description: description.trim(),
        precision: legacy.precision,
        occurredAt: legacy.occurredAt,
        linkedRefs: instance.originRefId ? [instance.originRefId] : [],
      });
      if (!res.ok) {
        setErrorText(res.error.message);
        return;
      }
      if (temporalExpression.kind !== 'unknown') {
        const tempRes = await updateEntityTemporalExpression({
          entityRefId: res.value.id,
          temporalExpression,
        });
        if (!tempRes.ok) {
          setErrorText(tempRes.error.message);
          return;
        }
      }
      const pos = computePlacement(activeCase?.graphNodes.length ?? 0, payload?.originNodePosition);
      const createdNode = await addGraphNode({
        type: 'fact',
        refId: res.value.id,
        label: res.value.title,
        x: pos.x,
        y: pos.y,
      });
      await connectIfRequested(
        addGraphEdge,
        instance.originNodeId,
        createdNode?.id,
        payload?.autoConnectEdge,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <AutoConnectNotice
        originLabel={payload?.originNodeLabel}
        originRefId={instance.originRefId}
        autoConnect={payload?.autoConnectEdge}
      />
      <UiTextField
        label="出来事タイトル"
        ariaLabel="出来事タイトル"
        value={title}
        onChange={setTitle}
        placeholder="例: 退去立ち会いで原状回復費用を口頭通知された"
      />
      <UnifiedTemporalExpressionPicker
        value={temporalExpression}
        onChange={setTemporalExpression}
        anchorOptions={temporalAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={submitting}
        externalValidationError={null}
        compact={true}
      />
      <UiTextArea
        label="客観的な事実経過"
        ariaLabel="客観的な事実経過"
        rows={3}
        value={description}
        onChange={setDescription}
        placeholder="見たこと・聞いたこと・受け取った書面など客観事実を記述"
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton
        type="submit"
        variant="primary"
        size="md"
        fullWidth
        disabled={submitting || !temporalValidation.isValid}
      >
        {submitting ? '年表・マップへ保存中...' : '出来事を記録してマップへ配置'}
      </UiButton>
    </form>
  );
};

const ActorQuickRegisterForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const { activeCase, addActor, addGraphNode, addGraphEdge } = useVault();
  const [kind, setKind] = useState<ActorRecord['kind']>('unset');
  const [realName, setRealName] = useState('');
  const [aliasName, setAliasName] = useState('');
  const [roleLabel, setRoleLabel] = useState('');
  const [bankAccountMemo, setBankAccountMemo] = useState('');
  const [notes, setNotes] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    if (!realName.trim()) {
      setErrorText('氏名または法人名を入力してください。');
      return;
    }
    setSubmitting(true);
    try {
      const created = await addActor('case', {
        kind,
        realName: realName.trim(),
        aliasName: aliasName.trim() || `関係者${(activeCase?.actors.length ?? 0) + 1}`,
        roleLabel: roleLabel.trim() || '当事者',
        bankAccountMemo: bankAccountMemo.trim() || undefined,
        chatAliases: [],
        notes: notes.trim(),
      });
      if (!created) {
        setErrorText('人物の登録に失敗しました。');
        return;
      }
      const pos = computePlacement(activeCase?.graphNodes.length ?? 0, payload?.originNodePosition);
      const createdNode = await addGraphNode({
        type: 'actor',
        refId: created.id,
        label: `${created.realName}（${created.roleLabel}）`,
        x: pos.x,
        y: pos.y,
      });
      await connectIfRequested(
        addGraphEdge,
        instance.originNodeId,
        createdNode?.id,
        payload?.autoConnectEdge,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <AutoConnectNotice
        originLabel={payload?.originNodeLabel}
        autoConnect={payload?.autoConnectEdge}
      />
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiSelect
          label="区分"
          ariaLabel="区分"
          value={kind}
          options={ACTOR_KIND_CATALOG}
          onChange={setKind}
        />
        <UiTextField
          label="立場ニュートラル役割"
          ariaLabel="立場ニュートラル役割"
          value={roleLabel}
          onChange={setRoleLabel}
          placeholder="例: 賃貸人 / 発注元"
        />
      </div>
      <UiTextField
        label="氏名・法人名（実名）"
        ariaLabel="氏名・法人名"
        value={realName}
        onChange={setRealName}
        placeholder="例: 山田太郎 / 株式会社サンプル"
      />
      <UiTextField
        label="ライブ仮名表示名"
        ariaLabel="ライブ仮名表示名"
        value={aliasName}
        onChange={setAliasName}
        placeholder="例: 相手方A / 管理会社X"
      />
      <UiTextField
        label="振込先口座・金融機関メモ（任意・仮名保護対象）"
        ariaLabel="振込先口座・金融機関メモ"
        value={bankAccountMemo}
        onChange={setBankAccountMemo}
        placeholder="例: ○○銀行 △△支店 普通 1234567"
      />
      <UiTextField
        label="補足メモ（任意）"
        ariaLabel="補足メモ"
        value={notes}
        onChange={setNotes}
        placeholder="肩書や連絡先メモなど"
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton type="submit" variant="primary" size="md" fullWidth disabled={submitting}>
        {submitting ? '登録中...' : '人物・法人を登録してマップへ配置'}
      </UiButton>
    </form>
  );
};

const TransactionQuickRecordForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const {
    activeCase,
    maskText,
    addFinancialTransaction,
    updateEntityTemporalExpression,
    addGraphNode,
    addGraphEdge,
  } = useVault();
  const [kind, setKind] = useState<FinancialTransaction['kind']>('unset');
  const [amountText, setAmountText] = useState('');
  const [actualDateYmd, setActualDateYmd] = useState('');
  const [memo, setMemo] = useState('');
  const [temporalExpression, setTemporalExpression] =
    useState<TemporalExpression>(DEFAULT_UNKNOWN_TEMPORAL);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const temporalAnchors = useMemo(
    () => toTemporalPickerAnchors(activeCase, maskText),
    [activeCase, maskText],
  );
  const temporalValidation = useMemo(
    () => evaluateTemporalExpressionPickerValidation(temporalExpression, null),
    [temporalExpression],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    const amountYen = Number.parseInt(amountText.replace(/[,，\s]/g, ''), 10);
    if (!Number.isInteger(amountYen) || amountYen <= 0) {
      setErrorText('金額は 1 円以上の整数で入力してください。');
      return;
    }
    if (!temporalValidation.isValid) {
      setErrorText(temporalValidation.errorMessage ?? '発生時期・順序の入力を確認してください。');
      return;
    }
    setSubmitting(true);
    try {
      const effectiveDate =
        actualDateYmd.trim() || extractYmdFromTemporalExpression(temporalExpression) || undefined;
      const created = await addFinancialTransaction({
        kind,
        amountYen,
        actualDateYmd: effectiveDate,
        memo: memo.trim() || undefined,
      });
      if (!created) {
        setErrorText('金銭取引の保存に失敗しました。');
        return;
      }
      if (temporalExpression.kind !== 'unknown') {
        const tempRes = await updateEntityTemporalExpression({
          entityRefId: created.id,
          temporalExpression,
        });
        if (!tempRes.ok) {
          setErrorText(tempRes.error.message);
          return;
        }
      }
      const pos = computePlacement(activeCase?.graphNodes.length ?? 0, payload?.originNodePosition);
      const createdNode = await addGraphNode({
        type: 'transaction',
        refId: created.id,
        label: `${amountYen.toLocaleString()}円 ${memo.trim() || '取引'}`,
        x: pos.x,
        y: pos.y,
      });
      await connectIfRequested(
        addGraphEdge,
        instance.originNodeId,
        createdNode?.id,
        payload?.autoConnectEdge,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <AutoConnectNotice
        originLabel={payload?.originNodeLabel}
        originRefId={instance.originRefId}
        autoConnect={payload?.autoConnectEdge}
      />
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiSelect
          label="取引区分"
          ariaLabel="取引区分"
          value={kind}
          options={TRANSACTION_KIND_CATALOG}
          onChange={setKind}
        />
        <UiTextField
          type="number"
          min={1}
          step={1}
          label="金額（整数・円）"
          ariaLabel="金額"
          value={amountText}
          onChange={setAmountText}
          placeholder="例: 150000"
        />
      </div>
      <UiTextField
        type="date"
        label="発生日・振込日（任意）"
        ariaLabel="発生日・振込日"
        value={actualDateYmd}
        onChange={setActualDateYmd}
      />
      <UnifiedTemporalExpressionPicker
        value={temporalExpression}
        onChange={setTemporalExpression}
        anchorOptions={temporalAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={submitting}
        externalValidationError={null}
        compact={true}
      />
      <UiTextField
        label="取引内容メモ"
        ariaLabel="取引内容メモ"
        value={memo}
        onChange={setMemo}
        placeholder="例: 敷金預託・3月分報酬振込"
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton
        type="submit"
        variant="primary"
        size="md"
        fullWidth
        disabled={submitting || !temporalValidation.isValid}
      >
        {submitting ? '保存中...' : '金銭取引を記録してマップへ配置'}
      </UiButton>
    </form>
  );
};

const NodeFlagForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const { activeCase, attachAiFlagToNode, toggleNodeAiFlagResolved, maskText } = useVault();
  const nodes = (activeCase?.graphNodes ?? []).filter((n) => n.softDeleted !== true);
  const [targetNodeId, setTargetNodeId] = useState(instance.originNodeId ?? nodes[0]?.id ?? '');
  const [severity, setSeverity] = useState<'warn' | 'risk'>('warn');
  const [note, setNote] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedNode = nodes.find((n) => n.id === targetNodeId);
  const existingFlags = useMemo<readonly NodeCardFlagItem[]>(() => {
    const raw = selectedNode?.aiFlags ?? [];
    return raw.map((f, idx) => ({
      id: f.id || `flag-${idx}`,
      severity: f.severity,
      note: maskText(f.note),
      resolved: Boolean(f.resolved),
    }));
  }, [selectedNode?.aiFlags, maskText]);

  const nodeSelectOptions = useMemo<readonly CatalogOption<string>[]>(
    () =>
      nodes.map((node) => ({
        value: node.id,
        label: `${maskText(node.label)}（${NODE_KIND_LABEL_MAP[node.type] ?? node.type}）`,
      })),
    [nodes, maskText],
  );

  const handleToggleFlag = async (nodeId: string, flagId: string) => {
    setErrorText(null);
    if (payload?.onToggleAiFlagResolved) {
      await payload.onToggleAiFlagResolved(nodeId, flagId);
      return;
    }
    const res = await toggleNodeAiFlagResolved(nodeId, flagId);
    if (!res.ok) {
      setErrorText(res.error.message);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    if (!targetNodeId || !note.trim()) {
      setErrorText('対象ノードと確認メモを入力してください。');
      return;
    }
    setSubmitting(true);
    try {
      await attachAiFlagToNode(targetNodeId, severity, note.trim());
      setNote('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {selectedNode ? (
        <NodeFlagsCompactPanel
          nodeId={selectedNode.id}
          nodeTitle={maskText(selectedNode.label)}
          flags={existingFlags}
          onToggleFlagResolved={(nodeId, flagId) => {
            void handleToggleFlag(nodeId, flagId);
          }}
        />
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-700"
      >
        <UiSelect
          label="対象ノード"
          ariaLabel="対象ノード"
          value={targetNodeId}
          options={nodeSelectOptions}
          onChange={setTargetNodeId}
        />
        <UiSelect
          label="重要度"
          ariaLabel="重要度"
          value={severity}
          options={FLAG_SEVERITY_CATALOG}
          onChange={setSeverity}
        />
        <UiTextArea
          label="新しい確認・リスクメモ"
          ariaLabel="新しい確認・リスクメモ"
          rows={2}
          value={note}
          onChange={setNote}
          placeholder="例: 契約書の第8条原本ページが未スキャン"
        />
        {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
        <UiButton type="submit" variant="primary" size="md" fullWidth disabled={submitting}>
          {submitting ? '保存中...' : '要確認メモを付与する'}
        </UiButton>
      </form>
    </div>
  );
};

const ExistingEntityPlaceForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const { activeCase, addGraphNode, addGraphEdge, maskText } = useVault();
  const existingRefIds = useMemo(
    () => new Set((activeCase?.graphNodes ?? []).map((n) => n.refId)),
    [activeCase?.graphNodes],
  );

  const candidates = useMemo(() => {
    if (!activeCase) return [];
    const list: Array<{ type: GraphNodeKind; refId: string; label: string; placed: boolean }> = [];
    for (const ev of activeCase.evidences.filter((e) => !e.softDeleted)) {
      list.push({
        type: 'evidence',
        refId: ev.id,
        label: ev.title,
        placed: existingRefIds.has(ev.id),
      });
    }
    for (const doc of activeCase.documents.filter((d) => !d.softDeleted)) {
      list.push({
        type: 'document',
        refId: doc.id,
        label: doc.title,
        placed: existingRefIds.has(doc.id),
      });
    }
    for (const evt of activeCase.timelineEvents.filter((e) => !e.softDeleted)) {
      list.push({
        type: 'fact',
        refId: evt.id,
        label: evt.title,
        placed: existingRefIds.has(evt.id),
      });
    }
    for (const ctx of (activeCase.contexts ?? []).filter((c) => !c.softDeleted)) {
      list.push({
        type: 'context',
        refId: ctx.id,
        label: ctx.title,
        placed: existingRefIds.has(ctx.id),
      });
    }
    for (const act of activeCase.actors.filter((a) => !a.softDeleted)) {
      list.push({
        type: 'actor',
        refId: act.id,
        label: `${act.realName}（${act.roleLabel}）`,
        placed: existingRefIds.has(act.id),
      });
    }
    for (const agr of activeCase.agreements.filter((a) => !a.softDeleted)) {
      list.push({
        type: 'agreement',
        refId: agr.id,
        label: agr.title,
        placed: existingRefIds.has(agr.id),
      });
    }
    for (const tx of activeCase.transactions.filter((t) => !t.softDeleted)) {
      list.push({
        type: 'transaction',
        refId: tx.id,
        label: `${tx.amountYen.toLocaleString()}円 ${tx.memo ?? ''}`.trim(),
        placed: existingRefIds.has(tx.id),
      });
    }
    for (const law of activeCase.lawRefs.filter((l) => !l.softDeleted)) {
      list.push({
        type: 'law',
        refId: law.snapshot.lawRefId,
        label: `${law.snapshot.lawTitle} 第${law.snapshot.articleNum}条`,
        placed: existingRefIds.has(law.snapshot.lawRefId),
      });
    }
    for (const ddl of activeCase.deadlines.filter((d) => !d.softDeleted)) {
      list.push({
        type: 'deadline',
        refId: ddl.id,
        label: ddl.title,
        placed: existingRefIds.has(ddl.id),
      });
    }
    return list;
  }, [activeCase, existingRefIds]);

  const candidateOptions = useMemo<readonly CatalogOption<string>[]>(
    () =>
      candidates.map((c) => ({
        value: c.refId,
        label: `${maskText(c.label)} (${c.refId}) ${c.placed ? '（配置済）' : '（未配置）'}`,
      })),
    [candidates, maskText],
  );

  const [selectedRef, setSelectedRef] = useState(
    candidates.find((c) => !c.placed)?.refId ?? candidates[0]?.refId ?? '',
  );
  const [submitting, setSubmitting] = useState(false);

  const handlePlace = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = candidates.find((c) => c.refId === selectedRef);
    if (!chosen) return;
    setSubmitting(true);
    try {
      const pos = computePlacement(activeCase?.graphNodes.length ?? 0, payload?.originNodePosition);
      const createdNode = await addGraphNode({
        type: chosen.type,
        refId: chosen.refId,
        label: chosen.label,
        x: pos.x,
        y: pos.y,
      });
      await connectIfRequested(
        addGraphEdge,
        instance.originNodeId,
        createdNode?.id,
        payload?.autoConnectEdge,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  if (candidates.length === 0) {
    return (
      <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
        <p>
          配置可能な既存データがまだありません。キャンバス上部の「+
          追加」から主張・証跡・出来事を直接作成できます。
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handlePlace} className="space-y-3">
      <UiSelect
        label="配置する登録済みデータ"
        ariaLabel="配置する登録済みデータ"
        value={selectedRef}
        options={candidateOptions}
        onChange={setSelectedRef}
      />
      <UiButton type="submit" variant="primary" size="md" fullWidth disabled={submitting}>
        {submitting ? 'マップへ配置中...' : '選択データをマップへ配置'}
      </UiButton>
    </form>
  );
};

const MermaidExportPanel: React.FC<FormCommonProps> = ({ payload }) => {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const code = payload?.mermaidCode ?? 'flowchart LR\n';

  const handleCopy = async () => {
    setCopyError(null);
    const res = await safeCopyToClipboard(code);
    if (res.ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } else {
      setCopied(false);
      setCopyError(res.errorMessage);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-600 dark:text-slate-400">
        事件マップのノード・接続を Mermaid
        構文へ書き出しました。資料や外部ノートへそのまま貼り付けできます。
      </p>
      <pre className="max-h-64 overflow-auto rounded-md border border-slate-200 bg-slate-100 dark:bg-slate-950 p-3 font-mono text-xs text-emerald-800 dark:text-emerald-300 dark:border-slate-700">
        {code}
      </pre>
      {copyError ? <UiNoticeBanner tone="error" message={copyError} /> : null}
      <UiButton
        variant="primary"
        size="md"
        fullWidth
        leadingIcon={copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        onClick={() => void handleCopy()}
      >
        {copied ? 'コピーしました' : 'Mermaid 構文をコピー'}
      </UiButton>
    </div>
  );
};

const ScenarioGuidePanel: React.FC<FormCommonProps> = ({ onClose }) => {
  const { activeCase, getCurrentIso } = useVault();
  const { policy, openWindow, navigateToTab } = useModelessWindows();

  const metrics = useMemo<CaseWorkflowMetrics>(() => {
    const nodes = activeCase?.graphNodes ?? [];
    const edges = activeCase?.graphEdges ?? [];
    const claims = (activeCase?.claims ?? []).filter((c) => c.softDeleted !== true);
    const backedClaimRefIds = new Set<string>();
    for (const edge of edges) {
      if (edge.type === 'supports' || edge.type === 'legal-basis') {
        const targetNode = nodes.find((n) => n.id === edge.targetId);
        if (targetNode) backedClaimRefIds.add(targetNode.refId);
      }
    }
    const unbackedClaimCount = claims.filter(
      (c) => c.linkedRefs.length === 0 && !backedClaimRefIds.has(c.claimId),
    ).length;
    const todayYmd = getCurrentIso().slice(0, 10);
    const overdueDeadlineCount = (activeCase?.deadlines ?? []).filter(
      (d) => !d.softDeleted && d.dueDateYmd <= todayYmd,
    ).length;

    return {
      nodeCount: nodes.length,
      claimCount: claims.length,
      unbackedClaimCount,
      evidenceCount: (activeCase?.evidences ?? []).filter((e) => !e.softDeleted).length,
      eventCount: (activeCase?.timelineEvents ?? []).filter((e) => !e.softDeleted).length,
      transactionCount: (activeCase?.transactions ?? []).filter((t) => !t.softDeleted).length,
      overdueDeadlineCount,
    };
  }, [activeCase, getCurrentIso]);

  const recommended = useMemo(() => {
    const res = policy.recommendScenarios(metrics);
    return res.ok ? res.value : [];
  }, [policy, metrics]);

  const allScenarios = useMemo(() => policy.listUserScenarios(), [policy]);

  const launchScenario = (scenario: UserScenarioDescriptor, mode: 'modeless' | 'tab') => {
    if (mode === 'modeless' && scenario.quickModelessKind) {
      openWindow({
        dedupeKey: `scenario:${scenario.quickModelessKind}:new`,
        kind: scenario.quickModelessKind,
        title: scenario.title.replace(/^\d+\.\s*/, ''),
        launchedFromWorkbenchWindow: true,
      });
      return;
    }
    navigateToTab(scenario.targetTab, scenario.targetSubTab);
    onClose();
  };

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          <Compass className="h-3.5 w-3.5" />
          現在の事案状況からおすすめの作業
        </div>
        <div className="space-y-2">
          {recommended.map((rec) => (
            <UiSurfaceCard key={rec.scenario.id} padding="sm" className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {rec.scenario.title}
                </div>
                {rec.priority === 'high' ? <UiBadge tone="warn" label="優先" /> : null}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">{rec.reason}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {rec.scenario.quickModelessKind ? (
                  <UiButton
                    variant="primary"
                    size="sm"
                    onClick={() => launchScenario(rec.scenario, 'modeless')}
                  >
                    モーダレスで開始
                  </UiButton>
                ) : null}
                <UiButton
                  variant="secondary"
                  size="sm"
                  trailingIcon={<ArrowRight className="h-3.5 w-3.5" />}
                  onClick={() => launchScenario(rec.scenario, 'tab')}
                >
                  画面を開く
                </UiButton>
              </div>
            </UiSurfaceCard>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          全 8 利用シナリオ一覧
        </div>
        <div className="divide-y divide-slate-200 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {allScenarios.map((scenario) => (
            <UiListRow
              key={scenario.id}
              contentSlot={
                <div className="min-w-0 text-xs">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {scenario.title}
                  </div>
                  <div className="truncate text-slate-500 dark:text-slate-400">
                    {scenario.whenToUse}
                  </div>
                </div>
              }
              trailingSlot={
                <UiButton
                  variant="secondary"
                  size="sm"
                  onClick={() => launchScenario(scenario, 'tab')}
                >
                  移動
                </UiButton>
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
};

const DeadlineQuickRecordForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const {
    addLegalDeadline,
    updateEntityTemporalExpression,
    addGraphNode,
    addGraphEdge,
    activeCase,
    maskText,
  } = useVault();
  const [title, setTitle] = useState('');
  const [dueDateYmd, setDueDateYmd] = useState('');
  const [category, setCategory] = useState<LegalDeadline['category']>('unset');
  const [lawRef, setLawRef] = useState('');
  const [temporalExpression, setTemporalExpression] =
    useState<TemporalExpression>(DEFAULT_UNKNOWN_TEMPORAL);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const temporalAnchors = useMemo(
    () => toTemporalPickerAnchors(activeCase, maskText),
    [activeCase, maskText],
  );
  const temporalValidation = useMemo(
    () => evaluateTemporalExpressionPickerValidation(temporalExpression, null),
    [temporalExpression],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    const effectiveDueDate =
      dueDateYmd || extractYmdFromTemporalExpression(temporalExpression) || '';
    if (!title.trim() || !effectiveDueDate) {
      setErrorText('期限名と満了日（YYYY-MM-DD）を入力してください。');
      return;
    }
    if (!temporalValidation.isValid) {
      setErrorText(temporalValidation.errorMessage ?? '発生時期・順序の入力を確認してください。');
      return;
    }
    setSubmitting(true);
    try {
      const res = await addLegalDeadline({
        title: title.trim(),
        dueDateYmd: effectiveDueDate,
        category,
        lawRef: lawRef.trim() || undefined,
        originEventId: instance.originRefId?.startsWith('EVT-') ? instance.originRefId : undefined,
      });
      if (!res.ok) {
        setErrorText(res.error.message);
        return;
      }
      if (temporalExpression.kind !== 'unknown') {
        const tempRes = await updateEntityTemporalExpression({
          entityRefId: res.value.id,
          temporalExpression,
        });
        if (!tempRes.ok) {
          setErrorText(tempRes.error.message);
          return;
        }
      }
      const existingCount = activeCase?.graphNodes.length ?? 0;
      const pos = computePlacement(existingCount, payload?.originNodePosition);
      const createdNode = await addGraphNode({
        type: 'deadline',
        refId: res.value.id,
        label: res.value.title,
        x: pos.x,
        y: pos.y,
      });
      await connectIfRequested(
        addGraphEdge,
        instance.originNodeId,
        createdNode?.id,
        payload?.autoConnectEdge,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <AutoConnectNotice
        originLabel={payload?.originNodeLabel}
        originRefId={instance.originRefId}
        autoConnect={payload?.autoConnectEdge}
      />
      <UiTextField
        label="法的期限・期日名"
        ariaLabel="法的期限・期日名"
        value={title}
        onChange={setTitle}
        placeholder="例: 貸金返還請求権の消滅時効 / 第1回口頭弁論期日"
      />
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiTextField
          type="date"
          label="満了日・期日"
          ariaLabel="満了日・期日"
          value={dueDateYmd}
          onChange={setDueDateYmd}
        />
        <UiSelect
          label="種別"
          ariaLabel="種別"
          value={category}
          options={DEADLINE_CATEGORY_SELECT_OPTIONS}
          onChange={setCategory}
        />
      </div>
      <UnifiedTemporalExpressionPicker
        value={temporalExpression}
        onChange={setTemporalExpression}
        anchorOptions={temporalAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={submitting}
        externalValidationError={null}
        compact={true}
      />
      <UiTextField
        label="根拠条文・メモ（任意）"
        ariaLabel="根拠条文・メモ"
        value={lawRef}
        onChange={setLawRef}
        placeholder="例: 民法166条1項1号"
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton
        type="submit"
        variant="primary"
        size="md"
        fullWidth
        disabled={submitting || !temporalValidation.isValid}
      >
        {submitting ? '保存中...' : '法的期限を登録してマップへ配置'}
      </UiButton>
    </form>
  );
};

const AgreementQuickRegisterForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const {
    activeCase,
    maskText,
    addAgreementAndExpand,
    updateEntityTemporalExpression,
    addGraphNode,
    addGraphEdge,
    getCurrentIso,
  } = useVault();
  const [title, setTitle] = useState('');
  const [scheduleType, setScheduleType] = useState<PaymentAgreement['scheduleType']>('installment');
  const [amountText, setAmountText] = useState('');
  const [installmentCountText, setInstallmentCountText] = useState('1');
  const [startDateYmd, setStartDateYmd] = useState(() => getCurrentIso().slice(0, 10));
  const [basisEvidenceId, setBasisEvidenceId] = useState('');
  const [temporalExpression, setTemporalExpression] =
    useState<TemporalExpression>(DEFAULT_UNKNOWN_TEMPORAL);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const temporalAnchors = useMemo(
    () => toTemporalPickerAnchors(activeCase, maskText),
    [activeCase, maskText],
  );
  const temporalValidation = useMemo(
    () => evaluateTemporalExpressionPickerValidation(temporalExpression, null),
    [temporalExpression],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    const amountYen = Number(amountText);
    const installmentCount = Number(installmentCountText);
    if (!title.trim() || !Number.isInteger(amountYen) || amountYen <= 0) {
      setErrorText('合意タイトルと正の整数金額（円）を入力してください。');
      return;
    }
    if (
      scheduleType === 'installment' &&
      (!Number.isInteger(installmentCount) || installmentCount < 1)
    ) {
      setErrorText('分割回数は1以上の整数を入力してください。');
      return;
    }
    if (!temporalValidation.isValid) {
      setErrorText(temporalValidation.errorMessage ?? '発生時期・順序の入力を確認してください。');
      return;
    }
    setSubmitting(true);
    try {
      const res = await addAgreementAndExpand({
        title: title.trim(),
        scheduleType,
        amountYen,
        startDateYmd,
        totalInstallments: scheduleType === 'installment' ? installmentCount : 1,
        dueDayOfMonth: Number(startDateYmd.slice(8, 10)) || 25,
        annualInterestRateBps: 300,
        basisEvidenceId: basisEvidenceId.trim() || undefined,
      });
      if (!res.ok) {
        setErrorText(res.error.message);
        return;
      }
      if (temporalExpression.kind !== 'unknown') {
        const tempRes = await updateEntityTemporalExpression({
          entityRefId: res.value.id,
          temporalExpression,
        });
        if (!tempRes.ok) {
          setErrorText(tempRes.error.message);
          return;
        }
      }
      const pos = computePlacement(activeCase?.graphNodes.length ?? 0, payload?.originNodePosition);
      const createdNode = await addGraphNode({
        type: 'agreement',
        refId: res.value.id,
        label: res.value.title,
        x: pos.x,
        y: pos.y,
      });
      await connectIfRequested(
        addGraphEdge,
        instance.originNodeId,
        createdNode?.id,
        payload?.autoConnectEdge,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <AutoConnectNotice
        originLabel={payload?.originNodeLabel}
        originRefId={instance.originRefId}
        autoConnect={payload?.autoConnectEdge}
      />
      <UiTextField
        label="契約・支払合意タイトル"
        ariaLabel="契約・支払合意タイトル"
        value={title}
        onChange={setTitle}
        placeholder="例: 金銭消費貸借契約 / 業務委託報酬合意"
      />
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiSelect
          label="支払形式"
          ariaLabel="支払形式"
          value={scheduleType ?? 'installment'}
          options={PAYMENT_SCHEDULE_CATALOG}
          onChange={(next) => setScheduleType(next)}
        />
        <UiTextField
          type="number"
          min={1}
          step={1}
          label="1回あたり / 一括金額（円）"
          ariaLabel="1回あたり / 一括金額"
          value={amountText}
          onChange={setAmountText}
          placeholder="例: 50000"
        />
      </div>
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiTextField
          type="date"
          label="初回支払期日"
          ariaLabel="初回支払期日"
          value={startDateYmd}
          onChange={setStartDateYmd}
        />
        <UiTextField
          type="number"
          min={1}
          max={120}
          step={1}
          label="回数（分割/定期）"
          ariaLabel="回数"
          value={installmentCountText}
          onChange={setInstallmentCountText}
        />
      </div>
      <UnifiedTemporalExpressionPicker
        value={temporalExpression}
        onChange={setTemporalExpression}
        anchorOptions={temporalAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={submitting}
        externalValidationError={null}
        compact={true}
      />
      <UiTextField
        label="根拠証跡ID（任意）"
        ariaLabel="根拠証跡ID"
        value={basisEvidenceId}
        onChange={setBasisEvidenceId}
        placeholder="例: E-001"
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton
        type="submit"
        variant="primary"
        size="md"
        fullWidth
        disabled={submitting || !temporalValidation.isValid}
      >
        {submitting ? '登録・予定展開中...' : '合意を登録して支払予定を展開'}
      </UiButton>
    </form>
  );
};

const OrgRelationRecordForm: React.FC<FormCommonProps> = ({ payload, onClose }) => {
  const { activeCase, globalData, addGraphEdge, livePseudonymMode, maskText } = useVault();
  const actors = useMemo(
    () =>
      [...globalData.actors, ...(activeCase?.actors ?? [])].filter((a) => a.softDeleted !== true),
    [globalData.actors, activeCase?.actors],
  );
  const [fromActorId, setFromActorId] = useState(
    payload?.prefillFromActorId ?? actors[0]?.id ?? '',
  );
  const [toActorId, setToActorId] = useState(
    actors.find((a) => a.id !== (payload?.prefillFromActorId ?? actors[0]?.id))?.id ??
      actors[0]?.id ??
      '',
  );
  const [edgeType, setEdgeType] = useState<'hierarchy' | 'relation' | 'money-flow'>('relation');
  const [label, setLabel] = useState('');
  const [validFromYmd, setValidFromYmd] = useState('');
  const [validToYmd, setValidToYmd] = useState('');
  const [basisRefsText, setBasisRefsText] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const actorOptions = useMemo<readonly CatalogOption<string>[]>(
    () =>
      actors.map((a) => ({
        value: a.id,
        label: `${a.id} · ${livePseudonymMode ? a.aliasName : maskText(a.realName)}`,
      })),
    [actors, livePseudonymMode, maskText],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    if (!fromActorId || !toActorId || fromActorId === toActorId) {
      setErrorText('異なる起点・終点の人物/法人を選択してください。');
      return;
    }
    if (validFromYmd && validToYmd && validFromYmd > validToYmd) {
      setErrorText('有効期間の開始日が終了日より後になっています。');
      return;
    }
    setSubmitting(true);
    try {
      const parsedBasis = basisRefsText
        .split(/[\s,、]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const periodLabel =
        validFromYmd || validToYmd ? `${validFromYmd || ''}〜${validToYmd || ''}` : undefined;
      await addGraphEdge({
        sourceId: fromActorId,
        targetId: toActorId,
        type: edgeType,
        label: label.trim() || EDGE_LABELS[edgeType],
        basisRefs: parsedBasis,
        periodLabel,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  if (actors.length < 2) {
    return (
      <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
        <p>関係線を登録するには、先に2名以上の人物・法人を登録してください。</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiSelect
          label="起点（人物・法人）"
          ariaLabel="起点の人物・法人"
          value={fromActorId}
          options={actorOptions}
          onChange={setFromActorId}
        />
        <UiSelect
          label="終点（人物・法人）"
          ariaLabel="終点の人物・法人"
          value={toActorId}
          options={actorOptions}
          onChange={setToActorId}
        />
      </div>
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiSelect
          label="関係種別"
          ariaLabel="関係種別"
          value={edgeType}
          options={ORG_EDGE_KIND_CATALOG}
          onChange={setEdgeType}
        />
        <UiTextField
          label="関係ラベル"
          ariaLabel="関係ラベル"
          value={label}
          onChange={setLabel}
          placeholder="例: 業務委託契約 / 上長指示"
        />
      </div>
      <div className="grid grid-cols-1 @[380px]:grid-cols-2 gap-2">
        <UiTextField
          type="date"
          label="開始日（任意）"
          ariaLabel="開始日"
          value={validFromYmd}
          onChange={setValidFromYmd}
        />
        <UiTextField
          type="date"
          label="終了日（任意）"
          ariaLabel="終了日"
          value={validToYmd}
          onChange={setValidToYmd}
        />
      </div>
      <UiTextField
        label="根拠ID（任意・カンマ区切り）"
        ariaLabel="根拠ID"
        value={basisRefsText}
        onChange={setBasisRefsText}
        placeholder="例: E-001, MSG-003"
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton type="submit" variant="primary" size="md" fullWidth disabled={submitting}>
        {submitting ? '登録中...' : '関係線を登録'}
      </UiButton>
    </form>
  );
};

const DocQuickCreateForm: React.FC<FormCommonProps> = ({ instance, payload, onClose }) => {
  const {
    activeCase,
    maskText,
    createWorkingDoc,
    updateEntityTemporalExpression,
    addGraphNode,
    addGraphEdge,
  } = useVault();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [temporalExpression, setTemporalExpression] =
    useState<TemporalExpression>(DEFAULT_UNKNOWN_TEMPORAL);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const temporalAnchors = useMemo(
    () => toTemporalPickerAnchors(activeCase, maskText),
    [activeCase, maskText],
  );
  const temporalValidation = useMemo(
    () => evaluateTemporalExpressionPickerValidation(temporalExpression, null),
    [temporalExpression],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    if (!title.trim()) {
      setErrorText('作成文書のタイトルを入力してください。');
      return;
    }
    if (!temporalValidation.isValid) {
      setErrorText(temporalValidation.errorMessage ?? '発生時期・順序の入力を確認してください。');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createWorkingDoc({
        title: title.trim(),
        docKind: externalUrl.trim() ? 'google-doc-link' : 'markdown',
        content: content.trim() || `# ${title.trim()}\n\n`,
        externalUrl: externalUrl.trim() || undefined,
      });
      if (!created) {
        setErrorText('作成文書の保存に失敗しました。');
        return;
      }
      if (temporalExpression.kind !== 'unknown') {
        const tempRes = await updateEntityTemporalExpression({
          entityRefId: created.id,
          temporalExpression,
        });
        if (!tempRes.ok) {
          setErrorText(tempRes.error.message);
          return;
        }
      }
      const pos = computePlacement(activeCase?.graphNodes.length ?? 0, payload?.originNodePosition);
      const createdNode = await addGraphNode({
        type: 'document',
        refId: created.id,
        label: created.title,
        x: pos.x,
        y: pos.y,
      });
      await connectIfRequested(
        addGraphEdge,
        instance.originNodeId,
        createdNode?.id,
        payload?.autoConnectEdge,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <AutoConnectNotice
        originLabel={payload?.originNodeLabel}
        originRefId={instance.originRefId}
        autoConnect={payload?.autoConnectEdge}
      />
      <UiTextField
        label="作成文書タイトル"
        ariaLabel="作成文書タイトル"
        value={title}
        onChange={setTitle}
        placeholder="例: 事実経緯書ドラフト / 支払督促通知案"
      />
      <UiTextField
        type="url"
        label="Google Docs / Sheets URL（任意）"
        ariaLabel="外部文書URL"
        value={externalUrl}
        onChange={setExternalUrl}
        placeholder="https://docs.google.com/..."
      />
      <UnifiedTemporalExpressionPicker
        value={temporalExpression}
        onChange={setTemporalExpression}
        anchorOptions={temporalAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={submitting}
        externalValidationError={null}
        compact={true}
      />
      <UiTextArea
        label="書き出しメモ・本文下書き（任意）"
        ariaLabel="書き出しメモ・本文下書き"
        rows={4}
        value={content}
        onChange={setContent}
        placeholder="要点や引用予定の証跡ID等を記入..."
      />
      {errorText ? <UiNoticeBanner tone="error" message={errorText} /> : null}
      <UiButton
        type="submit"
        variant="primary"
        size="md"
        fullWidth
        disabled={submitting || !temporalValidation.isValid}
      >
        {submitting ? '作成中...' : '作成文書を作成してマップへ配置'}
      </UiButton>
    </form>
  );
};

export const ModelessWindowBody: React.FC<FormCommonProps> = (props) => {
  const { jumpToGraph, minimizeWindow, openAiSettings } = useModelessWindows();
  const focusId = props.payload?.focusedEntityId ?? props.instance.originRefId ?? null;
  const handleJumpToGraph = (refId: string) => {
    if (props.instance.maximized) {
      minimizeWindow(props.instance.id);
    }
    jumpToGraph(refId);
  };
  switch (props.instance.kind) {
    case 'entity-full-editor':
    case 'actor-editor':
      return <EntityFullEditorPanel {...props} />;
    case 'context-quick-record':
      return <ContextQuickRecordForm {...props} />;
    case 'edge-editor':
    case 'edge-connect':
      return <EdgeEditorPanel {...props} />;
    case 'node-connections':
      return <NodeConnectionsPanel {...props} />;
    case 'node-detail':
      return <NodeDetailPanel {...props} />;
    case 'claim-editor':
      return <ClaimEditorForm {...props} />;
    case 'evidence-quick-ingest':
      return <EvidenceQuickIngestForm {...props} />;
    case 'event-quick-record':
      return <EventQuickRecordForm {...props} />;
    case 'deadline-quick-record':
      return <DeadlineQuickRecordForm {...props} />;
    case 'actor-quick-register':
      return <ActorQuickRegisterForm {...props} />;
    case 'agreement-quick-register':
      return <AgreementQuickRegisterForm {...props} />;
    case 'transaction-quick-record':
      return <TransactionQuickRecordForm {...props} />;
    case 'org-relation-record':
      return <OrgRelationRecordForm {...props} />;
    case 'doc-quick-create':
      return <DocQuickCreateForm {...props} />;
    case 'node-flag':
      return <NodeFlagForm {...props} />;
    case 'existing-entity-place':
      return <ExistingEntityPlaceForm {...props} />;
    case 'mermaid-export':
      return <MermaidExportPanel {...props} />;
    case 'scenario-guide':
      return <ScenarioGuidePanel {...props} />;
    case 'evidence-workbench':
      return (
        <EvidenceWorkspaceView
          focusedEntityId={focusId}
          focusedSubTab="originals"
          focusSeq={props.instance.zIndex}
          onJumpToGraph={handleJumpToGraph}
        />
      );
    case 'document-workbench':
      return (
        <EvidenceWorkspaceView
          focusedEntityId={focusId}
          focusedSubTab="documents"
          focusSeq={props.instance.zIndex}
          onJumpToGraph={handleJumpToGraph}
        />
      );
    case 'chat-workbench':
      return (
        <EvidenceWorkspaceView
          focusedEntityId={focusId}
          focusedSubTab="chats"
          focusSeq={props.instance.zIndex}
          onJumpToGraph={handleJumpToGraph}
        />
      );
    case 'timeline-workbench':
      return (
        <TimelinePersonOrgView
          focusedEntityId={focusId}
          focusedSubTab="timeline"
          focusSeq={props.instance.zIndex}
          onJumpToGraph={handleJumpToGraph}
        />
      );
    case 'actor-dossier':
      return (
        <TimelinePersonOrgView
          focusedEntityId={focusId}
          focusedSubTab="person-view"
          focusSeq={props.instance.zIndex}
          onJumpToGraph={handleJumpToGraph}
        />
      );
    case 'org-chart-workbench':
      return (
        <TimelinePersonOrgView
          focusedEntityId={focusId}
          focusedSubTab="org"
          focusSeq={props.instance.zIndex}
          requestedFormat={props.payload?.requestedFormat}
          onJumpToGraph={handleJumpToGraph}
        />
      );
    case 'law-research':
      return (
        <AiAndLawView
          focusedEntityId={focusId}
          focusSeq={props.instance.zIndex}
          initialSubTab="laws"
          originNodeId={props.instance.originNodeId}
          onJumpToGraph={handleJumpToGraph}
          onOpenAiSettings={openAiSettings}
        />
      );
    case 'ai-checklist-workbench':
      return (
        <AiAndLawView
          focusedEntityId={focusId}
          focusSeq={props.instance.zIndex}
          initialSubTab={props.payload?.initialSubTab === 'ai-audit' ? 'ai-audit' : 'checklist'}
          originNodeId={props.instance.originNodeId}
          onJumpToGraph={handleJumpToGraph}
          onOpenAiSettings={openAiSettings}
        />
      );
  }
};
