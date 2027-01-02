/**
 * U-18 UiDropdownMenu & UiPopoverPanel 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U18-C01, U18-C02, U18-F01, U18-F02, UXL1-02 (REQ-181, REQ-186)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WORKSPACE_LAYER_Z_INDEX } from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiDropdownMenu, UiPopoverPanel } from '../UiDropdownMenu';
import type { UiDropdownMenuItem } from '../uiDropdownMenu.contract';

const SAMPLE_ITEMS: readonly UiDropdownMenuItem[] = [
  {
    id: 'add-event',
    label: '出来事を追加',
    description: '日付付きの事実を登録',
    groupLabel: '記録の追加',
    checked: true,
    onSelect: vi.fn(),
  },
  {
    id: 'delete-sheet',
    label: 'シートを削除',
    danger: true,
    disabled: true,
    onSelect: vi.fn(),
  },
];

describe('U-18 UiDropdownMenu & UiPopoverPanel (REQ-181, REQ-186)', () => {
  it('[Confirmation / UXL1-02] U18-C01: UiDropdownMenu は middle(28) / foreground(45) レイヤー分離・グループ見出し・説明文・チェック印を描画する', () => {
    const middleHtml = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="追加"
        triggerAriaLabel="記録を追加するメニュー"
        triggerVariant="primary"
        triggerSize="sm"
        items={SAMPLE_ITEMS}
        placement="bottom-end"
        layer="middle"
        open={true}
        onOpenChange={vi.fn()}
        menuTestId="menu-middle"
      />,
    );

    expect(middleHtml).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover}`);
    expect(middleHtml).toContain('role="menu"');
    expect(middleHtml).toContain('記録の追加');
    expect(middleHtml).toContain('出来事を追加');
    expect(middleHtml).toContain('日付付きの事実を登録');
    expect(middleHtml).toContain('min-h-[44px]');
    expect(middleHtml).not.toContain('rounded-full');

    const fgHtml = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="表示設定"
        triggerAriaLabel="表示設定メニュー"
        triggerVariant="ghost"
        triggerSize="sm"
        items={SAMPLE_ITEMS}
        placement="bottom-end"
        layer="foreground"
        open={true}
        onOpenChange={vi.fn()}
      />,
    );
    expect(fgHtml).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover}`);
  });

  it('[Confirmation / UXL1-02] U18-C02: UiPopoverPanel は open 時のみ max-h-[70dvh]・overscroll-contain・タイトル・headerActions を描画する', () => {
    const openHtml = renderToStaticMarkup(
      <UiPopoverPanel
        open={true}
        onOpenChange={vi.fn()}
        trigger={<span>絞り込み</span>}
        panelTitle="表示絞り込み"
        placement="bottom-start"
        layer="middle"
        headerActions={<span>リセット</span>}
        panelTestId="popover-panel"
      >
        <div>フィルタ中身</div>
      </UiPopoverPanel>,
    );
    expect(openHtml).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover}`);
    expect(openHtml).toContain('表示絞り込み');
    expect(openHtml).toContain('フィルタ中身');
    expect(openHtml).toContain('max-h-[70dvh]');
    expect(openHtml).toContain('overscroll-contain');

    const closedHtml = renderToStaticMarkup(
      <UiPopoverPanel
        open={false}
        onOpenChange={vi.fn()}
        trigger={<span>絞り込み</span>}
        panelTitle="表示絞り込み"
        placement="bottom-start"
        layer="middle"
      >
        <div>隠れる中身</div>
      </UiPopoverPanel>,
    );
    expect(closedHtml).toContain('絞り込み');
    expect(closedHtml).not.toContain('隠れる中身');
  });

  it('[Falsification #5/#9] U18-F01 / U18-F02: disabled トリガー・disabled 項目・空項目・Escape 閉じ・純粋性を検証する', () => {
    const disabledHtml = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="操作"
        triggerAriaLabel="操作メニュー"
        triggerVariant="secondary"
        triggerSize="sm"
        items={SAMPLE_ITEMS}
        placement="bottom-start"
        layer="middle"
        disabled={true}
        open={true}
      />,
    );
    expect(disabledHtml).toContain('disabled=""');
    expect(disabledHtml).not.toContain('role="menu"');

    const emptyHtml = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="空メニュー"
        triggerAriaLabel="空メニュー"
        triggerVariant="secondary"
        triggerSize="sm"
        items={[]}
        placement="bottom-start"
        layer="middle"
        open={true}
      />,
    );
    expect(emptyHtml).toContain('role="menu"');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiDropdownMenu.tsx'),
      'utf8',
    );
    expect(src).toContain('Escape');
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});

describe('U-18 Rev.2 (v2.7) — Portal Rendering, D-33 Flip/Clamp, Escape & Purity (REQ-194)', () => {
  it('[Confirmation / UXL1-01] U18-V27-C01 / C02 / C03: renders data-popover-layer / placement / backdrop with identical z-index (no zIndex - 1 arithmetic) and backdrop before panel', () => {
    const fgMenuHtml = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="操作"
        triggerAriaLabel="操作メニュー"
        triggerVariant="secondary"
        triggerSize="sm"
        items={SAMPLE_ITEMS}
        placement="top-start"
        layer="foreground"
        open={true}
        onOpenChange={vi.fn()}
        menuTestId="fg-menu"
      />,
    );
    expect(fgMenuHtml).toContain('data-popover-layer="foreground"');
    expect(fgMenuHtml).toContain('data-popover-placement="top-start"');
    expect(fgMenuHtml).toContain('data-popover-backdrop="true"');
    expect(fgMenuHtml).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover}`);
    expect(fgMenuHtml).not.toContain(
      `z-index:${WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover - 1}`,
    );
    const backdropIdx = fgMenuHtml.indexOf('data-popover-backdrop="true"');
    const menuIdx = fgMenuHtml.indexOf('role="menu"');
    expect(backdropIdx).toBeGreaterThan(-1);
    expect(menuIdx).toBeGreaterThan(backdropIdx);

    const midPanelHtml = renderToStaticMarkup(
      <UiPopoverPanel
        open={true}
        onOpenChange={vi.fn()}
        trigger={<span>絞り込み</span>}
        panelTitle="絞り込みパネル"
        placement="bottom-start"
        layer="middle"
        panelTestId="mid-panel"
      >
        <div>内容</div>
      </UiPopoverPanel>,
    );
    expect(midPanelHtml).toContain('data-popover-layer="middle"');
    expect(midPanelHtml).toContain('data-popover-placement="bottom-start"');
    expect(midPanelHtml).toContain('data-popover-backdrop="true"');
    expect(midPanelHtml).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover}`);
    expect(midPanelHtml).not.toContain(
      `z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover - 1}`,
    );
    const panelBackdropIdx = midPanelHtml.indexOf('data-popover-backdrop="true"');
    const sectionIdx = midPanelHtml.indexOf('data-testid="mid-panel"');
    expect(panelBackdropIdx).toBeGreaterThan(-1);
    expect(sectionIdx).toBeGreaterThan(panelBackdropIdx);
  });

  it('[Confirmation / UXL1-01 / UXL1-04] U18-V27-C04..C07: U-18 uses createPortal(ownerDocument.body), D-33 computeAnchoredPopoverLayout, defaultView resize/scroll tracking, Escape stopPropagation & focus restoration, and UiHelpPopover inherits it', async () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiDropdownMenu.tsx'),
      'utf8',
    );
    expect(src).toContain('createPortal');
    expect(src).toContain('ownerDocument');
    expect(src).toContain('defaultView');
    expect(src).toContain('computeAnchoredPopoverLayout');
    expect(src).toContain('data-popover-portal="true"');
    expect(src).toContain('data-popover-backdrop="true"');
    expect(src).toContain('data-popover-layer');
    expect(src).toContain('data-popover-placement');
    expect(src).toContain("'resize'");
    expect(src).toContain("'scroll'");
    expect(src).toContain('removeEventListener');
    expect(src).toContain('stopPropagation');
    expect(src).toContain('.focus()');

    // UXL1-04: UiHelpPopover delegates to UiPopoverPanel (inherits portal & data-popover-* attributes)
    const { UiHelpPopover } = await import('../UiFeedbackPrimitives');
    const helpHtml = renderToStaticMarkup(
      <UiHelpPopover
        title="キャンバス操作ガイド"
        ariaLabel="キャンバス操作ガイド"
        items={[{ shortcutOrGesture: 'ホイール', description: '拡大縮小できます。' }]}
        placement="bottom-end"
        layer="middle"
        testId="help-pop"
      />,
    );
    expect(helpHtml).toContain('aria-label="キャンバス操作ガイド"');
    expect(helpHtml).toContain('aria-expanded="false"');
  });

  it('[Falsification #1/#3/#6/#10/#11] U18-V27-F01..F05: handles SSR zero-rect fallback without NaNpx, empty/disabled states, XSS & 100 items, zero z-index arithmetic, and strict pure-component boundary', () => {
    const xssAndLargeItems: UiDropdownMenuItem[] = [
      {
        id: 'xss',
        label: '<script>alert(1)</script>',
        description: 'A'.repeat(120),
        onSelect: vi.fn(),
      },
      ...Array.from({ length: 100 }, (_, i) => ({
        id: `item-${i}`,
        label: `項目 ${i + 1}`,
        disabled: i === 0,
        onSelect: vi.fn(),
      })),
    ];

    const largeHtml = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="大量項目"
        triggerAriaLabel="大量項目メニュー"
        triggerVariant="secondary"
        triggerSize="sm"
        items={xssAndLargeItems}
        placement="bottom-start"
        layer="foreground"
        open={true}
        closeOnSelect={false}
        onOpenChange={vi.fn()}
      />,
    );
    expect(largeHtml).not.toContain('NaNpx');
    expect(largeHtml).not.toContain('<script>alert(1)</script>');
    expect(largeHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(largeHtml).toContain('overflow-y-auto');
    expect(largeHtml).toContain('overscroll-contain');
    expect(largeHtml).toContain('[overflow-wrap:anywhere]');
    expect(largeHtml).toContain('項目 100');

    const emptyHtml = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="空"
        triggerAriaLabel="空メニュー"
        triggerVariant="secondary"
        triggerSize="sm"
        items={[]}
        placement="bottom-start"
        layer="middle"
        open={true}
      />,
    );
    expect(emptyHtml).toContain('選択できる項目がありません');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiDropdownMenu.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/\b(window|document)\./);
    expect(src).not.toMatch(/zIndex\s*-\s*1|WORKSPACE_LAYER_Z_INDEX\.\w+\s*[+-]/);
    expect(src).not.toContain('rounded-full');
    expect(src).not.toMatch(/REQ-\d+|U-\d+|D-\d+|M-0[1-8]/);
  });
});
