/**
 * U-13 AiComposerSettingsBar & AiComposerResizeHandle 純粋 UI 単体テスト（Phase 5 Red / v2.0）
 * 対象ケース: U13-C01..C04, U13-F01..F02（REQ-162）
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AiComposerResizeHandle, AiComposerSettingsBar } from '../AiComposerSettingsBar';

describe('U-13 AiComposerSettingsBar (REQ-162)', () => {
  it('U13-C01 / U13-C04: 下部 1 行設定バーがモデル選択・仮名化・自動反映を描画し未設定導線とゼロピルを守る', () => {
    const html = renderToStaticMarkup(
      <AiComposerSettingsBar
        profiles={[{ id: 'p-local', label: 'ローカルLLM', model: 'qwen2.5:14b', isLocal: true }]}
        selectedProfileId="p-local"
        isCloudProfile={false}
        pseudonymizeBeforeSend={true}
        autoApplyProposals={false}
        popoverZIndex={55}
        onSelectProfile={vi.fn()}
        onOpenAiSettings={vi.fn()}
        onChangePseudonymize={vi.fn()}
        onChangeAutoApply={vi.fn()}
      />,
    );
    expect(html).toContain('qwen2.5:14b');
    expect(html).toContain('仮名化');
    expect(html).toContain('自動反映');
    expect(html).not.toContain('rounded-full');

    const emptyHtml = renderToStaticMarkup(
      <AiComposerSettingsBar
        profiles={[]}
        selectedProfileId=""
        isCloudProfile={false}
        pseudonymizeBeforeSend={true}
        autoApplyProposals={false}
        popoverZIndex={55}
        onSelectProfile={vi.fn()}
        onOpenAiSettings={vi.fn()}
        onChangePseudonymize={vi.fn()}
        onChangeAutoApply={vi.fn()}
      />,
    );
    expect(emptyHtml).toContain('AI未設定');
  });

  it('U13-C02 / U13-F02: AiComposerResizeHandle が separator ロール・ARIA 値・±24px キーボード増減・範囲クランプを備える', () => {
    const html = renderToStaticMarkup(
      <AiComposerResizeHandle
        heightPx={120}
        minHeightPx={60}
        maxHeightPx={420}
        onResizeHeight={vi.fn()}
        onResetHeight={vi.fn()}
      />,
    );
    expect(html).toContain('role="separator"');
    expect(html).toContain('aria-orientation="horizontal"');
    expect(html).toContain('aria-valuenow="120"');
    expect(html).toContain('aria-valuemin="60"');
    expect(html).toContain('aria-valuemax="420"');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/AiComposerSettingsBar.tsx'),
      'utf8',
    );
    expect(src).toContain('heightPx + 24');
    expect(src).toContain('heightPx - 24');
    expect(src).not.toContain('heightPx + 16');
    expect(src).not.toContain('heightPx - 16');
    expect(src).toContain('Math.min(maxHeightPx, Math.max(minHeightPx');
  });

  it('U13-C03: ローカル LLM 仮名化 OFF 時は U-13 内でインライン 2 段階上向き確認ポップオーバーを表示し即時解除しない', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/AiComposerSettingsBar.tsx'),
      'utf8',
    );
    expect(src).toContain('confirmPlaintextOpen');
    expect(src).toContain('UiPopoverPanel');
    expect(src).toContain('placement="top-end"');
    expect(src).not.toContain('onChange={(e) => onChangePseudonymize(e.target.checked)}');
  });

  it('U13-F01: クラウドプロファイルでは仮名化トグルが disabled 固定となり強制 ON を表示する', () => {
    const html = renderToStaticMarkup(
      <AiComposerSettingsBar
        profiles={[{ id: 'p-cloud', label: 'クラウドAI', model: 'gpt-4o-mini', isLocal: false }]}
        selectedProfileId="p-cloud"
        isCloudProfile={true}
        pseudonymizeBeforeSend={true}
        autoApplyProposals={false}
        popoverZIndex={55}
        onSelectProfile={vi.fn()}
        onOpenAiSettings={vi.fn()}
        onChangePseudonymize={vi.fn()}
        onChangeAutoApply={vi.fn()}
      />,
    );
    expect(html).toContain('仮名化固定');
    expect(html).toContain('disabled=""');
  });
});
