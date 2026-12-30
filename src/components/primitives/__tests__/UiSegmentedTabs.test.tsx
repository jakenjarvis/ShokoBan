/**
 * U-19 UiSegmentedTabs 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U19-C01, U19-F01, UXL1-03 (REQ-181)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { resolveNextSegmentedTabValue, UiSegmentedTabs } from '../UiSegmentedTabs';
import type { UiSegmentedTabOption } from '../uiSegmentedTabs.contract';

const OPTIONS: readonly UiSegmentedTabOption<'a' | 'b' | 'c'>[] = [
  { value: 'a', label: '年単位', count: 2 },
  { value: 'b', label: '月単位', disabled: true },
  { value: 'c', label: '日単位', count: 14 },
];

describe('U-19 UiSegmentedTabs (REQ-181)', () => {
  it('[Confirmation / UXL1-03] U19-C01: underline / segmented 両外観で role="tablist"・role="tab"・aria-selected・44px・ゼロピルを描画する', () => {
    for (const appearance of ['underline', 'segmented'] as const) {
      const html = renderToStaticMarkup(
        <UiSegmentedTabs
          ariaLabel="表示粒度"
          options={OPTIONS}
          value="a"
          onChange={vi.fn()}
          appearance={appearance}
          testId={`tabs-${appearance}`}
        />,
      );
      expect(html, appearance).toContain('role="tablist"');
      expect(html, appearance).toContain('role="tab"');
      expect(html, appearance).toContain('aria-selected="true"');
      expect(html, appearance).toContain('aria-selected="false"');
      expect(html, appearance).toContain('min-h-[44px]');
      expect(html, appearance).not.toContain('rounded-full');
      expect(html, appearance).toContain('年単位');
      expect(html, appearance).toContain('日単位');
    }
  });

  it('[Falsification #9] U19-F01: ArrowRight / ArrowLeft 移動で disabled タブをスキップし、純粋不変条件を満たす', () => {
    expect(resolveNextSegmentedTabValue(OPTIONS, 'a', 'ArrowRight')).toBe('c');
    expect(resolveNextSegmentedTabValue(OPTIONS, 'c', 'ArrowLeft')).toBe('a');
    expect(resolveNextSegmentedTabValue(OPTIONS, 'c', 'ArrowRight')).toBe('a');
    expect(resolveNextSegmentedTabValue([], 'a' as never, 'ArrowRight')).toBeNull();

    const html = renderToStaticMarkup(
      <UiSegmentedTabs
        ariaLabel="表示粒度"
        options={OPTIONS}
        value="a"
        onChange={vi.fn()}
        appearance="segmented"
      />,
    );
    expect(html).toContain('disabled=""');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiSegmentedTabs.tsx'),
      'utf8',
    );
    expect(src).toContain('ArrowRight');
    expect(src).toContain('ArrowLeft');
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});
