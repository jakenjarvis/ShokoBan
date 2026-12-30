/**
 * U-23 UiGlobalMessageDock 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U23-C01〜C03, U23-F01〜F03, UXL1-07 (REQ-181, REQ-182, REQ-186)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WORKSPACE_LAYER_Z_INDEX } from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiGlobalMessageDock } from '../UiGlobalMessageDock';
import type { UiGlobalMessageItem } from '../uiGlobalMessageDock.contract';

const SAMPLE_MESSAGES: readonly UiGlobalMessageItem[] = [
  {
    id: 'm1',
    tone: 'error',
    text: '循環参照のため相対時期を設定できませんでした',
    actionLabel: '詳細を確認',
    onAction: vi.fn(),
    dismissible: true,
  },
  {
    id: 'm2',
    tone: 'info',
    text: '甲氏の記録を更新しました',
    dismissible: true,
  },
];

describe('U-23 UiGlobalMessageDock (REQ-181, REQ-182, REQ-186)', () => {
  it('[Confirmation / UXL1-07] U23-C01 / U23-C02: expanded モードで z=38・max-h-[108px]・サイドバー開閉追従 left(256/56/0px)・CTA・44px を描画する', () => {
    for (const inset of [256, 56, 0]) {
      const html = renderToStaticMarkup(
        <UiGlobalMessageDock
          messages={SAMPLE_MESSAGES}
          mode="expanded"
          onChangeMode={vi.fn()}
          onDismissMessage={vi.fn()}
          onDismissAll={vi.fn()}
          sidebarInsetPx={inset}
          testId="msg-dock"
        />,
      );
      expect(html, `inset=${inset}`).toContain(
        `z-index:${WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock}`,
      );
      expect(html, `inset=${inset}`).toContain(`left:${inset}px`);
      expect(html, `inset=${inset}`).toContain('max-h-[108px]');
      expect(html, `inset=${inset}`).toContain('overflow-y-auto');
      expect(html, `inset=${inset}`).toContain('overscroll-contain');
      expect(html, `inset=${inset}`).toContain('詳細を確認');
      expect(html, `inset=${inset}`).toContain('循環参照のため相対時期を設定できませんでした');
      expect(html, `inset=${inset}`).toContain('min-h-[44px]');
      expect(html, `inset=${inset}`).not.toContain('rounded-full');
      expect(html, `inset=${inset}`).not.toContain('border-l-4');
    }
  });

  it('[Confirmation / UXL1-07] U23-C03: collapsed モードで 1 行サマリ＋全 N 件、hidden モードで DOM 非描画となる', () => {
    const collapsedHtml = renderToStaticMarkup(
      <UiGlobalMessageDock
        messages={SAMPLE_MESSAGES}
        mode="collapsed"
        onChangeMode={vi.fn()}
        onDismissMessage={vi.fn()}
        onDismissAll={vi.fn()}
        sidebarInsetPx={256}
      />,
    );
    expect(collapsedHtml).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock}`);
    expect(collapsedHtml).toContain('left:256px');
    expect(collapsedHtml).toContain('全 2 件');
    expect(collapsedHtml).toContain('展開');

    const hiddenHtml = renderToStaticMarkup(
      <UiGlobalMessageDock
        messages={SAMPLE_MESSAGES}
        mode="hidden"
        onChangeMode={vi.fn()}
        onDismissMessage={vi.fn()}
        onDismissAll={vi.fn()}
        sidebarInsetPx={256}
      />,
    );
    expect(hiddenHtml).toBe('');
  });

  it('[Falsification #1/#2/#9/#10/#11] U23-F01 / U23-F02 / U23-F03: 空配列非描画・負 inset クランプ・12件収容・dismissible=false 閉じる非表示・XSS 安全化', () => {
    expect(
      renderToStaticMarkup(
        <UiGlobalMessageDock
          messages={[]}
          mode="expanded"
          onChangeMode={vi.fn()}
          onDismissMessage={vi.fn()}
          onDismissAll={vi.fn()}
          sidebarInsetPx={256}
        />,
      ),
    ).toBe('');

    const twelveMessages: UiGlobalMessageItem[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `m-${idx}`,
      tone: idx === 0 ? 'warn' : 'info',
      text: idx === 0 ? '<img src=x onerror=alert(1)>' : `メッセージ ${idx + 1}`,
      dismissible: idx !== 0,
    }));
    const html = renderToStaticMarkup(
      <UiGlobalMessageDock
        messages={twelveMessages}
        mode="expanded"
        onChangeMode={vi.fn()}
        onDismissMessage={vi.fn()}
        onDismissAll={vi.fn()}
        sidebarInsetPx={-20}
      />,
    );
    expect(html).toContain('left:0px');
    expect(html).toContain('max-h-[108px]');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('data-dismiss-message-id="m-0"');
    expect(html).toContain('data-dismiss-message-id="m-1"');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiGlobalMessageDock.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});
