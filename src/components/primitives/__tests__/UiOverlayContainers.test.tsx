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
          layer="middle"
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
      <UiDrawerPanel
        open={false}
        side="right"
        layer="middle"
        title="非表示ドロワー"
        onClose={vi.fn()}
      >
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

describe('U-22 Rev.2 (v2.7) — UiDrawerPanel Required Layer & Foreground Backdrop (REQ-195)', () => {
  it('[Confirmation / UXL1-02] U22-V27-C01: layer="middle" renders canvasMiddlePanel(25), data-drawer-layer="middle", data-overlay-scroll-container="true", and no foreground backdrop across all 3 sides', () => {
    for (const side of ['left', 'right', 'bottom'] as const) {
      const html = renderToStaticMarkup(
        <UiDrawerPanel
          open={true}
          side={side}
          layer="middle"
          title="中間層ドロワー"
          onClose={vi.fn()}
          testId={`mid-drawer-${side}`}
        >
          <div>中間層本文</div>
        </UiDrawerPanel>,
      );
      expect(html, side).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel}`);
      expect(html, side).toContain('data-drawer-layer="middle"');
      expect(html, side).toContain('data-overlay-scroll-container="true"');
      expect(html, side).toContain('overscroll-contain');
      expect(html, side).not.toContain('aria-modal="true"');
      expect(html, side).not.toContain('data-drawer-backdrop="true"');
    }
  });

  it('[Confirmation / UXL1-02] U22-V27-C02 / C03: layer="foreground" renders a single fixed inset-0 wrapper at foregroundGlobalPopover(45) with backdrop before panel, role="dialog", aria-modal="true", and data-drawer-layer="foreground"', () => {
    for (const side of ['left', 'right', 'bottom'] as const) {
      const html = renderToStaticMarkup(
        <UiDrawerPanel
          open={true}
          side={side}
          layer="foreground"
          title="前面モバイルドロワー"
          onClose={vi.fn()}
          testId={`fg-drawer-${side}`}
        >
          <div>前面ドロワー本文</div>
        </UiDrawerPanel>,
      );
      expect(html, side).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover}`);
      expect(html, side).toContain('fixed inset-0');
      expect(html, side).toContain('role="dialog"');
      expect(html, side).toContain('aria-modal="true"');
      expect(html, side).toContain('data-drawer-layer="foreground"');
      expect(html, side).toContain('data-drawer-backdrop="true"');
      expect(html, side).toContain('data-overlay-scroll-container="true"');
      const backdropPos = html.indexOf('data-drawer-backdrop="true"');
      const dialogPos = html.indexOf('role="dialog"');
      expect(backdropPos).toBeGreaterThan(-1);
      expect(dialogPos).toBeGreaterThan(backdropPos);
    }
  });

  it('[Confirmation] U22-V27-C04: primitives/index.ts re-exports UiDrawerPanel, UiDropdownMenu, UiPopoverPanel, and UiDrawerLayer type', async () => {
    const barrel = await import('../index');
    expect(typeof barrel.UiDrawerPanel).toBe('function');
    expect(typeof barrel.UiDropdownMenu).toBe('function');
    expect(typeof barrel.UiPopoverPanel).toBe('function');

    const barrelSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/index.ts'),
      'utf8',
    );
    expect(barrelSrc).toContain('UiDrawerLayer');
  });

  it('[Falsification #6/#9/#11] U22-V27-F01 / F02 / F03: open=false renders empty for both layers, closeOnBackdropClick=false is wired, and source has zero z-index arithmetic or global DOM access', () => {
    const closedFg = renderToStaticMarkup(
      <UiDrawerPanel
        open={false}
        side="left"
        layer="foreground"
        closeOnBackdropClick={false}
        title="閉鎖中前面ドロワー"
        onClose={vi.fn()}
      >
        <div>隠れる</div>
      </UiDrawerPanel>,
    );
    expect(closedFg).toBe('');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiOverlayContainers.tsx'),
      'utf8',
    );
    expect(src).toContain('data-drawer-layer');
    expect(src).toContain('closeOnBackdropClick');
    expect(src).not.toMatch(/WORKSPACE_LAYER_Z_INDEX\.\w+\s*[+-]/);
    expect(src).not.toMatch(/zIndex:\s*[1-9][0-9]*/);
    expect(src).not.toMatch(/\b(window|document)\./);
    expect(src).not.toContain('rounded-full');
  });
});
