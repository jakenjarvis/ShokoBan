/**
 * U-25 UiFeedbackPrimitives (UiNoticeBanner / UiEmptyState / UiHelpPopover) 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U25-C01, U25-C02, UXL1-09 (REQ-181, REQ-186)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UiEmptyState, UiHelpPopover, UiNoticeBanner } from '../UiFeedbackPrimitives';
import type { UiGlobalMessageTone } from '../uiGlobalMessageDock.contract';

describe('U-25 UiFeedbackPrimitives (REQ-181, REQ-186)', () => {
  it('[Confirmation / UXL1-09] U25-C01: UiNoticeBanner 全 4 トーンと UiEmptyState を 44px・ゼロピル・border-l-4 ゼロで描画する', () => {
    const tones: readonly UiGlobalMessageTone[] = ['info', 'success', 'warn', 'error'];
    for (const tone of tones) {
      const html = renderToStaticMarkup(
        <UiNoticeBanner
          tone={tone}
          title="確認事項"
          message="入力値を確認してください"
          actionLabel="再試行"
          onAction={vi.fn()}
          onDismiss={vi.fn()}
          testId={`banner-${tone}`}
        />,
      );
      expect(html, tone).toContain('確認事項');
      expect(html, tone).toContain('入力値を確認してください');
      expect(html, tone).toContain('再試行');
      expect(html, tone).toContain('min-h-[44px]');
      expect(html, tone).not.toContain('rounded-full');
      expect(html, tone).not.toContain('border-l-4');
    }

    const emptyHtml = renderToStaticMarkup(
      <UiEmptyState
        title="選択中のノードがありません"
        description="絞り込みからノードを選択してください"
        actions={[
          { label: '全件表示に戻す', onClick: vi.fn(), primary: true },
          { label: 'ノードを追加', onClick: vi.fn() },
        ]}
        testId="empty-state"
      />,
    );
    expect(emptyHtml).toContain('選択中のノードがありません');
    expect(emptyHtml).toContain('全件表示に戻す');
    expect(emptyHtml).toContain('ノードを追加');
    expect(emptyHtml).toContain('min-h-[44px]');
    expect(emptyHtml).not.toContain('rounded-full');
  });

  it('[Confirmation / UXL1-09] U25-C02: UiHelpPopover は初期状態でヒント本文を閉じ、? トリガーボタンのみ描画する', () => {
    const html = renderToStaticMarkup(
      <UiHelpPopover
        ariaLabel="キャンバス操作ヒント"
        title="操作ヒント"
        items={[
          { shortcutOrGesture: 'ホイール', description: '拡大・縮小' },
          { shortcutOrGesture: 'Shift + ホイール', description: '左右移動' },
        ]}
        placement="top-end"
        layer="middle"
        testId="help-pop"
      />,
    );
    expect(html).toContain('aria-label="キャンバス操作ヒント"');
    expect(html).toContain('min-h-[44px]');
    expect(html).not.toContain('拡大・縮小');
    expect(html).not.toContain('rounded-full');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiFeedbackPrimitives.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});
