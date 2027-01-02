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
  readonly popupCheckCount: number;
  readonly popupViolationCount: number;
  readonly popupViolationSamples: readonly string[];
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
  popupCheckCount: 0,
  popupViolationCount: 0,
  popupViolationSamples: [],
};

export interface PopupRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

export interface PopupVisibilitySnapshot {
  readonly label: string;
  readonly exists: boolean;
  readonly visible: boolean;
  readonly rect: PopupRect;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  /** Fraction of popup area visible after intersecting all overflow-clipping ancestors (0..1). */
  readonly ancestorVisibleRatio: number;
  /** Number of hit-test sample points tested via document.elementFromPoint. */
  readonly hitTestPointCount: number;
  /** Sample points occluded by another unrelated element. */
  readonly occludedHitPoints: readonly string[];
  /** Optional minimum size thresholds (defaults: width >= 80, height >= 40). */
  readonly minWidthPx?: number;
  readonly minHeightPx?: number;
  /** Optional closure verification snapshot (M-08e). */
  readonly closureCheck?: {
    readonly popupStillVisible: boolean;
    readonly lingeringBackdropCount: number;
  };
}

export interface PopupM08EvaluationResult {
  readonly ok: boolean;
  readonly failures: readonly string[];
}

const POPUP_DEFAULT_MIN_WIDTH_PX = 80;
const POPUP_DEFAULT_MIN_HEIGHT_PX = 40;
const POPUP_MIN_ANCESTOR_VISIBLE_RATIO = 0.98;
const POPUP_VIEWPORT_TOLERANCE_PX = 1;

export function evaluatePopupVisibilityMetrics(
  snapshot: PopupVisibilitySnapshot,
): PopupM08EvaluationResult {
  const failures: string[] = [];
  const minW = snapshot.minWidthPx ?? POPUP_DEFAULT_MIN_WIDTH_PX;
  const minH = snapshot.minHeightPx ?? POPUP_DEFAULT_MIN_HEIGHT_PX;

  // M-08a: Exists, visible, and non-crushed dimensions
  if (!snapshot.exists || !snapshot.visible) {
    failures.push(`[M-08] Popup "${snapshot.label}" is not visible in DOM`);
  } else if (snapshot.rect.width < minW || snapshot.rect.height < minH) {
    failures.push(
      `[M-08] Popup "${snapshot.label}" crushed size ${Math.round(snapshot.rect.width)}x${Math.round(snapshot.rect.height)}px (min ${minW}x${minH}px)`,
    );
  }

  // M-08b: Ancestor overflow non-clipping ratio >= 0.98
  if (
    snapshot.exists &&
    snapshot.visible &&
    (!Number.isFinite(snapshot.ancestorVisibleRatio) ||
      snapshot.ancestorVisibleRatio < POPUP_MIN_ANCESTOR_VISIBLE_RATIO)
  ) {
    failures.push(
      `[M-08] Popup "${snapshot.label}" clipped by overflow ancestor (visibleRatio=${snapshot.ancestorVisibleRatio.toFixed(3)} < ${POPUP_MIN_ANCESTOR_VISIBLE_RATIO})`,
    );
  }

  // M-08c: 4-edge viewport containment
  if (snapshot.exists && snapshot.visible) {
    const outLeft = snapshot.rect.left < -POPUP_VIEWPORT_TOLERANCE_PX;
    const outTop = snapshot.rect.top < -POPUP_VIEWPORT_TOLERANCE_PX;
    const outRight = snapshot.rect.right > snapshot.viewportWidth + POPUP_VIEWPORT_TOLERANCE_PX;
    const outBottom = snapshot.rect.bottom > snapshot.viewportHeight + POPUP_VIEWPORT_TOLERANCE_PX;
    if (outLeft || outTop || outRight || outBottom) {
      failures.push(
        `[M-08] Popup "${snapshot.label}" overflows viewport ${snapshot.viewportWidth}x${snapshot.viewportHeight} (rect=${Math.round(snapshot.rect.left)},${Math.round(snapshot.rect.top)}..${Math.round(snapshot.rect.right)},${Math.round(snapshot.rect.bottom)})`,
      );
    }
  }

  // M-08d: Front-most elementFromPoint hit test (no occlusion by unrelated elements)
  if (snapshot.exists && snapshot.visible) {
    if (snapshot.hitTestPointCount <= 0) {
      failures.push(`[M-08] Popup "${snapshot.label}" had 0 hit-test sample points`);
    } else if (snapshot.occludedHitPoints.length > 0) {
      failures.push(
        `[M-08] Popup "${snapshot.label}" occluded at ${snapshot.occludedHitPoints.length}/${snapshot.hitTestPointCount} hit-test points: ${snapshot.occludedHitPoints.slice(0, 3).join('; ')}`,
      );
    }
  }

  // M-08e: Clean dismissal & zero lingering backdrop
  if (snapshot.closureCheck) {
    if (snapshot.closureCheck.popupStillVisible) {
      failures.push(`[M-08] Popup "${snapshot.label}" remained visible after close action`);
    }
    if (snapshot.closureCheck.lingeringBackdropCount > 0) {
      failures.push(
        `[M-08] Popup "${snapshot.label}" left ${snapshot.closureCheck.lingeringBackdropCount} lingering backdrop(s) after close`,
      );
    }
  }

  return {
    ok: failures.length === 0,
    failures,
  };
}

export function evaluateNonOverlapRects(
  labelA: string,
  rectA: PopupRect,
  labelB: string,
  rectB: PopupRect,
): { readonly ok: boolean; readonly overlapAreaPx2: number; readonly failure: string | null } {
  const overlapW = Math.max(0, Math.min(rectA.right, rectB.right) - Math.max(rectA.left, rectB.left));
  const overlapH = Math.max(0, Math.min(rectA.bottom, rectB.bottom) - Math.max(rectA.top, rectB.top));
  const overlapAreaPx2 = Math.round(overlapW * overlapH);
  if (overlapAreaPx2 > 0) {
    return {
      ok: false,
      overlapAreaPx2,
      failure: `[M-08] Elements overlap (${overlapAreaPx2}px²): "${labelA}" <-> "${labelB}"`,
    };
  }
  return { ok: true, overlapAreaPx2: 0, failure: null };
}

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
      popupCheckCount: 0,
      popupViolationCount: 0,
      popupViolationSamples: [],
    },
    failures,
  };
}

export async function measureAndEvaluatePopupM08(
  page: Page,
  selector: string,
  options: {
    readonly label: string;
    readonly minWidthPx?: number;
    readonly minHeightPx?: number;
    readonly checkClosureAfter?: () => Promise<void>;
    readonly checkLingeringBackdrops?: boolean;
  },
): Promise<PopupM08EvaluationResult> {
  const openSnapshot = await page.evaluate(
    ({ sel, label, minW, minH }) => {
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth || 1;
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 1;
      const candidates = Array.from(document.querySelectorAll(sel));
      const target =
        candidates.find((el) => {
          const st = window.getComputedStyle(el);
          if (
            st.display === 'none' ||
            st.visibility === 'hidden' ||
            Number.parseFloat(st.opacity) === 0
          ) {
            return false;
          }
          const r = el.getBoundingClientRect();
          return r.width > 0.5 && r.height > 0.5;
        }) ?? candidates[0];

      if (!target) {
        return {
          label,
          exists: false,
          visible: false,
          rect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
          viewportWidth,
          viewportHeight,
          ancestorVisibleRatio: 0,
          hitTestPointCount: 0,
          occludedHitPoints: [] as string[],
          minWidthPx: minW,
          minHeightPx: minH,
        };
      }

      const style = window.getComputedStyle(target);
      const rect = target.getBoundingClientRect();
      const visible =
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        Number.parseFloat(style.opacity) > 0 &&
        rect.width > 0.5 &&
        rect.height > 0.5;

      // Intersect target rect with every ancestor whose overflow clips content
      let clipLeft = rect.left;
      let clipTop = rect.top;
      let clipRight = rect.right;
      let clipBottom = rect.bottom;
      let cur = target.parentElement;
      const isFixedTarget = style.position === 'fixed';
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const curStyle = window.getComputedStyle(cur);
        // A fixed-position element is only clipped by transformed/filtered/contained ancestors
        const clipsFixed =
          curStyle.transform !== 'none' ||
          curStyle.filter !== 'none' ||
          curStyle.perspective !== 'none' ||
          curStyle.contain.includes('paint') ||
          curStyle.contain.includes('layout');
        if (!isFixedTarget || clipsFixed) {
          const clipX =
            curStyle.overflowX === 'hidden' ||
            curStyle.overflowX === 'clip' ||
            curStyle.overflowX === 'auto' ||
            curStyle.overflowX === 'scroll';
          const clipY =
            curStyle.overflowY === 'hidden' ||
            curStyle.overflowY === 'clip' ||
            curStyle.overflowY === 'auto' ||
            curStyle.overflowY === 'scroll';
          if (clipX || clipY) {
            const ar = cur.getBoundingClientRect();
            if (clipX) {
              clipLeft = Math.max(clipLeft, ar.left);
              clipRight = Math.min(clipRight, ar.right);
            }
            if (clipY) {
              clipTop = Math.max(clipTop, ar.top);
              clipBottom = Math.min(clipBottom, ar.bottom);
            }
          }
        }
        cur = cur.parentElement;
      }

      const totalArea = Math.max(0, rect.width * rect.height);
      const visibleW = Math.max(0, clipRight - clipLeft);
      const visibleH = Math.max(0, clipBottom - clipTop);
      const ancestorVisibleRatio = totalArea > 0 ? (visibleW * visibleH) / totalArea : 0;

      // Multi-point elementFromPoint hit test (center + inset corners)
      const insetX = Math.min(12, Math.max(2, rect.width * 0.15));
      const insetY = Math.min(12, Math.max(2, rect.height * 0.15));
      const samplePoints: Array<{ name: string; x: number; y: number }> = [
        { name: 'center', x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        { name: 'top-left', x: rect.left + insetX, y: rect.top + insetY },
        { name: 'top-right', x: rect.right - insetX, y: rect.top + insetY },
        { name: 'bottom-left', x: rect.left + insetX, y: rect.bottom - insetY },
        { name: 'bottom-right', x: rect.right - insetX, y: rect.bottom - insetY },
      ].filter(
        (pt) =>
          pt.x >= 0 &&
          pt.x <= viewportWidth - 1 &&
          pt.y >= 0 &&
          pt.y <= viewportHeight - 1,
      );

      const occludedHitPoints: string[] = [];
      for (const pt of samplePoints) {
        const topEl = document.elementFromPoint(pt.x, pt.y);
        if (!topEl || (topEl !== target && !target.contains(topEl))) {
          const topDesc = topEl
            ? `${topEl.tagName.toLowerCase()}${topEl.getAttribute('data-testid') ? `[data-testid="${topEl.getAttribute('data-testid')}"]` : ''}`
            : 'null';
          occludedHitPoints.push(`${pt.name}(${Math.round(pt.x)},${Math.round(pt.y)})->${topDesc}`);
        }
      }

      return {
        label,
        exists: true,
        visible,
        rect: {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        viewportWidth,
        viewportHeight,
        ancestorVisibleRatio,
        hitTestPointCount: samplePoints.length,
        occludedHitPoints,
        minWidthPx: minW,
        minHeightPx: minH,
      };
    },
    {
      sel: selector,
      label: options.label,
      minW: options.minWidthPx,
      minH: options.minHeightPx,
    },
  );

  let closureCheck: PopupVisibilitySnapshot['closureCheck'];
  if (options.checkClosureAfter) {
    await options.checkClosureAfter();
    await page.waitForTimeout(150);
    closureCheck = await page.evaluate(
      ({ sel, checkBackdrops }) => {
        const stillVisible = Array.from(document.querySelectorAll(sel)).some((el) => {
          const st = window.getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return (
            st.display !== 'none' &&
            st.visibility !== 'hidden' &&
            Number.parseFloat(st.opacity) > 0 &&
            r.width > 0.5 &&
            r.height > 0.5
          );
        });
        const lingeringBackdropCount = checkBackdrops
          ? document.querySelectorAll(
              '[data-popover-backdrop="true"], [data-drawer-backdrop="true"]',
            ).length
          : 0;
        return { popupStillVisible: stillVisible, lingeringBackdropCount };
      },
      { sel: selector, checkBackdrops: options.checkLingeringBackdrops ?? true },
    );
  }

  return evaluatePopupVisibilityMetrics({
    ...openSnapshot,
    closureCheck,
  });
}

export async function measureAndEvaluateNonOverlap(
  page: Page,
  labelA: string,
  selectorA: string,
  labelB: string,
  selectorB: string,
): Promise<{ readonly ok: boolean; readonly overlapAreaPx2: number; readonly failure: string | null }> {
  const rects = await page.evaluate(
    ({ selA, selB }) => {
      const pickVisible = (sel: string): PopupRect | null => {
        for (const el of Array.from(document.querySelectorAll(sel))) {
          const st = window.getComputedStyle(el);
          if (
            st.display === 'none' ||
            st.visibility === 'hidden' ||
            Number.parseFloat(st.opacity) === 0
          ) {
            continue;
          }
          const r = el.getBoundingClientRect();
          if (r.width > 0.5 && r.height > 0.5) {
            return {
              left: r.left,
              top: r.top,
              right: r.right,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            };
          }
        }
        return null;
      };
      return { rectA: pickVisible(selA), rectB: pickVisible(selB) };
    },
    { selA: selectorA, selB: selectorB },
  );

  if (!rects.rectA || !rects.rectB) {
    return {
      ok: false,
      overlapAreaPx2: 0,
      failure: `[M-08] Non-overlap check could not find visible elements: ${!rects.rectA ? labelA : ''} ${!rects.rectB ? labelB : ''}`.trim(),
    };
  }
  return evaluateNonOverlapRects(labelA, rects.rectA, labelB, rects.rectB);
}
