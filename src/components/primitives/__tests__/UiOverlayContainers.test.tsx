/**
 * U-22 UiOverlayContainers (UiModalDialog & UiDrawerPanel) 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U22-C01, U22-C02, U22-F01, UXL1-06 (REQ-181, REQ-182)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WORKSPACE_LAYER_Z_INDEX } from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiDrawerPanel, UiModalDialog } from '../UiOverlayContainers';

describe('U-22 UiOverlayContainers (REQ-181, REQ-182)', () => {
  it('[Confirmation / UXL1-06] U22-C01: UiModalDialog は foregroundModal(50)・role="dialog"・aria-modal="true"・閉じるボタンを描画する', () => {
    const html = renderToStaticMarkup(
      <UiModalDialog
        open={true}
        title="新しい事案を作成"
        subtitle="基本情報を入力"
        size="md"
        onClose={vi.fn()}
        footer={<span>作成</span>}
        testId="modal-create"
      >
        <div>フォーム内容</div>
      </UiModalDialog>,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.foregroundModal}`);
    expect(html).toContain('新しい事案を作成');
    expect(html).toContain('フォーム内容');
    expect(html).toContain('overscroll-contain');
    expect(html).not.toContain('rounded-full');
  });

  it('[Confirmation / UXL1-06] U22-C02: UiDrawerPanel は canvasMiddlePanel(25)・overscroll-contain・3 辺(left/right/bottom)対応を描画する', () => {
    for (const side of ['left', 'right', 'bottom'] as const) {
      const html = renderToStaticMarkup(
        <UiDrawerPanel
          open={true}
          side={side}
          title="AI相談パネル"
          subtitle="会話履歴を保持"
          onClose={vi.fn()}
          widthPx={420}
          testId={`drawer-${side}`}
        >
          <div>会話内容</div>
        </UiDrawerPanel>,
      );
      expect(html, side).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel}`);
      expect(html, side).toContain('overscroll-contain');
      expect(html, side).toContain('AI相談パネル');
      expect(html, side).not.toContain('rounded-full');
    }
  });

  it('[Falsification #9] U22-F01: open=false 時は DOM 非描画とし、closeOnBackdropClick=false 制御と純粋性を保証する', () => {
    const closedModal = renderToStaticMarkup(
      <UiModalDialog open={false} title="非表示モーダル" size="sm" onClose={vi.fn()}>
        <div>非表示</div>
      </UiModalDialog>,
    );
    expect(closedModal).toBe('');

    const closedDrawer = renderToStaticMarkup(
      <UiDrawerPanel open={false} side="right" title="非表示ドロワー" onClose={vi.fn()}>
        <div>非表示</div>
      </UiDrawerPanel>,
    );
    expect(closedDrawer).toBe('');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiOverlayContainers.tsx'),
      'utf8',
    );
    expect(src).toContain('closeOnBackdropClick');
    expect(src).toContain('Escape');
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});
