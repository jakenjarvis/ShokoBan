/**
 * v1.5 統合左階層サイドバー UI クラス定義 & ゴミ箱完全消去・現物目視プレビューサマリ構築
 * 参照仕様: docs/SPECIFICATION.md (REQ-104 / REQ-110) / docs/TEST_DESIGN.md §29.2 (UI-C03)
 *
 * 非交渉デザイン規律:
 * - ゼロピル規律（rounded-full 不使用）
 * - border-l-4 不使用（左階層サイドバー選択状態は border-l-2 + ソフトティントのみ）
 * - サイドバー項目へ bg-brand（ソリッド塗りつぶしボタン表現）を付与しない
 */
import type { ReauthTimeoutPreset } from '../../domain/config/vaultConfigPolicy.contract';
import type { CaseRecord } from '../../store/contracts';
import type { FullTrashEntityKind } from '../../store/slices/useWorkspaceSlice';

export type TrashVisualPreviewKind = 'image' | 'pdf' | 'audio' | 'video' | 'file' | 'text-entity';

export interface TrashVisualInspectionSummary {
  readonly entityKind: FullTrashEntityKind;
  readonly entityId: string;
  readonly kindLabel: string;
  readonly title: string;
  readonly previewKind: TrashVisualPreviewKind;
  readonly fileName?: string;
  readonly mimeType?: string;
  readonly sizeBytes?: number;
  readonly sha256Prefix?: string;
  readonly amountYen?: number;
  readonly dateLabel?: string;
  readonly bodyExcerpt: string;
  readonly relatedEdgeCount: number;
  readonly deletedAtIso: string | null;
}

const ENTITY_KIND_LABELS: Readonly<Record<FullTrashEntityKind, string>> = {
  evidence: '原本証跡 (E-)',
  document: '作成文書 (DOC-)',
  event: '出来事 (EVT-)',
  context: '背景事情 (CTX-)',
  claim: '主張 (CLM-)',
  deadline: '法的期限 (DDL-)',
  actor: '人物・法人 (ACT-)',
  agreement: '合意・契約 (AGR-)',
  transaction: '金銭取引 (TX-)',
  law: '法令条文 (LAW-)',
  message: 'チャット・連絡 (MSG-)',
};

export const UNIFIED_SIDEBAR_CLASS = {
  container(collapsed: boolean): string {
    return [
      collapsed ? 'w-[56px]' : 'w-[256px]',
      'shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800',
      'bg-white dark:bg-slate-900 select-none transition-[width] duration-150',
    ].join(' ');
  },
  sectionHeading:
    'px-3 pt-4 pb-1 text-[11px] font-semibold tracking-wider text-slate-500 dark:text-slate-400 uppercase',
  workspaceSwitcherButton:
    'w-full min-h-[44px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-left flex items-center justify-between gap-2 transition-colors',
  navItem(active: boolean, collapsed: boolean): string {
    const base =
      'w-full min-h-[44px] flex items-center text-xs transition-colors border-l-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60';
    const layout = collapsed ? 'justify-center px-2' : 'justify-start px-3 gap-2.5';
    const tone = active
      ? 'border-brand dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/60 text-brand dark:text-sky-200 font-semibold'
      : 'border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-950 dark:hover:text-white font-medium';
    return `${base} ${layout} ${tone}`;
  },
  reauthTriggerButton(preset: ReauthTimeoutPreset): string {
    const base =
      'min-h-[44px] px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors';
    if (preset === 'always') {
      return `${base} border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60`;
    }
    if (preset === 'until-lock') {
      return `${base} border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60`;
    }
    return `${base} border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800`;
  },
} as const;

function classifyEvidencePreviewKind(mimeType: string): TrashVisualPreviewKind {
  const lower = mimeType.toLowerCase();
  if (lower.startsWith('image/')) return 'image';
  if (lower === 'application/pdf') return 'pdf';
  if (lower.startsWith('audio/')) return 'audio';
  if (lower.startsWith('video/')) return 'video';
  return 'file';
}

function countRelatedEdgesForEntity(caseRecord: CaseRecord, entityId: string): number {
  const matchedNodeIds = new Set<string>();
  for (const node of caseRecord.graphNodes) {
    if (node.refId === entityId || node.id === entityId) {
      matchedNodeIds.add(node.id);
    }
  }
  if (matchedNodeIds.size === 0) {
    return 0;
  }
  let count = 0;
  for (const edge of caseRecord.graphEdges) {
    const legacyFrom =
      'fromNodeId' in edge && typeof edge.fromNodeId === 'string' ? edge.fromNodeId : undefined;
    const legacyTo =
      'toNodeId' in edge && typeof edge.toNodeId === 'string' ? edge.toNodeId : undefined;
    const src = edge.sourceId ?? legacyFrom ?? '';
    const dst = edge.targetId ?? legacyTo ?? '';
    if (matchedNodeIds.has(src) || matchedNodeIds.has(dst)) {
      count += 1;
    }
  }
  return count;
}

function clipExcerpt(text: string, maxLen = 400): string {
  const normalized = text.trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen)}…`;
}

export function buildTrashVisualInspectionSummary(
  caseRecord: CaseRecord,
  entityKind: FullTrashEntityKind,
  entityId: string,
  maskText: (raw: string) => string,
): TrashVisualInspectionSummary | null {
  const relatedEdgeCount = countRelatedEdgesForEntity(caseRecord, entityId);
  const kindLabel = ENTITY_KIND_LABELS[entityKind];

  switch (entityKind) {
    case 'evidence': {
      const ev = caseRecord.evidences.find((e) => e.id === entityId);
      if (!ev) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(ev.title),
        previewKind: classifyEvidencePreviewKind(ev.mimeType),
        fileName: ev.fileName,
        mimeType: ev.mimeType,
        sizeBytes: ev.sizeBytes,
        sha256Prefix: ev.hashes.sha256.slice(0, 16),
        dateLabel: ev.recordedAtIso.slice(0, 10),
        bodyExcerpt: maskText(clipExcerpt(ev.ocrText ?? '')),
        relatedEdgeCount,
        deletedAtIso: ev.deletedAtIso ?? null,
      };
    }
    case 'document': {
      const doc = caseRecord.documents.find((d) => d.id === entityId);
      if (!doc) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(doc.title),
        previewKind: 'text-entity',
        dateLabel: doc.updatedAtIso.slice(0, 10),
        bodyExcerpt: maskText(clipExcerpt(doc.content)),
        relatedEdgeCount,
        deletedAtIso: doc.deletedAtIso ?? null,
      };
    }
    case 'event': {
      const evt = caseRecord.timelineEvents.find((e) => e.id === entityId);
      if (!evt) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(evt.title),
        previewKind: 'text-entity',
        dateLabel: evt.occurredAt ?? undefined,
        bodyExcerpt: maskText(clipExcerpt(evt.description)),
        relatedEdgeCount,
        deletedAtIso: evt.deletedAtIso ?? null,
      };
    }
    case 'claim': {
      const clm = (caseRecord.claims ?? []).find((c) => c.claimId === entityId);
      if (!clm) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(clm.title),
        previewKind: 'text-entity',
        dateLabel: clm.referenceDateYmd ?? undefined,
        bodyExcerpt: maskText(clipExcerpt(clm.statement)),
        relatedEdgeCount,
        deletedAtIso: (clm as { readonly deletedAtIso?: string | null }).deletedAtIso ?? null,
      };
    }
    case 'deadline': {
      const ddl = caseRecord.deadlines.find((d) => d.id === entityId);
      if (!ddl) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(ddl.title),
        previewKind: 'text-entity',
        dateLabel: ddl.dueDateYmd,
        bodyExcerpt: maskText(clipExcerpt(ddl.lawRef ?? ddl.category)),
        relatedEdgeCount,
        deletedAtIso: ddl.deletedAtIso ?? null,
      };
    }
    case 'actor': {
      const act = caseRecord.actors.find((a) => a.id === entityId);
      if (!act) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(`${act.realName}（${act.roleLabel}）`),
        previewKind: 'text-entity',
        dateLabel: act.updatedAtIso.slice(0, 10),
        bodyExcerpt: maskText(clipExcerpt(act.notes)),
        relatedEdgeCount,
        deletedAtIso: act.deletedAtIso ?? null,
      };
    }
    case 'agreement': {
      const agr = caseRecord.agreements.find((a) => a.id === entityId);
      if (!agr) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(agr.title),
        previewKind: 'text-entity',
        amountYen: agr.amountYen,
        dateLabel: agr.startDateYmd,
        bodyExcerpt: maskText(
          clipExcerpt(
            [
              agr.amountYen !== undefined ? `金額: ¥${agr.amountYen.toLocaleString()}` : '',
              agr.terminationClauseRef ?? '',
            ]
              .filter(Boolean)
              .join(' / '),
          ),
        ),
        relatedEdgeCount,
        deletedAtIso: agr.deletedAtIso ?? null,
      };
    }
    case 'transaction': {
      const tx = caseRecord.transactions.find((t) => t.id === entityId);
      if (!tx) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(`${tx.amountYen.toLocaleString()}円（${tx.kind}）`),
        previewKind: 'text-entity',
        amountYen: tx.amountYen,
        dateLabel: tx.actualDateYmd ?? tx.dueDateYmd ?? tx.recordedAtIso.slice(0, 10),
        bodyExcerpt: maskText(clipExcerpt(tx.memo ?? '')),
        relatedEdgeCount,
        deletedAtIso: tx.deletedAtIso ?? null,
      };
    }
    case 'law': {
      const law = caseRecord.lawRefs.find((l) => l.snapshot.lawRefId === entityId);
      if (!law) return null;
      const body = law.snapshot.paragraphs.join('\n') || law.userMemo || '';
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(`${law.snapshot.lawTitle} ${law.snapshot.articleNum}`),
        previewKind: 'text-entity',
        dateLabel: law.savedAtIso.slice(0, 10),
        bodyExcerpt: maskText(clipExcerpt(body)),
        relatedEdgeCount,
        deletedAtIso: law.deletedAtIso ?? null,
      };
    }
    case 'message': {
      const msg = caseRecord.messages.find((m) => m.id === entityId);
      if (!msg) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(`${msg.senderRaw}: ${msg.body.slice(0, 40)}`),
        previewKind: 'text-entity',
        dateLabel: msg.occurredAtIso?.slice(0, 10),
        bodyExcerpt: maskText(clipExcerpt(msg.body)),
        relatedEdgeCount,
        deletedAtIso: msg.deletedAtIso ?? null,
      };
    }
    case 'context': {
      const ctx = (caseRecord.contexts ?? []).find((item) => item.id === entityId);
      if (!ctx) return null;
      return {
        entityKind,
        entityId,
        kindLabel,
        title: maskText(ctx.title),
        previewKind: 'text-entity',
        dateLabel: ctx.updatedAtIso?.slice(0, 10),
        bodyExcerpt: maskText(clipExcerpt(ctx.description ?? '')),
        relatedEdgeCount,
        deletedAtIso: ctx.deletedAtIso ?? null,
      };
    }
  }
}
