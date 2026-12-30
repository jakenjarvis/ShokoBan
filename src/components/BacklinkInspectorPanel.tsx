import { ArrowUpRight, Link2 } from 'lucide-react';
import type React from 'react';
import { useMemo } from 'react';
import type { EntityKind } from '../domain/common/contracts';
import { unifiedIdAndBacklinkEngine } from '../domain/identity/unifiedIdAndBacklinkEngine';
import type { BacklinkEntry } from '../domain/identity/unifiedIdAndBacklinkEngine.contract';
import type { CaseRecord } from '../store/contracts';
import { UiBadge, UiButton, UiSurfaceCard } from './primitives';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';

const ENTITY_KIND_LABELS: Readonly<Record<EntityKind, string>> = {
  evidence: '証跡原本',
  document: '作成文書',
  message: 'チャット',
  agreement: '契約・約定',
  transaction: '金銭取引',
  event: '出来事',
  context: '背景事情',
  claim: '主張・争点',
  actor: '人物・法人',
  law: '法令',
  deadline: '法的期限',
};

export interface BacklinkInspectorPanelProps {
  readonly activeCase: CaseRecord;
  readonly targetEntityId: string;
  readonly maskText: (raw: string) => string;
  readonly onJumpToEntity?: (entityId: string) => void;
  readonly compact?: boolean;
}

export const BacklinkInspectorPanel: React.FC<BacklinkInspectorPanelProps> = ({
  activeCase,
  targetEntityId,
  maskText,
  onJumpToEntity,
  compact = false,
}) => {
  const { backlinks, titleLookup } = useMemo(() => {
    const links: {
      readonly sourceId: string;
      readonly sourceKind: EntityKind;
      readonly relationLabel: string;
      readonly targetRefs: readonly string[];
    }[] = [];
    const lookup = new Map<string, string>();
    const nodeRefByNodeId = new Map<
      string,
      { readonly refId: string; readonly kind: EntityKind }
    >();

    for (const node of activeCase.graphNodes) {
      if (node.softDeleted) continue;
      const mappedKind: EntityKind = node.type === 'fact' ? 'event' : node.type;
      nodeRefByNodeId.set(node.id, { refId: node.refId || node.id, kind: mappedKind });
    }

    for (const ev of activeCase.evidences) {
      if (ev.softDeleted) continue;
      lookup.set(ev.id, ev.title);
      const redactionLawIds = ev.recipe.redactions.flatMap((r) => r.basisLawIds ?? []);
      if (redactionLawIds.length > 0) {
        links.push({
          sourceId: ev.id,
          sourceKind: 'evidence',
          relationLabel: '黒塗り根拠法令',
          targetRefs: redactionLawIds,
        });
      }
    }

    for (const doc of activeCase.documents) {
      if (doc.softDeleted) continue;
      lookup.set(doc.id, doc.title);
      if (doc.linkedRefs.length > 0) {
        links.push({
          sourceId: doc.id,
          sourceKind: 'document',
          relationLabel: '文書引用',
          targetRefs: doc.linkedRefs,
        });
      }
    }

    for (const msg of activeCase.messages) {
      if (msg.softDeleted) continue;
      lookup.set(msg.id, `${msg.senderRaw}: ${msg.body.slice(0, 32)}`);
      if (msg.actorId) {
        links.push({
          sourceId: msg.id,
          sourceKind: 'message',
          relationLabel: '発言者',
          targetRefs: [msg.actorId],
        });
      }
    }

    for (const agr of activeCase.agreements) {
      if (agr.softDeleted) continue;
      lookup.set(agr.id, agr.title);
      const refs: string[] = [];
      if (agr.basisEvidenceId) refs.push(agr.basisEvidenceId);
      if (refs.length > 0) {
        links.push({
          sourceId: agr.id,
          sourceKind: 'agreement',
          relationLabel: '根拠書証',
          targetRefs: refs,
        });
      }
    }

    for (const tx of activeCase.transactions) {
      if (tx.softDeleted) continue;
      lookup.set(tx.id, `${tx.amountYen.toLocaleString('ja-JP')}円 ${tx.memo ?? ''}`.trim());
      const refs: string[] = [];
      if (tx.agreementId) refs.push(tx.agreementId);
      if (tx.evidenceRef) refs.push(tx.evidenceRef);
      if (tx.payerActorId) refs.push(tx.payerActorId);
      if (tx.payeeActorId) refs.push(tx.payeeActorId);
      if (refs.length > 0) {
        links.push({
          sourceId: tx.id,
          sourceKind: 'transaction',
          relationLabel: '関連記録',
          targetRefs: refs,
        });
      }
    }

    for (const evt of activeCase.timelineEvents) {
      if (evt.softDeleted) continue;
      lookup.set(evt.id, evt.title);
      if (evt.linkedRefs.length > 0) {
        links.push({
          sourceId: evt.id,
          sourceKind: 'event',
          relationLabel: '出来事関連',
          targetRefs: evt.linkedRefs,
        });
      }
    }

    for (const ctx of activeCase.contexts ?? []) {
      if (ctx.softDeleted) continue;
      lookup.set(ctx.id, ctx.title);
      const refs: string[] = [...(ctx.evidenceIds ?? []), ...(ctx.involvedActorIds ?? [])];
      if (refs.length > 0) {
        links.push({
          sourceId: ctx.id,
          sourceKind: 'context',
          relationLabel: '背景事情関連',
          targetRefs: refs,
        });
      }
    }

    for (const clm of activeCase.claims ?? []) {
      if (clm.softDeleted) continue;
      lookup.set(clm.claimId, clm.title);
      if (clm.linkedRefs.length > 0) {
        links.push({
          sourceId: clm.claimId,
          sourceKind: 'claim',
          relationLabel: '主張根拠',
          targetRefs: clm.linkedRefs,
        });
      }
    }

    for (const act of activeCase.actors) {
      if (act.softDeleted) continue;
      lookup.set(act.id, `${act.realName}（${act.roleLabel}）`);
    }

    for (const law of activeCase.lawRefs) {
      if (law.softDeleted) continue;
      lookup.set(law.snapshot.lawRefId, `${law.snapshot.lawTitle} ${law.snapshot.articleNum}`);
    }

    for (const ddl of activeCase.deadlines) {
      if (ddl.softDeleted) continue;
      lookup.set(ddl.id, ddl.title);
      const refs: string[] = [];
      if (ddl.originEventId) refs.push(ddl.originEventId);
      if (ddl.lawRef) refs.push(ddl.lawRef);
      if (refs.length > 0) {
        links.push({
          sourceId: ddl.id,
          sourceKind: 'deadline',
          relationLabel: '起算・根拠',
          targetRefs: refs,
        });
      }
    }

    for (const edge of activeCase.graphEdges) {
      const src = nodeRefByNodeId.get(edge.sourceId);
      const dst = nodeRefByNodeId.get(edge.targetId);
      if (!src || !dst) continue;
      links.push({
        sourceId: src.refId,
        sourceKind: src.kind,
        relationLabel: edge.label || edge.type,
        targetRefs: [dst.refId, ...(edge.basisRefs ?? [])],
      });
    }

    const graphRes = unifiedIdAndBacklinkEngine.buildBacklinkGraph(links);
    if (!graphRes.ok) {
      return { backlinks: [] as readonly BacklinkEntry[], titleLookup: lookup };
    }
    const queryRes = unifiedIdAndBacklinkEngine.queryBacklinksForEntity(
      targetEntityId,
      graphRes.value,
    );
    return {
      backlinks: queryRes.ok ? queryRes.value : ([] as readonly BacklinkEntry[]),
      titleLookup: lookup,
    };
  }, [activeCase, targetEntityId]);

  return (
    <UiSurfaceCard padding={compact ? 'sm' : 'md'} className="bg-slate-50/70 dark:bg-slate-950/50">
      <section aria-label="バックリンク一覧" className={compact ? 'space-y-2' : 'space-y-2.5'}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-brand dark:text-sky-300">
            <Link2 className="h-3.5 w-3.5 shrink-0" />
            <span>この項目を参照しているバックリンク</span>
          </div>
          <UiBadge label={`${backlinks.length}件`} tone="neutral" />
        </div>

        {backlinks.length === 0 ? (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            現在、他の記録から <code className="font-mono">{targetEntityId}</code>{' '}
            への参照はありません。
          </p>
        ) : (
          <div className="max-h-48 space-y-1.5 overflow-y-auto">
            {backlinks.map((entry) => {
              const rawTitle = titleLookup.get(entry.sourceId) ?? entry.sourceId;
              return (
                <UiSurfaceCard
                  key={`${entry.sourceId}_${entry.sourceKind}_${entry.relationLabel}_${entry.targetRef}`}
                  padding="sm"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <HumanFirstEntityTitle
                        title={maskText(rawTitle)}
                        entityId={entry.sourceId}
                        kindLabel={ENTITY_KIND_LABELS[entry.sourceKind]}
                        displayMode="compact"
                        showSubtleId={true}
                      />
                      <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        関係: {maskText(entry.relationLabel)} →{' '}
                        <span className="font-mono">{entry.targetRef}</span>
                      </div>
                    </div>
                    {onJumpToEntity ? (
                      <UiButton
                        variant="secondary"
                        size="sm"
                        leadingIcon={<ArrowUpRight className="h-4 w-4" />}
                        onClick={() => onJumpToEntity(entry.sourceId)}
                        title={`${maskText(rawTitle)} へ移動`}
                        ariaLabel={`${maskText(rawTitle)} へ移動`}
                        className="min-h-[44px] min-w-[44px]"
                      >
                        移動
                      </UiButton>
                    ) : null}
                  </div>
                </UiSurfaceCard>
              );
            })}
          </div>
        )}
      </section>
    </UiSurfaceCard>
  );
};
