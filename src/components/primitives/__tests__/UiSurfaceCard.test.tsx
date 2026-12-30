/**
 * U-26 UiSurfaceCard & UiListRow 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U26-C01, U26-C02, UXL1-10 (REQ-181, REQ-187)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UiListRow, UiSurfaceCard } from '../UiSurfaceCard';

describe('U-26 UiSurfaceCard & UiListRow (REQ-181, REQ-187)', () => {
  it('[Confirmation / UXL1-10] U26-C01: UiSurfaceCard は overflow-hidden min-w-0 を強制し、ゼロピル・border-l-4 ゼロ・選択/強調/減光状態を描画する', () => {
    const longUrl = 'https://example.invalid/' + 'verylongpathsegment'.repeat(6);
    const html = renderToStaticMarkup(
      <UiSurfaceCard
        padding="md"
        selected={true}
        highlighted={false}
        dimmed={false}
        interactive={true}
        onClick={vi.fn()}
        onDoubleClick={vi.fn()}
        testId="card-1"
      >
        <div className="[overflow-wrap:anywhere]">{longUrl}</div>
      </UiSurfaceCard>,
    );
    expect(html).toContain('overflow-hidden');
    expect(html).toContain('min-w-0');
    expect(html).toContain(longUrl);
    expect(html).not.toContain('rounded-full');
    expect(html).not.toContain('border-l-4');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba\(/);
  });

  it('[Confirmation / UXL1-10] U26-C02: UiListRow は 3 スロット構造で本文へ min-w-0 flex-1 overflow-hidden を強制し右端アクションを保護する', () => {
    const html = renderToStaticMarkup(
      <UiListRow
        leadingSlot={<span>種別</span>}
        contentSlot={<span>{'あ'.repeat(80)}</span>}
        trailingSlot={<span>編集</span>}
        selected={true}
        interactive={true}
        onClick={vi.fn()}
        testId="row-1"
      />,
    );
    expect(html).toContain('min-w-0');
    expect(html).toContain('flex-1');
    expect(html).toContain('overflow-hidden');
    expect(html).toContain('shrink-0');
    expect(html).toContain('編集');
    expect(html).not.toContain('rounded-full');
    expect(html).not.toContain('border-l-4');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiSurfaceCard.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});
