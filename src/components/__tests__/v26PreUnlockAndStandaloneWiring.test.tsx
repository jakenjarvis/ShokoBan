/**
 * Phase 5 (Red) 統合・全5親コンテナ配線・UX ジャーニー・横断スキャン・公開レポート単体テスト:
 * CHANGE-v2.6（REQ-189〜REQ-193 / AC-01〜AC-08）
 *
 * 対象ケース:
 * - Confirmation / Falsification 統合: V26-INT-C01..C05, V26-INT-F01..F03
 * - Phase 4C 層 2（全対象 5 親コンテナ実配線・実描画）: UXL2-01..UXL2-05
 * - Phase 4C 層 3（UX ジャーニー貫通）: UXL3-01..UXL3-02, UXL3-07
 * - Phase 4C 層 4（横断 UI ルール機械スキャン 8 規則）: UXL4-01..UXL4-08
 * 参照設計書: docs/test-designs/v26-visual-verify-and-defect-remediation.md
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_QUALITY_METRICS } from '../../../e2e/helpers/qualityMetrics';
import {
  buildVisualGalleryHtml,
  buildVisualManifestV2,
  type VisualCaseRecordV2,
} from '../../../e2e/helpers/visualReportBuilder';
import { BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH } from '../../adapters/export/courtPdfExportAdapter.contract';
import { createBrowserDisplayPreferenceStore } from '../../adapters/storage/browserDisplayPreferenceStore';
import type { KeyValueStoragePort } from '../../adapters/storage/browserDisplayPreferenceStore.contract';
import {
  DEFAULT_LOCAL_DISPLAY_PREFERENCES,
  DISPLAY_PREFERENCE_STORAGE_KEY,
} from '../../domain/config/vaultConfigPolicy.contract';
import { createInitialGlobalPayload } from '../../store/contracts';
import {
  applyDisplayPreferencePatch,
  buildInitialGlobalPayloadWithDisplayPrefs,
  mergeUnlockedGlobalPayloadAndSyncDisplayPrefs,
  resetGlobalPayloadPreservingDisplayPrefs,
} from '../../store/services/displayPreferenceLifecycle';
import { HelpPage } from '../HelpPage';
import { LandingPage } from '../LandingPage';
import { ShareGuestViewer } from '../ShareGuestViewer';
import { VaultGateScreen } from '../VaultGateScreen';

const REPO_ROOT = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

function createInMemoryStorage(): {
  readonly port: KeyValueStoragePort;
  readonly map: Map<string, string>;
} {
  const map = new Map<string, string>();
  const port: KeyValueStoragePort = {
    getItem: (key) => (map.has(key) ? (map.get(key) ?? null) : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
  return { port, map };
}

describe('CHANGE-v2.6 統合・全5親コンテナ配線・横断機械スキャン・レポート検証 (REQ-189〜REQ-193)', () => {
  // --------------------------------------------------------------------------
  // V26-INT-C01..C04 / V26-INT-F01..F02 / UXL3-01..02: 未解錠表示プリファレンス同期ライフサイクル
  // --------------------------------------------------------------------------
  it('[Confirmation / UXL3-01] V26-INT-C01 & V26-INT-C02: 未解錠での darkMode / fontSize 切替が即時状態反映＋B-17 同期され、再起動時に同期復元される', () => {
    // Arrange
    const { port, map } = createInMemoryStorage();
    const prefStore = createBrowserDisplayPreferenceStore({ storage: port });
    const booted = buildInitialGlobalPayloadWithDisplayPrefs(prefStore);
    expect(booted.darkMode).toBe(false);
    expect(booted.fontSize).toBe('md');

    // Act: pre-unlock darkMode & fontSize updates
    const afterDark = applyDisplayPreferencePatch(booted, { darkMode: true }, prefStore);
    const afterLarge = applyDisplayPreferencePatch(afterDark, { fontSize: 'lg' }, prefStore);

    // Assert: immediate state & local persistence (non-sensitive 2 keys only)
    expect(afterLarge.darkMode).toBe(true);
    expect(afterLarge.fontSize).toBe('lg');
    expect(map.get(DISPLAY_PREFERENCE_STORAGE_KEY)).toBe('{"darkMode":true,"fontSize":"lg"}');

    // Act: simulate reload (fresh mount)
    const rebooted = buildInitialGlobalPayloadWithDisplayPrefs(prefStore);
    expect(rebooted.darkMode).toBe(true);
    expect(rebooted.fontSize).toBe('lg');
  });

  it('[Confirmation / UXL3-01] V26-INT-C03: 未解錠時の表示設定が新規金庫作成の初期 GlobalVaultPayload へ継承される', () => {
    const { port } = createInMemoryStorage();
    const prefStore = createBrowserDisplayPreferenceStore({ storage: port });

    const preUnlock = applyDisplayPreferencePatch(
      buildInitialGlobalPayloadWithDisplayPrefs(prefStore),
      { darkMode: true, fontSize: 'lg' },
      prefStore,
    );

    // New vault inherits current pre-unlock darkMode/fontSize
    const newVaultInitial = buildInitialGlobalPayloadWithDisplayPrefs(prefStore, {
      darkMode: preUnlock.darkMode,
      fontSize: preUnlock.fontSize,
    });
    expect(newVaultInitial.darkMode).toBe(true);
    expect(newVaultInitial.fontSize).toBe('lg');
  });

  it('[Confirmation / UXL3-02] V26-INT-C04: 既存金庫解錠時は暗号化金庫内設定を優先適用して B-17 へ同期し、ロック後も表示設定を維持する', () => {
    const { port, map } = createInMemoryStorage();
    const prefStore = createBrowserDisplayPreferenceStore({ storage: port });
    prefStore.save({ darkMode: true, fontSize: 'lg' });

    // Existing vault has { darkMode: false, fontSize: 'sm' }
    const decryptedVaultGlobal = {
      ...createInitialGlobalPayload(),
      darkMode: false,
      fontSize: 'sm' as const,
      actors: [
        {
          id: 'ACT-001',
          scope: 'global' as const,
          kind: 'person' as const,
          realName: '架空太郎',
          aliasName: '当事者A',
          roleLabel: '当事者',
          chatAliases: [],
          notes: '',
          createdAtIso: '2026-04-01T00:00:00.000Z',
          updatedAtIso: '2026-04-01T00:00:00.000Z',
        },
      ],
    };

    const syncedUnlocked = mergeUnlockedGlobalPayloadAndSyncDisplayPrefs(
      decryptedVaultGlobal,
      prefStore,
    );
    expect(syncedUnlocked.darkMode).toBe(false);
    expect(syncedUnlocked.fontSize).toBe('sm');
    expect(map.get(DISPLAY_PREFERENCE_STORAGE_KEY)).toBe('{"darkMode":false,"fontSize":"sm"}');

    // Lock vault: sensitive data wiped, display prefs preserved
    const afterLock = resetGlobalPayloadPreservingDisplayPrefs(syncedUnlocked, prefStore);
    expect(afterLock.darkMode).toBe(false);
    expect(afterLock.fontSize).toBe('sm');
    expect(afterLock.actors).toHaveLength(0);
  });

  it('[Falsification #5/#6/#8] V26-INT-F01: localStorage 完全遮断環境（SecurityError）でも未解錠テーマ/文字サイズ切替がメモリ上で正常継続する', () => {
    const blockedPort: KeyValueStoragePort = {
      getItem: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
      removeItem: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
    };
    const prefStore = createBrowserDisplayPreferenceStore({ storage: blockedPort });

    const initial = buildInitialGlobalPayloadWithDisplayPrefs(prefStore);
    expect(initial.darkMode).toBe(DEFAULT_LOCAL_DISPLAY_PREFERENCES.darkMode);
    expect(initial.fontSize).toBe(DEFAULT_LOCAL_DISPLAY_PREFERENCES.fontSize);

    const next = applyDisplayPreferencePatch(
      initial,
      { darkMode: true, fontSize: 'lg' },
      prefStore,
    );
    expect(next.darkMode).toBe(true);
    expect(next.fontSize).toBe('lg');
  });

  it('[Falsification #7/#11] V26-INT-F02: 全ライフサイクル完了後もローカルストレージに非機密 2 キーのみ保存され PII が 0 バイトである', () => {
    const { port, map } = createInMemoryStorage();
    const prefStore = createBrowserDisplayPreferenceStore({ storage: port });

    const base = buildInitialGlobalPayloadWithDisplayPrefs(prefStore);
    const updated = applyDisplayPreferencePatch(
      {
        ...base,
        actors: [
          {
            id: 'ACT-PII',
            scope: 'global',
            kind: 'person',
            realName: '架空太郎',
            aliasName: '当事者A',
            roleLabel: '当事者',
            chatAliases: [],
            notes: 'Synthetic-Demo-Vault-2026!#99',
            createdAtIso: '2026-04-01T00:00:00.000Z',
            updatedAtIso: '2026-04-01T00:00:00.000Z',
          },
        ],
      },
      { darkMode: true, fontSize: 'sm' },
      prefStore,
    );
    resetGlobalPayloadPreservingDisplayPrefs(updated, prefStore);

    expect(Array.from(map.keys())).toEqual([DISPLAY_PREFERENCE_STORAGE_KEY]);
    const rawStored = map.get(DISPLAY_PREFERENCE_STORAGE_KEY) ?? '';
    const parsed = JSON.parse(rawStored) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(['darkMode', 'fontSize']);
    for (const sensitive of ['架空太郎', 'Synthetic-Demo-Vault', 'ACT-PII', 'actors']) {
      expect(rawStored).not.toContain(sensitive);
    }
  });

  // --------------------------------------------------------------------------
  // V26-INT-C05 / UXL4-01..02 / UXL4-08: 画面フォント・同梱フォント・README 静的整合
  // --------------------------------------------------------------------------
  it('[Confirmation / UXL4-01 / UXL4-02 / UXL4-08] V26-INT-C05: index.html・src/index.css・public/fonts・README.md が BIZ UDPGothic 統一と公式ギャラリー導線を満たす', () => {
    const indexHtml = read('index.html');
    const indexCss = read('src/index.css');
    const readme = read('README.md');

    // UXL4-02: BIZ UDPGothic unified, Noto Sans JP removed
    expect(indexHtml).toContain('BIZ+UDPGothic');
    expect(indexHtml).not.toContain('Noto+Sans+JP');
    expect(indexHtml).not.toContain('Noto Sans JP');
    expect(indexCss).toContain('BIZ UDPGothic');
    expect(indexCss).toContain('/fonts/BIZUDPGothic-Regular.ttf');
    expect(indexCss).not.toContain('Noto Sans JP');

    // UXL4-01 & UXL4-08: bundled font exists (<8MB), legacy unifont removed
    const bizFontAbs = path.join(REPO_ROOT, BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH);
    expect(fs.existsSync(bizFontAbs)).toBe(true);
    expect(fs.statSync(bizFontAbs).size).toBeLessThan(8 * 1024 * 1024);
    expect(fs.existsSync(path.join(REPO_ROOT, 'public/fonts/unifont_jp.ttf'))).toBe(false);

    // REQ-193 (AC-08): README gallery link + synthetic demo note
    expect(readme).toContain('https://jakenjarvis.github.io/ShokoBan/');
    expect(readme).toMatch(/合成.*デモ|架空.*データ/);

    // UXL4-08: zero tracked files under visual-site/
    if (fs.existsSync(path.join(REPO_ROOT, '.git'))) {
      const trackedVisual = execSync('git ls-files visual-site/', {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      });
      expect(trackedVisual.trim()).toBe('');
    } else {
      expect(fs.existsSync(path.join(REPO_ROOT, 'visual-site'))).toBe(false);
    }
  });

  // --------------------------------------------------------------------------
  // Phase 4C 層 2: 全対象 5 親コンテナ実配線・実描画検証（UXL2-01..UXL2-05）
  // --------------------------------------------------------------------------
  it('[UXL2-01] src/App.tsx とストアスライスが未解錠 4 画面へ darkMode / fontSize / onToggleDarkMode / onChangeFontSize および組込 ShareGuestViewer へ embeddedInUnifiedShell={true} を全配線している', () => {
    const appSrc = read('src/App.tsx');
    const storeSrc = read('src/store/vaultStore.tsx');
    const syncSrc = read('src/store/slices/useSyncSlice.ts');
    const sessionSrc = read('src/store/slices/useSessionSlice.ts');

    // Store pre-unlock & sync wiring
    expect(storeSrc).toContain('buildInitialGlobalPayloadWithDisplayPrefs');
    expect(syncSrc).toContain('applyDisplayPreferencePatch');
    expect(sessionSrc).toContain('mergeUnlockedGlobalPayloadAndSyncDisplayPrefs');
    expect(sessionSrc).toContain('resetGlobalPayloadPreservingDisplayPrefs');

    // App.tsx handler & full wiring across all 4 standalone screens
    expect(appSrc).toContain('handleChangeFontSize');
    for (const componentName of [
      'LandingPage',
      'HelpPage',
      'VaultGateScreen',
      'ShareGuestViewer',
    ]) {
      const tags = appSrc.match(new RegExp(`<${componentName}[\\s\\S]*?\\/>`, 'g')) ?? [];
      expect(tags.length, `${componentName} render count`).toBeGreaterThanOrEqual(1);
      for (const tag of tags) {
        expect(tag, `${componentName} darkMode`).toContain('darkMode=');
        expect(tag, `${componentName} fontSize`).toContain('fontSize=');
        expect(tag, `${componentName} onToggleDarkMode`).toContain('onToggleDarkMode=');
        expect(tag, `${componentName} onChangeFontSize`).toContain('onChangeFontSize=');
      }
    }

    // Embedded ShareGuestViewer receives embeddedInUnifiedShell={true}
    const shareTags = appSrc.match(/<ShareGuestViewer[\s\S]*?\/>/g) ?? [];
    expect(shareTags.length).toBeGreaterThanOrEqual(2);
    expect(shareTags.some((t) => t.includes('embeddedInUnifiedShell={true}'))).toBe(true);
  });

  it('[UXL2-02 / UXL4-03] LandingPage が独立時 U-28 (landing-topbar) を描画し組込時は非重複、旧独自 <header> 0 件である', () => {
    const src = read('src/components/LandingPage.tsx');
    expect(src).not.toMatch(/<header\b/);
    expect(src).toContain('StandaloneTopBar');

    const standaloneHtml = renderToStaticMarkup(
      <LandingPage
        hasExistingVault={false}
        isUnlocked={false}
        embeddedInUnifiedShell={false}
        darkMode={false}
        fontSize="md"
        onToggleDarkMode={vi.fn()}
        onChangeFontSize={vi.fn()}
        onStartApp={vi.fn()}
        onRestoreBackup={vi.fn()}
        onOpenHelp={vi.fn()}
        onOpenGuestShare={vi.fn()}
      />,
    );
    expect(standaloneHtml).toContain('data-testid="landing-topbar"');
    expect(standaloneHtml).toContain('data-testid="landing-topbar-theme-toggle"');
    expect(standaloneHtml).toContain('data-testid="landing-topbar-font-size-trigger"');

    const embeddedHtml = renderToStaticMarkup(
      <LandingPage
        hasExistingVault={true}
        isUnlocked={true}
        embeddedInUnifiedShell={true}
        darkMode={true}
        fontSize="lg"
        onToggleDarkMode={vi.fn()}
        onChangeFontSize={vi.fn()}
        onStartApp={vi.fn()}
        onRestoreBackup={vi.fn()}
        onOpenHelp={vi.fn()}
        onOpenGuestShare={vi.fn()}
      />,
    );
    expect(embeddedHtml).not.toContain('data-testid="landing-topbar"');
  });

  it('[UXL2-03 / UXL4-03] HelpPage が独立時 U-28 (help-topbar) を描画し組込時は非重複、旧独自 <header> 0 件である', () => {
    const src = read('src/components/HelpPage.tsx');
    expect(src).not.toMatch(/<header\b/);
    expect(src).toContain('StandaloneTopBar');

    const standaloneHtml = renderToStaticMarkup(
      <HelpPage
        returnToPage="landing"
        isUnlocked={false}
        hasExistingVault={false}
        embeddedInUnifiedShell={false}
        darkMode={true}
        fontSize="lg"
        onToggleDarkMode={vi.fn()}
        onChangeFontSize={vi.fn()}
        onReturn={vi.fn()}
        onOpenApp={vi.fn()}
        onOpenLanding={vi.fn()}
      />,
    );
    expect(standaloneHtml).toContain('data-testid="help-topbar"');
    expect(standaloneHtml).toContain('data-testid="help-topbar-theme-toggle"');
    expect(standaloneHtml).toContain('data-testid="help-topbar-font-size-trigger"');

    const embeddedHtml = renderToStaticMarkup(
      <HelpPage
        returnToPage="app"
        isUnlocked={true}
        hasExistingVault={true}
        embeddedInUnifiedShell={true}
        darkMode={false}
        fontSize="md"
        onToggleDarkMode={vi.fn()}
        onChangeFontSize={vi.fn()}
        onReturn={vi.fn()}
        onOpenApp={vi.fn()}
        onOpenLanding={vi.fn()}
      />,
    );
    expect(embeddedHtml).not.toContain('data-testid="help-topbar"');
  });

  it('[UXL2-04 / UXL4-03] VaultGateScreen が旧独自 <header> 0 件で U-28 (vault-gate-topbar) を完全結線している', () => {
    const src = read('src/components/VaultGateScreen.tsx');
    expect(src).not.toMatch(/<header\b/);
    expect(src).toContain('StandaloneTopBar');
    expect(src).toContain('testIdPrefix="vault-gate-topbar"');
    expect(src).toContain('fontSize');
    expect(src).toContain('onChangeFontSize');
    // Also verify VaultGateScreen export symbol stays valid
    expect(typeof VaultGateScreen).toBe('function');
  });

  it('[UXL2-05 / UXL4-03] ShareGuestViewer が独立時 U-28 (share-guest-topbar) を描画し組込時は非重複、旧独自 <header> 0 件である', () => {
    const src = read('src/components/ShareGuestViewer.tsx');
    expect(src).not.toMatch(/<header\b/);
    expect(src).toContain('StandaloneTopBar');

    // Mock window.location.hash safely in Node SSR environment
    const origWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: { location: { hash: '' } },
    });
    try {
      const standaloneHtml = renderToStaticMarkup(
        <ShareGuestViewer
          shareId={null}
          onExit={vi.fn()}
          embeddedInUnifiedShell={false}
          darkMode={false}
          fontSize="md"
          onToggleDarkMode={vi.fn()}
          onChangeFontSize={vi.fn()}
        />,
      );
      expect(standaloneHtml).toContain('data-testid="share-guest-topbar"');
      expect(standaloneHtml).toContain('data-testid="share-guest-topbar-theme-toggle"');
      expect(standaloneHtml).toContain('data-testid="share-guest-topbar-font-size-trigger"');

      const embeddedHtml = renderToStaticMarkup(
        <ShareGuestViewer
          shareId={null}
          onExit={vi.fn()}
          embeddedInUnifiedShell={true}
          darkMode={true}
          fontSize="lg"
          onToggleDarkMode={vi.fn()}
          onChangeFontSize={vi.fn()}
        />,
      );
      expect(embeddedHtml).not.toContain('data-testid="share-guest-topbar"');
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: origWindow,
      });
    }
  });

  // --------------------------------------------------------------------------
  // Phase 4C 層 4: 横断機械スキャン追加確認 & 公開ギャラリービルダー検証（UXL3-07 / UXL4-06）
  // --------------------------------------------------------------------------
  it('[UXL3-07 / UXL4-06 / V26-INT-F03] visualReportBuilder が schemaVersion=2・失敗先頭ピン留め・XSS エスケープ・内部管理 ID 0 件・合成データ注記を満たす', () => {
    const passRec: VisualCaseRecordV2 = {
      id: 'standalone-landing-pc-light',
      title: 'トップ画面（PC・ライト）',
      category: 'standalone',
      route: '/',
      viewport: { width: 1280, height: 800 },
      theme: 'light',
      fontSize: 'md',
      image: 'standalone-landing-pc-light.png',
      relativePath: 'latest/standalone-landing-pc-light.png',
      publicUrl: 'https://jakenjarvis.github.io/ShokoBan/latest/standalone-landing-pc-light.png',
      status: 'pass',
      errors: [],
      metrics: EMPTY_QUALITY_METRICS,
    };
    const failRec: VisualCaseRecordV2 = {
      ...passRec,
      id: 'quality-mobile-workspace-dark-lg',
      title: 'モバイル画面 <script>alert(1)</script>',
      category: 'quality',
      theme: 'dark',
      fontSize: 'lg',
      status: 'fail',
      errors: ['Horizontal overflow: <img src=x onerror=alert(1)>'],
    };

    const manifest = buildVisualManifestV2([passRec, failRec], {
      generatedAt: '2026-04-01T00:00:00.000Z',
      commitSha: 'abc1234',
      runId: '1',
      runNumber: '1',
      repository: 'jakenjarvis/ShokoBan',
      baseUrl: 'https://jakenjarvis.github.io/ShokoBan',
    });

    expect(manifest.schemaVersion).toBe(2);
    expect(manifest.syntheticDataOnly).toBe(true);
    expect(manifest.summary.total).toBe(2);
    expect(manifest.summary.passed).toBe(1);
    expect(manifest.summary.failed).toBe(1);
    expect(manifest.summary.allPassed).toBe(false);
    expect(manifest.summary.byCategory.standalone.passed).toBe(1);
    expect(manifest.summary.byCategory.quality.failed).toBe(1);

    const html = buildVisualGalleryHtml(manifest);
    // Failure pinned before <main>
    const failPinIdx = html.indexOf('class="fail-pin"');
    const mainIdx = html.indexOf('<main>');
    expect(failPinIdx).toBeGreaterThan(-1);
    expect(failPinIdx).toBeLessThan(mainIdx);
    // XSS escaped
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    // Synthetic data note present
    expect(html).toContain('合成デモデータ');
    // Zero internal IDs in gallery user-facing output
    expect(html).not.toMatch(/\bREQ-\d+\b|\b[DOBAU]-\d{2}\b|\bPhase\s*\d+\b|\bSSOT\b/);
    // Zero-pill in gallery CSS
    expect(html).not.toContain('9999px');
  });

  // --------------------------------------------------------------------------
  // Phase 7 White-Box Falsification (WB-V26-08..WB-V26-11)
  // --------------------------------------------------------------------------
  it('[White-Box Falsification] WB-V26-08: displayPreferenceLifecycle は非表示パッチ時に不要書込せず、不正値パッチや破損復号値を安全正規化する', () => {
    const { port } = createInMemoryStorage();
    const saveSpy = vi.spyOn(port, 'setItem');
    const prefStore = createBrowserDisplayPreferenceStore({ storage: port });
    const base = buildInitialGlobalPayloadWithDisplayPrefs(prefStore);

    // Non-display patch must NOT write to localStorage
    const afterNonDisplay = applyDisplayPreferencePatch(base, { autoLockMinutes: 30 }, prefStore);
    expect(afterNonDisplay.darkMode).toBe(false);
    expect(afterNonDisplay.fontSize).toBe('md');
    expect(saveSpy).not.toHaveBeenCalled();

    // Invalid fontSize in patch preserves previous valid fontSize
    const afterDark = applyDisplayPreferencePatch(
      base,
      { darkMode: true, fontSize: 'lg' },
      prefStore,
    );
    const afterBadFont = applyDisplayPreferencePatch(
      afterDark,
      { fontSize: 'invalid-size' as unknown as 'md' },
      prefStore,
    );
    expect(afterBadFont.darkMode).toBe(true);
    expect(afterBadFont.fontSize).toBe('lg');

    // Corrupted decryptedGlobal display fields sanitize safely without throwing
    const corruptedUnlocked = {
      ...createInitialGlobalPayload(),
      darkMode: 'yes' as unknown as boolean,
      fontSize: 'broken' as unknown as 'md',
    };
    const merged = mergeUnlockedGlobalPayloadAndSyncDisplayPrefs(corruptedUnlocked, prefStore);
    expect(merged.darkMode).toBe(false);
    expect(merged.fontSize).toBe('md');
  });

  it('[White-Box Falsification] WB-V26-09: useSessionSlice.createNewVault が setGlobalData(initGlobal) と同期して bridge.globalDataRef.current を更新し、直後の設定更新競合を防ぐ', () => {
    const sessionSrc = read('src/store/slices/useSessionSlice.ts');
    const createBlockIdx = sessionSrc.indexOf('const createNewVault = useCallback');
    const createEndIdx = sessionSrc.indexOf(
      'return { ok: true, value: { recoveryKey } };',
      createBlockIdx,
    );
    expect(createBlockIdx).toBeGreaterThan(-1);
    expect(createEndIdx).toBeGreaterThan(createBlockIdx);
    const createBlock = sessionSrc.slice(createBlockIdx, createEndIdx);
    expect(createBlock).toContain('setGlobalData(initGlobal)');
    expect(createBlock).toContain('bridge.globalDataRef.current = initGlobal');
  });

  it('[White-Box Falsification] WB-V26-10: LandingPage / HelpPage の全操作ボタンに 44px 未満指定（min-h-[36px] 等）が残存せず、HelpPage タブバーが折り返し対応している', () => {
    const landingSrc = read('src/components/LandingPage.tsx');
    const helpSrc = read('src/components/HelpPage.tsx');
    const buttonGroupSrc = read('src/components/ui/buttonGroupStyles.ts');

    expect(landingSrc).not.toMatch(/min-h-\[(?:[123]\d|4[0-3])px\]/);
    expect(helpSrc).not.toMatch(/min-h-\[(?:[123]\d|4[0-3])px\]/);
    expect(buttonGroupSrc).toContain('flex-wrap');
    expect(buttonGroupSrc).toContain('min-h-[44px]');
  });

  it('[White-Box Falsification] WB-V26-11: AppShell の 375px モバイルヘッダーが補助タイマーアイコン (reauth / auto-lock) を sm 未満で隠し、AI相談・設定ボタンへ min-w-[44px] を付与して横溢れとタップ領域不足を防止する', () => {
    const shellSrc = read('src/components/AppShell.tsx');

    // reauth and auto-lock triggers hidden below sm so 375px mobile header fits <= 375px
    const reauthSection = shellSrc.slice(
      shellSrc.indexOf("if (spec.id === 'reauth')"),
      shellSrc.indexOf("if (spec.id === 'auto-lock')"),
    );
    const autoLockSection = shellSrc.slice(
      shellSrc.indexOf("if (spec.id === 'auto-lock')"),
      shellSrc.indexOf("if (spec.id === 'workspace')"),
    );
    expect(reauthSection).toContain('hidden sm:inline-flex');
    expect(autoLockSection).toContain('hidden sm:inline-flex');

    // Mobile icon-only collapsed AI相談 & 設定 buttons keep >= 44px width
    const aiBtnSection = shellSrc.slice(
      shellSrc.indexOf('ariaLabel="AI相談パネルを開閉"') - 200,
      shellSrc.indexOf('ariaLabel="AI相談パネルを開閉"') + 450,
    );
    const settingsBtnSection = shellSrc.slice(
      shellSrc.indexOf('ariaLabel="表示・環境設定を開く"') - 200,
      shellSrc.indexOf('ariaLabel="表示・環境設定を開く"') + 450,
    );
    expect(aiBtnSection).toContain('min-w-[44px]');
    expect(settingsBtnSection).toContain('min-w-[44px]');
  });

  // --------------------------------------------------------------------------
  // Phase 5 Red (Phase 10 Visual Verify NG Remand): WCAG / ARIA 5 欠陥回帰テスト
  // --------------------------------------------------------------------------
  it('[A11Y-V26-01] 実ブラウザ axe-core 検出 5 欠陥（コントラスト・label-content-name-mismatch・UiSheetTabBar ARIA 親子構造・19px モバイル視認性）を再発防止する', () => {
    const landingSrc = read('src/components/LandingPage.tsx');
    const helpSrc = read('src/components/HelpPage.tsx');
    const shareSrc = read('src/components/ShareGuestViewer.tsx');
    const sheetTabBarSrc = read('src/components/primitives/UiSheetTabBar.tsx');
    const shellSrc = read('src/components/AppShell.tsx');
    const topBarSrc = read('src/components/pure/StandaloneTopBar.tsx');

    // 1. LandingPage footer disclaimer light-mode contrast (>= 4.5:1 on bg-slate-50)
    expect(landingSrc).not.toContain(
      'border-t border-slate-200 pt-4 text-[11px] leading-relaxed text-slate-500',
    );
    expect(landingSrc).toContain(
      'border-t border-slate-200 pt-4 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300',
    );

    // 2. ShareGuestViewer subtitle dark-mode contrast
    expect(shareSrc).not.toContain('<p className="text-xs text-slate-500">');
    expect(shareSrc).toContain('<p className="text-xs text-slate-600 dark:text-slate-300">');

    // 3. WCAG 2.5.3 label-content-name-mismatch on StandaloneTopBar actions in LandingPage & HelpPage
    expect(landingSrc).not.toContain(": '開始'");
    expect(helpSrc).not.toContain(": '開始'");
    expect(landingSrc).toContain(": '始める'");
    expect(helpSrc).toContain(": '始める'");
    // 19px mobile topbar preserves room for compact brand name by hiding secondary action icon below sm
    expect(topBarSrc).toContain('hidden sm:inline-flex');

    // 4. UiSheetTabBar: zero orphaned role="tab" without role="tablist" parent; uses aria-current="page"
    expect(sheetTabBarSrc).not.toContain('role="tab"');
    expect(sheetTabBarSrc).toContain("aria-current={isActive ? 'page' : undefined}");
    expect(sheetTabBarSrc).toContain('triggerAriaLabel="シート追加メニューを開く"');

    // 5. AppShell workspace & current-menu header buttons include visible text in ariaLabel
    const workspaceBtnBlock = shellSrc.slice(
      shellSrc.indexOf("if (spec.id === 'workspace')"),
      shellSrc.indexOf("if (spec.id === 'workspace')") + 1600,
    );
    expect(workspaceBtnBlock).toContain('activeCaseDisplayTitle');
    expect(workspaceBtnBlock).toMatch(/ariaLabel=\{`[^`]*activeCaseDisplayTitle[^`]*`\}/);
    expect(workspaceBtnBlock).toMatch(/ariaLabel=\{`[^`]*currentNavItem\?\.label[^`]*`\}/);
  });

  // --------------------------------------------------------------------------
  // Phase 5 Red (2nd Phase 10 NG Remand — commit 27304fb findings)
  // --------------------------------------------------------------------------
  it('[E2E-ACC-01 / E2E-ACC-02] visualReportBuilder が expectedTotal・executed・skipped・unexecuted・unexecutedCaseIds を計上し部分実行で allPassed=false となり、E2E の demo seed が記録境界内にある', () => {
    const expectedIds = ['case-1', 'case-2', 'case-3'];
    const partialManifest = buildVisualManifestV2(
      [
        {
          id: 'case-1',
          title: '画面1',
          category: 'standalone',
          route: '/',
          viewport: { width: 1280, height: 800 },
          theme: 'light',
          fontSize: 'md',
          image: 'case-1.png',
          relativePath: 'latest/case-1.png',
          publicUrl: null,
          status: 'pass',
          errors: [],
          metrics: EMPTY_QUALITY_METRICS,
        },
        {
          id: 'case-2',
          title: '画面2',
          category: 'workspace',
          route: '/app',
          viewport: { width: 1280, height: 800 },
          theme: 'light',
          fontSize: 'md',
          image: '',
          relativePath: '',
          publicUrl: null,
          status: 'skipped',
          errors: ['Skipped due to earlier demo seed failure'],
          metrics: EMPTY_QUALITY_METRICS,
        },
      ],
      {
        generatedAt: '2026-12-31T00:00:00.000Z',
        commitSha: 'testsha',
        runId: '1',
        runNumber: '1',
        repository: 'jakenjarvis/ShokoBan',
        baseUrl: null,
        expectedCaseIds: expectedIds,
      },
    );

    expect(partialManifest.summary.expectedTotal).toBe(3);
    expect(partialManifest.summary.executed).toBe(1);
    expect(partialManifest.summary.passed).toBe(1);
    expect(partialManifest.summary.failed).toBe(0);
    expect(partialManifest.summary.skipped).toBe(1);
    expect(partialManifest.summary.unexecuted).toBe(1);
    expect(partialManifest.summary.unexecutedCaseIds).toEqual(['case-3']);
    expect(partialManifest.summary.allPassed).toBe(false);

    const html = buildVisualGalleryHtml(partialManifest);
    expect(html).toContain('class="fail-pin"');
    expect(html).toContain('未実行: 1件');
    expect(html).toContain('スキップ');

    // E2E harness must run demo seeding inside runVisualCaptureCase (beforeSetup), never outside
    const e2eSrc = read('e2e/visual-smoke.e2e.ts');
    expect(e2eSrc).not.toContain('await ensureDemoSeeded();');
    expect(e2eSrc).toContain('beforeSetup: ensureDemoSeededInsideCase');
  });

  it('[A11Y-V26-02 / UI-V26-01 / UI-V26-02 / LIC-V26-01] 横断検索 ariaLabel 一致・UiGlobalMessageDock 非遮蔽余白・19px モバイルブランド非省略・BIZ UDPGothic SIL OFL 同梱を保証する', () => {
    const shellSrc = read('src/components/AppShell.tsx');
    const topBarSrc = read('src/components/pure/StandaloneTopBar.tsx');
    const readmeSrc = read('README.md');

    // 1. A11Y-V26-02: Global search button (.max-w-md) avoids overriding ariaLabel so visible label matches accessible name (WCAG 2.5.3), and renders decorative ⌘K via non-focusable <span aria-hidden="true">
    expect(shellSrc).not.toContain('ariaLabel="全11種エンティティを横断検索"');
    const centerZoneMatch = shellSrc.match(
      /data-header-zone="center"[\s\S]*?<UiButton([\s\S]*?)<\/UiButton>/,
    );
    expect(centerZoneMatch).not.toBeNull();
    const searchBtnBlock = centerZoneMatch?.[1] ?? '';
    expect(searchBtnBlock).toContain('max-w-md');
    expect(searchBtnBlock).not.toMatch(/\bariaLabel=/);
    expect(searchBtnBlock).toMatch(/<span[^>]*aria-hidden="true"[^>]*>[\s\S]*?⌘K[\s\S]*?<\/span>/);

    // 2. UI-V26-01: AppShell reserves top padding on main column when UiGlobalMessageDock is visible
    expect(shellSrc).toContain('messageDockOffsetClass');
    expect(shellSrc).toContain('pt-[52px]');
    expect(shellSrc).toContain('pt-[72px]');
    expect(shellSrc).toContain('pt-[112px]');

    // 3. UI-V26-02: StandaloneTopBar keeps compact brand title non-truncated (shrink-0) at 375px x 19px
    expect(topBarSrc).toContain('shrink-0 whitespace-nowrap');
    expect(topBarSrc).not.toContain(
      '<span className="min-w-0 truncate text-sm font-bold tracking-tight text-slate-900 sm:hidden dark:text-slate-100">',
    );

    // 4. LIC-V26-01: SIL OFL 1.1 license bundled and attributed in README
    const oflPath = path.join(process.cwd(), 'public/fonts/BIZUDPGothic-OFL.txt');
    expect(fs.existsSync(oflPath)).toBe(true);
    const oflText = fs.readFileSync(oflPath, 'utf8');
    expect(oflText).toContain('SIL OPEN FONT LICENSE');
    expect(readmeSrc).toContain('BIZ UDPGothic');
    expect(readmeSrc).toContain('SIL OFL 1.1');
  });

  it('[E2E-SEED-01] syntheticDemoSeed は exact: true で新規作成ボタンを押下し、visual-smoke は setup 成功時のみ cleanup を実行して未記録化を防ぐ', () => {
    const seedSrc = read('e2e/helpers/syntheticDemoSeed.ts');
    const e2eSrc = read('e2e/visual-smoke.e2e.ts');

    // 1. create-case must never use partial-match getByRole('button', { name: '新規作成' }) without exact: true
    expect(seedSrc).not.toContain("getByRole('button', { name: '新規作成' })");
    expect(seedSrc).toContain("getByRole('button', { name: '新規作成', exact: true })");

    // 2. runVisualCaptureCase must track setupSucceeded so failed beforeSetup/setup never hangs in cleanup
    expect(e2eSrc).toContain('let setupSucceeded = false;');
    expect(e2eSrc).toContain('setupSucceeded = true;');
    expect(e2eSrc).toContain('if (setupSucceeded && params.cleanup)');
    expect(e2eSrc).toContain("await page.keyboard.press('Escape').catch(() => undefined);");
  });

  // --------------------------------------------------------------------------
  // Phase 7 White-Box Falsification (2nd Remand — WB-V26-12)
  // --------------------------------------------------------------------------
  it('[White-Box Falsification] WB-V26-12: visualReportBuilder の0件/全28件Pass/未知ID混入境界と、全 UiDropdownMenu の label-content-name-mismatch ゼロを機械保証する', () => {
    const makePass = (id: string): VisualCaseRecordV2 => ({
      id,
      title: `画面 ${id}`,
      category: 'standalone',
      route: '/',
      viewport: { width: 1280, height: 800 },
      theme: 'light',
      fontSize: 'md',
      image: `${id}.png`,
      relativePath: `latest/${id}.png`,
      publicUrl: null,
      status: 'pass',
      errors: [],
      metrics: EMPTY_QUALITY_METRICS,
    });
    const baseMeta = {
      generatedAt: '2026-12-31T00:00:00.000Z',
      commitSha: 'testsha',
      runId: '2',
      runNumber: '2',
      repository: 'jakenjarvis/ShokoBan',
      baseUrl: null,
    };

    // 1. Zero records vs 3 expected -> unexecuted=3, allPassed=false
    const zeroManifest = buildVisualManifestV2([], {
      ...baseMeta,
      expectedCaseIds: ['a', 'b', 'c'],
    });
    expect(zeroManifest.summary.expectedTotal).toBe(3);
    expect(zeroManifest.summary.executed).toBe(0);
    expect(zeroManifest.summary.unexecuted).toBe(3);
    expect(zeroManifest.summary.allPassed).toBe(false);
    expect(buildVisualGalleryHtml(zeroManifest)).toContain('class="fail-pin"');

    // 2. Spoofed extra unknown ID cannot satisfy missing expected ID
    const spoofManifest = buildVisualManifestV2([makePass('a'), makePass('b'), makePass('extra')], {
      ...baseMeta,
      expectedCaseIds: ['a', 'b', 'c'],
    });
    expect(spoofManifest.summary.unexecuted).toBe(1);
    expect(spoofManifest.summary.unexecutedCaseIds).toEqual(['c']);
    expect(spoofManifest.summary.allPassed).toBe(false);

    // 3. Exact 3/3 pass -> allPassed=true and ok-band rendered
    const fullManifest = buildVisualManifestV2([makePass('a'), makePass('b'), makePass('c')], {
      ...baseMeta,
      expectedCaseIds: ['a', 'b', 'c'],
    });
    expect(fullManifest.summary.expectedTotal).toBe(3);
    expect(fullManifest.summary.executed).toBe(3);
    expect(fullManifest.summary.unexecuted).toBe(0);
    expect(fullManifest.summary.allPassed).toBe(true);
    const okHtml = buildVisualGalleryHtml(fullManifest);
    expect(okHtml).toContain('class="ok-band"');
    expect(okHtml).not.toContain('class="fail-pin"');

    // 4. Exhaustive scan of src/components/**/*.tsx: zero UiDropdownMenu label-content-name-mismatch
    const walkTsx = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory() && entry.name !== '__tests__') {
          out.push(...walkTsx(full));
        } else if (entry.isFile() && full.endsWith('.tsx')) {
          out.push(full);
        }
      }
      return out;
    };
    const mismatches: string[] = [];
    for (const filePath of walkTsx(path.join(process.cwd(), 'src/components'))) {
      const src = fs.readFileSync(filePath, 'utf8');
      for (const match of src.matchAll(/<UiDropdownMenu[\s\S]*?\/>/g)) {
        const block = match[0];
        const lbl = block.match(/triggerLabel="([^"]+)"/)?.[1];
        const aria = block.match(/triggerAriaLabel="([^"]+)"/)?.[1];
        if (lbl && aria && !aria.includes(lbl)) {
          mismatches.push(`${path.relative(process.cwd(), filePath)}: ${lbl} !⊂ ${aria}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // Phase 7 White-Box Falsification (3rd Remand — WB-V26-13)
  // --------------------------------------------------------------------------
  it('[White-Box Falsification] WB-V26-13: 全 UiButton の静的 label-content-name-mismatch・全 <kbd> の aria-hidden="true"・全 E2E navigateUnifiedView ラベル実在性を機械攻撃検証する', () => {
    const walkTsx = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory() && entry.name !== '__tests__') {
          out.push(...walkTsx(full));
        } else if (entry.isFile() && full.endsWith('.tsx')) {
          out.push(full);
        }
      }
      return out;
    };

    const buttonMismatches: string[] = [];
    const exposedKbds: string[] = [];
    for (const filePath of walkTsx(path.join(process.cwd(), 'src/components'))) {
      const rel = path.relative(process.cwd(), filePath);
      const src = fs.readFileSync(filePath, 'utf8');

      // 1. Never place aria-hidden="true" on <kbd> (Biome lint/a11y/noAriaHiddenOnFocusable)
      for (const kbdMatch of src.matchAll(/<kbd\b([^>]*)>/g)) {
        if (kbdMatch[1].includes('aria-hidden="true"')) {
          exposedKbds.push(`${rel}: ${kbdMatch[0]}`);
        }
      }

      // 2. Every <UiButton> with static ariaLabel="..." and static visible text (excluding typographic "Aa" glyph) must contain visible text in ariaLabel
      for (const btnMatch of src.matchAll(/<UiButton\b([\s\S]*?)<\/UiButton>/g)) {
        const blk = btnMatch[0];
        const ariaMatch = blk.match(/\bariaLabel="([^"]+)"/);
        if (!ariaMatch) continue;
        let depth = 0;
        let inStr: string | null = null;
        let openEnd = -1;
        for (let i = 9; i < blk.length; i++) {
          const c = blk[i];
          if (inStr) {
            if (c === inStr && blk[i - 1] !== '\\') inStr = null;
            continue;
          }
          if (c === '"' || c === "'" || c === '`') {
            inStr = c;
            continue;
          }
          if (c === '{') depth++;
          else if (c === '}') depth--;
          else if (c === '>' && depth === 0) {
            openEnd = i;
            break;
          }
        }
        if (openEnd < 0) continue;
        const visibleText = blk
          .slice(openEnd + 1, -'</UiButton>'.length)
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (
          visibleText &&
          !visibleText.includes('{') &&
          visibleText !== 'Aa' &&
          !ariaMatch[1].includes(visibleText)
        ) {
          buttonMismatches.push(`${rel}: "${visibleText}" !⊂ "${ariaMatch[1]}"`);
        }
      }
    }

    expect(exposedKbds).toEqual([]);
    expect(buttonMismatches).toEqual([]);

    // 3. Every navigateUnifiedView(..., '<label>') in e2e/ must exist verbatim in workspaceFlowAndWindowPolicy.ts
    const policySrc = read('src/domain/config/workspaceFlowAndWindowPolicy.ts');
    const validLabels = new Set([...policySrc.matchAll(/label:\s*'([^']+)'/g)].map((m) => m[1]));
    const missingNavLabels: string[] = [];
    for (const e2eFile of ['e2e/visual-smoke.e2e.ts', 'e2e/helpers/syntheticDemoSeed.ts']) {
      const e2eSrc = read(e2eFile);
      for (const m of e2eSrc.matchAll(/navigateUnifiedView\([^,]+,\s*'([^']+)'/g)) {
        if (!validLabels.has(m[1])) {
          missingNavLabels.push(`${e2eFile}: ${m[1]}`);
        }
      }
    }
    expect(missingNavLabels).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // Phase 5 Red (4th Remand — commit e176a6b / Run 53244709570全18件＋実PNG2件是正)
  // --------------------------------------------------------------------------
  it('[A11Y-V26-03] UiIconButton/UiDropdownMenu 数値バッジ・サイドバー副題・コントラスト4箇所・年表SVG nested-interactive を機械保証する', () => {
    const uiBtnSrc = read('src/components/primitives/UiButton.tsx');
    const uiDropdownSrc = read('src/components/primitives/UiDropdownMenu.tsx');
    const shellSrc = read('src/components/AppShell.tsx');
    const aiLawSrc = read('src/components/AiAndLawView.tsx');
    const outputSrc = read('src/components/OutputAndShareView.tsx');
    const libSettingsSrc = read('src/components/LibrarySettingsGuideView.tsx');
    const aiPanelSrc = read('src/components/AiConsultantPanel.tsx');
    const timelineSrc = read('src/components/pure/TimelinePerspectiveView.tsx');

    // 1. Decorative badgeCount spans in UiIconButton & UiDropdownMenu must carry aria-hidden="true"
    expect(uiBtnSrc).toMatch(/<span[^>]*data-ui-badge-count="true"[^>]*aria-hidden="true"/);
    expect(uiDropdownSrc).toMatch(
      /showBadge\s*\?\s*\(\s*<span[^>]*aria-hidden="true"[^>]*>\s*\{badgeCount\}/,
    );

    // 2. AppShell sidebar brand subtitle must be aria-hidden="true" so visible label '証拠番' is a substring of ariaLabel '証拠番トップへ戻る'
    expect(shellSrc).toMatch(
      /<span[^>]*aria-hidden="true"[^>]*>\s*ゼロ知識E2EE 証拠整理\s*<\/span>/,
    );

    // 3. Contrast fixes on AiAndLawView, OutputAndShareView, LibrarySettingsGuideView, AiConsultantPanel, TimelinePerspectiveView
    expect(aiLawSrc).not.toContain("active ? 'text-sky-200 dark:text-slate-800'");
    expect(outputSrc).not.toContain("active ? 'text-sky-200 dark:text-slate-800'");
    expect(libSettingsSrc).not.toContain(
      '<span className="font-mono text-[11px] text-slate-500">\n                上部ヘッダーからもパス入力なしで切替可能',
    );
    expect(aiPanelSrc).not.toContain(
      '<div className="flex items-center justify-between text-[10px] text-slate-400">',
    );
    expect(timelineSrc).not.toContain(
      '<span style={{ color: themeTokens.mutedText }}>\n                    {!zoomRange',
    );

    // 4. Interactive timeline SVG must not use role="img" (nested-interactive) or role="group" (Biome useSemanticElements), and must carry <title>
    expect(timelineSrc).not.toMatch(
      /<svg[\s\S]*?role="(?:img|group)"[\s\S]*?aria-label="スイムレーン＋期間バー時系列タイムライン"/,
    );
    expect(timelineSrc).toContain('<title>スイムレーン＋期間バー時系列タイムライン</title>');
  });

  it('[UI-V26-03 / E2E-DRAWER-01] モバイル検索 hidden 競合解消・左サイドバー事案切替ボタン幅収容・UiSheetTabBar 単一スクロール・モバイルドロワー可視セレクタを保証する', () => {
    const shellSrc = read('src/components/AppShell.tsx');
    const uiDropdownSrc = read('src/components/primitives/UiDropdownMenu.tsx');
    const sheetTabBarSrc = read('src/components/primitives/UiSheetTabBar.tsx');
    const e2eSrc = read('e2e/visual-smoke.e2e.ts');
    const seedSrc = read('e2e/helpers/syntheticDemoSeed.ts');

    // 1. Desktop & mobile search triggers in AppShell center zone must wrap visibility classes on plain <div>s (never collide hidden with UiButton's inline-flex)
    const centerZone =
      shellSrc.match(/data-header-zone="center"[\s\S]*?data-header-zone="right"/)?.[0] ?? '';
    expect(centerZone).toContain('className="hidden md:flex w-full max-w-md"');
    expect(centerZone).toContain('className="md:hidden"');
    expect(centerZone).not.toContain('hidden md:inline-flex');

    // 2. UiPopoverPanel container must never exceed parent width, and sidebar switcher must constrain width inside w-64
    expect(uiDropdownSrc).toContain('className="relative inline-flex max-w-full"');
    expect(shellSrc).toContain('[&>*:first-child]:flex [&>*:first-child]:w-full');

    // 3. UiSheetTabBar must use a single shared horizontal scroll container (no competing overflow-x-auto between persistent & page-tabs)
    expect(sheetTabBarSrc).not.toMatch(/data-sheet-zone="persistent"[\s\S]{0,160}overflow-x-auto/);
    expect(sheetTabBarSrc).not.toMatch(/data-sheet-zone="page-tabs"[\s\S]{0,120}overflow-x-auto/);
    expect(sheetTabBarSrc).toMatch(
      /aria-label="シートおよびページタブバー"[\s\S]{0,260}overflow-x-auto/,
    );

    // 4. E2E mobile drawer selectors must target [data-testid="mobile-sidebar-drawer"] so hidden desktop <aside> <nav> is never matched
    expect(e2eSrc).toContain(
      '[data-testid="mobile-sidebar-drawer"] nav[aria-label="統合サイドバーナビゲーション"]',
    );
    expect(seedSrc).toContain(
      '[data-testid="mobile-sidebar-drawer"] nav[aria-label="統合サイドバーナビゲーション"]',
    );
  });

  // --------------------------------------------------------------------------
  // Phase 7 White-Box Falsification (4th Remand — WB-V26-14)
  // --------------------------------------------------------------------------
  it('[White-Box Falsification] WB-V26-14: 金庫セキュリティ節のダーク未対応 text-slate-500 残存・法令/出力画面のライト低コントラスト text-slate-400・相関図対話SVG role="img" を全数攻撃検証する', () => {
    // 1. Zero bare text-slate-500 without dark:text- in LibrarySettingsGuideView showVaultSecuritySection
    const libSrc = read('src/components/LibrarySettingsGuideView.tsx');
    const secIdx = libSrc.indexOf('showVaultSecuritySection &&');
    expect(secIdx).toBeGreaterThan(-1);
    const vaultSec = libSrc.slice(secIdx);
    const bareDarkSlate500 = [...vaultSec.matchAll(/className="[^"]*text-slate-500[^"]*"/g)]
      .map((m) => m[0])
      .filter((cls) => !cls.includes('dark:text-'));
    expect(bareDarkSlate500).toEqual([]);

    // 2. Zero bare text-slate-400 on text labels in AiAndLawView & OutputAndShareView
    const bareLightSlate400: string[] = [];
    for (const rel of [
      'src/components/AiAndLawView.tsx',
      'src/components/OutputAndShareView.tsx',
    ]) {
      const src = read(rel);
      for (const m of src.matchAll(/className="[^"]*text-slate-400[^"]*"/g)) {
        const cls = m[0];
        if (
          !cls.includes('dark:text-') &&
          !cls.includes('placeholder:') &&
          !cls.includes('w-3') &&
          !cls.includes('w-4') &&
          !cls.includes('h-3') &&
          !cls.includes('h-4')
        ) {
          bareLightSlate400.push(`${rel}: ${cls}`);
        }
      }
    }
    expect(bareLightSlate400).toEqual([]);

    // 3. Zero interactive <svg role="img"|"group"> in ActorRelationPerspectiveView & TimelinePerspectiveView
    for (const rel of [
      'src/components/pure/TimelinePerspectiveView.tsx',
      'src/components/pure/ActorRelationPerspectiveView.tsx',
    ]) {
      const src = read(rel);
      expect(src).not.toMatch(/<svg[\s\S]{0,160}role="(?:img|group)"/);
    }
  });

  // --------------------------------------------------------------------------
  // Phase 5 Red (5th Remand — commit 2dc5be0 / Run 53246753583: WCAG 2.5.3 label-content-name-mismatch 根絶)
  // --------------------------------------------------------------------------
  it('[A11Y-V26-04] WCAG 2.5.3 label-content-name-mismatch（axe curateTokens＋連続一致）を全8箇所で機械保証する', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { UiIconButton } = await import('../primitives/UiButton');
    const { UiDropdownMenu } = await import('../primitives/UiDropdownMenu');

    const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
    const curateTokens = (input: string): string[] => {
      let text = input.toLowerCase().normalize('NFKD');
      let prev = '';
      while (text !== prev) {
        prev = text;
        text = text.replace(/\([^()]*\)/g, '');
      }
      text = text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      const tokens: string[] = [];
      for (const seg of segmenter.segment(text)) {
        if (seg.isWordLike) tokens.push(seg.segment);
      }
      return tokens;
    };
    const isLabelContainedInName = (visibleText: string, accessibleName: string): boolean => {
      const labelTokens = curateTokens(visibleText);
      if (labelTokens.length === 0) return true;
      const nameTokens = curateTokens(accessibleName);
      for (let i = 0; i <= nameTokens.length - labelTokens.length; i += 1) {
        let matched = true;
        for (let j = 0; j < labelTokens.length; j += 1) {
          if (nameTokens[i + j] !== labelTokens[j]) {
            matched = false;
            break;
          }
        }
        if (matched) return true;
      }
      return false;
    };
    const extractAriaLabel = (html: string): string =>
      html.match(/aria-label="([^"]+)"/)?.[1] ?? '';

    // 1. UiIconButton with badgeCount > 0 must include unparenthesized badgeCount in aria-label
    const bellHtml = renderToStaticMarkup(
      <UiIconButton
        variant="accent"
        size="sm"
        badgeCount={1}
        ariaLabel="メッセージ通知エリアの表示切替"
        icon={<span>B</span>}
        onClick={() => undefined}
      />,
    );
    const bellAcc = extractAriaLabel(bellHtml);
    expect(isLabelContainedInName('1', bellAcc), `bell aria-label="${bellAcc}"`).toBe(true);

    // 2. UiDropdownMenu with badgeCount > 0 (e.g. ツール 1) must contain contiguous "ツール 1" in aria-label
    const toolsHtml = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="ツール"
        triggerAriaLabel="一覧・監査・出力ツールを開く"
        triggerVariant="secondary"
        triggerSize="sm"
        badgeCount={1}
        items={[{ id: 'a', label: 'A', onSelect: () => undefined }]}
        placement="bottom-end"
        layer="middle"
      />,
    );
    const toolsAcc = extractAriaLabel(toolsHtml);
    expect(isLabelContainedInName('ツール 1', toolsAcc), `tools aria-label="${toolsAcc}"`).toBe(
      true,
    );

    // 3. UiDropdownMenu with dynamic triggerLabel not inside triggerAriaLabel (e.g. 浮動 / ウィンドウ配置)
    const placementHtml = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="浮動"
        triggerAriaLabel="ウィンドウ配置"
        triggerVariant="secondary"
        triggerSize="sm"
        items={[{ id: 'float', label: '浮動', onSelect: () => undefined }]}
        placement="bottom-end"
        layer="middle"
      />,
    );
    const placementAcc = extractAriaLabel(placementHtml);
    expect(
      isLabelContainedInName('浮動', placementAcc),
      `placement aria-label="${placementAcc}"`,
    ).toBe(true);

    // 4. AppShell sidebar brand button & expanded workspace switcher must not override visible text with mismatched ariaLabel
    const shellSrc = read('src/components/AppShell.tsx');
    expect(shellSrc).toContain("ariaLabel={collapsed ? '証拠番トップへ戻る' : undefined}");
    expect(shellSrc).not.toMatch(/fullWidth\s*\n\s*ariaLabel="ワークスペースを切り替え・管理"/);

    // 5. UnifiedInteractiveCanvasViewport zoom reset button must include dynamic zoomPercent in ariaLabel
    const viewportSrc = read('src/components/pure/UnifiedInteractiveCanvasViewport.tsx');
    expect(viewportSrc).toContain('ariaLabel={`${zoomPercent}% 倍率を100%へ戻す`}');

    // 6. TimelinePerspectiveView event & uncertainty band <g role="button"> must include dateText/rangeLabel without parenthetical stripping
    const timelineSrc = read('src/components/pure/TimelinePerspectiveView.tsx');
    expect(timelineSrc).toContain('aria-label={`${dateText} ${ev.item.title} を選択`}');
    expect(timelineSrc).toContain('aria-label={`${band.item.title} ${band.rangeLabel} を選択`}');

    // 7. ActorRelationPerspectiveView org-chart node <g role="button"> must include roleLabel/kindLabel and must not nest collapse <text role="button"> inside <g role="button">
    const actorSrc = read('src/components/pure/ActorRelationPerspectiveView.tsx');
    expect(actorSrc).toContain(
      'aria-label={`${node.displayName} ${node.roleLabel} ${node.kindLabel} を選択`}',
    );
    expect(actorSrc).not.toMatch(
      /aria-label=\{`\$\{node\.displayName\}[\s\S]{0,1800}<text[\s\S]{0,300}role="button"[\s\S]{0,400}<\/g>/,
    );

    // 8. MultiEdgeSvgLayer <g role="button"> must include displayLabel when truncated
    const edgeSrc = read('src/components/pure/MultiEdgeSvgLayer.tsx');
    expect(edgeSrc).toMatch(
      /aria-label=\{\s*edge\.displayLabel === edge\.fullLabel\s*\?\s*edge\.fullLabel\s*:\s*`\$\{edge\.displayLabel\} \$\{edge\.fullLabel\}`\s*\}/,
    );
  });

  // --------------------------------------------------------------------------
  // Phase 7 White-Box Falsification (5th Remand — WB-V26-15)
  // --------------------------------------------------------------------------
  it('[White-Box Falsification] WB-V26-15: UiIconButton / UiDropdownMenu の境界値（0 / NaN / 空ラベル / 動的ラベル / 複数桁バッジ）と qualityMetrics 複数ノード報告を攻撃検証する', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { UiIconButton } = await import('../primitives/UiButton');
    const { UiDropdownMenu } = await import('../primitives/UiDropdownMenu');

    // 1. UiIconButton boundary values: 0 / NaN / undefined must NOT pollute aria-label, positive integers MUST appear without parentheses
    for (const invalidCount of [undefined, 0, -5, Number.NaN]) {
      const html = renderToStaticMarkup(
        <UiIconButton
          variant="ghost"
          size="sm"
          badgeCount={invalidCount}
          ariaLabel="通知切替"
          icon={<span>N</span>}
          onClick={() => undefined}
        />,
      );
      expect(html, `badgeCount=${String(invalidCount)}`).toContain('aria-label="通知切替"');
    }
    const multiDigitHtml = renderToStaticMarkup(
      <UiIconButton
        variant="ghost"
        size="sm"
        badgeCount={42}
        ariaLabel="通知切替"
        icon={<span>N</span>}
        onClick={() => undefined}
      />,
    );
    expect(multiDigitHtml).toContain('aria-label="通知切替 42"');

    // 2. UiDropdownMenu boundary values: empty triggerLabel, zero badge, dynamic triggerLabel, multi-digit badge
    const emptyLabelWithBadge = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel=""
        triggerAriaLabel="操作メニュー"
        triggerVariant="ghost"
        triggerSize="sm"
        badgeCount={3}
        items={[{ id: 'x', label: 'X', onSelect: () => undefined }]}
        placement="bottom-end"
        layer="middle"
      />,
    );
    expect(emptyLabelWithBadge).toContain('aria-label="操作メニュー 3"');

    const zeroBadgeDropdown = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="ツール"
        triggerAriaLabel="一覧・監査・出力ツールを開く"
        triggerVariant="secondary"
        triggerSize="sm"
        badgeCount={0}
        items={[{ id: 'x', label: 'X', onSelect: () => undefined }]}
        placement="bottom-end"
        layer="middle"
      />,
    );
    expect(zeroBadgeDropdown).toContain('aria-label="一覧・監査・出力ツールを開く"');

    const rightDockDropdown = renderToStaticMarkup(
      <UiDropdownMenu
        triggerLabel="右ドック"
        triggerAriaLabel="ウィンドウ配置"
        triggerVariant="secondary"
        triggerSize="sm"
        items={[{ id: 'dock-right', label: '右ドック', onSelect: () => undefined }]}
        placement="bottom-end"
        layer="middle"
      />,
    );
    expect(rightDockDropdown).toContain('aria-label="右ドック ウィンドウ配置"');

    // 3. qualityMetrics must report up to 5 failing node targets & total node count per axe violation
    const qmSrc = read('e2e/helpers/qualityMetrics.ts');
    expect(qmSrc).toContain('violation.nodes\n          .slice(0, 5)');
    expect(qmSrc).toContain('(${violation.nodes.length} nodes)');
  });

  // --------------------------------------------------------------------------
  // Phase 5 Red (6th Phase 10 NG Remand — commit 086cc25 E2E sheet carryover)
  // --------------------------------------------------------------------------
  it('[E2E-SHEET-01] visual-smoke.e2e.ts が関係マップシートを明示復帰・有効化し、モーダレス窓の閉じるボタンを専用フレーム配下で確実に操作する', () => {
    const e2eSrc = read('e2e/visual-smoke.e2e.ts');

    // Helper must activate the persistent 関係マップ sheet tab and verify ノードを追加 trigger visibility
    expect(e2eSrc).toContain('async function ensureRelationMapSheetActive(page: Page)');
    expect(e2eSrc).toContain(
      'nav[aria-label="シートおよびページタブバー"] [data-sheet-zone="persistent"]',
    );
    expect(e2eSrc).toContain("getByRole('button', { name: '関係マップ', exact: true })");

    // workspace-demo-timeline-pc-light must restore 関係マップ in cleanup so later cases never inherit スイムレーン年表
    const timelineBlock = e2eSrc.slice(
      e2eSrc.indexOf("test('workspace-demo-timeline-pc-light'"),
      e2eSrc.indexOf("test('workspace-demo-evidence-pc-light'"),
    );
    expect(timelineBlock).toContain('cleanup:');
    expect(timelineBlock).toContain('await ensureRelationMapSheetActive(p);');

    // overlay-modeless-editor-pc-light must activate 関係マップ in setup and close section[data-modeless-window="true"] exact close button in cleanup
    const modelessBlock = e2eSrc.slice(
      e2eSrc.indexOf("test('overlay-modeless-editor-pc-light'"),
      e2eSrc.indexOf("test('overlay-header-dropdown-pc-light'"),
    );
    expect(modelessBlock).toContain('await ensureRelationMapSheetActive(p);');
    expect(modelessBlock).toContain('section[data-modeless-window="true"]');
    expect(modelessBlock).toContain("getByRole('button', { name: '閉じる', exact: true })");
  });

  // --------------------------------------------------------------------------
  // Phase 7 White-Box Falsification (6th Remand — WB-V26-16)
  // --------------------------------------------------------------------------
  it('[White-Box Falsification] WB-V26-16: visual-smoke.e2e.ts 全28件の ORDERED_CASE_IDS 1対1整合・共有ページ状態復帰・全overlayクリーンアップ・空catchゼロを機械攻撃検証する', () => {
    const e2eSrc = read('e2e/visual-smoke.e2e.ts');

    // 1. ORDERED_CASE_IDS must match the exact 28 test('<id>', ...) declarations 1-to-1 in order with zero duplicates
    const orderedMatch = e2eSrc.match(
      /const ORDERED_CASE_IDS:\s*readonly string\[\]\s*=\s*\[([\s\S]*?)\];/,
    );
    expect(orderedMatch).not.toBeNull();
    const orderedIds = [...(orderedMatch?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const declaredTestIds = [...e2eSrc.matchAll(/\btest\('([^']+)',\s*async/g)].map((m) => m[1]);

    expect(orderedIds.length).toBe(28);
    expect(new Set(orderedIds).size).toBe(28);
    expect(declaredTestIds).toEqual(orderedIds);

    // Slice out shared-page suite (Categories B/C/D: 18 tests)
    const sharedSuiteStart = e2eSrc.indexOf(
      "test.describe('Categories B/C/D: Unlocked Synthetic Demo Workspace & Quality'",
    );
    expect(sharedSuiteStart).toBeGreaterThan(-1);
    const sharedSuiteSrc = e2eSrc.slice(sharedSuiteStart);
    const sharedTestMatches = [...sharedSuiteSrc.matchAll(/\btest\('([^']+)',\s*async/g)];
    expect(sharedTestMatches.length).toBe(18);

    const sharedBlocks = sharedTestMatches.map((m, idx) => {
      const start = m.index ?? 0;
      const end =
        idx + 1 < sharedTestMatches.length
          ? (sharedTestMatches[idx + 1]?.index ?? sharedSuiteSrc.length)
          : sharedSuiteSrc.length;
      return { id: m[1] as string, body: sharedSuiteSrc.slice(start, end) };
    });

    // 2. Every shared-page test that switches theme to dark or fontSize to lg must restore light/md in cleanup
    for (const blk of sharedBlocks) {
      const mutatesDisplay =
        blk.body.includes("theme: 'dark'") || blk.body.includes("fontSize: 'lg'");
      if (mutatesDisplay) {
        const cleanupIdx = blk.body.indexOf('cleanup:');
        expect(
          cleanupIdx,
          `${blk.id} missing cleanup for dark/lg display settings`,
        ).toBeGreaterThan(-1);
        const cleanupBody = blk.body.slice(cleanupIdx);
        expect(cleanupBody, `${blk.id} cleanup must restore light/md display settings`).toContain(
          "setWorkspaceDisplaySettings(p, 'light', 'md')",
        );
      }
    }

    // 3. Every non-final shared-page mobile test (width: 375) must restore PC viewport 1280x800 in cleanup
    for (const blk of sharedBlocks.slice(0, -1)) {
      if (blk.body.includes('width: 375')) {
        const cleanupIdx = blk.body.indexOf('cleanup:');
        expect(cleanupIdx, `${blk.id} missing cleanup for mobile viewport`).toBeGreaterThan(-1);
        expect(
          blk.body.slice(cleanupIdx),
          `${blk.id} cleanup must restore 1280x800 viewport`,
        ).toContain('setViewportSize({ width: 1280, height: 800 })');
      }
    }

    // 4. Every overlay case in shared suite must have a cleanup block
    for (const blk of sharedBlocks) {
      if (blk.body.includes("category: 'overlay'")) {
        expect(blk.body, `${blk.id} overlay test must define cleanup`).toContain('cleanup:');
      }
    }

    // 5. All relation-map dependent overlay/pseudonym cases must explicitly invoke ensureRelationMapSheetActive(p) in setup
    for (const targetId of [
      'overlay-ai-consultant-pc-light',
      'overlay-global-search-pc-light',
      'overlay-modeless-editor-pc-light',
      'quality-live-pseudonym-pc-light',
    ]) {
      const found = sharedBlocks.find((b) => b.id === targetId);
      expect(found, `missing test block ${targetId}`).toBeDefined();
      const setupPart = found?.body.slice(
        found.body.indexOf('setup:'),
        found.body.includes('cleanup:') ? found.body.indexOf('cleanup:') : undefined,
      );
      expect(setupPart, `${targetId} setup must activate 関係マップ sheet`).toContain(
        'await ensureRelationMapSheetActive(p);',
      );
    }

    // 6. Zero empty catch blocks across E2E harness files (ENGINEERING_PRINCIPLES.md §3.4)
    for (const rel of [
      'e2e/visual-smoke.e2e.ts',
      'e2e/helpers/syntheticDemoSeed.ts',
      'e2e/helpers/qualityMetrics.ts',
    ]) {
      const src = read(rel);
      expect(src, `${rel} contains empty .catch(() => {})`).not.toMatch(
        /\.catch\(\(\)\s*=>\s*\{\s*\}\)/,
      );
      expect(src, `${rel} contains empty catch {}`).not.toMatch(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/);
    }
  });

  // --------------------------------------------------------------------------
  // Phase 5 Red (7th Phase 10 NG Remand — commit e5510b5 28/28 real-PNG audit)
  // --------------------------------------------------------------------------
  it('[UI-V26-04] 関係マップのノードカードが max-w-full で幅潰れしないこと、モバイル通知ドックが flex-wrap で折り返し上部余白を確保することを保証する', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { CanvasNodeCardAndOnNodeMenu } = await import('../pure/CanvasNodeCardAndOnNodeMenu');
    const { UiGlobalMessageDock } = await import('../primitives/UiGlobalMessageDock');

    // 1. CanvasNodeCardAndOnNodeMenu outer <article> must NOT carry max-w-full (which collapses width to 0px inside absolute 0-width transform layer)
    const cardHtml = renderToStaticMarkup(
      <CanvasNodeCardAndOnNodeMenu
        node={{
          nodeId: 'N-1',
          refId: 'EVT-001',
          kind: 'fact',
          kindLabel: '出来事',
          title: '退去立会い合意',
          summaryText: '詳細メモ',
          dateLabel: '2026-04-01',
          x: 40,
          y: 80,
          widthPx: 260,
          isSelected: false,
          isHighlighted: false,
          isDimmed: false,
          isMissingBacking: false,
          involvedActors: [],
          connectionCount: 0,
          unresolvedFlagCount: 0,
        }}
        activeUtilityWindowKinds={[]}
        onSelectNode={() => undefined}
        onDoubleClickNode={() => undefined}
        onLaunchUtilityWindow={() => undefined}
        onClickActorBadge={() => undefined}
      />,
    );
    const articleTagMatch = cardHtml.match(/<article\b[^>]*>/);
    expect(articleTagMatch).not.toBeNull();
    expect(articleTagMatch?.[0]).toContain('width:260px');
    expect(articleTagMatch?.[0]).not.toContain('max-w-full');

    // 2. UiGlobalMessageDock expanded message row must allow flex-wrap with readable minimum text width so 375px x 19px never squeezes text to 1-char column
    const dockHtml = renderToStaticMarkup(
      <UiGlobalMessageDock
        messages={[
          {
            id: 'pii-1',
            tone: 'warn',
            text: '残存PII警告: 仮名辞書未登録の個人情報パターンを 2 件検出しました（種別: postal-code）。',
            actionLabel: '仮名ルール横断管理へ追加',
            onAction: () => undefined,
            dismissible: false,
          },
        ]}
        mode="expanded"
        onChangeMode={() => undefined}
        onDismissMessage={() => undefined}
        onDismissAll={() => undefined}
        sidebarInsetPx={0}
      />,
    );
    expect(dockHtml).toContain('flex min-h-[44px] flex-wrap items-center justify-between');
    expect(dockHtml).toContain('min-w-[160px]');

    // 3. AppShell messageDockOffsetClass must reserve mobile-safe top padding when expanded (preventing overlap over UiCommandBar at 375x812 19px)
    const shellSrc = read('src/components/AppShell.tsx');
    expect(shellSrc).toContain('pt-[124px] md:pt-[72px]');
    expect(shellSrc).toContain('pt-[128px] md:pt-[112px]');

    // 4. qualityMetrics.ts must flag crushed canvas node cards (< 100px width) as M-01 defect
    const qmSrc = read('e2e/helpers/qualityMetrics.ts');
    expect(qmSrc).toContain('article[data-canvas-node="true"]');
  });

  // --------------------------------------------------------------------------
  // Phase 7 White-Box Falsification (7th Remand — Canvas Node Width & Mobile Dock Boundaries)
  // --------------------------------------------------------------------------
  it('[WB-V26-17] ノードカード境界幅(180/260/420px)・内側折り返し保護・通知ドック各モード/複数件/XSS無害化・E2E offsetWidth 非ズーム依存計測を敵対的に検証する', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { CanvasNodeCardAndOnNodeMenu } = await import('../pure/CanvasNodeCardAndOnNodeMenu');
    const { UiGlobalMessageDock } = await import('../primitives/UiGlobalMessageDock');

    // 1. CanvasNodeCardAndOnNodeMenu boundary widths: outer <article> never carries max-w-full, while inner title retains overflow-hidden + [overflow-wrap:anywhere]
    for (const widthPx of [180, 260, 420]) {
      const html = renderToStaticMarkup(
        <CanvasNodeCardAndOnNodeMenu
          node={{
            nodeId: `N-${widthPx}`,
            refId: 'EVT-999',
            kind: 'fact',
            kindLabel: '出来事',
            title: '超長文連続無空白テストタイトルABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
            summaryText: '詳細説明テキスト',
            dateLabel: '2026-05-01',
            x: 120,
            y: 240,
            widthPx,
            isSelected: widthPx === 260,
            isHighlighted: widthPx === 420,
            isDimmed: false,
            isMissingBacking: true,
            involvedActors: [{ actorId: 'ACT-1', displayName: '当事者A' }],
            connectionCount: 3,
            unresolvedFlagCount: 1,
          }}
          activeUtilityWindowKinds={['node-detail']}
          onSelectNode={() => undefined}
          onDoubleClickNode={() => undefined}
          onLaunchUtilityWindow={() => undefined}
          onClickActorBadge={() => undefined}
        />,
      );
      const articleTag = html.match(/<article\b[^>]*>/)?.[0] ?? '';
      expect(articleTag, `width=${widthPx}`).toContain(`width:${widthPx}px`);
      expect(articleTag, `width=${widthPx}`).not.toContain('max-w-full');
      expect(html, `width=${widthPx}`).toContain('overflow-hidden');
      expect(html, `width=${widthPx}`).toContain('[overflow-wrap:anywhere]');
    }

    // 2. UiGlobalMessageDock expanded multi-message + long CTA + XSS payload keeps flex-wrap, min-w-[160px], max-h-[108px], overflow-y-auto, and escapes HTML
    const multiExpandedHtml = renderToStaticMarkup(
      <UiGlobalMessageDock
        messages={[
          {
            id: 'm1',
            tone: 'warn',
            text: '<script>alert(1)</script>残存PII警告テスト',
            actionLabel: '仮名ルール横断管理へ追加（長ラベル確認）',
            onAction: () => undefined,
            dismissible: true,
          },
          {
            id: 'm2',
            tone: 'error',
            text: '同期エラー詳細',
            dismissible: true,
          },
        ]}
        mode="expanded"
        onChangeMode={() => undefined}
        onDismissMessage={() => undefined}
        onDismissAll={() => undefined}
        sidebarInsetPx={Number.NaN}
      />,
    );
    expect(multiExpandedHtml).toContain('max-h-[108px]');
    expect(multiExpandedHtml).toContain('overflow-y-auto');
    expect(multiExpandedHtml).toContain('flex-wrap');
    expect(multiExpandedHtml).toContain('min-w-[160px]');
    expect(multiExpandedHtml).toContain('left:0px');
    expect(multiExpandedHtml).toContain('すべて閉じる');
    expect(multiExpandedHtml).not.toContain('<script>alert(1)</script>');
    expect(multiExpandedHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    // 3. Collapsed mode keeps single-line truncate and hidden/empty returns empty markup
    const collapsedHtml = renderToStaticMarkup(
      <UiGlobalMessageDock
        messages={[{ id: 'c1', tone: 'info', text: '折りたたみ表示', dismissible: false }]}
        mode="collapsed"
        onChangeMode={() => undefined}
        onDismissMessage={() => undefined}
        onDismissAll={() => undefined}
        sidebarInsetPx={240}
      />,
    );
    expect(collapsedHtml).toContain('truncate');
    expect(collapsedHtml).toContain('left:240px');

    const hiddenHtml = renderToStaticMarkup(
      <UiGlobalMessageDock
        messages={[{ id: 'h1', tone: 'info', text: '非表示', dismissible: false }]}
        mode="hidden"
        onChangeMode={() => undefined}
        onDismissMessage={() => undefined}
        onDismissAll={() => undefined}
        sidebarInsetPx={0}
      />,
    );
    expect(hiddenHtml).toBe('');

    // 4. E2E crushed node card guard measures unscaled offsetWidth (immune to canvas zoom-out)
    const qmSrc = read('e2e/helpers/qualityMetrics.ts');
    expect(qmSrc).toContain('card.offsetWidth');
  });
});
