/**
 * 純粋 UI 部品 U-03: GraphEdgeEditorForm
 * 参照IF定義書: docs/interfaces/U03-graph-edge-editor-form.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import type React from 'react';
import { TEMPORAL_SYNC_EDGE_KINDS } from '../../domain/timeline/multiScaleTimelineEngine.contract';
import { UiButton, UiNoticeBanner, UiSelect, UiTextField } from '../primitives';
import type { GraphEdgeEditorFormProps } from './graphEdgeEditorForm.contract';

export function GraphEdgeEditorForm({
  mode,
  draft,
  nodeOptions,
  edgeKindOptions,
  directionOptions,
  anchorModeOptions,
  showExtendedFields,
  isSaving,
  errorMessage,
  onChange,
  onFlipDirection,
  onSave,
  onDelete,
  onCancel,
}: GraphEdgeEditorFormProps): React.ReactElement {
  const shouldShowExtended =
    Boolean(showExtendedFields) ||
    draft.periodLabel !== undefined ||
    draft.basisRefsText !== undefined;
  const isSelfLoop = draft.fromNodeId.length > 0 && draft.fromNodeId === draft.toNodeId;
  const canSave =
    draft.fromNodeId.length > 0 && draft.toNodeId.length > 0 && !isSelfLoop && !isSaving;

  const nodeSelectOptions = nodeOptions.map((option) => ({
    value: option.nodeId,
    label: `${option.label}（${option.kindLabel}）`,
  }));

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!canSave) return;
    void onSave(draft);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-3 @sm:grid-cols-2">
        <UiSelect
          selectId="edge-editor-from"
          label="接続元ノード"
          ariaLabel="接続元ノード"
          value={draft.fromNodeId}
          options={nodeSelectOptions}
          onChange={(fromNodeId) => onChange({ ...draft, fromNodeId })}
        />
        <UiSelect
          selectId="edge-editor-to"
          label="接続先ノード"
          ariaLabel="接続先ノード"
          value={draft.toNodeId}
          options={nodeSelectOptions}
          onChange={(toNodeId) => onChange({ ...draft, toNodeId })}
        />
      </div>

      <div className="flex justify-end">
        <UiButton variant="secondary" size="sm" onClick={onFlipDirection}>
          向きを反転
        </UiButton>
      </div>

      {isSelfLoop ? (
        <UiNoticeBanner
          tone="error"
          message="同じノード同士を接続することはできません。別の接続先を選択してください。"
        />
      ) : null}

      <div className="grid gap-3 @sm:grid-cols-2">
        <UiSelect
          selectId="edge-editor-kind"
          label="関係線種別"
          ariaLabel="関係線種別"
          value={draft.kind}
          options={edgeKindOptions}
          onChange={(kind) => onChange({ ...draft, kind })}
        />
        <UiSelect
          selectId="edge-editor-direction"
          label="矢印方向"
          ariaLabel="矢印方向"
          value={draft.direction}
          options={directionOptions}
          onChange={(direction) => onChange({ ...draft, direction })}
        />
      </div>

      {(TEMPORAL_SYNC_EDGE_KINDS as readonly string[]).includes(draft.kind) ? (
        <div data-temporal-sync-notice="true">
          <UiNoticeBanner
            tone="info"
            message="この関係線は時系列上の前後関係と双方向に同期されます（確定済みの暦日付は自動上書きされません）。"
          />
        </div>
      ) : null}

      <UiSelect
        selectId="edge-editor-anchor"
        label="アンカー接続方式"
        ariaLabel="アンカー接続方式"
        value={draft.anchorMode}
        options={anchorModeOptions}
        onChange={(anchorMode) => onChange({ ...draft, anchorMode })}
      />

      <UiTextField
        inputId="edge-editor-label"
        label="関係ラベル（任意）"
        ariaLabel="関係ラベル（任意）"
        value={draft.label}
        onChange={(label) => onChange({ ...draft, label })}
        placeholder="例：修繕義務の根拠、メールで合意"
      />

      {shouldShowExtended ? (
        <div className="grid gap-3 @sm:grid-cols-2">
          <UiTextField
            inputId="edge-editor-period"
            label="期間（任意）"
            ariaLabel="期間（任意）"
            value={draft.periodLabel ?? ''}
            onChange={(periodLabel) => onChange({ ...draft, periodLabel })}
            placeholder="例：2024/04〜2026/03"
          />
          <UiTextField
            inputId="edge-editor-basis-refs"
            label="根拠参照ID（カンマ区切り・任意）"
            ariaLabel="根拠参照ID（カンマ区切り・任意）"
            value={draft.basisRefsText ?? ''}
            onChange={(basisRefsText) => onChange({ ...draft, basisRefsText })}
            placeholder="例：E-001, MSG-001"
          />
        </div>
      ) : null}

      {errorMessage ? <UiNoticeBanner tone="error" message={errorMessage} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
        <div>
          {mode === 'edit' && onDelete ? (
            <UiButton variant="danger" size="sm" onClick={() => void onDelete()}>
              削除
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
            disabled={!canSave}
            loading={isSaving}
          >
            {isSaving ? '保存中…' : mode === 'create' ? '関係線を追加' : '保存する'}
          </UiButton>
        </div>
      </div>
    </form>
  );
}
