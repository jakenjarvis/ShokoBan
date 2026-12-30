/**
 * 純粋 UI 部品 U-02: EntityFullEditorForm
 * 参照IF定義書: docs/interfaces/U02-entity-full-editor-form.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import type React from 'react';
import type { TemporalExpression } from '../../domain/common/contracts';
import {
  TEMPORAL_BOUND_KIND_CATALOG,
  TEMPORAL_EXPRESSION_KIND_CATALOG,
} from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { TimePrecision } from '../../domain/contracts';
import {
  UiBadge,
  UiButton,
  UiNoticeBanner,
  UiSelect,
  UiTextArea,
  UiTextField,
  UiToggle,
} from '../primitives';
import type {
  EntityFullEditorDraft,
  EntityFullEditorFormProps,
} from './entityFullEditorForm.contract';
import { HumanFirstEntityTitle } from './HumanFirstEntityTitle';
import {
  evaluateTemporalExpressionPickerValidation,
  UnifiedTemporalExpressionPicker,
} from './UnifiedTemporalExpressionPicker';

function toggleIdInList(list: readonly string[], id: string): readonly string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

function parseCommaList(raw: string): readonly string[] {
  return raw
    .split(/[\s,、]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function isTimelineTemporalDraft(
  draft: EntityFullEditorDraft,
): draft is Exclude<EntityFullEditorDraft, { kind: 'actor' } | { kind: 'law' }> {
  return draft.kind !== 'actor' && draft.kind !== 'law';
}

function mapCalendarTemporalKindToPrecision(
  kind: 'second' | 'minute' | 'day' | 'month' | 'year',
): TimePrecision {
  if (kind === 'day') return 'date';
  return kind;
}

export function EntityFullEditorForm({
  draft,
  availableActors,
  availableTemporalAnchors = [],
  catalogs,
  isSaving,
  errorMessage,
  onChange,
  onSave,
  onCancel,
  onSoftDelete,
  onOpenOriginView,
  isPlacedOnMap,
  onPlaceOnMap,
}: EntityFullEditorFormProps): React.ReactElement {
  const currentTemporalExpression: TemporalExpression = isTimelineTemporalDraft(draft)
    ? (draft.temporalExpression ?? { kind: 'unknown' })
    : { kind: 'unknown' };
  const temporalValidation = isTimelineTemporalDraft(draft)
    ? evaluateTemporalExpressionPickerValidation(currentTemporalExpression, draft.refId)
    : { isValid: true, errorMessage: null };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (isSaving || !temporalValidation.isValid) return;
    void onSave(draft);
  };

  const renderActorSelector = (
    selectedIds: readonly string[],
    onUpdate: (next: readonly string[]) => void,
  ): React.ReactElement => (
    <div className="space-y-1.5">
      <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
        関与する人物・関係先
      </span>
      {availableActors.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          登録済みの人物がありません。先に人物を追加するとここで関連付けできます。
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {availableActors.map((actor) => {
            const active = selectedIds.includes(actor.actorId);
            return (
              <UiButton
                key={actor.actorId}
                variant={active ? 'accent' : 'secondary'}
                size="sm"
                active={active}
                onClick={() => onUpdate(toggleIdInList(selectedIds, actor.actorId))}
              >
                {actor.displayName}
                {actor.roleLabel ? `（${actor.roleLabel}）` : ''}
              </UiButton>
            );
          })}
        </div>
      )}
    </div>
  );

  const renderLinkedRefsField = (
    linkedRefs: readonly string[],
    onUpdate: (next: readonly string[]) => void,
  ): React.ReactElement => (
    <UiTextField
      inputId="entity-editor-linked-refs"
      label="関連参照ID（カンマ・空白区切り）"
      ariaLabel="関連参照ID（カンマ・空白区切り）"
      value={linkedRefs.join(', ')}
      onChange={(raw) => onUpdate(parseCommaList(raw))}
    />
  );

  const renderBody = (): React.ReactElement => {
    switch (draft.kind) {
      case 'fact':
        return (
          <>
            <UiTextField
              inputId="entity-fact-title"
              label="タイトル"
              ariaLabel="タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiTextField
                inputId="entity-fact-occurred-at"
                label="発生日時"
                ariaLabel="発生日時"
                value={draft.occurredAt}
                onChange={(occurredAt) => onChange({ ...draft, occurredAt })}
                placeholder="YYYY-MM-DD"
              />
              <UiSelect
                selectId="entity-fact-precision"
                label="日付粒度"
                ariaLabel="日付粒度"
                value={draft.precision}
                options={catalogs.timePrecisions}
                onChange={(precision) => onChange({ ...draft, precision })}
              />
            </div>
            <UiTextArea
              inputId="entity-fact-description"
              label="詳細説明"
              ariaLabel="詳細説明"
              rows={4}
              value={draft.description}
              onChange={(description) => onChange({ ...draft, description })}
            />
            <UiTextField
              inputId="entity-fact-edit-reason"
              label="編集理由（監査履歴に記録）"
              ariaLabel="編集理由（監査履歴に記録）"
              value={draft.editReason}
              onChange={(editReason) => onChange({ ...draft, editReason })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
            {renderLinkedRefsField(draft.linkedRefs, (next) =>
              onChange({ ...draft, linkedRefs: next }),
            )}
          </>
        );

      case 'context':
        return (
          <>
            <UiTextField
              inputId="entity-context-title"
              label="タイトル"
              ariaLabel="タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiSelect
                selectId="entity-context-category"
                label="前提・背景カテゴリ"
                ariaLabel="前提・背景カテゴリ"
                value={draft.category}
                options={catalogs.contextCategories}
                onChange={(category) => onChange({ ...draft, category })}
              />
              <UiTextField
                inputId="entity-context-period-note"
                label="期間・状況メモ"
                ariaLabel="期間・状況メモ"
                value={draft.periodNote}
                onChange={(periodNote) => onChange({ ...draft, periodNote })}
              />
            </div>
            <UiTextArea
              inputId="entity-context-description"
              label="説明"
              ariaLabel="説明"
              rows={4}
              value={draft.description}
              onChange={(description) => onChange({ ...draft, description })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
            {renderLinkedRefsField(draft.linkedRefs, (next) =>
              onChange({ ...draft, linkedRefs: next }),
            )}
          </>
        );

      case 'claim':
        return (
          <>
            <UiTextField
              inputId="entity-claim-title"
              label="主張・争点タイトル"
              ariaLabel="主張・争点タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiSelect
                selectId="entity-claim-side"
                label="立場区分"
                ariaLabel="立場区分"
                value={draft.side}
                options={catalogs.claimSides}
                onChange={(side) => onChange({ ...draft, side })}
              />
              <UiSelect
                selectId="entity-claim-admission"
                label="認否ステータス"
                ariaLabel="認否ステータス"
                value={draft.admissionStatus}
                options={catalogs.admissionStatuses}
                onChange={(admissionStatus) => onChange({ ...draft, admissionStatus })}
              />
            </div>
            <UiTextField
              inputId="entity-claim-ref-date"
              label="基準日"
              ariaLabel="基準日"
              value={draft.referenceDateYmd}
              onChange={(referenceDateYmd) => onChange({ ...draft, referenceDateYmd })}
            />
            <UiTextArea
              inputId="entity-claim-description"
              label="主張内容"
              ariaLabel="主張内容"
              rows={4}
              value={draft.description}
              onChange={(description) => onChange({ ...draft, description })}
            />
            <UiTextArea
              inputId="entity-claim-rebuttal"
              label="反論・補足メモ"
              ariaLabel="反論・補足メモ"
              rows={2}
              value={draft.rebuttalNote}
              onChange={(rebuttalNote) => onChange({ ...draft, rebuttalNote })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
            {renderLinkedRefsField(draft.linkedRefs, (next) =>
              onChange({ ...draft, linkedRefs: next }),
            )}
          </>
        );

      case 'actor':
        return (
          <>
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiTextField
                inputId="entity-actor-name"
                label="実名・正式名称"
                ariaLabel="実名・正式名称"
                value={draft.displayName}
                onChange={(displayName) => onChange({ ...draft, displayName })}
              />
              <UiTextField
                inputId="entity-actor-alias"
                label="仮名表示名"
                ariaLabel="仮名表示名"
                value={draft.aliasDisplayName}
                onChange={(aliasDisplayName) => onChange({ ...draft, aliasDisplayName })}
              />
            </div>
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiSelect
                selectId="entity-actor-kind"
                label="人物・組織種別"
                ariaLabel="人物・組織種別"
                value={draft.actorKind}
                options={catalogs.actorKinds}
                onChange={(actorKind) => onChange({ ...draft, actorKind })}
              />
              <UiTextField
                inputId="entity-actor-role"
                label="役割・肩書"
                ariaLabel="役割・肩書"
                value={draft.roleLabel}
                onChange={(roleLabel) => onChange({ ...draft, roleLabel })}
              />
            </div>
            <UiTextField
              inputId="entity-actor-parent"
              label="所属・上位組織ID"
              ariaLabel="所属・上位組織ID"
              value={draft.parentActorId}
              onChange={(parentActorId) => onChange({ ...draft, parentActorId })}
            />
            <UiTextField
              inputId="entity-actor-bank"
              label="口座メモ"
              ariaLabel="口座メモ"
              value={draft.bankAccountMemo}
              onChange={(bankAccountMemo) => onChange({ ...draft, bankAccountMemo })}
            />
            <UiTextArea
              inputId="entity-actor-notes"
              label="備考"
              ariaLabel="備考"
              rows={3}
              value={draft.notes}
              onChange={(notes) => onChange({ ...draft, notes })}
            />
          </>
        );

      case 'evidence':
        return (
          <>
            <UiNoticeBanner
              tone="warn"
              message="原本不変領域：ファイル名・MIME形式・登録日時・二重ハッシュ値は保全のため変更できません。"
            />
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiTextField
                inputId="entity-ev-filename"
                label="原本ファイル名（原本不変）"
                ariaLabel="原本ファイル名（原本不変）"
                value={draft.fileNameReadOnly}
                readOnly={true}
                onChange={() => undefined}
              />
              <UiTextField
                inputId="entity-ev-mime"
                label="MIME形式（原本不変）"
                ariaLabel="MIME形式（原本不変）"
                value={draft.mimeTypeReadOnly}
                readOnly={true}
                onChange={() => undefined}
              />
              <UiTextField
                inputId="entity-ev-recorded"
                label="登録日時（原本不変）"
                ariaLabel="登録日時（原本不変）"
                value={draft.recordedAtIsoReadOnly}
                readOnly={true}
                onChange={() => undefined}
              />
              <UiTextField
                inputId="entity-ev-sha256"
                label="SHA-256（原本不変）"
                ariaLabel="SHA-256（原本不変）"
                value={draft.sha256ReadOnly}
                readOnly={true}
                onChange={() => undefined}
              />
            </div>
            <UiTextField
              inputId="entity-ev-sha512"
              label="SHA-512（原本不変）"
              ariaLabel="SHA-512（原本不変）"
              value={draft.sha512ReadOnly}
              readOnly={true}
              onChange={() => undefined}
            />
            <UiTextField
              inputId="entity-ev-title"
              label="整理タイトル"
              ariaLabel="整理タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <div className="grid gap-3 @sm:grid-cols-3">
              <UiSelect
                selectId="entity-ev-category"
                label="証跡カテゴリ"
                ariaLabel="証跡カテゴリ"
                value={draft.category}
                options={catalogs.evidenceCategories}
                onChange={(category) => onChange({ ...draft, category })}
              />
              <UiTextField
                inputId="entity-ev-group"
                label="枝番グループ"
                ariaLabel="枝番グループ"
                value={draft.groupKey}
                onChange={(groupKey) => onChange({ ...draft, groupKey })}
              />
              <UiTextField
                inputId="entity-ev-branch"
                label="枝番"
                ariaLabel="枝番"
                value={draft.branchIndex}
                onChange={(branchIndex) => onChange({ ...draft, branchIndex })}
              />
            </div>
            <UiTextArea
              inputId="entity-ev-description"
              label="整理メモ"
              ariaLabel="整理メモ"
              rows={3}
              value={draft.description}
              onChange={(description) => onChange({ ...draft, description })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
            {renderLinkedRefsField(draft.linkedRefs, (next) =>
              onChange({ ...draft, linkedRefs: next }),
            )}
          </>
        );

      case 'document':
        return (
          <>
            <UiTextField
              inputId="entity-doc-title"
              label="文書タイトル"
              ariaLabel="文書タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <UiTextField
              inputId="entity-doc-description"
              label="概要"
              ariaLabel="概要"
              value={draft.description}
              onChange={(description) => onChange({ ...draft, description })}
            />
            <UiTextArea
              inputId="entity-doc-body"
              label="本文"
              ariaLabel="本文"
              rows={6}
              value={draft.bodyMarkdown}
              onChange={(bodyMarkdown) => onChange({ ...draft, bodyMarkdown })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
            {renderLinkedRefsField(draft.linkedRefs, (next) =>
              onChange({ ...draft, linkedRefs: next }),
            )}
          </>
        );

      case 'message':
        return (
          <>
            <UiNoticeBanner
              tone="warn"
              message="原本不変領域：発言日時・送信元・元本文・改変検知ハッシュは保全のため読取専用です。"
            />
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiTextField
                inputId="entity-msg-occurred"
                label="発言日時（原本不変）"
                ariaLabel="発言日時（原本不変）"
                value={draft.occurredAtIsoReadOnly}
                readOnly={true}
                onChange={() => undefined}
              />
              <UiTextField
                inputId="entity-msg-sender"
                label="送信元（原本不変）"
                ariaLabel="送信元（原本不変）"
                value={draft.senderRawReadOnly}
                readOnly={true}
                onChange={() => undefined}
              />
            </div>
            <UiTextArea
              inputId="entity-msg-body"
              label="元本文（原本不変）"
              ariaLabel="元本文（原本不変）"
              rows={3}
              value={draft.bodyReadOnly}
              readOnly={true}
              onChange={() => undefined}
            />
            <UiTextField
              inputId="entity-msg-fp"
              label="改変検知ハッシュ（原本不変）"
              ariaLabel="改変検知ハッシュ（原本不変）"
              value={draft.fingerprintReadOnly}
              readOnly={true}
              onChange={() => undefined}
            />
            <UiTextField
              inputId="entity-msg-title"
              label="整理タイトル"
              ariaLabel="整理タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <UiTextArea
              inputId="entity-msg-memo"
              label="整理メモ"
              ariaLabel="整理メモ"
              rows={2}
              value={draft.memo}
              onChange={(memo) => onChange({ ...draft, memo })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
            {renderLinkedRefsField(draft.linkedRefs, (next) =>
              onChange({ ...draft, linkedRefs: next }),
            )}
          </>
        );

      case 'agreement':
        return (
          <>
            <UiTextField
              inputId="entity-agr-title"
              label="合意・契約タイトル"
              ariaLabel="合意・契約タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiSelect
                selectId="entity-agr-schedule"
                label="支払方式"
                ariaLabel="支払方式"
                value={draft.scheduleType}
                options={catalogs.scheduleTypes}
                onChange={(scheduleType) => onChange({ ...draft, scheduleType })}
              />
              <UiTextField
                inputId="entity-agr-amount"
                label="金額（円）"
                ariaLabel="金額（円）"
                value={draft.amountYen}
                onChange={(amountYen) => onChange({ ...draft, amountYen })}
              />
              <UiTextField
                inputId="entity-agr-start"
                label="開始日"
                ariaLabel="開始日"
                value={draft.startDateYmd}
                onChange={(startDateYmd) => onChange({ ...draft, startDateYmd })}
              />
              <UiTextField
                inputId="entity-agr-maturity"
                label="満期日"
                ariaLabel="満期日"
                value={draft.maturityDateYmd}
                onChange={(maturityDateYmd) => onChange({ ...draft, maturityDateYmd })}
              />
            </div>
            <UiTextArea
              inputId="entity-agr-description"
              label="契約・合意概要"
              ariaLabel="契約・合意概要"
              rows={3}
              value={draft.description}
              onChange={(description) => onChange({ ...draft, description })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
            {renderLinkedRefsField(draft.linkedRefs, (next) =>
              onChange({ ...draft, linkedRefs: next }),
            )}
          </>
        );

      case 'transaction':
        return (
          <>
            <UiTextField
              inputId="entity-tx-title"
              label="取引タイトル"
              ariaLabel="取引タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiSelect
                selectId="entity-tx-kind"
                label="取引種別"
                ariaLabel="取引種別"
                value={draft.transactionKind}
                options={catalogs.transactionKinds}
                onChange={(transactionKind) => onChange({ ...draft, transactionKind })}
              />
              <UiTextField
                inputId="entity-tx-amount"
                label="金額（円）"
                ariaLabel="金額（円）"
                value={draft.amountYen}
                onChange={(amountYen) => onChange({ ...draft, amountYen })}
              />
              <UiTextField
                inputId="entity-tx-due"
                label="予定日"
                ariaLabel="予定日"
                value={draft.dueDateYmd}
                onChange={(dueDateYmd) => onChange({ ...draft, dueDateYmd })}
              />
              <UiTextField
                inputId="entity-tx-actual"
                label="実取引日"
                ariaLabel="実取引日"
                value={draft.actualDateYmd}
                onChange={(actualDateYmd) => onChange({ ...draft, actualDateYmd })}
              />
            </div>
            <UiTextArea
              inputId="entity-tx-memo"
              label="備考"
              ariaLabel="備考"
              rows={2}
              value={draft.memo}
              onChange={(memo) => onChange({ ...draft, memo })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
            {renderLinkedRefsField(draft.linkedRefs, (next) =>
              onChange({ ...draft, linkedRefs: next }),
            )}
          </>
        );

      case 'deadline':
        return (
          <>
            <UiTextField
              inputId="entity-dl-title"
              label="期限タイトル"
              ariaLabel="期限タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <div className="grid gap-3 @sm:grid-cols-2">
              <UiSelect
                selectId="entity-dl-category"
                label="期限カテゴリ"
                ariaLabel="期限カテゴリ"
                value={draft.category}
                options={catalogs.deadlineCategories}
                onChange={(category) => onChange({ ...draft, category })}
              />
              <UiTextField
                inputId="entity-dl-due"
                label="期日"
                ariaLabel="期日"
                value={draft.dueDateYmd}
                onChange={(dueDateYmd) => onChange({ ...draft, dueDateYmd })}
              />
            </div>
            <UiTextField
              inputId="entity-dl-lawref"
              label="根拠条文メモ"
              ariaLabel="根拠条文メモ"
              value={draft.lawRef}
              onChange={(lawRef) => onChange({ ...draft, lawRef })}
            />
            <UiToggle
              variant="checkbox"
              checked={draft.completed}
              onChange={(completed) => onChange({ ...draft, completed })}
              label="完了済みとして扱う"
            />
            <UiTextArea
              inputId="entity-dl-description"
              label="説明"
              ariaLabel="説明"
              rows={3}
              value={draft.description}
              onChange={(description) => onChange({ ...draft, description })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
          </>
        );

      case 'law':
        return (
          <>
            <UiTextField
              inputId="entity-law-title"
              label="表示タイトル"
              ariaLabel="表示タイトル"
              value={draft.title}
              onChange={(title) => onChange({ ...draft, title })}
            />
            <div className="grid gap-3 @sm:grid-cols-3">
              <UiTextField
                inputId="entity-law-name"
                label="法令名"
                ariaLabel="法令名"
                value={draft.lawTitle}
                onChange={(lawTitle) => onChange({ ...draft, lawTitle })}
              />
              <UiTextField
                inputId="entity-law-num"
                label="法令番号"
                ariaLabel="法令番号"
                value={draft.lawNum}
                onChange={(lawNum) => onChange({ ...draft, lawNum })}
              />
              <UiTextField
                inputId="entity-law-article"
                label="条番号"
                ariaLabel="条番号"
                value={draft.articleNum}
                onChange={(articleNum) => onChange({ ...draft, articleNum })}
              />
            </div>
            <UiTextField
              inputId="entity-law-attribution"
              label="出典表記（原本不変）"
              ariaLabel="出典表記（原本不変）"
              value={draft.officialAttributionReadOnly}
              readOnly={true}
              onChange={() => undefined}
            />
            <UiTextArea
              inputId="entity-law-excerpt"
              label="条文抜粋"
              ariaLabel="条文抜粋"
              rows={4}
              value={draft.excerpt}
              onChange={(excerpt) => onChange({ ...draft, excerpt })}
            />
            <UiTextArea
              inputId="entity-law-description"
              label="当てはめ整理メモ"
              ariaLabel="当てはめ整理メモ"
              rows={3}
              value={draft.description}
              onChange={(description) => onChange({ ...draft, description })}
            />
            {renderActorSelector(draft.involvedActorIds, (next) =>
              onChange({ ...draft, involvedActorIds: next }),
            )}
            {renderLinkedRefsField(draft.linkedRefs, (next) =>
              onChange({ ...draft, linkedRefs: next }),
            )}
          </>
        );
    }
  };

  const headerPrimaryTitle = draft.kind === 'actor' ? draft.displayName.trim() : draft.title.trim();

  const renderTemporalExpressionEditor = (): React.ReactElement | null => {
    if (!isTimelineTemporalDraft(draft)) return null;

    const exprKindCatalog = catalogs.temporalExpressionKinds ?? TEMPORAL_EXPRESSION_KIND_CATALOG;
    const boundKindCatalog = catalogs.temporalBoundKinds ?? TEMPORAL_BOUND_KIND_CATALOG;
    const normalizedAnchors = availableTemporalAnchors.map((anchor) => ({
      refId: anchor.refId,
      title: anchor.title,
      kindLabel: anchor.kindLabel,
      dateSummary: anchor.dateSummary ?? null,
    }));

    const applyTemporalExpression = (nextExpr: TemporalExpression): void => {
      if (draft.kind === 'fact') {
        if (
          nextExpr.kind === 'second' ||
          nextExpr.kind === 'minute' ||
          nextExpr.kind === 'day' ||
          nextExpr.kind === 'month' ||
          nextExpr.kind === 'year'
        ) {
          onChange({
            ...draft,
            occurredAt: nextExpr.dateText,
            precision: mapCalendarTemporalKindToPrecision(nextExpr.kind),
            temporalExpression: nextExpr,
          });
          return;
        }
        onChange({
          ...draft,
          occurredAt: '',
          precision: 'unknown',
          temporalExpression: nextExpr,
        });
        return;
      }
      onChange({
        ...draft,
        temporalExpression: nextExpr,
      });
    };

    return (
      <UnifiedTemporalExpressionPicker
        value={currentTemporalExpression}
        onChange={applyTemporalExpression}
        anchorOptions={normalizedAnchors}
        expressionKindOptions={exprKindCatalog}
        boundKindOptions={boundKindCatalog}
        selfRefId={draft.refId}
        disabled={isSaving}
        externalValidationError={null}
        compact={false}
      />
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-700">
        <div className="flex min-w-0 flex-wrap items-baseline gap-2 text-sm">
          <HumanFirstEntityTitle
            title={headerPrimaryTitle}
            entityId={draft.refId}
            kindLabel={null}
            displayMode="inline"
            showSubtleId={true}
          />
          {isPlacedOnMap === false && draft.kind !== 'actor' ? (
            <UiBadge label="マップ未配置" tone="warn" />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isPlacedOnMap === false && draft.kind !== 'actor' && onPlaceOnMap ? (
            <UiButton variant="accent" size="sm" onClick={() => void onPlaceOnMap()}>
              マップへ配置
            </UiButton>
          ) : null}
          {onOpenOriginView ? (
            <UiButton variant="secondary" size="sm" onClick={onOpenOriginView}>
              原本画面を開く
            </UiButton>
          ) : null}
        </div>
      </div>

      {renderBody()}
      {renderTemporalExpressionEditor()}

      {errorMessage ? <UiNoticeBanner tone="error" message={errorMessage} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
        <div>
          {onSoftDelete ? (
            <UiButton variant="danger" size="sm" onClick={onSoftDelete}>
              ゴミ箱へ移動
            </UiButton>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <UiButton variant="secondary" size="sm" onClick={onCancel}>
            キャンセル
          </UiButton>
          <UiButton
            type="submit"
            variant="primary"
            size="sm"
            disabled={isSaving || !temporalValidation.isValid}
            loading={isSaving}
          >
            {isSaving ? '保存中…' : '保存する'}
          </UiButton>
        </div>
      </div>
    </form>
  );
}
