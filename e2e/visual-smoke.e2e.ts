import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

interface VisualCaseSpec {
  readonly id: string;
  readonly label: string;
  readonly route: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly theme: 'light' | 'dark';
}

interface LayoutMetrics {
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly horizontalOverflowPx: number;
  readonly totalVisibleButtons: number;
  readonly undersizedButtonCount: number;
  readonly undersizedButtonSamples: readonly string[];
  readonly documentHasDarkClass: boolean;
}

interface ManifestCaseRecord {
  readonly id: string;
  readonly label: string;
  readonly route: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly theme: 'light' | 'dark';
  readonly filename: string;
  readonly relativePath: string;
  readonly publicUrl: string | null;
  readonly passed: boolean;
  readonly consoleErrors: readonly string[];
  readonly pageErrors: readonly string[];
  readonly metrics: LayoutMetrics;
  readonly failureReason: string | null;
}

const VISUAL_CASES: readonly VisualCaseSpec[] = [
  {
    id: 'landing-desktop-light',
    label: '初期画面（PC 1280×800 / ライト）',
    route: '/',
    viewport: { width: 1280, height: 800 },
    theme: 'light',
  },
  {
    id: 'landing-desktop-dark',
    label: '初期画面（PC 1280×800 / ダーク）',
    route: '/',
    viewport: { width: 1280, height: 800 },
    theme: 'dark',
  },
  {
    id: 'landing-mobile-light',
    label: '初期画面（スマホ 375×812 / ライト）',
    route: '/',
    viewport: { width: 375, height: 812 },
    theme: 'light',
  },
  {
    id: 'landing-mobile-dark',
    label: '初期画面（スマホ 375×812 / ダーク）',
    route: '/',
    viewport: { width: 375, height: 812 },
    theme: 'dark',
  },
];

const MIN_TAP_DIMENSION_PX = 36;
const VISUAL_SITE_ROOT = path.resolve(process.cwd(), 'visual-site');
const LATEST_DIR = path.join(VISUAL_SITE_ROOT, 'latest');

function resolvePublicBaseUrl(): string | null {
  const raw = process.env.VISUAL_PAGES_BASE_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, '');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function writeManifestAndGallery(records: readonly ManifestCaseRecord[]): void {
  fs.mkdirSync(LATEST_DIR, { recursive: true });
  fs.writeFileSync(path.join(VISUAL_SITE_ROOT, '.nojekyll'), '', 'utf8');

  const baseUrl = resolvePublicBaseUrl();
  const passedCount = records.filter((item) => item.passed).length;
  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    commitSha: process.env.GITHUB_SHA ?? 'local',
    runId: process.env.GITHUB_RUN_ID ?? 'local',
    runNumber: process.env.GITHUB_RUN_NUMBER ?? 'local',
    repository: process.env.GITHUB_REPOSITORY ?? 'local',
    baseUrl,
    summary: {
      total: records.length,
      passed: passedCount,
      failed: records.length - passedCount,
      allPassed: records.length > 0 && passedCount === records.length,
    },
    cases: records,
  };

  fs.writeFileSync(
    path.join(LATEST_DIR, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );

  const cardsHtml = records
    .map((item) => {
      const statusBadge = item.passed ? 'PASS' : 'FAIL';
      const statusColor = item.passed ? '#166534' : '#991b1b';
      const statusBg = item.passed ? '#dcfce7' : '#fee2e2';
      return `<article style="border:1px solid #cbd5e1;border-radius:10px;padding:16px;background:#fff;">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
    <h2 style="margin:0;font-size:16px;">${escapeHtml(item.label)}</h2>
    <span style="padding:2px 8px;border-radius:6px;font-size:12px;font-weight:700;color:${statusColor};background:${statusBg};">${statusBadge}</span>
  </div>
  <p style="margin:0 0 8px;font-size:12px;color:#475569;">
    <code>${escapeHtml(item.id)}</code> | ${item.viewport.width}×${item.viewport.height} | theme=${escapeHtml(item.theme)} | overflow=${item.metrics.horizontalOverflowPx}px | darkClass=${String(item.metrics.documentHasDarkClass)} | consoleErrors=${item.consoleErrors.length} | pageErrors=${item.pageErrors.length} | buttons&lt;${MIN_TAP_DIMENSION_PX}px=${item.metrics.undersizedButtonCount}/${item.metrics.totalVisibleButtons}
  </p>
  ${item.failureReason ? `<p style="margin:0 0 8px;font-size:12px;color:#991b1b;">Failure: ${escapeHtml(item.failureReason)}</p>` : ''}
  <a href="./latest/${escapeHtml(item.filename)}" target="_blank" rel="noopener noreferrer">
    <img src="./latest/${escapeHtml(item.filename)}" alt="${escapeHtml(item.label)}" style="width:100%;height:auto;border:1px solid #e2e8f0;border-radius:6px;" />
  </a>
</article>`;
    })
    .join('\n');

  const indexHtml = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ShokoBan Visual Verification Report</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;margin:0;padding:24px;">
  <header style="max-width:1280px;margin:0 auto 20px;">
    <h1 style="margin:0 0 6px;font-size:22px;">ShokoBan Visual Verification Report (Latest)</h1>
    <p style="margin:0;font-size:13px;color:#475569;">
      Generated: ${escapeHtml(manifest.generatedAt)} | Commit: <code>${escapeHtml(manifest.commitSha)}</code> |
      Passed: <strong>${passedCount}/${records.length}</strong> |
      <a href="./latest/manifest.json">latest/manifest.json</a>
    </p>
  </header>
  <main style="max-width:1280px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:16px;">
    ${cardsHtml}
  </main>
</body>
</html>
`;

  fs.writeFileSync(path.join(VISUAL_SITE_ROOT, 'index.html'), indexHtml, 'utf8');
}

test.describe('ShokoBan Visual Smoke Verification (Step 2 PoC)', () => {
  const collectedRecords: ManifestCaseRecord[] = [];

  test.beforeAll(() => {
    fs.rmSync(VISUAL_SITE_ROOT, { recursive: true, force: true });
    fs.mkdirSync(LATEST_DIR, { recursive: true });
  });

  test.afterAll(() => {
    writeManifestAndGallery(collectedRecords);
  });

  for (const spec of VISUAL_CASES) {
    test(spec.id, async ({ page }) => {
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          consoleErrors.push(msg.text());
        }
      });
      page.on('pageerror', (err) => {
        pageErrors.push(err.message);
      });

      await page.setViewportSize(spec.viewport);
      await page.goto(spec.route, { waitUntil: 'networkidle' });
      await page.waitForSelector('h1', { state: 'visible' });

      if (spec.theme === 'dark') {
        const darkToggle = page.locator('button[aria-label*="ダークモード"]').first();
        await expect(darkToggle).toBeVisible();
        await darkToggle.click();
        await expect
          .poll(async () => page.evaluate(() => document.documentElement.classList.contains('dark')))
          .toBe(true);
        await page.waitForTimeout(250);
      } else {
        await expect
          .poll(async () => page.evaluate(() => document.documentElement.classList.contains('dark')))
          .toBe(false);
      }

      const metrics = await page.evaluate((minTapPx) => {
        const doc = document.documentElement;
        const scrollWidth = doc.scrollWidth;
        const clientWidth = doc.clientWidth;
        const buttons = Array.from(document.querySelectorAll('button'));
        const visibleButtons = buttons.filter((el) => {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
        const undersized = visibleButtons.filter((el) => {
          const rect = el.getBoundingClientRect();
          return Math.min(rect.width, rect.height) < minTapPx;
        });
        const samples = undersized.slice(0, 8).map((el) => {
          const rect = el.getBoundingClientRect();
          const text = (el.getAttribute('aria-label') || el.textContent || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 32);
          return `${text || '(no-label)'} (${Math.round(rect.width)}x${Math.round(rect.height)}px)`;
        });
        return {
          scrollWidth,
          clientWidth,
          horizontalOverflowPx: Math.max(0, scrollWidth - clientWidth),
          totalVisibleButtons: visibleButtons.length,
          undersizedButtonCount: undersized.length,
          undersizedButtonSamples: samples,
          documentHasDarkClass: doc.classList.contains('dark'),
        };
      }, MIN_TAP_DIMENSION_PX);

      const filename = `${spec.id}.png`;
      const screenshotPath = path.join(LATEST_DIR, filename);
      await page.screenshot({ path: screenshotPath, fullPage: true });

      const baseUrl = resolvePublicBaseUrl();
      const relativePath = `latest/${filename}`;
      const publicUrl = baseUrl ? `${baseUrl}/${relativePath}` : null;

      const failures: string[] = [];
      if (metrics.horizontalOverflowPx > 1) {
        failures.push(
          `Horizontal overflow detected: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`,
        );
      }
      if (consoleErrors.length > 0) {
        failures.push(`Console errors: ${consoleErrors.join(' | ')}`);
      }
      if (pageErrors.length > 0) {
        failures.push(`Page errors: ${pageErrors.join(' | ')}`);
      }
      if (spec.theme === 'dark' && !metrics.documentHasDarkClass) {
        failures.push('Expected html.dark class to be active in dark mode');
      }

      collectedRecords.push({
        id: spec.id,
        label: spec.label,
        route: spec.route,
        viewport: spec.viewport,
        theme: spec.theme,
        filename,
        relativePath,
        publicUrl,
        passed: failures.length === 0,
        consoleErrors,
        pageErrors,
        metrics,
        failureReason: failures.length > 0 ? failures.join('; ') : null,
      });

      expect(failures, failures.join('\n')).toEqual([]);
    });
  }
});
