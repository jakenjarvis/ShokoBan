/**
 * v2.7 E2E 品質メトリクス M-08 ＆ 7 カテゴリ 60 件マニフェスト集計単体テスト（Phase 5 Red）
 * 対象ケース: V27-E2E-C01〜C03, V27-E2E-F01〜F05 (REQ-196, REQ-197)
 */
import { describe, expect, it } from 'vitest';
import {
  EMPTY_QUALITY_METRICS,
  evaluateNonOverlapRects,
  evaluatePopupVisibilityMetrics,
  type PopupVisibilitySnapshot,
} from '../qualityMetrics';
import {
  ALL_VISUAL_CASE_IDS,
  BASELINE_VISUAL_CASE_IDS,
  buildVisualGalleryHtml,
  buildVisualManifestV2,
  POPUP_SWEEP_CASE_IDS,
  VISUAL_CATEGORY_META,
  type VisualCaseCategory,
  type VisualCaseRecordV2,
} from '../visualReportBuilder';

function makeValidPopupSnapshot(
  overrides: Partial<PopupVisibilitySnapshot> = {},
): PopupVisibilitySnapshot {
  return {
    label: 'ヘッダーメニュー',
    exists: true,
    visible: true,
    rect: { left: 120, top: 60, right: 380, bottom: 280, width: 260, height: 220 },
    viewportWidth: 1280,
    viewportHeight: 800,
    ancestorVisibleRatio: 1,
    hitTestPointCount: 5,
    occludedHitPoints: [],
    closureCheck: { popupStillVisible: false, lingeringBackdropCount: 0 },
    ...overrides,
  };
}

function inferCategoryFromId(id: string): VisualCaseCategory {
  if (id.startsWith('standalone-')) return 'standalone';
  if (id.startsWith('workspace-')) return 'workspace';
  if (id.startsWith('overlay-')) return 'overlay';
  if (id.startsWith('quality-')) return 'quality';
  if (id.startsWith('popup-')) return 'popup';
  if (id.startsWith('sheet-')) return 'sheet';
  return 'node-overlay';
}

function makeCaseRecord(
  id: string,
  overrides: Partial<VisualCaseRecordV2> = {},
): VisualCaseRecordV2 {
  return {
    id,
    title: `テスト画面 ${id}`,
    category: inferCategoryFromId(id),
    route: '/app',
    viewport: { width: 1280, height: 800 },
    theme: 'light',
    fontSize: 'md',
    image: `${id}.png`,
    relativePath: `latest/${id}.png`,
    publicUrl: `https://example.invalid/latest/${id}.png`,
    status: 'pass',
    errors: [],
    metrics: { ...EMPTY_QUALITY_METRICS, popupCheckCount: 1 },
    ...overrides,
  };
}

describe('v2.7 E2E M-08 & 60-Case Visual Manifest Builder (REQ-196, REQ-197)', () => {
  it('[Confirmation] V27-E2E-C01: builds 7-category 60-case manifest and gallery HTML with zero internal IDs', () => {
    expect(BASELINE_VISUAL_CASE_IDS).toHaveLength(28);
    expect(POPUP_SWEEP_CASE_IDS).toHaveLength(32);
    expect(ALL_VISUAL_CASE_IDS).toHaveLength(60);
    expect(new Set(ALL_VISUAL_CASE_IDS).size).toBe(60);
    expect(VISUAL_CATEGORY_META).toHaveLength(7);

    const records = ALL_VISUAL_CASE_IDS.map((id) => makeCaseRecord(id));
    const manifest = buildVisualManifestV2(records, {
      generatedAt: '2026-12-30T00:00:00.000Z',
      commitSha: 'abc1234',
      runId: '100',
      runNumber: '1',
      repository: 'jakenjarvis/ShokoBan',
      baseUrl: 'https://jakenjarvis.github.io/ShokoBan',
      expectedCaseIds: ALL_VISUAL_CASE_IDS,
    });

    expect(manifest.syntheticDataOnly).toBe(true);
    expect(manifest.summary.expectedTotal).toBe(60);
    expect(manifest.summary.executed).toBe(60);
    expect(manifest.summary.passed).toBe(60);
    expect(manifest.summary.failed).toBe(0);
    expect(manifest.summary.skipped).toBe(0);
    expect(manifest.summary.unexecuted).toBe(0);
    expect(manifest.summary.allPassed).toBe(true);
    expect(manifest.summary.byCategory.popup.passed).toBe(12);
    expect(manifest.summary.byCategory.sheet.passed).toBe(5);
    expect(manifest.summary.byCategory['node-overlay'].passed).toBe(15);

    const html = buildVisualGalleryHtml(manifest);
    for (const cat of VISUAL_CATEGORY_META) {
      expect(html).toContain(cat.heading);
      expect(cat.heading).not.toMatch(/REQ-\d+|U-\d+|D-\d+|M-0[1-8]|Phase\s+\d+/);
      expect(cat.description).not.toMatch(/REQ-\d+|U-\d+|D-\d+|M-0[1-8]|Phase\s+\d+/);
    }
    expect(html).toContain('全 60 画面の自動チェックに合格しています');
  });

  it('[Confirmation] V27-E2E-C02 / C03: M-08 evaluator passes valid popup snapshot and non-overlapping rects', () => {
    const res = evaluatePopupVisibilityMetrics(makeValidPopupSnapshot());
    expect(res.ok).toBe(true);
    expect(res.failures).toEqual([]);

    const nonOverlap = evaluateNonOverlapRects(
      'ノードアクションバー',
      { left: 20, top: 680, right: 620, bottom: 732, width: 600, height: 52 },
      '右下ズームHUD',
      { left: 960, top: 744, right: 1264, bottom: 788, width: 304, height: 44 },
    );
    expect(nonOverlap.ok).toBe(true);
    expect(nonOverlap.overlapAreaPx2).toBe(0);
    expect(nonOverlap.failure).toBeNull();
  });

  it('[Falsification #1/#2] V27-E2E-F01: detects M-08a crushed size and M-08b ancestor overflow clipping (< 0.98)', () => {
    const crushed = evaluatePopupVisibilityMetrics(
      makeValidPopupSnapshot({
        rect: { left: 100, top: 100, right: 160, bottom: 128, width: 60, height: 28 },
      }),
    );
    expect(crushed.ok).toBe(false);
    expect(crushed.failures.some((f) => f.includes('[M-08]') && f.includes('crushed size'))).toBe(
      true,
    );

    const clipped = evaluatePopupVisibilityMetrics(
      makeValidPopupSnapshot({ ancestorVisibleRatio: 0.45 }),
    );
    expect(clipped.ok).toBe(false);
    expect(clipped.failures.some((f) => f.includes('[M-08]') && f.includes('0.450'))).toBe(true);
  });

  it('[Falsification #2/#6] V27-E2E-F02: detects M-08c viewport overflow, M-08d occlusion, and M-08e lingering popup/backdrop', () => {
    const overflowRight = evaluatePopupVisibilityMetrics(
      makeValidPopupSnapshot({
        rect: { left: 1040, top: 60, right: 1320, bottom: 260, width: 280, height: 200 },
      }),
    );
    expect(overflowRight.ok).toBe(false);
    expect(overflowRight.failures.some((f) => f.includes('overflows viewport'))).toBe(true);

    const overflowLeft = evaluatePopupVisibilityMetrics(
      makeValidPopupSnapshot({
        rect: { left: -20, top: 60, right: 240, bottom: 260, width: 260, height: 200 },
      }),
    );
    expect(overflowLeft.ok).toBe(false);

    const occluded = evaluatePopupVisibilityMetrics(
      makeValidPopupSnapshot({
        occludedHitPoints: ['center(250,170)->header[data-testid="top-nav"]'],
      }),
    );
    expect(occluded.ok).toBe(false);
    expect(occluded.failures.some((f) => f.includes('occluded'))).toBe(true);

    const lingering = evaluatePopupVisibilityMetrics(
      makeValidPopupSnapshot({
        closureCheck: { popupStillVisible: true, lingeringBackdropCount: 2 },
      }),
    );
    expect(lingering.ok).toBe(false);
    expect(lingering.failures.some((f) => f.includes('remained visible'))).toBe(true);
    expect(lingering.failures.some((f) => f.includes('lingering backdrop'))).toBe(true);
  });

  it('[Falsification #4/#10] V27-E2E-F03: detects missing (59/60) cases and pins M-08 failures at top of HTML gallery', () => {
    const missingOne = ALL_VISUAL_CASE_IDS.slice(0, 59).map((id) => makeCaseRecord(id));
    const incompleteManifest = buildVisualManifestV2(missingOne, {
      generatedAt: '2026-12-30T00:00:00.000Z',
      commitSha: 'abc1234',
      runId: '101',
      runNumber: '2',
      repository: 'jakenjarvis/ShokoBan',
      baseUrl: null,
      expectedCaseIds: ALL_VISUAL_CASE_IDS,
    });
    expect(incompleteManifest.summary.unexecuted).toBe(1);
    expect(incompleteManifest.summary.unexecutedCaseIds).toEqual([ALL_VISUAL_CASE_IDS[59]]);
    expect(incompleteManifest.summary.allPassed).toBe(false);

    const withOneFailure = ALL_VISUAL_CASE_IDS.map((id, idx) =>
      idx === 30
        ? makeCaseRecord(id, {
            status: 'fail',
            errors: ['[M-08] Popup clipped by overflow ancestor'],
            metrics: { ...EMPTY_QUALITY_METRICS, popupCheckCount: 1, popupViolationCount: 1 },
          })
        : makeCaseRecord(id),
    );
    const failedManifest = buildVisualManifestV2(withOneFailure, {
      generatedAt: '2026-12-30T00:00:00.000Z',
      commitSha: 'abc1234',
      runId: '102',
      runNumber: '3',
      repository: 'jakenjarvis/ShokoBan',
      baseUrl: null,
      expectedCaseIds: ALL_VISUAL_CASE_IDS,
    });
    expect(failedManifest.summary.failed).toBe(1);
    expect(failedManifest.summary.allPassed).toBe(false);
    const html = buildVisualGalleryHtml(failedManifest);
    expect(html).toContain('class="fail-pin"');
    expect(html).toContain('要確認（失敗: 1件');
  });

  it('[Falsification #2] V27-E2E-F05: detects overlapping node action bar and zoom HUD with exact pixel area', () => {
    const overlap = evaluateNonOverlapRects(
      'ノードアクションバー',
      { left: 400, top: 720, right: 1000, bottom: 770, width: 600, height: 50 },
      '右下ズームHUD',
      { left: 970, top: 750, right: 1264, bottom: 794, width: 294, height: 44 },
    );
    expect(overlap.ok).toBe(false);
    expect(overlap.overlapAreaPx2).toBe(600);
    expect(overlap.failure).toContain('600px²');
  });
});
