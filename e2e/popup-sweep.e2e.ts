import fs from 'node:fs';
import path from 'node:path';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import {
  collectAndEvaluateQualityMetrics,
  EMPTY_QUALITY_METRICS,
  measureAndEvaluateNonOverlap,
  measureAndEvaluatePopupM08,
  type QualityMetricsSnapshot,
} from './helpers/qualityMetrics';
import {
  createSyntheticVaultViaUi,
  navigateUnifiedView,
  seedSyntheticDemoCaseViaUi,
  setWorkspaceDisplaySettings,
} from './helpers/syntheticDemoSeed';
import {
  ALL_VISUAL_CASE_IDS,
  persistVisualRecordAndRebuildSite,
  resolvePublicBaseUrl,
  type VisualCaseCategory,
} from './helpers/visualReportBuilder';

interface PopupSweepMeta {
  readonly id: string;
  readonly title: string;
  readonly category: VisualCaseCategory;
  readonly route: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly theme: 'light' | 'dark';
  readonly fontSize: 'sm' | 'md' | 'lg';
}

interface PopupCheckAccumulator {
  checkCount: number;
  violationCount: number;
  violationSamples: string[];
  failures: string[];
}

const VISUAL_SITE_ROOT = path.resolve(process.cwd(), 'visual-site');
const LATEST_DIR = path.join(VISUAL_SITE_ROOT, 'latest');

function fontSizeKeyToPx(key: 'sm' | 'md' | 'lg'): 14 | 16 | 19 {
  if (key === 'sm') return 14;
  if (key === 'lg') return 19;
  return 16;
}

async function checkPopup(
  page: Page,
  acc: PopupCheckAccumulator,
  selector: string,
  options: {
    readonly label: string;
    readonly minWidthPx?: number;
    readonly minHeightPx?: number;
    readonly checkClosureAfter?: () => Promise<void>;
    readonly checkLingeringBackdrops?: boolean;
  },
): Promise<void> {
  acc.checkCount += 1;
  const result = await measureAndEvaluatePopupM08(page, selector, options);
  if (!result.ok) {
    acc.violationCount += result.failures.length;
    for (const f of result.failures) {
      acc.failures.push(f);
      if (acc.violationSamples.length < 10) {
        acc.violationSamples.push(f);
      }
    }
  }
}

async function checkNonOverlap(
  page: Page,
  acc: PopupCheckAccumulator,
  labelA: string,
  selectorA: string,
  labelB: string,
  selectorB: string,
): Promise<void> {
  acc.checkCount += 1;
  const result = await measureAndEvaluateNonOverlap(page, labelA, selectorA, labelB, selectorB);
  if (!result.ok && result.failure) {
    acc.violationCount += 1;
    acc.failures.push(result.failure);
    if (acc.violationSamples.length < 10) {
      acc.violationSamples.push(result.failure);
    }
  }
}

async function ensureRelationMapActive(page: Page): Promise<void> {
  await navigateUnifiedView(page, 'ノードキャンバス');
  const addNodeBtn = page.getByRole('button', { name: 'ノードを追加' }).first();
  if (!(await addNodeBtn.isVisible().catch(() => false))) {
    const relationMapTab = page
      .locator('nav[aria-label="シートおよびページタブバー"] [data-sheet-zone="persistent"]')
      .getByRole('button', { name: '関係マップ', exact: true })
      .first();
    if (await relationMapTab.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await relationMapTab.click();
      await page.waitForTimeout(250);
    }
  }
  await addNodeBtn.waitFor({ state: 'visible', timeout: 10_000 });
}

async function closeAllModelessWindows(page: Page): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    const frame = page.locator('section[data-modeless-window="true"]').first();
    if (!(await frame.isVisible().catch(() => false))) break;
    const closeBtn = frame.getByRole('button', { name: '閉じる', exact: true }).first();
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click();
    } else {
      await frame.focus().catch(() => undefined);
      await page.keyboard.press('Escape');
    }
    await page.waitForTimeout(150);
  }
}

async function runPopupSweepCase(params: {
  readonly page: Page;
  readonly meta: PopupSweepMeta;
  readonly beforeSetup?: (page: Page) => Promise<'ok' | { readonly skippedReason: string }>;
  readonly setupAndCheck: (page: Page, acc: PopupCheckAccumulator) => Promise<void>;
  readonly afterScreenshotVerifyAndCleanup?: (
    page: Page,
    acc: PopupCheckAccumulator,
  ) => Promise<void>;
}): Promise<void> {
  const { page, meta } = params;
  fs.mkdirSync(LATEST_DIR, { recursive: true });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];
  const failures: string[] = [];
  const acc: PopupCheckAccumulator = {
    checkCount: 0,
    violationCount: 0,
    violationSamples: [],
    failures: [],
  };
  let skippedReason: string | null = null;
  let metrics: QualityMetricsSnapshot = EMPTY_QUALITY_METRICS;

  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  };
  const onPageError = (err: Error) => {
    pageErrors.push(err.message);
  };
  const onResponse = (res: { url: () => string; status: () => number }) => {
    const url = res.url();
    if (url.startsWith('http://127.0.0.1:4173') && res.status() >= 400) {
      httpErrors.push(`${res.status()} ${url}`);
    }
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);

  const image = `${meta.id}.png`;
  const screenshotPath = path.join(LATEST_DIR, image);
  let setupSucceeded = false;

  try {
    if (params.beforeSetup) {
      const pre = await params.beforeSetup(page);
      if (pre !== 'ok') {
        skippedReason = pre.skippedReason;
        failures.push(pre.skippedReason);
      }
    }

    if (skippedReason === null) {
      await page.setViewportSize(meta.viewport);
      await params.setupAndCheck(page, acc);
      setupSucceeded = true;
      await page.waitForTimeout(200);

      const evaluation = await collectAndEvaluateQualityMetrics(page, {
        expectedTheme: meta.theme,
        expectedFontSizePx: fontSizeKeyToPx(meta.fontSize),
        isMobileViewport: meta.viewport.width <= 480,
        consoleErrors,
        pageErrors,
        httpErrors,
      });
      metrics = evaluation.metrics;
      failures.push(...evaluation.failures);
    }
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  } finally {
    let capturedImage = '';
    let capturedRelPath = '';
    if (skippedReason === null) {
      try {
        await page.screenshot({
          path: screenshotPath,
          fullPage: false,
        });
        capturedImage = image;
        capturedRelPath = `latest/${image}`;
      } catch (shotErr) {
        failures.push(
          `Screenshot capture failed: ${shotErr instanceof Error ? shotErr.message : String(shotErr)}`,
        );
      }

      if (setupSucceeded && params.afterScreenshotVerifyAndCleanup) {
        try {
          await params.afterScreenshotVerifyAndCleanup(page, acc);
        } catch (cleanErr) {
          failures.push(
            `Cleanup/Close check failed: ${cleanErr instanceof Error ? cleanErr.message : String(cleanErr)}`,
          );
        }
      } else if (!setupSucceeded) {
        await page.keyboard.press('Escape').catch(() => undefined);
      }
    }

    failures.push(...acc.failures);
    metrics = {
      ...metrics,
      popupCheckCount: acc.checkCount,
      popupViolationCount: acc.violationCount,
      popupViolationSamples: acc.violationSamples,
    };

    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    page.off('response', onResponse);

    const baseUrl = resolvePublicBaseUrl();
    persistVisualRecordAndRebuildSite(
      {
        id: meta.id,
        title: meta.title,
        category: meta.category,
        route: meta.route,
        viewport: meta.viewport,
        theme: meta.theme,
        fontSize: meta.fontSize,
        image: capturedImage,
        relativePath: capturedRelPath,
        publicUrl: baseUrl && capturedRelPath ? `${baseUrl}/${capturedRelPath}` : null,
        status: skippedReason !== null ? 'skipped' : failures.length === 0 ? 'pass' : 'fail',
        errors: failures,
        metrics,
      },
      ALL_VISUAL_CASE_IDS,
      VISUAL_SITE_ROOT,
    );
  }

  expect(failures, failures.join('\n')).toEqual([]);
}

// ============================================================================
// Standalone Popup Sweep (2 scenarios)
// ============================================================================
test.describe('Popup Sweep A: Standalone Top Bar Popovers', () => {
  test('popup-standalone-fontsize-pc-light', async ({ page }) => {
    await runPopupSweepCase({
      page,
      meta: {
        id: 'popup-standalone-fontsize-pc-light',
        title: '未解錠トップバー文字サイズポップオーバー（PC・ライト）',
        category: 'popup',
        route: '/',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await p.goto('/', { waitUntil: 'networkidle' });
        await p.getByTestId('landing-topbar-font-size-trigger').click();
        await p.waitForSelector('[data-testid="landing-topbar-font-size-panel"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[data-testid="landing-topbar-font-size-panel"]', {
          label: '未解錠文字サイズメニュー',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-testid="landing-topbar-font-size-panel"]', {
          label: '未解錠文字サイズメニュー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });

  test('popup-standalone-fontsize-mobile-dark', async ({ page }) => {
    await runPopupSweepCase({
      page,
      meta: {
        id: 'popup-standalone-fontsize-mobile-dark',
        title: '未解錠トップバー文字サイズポップオーバー（スマホ 375×812・ダーク）',
        category: 'popup',
        route: '/',
        viewport: { width: 375, height: 812 },
        theme: 'dark',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await p.goto('/', { waitUntil: 'networkidle' });
        await p.getByTestId('landing-topbar-theme-toggle').click();
        await p.waitForFunction(() => document.documentElement.classList.contains('dark'));
        await p.getByTestId('landing-topbar-font-size-trigger').click();
        await p.waitForSelector('[data-testid="landing-topbar-font-size-panel"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[data-testid="landing-topbar-font-size-panel"]', {
          label: '未解錠文字サイズメニュー（モバイル）',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-testid="landing-topbar-font-size-panel"]', {
          label: '未解錠文字サイズメニュー（モバイル）閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });
});

// ============================================================================
// Unlocked Workspace Popup, Sheet & Node/Modal Sweep (30 scenarios)
// ============================================================================
test.describe('Popup Sweep B/C/D: Header, Sidebar, Sheet Bar, Node Overlays & Modals', () => {
  let sharedContext: BrowserContext;
  let sharedPage: Page;
  let demoSeeded = false;
  let demoSeedError: string | null = null;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    sharedContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    sharedPage = await sharedContext.newPage();
    await createSyntheticVaultViaUi(sharedPage);
  });

  test.afterAll(async () => {
    if (sharedContext) {
      await sharedContext.close();
    }
  });

  const ensureDemoReady = async (
    page: Page,
  ): Promise<'ok' | { readonly skippedReason: string }> => {
    if (demoSeeded) return 'ok';
    if (demoSeedError !== null) {
      return { skippedReason: `Skipped due to earlier demo seed failure: ${demoSeedError}` };
    }
    try {
      await seedSyntheticDemoCaseViaUi(page);
      demoSeeded = true;
      return 'ok';
    } catch (error) {
      demoSeedError = error instanceof Error ? error.message : String(error);
      throw new Error(demoSeedError);
    }
  };

  // --- Popup Category (10 unlocked scenarios) ---

  test('popup-header-name-display-pc-light', async () => {
    test.setTimeout(90_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-header-name-display-pc-light',
        title: 'ヘッダー実名・仮名表示切替ポップオーバー（PC・ライト）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p.locator('[data-header-menu-id="name-display"] button').first().click();
        await p.waitForSelector('[data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダー仮名表示ポップオーバー',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダー仮名表示ポップオーバー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });

  test('popup-header-reauth-and-autolock-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-header-reauth-and-autolock-pc-light',
        title: 'ヘッダー再認証・自動ロック設定ポップオーバー（PC・ライト）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p.locator('[data-header-menu-id="reauth"] button').first().click();
        await p.waitForSelector('[data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダー再認証設定ポップオーバー',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });

        await p.locator('[data-header-menu-id="auto-lock"] button').first().click();
        await p.waitForSelector('[data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダー自動ロック設定ポップオーバー',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダー自動ロック設定ポップオーバー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });

  test('popup-header-workspace-and-menu-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-header-workspace-and-menu-pc-light',
        title: 'ヘッダー事案切替・現在画面メニューポップオーバー（PC・ライト）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p.locator('[data-header-menu-id="workspace"] button').first().click();
        await p.waitForSelector('[data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダーワークスペース切替ポップオーバー',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });

        await p.locator('[data-header-menu-id="current-menu"] button').first().click();
        await p.waitForSelector('[data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダー現在画面メニューポップオーバー',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダー現在画面メニューポップオーバー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });

  test('popup-header-settings-pc-dark', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-header-settings-pc-dark',
        title: 'ヘッダー右端表示・環境設定ポップオーバー（PC・ダーク）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'dark',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await setWorkspaceDisplaySettings(p, 'dark', 'md');
        await p.getByRole('button', { name: '表示・環境設定を開く' }).first().click();
        await p.waitForSelector('[data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダー表示・環境設定ポップオーバー（ダーク）',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: 'ヘッダー表示・環境設定ポップオーバー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
        await setWorkspaceDisplaySettings(p, 'light', 'md');
      },
    });
  });

  test('popup-sidebar-workspace-switcher-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-sidebar-workspace-switcher-pc-light',
        title: '左サイドバー事案切替ポップオーバー（PC・ライト）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p
          .locator('aside[aria-label="左階層サイドバー"] button')
          .filter({ hasText: 'ワークスペース（' })
          .first()
          .click();
        await p.waitForSelector('[data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: '左サイドバー事案切替ポップオーバー',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-popover-portal="true"][data-popover-layer="foreground"]', {
          label: '左サイドバー事案切替ポップオーバー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });

  test('popup-graph-add-and-filter-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-graph-add-and-filter-pc-light',
        title: '関係マップ追加・絞り込みポップオーバー（PC・ライト）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p.getByRole('button', { name: 'ノードを追加' }).first().click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"]', { state: 'visible' });
        await checkPopup(p, acc, '[role="menu"][data-popover-portal="true"]', {
          label: '関係マップ追加メニュー',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });

        await p
          .locator('[aria-label="ノードと関係線の絞り込みバー"] button')
          .filter({ hasText: '絞り込み' })
          .first()
          .click();
        await p.waitForSelector('section[aria-label="絞り込み・ボード表示範囲"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, 'section[aria-label="絞り込み・ボード表示範囲"]', {
          label: '関係マップ絞り込みパネル',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, 'section[aria-label="絞り込み・ボード表示範囲"]', {
          label: '関係マップ絞り込みパネル閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });

  test('popup-graph-workbench-and-tools-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-graph-workbench-and-tools-pc-light',
        title: '関係マップ作業台・ツールメニュー（PC・ライト）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p.getByRole('button', { name: /専門作業台を開く/ }).first().click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"]', { state: 'visible' });
        await checkPopup(p, acc, '[role="menu"][data-popover-portal="true"]', {
          label: '関係マップ作業台メニュー',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });

        await p.getByRole('button', { name: /一覧・監査・出力ツールを開く/ }).first().click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"]', { state: 'visible' });
        await checkPopup(p, acc, '[role="menu"][data-popover-portal="true"]', {
          label: '関係マップツールメニュー',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[role="menu"][data-popover-portal="true"]', {
          label: '関係マップツールメニュー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });

  test('popup-canvas-help-popover-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-canvas-help-popover-pc-light',
        title: 'キャンバス右下操作ガイドポップオーバー（PC・ライト）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p.getByRole('button', { name: 'キャンバス操作ガイド' }).first().click();
        await p.waitForSelector('section[aria-label="キャンバス操作ガイド"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, 'section[aria-label="キャンバス操作ガイド"]', {
          label: 'キャンバス右下操作ガイド',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, 'section[aria-label="キャンバス操作ガイド"]', {
          label: 'キャンバス右下操作ガイド閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });

  test('popup-timeline-and-actor-menus-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-timeline-and-actor-menus-pc-light',
        title: '時系列・人物相関コマンドバー各種メニュー（PC・ライト）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        // Add/open Timeline Swimlane sheet via bottom sheet add menu
        await p.getByTestId('sheet-add-trigger').click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"]', { state: 'visible' });
        await p.getByRole('menuitem', { name: /スイムレーン/ }).first().click();
        await p.waitForSelector('[aria-label="時系列ツールバー"]', { state: 'visible' });

        // Timeline filter popover
        await p
          .locator('[aria-label="時系列ツールバー"] button')
          .filter({ hasText: '絞り込み' })
          .first()
          .click();
        await p.waitForSelector('section[aria-label="絞り込み"]', { state: 'visible' });
        await checkPopup(p, acc, 'section[aria-label="絞り込み"]', {
          label: '時系列絞り込みパネル',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });

        // Timeline pinned contexts popover
        await p
          .locator('[aria-label="時系列ツールバー"] button')
          .filter({ hasText: '前提事情' })
          .first()
          .click();
        await p.waitForSelector('section[aria-label^="前提事情・背景"]', { state: 'visible' });
        await checkPopup(p, acc, 'section[aria-label^="前提事情・背景"]', {
          label: '時系列前提事情パネル',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });

        // Timeline add menu
        await p
          .locator('[aria-label="時系列ツールバー"] button')
          .filter({ hasText: '追加' })
          .first()
          .click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"]', { state: 'visible' });
        await checkPopup(p, acc, '[role="menu"][data-popover-portal="true"]', {
          label: '時系列追加メニュー',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });

        // Add/open Actor Org Chart sheet & check export dropdown
        await p.getByTestId('sheet-add-trigger').click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"]', { state: 'visible' });
        await p.getByRole('menuitem', { name: /組織図/ }).first().click();
        await p.waitForSelector('[aria-label="人物・組織ツールバー"]', { state: 'visible' });

        await p
          .locator('[aria-label="人物・組織ツールバー"] button')
          .filter({ hasText: '書き出し' })
          .first()
          .click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"]', { state: 'visible' });
        await checkPopup(p, acc, '[role="menu"][data-popover-portal="true"]', {
          label: '人物・組織書き出しメニュー',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[role="menu"][data-popover-portal="true"]', {
          label: '人物・組織書き出しメニュー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
        await ensureRelationMapActive(p);
      },
    });
  });

  test('popup-ai-pseudonym-popover-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'popup-ai-pseudonym-popover-pc-light',
        title: '右ドックAI相談・仮名化解除確認ポップオーバー（PC・ライト）',
        category: 'popup',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p.getByRole('button', { name: 'AI相談パネルを開閉' }).first().click();
        await p.waitForSelector('[data-testid="ai-composer-settings-bar"]', { state: 'visible' });
        await p
          .locator('[data-testid="ai-composer-settings-bar"] button')
          .filter({ hasText: /仮名/ })
          .first()
          .click();
        await p.waitForSelector('section[aria-label="仮名化解除の確認"]', { state: 'visible' });
        await checkPopup(p, acc, 'section[aria-label="仮名化解除の確認"]', {
          label: 'AI相談仮名化解除確認ポップオーバー',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, 'section[aria-label="仮名化解除の確認"]', {
          label: 'AI相談仮名化解除確認ポップオーバー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
        await p.getByRole('button', { name: 'AI相談パネルを開閉' }).first().click();
      },
    });
  });

  // --- Sheet Category (5 scenarios) ---

  test('sheet-context-menu-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'sheet-context-menu-pc-light',
        title: '最下部シートタブ操作メニュー展開（PC・ライト）',
        category: 'sheet',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p
          .locator('nav[aria-label="シートおよびページタブバー"] button[aria-label$="の操作メニュー"]')
          .first()
          .click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(
          p,
          acc,
          '[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]',
          { label: 'シート操作メニュー' },
        );
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(
          p,
          acc,
          '[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]',
          {
            label: 'シート操作メニュー閉鎖',
            checkClosureAfter: async () => {
              await p.keyboard.press('Escape');
            },
          },
        );
      },
    });
  });

  test('sheet-add-menu-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'sheet-add-menu-pc-light',
        title: '最下部シート追加12種カタログメニュー展開（PC・ライト）',
        category: 'sheet',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p.getByTestId('sheet-add-trigger').click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(
          p,
          acc,
          '[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]',
          { label: 'シート追加メニュー（PC）' },
        );
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(
          p,
          acc,
          '[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]',
          {
            label: 'シート追加メニュー（PC）閉鎖',
            checkClosureAfter: async () => {
              await p.keyboard.press('Escape');
            },
          },
        );
      },
    });
  });

  test('sheet-add-and-switch-all-categories-pc-dark', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'sheet-add-and-switch-all-categories-pc-dark',
        title: 'シート追加・全カテゴリ切替・争点マトリクス表示（PC・ダーク）',
        category: 'sheet',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'dark',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await setWorkspaceDisplaySettings(p, 'dark', 'md');
        await p.getByTestId('sheet-add-trigger').click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"]', { state: 'visible' });
        await checkPopup(p, acc, '[role="menu"][data-popover-portal="true"]', {
          label: 'シート追加メニュー（ダーク）',
        });
        await p.getByRole('menuitem', { name: /主張・争点/ }).first().click();
        await p.waitForTimeout(300);
      },
      afterScreenshotVerifyAndCleanup: async (p) => {
        await setWorkspaceDisplaySettings(p, 'light', 'md');
        await ensureRelationMapActive(p);
      },
    });
  });

  test('sheet-page-tab-open-and-close-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'sheet-page-tab-open-and-close-pc-light',
        title: '一時専門ページタブ生成・切替・閉鎖（PC・ライト）',
        category: 'sheet',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await navigateUnifiedView(p, '証跡・文書・チャット');
        await p.waitForSelector('[data-sheet-zone="page-tabs"]', { state: 'visible' });
        await checkPopup(p, acc, '[data-sheet-zone="page-tabs"]', {
          label: '一時専門ページタブ領域',
          minWidthPx: 80,
          minHeightPx: 40,
        });
      },
      afterScreenshotVerifyAndCleanup: async (p) => {
        const closeBtn = p.locator('[data-close-page-tab="evidence"]').first();
        if (await closeBtn.isVisible().catch(() => false)) {
          await closeBtn.click();
          await p.waitForTimeout(200);
        }
        await ensureRelationMapActive(p);
      },
    });
  });

  test('sheet-add-menu-mobile-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'sheet-add-menu-mobile-light',
        title: '最下部シート追加メニュー展開（スマホ 375×812・ライト）',
        category: 'sheet',
        route: '/app',
        viewport: { width: 375, height: 812 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        const addSheetTrigger = p.getByTestId('sheet-add-trigger');
        await addSheetTrigger.scrollIntoViewIfNeeded();
        await addSheetTrigger.click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(
          p,
          acc,
          '[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]',
          { label: 'シート追加メニュー（モバイル）' },
        );
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(
          p,
          acc,
          '[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]',
          {
            label: 'シート追加メニュー（モバイル）閉鎖',
            checkClosureAfter: async () => {
              await p.keyboard.press('Escape');
            },
          },
        );
        await p.setViewportSize({ width: 1280, height: 800 });
      },
    });
  });

  // --- Node / Modeless / Drawer / Modal Category (15 scenarios) ---

  test('node-click-action-bar-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'node-click-action-bar-pc-light',
        title: 'ノード1回クリック下部操作バー＆ズームHUD非重複（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p.locator('article[data-canvas-node="true"]').first().click();
        await p.waitForSelector('[data-testid="node-context-action-bar"]', { state: 'visible' });
        await checkPopup(p, acc, '[data-testid="node-context-action-bar"]', {
          label: 'ノード下部操作バー（PC）',
        });
        await checkNonOverlap(
          p,
          acc,
          'ノード下部操作バー',
          '[data-testid="node-context-action-bar"]',
          '右下ズームHUD',
          '[aria-label="拡大縮小操作"]',
        );
      },
    });
  });

  test('node-click-action-bar-mobile-dark', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'node-click-action-bar-mobile-dark',
        title: 'ノード1回クリック下部操作バー＆ズームHUD非重複（スマホ 375×812・ダーク）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 375, height: 812 },
        theme: 'dark',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await setWorkspaceDisplaySettings(p, 'dark', 'md');
        await ensureRelationMapActive(p);
        await p.locator('article[data-canvas-node="true"]').first().click();
        await p.waitForSelector('[data-testid="node-context-action-bar"]', { state: 'visible' });
        await checkPopup(p, acc, '[data-testid="node-context-action-bar"]', {
          label: 'ノード下部操作バー（モバイル）',
        });
        await checkNonOverlap(
          p,
          acc,
          'ノード下部操作バー（モバイル）',
          '[data-testid="node-context-action-bar"]',
          '右下ズームHUD（モバイル）',
          '[aria-label="拡大縮小操作"]',
        );
      },
      afterScreenshotVerifyAndCleanup: async (p) => {
        await p.setViewportSize({ width: 1280, height: 800 });
        await setWorkspaceDisplaySettings(p, 'light', 'md');
      },
    });
  });

  test('node-oncard-connections-window-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'node-oncard-connections-window-pc-light',
        title: 'ノード上アイコン・接続関係モーダレス小窓（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await closeAllModelessWindows(p);
        await p
          .locator('article[data-canvas-node="true"]')
          .first()
          .getByRole('button', { name: /接続関係を開く/ })
          .first()
          .click();
        await p.waitForSelector('section[data-modeless-window="true"]', { state: 'visible' });
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: '接続関係モーダレス小窓',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: '接続関係モーダレス小窓閉鎖',
          checkClosureAfter: async () => {
            await p.locator('section[data-modeless-window="true"]').first().focus();
            await p.keyboard.press('Escape');
          },
        });
        await closeAllModelessWindows(p);
      },
    });
  });

  test('node-oncard-detail-window-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'node-oncard-detail-window-pc-light',
        title: 'ノード上アイコン・詳細/逆引き/編集モーダレス小窓（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await closeAllModelessWindows(p);
        await p
          .locator('article[data-canvas-node="true"]')
          .first()
          .getByRole('button', { name: '詳細・逆引き・編集を開く' })
          .first()
          .click();
        await p.waitForSelector('section[data-modeless-window="true"]', { state: 'visible' });
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: '詳細・逆引き・編集モーダレス小窓',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: '詳細・逆引き・編集モーダレス小窓閉鎖',
          checkClosureAfter: async () => {
            await p.locator('section[data-modeless-window="true"]').first().focus();
            await p.keyboard.press('Escape');
          },
        });
        await closeAllModelessWindows(p);
      },
    });
  });

  test('node-oncard-flag-window-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'node-oncard-flag-window-pc-light',
        title: 'ノード上アイコン・要確認フラグモーダレス小窓（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await closeAllModelessWindows(p);
        await p
          .locator('article[data-canvas-node="true"]')
          .first()
          .getByRole('button', { name: /要確認フラグ/ })
          .first()
          .click();
        await p.waitForSelector('section[data-modeless-window="true"]', { state: 'visible' });
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: '要確認フラグモーダレス小窓',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: '要確認フラグモーダレス小窓閉鎖',
          checkClosureAfter: async () => {
            await p.locator('section[data-modeless-window="true"]').first().focus();
            await p.keyboard.press('Escape');
          },
        });
        await closeAllModelessWindows(p);
      },
    });
  });

  test('node-dblclick-full-editor-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'node-dblclick-full-editor-pc-light',
        title: 'ノードダブルクリック完全編集モーダレス窓（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await closeAllModelessWindows(p);
        await p.locator('article[data-canvas-node="true"]').first().dblclick();
        await p.waitForSelector('section[data-modeless-window="true"]', { state: 'visible' });
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: 'ノード完全編集モーダレス窓',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: 'ノード完全編集モーダレス窓閉鎖',
          checkClosureAfter: async () => {
            await p.locator('section[data-modeless-window="true"]').first().focus();
            await p.keyboard.press('Escape');
          },
        });
        await closeAllModelessWindows(p);
      },
    });
  });

  test('node-edge-click-editor-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'node-edge-click-editor-pc-light',
        title: '関係線（エッジ）クリック編集モーダレス窓（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await closeAllModelessWindows(p);
        // Ensure at least 1 edge exists between first two nodes
        const edgeLocator = p.locator('svg[aria-label="関係線レイヤー"] g[role="button"]').first();
        if (!(await edgeLocator.isVisible().catch(() => false))) {
          await p.locator('article[data-canvas-node="true"]').first().click();
          await p.waitForSelector('[data-testid="node-context-action-bar"]', { state: 'visible' });
          const connectBtn = p
            .locator('[data-testid="node-context-action-bar"] button')
            .filter({ hasText: /関係線|接続/ })
            .first();
          await connectBtn.click();
          await p.waitForTimeout(150);
          await p.locator('article[data-canvas-node="true"]').nth(1).click();
          await p.waitForTimeout(300);
          // Close any auto-opened edge connect dialog if present
          const submitEdgeBtn = p
            .locator('section[data-modeless-window="true"] button')
            .filter({ hasText: /関係線を作成|接続を追加|保存/ })
            .first();
          if (await submitEdgeBtn.isVisible().catch(() => false)) {
            await submitEdgeBtn.click();
            await p.waitForTimeout(250);
          }
          await closeAllModelessWindows(p);
        }

        await edgeLocator.waitFor({ state: 'visible', timeout: 8_000 });
        await edgeLocator.click({ force: true });
        await p.waitForSelector('section[data-modeless-window="true"]', { state: 'visible' });
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: '関係線編集モーダレス窓',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: '関係線編集モーダレス窓閉鎖',
          checkClosureAfter: async () => {
            await p.locator('section[data-modeless-window="true"]').first().focus();
            await p.keyboard.press('Escape');
          },
        });
        await closeAllModelessWindows(p);
      },
    });
  });

  test('node-modeless-placement-menu-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'node-modeless-placement-menu-pc-light',
        title: 'モーダレス窓ヘッダー配置メニュー展開＆Esc優先閉鎖（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await closeAllModelessWindows(p);
        await p
          .locator('article[data-canvas-node="true"]')
          .first()
          .getByRole('button', { name: '詳細・逆引き・編集を開く' })
          .first()
          .click();
        await p.waitForSelector('section[data-modeless-window="true"]', { state: 'visible' });
        await p
          .locator('section[data-modeless-window="true"]')
          .first()
          .getByRole('button', { name: /ウィンドウ配置/ })
          .first()
          .click();
        await p.waitForSelector('[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await checkPopup(
          p,
          acc,
          '[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]',
          { label: 'モーダレス窓配置メニュー' },
        );
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        // 1st Escape MUST close only the inner placement menu, keeping window open
        await checkPopup(
          p,
          acc,
          '[role="menu"][data-popover-portal="true"][data-popover-layer="foreground"]',
          {
            label: 'モーダレス窓配置メニュー優先閉鎖',
            checkClosureAfter: async () => {
              await p.keyboard.press('Escape');
            },
          },
        );
        const windowStillOpen = await p
          .locator('section[data-modeless-window="true"]')
          .first()
          .isVisible()
          .catch(() => false);
        if (!windowStillOpen) {
          acc.violationCount += 1;
          acc.failures.push('[M-08] Escape closed parent modeless window while inner placement menu was open');
        }
        // 2nd Escape closes the window cleanly
        await checkPopup(p, acc, 'section[data-modeless-window="true"]', {
          label: 'モーダレス窓2回目Escape閉鎖',
          checkClosureAfter: async () => {
            await p.locator('section[data-modeless-window="true"]').first().focus();
            await p.keyboard.press('Escape');
          },
        });
        await closeAllModelessWindows(p);
      },
    });
  });

  test('node-bottom-drawers-all-three-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'node-bottom-drawers-all-three-pc-light',
        title: '関係マップ下部ドロワー3種（一覧・監査・チェックリスト）展開（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        const openDrawerViaTools = async (itemRegex: RegExp, label: string, closeAfter: boolean) => {
          await p.getByRole('button', { name: /一覧・監査・出力ツールを開く/ }).first().click();
          await p.waitForSelector('[role="menu"][data-popover-portal="true"]', { state: 'visible' });
          await p.getByRole('menuitem', { name: itemRegex }).first().click();
          await p.waitForSelector('[data-drawer-layer="middle"]', { state: 'visible' });
          await checkPopup(p, acc, '[data-drawer-layer="middle"]', {
            label,
            checkClosureAfter: closeAfter
              ? async () => {
                  await p
                    .locator('[data-drawer-layer="middle"] button[aria-label$="を閉じる"]')
                    .first()
                    .click();
                }
              : undefined,
          });
        };

        await openDrawerViaTools(/全ノード一覧/, '全ノード一覧ドロワー', true);
        await openDrawerViaTools(/立証監査・要確認/, '立証構造自動監査ドロワー', true);
        await openDrawerViaTools(/チェックリスト・法令・AI/, 'チェックリスト・法令・AIドロワー', false);
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-drawer-layer="middle"]', {
          label: 'チェックリスト・法令・AIドロワー閉鎖',
          checkClosureAfter: async () => {
            await p
              .locator('[data-drawer-layer="middle"] button[aria-label$="を閉じる"]')
              .first()
              .click();
          },
        });
      },
    });
  });

  test('modal-create-workspace-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'modal-create-workspace-pc-light',
        title: '新規ワークスペース作成モーダル（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p
          .locator('aside[aria-label="左階層サイドバー"]')
          .getByRole('button', { name: '新規作成', exact: true })
          .first()
          .click();
        await p.waitForSelector('#create-workspace-title', { state: 'visible' });
        await checkPopup(p, acc, '[role="dialog"]', {
          label: '新規ワークスペース作成モーダル',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[role="dialog"]', {
          label: '新規ワークスペース作成モーダル閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
      },
    });
  });

  test('modal-workspace-deep-copy-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'modal-workspace-deep-copy-pc-light',
        title: 'ワークスペース完全コピー確認モーダル（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p
          .locator('aside[aria-label="左階層サイドバー"] button')
          .filter({ hasText: 'ワークスペース（' })
          .first()
          .click();
        await p.waitForSelector('[data-workspace-deepcopy-trigger="sidebar"] button', {
          state: 'visible',
        });
        await p.locator('[data-workspace-deepcopy-trigger="sidebar"] button').first().click();
        await p.waitForSelector('[role="dialog"][aria-label="ワークスペースの完全コピー"]', {
          state: 'visible',
        });
        await checkPopup(p, acc, '[role="dialog"][aria-label="ワークスペースの完全コピー"]', {
          label: 'ワークスペース完全コピー確認モーダル',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[role="dialog"][aria-label="ワークスペースの完全コピー"]', {
          label: 'ワークスペース完全コピー確認モーダル閉鎖',
          checkClosureAfter: async () => {
            await p
              .locator('[role="dialog"][aria-label="ワークスペースの完全コピー"] button[aria-label="閉じる"]')
              .first()
              .click();
          },
        });
      },
    });
  });

  test('modal-privacy-cover-pc-dark', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'modal-privacy-cover-pc-dark',
        title: '一時プライバシーカバー（目隠し）モーダル（PC・ダーク）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'dark',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await setWorkspaceDisplaySettings(p, 'dark', 'md');
        await p.locator('[data-header-menu-id="lock"] button').first().click();
        await p.waitForSelector('[data-popover-portal="true"][data-popover-layer="foreground"]', {
          state: 'visible',
        });
        await p
          .locator('[data-popover-portal="true"][data-popover-layer="foreground"] button')
          .filter({ hasText: /目隠し|一時カバー/ })
          .first()
          .click();
        await p.waitForSelector('[data-testid="privacy-cover-modal"]', { state: 'visible' });
        await checkPopup(p, acc, '[data-testid="privacy-cover-modal"]', {
          label: '一時プライバシーカバーモーダル',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-testid="privacy-cover-modal"]', {
          label: '一時プライバシーカバーモーダル解除',
          checkClosureAfter: async () => {
            const dismissBtn = p
              .locator('[data-testid="privacy-cover-modal"] button')
              .filter({ hasText: /目隠しを解除/ })
              .first();
            if (await dismissBtn.isVisible().catch(() => false)) {
              await dismissBtn.click();
            } else {
              await p.keyboard.press('Escape');
            }
          },
        });
        await setWorkspaceDisplaySettings(p, 'light', 'md');
      },
    });
  });

  test('modal-trash-permanent-delete-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'modal-trash-permanent-delete-pc-light',
        title: 'ゴミ箱からの完全消去確認モーダル（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        // Move the last synthetic node to trash via detail small window so trash has >= 1 item
        const nodes = p.locator('article[data-canvas-node="true"]');
        await nodes
          .last()
          .getByRole('button', { name: '詳細・逆引き・編集を開く' })
          .first()
          .click();
        await p.waitForSelector('section[data-modeless-window="true"]', { state: 'visible' });
        const trashBtn = p
          .locator('section[data-modeless-window="true"] button')
          .filter({ hasText: /ゴミ箱へ/ })
          .first();
        if (await trashBtn.isVisible().catch(() => false)) {
          await trashBtn.click();
          await p.waitForTimeout(300);
        }
        await closeAllModelessWindows(p);

        await navigateUnifiedView(p, 'ゴミ箱・削除');
        await p.waitForTimeout(250);
        const permDeleteBtn = p
          .getByRole('button', { name: /完全消去/ })
          .first();
        await permDeleteBtn.scrollIntoViewIfNeeded();
        await permDeleteBtn.click();
        await p.waitForSelector(
          '[role="dialog"][aria-label*="ゴミ箱からの完全消去"]',
          { state: 'visible' },
        );
        await checkPopup(p, acc, '[role="dialog"][aria-label*="ゴミ箱からの完全消去"]', {
          label: 'ゴミ箱完全消去確認モーダル',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[role="dialog"][aria-label*="ゴミ箱からの完全消去"]', {
          label: 'ゴミ箱完全消去確認モーダル閉鎖',
          checkClosureAfter: async () => {
            await p
              .locator('[role="dialog"][aria-label*="ゴミ箱からの完全消去"] button[aria-label="閉じる"]')
              .first()
              .click();
          },
        });
        await ensureRelationMapActive(p);
      },
    });
  });

  test('modal-mobile-quick-register-drawer-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'modal-mobile-quick-register-drawer-light',
        title: 'モバイル下部クイック記録ドロワー最前面展開（スマホ 375×812・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 375, height: 812 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await ensureRelationMapActive(p);
        await p
          .locator('nav[aria-label="モバイル下部ナビゲーション"] button')
          .filter({ hasText: /追加|記録/ })
          .first()
          .click();
        await p.waitForSelector('[data-testid="mobile-quick-drawer"]', { state: 'visible' });
        await checkPopup(p, acc, '[data-testid="mobile-quick-drawer"]', {
          label: 'モバイルクイック記録ドロワー',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-testid="mobile-quick-drawer"]', {
          label: 'モバイルクイック記録ドロワー閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
        await p.setViewportSize({ width: 1280, height: 800 });
      },
    });
  });

  test('modal-message-dock-and-face-to-face-pc-light', async () => {
    test.setTimeout(60_000);
    await runPopupSweepCase({
      page: sharedPage,
      beforeSetup: ensureDemoReady,
      meta: {
        id: 'modal-message-dock-and-face-to-face-pc-light',
        title: '通知ドック＆対面相談プレゼン全画面オーバーレイ（PC・ライト）',
        category: 'node-overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setupAndCheck: async (p, acc) => {
        await navigateUnifiedView(p, '提出・催告・共有');
        const shareTab = p
          .locator('[aria-label="出力・提出・共有シナリオ切替"]')
          .getByRole('tab', { name: /共有|対面/ })
          .first();
        if (await shareTab.isVisible().catch(() => false)) {
          await shareTab.click();
          await p.waitForTimeout(200);
        }
        await p.getByRole('button', { name: /対面相談プレゼン/ }).first().click();
        await p.waitForSelector('[data-testid="face-to-face-overlay"]', { state: 'visible' });
        await checkPopup(p, acc, '[data-testid="face-to-face-overlay"]', {
          label: '対面相談プレゼン全画面オーバーレイ',
        });
      },
      afterScreenshotVerifyAndCleanup: async (p, acc) => {
        await checkPopup(p, acc, '[data-testid="face-to-face-overlay"]', {
          label: '対面相談プレゼン全画面オーバーレイ閉鎖',
          checkClosureAfter: async () => {
            await p.keyboard.press('Escape');
          },
        });
        await ensureRelationMapActive(p);
      },
    });
  });
});
