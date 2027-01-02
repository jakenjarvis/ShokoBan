import fs from 'node:fs';
import path from 'node:path';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import {
  collectAndEvaluateQualityMetrics,
  EMPTY_QUALITY_METRICS,
  type QualityMetricsSnapshot,
} from './helpers/qualityMetrics';
import {
  createSyntheticVaultViaUi,
  navigateUnifiedView,
  SYNTHETIC_SENSITIVE_TOKENS,
  seedSyntheticDemoCaseViaUi,
  setWorkspaceDisplaySettings,
} from './helpers/syntheticDemoSeed';
import {
  POPUP_SWEEP_CASE_IDS,
  persistVisualRecordAndRebuildSite,
  resolvePublicBaseUrl,
  type VisualCaseCategory,
} from './helpers/visualReportBuilder';

interface VisualCaseMeta {
  readonly id: string;
  readonly title: string;
  readonly category: VisualCaseCategory;
  readonly route: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly theme: 'light' | 'dark';
  readonly fontSize: 'sm' | 'md' | 'lg';
}

const ORDERED_CASE_IDS: readonly string[] = [
  'standalone-landing-pc-light',
  'standalone-landing-pc-dark',
  'standalone-landing-mobile-light',
  'standalone-landing-mobile-dark-lg',
  'standalone-help-pc-light',
  'standalone-help-mobile-dark',
  'standalone-gate-create-pc-light',
  'standalone-gate-create-mobile-dark',
  'standalone-guest-share-pc-light',
  'standalone-guest-share-mobile-dark',
  'workspace-empty-graph-pc-light',
  'workspace-demo-graph-pc-light',
  'workspace-demo-graph-pc-dark-lg',
  'workspace-demo-timeline-pc-light',
  'workspace-demo-evidence-pc-light',
  'workspace-demo-payments-pc-light',
  'workspace-demo-law-ai-pc-light',
  'workspace-demo-output-pc-light',
  'workspace-demo-cross-pseudonyms-pc-light',
  'workspace-demo-settings-pc-light',
  'workspace-demo-global-vault-pc-dark',
  'overlay-ai-consultant-pc-light',
  'overlay-global-search-pc-light',
  'overlay-modeless-editor-pc-light',
  'overlay-header-dropdown-pc-light',
  'overlay-mobile-drawer-light',
  'quality-live-pseudonym-pc-light',
  'quality-mobile-workspace-dark-lg',
];

const FULL_GALLERY_CASE_IDS: readonly string[] = [...ORDERED_CASE_IDS, ...POPUP_SWEEP_CASE_IDS];

const VISUAL_SITE_ROOT = path.resolve(process.cwd(), 'visual-site');
const LATEST_DIR = path.join(VISUAL_SITE_ROOT, 'latest');

function fontSizeKeyToPx(key: 'sm' | 'md' | 'lg'): 14 | 16 | 19 {
  if (key === 'sm') return 14;
  if (key === 'lg') return 19;
  return 16;
}

async function ensureRelationMapSheetActive(page: Page): Promise<void> {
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

async function runVisualCaptureCase(params: {
  readonly page: Page;
  readonly meta: VisualCaseMeta;
  readonly fullPageScreenshot?: boolean;
  readonly checkAssetEndpoints?: boolean;
  readonly checkPseudonymZeroLeakTokens?: readonly string[];
  readonly beforeSetup?: (page: Page) => Promise<'ok' | { readonly skippedReason: string }>;
  readonly setup: (page: Page) => Promise<void>;
  readonly cleanup?: (page: Page) => Promise<void>;
}): Promise<void> {
  const { page, meta } = params;
  fs.mkdirSync(LATEST_DIR, { recursive: true });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];
  const failures: string[] = [];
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
      await params.setup(page);
      setupSucceeded = true;
      await page.waitForTimeout(250);

      const evaluation = await collectAndEvaluateQualityMetrics(page, {
        expectedTheme: meta.theme,
        expectedFontSizePx: fontSizeKeyToPx(meta.fontSize),
        isMobileViewport: meta.viewport.width <= 480,
        checkAssetEndpoints: params.checkAssetEndpoints,
        checkPseudonymZeroLeakTokens: params.checkPseudonymZeroLeakTokens,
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
          fullPage: params.fullPageScreenshot ?? meta.category === 'standalone',
        });
        capturedImage = image;
        capturedRelPath = `latest/${image}`;
      } catch (shotErr) {
        failures.push(
          `Screenshot capture failed: ${shotErr instanceof Error ? shotErr.message : String(shotErr)}`,
        );
      }

      if (setupSucceeded && params.cleanup) {
        try {
          await params.cleanup(page);
        } catch (cleanErr) {
          failures.push(
            `Cleanup failed: ${cleanErr instanceof Error ? cleanErr.message : String(cleanErr)}`,
          );
        }
      } else if (!setupSucceeded) {
        await page.keyboard.press('Escape').catch(() => undefined);
      }
    }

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
      FULL_GALLERY_CASE_IDS,
      VISUAL_SITE_ROOT,
    );
  }

  expect(failures, failures.join('\n')).toEqual([]);
}

// ============================================================================
// Category A: Standalone Screens (10 scenarios)
// ============================================================================
test.describe('Category A: Standalone Screens', () => {
  test('standalone-landing-pc-light', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-landing-pc-light',
        title: 'トップ案内画面（PC・ライト）',
        category: 'standalone',
        route: '/',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      checkAssetEndpoints: true,
      setup: async (p) => {
        await p.goto('/', { waitUntil: 'networkidle' });
        await p.waitForSelector('[data-testid="landing-topbar"]', { state: 'visible' });
      },
    });
  });

  test('standalone-landing-pc-dark', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-landing-pc-dark',
        title: 'トップ案内画面（PC・ダーク切替＆リロード維持）',
        category: 'standalone',
        route: '/',
        viewport: { width: 1280, height: 800 },
        theme: 'dark',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.goto('/', { waitUntil: 'networkidle' });
        await p.getByTestId('landing-topbar-theme-toggle').click();
        await p.waitForFunction(() => document.documentElement.classList.contains('dark'));
        // Verify local persistence across reload
        await p.reload({ waitUntil: 'networkidle' });
        await p.waitForSelector('[data-testid="landing-topbar"]', { state: 'visible' });
      },
    });
  });

  test('standalone-landing-mobile-light', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-landing-mobile-light',
        title: 'トップ案内画面（スマホ 375×812・ライト）',
        category: 'standalone',
        route: '/',
        viewport: { width: 375, height: 812 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.goto('/', { waitUntil: 'networkidle' });
        await p.waitForSelector('[data-testid="landing-topbar"]', { state: 'visible' });
      },
    });
  });

  test('standalone-landing-mobile-dark-lg', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-landing-mobile-dark-lg',
        title: 'トップ案内画面（スマホ 375×812・ダーク・大 19px）',
        category: 'standalone',
        route: '/',
        viewport: { width: 375, height: 812 },
        theme: 'dark',
        fontSize: 'lg',
      },
      setup: async (p) => {
        await p.goto('/', { waitUntil: 'networkidle' });
        await p.getByTestId('landing-topbar-theme-toggle').click();
        await p.getByTestId('landing-topbar-font-size-trigger').click();
        await p.getByTestId('landing-topbar-font-size-option-lg').click();
        await p.waitForFunction(
          () =>
            document.documentElement.classList.contains('dark') &&
            Math.abs(Number.parseFloat(getComputedStyle(document.documentElement).fontSize) - 19) <
              0.5,
        );
      },
    });
  });

  test('standalone-help-pc-light', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-help-pc-light',
        title: 'ヘルプ・操作ガイド画面（PC・ライト）',
        category: 'standalone',
        route: '/help',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.goto('/help', { waitUntil: 'networkidle' });
        await p.waitForSelector('[data-testid="help-topbar"]', { state: 'visible' });
        const secTab = p.getByRole('tab', { name: '暗号・セキュリティ仕様' }).first();
        if (await secTab.isVisible().catch(() => false)) {
          await secTab.click();
        }
      },
    });
  });

  test('standalone-help-mobile-dark', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-help-mobile-dark',
        title: 'ヘルプ・操作ガイド画面（スマホ 375×812・ダーク）',
        category: 'standalone',
        route: '/help',
        viewport: { width: 375, height: 812 },
        theme: 'dark',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.goto('/help', { waitUntil: 'networkidle' });
        await p.waitForSelector('[data-testid="help-topbar"]', { state: 'visible' });
        await p.getByTestId('help-topbar-theme-toggle').click();
        await p.waitForFunction(() => document.documentElement.classList.contains('dark'));
      },
    });
  });

  test('standalone-gate-create-pc-light', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-gate-create-pc-light',
        title: '暗号化金庫作成ゲート画面（PC・ライト）',
        category: 'standalone',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.goto('/app', { waitUntil: 'networkidle' });
        await p.waitForSelector('[data-testid="vault-gate-topbar"]', { state: 'visible' });
        // Click restore tab and return to create tab to verify subview navigation
        const restoreBtn = p.getByRole('button', { name: 'バックアップから復元' }).first();
        await restoreBtn.click();
        await p.getByRole('button', { name: '新規作成へ戻る' }).first().click();
      },
    });
  });

  test('standalone-gate-create-mobile-dark', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-gate-create-mobile-dark',
        title: '暗号化金庫作成ゲート画面（スマホ 375×812・ダーク）',
        category: 'standalone',
        route: '/app',
        viewport: { width: 375, height: 812 },
        theme: 'dark',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.goto('/app', { waitUntil: 'networkidle' });
        await p.waitForSelector('[data-testid="vault-gate-topbar"]', { state: 'visible' });
        await p.getByTestId('vault-gate-topbar-theme-toggle').click();
        await p.waitForFunction(() => document.documentElement.classList.contains('dark'));
      },
    });
  });

  test('standalone-guest-share-pc-light', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-guest-share-pc-light',
        title: '限定共有ビューア画面（PC・ライト）',
        category: 'standalone',
        route: '/app#guest-share',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.goto('/app', { waitUntil: 'networkidle' });
        await p.getByRole('button', { name: '共有パックを開く' }).first().click();
        await p.waitForSelector('[data-testid="share-guest-topbar"]', { state: 'visible' });
      },
    });
  });

  test('standalone-guest-share-mobile-dark', async ({ page }) => {
    await runVisualCaptureCase({
      page,
      meta: {
        id: 'standalone-guest-share-mobile-dark',
        title: '限定共有ビューア画面（スマホ 375×812・ダーク）',
        category: 'standalone',
        route: '/app#guest-share',
        viewport: { width: 375, height: 812 },
        theme: 'dark',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.goto('/app', { waitUntil: 'networkidle' });
        await p.getByRole('button', { name: '共有パックを開く' }).first().click();
        await p.waitForSelector('[data-testid="share-guest-topbar"]', { state: 'visible' });
        await p.getByTestId('share-guest-topbar-theme-toggle').click();
        await p.waitForFunction(() => document.documentElement.classList.contains('dark'));
      },
    });
  });
});

// ============================================================================
// Categories B, C, D: Unlocked Workspace, Overlays, Privacy & Stress (18 scenarios)
// ============================================================================
test.describe('Categories B/C/D: Unlocked Synthetic Demo Workspace & Quality', () => {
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

  const ensureDemoSeededInsideCase = async (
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

  test('workspace-empty-graph-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      meta: {
        id: 'workspace-empty-graph-pc-light',
        title: '関係マップ・初期空状態（PC・ライト）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, 'ノードキャンバス');
      },
    });
  });

  test('workspace-demo-graph-pc-light', async () => {
    test.setTimeout(90_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-graph-pc-light',
        title: '関係マップ・合成デモデータ配置済（PC・ライト）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, 'ノードキャンバス');
      },
    });
  });

  test('workspace-demo-graph-pc-dark-lg', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-graph-pc-dark-lg',
        title: '関係マップ・合成デモ（PC・ダーク・大 19px）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'dark',
        fontSize: 'lg',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, 'ノードキャンバス');
        await setWorkspaceDisplaySettings(p, 'dark', 'lg');
      },
      cleanup: async (p) => {
        await setWorkspaceDisplaySettings(p, 'light', 'md');
      },
    });
  });

  test('workspace-demo-timeline-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-timeline-pc-light',
        title: '時系列・相関図・期限ビュー（PC・ライト）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, '時系列・相関図・期限');
      },
      cleanup: async (p) => {
        await ensureRelationMapSheetActive(p);
      },
    });
  });

  test('workspace-demo-evidence-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-evidence-pc-light',
        title: '証跡・文書・チャット管理（PC・ライト）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, '証跡・文書・チャット');
      },
    });
  });

  test('workspace-demo-payments-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-payments-pc-light',
        title: '契約・金銭精算台帳（PC・ライト）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, '契約・金銭精算');
      },
    });
  });

  test('workspace-demo-law-ai-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-law-ai-pc-light',
        title: '法令・AI 検証ビュー（PC・ライト）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, '法令・AI 検証');
      },
    });
  });

  test('workspace-demo-output-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-output-pc-light',
        title: '提出・催告・共有出力ビュー（PC・ライト）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, '提出・催告・共有');
      },
    });
  });

  test('workspace-demo-cross-pseudonyms-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-cross-pseudonyms-pc-light',
        title: '仮名ルール横断管理（PC・ライト）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, '仮名ルール横断管理');
      },
    });
  });

  test('workspace-demo-settings-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-settings-pc-light',
        title: 'ワークスペース設定・ゴミ箱（PC・ライト）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, 'ワークスペース設定');
      },
    });
  });

  test('workspace-demo-global-vault-pc-dark', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'workspace-demo-global-vault-pc-dark',
        title: '金庫・セキュリティ全体設定（PC・ダーク）',
        category: 'workspace',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'dark',
        fontSize: 'md',
      },
      setup: async (p) => {
        await navigateUnifiedView(p, '金庫・セキュリティ');
        await setWorkspaceDisplaySettings(p, 'dark', 'md');
      },
      cleanup: async (p) => {
        await setWorkspaceDisplaySettings(p, 'light', 'md');
      },
    });
  });

  test('overlay-ai-consultant-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'overlay-ai-consultant-pc-light',
        title: '右ドック AI相談パネル展開（PC・ライト）',
        category: 'overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await ensureRelationMapSheetActive(p);
        await p.getByRole('button', { name: 'AI相談パネルを開閉' }).first().click();
      },
      cleanup: async (p) => {
        await p.getByRole('button', { name: 'AI相談パネルを開閉' }).first().click();
      },
    });
  });

  test('overlay-global-search-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'overlay-global-search-pc-light',
        title: '横断検索モーダル展開（PC・ライト）',
        category: 'overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await ensureRelationMapSheetActive(p);
        await p
          .getByRole('button', { name: /ID・証拠・出来事・金額・人物を横断検索/ })
          .first()
          .click();
        await p.waitForSelector('[data-search-modal="true"]', { state: 'visible' });
      },
      cleanup: async (p) => {
        await p.keyboard.press('Escape');
      },
    });
  });

  test('overlay-modeless-editor-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'overlay-modeless-editor-pc-light',
        title: 'モーダレス編集ウィンドウ展開（PC・ライト）',
        category: 'overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await ensureRelationMapSheetActive(p);
        await p.getByRole('button', { name: 'ノードを追加' }).first().click();
        await p.waitForTimeout(150);
        const item = p.getByRole('menuitem', { name: '出来事を記録' }).first();
        if (await item.isVisible().catch(() => false)) {
          await item.click();
        } else {
          await p.getByRole('button', { name: '出来事を記録' }).first().click();
        }
        await p.waitForSelector('input[aria-label="出来事タイトル"]', { state: 'visible' });
      },
      cleanup: async (p) => {
        const modelessFrame = p.locator('section[data-modeless-window="true"]').first();
        const closeBtn = modelessFrame.getByRole('button', { name: '閉じる', exact: true }).first();
        if (await closeBtn.isVisible().catch(() => false)) {
          await closeBtn.click();
        } else {
          await p.keyboard.press('Escape');
        }
        await modelessFrame.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
      },
    });
  });

  test('overlay-header-dropdown-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'overlay-header-dropdown-pc-light',
        title: 'ヘッダー説明付きドロップダウン展開（PC・ライト）',
        category: 'overlay',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.locator('[data-header-menu-id="lock"] button').first().click();
      },
      cleanup: async (p) => {
        await p.keyboard.press('Escape');
      },
    });
  });

  test('overlay-mobile-drawer-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'overlay-mobile-drawer-light',
        title: 'モバイル関係マップ＆サイドドロワー展開（スマホ 375×812・ライト）',
        category: 'overlay',
        route: '/app',
        viewport: { width: 375, height: 812 },
        theme: 'light',
        fontSize: 'md',
      },
      setup: async (p) => {
        await p.getByRole('button', { name: 'ナビゲーションメニューを開く' }).first().click();
        await p.waitForSelector(
          '[data-testid="mobile-sidebar-drawer"] nav[aria-label="統合サイドバーナビゲーション"]',
          {
            state: 'visible',
          },
        );
      },
      cleanup: async (p) => {
        await p.keyboard.press('Escape');
        await p.setViewportSize({ width: 1280, height: 800 });
      },
    });
  });

  test('quality-live-pseudonym-pc-light', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'quality-live-pseudonym-pc-light',
        title: 'ライブ仮名モード ON（ダミー実名露出ゼロ検証・PC・ライト）',
        category: 'quality',
        route: '/app',
        viewport: { width: 1280, height: 800 },
        theme: 'light',
        fontSize: 'md',
      },
      checkPseudonymZeroLeakTokens: SYNTHETIC_SENSITIVE_TOKENS,
      setup: async (p) => {
        await ensureRelationMapSheetActive(p);
        await p.locator('[data-header-menu-id="name-display"] button').first().click();
        await p.waitForTimeout(150);
        await p.getByText('ライブ仮名表示（実名マスク ON）').first().click();
        await p.waitForTimeout(300);
      },
    });
  });

  test('quality-mobile-workspace-dark-lg', async () => {
    test.setTimeout(60_000);
    await runVisualCaptureCase({
      page: sharedPage,
      beforeSetup: ensureDemoSeededInsideCase,
      meta: {
        id: 'quality-mobile-workspace-dark-lg',
        title: 'モバイル・ワークスペース最厳条件（スマホ 375×812・ダーク・大 19px）',
        category: 'quality',
        route: '/app',
        viewport: { width: 375, height: 812 },
        theme: 'dark',
        fontSize: 'lg',
      },
      setup: async (p) => {
        await setWorkspaceDisplaySettings(p, 'dark', 'lg');
      },
      cleanup: async (p) => {
        await setWorkspaceDisplaySettings(p, 'light', 'md');
      },
    });
  });
});
