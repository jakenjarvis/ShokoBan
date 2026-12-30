/**
 * U-20 UiCommandBar 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U20-C01, UXL1-04 (REQ-181, REQ-186)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WORKSPACE_LAYER_Z_INDEX } from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UiCommandBar } from '../UiCommandBar';

describe('U-20 UiCommandBar (REQ-181, REQ-186)', () => {
  it('[Confirmation / UXL1-04] U20-C01: role="toolbar"・canvasMiddleHud(20)・3 スロットをスリム 1 行で描画する', () => {
    const html = renderToStaticMarkup(
      <UiCommandBar
        ariaLabel="関係マップコマンドバー"
        leadingSlot={<span>関係マップ</span>}
        centerSlot={<span>10件表示</span>}
        trailingSlot={<span>絞り込み</span>}
        sticky={true}
        testId="cmd-bar"
      />,
    );

    expect(html).toContain('role="toolbar"');
    expect(html).toContain('aria-label="関係マップコマンドバー"');
    expect(html).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud}`);
    expect(html).toContain('関係マップ');
    expect(html).toContain('10件表示');
    expect(html).toContain('絞り込み');
    expect(html).not.toContain('rounded-full');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiCommandBar.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});
