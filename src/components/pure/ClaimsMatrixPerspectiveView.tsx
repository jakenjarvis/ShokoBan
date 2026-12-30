/**
 * 純粋 UI 部品 U-09: ClaimsMatrixPerspectiveView (Rev.6)
 * 参照IF定義書: docs/interfaces/U09-claims-matrix-perspective-view.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import type React from 'react';
import { useState } from 'react';
import type { ClaimSide } from '../../domain/graph/factEvidenceGraphEngine.contract';
import {
  UiBadge,
  UiButton,
  UiCommandBar,
  UiNoticeBanner,
  UiSelect,
  UiSurfaceCard,
} from '../primitives';
import type { ClaimsMatrixPerspectiveViewProps } from './claimsMatrixPerspectiveView.contract';
import { HumanFirstEntityTitle } from './HumanFirstEntityTitle';

export function ClaimsMatrixPerspectiveView({
  viewModel,
  claimSideOptions,
  admissionStatusOptions,
  onEditClaim,
  onAddClaim,
  onChangeAdmissionStatus,
  onOpenBackingRef,
  onLinkBackingToClaim,
  onAddContradictionEdge,
}: ClaimsMatrixPerspectiveViewProps): React.ReactElement {
  const [selectedSelfId, setSelectedSelfId] = useState<string>('');
  const [selectedOpponentId, setSelectedOpponentId] = useState<string>('');

  const columns: ReadonlyArray<{
    readonly side: ClaimSide;
    readonly label: string;
    readonly items: typeof viewModel.selfClaims;
  }> = [
    {
      side: 'self-claim',
      label: claimSideOptions.find((o) => o.value === 'self-claim')?.label ?? '当方の主張',
      items: viewModel.selfClaims,
    },
    {
      side: 'opponent-allegation',
      label:
        claimSideOptions.find((o) => o.value === 'opponent-allegation')?.label ?? '相手方の主張',
      items: viewModel.opponentClaims,
    },
    {
      side: 'neutral',
      label: claimSideOptions.find((o) => o.value === 'neutral')?.label ?? '中立整理・共通争点',
      items: viewModel.neutralClaims,
    },
  ];

  const resolvedSelfId = viewModel.selfClaims.some((c) => c.claimId === selectedSelfId)
    ? selectedSelfId
    : (viewModel.selfClaims[0]?.claimId ?? '');
  const resolvedOpponentId = viewModel.opponentClaims.some((c) => c.claimId === selectedOpponentId)
    ? selectedOpponentId
    : (viewModel.opponentClaims[0]?.claimId ?? '');
  const canAddContradiction = resolvedSelfId.length > 0 && resolvedOpponentId.length > 0;
  const missingSelfSide = viewModel.selfClaims.length === 0;
  const missingOpponentSide = viewModel.opponentClaims.length === 0;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      <UiCommandBar
        ariaLabel="争点・認否マトリクスツールバー"
        leadingSlot={
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <UiBadge label={`対立ペア ${viewModel.contradictionPairs.length}`} tone="brand" />
            <UiBadge
              label={`客観裏付け未紐づけ ${viewModel.unbackedClaimIds.length}`}
              tone={viewModel.unbackedClaimIds.length > 0 ? 'warn' : 'neutral'}
            />
          </div>
        }
        trailingSlot={
          <div className="flex flex-wrap items-center gap-2">
            {canAddContradiction ? (
              <>
                <UiSelect
                  ariaLabel="当方の主張を選択"
                  value={resolvedSelfId}
                  options={viewModel.selfClaims.map((claim) => ({
                    value: claim.claimId,
                    label: claim.title,
                  }))}
                  onChange={setSelectedSelfId}
                  className="w-48"
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">⇄</span>
                <UiSelect
                  ariaLabel="相手方の主張を選択"
                  value={resolvedOpponentId}
                  options={viewModel.opponentClaims.map((claim) => ({
                    value: claim.claimId,
                    label: claim.title,
                  }))}
                  onChange={setSelectedOpponentId}
                  className="w-48"
                />
                <UiButton
                  variant="primary"
                  size="sm"
                  onClick={() => onAddContradictionEdge(resolvedSelfId, resolvedOpponentId)}
                >
                  対立関係を追加
                </UiButton>
              </>
            ) : (
              <>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  当方・相手方の双方に主張を登録すると追加できます
                </span>
                {missingSelfSide ? (
                  <span data-missing-side-cta="self-claim" className="inline-flex">
                    <UiButton
                      variant="accent"
                      size="sm"
                      testId="missing-side-cta-self-claim"
                      onClick={() => onAddClaim('self-claim')}
                    >
                      当方の主張を起票
                    </UiButton>
                  </span>
                ) : null}
                {missingOpponentSide ? (
                  <span data-missing-side-cta="opponent-allegation" className="inline-flex">
                    <UiButton
                      variant="secondary"
                      size="sm"
                      testId="missing-side-cta-opponent-allegation"
                      onClick={() => onAddClaim('opponent-allegation')}
                    >
                      相手方の主張を起票
                    </UiButton>
                  </span>
                ) : null}
                <UiButton variant="secondary" size="sm" disabled={true}>
                  対立関係を追加
                </UiButton>
              </>
            )}
          </div>
        }
      />

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
        {viewModel.contradictionPairs.length > 0 ? (
          <UiNoticeBanner
            tone="warn"
            title="対立する主張ペア"
            message={viewModel.contradictionPairs
              .map((pair) => {
                const selfTitle =
                  viewModel.selfClaims.find((c) => c.claimId === pair.selfClaimId)?.title ??
                  pair.selfClaimId;
                const oppTitle =
                  viewModel.opponentClaims.find((c) => c.claimId === pair.opponentClaimId)?.title ??
                  pair.opponentClaimId;
                return `${selfTitle} ⇄ ${oppTitle}${pair.label ? `（${pair.label}）` : ''}`;
              })
              .join(' ／ ')}
          />
        ) : null}

        <div className="grid gap-3 lg:grid-cols-3">
          {columns.map((column) => (
            <section
              key={column.side}
              className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-slate-100/70 p-3 dark:border-slate-800 dark:bg-slate-900/70"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-700">
                <h3 className="min-w-0 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                  {column.label}（{column.items.length}）
                </h3>
                <UiButton variant="secondary" size="sm" onClick={() => onAddClaim(column.side)}>
                  追加
                </UiButton>
              </div>

              {column.items.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  この列に登録された主張はありません。
                </p>
              ) : (
                column.items.map((claim) => (
                  <UiSurfaceCard key={claim.claimId} padding="sm" className="space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 overflow-hidden text-sm">
                        <HumanFirstEntityTitle
                          title={claim.title}
                          entityId={claim.claimId}
                          kindLabel={null}
                          displayMode="stacked"
                          showSubtleId={true}
                        />
                      </div>
                      <UiSelect
                        ariaLabel={`${claim.title} の認否`}
                        value={claim.admissionStatus}
                        options={admissionStatusOptions}
                        onChange={(nextStatus) =>
                          void onChangeAdmissionStatus(claim.claimId, nextStatus)
                        }
                        className="w-28 shrink-0"
                      />
                    </div>

                    <p className="text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">
                      {claim.statement}
                    </p>

                    {!claim.hasObjectiveBacking ? (
                      <div>
                        <UiBadge label="客観裏付け未紐づけ" tone="danger" />
                      </div>
                    ) : null}

                    {claim.backingRefs.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {claim.backingRefs.map((ref) => (
                          <UiButton
                            key={ref.refId}
                            variant="secondary"
                            size="sm"
                            onClick={() => onOpenBackingRef(ref.refId)}
                          >
                            {ref.label}
                          </UiButton>
                        ))}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <UiButton
                        variant="secondary"
                        size="sm"
                        onClick={() => onEditClaim(claim.claimId)}
                      >
                        編集
                      </UiButton>
                      <UiButton
                        variant="secondary"
                        size="sm"
                        onClick={() => onLinkBackingToClaim(claim.claimId)}
                      >
                        裏付け紐づけ
                      </UiButton>
                    </div>
                  </UiSurfaceCard>
                ))
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
