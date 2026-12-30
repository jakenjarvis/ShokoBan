/**
 * U-01 CreateWorkspaceModal 純粋 UI 部品単体テスト（Phase 5 Red / v1.9）
 * 対象ケース: U01-C01, U01-F01（REQ-143, REQ-144, REQ-155, REQ-156）
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CANONICAL_DISPUTE_TYPE_CATALOG } from '../../../domain/legal/disputeProcedureGuideEngine.contract';
import { CreateWorkspaceModal } from '../CreateWorkspaceModal';
import type { CreateWorkspaceModalProps } from '../createWorkspaceModal.contract';

function buildProps(overrides: Partial<CreateWorkspaceModalProps> = {}): CreateWorkspaceModalProps {
  return {
    isOpen: true,
    zIndex: 60,
    disputeTypeOptions: CANONICAL_DISPUTE_TYPE_CATALOG,
    initialTitle: '',
    initialDisputeType: 'unset',
    initialSummary: '',
    isSubmitting: false,
    errorMessage: null,
    onSubmit: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
}

describe('U-01 CreateWorkspaceModal (REQ-143, REQ-144, REQ-155, REQ-156)', () => {
  it('U01-C01: 画面中央モーダルとして全21正規紛争類型カタログを描画しゼロピル規律・44px領域を守る', () => {
    const html = renderToStaticMarkup(<CreateWorkspaceModal {...buildProps()} />);

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('z-index:50');
    expect(html).toContain('max-w-xl');
    expect(html).toContain('min-h-[44px]');
    expect(html).not.toContain('rounded-full');

    expect(CANONICAL_DISPUTE_TYPE_CATALOG).toHaveLength(21);
    for (const entry of CANONICAL_DISPUTE_TYPE_CATALOG) {
      expect(html).toContain(`value="${entry.value}"`);
      expect(html).toContain(entry.label);
    }
  });

  it('U01-F01: isOpen=false では何も描画せず、isSubmitting=true・エラー表示時は二重送信抑止と警告を行う', () => {
    const closedHtml = renderToStaticMarkup(
      <CreateWorkspaceModal {...buildProps({ isOpen: false })} />,
    );
    expect(closedHtml).toBe('');

    const submittingHtml = renderToStaticMarkup(
      <CreateWorkspaceModal
        {...buildProps({
          initialTitle: 'テスト事案',
          isSubmitting: true,
          errorMessage: '事案名を入力してください。',
        })}
      />,
    );
    expect(submittingHtml).toContain('disabled=""');
    expect(submittingHtml).toContain('事案名を入力してください。');
  });
});
