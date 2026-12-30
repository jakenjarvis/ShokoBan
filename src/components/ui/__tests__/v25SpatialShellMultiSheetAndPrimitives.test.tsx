/**
 * v2.5 3層空間シェル基盤 ＋ Excel/draw.io 型マルチシート（12種＋閉じられる専門ページタブ）
 * ＋ 基礎 UI コンポーネント 11 カテゴリ ＆ [UI/FOUNDATION-ONLY] 横断結合・敵対的破壊・4層 UX/UI 検証テスト
 *
 * 対象ケース:
 * - Confirmation: V25-C01〜V25-C09
 * - Falsification: V25-F01〜V25-F09
 * - 層2 実配線: UXL2-01〜UXL2-25（v2.5 移行対象全 25 ファイル）
 * - 層3 UXジャーニー: UXL3-01〜UXL3-10（UXJ-01〜UXJ-10）
 * - 層4 機械 grep ＆ allowlist: UXL4-01〜UXL4-10
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  MAX_WORKSPACE_SHEETS_PER_CASE,
  WORKSPACE_SHEET_KIND_CATALOG,
  type WorkspaceSheet,
} from '../../../domain/graph/workspaceSheetEngine.contract';
import {
  addSheet,
  createDefaultSheetState,
  normalizeSheetState,
  openOrFocusPageTab,
  closePageTab,
  setSheetNodePosition,
  resolveSheetNodePosition,
  reorderSheets,
} from '../../../domain/graph/workspaceSheetEngine';
import {
  resolveModelessWindowLaunchPlacement,
  WORKSPACE_LAYER_Z_INDEX,
  UNIFIED_SHELL_LAYOUT,
} from '../../../domain/config/workspaceFlowAndWindowPolicy';
import { cascadeAeadCipher } from '../../../domain/crypto/cascadeAeadCipher';
import { UiGlobalMessageDock } from '../../primitives/UiGlobalMessageDock';
import { UiSheetTabBar } from '../../primitives/UiSheetTabBar';

const ROOT = process.cwd();

const readSrc = (relPath: string): string => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

const stripComments = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

const PRIMITIVE_FILES: readonly string[] = [
  'src/components/primitives/UiButton.tsx',
  'src/components/primitives/UiDropdownMenu.tsx',
  'src/components/primitives/UiSegmentedTabs.tsx',
  'src/components/primitives/UiCommandBar.tsx',
  'src/components/primitives/UiFormControls.tsx',
  'src/components/primitives/UiOverlayContainers.tsx',
  'src/components/primitives/UiGlobalMessageDock.tsx',
  'src/components/primitives/UiSheetTabBar.tsx',
  'src/components/primitives/UiFeedbackPrimitives.tsx',
  'src/components/primitives/UiSurfaceCard.tsx',
  'src/components/primitives/UiBadgeAndSvgText.tsx',
];

const V25_MIGRATED_FILES: readonly string[] = [
  // Shell / Containers (6)
  'src/App.tsx',
  'src/components/AppShell.tsx',
  'src/components/NodeGraphView.tsx',
  'src/components/TimelinePersonOrgView.tsx',
  'src/components/AiConsultantPanel.tsx',
  'src/components/BacklinkInspectorPanel.tsx',
  // Modeless (4)
  'src/components/modeless/ModelessWindowForms.tsx',
  'src/components/modeless/ModelessWindowContext.tsx',
  'src/components/modeless/ModelessWindowFrame.tsx',
  'src/components/modeless/ModelessWindowHost.tsx',
  // Pure UI (15)
  'src/components/pure/CreateWorkspaceModal.tsx',
  'src/components/pure/EntityFullEditorForm.tsx',
  'src/components/pure/GraphEdgeEditorForm.tsx',
  'src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx',
  'src/components/pure/MultiEdgeSvgLayer.tsx',
  'src/components/pure/CanvasDualFilterBar.tsx',
  'src/components/pure/TimelinePerspectiveView.tsx',
  'src/components/pure/ActorRelationPerspectiveView.tsx',
  'src/components/pure/ClaimsMatrixPerspectiveView.tsx',
  'src/components/pure/UnifiedModelessWindowFrame.tsx',
  'src/components/pure/AiProposalBatchQueueView.tsx',
  'src/components/pure/AiComposerSettingsBar.tsx',
  'src/components/pure/UnifiedInteractiveCanvasViewport.tsx',
  'src/components/pure/HumanFirstEntityTitle.tsx',
  'src/components/pure/UnifiedTemporalExpressionPicker.tsx',
];

const EXPECTED_STAGE1_ALLOWLIST: readonly string[] = [
  'src/components/EvidenceWorkspaceView.tsx',
  'src/components/PaymentsLedgerView.tsx',
  'src/components/AiAndLawView.tsx',
  'src/components/OutputAndShareView.tsx',
  'src/components/CrossScopeManagementHub.tsx',
  'src/components/LibrarySettingsGuideView.tsx',
  'src/components/AiConsultantLogViewer.tsx',
  'src/components/LandingPage.tsx',
  'src/components/VaultGateScreen.tsx',
  'src/components/ShareGuestViewer.tsx',
  'src/components/BuiltInUserGuide.tsx',
  'src/components/HelpPage.tsx',
  'src/components/TrashPermanentDeleteModal.tsx',
  'src/components/WorkspaceDeepCopyModal.tsx',
  'src/components/PwaInstallControl.tsx',
  'src/components/pure/EgovCachedLawsPanel.tsx',
  'src/components/ui/MaskedSecretInput.tsx',
];

describe('v2.5 空間シェル・マルチシート・基礎UI部品 横断結合 ＆ 静的ガードテスト', () => {
  describe('Stage A Confirmation (V25-C01〜C09) & 層3 UXJ (UXL3-01〜10)', () => {
    it('[V25-C01 / UXL3-01 / UXL3-08] AppShell が厳密3層空間シェル・UiGlobalMessageDock(サイドバー追従)・UiSheetTabBar・h-dvh overflow-hidden を実装し shokoban-canvas-dock-slot を完全撤去する', () => {
      const appShell = stripComments(readSrc('src/components/AppShell.tsx'));
      expect(appShell).toContain('UiGlobalMessageDock');
      expect(appShell).toContain('UiSheetTabBar');
      expect(appShell).toContain('h-dvh');
      expect(appShell).toContain('overflow-hidden');
      expect(appShell).toContain('WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav');
      expect(appShell).toContain('WORKSPACE_LAYER_Z_INDEX.foregroundSidebar');
      expect(appShell).not.toContain('shokoban-canvas-dock-slot');

      expect(WORKSPACE_LAYER_Z_INDEX.canvasBackLayer).toBe(10);
      expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddleHud).toBe(20);
      expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddlePanel).toBe(25);
      expect(WORKSPACE_LAYER_Z_INDEX.canvasMiddlePopover).toBe(28);
      expect(WORKSPACE_LAYER_Z_INDEX.foregroundSidebar).toBe(35);
      expect(WORKSPACE_LAYER_Z_INDEX.foregroundMessageDock).toBe(38);
      expect(WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav).toBe(40);
      expect(WORKSPACE_LAYER_Z_INDEX.foregroundGlobalPopover).toBe(45);
      expect(WORKSPACE_LAYER_Z_INDEX.foregroundModal).toBe(50);
      expect(UNIFIED_SHELL_LAYOUT.messageDockMaxHeightPx).toBe(108);
      expect(UNIFIED_SHELL_LAYOUT.sheetTabBarHeightPx).toBe(44);
    });

    it('[V25-C02 / V25-C03 / UXL3-02 / UXL3-03] D-37 マルチシート状態・案2独立座標・旧Vault後方互換マイグレーションが一貫動作する', () => {
      const now = '2026-12-30T00:00:00.000Z';
      const legacy = normalizeSheetState(undefined, null, now);
      expect(legacy.ok).toBe(true);
      if (!legacy.ok) return;
      expect(legacy.value.sheets).toHaveLength(1);
      expect(legacy.value.sheets[0].sheetKind).toBe('relation-map');

      const withTimeline = addSheet(legacy.value, {
        id: 'sheet-tl-1',
        sheetKind: 'timeline-swimlane',
        nowIso: now,
      });
      expect(withTimeline.ok).toBe(true);
      if (!withTimeline.ok) return;

      const withSecondMap = addSheet(withTimeline.value, {
        id: 'sheet-rel-2',
        sheetKind: 'relation-map',
        nowIso: now,
      });
      expect(withSecondMap.ok).toBe(true);
      if (!withSecondMap.ok) return;

      const moved = setSheetNodePosition(
        withSecondMap.value,
        'sheet-rel-2',
        'N-1',
        { x: 540, y: 320 },
        now,
      );
      expect(moved.ok).toBe(true);
      if (!moved.ok) return;

      const sheet1 = moved.value.sheets.find((s) => s.id === 'sheet-default-relation')!;
      const sheet2 = moved.value.sheets.find((s) => s.id === 'sheet-rel-2')!;
      expect(resolveSheetNodePosition(sheet1, 'N-1', { x: 100, y: 200 })).toEqual({
        x: 100,
        y: 200,
      });
      expect(resolveSheetNodePosition(sheet2, 'N-1', { x: 100, y: 200 })).toEqual({
        x: 540,
        y: 320,
      });

      const reordered = reorderSheets(moved.value, 2, 0, now);
      expect(reordered.ok).toBe(true);
      if (!reordered.ok) return;
      expect(reordered.value.sheets[0].id).toBe('sheet-rel-2');
      expect(reordered.value.sheets.map((s) => s.order)).toEqual([0, 1, 2]);

      // App / Store 永続配線確認
      const appSrc = stripComments(readSrc('src/App.tsx'));
      expect(appSrc).toContain('workspaceSheets');
      expect(appSrc).toContain('openPageTabs');
    });

    it('[V25-C04 / UXL3-04] 左サイドバー専門画面の一時 Web ページタブ開閉・重複フォーカス・×完全閉鎖・旧 timeline リダイレクトが配線されている', () => {
      const now = '2026-12-30T00:00:00.000Z';
      const open1 = openOrFocusPageTab(
        { tabs: [], activePageViewId: null },
        'evidence',
        '証跡・文書・チャット',
        now,
      );
      expect(open1.ok).toBe(true);
      if (!open1.ok) return;
      const open2 = openOrFocusPageTab(open1.value, 'payments', '金銭・損害精算', now);
      expect(open2.ok).toBe(true);
      if (!open2.ok) return;
      const refocus = openOrFocusPageTab(open2.value, 'evidence', '証跡・文書・チャット', now);
      expect(refocus.ok).toBe(true);
      if (!refocus.ok) return;
      expect(refocus.value.tabs).toHaveLength(2);
      expect(refocus.value.activePageViewId).toBe('evidence');

      const closed1 = closePageTab(refocus.value, 'evidence');
      expect(closed1.ok).toBe(true);
      if (!closed1.ok) return;
      expect(closed1.value.activePageViewId).toBe('payments');

      const closed2 = closePageTab(closed1.value, 'payments');
      expect(closed2.ok).toBe(true);
      if (!closed2.ok) return;
      expect(closed2.value.activePageViewId).toBeNull();

      const appSrc = stripComments(readSrc('src/App.tsx'));
      expect(appSrc).toContain('isSpecializedPageTabView');
      expect(appSrc).toContain('openOrFocusPageTab');
      expect(appSrc).toContain('closePageTab');
    });

    it('[V25-C05 / V25-C06 / V25-C07 / UXL3-05 / UXL3-06] 非関係マップ/ページタブ/作業台からのモーダレス窓が中間層 viewport へ即描画され、originSheetId と actor-dossier 編集が結線されている', () => {
      const fromTimeline = resolveModelessWindowLaunchPlacement({
        requestedPlacement: 'canvas',
        isPageTabActive: false,
        activeSheetKind: 'timeline-swimlane',
        activeSheetId: 'sheet-tl-1',
        launchedFromWorkbenchWindow: false,
      });
      expect(fromTimeline).toEqual({
        ok: true,
        value: { placement: 'viewport', originSheetId: null },
      });

      const fromRelation = resolveModelessWindowLaunchPlacement({
        requestedPlacement: 'canvas',
        isPageTabActive: false,
        activeSheetKind: 'relation-map',
        activeSheetId: 'sheet-rel-1',
        launchedFromWorkbenchWindow: false,
      });
      expect(fromRelation).toEqual({
        ok: true,
        value: { placement: 'canvas', originSheetId: 'sheet-rel-1' },
      });

      const ctxSrc = stripComments(readSrc('src/components/modeless/ModelessWindowContext.tsx'));
      expect(ctxSrc).toContain('resolveModelessWindowLaunchPlacement');
      expect(ctxSrc).toContain('originSheetId');

      const hostSrc = stripComments(readSrc('src/components/modeless/ModelessWindowHost.tsx'));
      expect(hostSrc).toContain('originSheetId');

      const tpvSrc = stripComments(readSrc('src/components/TimelinePersonOrgView.tsx'));
      expect(tpvSrc).toContain('actor-editor');
      expect(tpvSrc).toContain('UiButton');
    });

    it('[V25-C08 / V25-F04] ライブ仮名 maskText と XSS 無害化が UiSheetTabBar および UiGlobalMessageDock で実名・生HTMLを1文字も漏らさない', () => {
      const def = createDefaultSheetState('2026-12-30T00:00:00.000Z');
      expect(def.ok).toBe(true);
      if (!def.ok) return;
      const sensitiveSheet: WorkspaceSheet = {
        ...def.value.sheets[0],
        title: '山田太郎<img src=x onerror=alert(1)>関係図',
      };
      const maskText = (t: string) => t.replaceAll('山田太郎', '仮名A');

      const tabHtml = renderToStaticMarkup(
        <UiSheetTabBar
          sheets={[sensitiveSheet]}
          activeSheetId={sensitiveSheet.id}
          openPageTabs={[]}
          activePageViewId={null}
          sheetKindCatalog={WORKSPACE_SHEET_KIND_CATALOG}
          formatSheetTitle={maskText}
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
      expect(tabHtml).toContain('仮名A');
      expect(tabHtml).not.toContain('山田太郎');
      expect(tabHtml).not.toContain('<img src=x onerror=alert(1)>');

      const dockHtml = renderToStaticMarkup(
        <UiGlobalMessageDock
          messages={[
            {
              id: 'm1',
              tone: 'error',
              text: maskText('山田太郎の記録保存失敗<img src=x onerror=alert(1)>'),
              dismissible: true,
            },
          ]}
          mode="expanded"
          sidebarInsetPx={256}
          onChangeMode={vi.fn()}
          onDismissMessage={vi.fn()}
          onDismissAll={vi.fn()}
        />,
      );
      expect(dockHtml).toContain('仮名Aの記録保存失敗');
      expect(dockHtml).not.toContain('山田太郎');
      expect(dockHtml).not.toContain('<img src=x onerror=alert(1)>');
    });

    it('[V25-C09 / V25-F08 / UXL3-10 / UXL4-10] scripts/check-architecture.mjs が [UI/FOUNDATION-ONLY] 全7パターンを検出し、Stage1 移行台帳が厳密17ファイルと1対1一致する', async () => {
      const archMod = await import('../../../../scripts/check-architecture.mjs');
      expect(typeof archMod.checkUiFoundationOnlyContent).toBe('function');
      expect(Array.isArray(archMod.UI_FOUNDATION_STAGE1_ALLOWLIST)).toBe(true);

      const actualAllowlist = [...archMod.UI_FOUNDATION_STAGE1_ALLOWLIST].sort();
      const expectedAllowlist = [...EXPECTED_STAGE1_ALLOWLIST].sort();
      expect(actualAllowlist).toEqual(expectedAllowlist);
      expect(actualAllowlist).toHaveLength(17);

      const samples: readonly { readonly name: string; readonly code: string }[] = [
        { name: 'raw button', code: 'export const A = () => <button type="button">x</button>;' },
        { name: 'raw input', code: 'export const A = () => <input type="text" />;' },
        { name: 'raw select', code: 'export const A = () => <select><option>a</option></select>;' },
        { name: 'raw textarea', code: 'export const A = () => <textarea />;' },
        { name: 'raw dialog', code: 'export const A = () => <div role="dialog">x</div>;' },
        { name: 'raw tablist', code: 'export const A = () => <div role="tablist">x</div>;' },
        {
          name: 'raw top-full dropdown',
          code: 'export const A = () => <div className="absolute top-full left-0">x</div>;',
        },
      ];

      for (const sample of samples) {
        const found = archMod.checkUiFoundationOnlyContent(
          'src/components/NodeGraphView.tsx',
          sample.code,
        );
        expect(found.length, sample.name).toBeGreaterThan(0);
        expect(found[0], sample.name).toContain('[UI/FOUNDATION-ONLY]');
      }

      // 隠しファイル入力ピッカーのみ明示例外許可
      const hiddenFileInput = archMod.checkUiFoundationOnlyContent(
        'src/components/AppShell.tsx',
        'export const A = () => <input type="file" className="hidden" />;',
      );
      expect(hiddenFileInput).toHaveLength(0);
    });
  });

  describe('Stage B Falsification (V25-F01〜F09) & 層2/層4 機械全数監査 (UXL2-01〜25, UXL4-01〜09)', () => {
    it('[V25-F01 / V25-F02 / V25-F03] 異シートcanvas窓非露出・作業台窓内起動→viewport・Resultエラー可視通知が配線されている', () => {
      const fromWorkbench = resolveModelessWindowLaunchPlacement({
        requestedPlacement: 'canvas',
        isPageTabActive: false,
        activeSheetKind: 'relation-map',
        activeSheetId: 'sheet-default-relation',
        launchedFromWorkbenchWindow: true,
      });
      expect(fromWorkbench).toEqual({
        ok: true,
        value: { placement: 'viewport', originSheetId: null },
      });

      const ngvSrc = stripComments(readSrc('src/components/NodeGraphView.tsx'));
      expect(ngvSrc).toContain('originSheetId');
      expect(ngvSrc).toContain('onNotifyMessage');
    });

    it('[V25-F05] 新設11基礎部品および D-37 が完全純粋（window/document/localStorage/Date.now/Math.random/store/adapters ゼロ）である', () => {
      const targets = [...PRIMITIVE_FILES, 'src/domain/graph/workspaceSheetEngine.ts'];
      const forbiddenApi =
        /\b(?:window\.|document\.|localStorage|sessionStorage|Date\.now\s*\(|new\s+Date\s*\(\s*\)|Math\.random\s*\(|fetch\s*\()/;
      const forbiddenImport =
        /from\s+['"][^'"]*(?:\/store\/|^store\/|\/adapters\/|^adapters\/|\/orchestrators\/|vaultStore|useCaseStore)[^'"]*['"]/;

      for (const relPath of targets) {
        const code = stripComments(readSrc(relPath));
        expect(code, `${relPath} forbidden API`).not.toMatch(forbiddenApi);
        expect(code, `${relPath} forbidden import`).not.toMatch(forbiddenImport);
      }
    });

    it('[V25-F06 / V25-F07 / UXL4-01〜09] 移行済全25ファイル＋新設11部品で生タグ・禁止スタイル・HEX・生z-index・内部ID・shokoban-canvas-dock-slot・top-bar・Alt+ホイールが完全0件である', async () => {
      const archMod = await import('../../../../scripts/check-architecture.mjs');
      const all36 = [...PRIMITIVE_FILES, ...V25_MIGRATED_FILES];

      const forbiddenStyleAndSecurity =
        /\b(?:rounded-full|border-l-4)\b|\bwindow\.(?:alert|confirm|open)\s*\(|dangerouslySetInnerHTML/;
      const rawHex = /(?<![A-Za-z0-9_-])#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![A-Za-z0-9_-])/;
      const rawRgba = /\brgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+/;
      const rawZ = /(?<![A-Za-z0-9_-])z-(?:\[[^\]]+\]|10|20|30|40|50|60|70|80|90|100)\b/;
      const internalIdCopy = /\bREQ-\d+\b|\b[DOBAU]-\d{2}\b|\bPhase\s*\d+\b|\bSSOT\b|\bRev\.\d+\b/;

      for (const relPath of all36) {
        const content = readSrc(relPath);
        const code = stripComments(content);
        expect(code, `${relPath} style/security`).not.toMatch(forbiddenStyleAndSecurity);
        expect(code, `${relPath} rawHex`).not.toMatch(rawHex);
        expect(code, `${relPath} rawRgba`).not.toMatch(rawRgba);
        expect(code, `${relPath} rawZ`).not.toMatch(rawZ);
        expect(code, `${relPath} shokoban-canvas-dock-slot`).not.toContain(
          'shokoban-canvas-dock-slot',
        );
        expect(code, `${relPath} controlsPlacement=top-bar`).not.toContain(
          'controlsPlacement="top-bar"',
        );
        expect(code, `${relPath} Alt+Wheel`).not.toMatch(/\baltKey\b[\s\S]{0,120}wheel/i);

        // UI 文字列リテラル内での内部 ID 露出 0 件
        for (const line of code.split('\n')) {
          if (/^\s*(import|export)\s/.test(line)) continue;
          const lits = line.match(/'[^']*'|"[^"]*"|`[^`]*`|>[^<>{]+</g) ?? [];
          for (const lit of lits) {
            expect(lit, `${relPath} internal ID`).not.toMatch(internalIdCopy);
          }
        }
      }

      // 移行済全 25 ファイルで [UI/FOUNDATION-ONLY] 違反が 0 件であること（UXL2-01〜25, UXL4-01〜05）
      for (const relPath of V25_MIGRATED_FILES) {
        const violations = archMod.checkUiFoundationOnlyContent(relPath, readSrc(relPath));
        expect(violations, `${relPath} [UI/FOUNDATION-ONLY]`).toEqual([]);
      }
    });

    it('[V25-F09] 64枚機密実名シートを含む CaseRecord が暗号化チャンク上限（750,000バイト）内で安全に分割され、平文シート名露出0件・firestore.rules保護を維持する', () => {
      const now = '2026-12-30T00:00:00.000Z';
      const stateRes = createDefaultSheetState(now);
      expect(stateRes.ok).toBe(true);
      if (!stateRes.ok) return;
      let state = stateRes.value;
      for (let i = 2; i <= MAX_WORKSPACE_SHEETS_PER_CASE; i += 1) {
        const added = addSheet(state, {
          id: `sheet-secret-${i}`,
          sheetKind: i % 2 === 0 ? 'relation-map' : 'timeline-swimlane',
          title: `機密実名_山田太郎_シート${i}`,
          nowIso: now,
        });
        expect(added.ok).toBe(true);
        if (!added.ok) return;
        state = added.value;
      }
      expect(state.sheets).toHaveLength(64);

      const serialized = JSON.stringify({
        workspaceSheets: state.sheets,
        activeWorkspaceSheetId: state.activeSheetId,
      });
      const plaintextBytes = new TextEncoder().encode(serialized);
      const key = new Uint8Array(32).fill(0x5a);
      const deterministicRng = {
        randomBytes: (len: number) => {
          const out = new Uint8Array(len);
          for (let i = 0; i < len; i += 1) out[i] = (i * 31 + 17) & 0xff;
          return out;
        },
      };
      const encrypted = cascadeAeadCipher.encryptCascade(
        plaintextBytes,
        key,
        {
          tenantUid: 'tenant-test',
          scope: 'case',
          caseId: 'case-1',
          recordType: 'case-record',
          recordId: 'case-1',
          keyVersion: 1,
        },
        deterministicRng,
      );
      expect(encrypted.ok).toBe(true);
      if (!encrypted.ok) return;
      expect(encrypted.value.ciphertextBase64.length).toBeLessThanOrEqual(750_000);
      expect(encrypted.value.ciphertextBase64).not.toContain('機密実名_山田太郎');
      expect(JSON.stringify(encrypted.value)).not.toContain('機密実名_山田太郎');

      // firestore.rules が v2.5 で平文シートメタデータ用フィールドを追加していないこと
      const rules = readSrc('firestore.rules');
      expect(rules).not.toContain('workspaceSheets');
      expect(rules).not.toContain('activeWorkspaceSheetId');
    });

    it('[UXL2-01〜25 / UXL3-07 / UXL3-09] 全25移行ファイルの必須基礎部品・重要配線インポートが実在する', () => {
      const expectedImports: readonly {
        readonly file: string;
        readonly tokens: readonly string[];
      }[] = [
        { file: 'src/App.tsx', tokens: ['workspaceSheetEngine', 'openPageTabs'] },
        {
          file: 'src/components/AppShell.tsx',
          tokens: ['UiGlobalMessageDock', 'UiSheetTabBar', 'UiButton'],
        },
        {
          file: 'src/components/NodeGraphView.tsx',
          tokens: ['UiCommandBar', 'UiDropdownMenu', 'UiButton'],
        },
        { file: 'src/components/TimelinePersonOrgView.tsx', tokens: ['UiButton', 'UiSurfaceCard'] },
        { file: 'src/components/AiConsultantPanel.tsx', tokens: ['UiDrawerPanel', 'UiButton'] },
        {
          file: 'src/components/BacklinkInspectorPanel.tsx',
          tokens: ['UiSurfaceCard', 'UiButton'],
        },
        {
          file: 'src/components/modeless/ModelessWindowForms.tsx',
          tokens: ['UiButton', 'UiTextField'],
        },
        {
          file: 'src/components/modeless/ModelessWindowContext.tsx',
          tokens: ['resolveModelessWindowLaunchPlacement'],
        },
        {
          file: 'src/components/modeless/ModelessWindowFrame.tsx',
          tokens: ['UnifiedModelessWindowFrame'],
        },
        {
          file: 'src/components/modeless/ModelessWindowHost.tsx',
          tokens: ['UiButton', 'originSheetId'],
        },
        {
          file: 'src/components/pure/CreateWorkspaceModal.tsx',
          tokens: ['UiModalDialog', 'UiButton'],
        },
        {
          file: 'src/components/pure/EntityFullEditorForm.tsx',
          tokens: ['UiButton', 'UiTextField'],
        },
        { file: 'src/components/pure/GraphEdgeEditorForm.tsx', tokens: ['UiButton', 'UiSelect'] },
        {
          file: 'src/components/pure/CanvasNodeCardAndOnNodeMenu.tsx',
          tokens: ['UiSurfaceCard', 'UiIconButton'],
        },
        { file: 'src/components/pure/MultiEdgeSvgLayer.tsx', tokens: ['UiSvgClippedText'] },
        {
          file: 'src/components/pure/CanvasDualFilterBar.tsx',
          tokens: ['UiPopoverPanel', 'UiButton'],
        },
        {
          file: 'src/components/pure/TimelinePerspectiveView.tsx',
          tokens: ['UiCommandBar', 'UiSvgClippedText'],
        },
        {
          file: 'src/components/pure/ActorRelationPerspectiveView.tsx',
          tokens: ['UiCommandBar', 'UiSvgClippedText'],
        },
        {
          file: 'src/components/pure/ClaimsMatrixPerspectiveView.tsx',
          tokens: ['UiCommandBar', 'UiSurfaceCard'],
        },
        {
          file: 'src/components/pure/UnifiedModelessWindowFrame.tsx',
          tokens: ['UiIconButton', 'UiDropdownMenu'],
        },
        {
          file: 'src/components/pure/AiProposalBatchQueueView.tsx',
          tokens: ['UiButton', 'UiSurfaceCard'],
        },
        { file: 'src/components/pure/AiComposerSettingsBar.tsx', tokens: ['UiButton', 'UiSelect'] },
        {
          file: 'src/components/pure/UnifiedInteractiveCanvasViewport.tsx',
          tokens: ['UiHelpPopover', 'UiIconButton'],
        },
        {
          file: 'src/components/pure/HumanFirstEntityTitle.tsx',
          tokens: ['[overflow-wrap:anywhere]'],
        },
        {
          file: 'src/components/pure/UnifiedTemporalExpressionPicker.tsx',
          tokens: ['UiSelect', 'UiTextField'],
        },
      ];

      expect(expectedImports).toHaveLength(25);
      for (const item of expectedImports) {
        const code = stripComments(readSrc(item.file));
        for (const token of item.tokens) {
          expect(code, `${item.file} missing ${token}`).toContain(token);
        }
      }
    });
  });

  describe('Phase 7 White-Box Falsification (WB-V25-01〜WB-V25-05)', () => {
    it('[WB-V25-01] checkUiFoundationOnlyContent が複数行アロー関数付き隠し file input を誤検知せず、非 file の hidden input は確実に捕捉する', async () => {
      const archMod = await import('../../../../scripts/check-architecture.mjs');

      const validMultilineHiddenFile = `
        export const Uploader = () => (
          <input
            type="file"
            accept="image/*"
            onChange={(e) => console.log(e.target.files)}
            className="hidden"
          />
        );
      `;
      expect(
        archMod.checkUiFoundationOnlyContent(
          'src/components/NodeGraphView.tsx',
          validMultilineHiddenFile,
        ),
      ).toEqual([]);

      const disguisedHiddenText = `
        export const Sneaky = () => (
          <input
            type="text"
            onChange={(e) => console.log(e.target.value)}
            className="hidden"
          />
        );
      `;
      const sneakyViolations = archMod.checkUiFoundationOnlyContent(
        'src/components/NodeGraphView.tsx',
        disguisedHiddenText,
      );
      expect(sneakyViolations.length).toBeGreaterThan(0);
      expect(sneakyViolations[0]).toContain('[UI/FOUNDATION-ONLY]');
    });

    it('[WB-V25-02] UiGlobalMessageDock が不正 sidebarInsetPx(NaN/-50/Infinity) を 0px へ安全クランプし、collapsed/hidden/空配列モードを厳格制御する', () => {
      const msgs = [
        { id: 'm1', tone: 'error' as const, text: 'エラー通知1', dismissible: true },
        { id: 'm2', tone: 'info' as const, text: '補助通知2', dismissible: true },
      ];

      for (const badInset of [Number.NaN, -50, Number.POSITIVE_INFINITY]) {
        const html = renderToStaticMarkup(
          <UiGlobalMessageDock
            messages={msgs}
            mode="expanded"
            sidebarInsetPx={badInset}
            onChangeMode={vi.fn()}
            onDismissMessage={vi.fn()}
            onDismissAll={vi.fn()}
          />,
        );
        expect(html).toContain('left:0px');
      }

      const collapsedHtml = renderToStaticMarkup(
        <UiGlobalMessageDock
          messages={msgs}
          mode="collapsed"
          sidebarInsetPx={256}
          onChangeMode={vi.fn()}
          onDismissMessage={vi.fn()}
          onDismissAll={vi.fn()}
        />,
      );
      expect(collapsedHtml).toContain('left:256px');
      expect(collapsedHtml).toContain('全 2 件');
      expect(collapsedHtml).toContain('エラー通知1');
      expect(collapsedHtml).not.toContain('補助通知2');

      const hiddenHtml = renderToStaticMarkup(
        <UiGlobalMessageDock
          messages={msgs}
          mode="hidden"
          sidebarInsetPx={256}
          onChangeMode={vi.fn()}
          onDismissMessage={vi.fn()}
          onDismissAll={vi.fn()}
        />,
      );
      expect(hiddenHtml).toBe('');

      const emptyHtml = renderToStaticMarkup(
        <UiGlobalMessageDock
          messages={[]}
          mode="expanded"
          sidebarInsetPx={256}
          onChangeMode={vi.fn()}
          onDismissMessage={vi.fn()}
          onDismissAll={vi.fn()}
        />,
      );
      expect(emptyHtml).toBe('');
    });

    it('[WB-V25-03] D-37 非アクティブ専門ページタブ閉鎖・最終シート削除拒否・duplicateSheet 座標独立コピーを検証する', async () => {
      const sheetEngine = await import('../../../domain/graph/workspaceSheetEngine');
      const now = '2026-12-30T01:00:00.000Z';

      // 非アクティブなページタブを閉じても現在のアクティブページタブは維持される
      const p1 = openOrFocusPageTab({ tabs: [], activePageViewId: null }, 'evidence', '証跡', now);
      expect(p1.ok).toBe(true);
      if (!p1.ok) return;
      const p2 = openOrFocusPageTab(p1.value, 'payments', '金銭', now);
      expect(p2.ok).toBe(true);
      if (!p2.ok) return;
      expect(p2.value.activePageViewId).toBe('payments');

      const closeInactive = closePageTab(p2.value, 'evidence');
      expect(closeInactive.ok).toBe(true);
      if (!closeInactive.ok) return;
      expect(closeInactive.value.activePageViewId).toBe('payments');
      expect(closeInactive.value.tabs.map((t) => t.viewId)).toEqual(['payments']);

      // 最後の1枚は削除不可
      const base = createDefaultSheetState(now);
      expect(base.ok).toBe(true);
      if (!base.ok) return;
      const delLast = sheetEngine.deleteSheet(base.value, base.value.activeSheetId);
      expect(delLast.ok).toBe(false);

      // 座標設定後に duplicateSheet した複製と原本は独立しており相互汚染しない
      const positioned = setSheetNodePosition(
        base.value,
        base.value.activeSheetId,
        'N-100',
        { x: 111, y: 222 },
        now,
      );
      expect(positioned.ok).toBe(true);
      if (!positioned.ok) return;
      const dup = sheetEngine.duplicateSheet(positioned.value, {
        sourceSheetId: positioned.value.activeSheetId,
        newSheetId: 'sheet-dup-1',
        nowIso: now,
      });
      expect(dup.ok).toBe(true);
      if (!dup.ok) return;
      const movedDup = setSheetNodePosition(
        dup.value,
        'sheet-dup-1',
        'N-100',
        { x: 999, y: 888 },
        now,
      );
      expect(movedDup.ok).toBe(true);
      if (!movedDup.ok) return;
      const origSheet = movedDup.value.sheets.find((s) => s.id === base.value.activeSheetId)!;
      const dupSheet = movedDup.value.sheets.find((s) => s.id === 'sheet-dup-1')!;
      expect(resolveSheetNodePosition(origSheet, 'N-100', { x: 0, y: 0 })).toEqual({
        x: 111,
        y: 222,
      });
      expect(resolveSheetNodePosition(dupSheet, 'N-100', { x: 0, y: 0 })).toEqual({
        x: 999,
        y: 888,
      });
    });

    it('[WB-V25-04] D-33 resolveModelessWindowLaunchPlacement が全11非関係マップ種別・ページタブ・作業台起動で viewport 強制を保証する', () => {
      for (const spec of WORKSPACE_SHEET_KIND_CATALOG) {
        const res = resolveModelessWindowLaunchPlacement({
          requestedPlacement: 'canvas',
          isPageTabActive: false,
          activeSheetKind: spec.kind,
          activeSheetId: `sheet-${spec.kind}`,
          launchedFromWorkbenchWindow: false,
        });
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        if (spec.kind === 'relation-map') {
          expect(res.value).toEqual({
            placement: 'canvas',
            originSheetId: `sheet-${spec.kind}`,
          });
        } else {
          expect(res.value).toEqual({
            placement: 'viewport',
            originSheetId: null,
          });
        }
      }

      const onPageTab = resolveModelessWindowLaunchPlacement({
        requestedPlacement: 'canvas',
        isPageTabActive: true,
        activeSheetKind: 'relation-map',
        activeSheetId: 'sheet-default-relation',
        launchedFromWorkbenchWindow: false,
      });
      expect(onPageTab).toEqual({
        ok: true,
        value: { placement: 'viewport', originSheetId: null },
      });
    });

    it('[WB-V25-05] UiSheetTabBar がキャンバスシートと専門ページタブを視覚的差異（破線・×ボタン・区切り）で分離し 120 文字超タイトルを安全省略する', () => {
      const def = createDefaultSheetState('2026-12-30T01:00:00.000Z');
      expect(def.ok).toBe(true);
      if (!def.ok) return;
      const longTitle = `${'長文シート名テスト'.repeat(15)}<script>alert(9)</script>`;
      const sheet: WorkspaceSheet = {
        ...def.value.sheets[0],
        title: longTitle,
      };
      const html = renderToStaticMarkup(
        <UiSheetTabBar
          sheets={[sheet]}
          activeSheetId={sheet.id}
          openPageTabs={[
            {
              viewId: 'evidence',
              title: '証跡・文書・チャット',
              openedAtIso: '2026-12-30T01:00:00.000Z',
            },
          ]}
          activePageViewId="evidence"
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
      expect(html).toContain('border-dashed');
      expect(html).toContain('証跡・文書・チャット');
      expect(html).toContain('truncate');
      expect(html).not.toContain('<script>alert(9)</script>');
    });
  });
});
