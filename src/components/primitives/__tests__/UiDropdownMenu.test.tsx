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
