/**
 * U-11 UnifiedModelessWindowFrame 純粋 UI 部品単体テスト（Phase 5 Red / v2.5 Rev.4）
 * 対象ケース: U11-C01, U11-F01, U11-C02, U11-F02, UXL1-17（REQ-147, REQ-154, REQ-155, REQ-156, REQ-181, REQ-182, REQ-187）
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  MODELESS_PLACEMENT_CATALOG,
  WORKSPACE_LAYER_Z_INDEX,
} from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { UnifiedModelessWindowFrame } from '../UnifiedModelessWindowFrame';

describe('U-11 UnifiedModelessWindowFrame (REQ-147, REQ-154, REQ-156, REQ-181, REQ-182, REQ-187)', () => {
  it('[Confirmation / UXL1-17] U11-C01 (v2.5 Rev.4): canvas配置時は position:absolute と中間レイヤー z=25・UiDropdownMenu/UiIconButton 基礎部品・44px操作ボタン・長文タイトル省略を描画し生タグ0件', () => {
    const longTitle =
      '非常に長いモーダレス窓タイトル文字列が連続してもヘッダー右側の操作ボタン群を押し出さず安全に省略表示される検証タイトル';
    const html = renderToStaticMarkup(
      <UnifiedModelessWindowFrame
        instance={{
          id: 'win-1',
          dedupeKey: 'node-detail:N-1',
          kind: 'node-detail',
          title: longTitle,
          originNodeId: 'N-1',
          originRefId: 'CLM-001',
          originSheetId: 'sheet-default-relation',
          bounds: { x: 100, y: 120, width: 360, height: 400 },
          placement: 'canvas',
          zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel,
          minimized: false,
          maximized: false,
        }}
        maximizedBounds={{ x: 256, y: 52, width: 900, height: 700 }}
        effectiveZIndex={WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel}
        placementOptions={MODELESS_PLACEMENT_CATALOG}
        canPlaceOnCanvas={true}
        canvasScale={1}
        subtitle="CLM-001"
        onFocus={vi.fn()}
        onMove={vi.fn()}
        onResize={vi.fn()}
        onChangePlacement={vi.fn()}
        onResizeDock={vi.fn()}
        onToggleMinimize={vi.fn()}
        onToggleMaximize={vi.fn()}
        onClose={vi.fn()}
      >
        <div>窓コンテンツ</div>
      </UnifiedModelessWindowFrame>,
    );

    expect(html).toContain('position:absolute');
    expect(html).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel}`);
    expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel).toBe(25);
    expect(html).toContain(longTitle);
    expect(html).toContain(`title="${longTitle}"`);
    expect(html).toContain('truncate');
    expect(html).toContain('窓コンテンツ');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('min-w-[44px]');
    expect(html).not.toContain('rounded-full');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/UnifiedModelessWindowFrame.tsx'),
      'utf8',
    );
    expect(src).toContain('UiIconButton');
    expect(src).toContain('UiDropdownMenu');
    expect(src).not.toMatch(/<button\b|<select\b/);
  });

  it('U11-F01: 非キャンバス画面での maximized/dock 配置・最小化時は適切にスタイル適用する', () => {
    const html = renderToStaticMarkup(
      <UnifiedModelessWindowFrame
        instance={{
          id: 'win-2',
          dedupeKey: 'edge-editor:E-1',
          kind: 'edge-editor',
          title: '関係線編集',
          originNodeId: null,
          originRefId: null,
          originSheetId: null,
          bounds: { x: 40, y: 80, width: 420, height: 480 },
          placement: 'viewport',
          zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel,
          minimized: false,
          maximized: true,
        }}
        maximizedBounds={{ x: 256, y: 52, width: 800, height: 650 }}
        effectiveZIndex={WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel}
        placementOptions={MODELESS_PLACEMENT_CATALOG}
        canPlaceOnCanvas={false}
        onFocus={vi.fn()}
        onMove={vi.fn()}
        onResize={vi.fn()}
        onChangePlacement={vi.fn()}
        onToggleMinimize={vi.fn()}
        onToggleMaximize={vi.fn()}
        onClose={vi.fn()}
      >
        <div>最大化コンテンツ</div>
      </UnifiedModelessWindowFrame>,
    );

    expect(html).toContain('position:fixed');
    expect(html).toContain('width:800px');
    expect(html).toContain('height:650px');
    expect(html).not.toContain('rounded-full');
  });

  it('U11-C02 / U11-F02: 全 placement・最大化・最小化状態で常時 data-modeless-window="true" と overscroll-contain を保持する', () => {
    for (const placement of [
      'canvas',
      'viewport',
      'dock-left',
      'dock-right',
      'dock-bottom',
    ] as const) {
      for (const maximized of [false, true]) {
        const html = renderToStaticMarkup(
          <UnifiedModelessWindowFrame
            instance={{
              id: `win-${placement}-${maximized}`,
              dedupeKey: `k-${placement}-${maximized}`,
              kind: 'node-detail',
              title: 'テスト窓',
              originNodeId: null,
              originRefId: null,
              originSheetId: placement === 'canvas' ? 'sheet-default-relation' : null,
              bounds: { x: 20, y: 20, width: 380, height: 420 },
              placement,
              dockSizePx: 360,
              zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel,
              minimized: false,
              maximized,
            }}
            maximizedBounds={{ x: 0, y: 52, width: 900, height: 700 }}
            effectiveZIndex={WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel}
            placementOptions={MODELESS_PLACEMENT_CATALOG}
            canPlaceOnCanvas={true}
            onFocus={vi.fn()}
            onMove={vi.fn()}
            onResize={vi.fn()}
            onChangePlacement={vi.fn()}
            onResizeDock={vi.fn()}
            onToggleMinimize={vi.fn()}
            onToggleMaximize={vi.fn()}
            onClose={vi.fn()}
          >
            <div>スクロール本文</div>
          </UnifiedModelessWindowFrame>,
        );

        expect(html).toContain('data-modeless-window="true"');
        expect(html).toContain('overflow-y-auto');
        expect(html).toContain('overscroll-contain');
        expect(html).toContain('min-h-0');
      }
    }
  });
});

describe('U-11 Rev.5 (v2.7) — Focusable Escape Close & Foreground Placement Menu (REQ-195)', () => {
  it('[Confirmation / UXL1-05] U11-V27-C01..C03 / U11-V27-F01..F03: root section carries tabIndex=-1 and Escape handler, placement dropdown uses layer="foreground", and source maintains strict purity', () => {
    const html = renderToStaticMarkup(
      <UnifiedModelessWindowFrame
        instance={{
          id: 'win-esc-1',
          dedupeKey: 'node-detail:N-esc',
          kind: 'node-detail',
          title: 'Esc閉鎖検証窓',
          originNodeId: 'N-esc',
          originRefId: null,
          originSheetId: 'sheet-default-relation',
          bounds: { x: 100, y: 120, width: 360, height: 400 },
          placement: 'viewport',
          zIndex: WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel,
          minimized: false,
          maximized: false,
        }}
        maximizedBounds={{ x: 0, y: 52, width: 900, height: 700 }}
        effectiveZIndex={WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel}
        placementOptions={MODELESS_PLACEMENT_CATALOG}
        canPlaceOnCanvas={false}
        onFocus={vi.fn()}
        onMove={vi.fn()}
        onResize={vi.fn()}
        onChangePlacement={vi.fn()}
        onToggleMinimize={vi.fn()}
        onToggleMaximize={vi.fn()}
        onClose={vi.fn()}
      >
        <div>本文</div>
      </UnifiedModelessWindowFrame>,
    );

    expect(html).toContain('data-modeless-window="true"');
    expect(html).toContain('tabindex="-1"');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/UnifiedModelessWindowFrame.tsx'),
      'utf8',
    );
    expect(src).toContain('tabIndex={-1}');
    expect(src).toContain("event.key === 'Escape'");
    expect(src).toContain('onClose(instance.id)');
    const dropdownStart = src.indexOf('<UiDropdownMenu');
    expect(dropdownStart).toBeGreaterThan(-1);
    let braceDepth = 0;
    let quote: string | null = null;
    let dropdownBlock = '';
    for (let i = dropdownStart; i < src.length; i += 1) {
      const ch = src[i];
      if (quote) {
        if (ch === '\\') {
          i += 1;
          continue;
        }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        continue;
      }
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
      else if (braceDepth === 0 && ch === '>') {
        dropdownBlock = src.slice(dropdownStart, i + 1);
        break;
      }
    }
    expect(dropdownBlock).toContain('layer="foreground"');
    expect(dropdownBlock).not.toContain('layer="middle"');
    expect(src).toContain("option.value === 'canvas' && !canPlaceOnCanvas");
    expect(src).not.toMatch(/<button\b|<select\b/);
    expect(src).not.toMatch(/\b(window|document)\./);
    expect(src).not.toMatch(/WORKSPACE_LAYER_Z_INDEX\.\w+\s*[+-]/);
  });
});
