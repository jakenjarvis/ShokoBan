/**
 * 純粋 UI 部品 U-01: CreateWorkspaceModal
 * 参照IF定義書: docs/interfaces/U01-create-workspace-modal.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import type React from 'react';
import { useState } from 'react';
import {
  UiButton,
  UiModalDialog,
  UiNoticeBanner,
  UiSelect,
  UiTextArea,
  UiTextField,
} from '../primitives';
import type { CreateWorkspaceModalProps } from './createWorkspaceModal.contract';

export function CreateWorkspaceModal({
  isOpen,
  disputeTypeOptions,
  initialTitle = '',
  initialDisputeType,
  initialSummary = '',
  isSubmitting,
  errorMessage,
  onSubmit,
  onClose,
}: CreateWorkspaceModalProps): React.ReactElement | null {
  const defaultDisputeType =
    initialDisputeType ?? disputeTypeOptions[0]?.value ?? 'general-civil-dispute';
  const [title, setTitle] = useState(initialTitle);
  const [disputeType, setDisputeType] = useState(defaultDisputeType);
  const [summary, setSummary] = useState(initialSummary);

  const trimmedTitle = title.trim();
  const canSubmit = trimmedTitle.length > 0 && !isSubmitting;

  const handleSubmit = (event?: React.FormEvent<HTMLFormElement>): void => {
    event?.preventDefault();
    if (!canSubmit) return;
    void onSubmit({
      title: trimmedTitle,
      disputeType,
      summary: summary.trim(),
    });
  };

  return (
    <UiModalDialog
      open={isOpen}
      title="新規事案ワークスペースを作成"
      size="md"
      onClose={onClose}
      footer={
        <>
          <UiButton variant="secondary" size="md" onClick={onClose}>
            キャンセル
          </UiButton>
          <UiButton
            variant="primary"
            size="md"
            disabled={!canSubmit}
            loading={isSubmitting}
            onClick={() => handleSubmit()}
          >
            {isSubmitting ? '作成中…' : '作成する'}
          </UiButton>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <UiTextField
          inputId="create-workspace-title"
          label="事案タイトル（必須）"
          ariaLabel="事案タイトル（必須）"
          required={true}
          value={title}
          onChange={setTitle}
          placeholder="例：賃貸物件の漏水・原状回復トラブル"
        />

        <UiSelect
          selectId="create-workspace-dispute-type"
          label="紛争・手続き類型"
          ariaLabel="紛争・手続き類型"
          value={disputeType}
          options={disputeTypeOptions}
          onChange={setDisputeType}
        />

        <UiTextArea
          inputId="create-workspace-summary"
          label="概要メモ（任意）"
          ariaLabel="概要メモ（任意）"
          value={summary}
          onChange={setSummary}
          rows={3}
          placeholder="事案の背景や確認したい論点を簡潔に記録できます。"
        />

        {errorMessage ? <UiNoticeBanner tone="error" message={errorMessage} /> : null}
      </form>
    </UiModalDialog>
  );
}
