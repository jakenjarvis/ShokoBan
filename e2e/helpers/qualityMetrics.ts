import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

export interface QualityMetricsSnapshot {
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly horizontalOverflowPx: number;
  readonly clippedElementCount: number;
  readonly clippedElementSamples: readonly string[];
  readonly overlappingButtonPairs: readonly string[];
  readonly totalVisibleButtons: number;
  readonly undersizedButtonCount: number;
  readonly undersizedButtonSamples: readonly string[];
  readonly fixedHeaderRatioPct: number;
  readonly documentHasDarkClass: boolean;
  readonly rootFontSizePx: number;
  readonly brokenImageCount: number;
  readonly httpErrorCount: number;
  readonly httpErrorSamples: readonly string[];
  readonly consoleErrors: readonly string[];
  readonly pageErrors: readonly string[];
  readonly pseudonymLeakCount: number;
  readonly pseudonymLeakSamples: readonly string[];
  readonly axeCriticalCount: number;
  readonly axeSeriousCount: number;
  readonly axeModerateCount: number;
  readonly axeViolationSamples: readonly string[];
}

export const EMPTY_QUALITY_METRICS: QualityMetricsSnapshot = {
  scrollWidth: 0,
  clientWidth: 0,
  horizontalOverflowPx: 0,
  clippedElementCount: 0,
  clippedElementSamples: [],
  overlappingButtonPairs: [],
  totalVisibleButtons: 0,
  undersizedButtonCount: 0,
  undersizedButtonSamples: [],
  fixedHeaderRatioPct: 0,
  documentHasDarkClass: false,
  rootFontSizePx: 16,
  brokenImageCount: 0,
  httpErrorCount: 0,
  httpErrorSamples: [],
  consoleErrors: [],
  pageErrors: [],
  pseudonymLeakCount: 0,
  pseudonymLeakSamples: [],
  axeCriticalCount: 0,
  axeSeriousCount: 0,
  axeModerateCount: 0,
  axeViolationSamples: [],
};

export interface QualityEvaluationOptions {
  readonly expectedTheme: 'light' | 'dark';
  readonly expectedFontSizePx: 14 | 16 | 19;
  readonly isMobileViewport: boolean;
  readonly checkPseudonymZeroLeakTokens?: readonly string[];
  readonly checkAssetEndpoints?: boolean;
  readonly consoleErrors: readonly string[];
  readonly pageErrors: readonly string[];
  readonly httpErrors: readonly string[];
}

export interface QualityEvaluationResult {
  readonly metrics: QualityMetricsSnapshot;
  readonly failures: readonly string[];
}

const MOBILE_MIN_TAP_PX = 43.5;
const MOBILE_MAX_HEADER_RATIO_PCT = 15;

export async function collectAndEvaluateQualityMetrics(
  page: Page,
  options: QualityEvaluationOptions,
): Promise<QualityEvaluationResult> {
  const failures: string[] = [];

  const domMetrics = await page.evaluate(
    ({ minTapPx, isMobile, sensitiveTokens }) => {
      const doc = document.documentElement;
      const viewportWidth = doc.clientWidth;
      const viewportHeight = window.innerHeight || doc.clientHeight || 1;
      const scrollWidth = doc.scrollWidth;
      const horizontalOverflowPx = Math.max(0, scrollWidth - viewportWidth);

      const isVisible = (el: Element): boolean => {
        const style = window.getComputedStyle(el);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          Number.parseFloat(style.opacity) === 0
        ) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0.5 && rect.height > 0.5;
      };

      const hasHorizontalScrollAncestor = (el: Element): boolean => {
        let cur = el.parentElement;
        while (cur && cur !== document.body && cur !== document.documentElement) {
          const st = window.getComputedStyle(cur);
          if (
            st.overflowX === 'auto' ||
            st.overflowX === 'scroll' ||
            st.overflowX === 'hidden' ||
            cur.hasAttribute('data-canvas-viewport')
          ) {
            return true;
          }
          cur = cur.parentElement;
        }
        return false;
      };

      const describeElement = (el: Element): string => {
        const tag = el.tagName.toLowerCase();
        const testId = el.getAttribute('data-testid');
        const aria = el.getAttribute('aria-label');
        const text = (aria || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28);
        const rect = el.getBoundingClientRect();
        const idPart = testId ? `[data-testid="${testId}"]` : '';
        return `${tag}${idPart} "${text || '(no-label)'}" (${Math.round(rect.width)}x${Math.round(rect.height)}px)`;
      };

      // M-01 (2): Clipped visible elements overflowing right viewport edge outside scroll containers
      const candidateSelector = 'h1, h2, button, a, input, select, textarea';
      const clippedSamples: string[] = [];
      let clippedElementCount = 0;
      for (const el of Array.from(document.querySelectorAll(candidateSelector))) {
        if (!isVisible(el) || hasHorizontalScrollAncestor(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.right > viewportWidth + 1.5 && rect.left < viewportWidth) {
          clippedElementCount += 1;
          if (clippedSamples.length < 10) {
            clippedSamples.push(
              `${describeElement(el)} right=${Math.round(rect.right)}>${viewportWidth}`,
            );
          }
        }
      }
      // M-01 (2b): Crushed canvas node cards (e.g. max-w-full collapsing inside 0-width absolute transform layer)
      for (const card of Array.from(document.querySelectorAll('article[data-canvas-node="true"]'))) {
        if (!isVisible(card)) continue;
        const layoutWidth =
          card instanceof HTMLElement ? card.offsetWidth : card.getBoundingClientRect().width;
        if (layoutWidth < 100) {
          clippedElementCount += 1;
          if (clippedSamples.length < 10) {
            clippedSamples.push(
              `${describeElement(card)} crushed-width=${Math.round(layoutWidth)}<100`,
            );
          }
        }
      }

      // M-01 (3): Overlapping visible interactive controls inside header / nav / toolbar
      const overlappingPairs: string[] = [];
      const barContainers = Array.from(
        document.querySelectorAll('header, nav, [role="toolbar"]'),
      ).filter(isVisible);
      for (const container of barContainers) {
        const controls = Array.from(container.querySelectorAll('button, a')).filter(isVisible);
        for (let i = 0; i < controls.length; i += 1) {
          const a = controls[i];
          const ra = a.getBoundingClientRect();
          for (let j = i + 1; j < controls.length; j += 1) {
            const b = controls[j];
            if (a.contains(b) || b.contains(a)) continue;
            const rb = b.getBoundingClientRect();
            const overlapW = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
            const overlapH = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
            if (overlapW > 2 && overlapH > 2 && overlappingPairs.length < 10) {
              overlappingPairs.push(`${describeElement(a)} <-> ${describeElement(b)}`);
            }
          }
        }
      }

      // M-02 (1): Visible buttons tap target size
      const allButtons = Array.from(document.querySelectorAll('button')).filter(isVisible);
      const undersizedButtons = allButtons.filter((el) => {
        const rect = el.getBoundingClientRect();
        return Math.min(rect.width, rect.height) < minTapPx;
      });
      const undersizedButtonSamples = undersizedButtons.slice(0, 10).map(describeElement);

      // M-02 (2): Top fixed/sticky header ratio (excluding open modals/drawers)
      let fixedHeaderHeightPx = 0;
      for (const el of Array.from(document.querySelectorAll('header'))) {
        if (!isVisible(el)) continue;
        if (el.closest('[role="dialog"], [data-mobile-quick-drawer="true"]')) continue;
        const st = window.getComputedStyle(el);
        if (st.position === 'fixed' || st.position === 'sticky') {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 4 && rect.height < viewportHeight * 0.5) {
            fixedHeaderHeightPx += rect.height;
          }
        }
      }
      const fixedHeaderRatioPct = Number(((fixedHeaderHeightPx / viewportHeight) * 100).toFixed(2));

      // M-03: Theme & root font size
      const documentHasDarkClass = doc.classList.contains('dark');
      const rootFontSizePx = Number.parseFloat(window.getComputedStyle(doc).fontSize) || 16;

      // M-06 (4): Visible broken images
      let brokenImageCount = 0;
      for (const img of Array.from(document.querySelectorAll('img'))) {
        if (!isVisible(img)) continue;
        if (!img.complete || img.naturalWidth === 0) {
          brokenImageCount += 1;
        }
      }

      // M-05: Pseudonym zero-leak scan across body innerText and document.title
      const pseudonymLeakSamples: string[] = [];
      let pseudonymLeakCount = 0;
      if (sensitiveTokens.length > 0) {
        const titleText = document.title || '';
        const bodyText = document.body?.innerText || '';
        for (const token of sensitiveTokens) {
          if (titleText.includes(token)) {
            pseudonymLeakCount += 1;
            pseudonymLeakSamples.push(`document.title contains "${token}"`);
          }
          let idx = bodyText.indexOf(token);
          while (idx !== -1) {
            pseudonymLeakCount += 1;
            if (pseudonymLeakSamples.length < 10) {
              const snippet = bodyText
                .slice(Math.max(0, idx - 16), idx + token.length + 16)
                .replace(/\s+/g, ' ');
              pseudonymLeakSamples.push(`body: "...${snippet}..."`);
            }
            idx = bodyText.indexOf(token, idx + token.length);
          }
        }
      }

      return {
        scrollWidth,
        clientWidth: viewportWidth,
        horizontalOverflowPx,
        clippedElementCount,
        clippedElementSamples: clippedSamples,
        overlappingButtonPairs: overlappingPairs,
        totalVisibleButtons: allButtons.length,
        undersizedButtonCount: isMobile ? undersizedButtons.length : 0,
        undersizedButtonSamples: isMobile ? undersizedButtonSamples : [],
        fixedHeaderRatioPct,
        documentHasDarkClass,
        rootFontSizePx,
        brokenImageCount,
        pseudonymLeakCount,
        pseudonymLeakSamples,
      };
    },
    {
      minTapPx: MOBILE_MIN_TAP_PX,
      isMobile: options.isMobileViewport,
      sensitiveTokens: options.checkPseudonymZeroLeakTokens ?? [],
    },
  );

  // M-06 (5): Representative endpoint health check (/fonts/BIZUDPGothic-Regular.ttf + PWA manifest)
  const extraHttpErrors = [...options.httpErrors];
  if (options.checkAssetEndpoints) {
    const endpointChecks = await page.evaluate(async () => {
      const errors: string[] = [];
      const fontRes = await fetch('/fonts/BIZUDPGothic-Regular.ttf', { method: 'GET' });
      if (!fontRes.ok) {
        errors.push(`GET /fonts/BIZUDPGothic-Regular.ttf -> HTTP ${fontRes.status}`);
      }
      const manifestLink = document.querySelector('link[rel="manifest"]');
      const manifestHref = manifestLink?.getAttribute('href') || '/manifest.webmanifest';
      const manifestRes = await fetch(manifestHref, { method: 'GET' });
      if (!manifestRes.ok) {
        errors.push(`GET ${manifestHref} -> HTTP ${manifestRes.status}`);
      }
      return errors;
    });
    extraHttpErrors.push(...endpointChecks);
  }

  // M-07: @axe-core/playwright WCAG 2.0/2.1 A/AA automated audit
  let axeCriticalCount = 0;
  let axeSeriousCount = 0;
  let axeModerateCount = 0;
  const axeViolationSamples: string[] = [];
  try {
    const axeResult = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    for (const violation of axeResult.violations) {
      const impact = violation.impact ?? 'minor';
      if (impact === 'critical') axeCriticalCount += 1;
      else if (impact === 'serious') axeSeriousCount += 1;
      else if (impact === 'moderate') axeModerateCount += 1;
      if (
        (impact === 'critical' || impact === 'serious' || axeViolationSamples.length < 5) &&
        axeViolationSamples.length < 10
      ) {
        const targets = violation.nodes
          .slice(0, 5)
          .map((n) => n.target.join(' '))
          .filter(Boolean)
          .join(', ');
        axeViolationSamples.push(
          `[${impact}] ${violation.id} (${violation.nodes.length} nodes): ${violation.help} (${targets})`,
        );
      }
    }
  } catch (axeErr) {
    failures.push(`axe-core analysis failed: ${axeErr instanceof Error ? axeErr.message : String(axeErr)}`);
  }

  // Evaluate formal assertions M-01..M-07
  if (domMetrics.horizontalOverflowPx > 1) {
    failures.push(
      `[M-01] Horizontal overflow: scrollWidth=${domMetrics.scrollWidth} > clientWidth=${domMetrics.clientWidth} (+${domMetrics.horizontalOverflowPx}px)`,
    );
  }
  if (domMetrics.clippedElementCount > 0) {
    failures.push(
      `[M-01] Clipped elements (${domMetrics.clippedElementCount}): ${domMetrics.clippedElementSamples.slice(0, 3).join('; ')}`,
    );
  }
  if (domMetrics.overlappingButtonPairs.length > 0) {
    failures.push(
      `[M-01] Overlapping controls: ${domMetrics.overlappingButtonPairs.slice(0, 3).join('; ')}`,
    );
  }
  if (options.isMobileViewport) {
    if (domMetrics.undersizedButtonCount > 0) {
      failures.push(
        `[M-02] Mobile tap targets < 44px (${domMetrics.undersizedButtonCount}): ${domMetrics.undersizedButtonSamples.slice(0, 4).join('; ')}`,
      );
    }
    if (domMetrics.fixedHeaderRatioPct > MOBILE_MAX_HEADER_RATIO_PCT) {
      failures.push(
        `[M-02] Mobile fixed header ratio ${domMetrics.fixedHeaderRatioPct}% exceeds ${MOBILE_MAX_HEADER_RATIO_PCT}%`,
      );
    }
  }
  if (options.expectedTheme === 'dark' && !domMetrics.documentHasDarkClass) {
    failures.push('[M-03] Expected html.dark class in dark mode');
  }
  if (options.expectedTheme === 'light' && domMetrics.documentHasDarkClass) {
    failures.push('[M-03] Expected html.dark class to be absent in light mode');
  }
  if (Math.abs(domMetrics.rootFontSizePx - options.expectedFontSizePx) > 0.5) {
    failures.push(
      `[M-03] Expected root font-size ${options.expectedFontSizePx}px, got ${domMetrics.rootFontSizePx}px`,
    );
  }
  if (domMetrics.pseudonymLeakCount > 0) {
    failures.push(
      `[M-05] Live pseudonym leak detected (${domMetrics.pseudonymLeakCount}): ${domMetrics.pseudonymLeakSamples.slice(0, 3).join('; ')}`,
    );
  }
  if (options.consoleErrors.length > 0) {
    failures.push(`[M-06] Console errors (${options.consoleErrors.length}): ${options.consoleErrors[0]}`);
  }
  if (options.pageErrors.length > 0) {
    failures.push(`[M-06] Page errors (${options.pageErrors.length}): ${options.pageErrors[0]}`);
  }
  if (extraHttpErrors.length > 0) {
    failures.push(`[M-06] HTTP errors (${extraHttpErrors.length}): ${extraHttpErrors[0]}`);
  }
  if (domMetrics.brokenImageCount > 0) {
    failures.push(`[M-06] Broken images detected: ${domMetrics.brokenImageCount}`);
  }
  if (axeCriticalCount > 0 || axeSeriousCount > 0) {
    failures.push(
      `[M-07] Accessibility violations (critical=${axeCriticalCount}, serious=${axeSeriousCount}): ${axeViolationSamples.slice(0, 3).join('; ')}`,
    );
  }

  return {
    metrics: {
      ...domMetrics,
      httpErrorCount: extraHttpErrors.length,
      httpErrorSamples: extraHttpErrors.slice(0, 10),
      consoleErrors: options.consoleErrors.slice(0, 10),
      pageErrors: options.pageErrors.slice(0, 10),
      axeCriticalCount,
      axeSeriousCount,
      axeModerateCount,
      axeViolationSamples,
    },
    failures,
  };
}
