/**
 * Pure mappers and canonical UI catalogs bridging VaultStore CaseRecord entities
 * to U-02 EntityFullEditorForm and U-03 GraphEdgeEditorForm.
 */
import type {
  AiActorKind,
  AiEvidenceCategory,
  AiTransactionKind,
} from '../../domain/ai/aiConsultantToolEngine.contract';
import {
  type CatalogOption,
  CLAIM_ADMISSION_STATUS_CATALOG,
  CLAIM_SIDE_CATALOG,
  CONTEXT_CATEGORY_CATALOG,
  GRAPH_NODE_KIND_CATALOG,
  type GraphNodeKind,
  TEMPORAL_BOUND_KIND_CATALOG,
  TEMPORAL_EXPRESSION_KIND_CATALOG,
  TIME_PRECISION_CATALOG,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { PaymentScheduleType } from '../../domain/finance/contractPaymentLedgerEngine.contract';
import { legalDeadlineEngine } from '../../domain/timeline/legalDeadlineEngine';
import { CANONICAL_LEGAL_DEADLINE_CATEGORIES } from '../../domain/timeline/legalDeadlineEngine.contract';
import type { ActorRecord, CaseRecord } from '../../store/contracts';
import type {
  EntityEditorActorOption,
  EntityEditorCatalogs,
  EntityEditorTemporalAnchorOption,
  EntityFullEditorDraft,
} from '../pure/entityFullEditorForm.contract';

export const ACTOR_KIND_CATALOG: readonly CatalogOption<AiActorKind>[] = [
  { value: 'unset', label: '未分類（あとで設定）' },
  { value: 'person', label: '個人' },
  { value: 'organization', label: '法人・会社・団体' },
  { value: 'department', label: '部署・支店・店舗' },
  { value: 'public-agency', label: '官公庁・裁判所・自治体' },
  { value: 'professional', label: '弁護士・司法書士・専門家' },
  { value: 'account-anonymous', label: 'SNSアカウント・匿名発信者' },
  { value: 'other', label: 'その他' },
] as const;

export const EVIDENCE_CATEGORY_CATALOG: readonly CatalogOption<AiEvidenceCategory>[] = [
  { value: 'unset', label: '未分類（あとで設定・AI提案可）' },
  { value: 'contract', label: '契約書・合意書' },
  { value: 'bank-passbook', label: '振込明細・通帳' },
  { value: 'receipt-invoice', label: '領収書・請求書・見積書' },
  { value: 'chat-export', label: 'チャット・メール履歴' },
  { value: 'sns-web', label: 'SNS投稿・Web画面保存' },
  { value: 'call-log', label: '通話履歴・着信記録' },
  { value: 'photo-video', label: '写真・動画' },
  { value: 'audio', label: '録音データ' },
  { value: 'notice', label: '通知書・内容証明' },
  { value: 'medical-certificate', label: '診断書・医療記録' },
  { value: 'work-record', label: '勤怠・給与・業務記録' },
  { value: 'official-certificate', label: '公的証明書・登記・戸籍' },
  { value: 'memo-diary', label: 'メモ・日記・手記' },
  { value: 'other', label: 'その他' },
] as const;

export const TRANSACTION_KIND_CATALOG: readonly CatalogOption<AiTransactionKind>[] = [
  { value: 'unset', label: '未分類（あとで設定）' },
  { value: 'actual-payment', label: '実払・振込実績' },
  { value: 'unpaid', label: '未払・滞納' },
  { value: 'partial', label: '一部弁済' },
  { value: 'one-time', label: '一時金・損害額' },
  { value: 'refund', label: '返金' },
  { value: 'scheduled', label: '支払予定' },
  { value: 'claim-billing', label: '請求・売掛' },
  { value: 'deposit-security', label: '敷金・預り金・保証金' },
  { value: 'expense-cost', label: '立替経費・実費' },
  { value: 'offset', label: '相殺' },
  { value: 'other', label: 'その他' },
] as const;

export const PAYMENT_SCHEDULE_CATALOG: readonly CatalogOption<PaymentScheduleType>[] = [
  { value: 'unset', label: '未分類（あとで設定）' },
  { value: 'installment', label: '分割払' },
  { value: 'lump-sum', label: '一括払' },
  { value: 'monthly-recurring', label: '毎月定期払' },
  { value: 'milestone', label: '出来高・マイルストーン払' },
  { value: 'on-demand', label: '随時請求・都度払' },
  { value: 'other', label: 'その他' },
] as const;

export const ORG_EDGE_KIND_CATALOG: readonly CatalogOption<
  'hierarchy' | 'relation' | 'money-flow'
>[] = [
  { value: 'relation', label: '事実関係・契約関係' },
  { value: 'hierarchy', label: '指揮系統・雇用' },
  { value: 'money-flow', label: '資金移動・支払関係' },
] as const;

export const FLAG_SEVERITY_CATALOG: readonly CatalogOption<'warn' | 'risk'>[] = [
  { value: 'warn', label: '要確認（裏付け補足・確認待ち）' },
  { value: 'risk', label: '高リスク（矛盾・期限切迫・立証欠落）' },
] as const;

export const ENTITY_EDITOR_CATALOGS: EntityEditorCatalogs = {
  contextCategories: CONTEXT_CATEGORY_CATALOG,
  deadlineCategories: CANONICAL_LEGAL_DEADLINE_CATEGORIES,
  actorKinds: ACTOR_KIND_CATALOG,
  evidenceCategories: EVIDENCE_CATEGORY_CATALOG,
  transactionKinds: TRANSACTION_KIND_CATALOG,
  scheduleTypes: PAYMENT_SCHEDULE_CATALOG,
  claimSides: CLAIM_SIDE_CATALOG,
  admissionStatuses: CLAIM_ADMISSION_STATUS_CATALOG,
  timePrecisions: TIME_PRECISION_CATALOG,
  temporalExpressionKinds: TEMPORAL_EXPRESSION_KIND_CATALOG,
  temporalBoundKinds: TEMPORAL_BOUND_KIND_CATALOG,
};

export const NODE_KIND_LABEL_MAP: Readonly<Record<GraphNodeKind, string>> = Object.fromEntries(
  GRAPH_NODE_KIND_CATALOG.map((item) => [item.value, item.label]),
) as Readonly<Record<GraphNodeKind, string>>;

export function buildAvailableTemporalAnchors(
  activeCase: CaseRecord,
  maskText: (text: string) => string,
): readonly EntityEditorTemporalAnchorOption[] {
  const seen = new Set<string>();
  const out: EntityEditorTemporalAnchorOption[] = [];
  const push = (refId: string, title: string, kind: GraphNodeKind, dateSummary?: string | null) => {
    if (!refId || seen.has(refId)) return;
    seen.add(refId);
    const maskedTitle = maskText(title).trim();
    out.push({
      refId,
      title: maskedTitle || refId,
      kindLabel: NODE_KIND_LABEL_MAP[kind] ?? kind,
      dateSummary: dateSummary ?? null,
    });
  };

  for (const ev of activeCase.timelineEvents) {
    if (ev.softDeleted) continue;
    push(ev.id, ev.title, 'fact', ev.occurredAt ?? null);
  }
  for (const ctx of activeCase.contexts ?? []) {
    if (ctx.softDeleted) continue;
    push(ctx.id, ctx.title, 'context', ctx.periodNote ?? null);
  }
  for (const clm of activeCase.claims ?? []) {
    if (clm.softDeleted) continue;
    push(clm.claimId, clm.title, 'claim', clm.referenceDateYmd ?? null);
  }
  for (const e of activeCase.evidences) {
    if (e.softDeleted) continue;
    push(e.id, e.title, 'evidence', null);
  }
  for (const d of activeCase.documents) {
    if (d.softDeleted) continue;
    push(d.id, d.title, 'document', null);
  }
  for (const m of activeCase.messages) {
    if (m.softDeleted) continue;
    push(m.id, m.title ?? m.body.slice(0, 40), 'message', m.occurredAtIso.slice(0, 10));
  }
  for (const a of activeCase.agreements) {
    if (a.softDeleted) continue;
    push(a.id, a.title, 'agreement', a.startDateYmd);
  }
  for (const t of activeCase.transactions) {
    if (t.softDeleted) continue;
    push(
      t.id,
      t.title ?? `${t.amountYen.toLocaleString('ja-JP')}円 ${t.memo ?? ''}`.trim(),
      'transaction',
      t.actualDateYmd ?? t.dueDateYmd ?? null,
    );
  }
  for (const ddl of activeCase.deadlines) {
    if (ddl.softDeleted) continue;
    push(ddl.id, ddl.title, 'deadline', ddl.dueDateYmd);
  }
  return out;
}

export function buildEditorActorOptions(
  globalActors: readonly ActorRecord[],
  caseActors: readonly ActorRecord[],
  livePseudonymMode: boolean,
  maskText: (text: string) => string,
): readonly EntityEditorActorOption[] {
  const merged = [...globalActors, ...caseActors].filter((a) => a.softDeleted !== true);
  const seen = new Set<string>();
  const out: EntityEditorActorOption[] = [];
  for (const actor of merged) {
    if (seen.has(actor.id)) continue;
    seen.add(actor.id);
    out.push({
      actorId: actor.id,
      displayName: livePseudonymMode ? actor.aliasName : maskText(actor.realName),
      roleLabel: maskText(actor.roleLabel),
    });
  }
  return out;
}

export function buildEntityDraftFromCase(params: {
  readonly activeCase: CaseRecord;
  readonly globalActors: readonly ActorRecord[];
  readonly kind: GraphNodeKind;
  readonly refId: string;
}): EntityFullEditorDraft | null {
  const { activeCase, globalActors, kind, refId } = params;
  switch (kind) {
    case 'fact': {
      const evt = activeCase.timelineEvents.find((e) => e.id === refId);
      if (!evt) return null;
      return {
        kind: 'fact',
        refId: evt.id,
        title: evt.title,
        description: evt.description,
        occurredAt: evt.occurredAt ?? '',
        precision: evt.precision,
        temporalExpression: evt.temporalExpression ?? undefined,
        involvedActorIds: evt.involvedActorIds ?? [],
        linkedRefs: evt.linkedRefs,
        editReason: '',
      };
    }
    case 'context': {
      const ctx = (activeCase.contexts ?? []).find((c) => c.id === refId);
      if (!ctx) return null;
      return {
        kind: 'context',
        refId: ctx.id,
        title: ctx.title,
        description: ctx.description,
        category: ctx.category,
        periodNote: ctx.periodNote ?? '',
        temporalExpression: ctx.temporalExpression ?? undefined,
        involvedActorIds: ctx.involvedActorIds ?? [],
        linkedRefs: ctx.evidenceIds ?? [],
      };
    }
    case 'claim': {
      const claim = (activeCase.claims ?? []).find((c) => c.claimId === refId);
      if (!claim) return null;
      return {
        kind: 'claim',
        refId: claim.claimId,
        title: claim.title,
        description: claim.statement,
        side: claim.side,
        admissionStatus: claim.admissionStatus,
        referenceDateYmd: claim.referenceDateYmd ?? '',
        temporalExpression: claim.temporalExpression ?? undefined,
        rebuttalNote: claim.rebuttalNote ?? '',
        involvedActorIds: claim.involvedActorIds ?? [],
        linkedRefs: claim.linkedRefs,
      };
    }
    case 'actor': {
      const actor = [...activeCase.actors, ...globalActors].find((a) => a.id === refId);
      if (!actor) return null;
      return {
        kind: 'actor',
        refId: actor.id,
        displayName: actor.realName,
        roleLabel: actor.roleLabel,
        actorKind: actor.kind,
        parentActorId: actor.parentActorId ?? '',
        bankAccountMemo: actor.bankAccountMemo ?? '',
        notes: actor.notes,
        aliasDisplayName: actor.aliasName,
      };
    }
    case 'evidence': {
      const ev = activeCase.evidences.find((e) => e.id === refId);
      if (!ev) return null;
      return {
        kind: 'evidence',
        refId: ev.id,
        title: ev.title,
        description: ev.ocrText,
        category: ev.category,
        groupKey: ev.groupKey ?? '',
        branchIndex: ev.branchIndex !== undefined ? String(ev.branchIndex) : '',
        temporalExpression: ev.temporalExpression ?? undefined,
        involvedActorIds: ev.involvedActorIds ?? [],
        linkedRefs: ev.linkedRefs ?? [],
        fileNameReadOnly: ev.fileName,
        sha256ReadOnly: ev.hashes.sha256,
        sha512ReadOnly: ev.hashes.sha512,
        mimeTypeReadOnly: ev.mimeType,
        recordedAtIsoReadOnly: ev.recordedAtIso,
      };
    }
    case 'document': {
      const doc = activeCase.documents.find((d) => d.id === refId);
      if (!doc) return null;
      return {
        kind: 'document',
        refId: doc.id,
        title: doc.title,
        description: '',
        bodyMarkdown: doc.content,
        temporalExpression: doc.temporalExpression ?? undefined,
        involvedActorIds: doc.involvedActorIds ?? [],
        linkedRefs: doc.linkedRefs ?? [],
      };
    }
    case 'message': {
      const msg = activeCase.messages.find((m) => m.id === refId);
      if (!msg) return null;
      return {
        kind: 'message',
        refId: msg.id,
        title: msg.title ?? msg.body.slice(0, 40),
        memo: msg.memo ?? '',
        actorId: msg.actorId ?? '',
        temporalExpression: msg.temporalExpression ?? undefined,
        involvedActorIds: msg.involvedActorIds ?? [],
        linkedRefs: msg.linkedRefs ?? [],
        senderRawReadOnly: msg.senderRaw,
        bodyReadOnly: msg.body,
        occurredAtIsoReadOnly: msg.occurredAtIso,
        fingerprintReadOnly: msg.fingerprint,
      };
    }
    case 'agreement': {
      const agr = activeCase.agreements.find((a) => a.id === refId);
      if (!agr) return null;
      return {
        kind: 'agreement',
        refId: agr.id,
        title: agr.title,
        description: agr.description ?? '',
        startDateYmd: agr.startDateYmd,
        maturityDateYmd: agr.maturityDateYmd ?? '',
        scheduleType: agr.scheduleType ?? 'installment',
        amountYen: String(agr.amountYen),
        totalInstallments: agr.totalInstallments !== undefined ? String(agr.totalInstallments) : '',
        dueDayOfMonth: agr.dueDayOfMonth !== undefined ? String(agr.dueDayOfMonth) : '',
        annualInterestRateBps: String(agr.annualInterestRateBps),
        payerActorId: agr.payerActorId ?? '',
        payeeActorId: agr.payeeActorId ?? '',
        temporalExpression: agr.temporalExpression ?? undefined,
        involvedActorIds: agr.involvedActorIds ?? [],
        linkedRefs: agr.basisEvidenceId ? [agr.basisEvidenceId] : [],
      };
    }
    case 'transaction': {
      const tx = activeCase.transactions.find((t) => t.id === refId);
      if (!tx) return null;
      return {
        kind: 'transaction',
        refId: tx.id,
        title: tx.title ?? `${tx.amountYen.toLocaleString('ja-JP')}円 ${tx.memo ?? ''}`.trim(),
        transactionKind: tx.kind,
        amountYen: String(tx.amountYen),
        dueDateYmd: tx.dueDateYmd ?? '',
        actualDateYmd: tx.actualDateYmd ?? '',
        payerActorId: tx.payerActorId ?? '',
        payeeActorId: tx.payeeActorId ?? '',
        memo: tx.memo ?? '',
        temporalExpression: tx.temporalExpression ?? undefined,
        involvedActorIds: tx.involvedActorIds ?? [],
        linkedRefs: [tx.evidenceRef, tx.messageRef].filter((r): r is string => Boolean(r)),
      };
    }
    case 'deadline': {
      const ddl = activeCase.deadlines.find((d) => d.id === refId);
      if (!ddl) return null;
      return {
        kind: 'deadline',
        refId: ddl.id,
        title: ddl.title,
        description: ddl.description ?? '',
        category: legalDeadlineEngine.normalizeCategory(ddl.category),
        dueDateYmd: ddl.dueDateYmd,
        lawRef: ddl.lawRef ?? '',
        completed: false,
        temporalExpression: ddl.temporalExpression ?? undefined,
        involvedActorIds: ddl.involvedActorIds ?? [],
      };
    }
    case 'law': {
      const law = activeCase.lawRefs.find((l) => l.snapshot.lawRefId === refId);
      if (!law) return null;
      return {
        kind: 'law',
        refId: law.snapshot.lawRefId,
        title: `${law.snapshot.lawTitle} ${law.snapshot.articleNum}`.trim(),
        description: law.aiExplanation ?? '',
        lawTitle: law.snapshot.lawTitle,
        lawNum: law.snapshot.lawNum,
        articleNum: law.snapshot.articleNum,
        excerpt: law.snapshot.paragraphs.join('\n'),
        officialAttributionReadOnly: law.snapshot.attribution,
        involvedActorIds: [],
        linkedRefs: [],
      };
    }
  }
}
