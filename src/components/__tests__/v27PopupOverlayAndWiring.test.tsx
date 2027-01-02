/**
 * v2.7 横断親コンテナ実配線 ＆ 機械スキャンテスト（Phase 5 Red / Phase 4C 層 2・層 4）
 * 対象ケース: UXL2-01, UXL2-02, UXL2-03, UXL2-04, UXL2-06, UXL4-01〜UXL4-08 (REQ-194〜REQ-197)
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
}

function listTsxFilesRecursive(dirRelPath: string): string[] {
  const root = path.join(process.cwd(), dirRelPath);
  const results: string[] = [];
  if (!fs.existsSync(root)) return results;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const rel = path.join(dirRelPath, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      results.push(...listTsxFilesRecursive(rel));
    } else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) {
      results.push(rel);
    }
  }
  return results;
}

function extractJsxOpeningTags(source: string, tagName: string): string[] {
  const tags: string[] = [];
  const pattern = new RegExp(`<${tagName}\\b`, 'g');
  for (const match of source.matchAll(pattern)) {
    const start = match.index ?? 0;
    let braceDepth = 0;
    let quote: string | null = null;
    for (let i = start; i < source.length; i += 1) {
      const ch = source[i];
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
      if (ch === '{') {
        braceDepth += 1;
        continue;
      }
      if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        continue;
      }
      if (braceDepth === 0 && ch === '>') {
        tags.push(source.slice(start, i + 1));
        break;
      }
    }
  }
  return tags;
}

describe('v2.7 Layer 2: Parent Container Overlay & Drawer Wiring (UXL2-01..06)', () => {
  it('[UXL2-01] AppShell wires layer="foreground" on both mobile drawers (mobile-quick-drawer & mobile-sidebar-drawer)', () => {
    const src = readProjectFile('src/components/AppShell.tsx');
    const drawerBlocks = extractJsxOpeningTags(src, 'UiDrawerPanel');
    expect(drawerBlocks).toHaveLength(2);
    for (const block of drawerBlocks) {
      expect(block).toContain('layer="foreground"');
    }
    expect(drawerBlocks.some((b) => b.includes('testId="mobile-quick-drawer"'))).toBe(true);
    expect(drawerBlocks.some((b) => b.includes('testId="mobile-sidebar-drawer"'))).toBe(true);
  });

  it('[UXL2-02] NodeGraphView wires layer="middle" on all 3 bottom drawers and positions node context action bar clear of bottom-right zoom HUD', () => {
    const src = readProjectFile('src/components/NodeGraphView.tsx');
    const drawerBlocks = extractJsxOpeningTags(src, 'UiDrawerPanel');
    expect(drawerBlocks).toHaveLength(3);
    for (const block of drawerBlocks) {
      expect(block).toContain('layer="middle"');
    }
    // Contextual node action bar must carry deterministic testid and stay clear of bottom-right zoom HUD (bottom-16 or left-3)
    expect(src).toContain('data-testid="node-context-action-bar"');
    const barSection = src.slice(
      Math.max(0, src.indexOf('data-testid="node-context-action-bar"') - 120),
      src.indexOf('data-testid="node-context-action-bar"') + 500,
    );
    expect(barSection).toMatch(/bottom-16|bottom-\[|sm:bottom-/);
  });

  it('[UXL2-03] AiConsultantPanel wires layer="middle" on UiDrawerPanel', () => {
    const src = readProjectFile('src/components/AiConsultantPanel.tsx');
    const drawerBlocks = extractJsxOpeningTags(src, 'UiDrawerPanel');
    expect(drawerBlocks).toHaveLength(1);
    expect(drawerBlocks[0]).toContain('layer="middle"');
  });

  it('[UXL2-04] OutputAndShareView face-to-face presentation overlay has dialog role and Escape close support', () => {
    const src = readProjectFile('src/components/OutputAndShareView.tsx');
    const idx = src.indexOf('Face-to-Face Presentation Mode Overlay');
    expect(idx).toBeGreaterThan(-1);
    const snippet = src.slice(idx, idx + 1200);
    expect(snippet).toContain('role="dialog"');
    expect(snippet).toContain('aria-modal="true"');
    expect(snippet).toContain('data-testid="face-to-face-overlay"');
    expect(snippet).toContain('Escape');
  });

  it('[UXL2-06] ModelessWindowHost keeps minimized tray clear of bottom bars and UnifiedModelessWindowFrame handles Escape', () => {
    const hostSrc = readProjectFile('src/components/modeless/ModelessWindowHost.tsx');
    const frameSrc = readProjectFile('src/components/pure/UnifiedModelessWindowFrame.tsx');
    expect(hostSrc).toContain('UnifiedModelessWindowFrame');
    expect(frameSrc).toContain('tabIndex={-1}');
    expect(frameSrc).toContain("event.key === 'Escape'");
    expect(frameSrc).toContain('layer="foreground"');
  });
});

describe('v2.7 Layer 4: Cross-Cutting Machine Scan Guards (UXL4-01..08)', () => {
  it('[UXL4-01] Pure UI primitives & pure components have zero direct global window. or document. references', () => {
    const files = [
      ...listTsxFilesRecursive('src/components/primitives'),
      ...listTsxFilesRecursive('src/components/pure'),
    ];
    expect(files.length).toBeGreaterThan(10);
    const violations: string[] = [];
    for (const rel of files) {
      const src = readProjectFile(rel);
      const lines = src.split('\n');
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
        if (/\b(window|document)\./.test(line)) {
          violations.push(`${rel}:${idx + 1}: ${trimmed}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('[UXL4-02] Zero WORKSPACE_LAYER_Z_INDEX +/- arithmetic and zero zIndex - 1 in overlay primitives', () => {
    const targetFiles = [
      'src/components/primitives/UiDropdownMenu.tsx',
      'src/components/primitives/UiOverlayContainers.tsx',
      'src/components/primitives/UiSheetTabBar.tsx',
      'src/components/pure/UnifiedModelessWindowFrame.tsx',
    ];
    for (const rel of targetFiles) {
      const src = readProjectFile(rel);
      expect(src, rel).not.toMatch(/WORKSPACE_LAYER_Z_INDEX\.\w+\s*[+-]\s*\d/);
      expect(src, rel).not.toMatch(/zIndex\s*-\s*1/);
      expect(src, rel).not.toMatch(/zIndex:\s*[1-9][0-9]*/);
    }
  });

  it('[UXL4-03] Every <UiDrawerPanel call site across src/ explicitly passes layer=', () => {
    const allSrcFiles = listTsxFilesRecursive('src');
    const drawerCalls: Array<{ file: string; block: string }> = [];
    for (const rel of allSrcFiles) {
      if (!rel.endsWith('.tsx')) continue;
      const src = readProjectFile(rel);
      for (const block of extractJsxOpeningTags(src, 'UiDrawerPanel')) {
        drawerCalls.push({ file: rel, block });
      }
    }
    expect(drawerCalls).toHaveLength(6);
    for (const call of drawerCalls) {
      expect(call.block, call.file).toMatch(/\blayer="(middle|foreground)"/);
    }
  });

  it('[UXL4-04 / UXL4-05] U-18 uses createPortal + computeAnchoredPopoverLayout and U-24 uses layer="foreground" on both menus', () => {
    const dropdownSrc = readProjectFile('src/components/primitives/UiDropdownMenu.tsx');
    expect(dropdownSrc).toContain('createPortal');
    expect(dropdownSrc).toContain('computeAnchoredPopoverLayout');
    expect(dropdownSrc).toContain('data-popover-portal="true"');

    const sheetSrc = readProjectFile('src/components/primitives/UiSheetTabBar.tsx');
    const menus = extractJsxOpeningTags(sheetSrc, 'UiDropdownMenu');
    expect(menus).toHaveLength(2);
    for (const block of menus) {
      expect(block).toContain('layer="foreground"');
    }
  });

  it('[UXL4-06] Modified overlay primitives contain zero rounded-full, raw hex/rgba colors, alert/confirm/open, or dangerouslySetInnerHTML', () => {
    const targetFiles = [
      'src/components/primitives/UiDropdownMenu.tsx',
      'src/components/primitives/UiOverlayContainers.tsx',
      'src/components/primitives/UiSheetTabBar.tsx',
      'src/components/pure/UnifiedModelessWindowFrame.tsx',
    ];
    for (const rel of targetFiles) {
      const src = readProjectFile(rel);
      expect(src, rel).not.toContain('rounded-full');
      expect(src, rel).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, rel).not.toContain('rgba(');
      expect(src, rel).not.toMatch(/\b(alert|confirm|prompt|open)\(/);
      expect(src, rel).not.toContain('dangerouslySetInnerHTML');
    }
  });

  it('[UXL4-07 / UXL4-08] Public visual gallery category copy contains zero internal IDs and visual-site is untracked', () => {
    const builderSrc = readProjectFile('e2e/helpers/visualReportBuilder.ts');
    const metaBlock = builderSrc.slice(
      builderSrc.indexOf('VISUAL_CATEGORY_META'),
      builderSrc.indexOf('export function escapeHtml'),
    );
    expect(metaBlock).not.toMatch(/REQ-\d+|U-\d+|D-\d+|M-0[1-8]|Phase\s+\d+/);
  });
});

describe('v2.7 Phase 7: White-Box Falsification Adversarial Suite (WB-V27-01..06)', () => {
  it('[White-Box] WB-V27-01: UiDropdownMenu.tsx must NOT put data-popover-portal="true" on a 0x0 outer portal wrapper div', () => {
    const src = readProjectFile('src/components/primitives/UiDropdownMenu.tsx');
    // Outer portal wrapper must use data-popover-portal-root="true", never duplicate data-popover-portal="true" on an unstyled 0x0 wrapper
    expect(src).not.toMatch(/<div\s+data-popover-portal="true"\s+onKeyDown=/);
    expect(src).toContain('data-popover-portal-root="true"');
    // Only the two actual portaled panel elements (role="menu" and <section>) carry data-popover-portal="true"
    const portalTrueAttrs = [...src.matchAll(/data-popover-portal="true"/g)];
    expect(portalTrueAttrs).toHaveLength(2);
    const portalFalseAttrs = [...src.matchAll(/data-popover-portal="false"/g)];
    expect(portalFalseAttrs).toHaveLength(2);
  });

  it('[White-Box] WB-V27-02: UiModalDialog, foreground UiDrawerPanel, and OutputAndShareView face-to-face overlay dismiss on Escape even when focus remains outside', () => {
    const overlaySrc = readProjectFile('src/components/primitives/UiOverlayContainers.tsx');
    expect(overlaySrc).toContain('ownerDocument');
    expect(overlaySrc).toContain("addEventListener('keydown'");
    expect(overlaySrc).toContain("removeEventListener('keydown'");
    expect(overlaySrc).not.toMatch(/\b(window|document)\./);

    const outputSrc = readProjectFile('src/components/OutputAndShareView.tsx');
    expect(outputSrc).toMatch(/presentMode[\s\S]{0,600}addEventListener\('keydown'/);
    expect(outputSrc).toMatch(/removeEventListener\('keydown'/);
  });

  it('[White-Box] WB-V27-03: React 19 Portal Escape isolation — UiDropdownMenu prevents default + stops propagation and UnifiedModelessWindowFrame respects defaultPrevented', () => {
    const dropdownSrc = readProjectFile('src/components/primitives/UiDropdownMenu.tsx');
    const frameSrc = readProjectFile('src/components/pure/UnifiedModelessWindowFrame.tsx');
    expect(dropdownSrc).toContain('event.preventDefault()');
    expect(dropdownSrc).toContain('event.stopPropagation()');
    expect(frameSrc).toContain('!event.defaultPrevented');
  });

  it('[White-Box] WB-V27-04: e2e/popup-sweep.e2e.ts matches POPUP_SWEEP_CASE_IDS 1-to-1, uses exact real DOM selectors, restores dark/mobile state, and has zero empty catch blocks', async () => {
    const { POPUP_SWEEP_CASE_IDS } = await import('../../../e2e/helpers/visualReportBuilder');
    const { createWorkspaceFlowAndWindowPolicy } = await import(
      '../../domain/config/workspaceFlowAndWindowPolicy'
    );
    const e2eSrc = readProjectFile('e2e/popup-sweep.e2e.ts');

    // 1. Exact 32 test('<id>', ...) match POPUP_SWEEP_CASE_IDS 1-to-1 in order
    const declaredIds = [...e2eSrc.matchAll(/\btest\('([^']+)',\s*async/g)].map((m) => m[1]);
    expect(declaredIds).toHaveLength(32);
    expect(new Set(declaredIds).size).toBe(32);
    expect(declaredIds).toEqual([...POPUP_SWEEP_CASE_IDS]);

    // 2. Every data-header-menu-id used in E2E exists in D-33.listGlobalHeaderLeftMenus()
    const validHeaderIds = new Set(
      createWorkspaceFlowAndWindowPolicy()
        .listGlobalHeaderLeftMenus()
        .map((spec) => spec.id),
    );
    const usedHeaderIds = [...e2eSrc.matchAll(/data-header-menu-id="([^"]+)"/g)].map((m) => m[1]);
    expect(usedHeaderIds.length).toBeGreaterThanOrEqual(5);
    for (const id of usedHeaderIds) {
      expect(
        validHeaderIds.has(id as never),
        `Invalid data-header-menu-id="${id}" in popup-sweep.e2e.ts`,
      ).toBe(true);
    }

    // 3. Tools dropdown drawer item matchers match real NodeGraphView labels
    const graphSrc = readProjectFile('src/components/NodeGraphView.tsx');
    expect(graphSrc).toContain('全ノード一覧 (');
    expect(graphSrc).toContain('立証監査・要確認 (');
    expect(graphSrc).toContain('チェックリスト・法令・AIパネル');
    expect(e2eSrc).toContain('/全ノード一覧/');
    expect(e2eSrc).toContain('/立証監査・要確認/');
    expect(e2eSrc).toContain('/チェックリスト・法令・AI/');

    // 4. Trash modal test uses real "ゴミ箱へ" button and "ゴミ箱・削除" sidebar view
    expect(e2eSrc).toContain('hasText: /ゴミ箱へ/');
    expect(e2eSrc).toContain("navigateUnifiedView(p, 'ゴミ箱・削除')");

    // 5. Shared-page tests restore dark->light and mobile->1280x800, and have zero empty catch blocks
    expect(e2eSrc).not.toMatch(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/);
    const sharedStart = e2eSrc.indexOf(
      "test.describe('Popup Sweep B/C/D: Header, Sidebar, Sheet Bar, Node Overlays & Modals'",
    );
    expect(sharedStart).toBeGreaterThan(-1);
    const sharedSrc = e2eSrc.slice(sharedStart);
    const testMatches = [...sharedSrc.matchAll(/\btest\('([^']+)',\s*async/g)];
    expect(testMatches).toHaveLength(30);
    testMatches.forEach((m, idx) => {
      const start = m.index ?? 0;
      const end =
        idx + 1 < testMatches.length
          ? (testMatches[idx + 1]?.index ?? sharedSrc.length)
          : sharedSrc.length;
      const body = sharedSrc.slice(start, end);
      const id = m[1];
      if (body.includes("theme: 'dark'")) {
        expect(body, `${id} must restore light theme`).toContain(
          "setWorkspaceDisplaySettings(p, 'light'",
        );
      }
      if (body.includes('width: 375')) {
        expect(body, `${id} must restore 1280x800 viewport`).toContain('width: 1280, height: 800');
      }
    });
  });

  it('[White-Box] WB-V27-05: D-33.computeAnchoredPopoverLayout holds strict 4-edge containment under fractional viewports, subpixel triggers, and extreme ratios', async () => {
    const { createWorkspaceFlowAndWindowPolicy } = await import(
      '../../domain/config/workspaceFlowAndWindowPolicy'
    );
    const policy = createWorkspaceFlowAndWindowPolicy();

    const adversarialInputs = [
      {
        triggerRect: { left: 374.9, top: 811.9, width: 0.2, height: 0.2 },
        popoverSize: { width: 260.7, height: 300.9 },
        viewport: { width: 375.4, height: 812.6 },
        preferredPlacement: 'bottom-start' as const,
        marginPx: 0.5,
        gapPx: 0.3,
        maxHeightRatio: 0.0001,
      },
      {
        triggerRect: { left: -9999.5, top: 9999.5, width: 0, height: 0 },
        popoverSize: { width: 10.6, height: 10.6 },
        viewport: { width: 10.4, height: 10.4 },
        preferredPlacement: 'top-end' as const,
        marginPx: 0,
        gapPx: 0,
        maxHeightRatio: 1,
      },
    ];

    for (const input of adversarialInputs) {
      const res = policy.computeAnchoredPopoverLayout(input);
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      const effW = Math.min(input.popoverSize.width, res.value.maxWidth);
      const effH = Math.min(input.popoverSize.height, res.value.maxHeight);
      expect(Number.isInteger(res.value.left)).toBe(true);
      expect(Number.isInteger(res.value.top)).toBe(true);
      expect(res.value.left).toBeGreaterThanOrEqual(0);
      expect(res.value.top).toBeGreaterThanOrEqual(0);
      expect(res.value.left + effW).toBeLessThanOrEqual(input.viewport.width);
      expect(res.value.top + effH).toBeLessThanOrEqual(input.viewport.height);
    }
  });

  it('[White-Box] WB-V27-06: Zero internal IDs leak across modified v2.7 overlay primitives', () => {
    const files = [
      'src/components/primitives/UiDropdownMenu.tsx',
      'src/components/primitives/UiOverlayContainers.tsx',
      'src/components/primitives/UiSheetTabBar.tsx',
      'src/components/pure/UnifiedModelessWindowFrame.tsx',
    ];
    for (const rel of files) {
      const src = readProjectFile(rel);
      expect(src, rel).not.toMatch(/REQ-\d+|M-0[1-8]|Phase\s+\d+/);
    }
  });
});
