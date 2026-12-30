/**
 * U-24 UiSheetTabBar 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U24-C01〜C04, U24-F01〜F04, UXL1-08 (REQ-181, REQ-183, REQ-184)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WORKSPACE_LAYER_Z_INDEX } from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import {
  type OpenPageTab,
  WORKSPACE_SHEET_KIND_CATALOG,
  type WorkspaceSheet,
} from '../../../domain/graph/workspaceSheetEngine.contract';
import { resolveSheetTabDropDecision, UiSheetTabBar } from '../UiSheetTabBar';

const SHEETS: readonly WorkspaceSheet[] = [
  {
    id: 'sheet-default-relation',
    sheetKind: 'relation-map',
    title: '山田太郎との契約関係マップ',
    order: 0,
    createdAtIso: '2026-12-29T00:00:00.000Z',
    updatedAtIso: '2026-12-29T00:00:00.000Z',
    viewConfig: {},
  },
  {
    id: 'sheet-tl-1',
    sheetKind: 'timeline-swimlane',
    title: 'スイムレーン年表',
    order: 1,
    createdAtIso: '2026-12-29T00:00:00.000Z',
    updatedAtIso: '2026-12-29T00:00:00.000Z',
    viewConfig: {},
  },
];

const PAGE_TABS: readonly OpenPageTab[] = [
  { viewId: 'evidence', title: '証跡・文書・チャット', openedAtIso: '2026-12-29T00:00:00.000Z' },
  { viewId: 'payments', title: '金銭・損害精算', openedAtIso: '2026-12-29T00:00:00.000Z' },
];

describe('U-24 UiSheetTabBar (REQ-181, REQ-183, REQ-184)', () => {
  it('[Confirmation / UXL1-08] U24-C01 / U24-C04: 左永続シート（ソリッド＋上辺色）と右一時専門ページタブ（縦区切り＋破線＋×閉鎖）を明確差別化描画する', () => {
    const html = renderToStaticMarkup(
      <UiSheetTabBar
        sheets={SHEETS}
        activeSheetId="sheet-default-relation"
        openPageTabs={PAGE_TABS}
        activePageViewId={null}
        sheetKindCatalog={WORKSPACE_SHEET_KIND_CATALOG}
        formatSheetTitle={(t) => t}
        onSelectSheet={vi.fn()}
        onAddSheet={vi.fn()}
        onRenameSheet={vi.fn()}
        onDuplicateSheet={vi.fn()}
        onDeleteSheet={vi.fn()}
        onReorderSheets={vi.fn()}
        onSelectPageTab={vi.fn()}
        onClosePageTab={vi.fn()}
        onReorderPageTabs={vi.fn()}
        testId="sheet-tab-bar"
      />,
    );

    expect(html).toContain(`z-index:${WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud}`);
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('data-sheet-zone="persistent"');
    expect(html).toContain('data-sheet-zone-divider="true"');
    expect(html).toContain('data-sheet-zone="page-tabs"');
    expect(html).toContain('border-dashed');
    expect(html).toContain('data-close-page-tab="evidence"');
    expect(html).toContain('data-close-page-tab="payments"');
    expect(html).toContain('スイムレーン年表');
    expect(html).not.toContain('rounded-full');

    // openPageTabs 空時は縦区切り線・右ゾーンを非表示にする
    const noPageTabsHtml = renderToStaticMarkup(
      <UiSheetTabBar
        sheets={SHEETS}
        activeSheetId="sheet-default-relation"
        openPageTabs={[]}
        activePageViewId={null}
        sheetKindCatalog={WORKSPACE_SHEET_KIND_CATALOG}
        formatSheetTitle={(t) => t}
        onSelectSheet={vi.fn()}
        onAddSheet={vi.fn()}
        onRenameSheet={vi.fn()}
        onDuplicateSheet={vi.fn()}
        onDeleteSheet={vi.fn()}
        onReorderSheets={vi.fn()}
        onSelectPageTab={vi.fn()}
        onClosePageTab={vi.fn()}
        onReorderPageTabs={vi.fn()}
      />,
    );
    expect(noPageTabsHtml).not.toContain('data-sheet-zone-divider="true"');
    expect(noPageTabsHtml).not.toContain('data-sheet-zone="page-tabs"');
  });

  it('[Confirmation / Falsification #5] U24-C02 / U24-C03 / U24-F03: 同一ゾーン D&D 並び替えを許可し、異ゾーン跨ぎ D&D を遮断する', () => {
    expect(
      resolveSheetTabDropDecision({
        sourceZone: 'persistent',
        sourceIndex: 0,
        targetZone: 'persistent',
        targetIndex: 1,
      }),
    ).toEqual({ kind: 'reorder-sheets', fromIndex: 0, toIndex: 1 });

    expect(
      resolveSheetTabDropDecision({
        sourceZone: 'page-tabs',
        sourceIndex: 1,
        targetZone: 'page-tabs',
        targetIndex: 0,
      }),
    ).toEqual({ kind: 'reorder-page-tabs', fromIndex: 1, toIndex: 0 });

    // Cross-zone drops MUST be rejected!
    expect(
      resolveSheetTabDropDecision({
        sourceZone: 'persistent',
        sourceIndex: 0,
        targetZone: 'page-tabs',
        targetIndex: 0,
      }),
    ).toBeNull();
    expect(
      resolveSheetTabDropDecision({
        sourceZone: 'page-tabs',
        sourceIndex: 0,
        targetZone: 'persistent',
        targetIndex: 0,
      }),
    ).toBeNull();
    // Same index -> no-op
    expect(
      resolveSheetTabDropDecision({
        sourceZone: 'persistent',
        sourceIndex: 1,
        targetZone: 'persistent',
        targetIndex: 1,
      }),
    ).toBeNull();
  });

  it('[Falsification #1/#4/#9/#11] U24-F01 / U24-F02 / U24-F04: ライブ仮名 formatSheetTitle 強制（実名漏洩 0）・XSS 安全・最後 1 枚削除保護・純粋性', () => {
    const html = renderToStaticMarkup(
      <UiSheetTabBar
        sheets={[SHEETS[0]!]}
        activeSheetId="sheet-default-relation"
        openPageTabs={[]}
        activePageViewId={null}
        sheetKindCatalog={WORKSPACE_SHEET_KIND_CATALOG}
        formatSheetTitle={(raw) => raw.replace(/山田太郎/g, '仮名A')}
        onSelectSheet={vi.fn()}
        onAddSheet={vi.fn()}
        onRenameSheet={vi.fn()}
        onDuplicateSheet={vi.fn()}
        onDeleteSheet={vi.fn()}
        onReorderSheets={vi.fn()}
        onSelectPageTab={vi.fn()}
        onClosePageTab={vi.fn()}
        onReorderPageTabs={vi.fn()}
      />,
    );
    expect(html).toContain('仮名Aとの契約関係マップ');
    expect(html).not.toContain('山田太郎');
    expect(html).toContain('data-last-sheet-protected="true"');

    const xssHtml = renderToStaticMarkup(
      <UiSheetTabBar
        sheets={[
          {
            ...SHEETS[0]!,
            title: '<img src=x onerror=alert(1)>',
          },
        ]}
        activeSheetId="sheet-default-relation"
        openPageTabs={[]}
        activePageViewId={null}
        sheetKindCatalog={WORKSPACE_SHEET_KIND_CATALOG}
        formatSheetTitle={(t) => t}
        onSelectSheet={vi.fn()}
        onAddSheet={vi.fn()}
        onRenameSheet={vi.fn()}
        onDuplicateSheet={vi.fn()}
        onDeleteSheet={vi.fn()}
        onReorderSheets={vi.fn()}
        onSelectPageTab={vi.fn()}
        onClosePageTab={vi.fn()}
        onReorderPageTabs={vi.fn()}
      />,
    );
    expect(xssHtml).not.toContain('<img src=x onerror=alert(1)>');
    expect(xssHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiSheetTabBar.tsx'),
      'utf8',
    );
    expect(src).toContain('sheets.length <= 1');
    expect(src).toContain('Escape');
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});
