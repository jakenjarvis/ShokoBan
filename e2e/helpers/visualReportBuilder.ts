import fs from 'node:fs';
import path from 'node:path';
import type { QualityMetricsSnapshot } from './qualityMetrics';

export type VisualCaseCategory =
  | 'standalone'
  | 'workspace'
  | 'overlay'
  | 'quality'
  | 'popup'
  | 'sheet'
  | 'node-overlay';

export const BASELINE_VISUAL_CASE_IDS: readonly string[] = [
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

export const POPUP_SWEEP_CASE_IDS: readonly string[] = [
  'popup-standalone-fontsize-pc-light',
  'popup-standalone-fontsize-mobile-dark',
  'popup-header-name-display-pc-light',
  'popup-header-reauth-and-autolock-pc-light',
  'popup-header-workspace-and-menu-pc-light',
  'popup-header-settings-pc-dark',
  'popup-sidebar-workspace-switcher-pc-light',
  'popup-graph-add-and-filter-pc-light',
  'popup-graph-workbench-and-tools-pc-light',
  'popup-canvas-help-popover-pc-light',
  'popup-timeline-and-actor-menus-pc-light',
  'popup-ai-pseudonym-popover-pc-light',
  'sheet-context-menu-pc-light',
  'sheet-add-menu-pc-light',
  'sheet-add-and-switch-all-categories-pc-dark',
  'sheet-page-tab-open-and-close-pc-light',
  'sheet-add-menu-mobile-light',
  'node-click-action-bar-pc-light',
  'node-click-action-bar-mobile-dark',
  'node-oncard-connections-window-pc-light',
  'node-oncard-detail-window-pc-light',
  'node-oncard-flag-window-pc-light',
  'node-dblclick-full-editor-pc-light',
  'node-edge-click-editor-pc-light',
  'node-modeless-placement-menu-pc-light',
  'node-bottom-drawers-all-three-pc-light',
  'modal-create-workspace-pc-light',
  'modal-workspace-deep-copy-pc-light',
  'modal-privacy-cover-pc-dark',
  'modal-trash-permanent-delete-pc-light',
  'modal-mobile-quick-register-drawer-light',
  'modal-message-dock-and-face-to-face-pc-light',
];

export const ALL_VISUAL_CASE_IDS: readonly string[] = [
  ...BASELINE_VISUAL_CASE_IDS,
  ...POPUP_SWEEP_CASE_IDS,
];

export interface VisualCaseRecordV2 {
  readonly id: string;
  readonly title: string;
  readonly category: VisualCaseCategory;
  readonly route: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly theme: 'light' | 'dark';
  readonly fontSize: 'sm' | 'md' | 'lg';
  readonly image: string;
  readonly relativePath: string;
  readonly publicUrl: string | null;
  readonly status: 'pass' | 'fail' | 'skipped';
  readonly errors: readonly string[];
  readonly metrics: QualityMetricsSnapshot;
}

export interface VisualManifestCategorySummary {
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly skipped: number;
}

export interface VisualManifestV2 {
  readonly schemaVersion: 2;
  readonly generatedAt: string;
  readonly commitSha: string;
  readonly runId: string;
  readonly runNumber: string;
  readonly repository: string;
  readonly baseUrl: string | null;
  readonly syntheticDataOnly: true;
  readonly summary: {
    readonly expectedTotal: number;
    readonly executed: number;
    readonly total: number;
    readonly passed: number;
    readonly failed: number;
    readonly skipped: number;
    readonly unexecuted: number;
    readonly unexecutedCaseIds: readonly string[];
    readonly allPassed: boolean;
    readonly byCategory: Readonly<Record<VisualCaseCategory, VisualManifestCategorySummary>>;
  };
  readonly cases: readonly VisualCaseRecordV2[];
}

export const VISUAL_CATEGORY_META: ReadonlyArray<{
  readonly id: VisualCaseCategory;
  readonly heading: string;
  readonly description: string;
}> = [
  {
    id: 'standalone',
    heading: '未解錠・案内画面',
    description:
      'トップ案内・ヘルプ・金庫作成/解錠・限定共有ビューアの PC / モバイル表示およびテーマ・文字サイズ切替結果です。',
  },
  {
    id: 'workspace',
    heading: 'ワークスペース主要画面',
    description:
      '合成デモデータを投入した関係マップ・時系列・証跡・金銭精算・法令/AI・提出出力・横断管理・各種設定画面です。',
  },
  {
    id: 'overlay',
    heading: 'パネル・モーダル・開閉操作',
    description:
      'AI相談ドック・横断検索・モーダレス編集窓・ヘッダーメニュー・モバイルサイドドロワーの展開状態です。',
  },
  {
    id: 'quality',
    heading: 'プライバシー保護・極限条件検証',
    description:
      'ライブ仮名モードでのダミー実名非露出確認およびモバイル幅・ダーク・最大文字サイズ（19px）の検証結果です。',
  },
  {
    id: 'popup',
    heading: 'メニュー・ポップオーバー網羅検証',
    description:
      '最上部ヘッダー全メニュー・サイドバー切替・関係マップ/時系列/人物相関の各種メニュー・操作ガイド・AI相談確認パネルの表示確認です。',
  },
  {
    id: 'sheet',
    heading: '最下部シートタブ・追加メニュー操作',
    description:
      '最下部シートタブの操作メニュー・シート追加メニュー・各カテゴリシート切替・一時専門ページタブ開閉の PC / モバイル確認です。',
  },
  {
    id: 'node-overlay',
    heading: 'ノード操作・小窓・各種モーダル',
    description:
      'ノードクリック操作バー・ノード上3アイコン小窓・完全編集・関係線編集・窓配置メニュー・下部ドロワー・確認モーダル群の検証結果です。',
  },
];

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildVisualManifestV2(
  records: readonly VisualCaseRecordV2[],
  meta: {
    readonly generatedAt: string;
    readonly commitSha: string;
    readonly runId: string;
    readonly runNumber: string;
    readonly repository: string;
    readonly baseUrl: string | null;
    readonly expectedCaseIds?: readonly string[];
  },
): VisualManifestV2 {
  const byCategory: Record<VisualCaseCategory, VisualManifestCategorySummary> = {
    standalone: { total: 0, passed: 0, failed: 0, skipped: 0 },
    workspace: { total: 0, passed: 0, failed: 0, skipped: 0 },
    overlay: { total: 0, passed: 0, failed: 0, skipped: 0 },
    quality: { total: 0, passed: 0, failed: 0, skipped: 0 },
    popup: { total: 0, passed: 0, failed: 0, skipped: 0 },
    sheet: { total: 0, passed: 0, failed: 0, skipped: 0 },
    'node-overlay': { total: 0, passed: 0, failed: 0, skipped: 0 },
  };

  let passedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const recordedIds = new Set<string>();
  for (const rec of records) {
    recordedIds.add(rec.id);
    const bucket = byCategory[rec.category];
    const isPass = rec.status === 'pass';
    const isSkipped = rec.status === 'skipped';
    const isFail = rec.status === 'fail';
    if (isPass) passedCount += 1;
    if (isFail) failedCount += 1;
    if (isSkipped) skippedCount += 1;
    byCategory[rec.category] = {
      total: bucket.total + 1,
      passed: bucket.passed + (isPass ? 1 : 0),
      failed: bucket.failed + (isFail ? 1 : 0),
      skipped: bucket.skipped + (isSkipped ? 1 : 0),
    };
  }

  const expectedIds =
    meta.expectedCaseIds && meta.expectedCaseIds.length > 0
      ? meta.expectedCaseIds
      : records.map((rec) => rec.id);
  const unexecutedCaseIds = expectedIds.filter((id) => !recordedIds.has(id));
  const expectedTotal = expectedIds.length;
  const executedCount = passedCount + failedCount;
  const unexecutedCount = unexecutedCaseIds.length;

  return {
    schemaVersion: 2,
    generatedAt: meta.generatedAt,
    commitSha: meta.commitSha,
    runId: meta.runId,
    runNumber: meta.runNumber,
    repository: meta.repository,
    baseUrl: meta.baseUrl,
    syntheticDataOnly: true,
    summary: {
      expectedTotal,
      executed: executedCount,
      total: records.length,
      passed: passedCount,
      failed: failedCount,
      skipped: skippedCount,
      unexecuted: unexecutedCount,
      unexecutedCaseIds,
      allPassed:
        expectedTotal > 0 &&
        records.length === expectedTotal &&
        passedCount === expectedTotal &&
        failedCount === 0 &&
        skippedCount === 0 &&
        unexecutedCount === 0,
      byCategory,
    },
    cases: records,
  };
}

function renderCaseCard(item: VisualCaseRecordV2): string {
  const isPass = item.status === 'pass';
  const isSkipped = item.status === 'skipped';
  const badgeLabel = isPass ? '合格' : isSkipped ? 'スキップ' : '要確認';
  const badgeStyle = isPass
    ? 'background:#dcfce7;color:#166534;border:1px solid #86efac;'
    : isSkipped
      ? 'background:#fef3c7;color:#92400e;border:1px solid #fcd34d;'
      : 'background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;';
  const fontLabel = item.fontSize === 'sm' ? '14px' : item.fontSize === 'lg' ? '19px' : '16px';
  const themeLabel = item.theme === 'dark' ? 'ダーク' : 'ライト';

  const errorListHtml =
    item.errors.length > 0
      ? `<ul class="err-list">${item.errors.map((err) => `<li>${escapeHtml(err)}</li>`).join('')}</ul>`
      : '';

  const shotHtml = item.relativePath
    ? `<a href="./${escapeHtml(item.relativePath)}" target="_blank" rel="noopener noreferrer" class="shot-link">
    <img src="./${escapeHtml(item.relativePath)}" alt="${escapeHtml(item.title)}" loading="lazy" class="shot-img" />
  </a>`
    : '<p class="card-meta">スクリーンショット未撮影（前提ステップ失敗によりスキップ）</p>';

  const popupMetaPart =
    item.metrics.popupCheckCount > 0
      ? ` ・ ポップアップ検証 ${item.metrics.popupCheckCount}件（異常 ${item.metrics.popupViolationCount}件）`
      : '';

  return `<article class="card ${isPass ? 'card-pass' : 'card-fail'}" data-case-id="${escapeHtml(item.id)}">
  <div class="card-head">
    <h3 class="card-title">${escapeHtml(item.title)}</h3>
    <span class="status-tag" style="${badgeStyle}">${badgeLabel}</span>
  </div>
  <p class="card-meta">
    ${item.viewport.width}×${item.viewport.height} ・ ${themeLabel} ・ 文字 ${fontLabel} ・ 横はみ出し ${item.metrics.horizontalOverflowPx}px ・ A11y重大 ${item.metrics.axeCriticalCount + item.metrics.axeSeriousCount}件${popupMetaPart}
  </p>
  ${errorListHtml}
  ${shotHtml}
</article>`;
}

export function buildVisualGalleryHtml(manifest: VisualManifestV2): string {
  const problemCases = manifest.cases.filter((item) => item.status !== 'pass');
  const hasIncomplete = manifest.summary.unexecuted > 0 || manifest.summary.skipped > 0;

  const unexecutedNoteHtml =
    manifest.summary.unexecuted > 0
      ? `<p class="fail-lead">未実行シナリオ: ${manifest.summary.unexecuted}件（定義 ${manifest.summary.expectedTotal}件中 記録 ${manifest.summary.total}件）</p>`
      : '';

  const failureBannerHtml =
    problemCases.length > 0 || hasIncomplete
      ? `<section class="fail-pin" aria-label="検出された不具合">
    <h2>要確認（失敗: ${manifest.summary.failed}件 / スキップ: ${manifest.summary.skipped}件 / 未実行: ${manifest.summary.unexecuted}件）</h2>
    <p class="fail-lead">以下の画面でレイアウト崩れ・操作領域不足・アクセシビリティまたは動作エラーが検出されました。</p>
    ${unexecutedNoteHtml}
    <div class="grid">${problemCases.map(renderCaseCard).join('\n')}</div>
  </section>`
      : `<section class="ok-band" aria-label="検証サマリー">
    <p>全 ${manifest.summary.expectedTotal} 画面の自動チェックに合格しています（横はみ出し・操作領域・アクセシビリティ・仮名保護・通信エラー検出 0 件）。</p>
  </section>`;

  const categoryNavHtml = VISUAL_CATEGORY_META.map((cat) => {
    const stat = manifest.summary.byCategory[cat.id];
    return `<a href="#cat-${cat.id}" class="cat-link">${escapeHtml(cat.heading)} (${stat.passed}/${stat.total})</a>`;
  }).join('\n');

  const categorySectionsHtml = VISUAL_CATEGORY_META.map((cat) => {
    const items = manifest.cases.filter((item) => item.category === cat.id);
    return `<section id="cat-${cat.id}" class="cat-section">
    <div class="cat-header">
      <h2>${escapeHtml(cat.heading)}</h2>
      <p>${escapeHtml(cat.description)}</p>
    </div>
    <div class="grid">
      ${items.map(renderCaseCard).join('\n')}
    </div>
  </section>`;
  }).join('\n');

  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>証拠番（ShokoBan）画面イメージ・品質検証ギャラリー</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "BIZ UDPGothic", system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.6; }
    .wrap { max-width: 1280px; margin: 0 auto; padding: 24px 16px 48px; }
    header.hero { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 20px; margin-bottom: 20px; }
    header.hero h1 { margin: 0 0 8px; font-size: 22px; color: #0f172a; }
    .hero-note { margin: 0 0 12px; font-size: 13px; color: #334155; }
    .meta-row { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; color: #475569; margin-bottom: 12px; }
    .cat-nav { display: flex; flex-wrap: wrap; gap: 8px; }
    .cat-link { display: inline-block; padding: 6px 12px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; color: #0f172a; text-decoration: none; font-size: 12px; font-weight: 600; }
    .cat-link:hover { background: #e2e8f0; }
    .fail-pin { background: #fef2f2; border: 1px solid #fca5a5; border-radius: 10px; padding: 18px; margin-bottom: 24px; }
    .fail-pin h2 { margin: 0 0 6px; font-size: 18px; color: #991b1b; }
    .fail-lead { margin: 0 0 14px; font-size: 13px; color: #7f1d1d; }
    .ok-band { background: #f0fdf4; border: 1px solid #86efac; border-radius: 10px; padding: 14px 18px; margin-bottom: 24px; font-size: 13px; color: #166534; font-weight: 600; }
    .ok-band p { margin: 0; }
    .cat-section { margin-bottom: 32px; }
    .cat-header h2 { margin: 0 0 4px; font-size: 18px; color: #0f172a; }
    .cat-header p { margin: 0 0 14px; font-size: 13px; color: #475569; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
    .card { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
    .card-fail { border-color: #ef4444; background: #fffbfb; }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
    .card-title { margin: 0; font-size: 14px; color: #0f172a; }
    .status-tag { padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; white-space: nowrap; }
    .card-meta { margin: 0; font-size: 12px; color: #475569; }
    .err-list { margin: 0; padding-left: 18px; font-size: 12px; color: #991b1b; }
    .shot-link { display: block; }
    .shot-img { width: 100%; height: auto; display: block; border: 1px solid #e2e8f0; border-radius: 6px; background: #f1f5f9; }
    footer.foot { margin-top: 32px; padding-top: 16px; border-top: 1px solid #cbd5e1; font-size: 12px; color: #475569; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <h1>証拠番（ShokoBan）画面イメージ・品質検証ギャラリー</h1>
      <p class="hero-note">本ページは自動テスト実行時に 100% 架空の合成デモデータのみで撮影した最新画面イメージです。実在の個人情報・相談内容・認証情報は一切含まれません。</p>
      <div class="meta-row">
        <span>生成日時: ${escapeHtml(manifest.generatedAt)}</span>
        <span>コミット: <code>${escapeHtml(manifest.commitSha)}</code></span>
        <span>合格: <strong>${manifest.summary.passed}/${manifest.summary.expectedTotal}</strong></span>
        ${manifest.summary.unexecuted > 0 ? `<span>未実行: <strong>${manifest.summary.unexecuted}</strong></span>` : ''}
        <a href="./latest/manifest.json">機械検証データ (JSON)</a>
      </div>
      <nav class="cat-nav" aria-label="画面カテゴリ目次">
        ${categoryNavHtml}
      </nav>
    </header>
    ${failureBannerHtml}
    <main>
      ${categorySectionsHtml}
    </main>
    <footer class="foot">
      証拠番（ShokoBan）自動視覚品質チェック出力 ・ 掲載スクリーンショットはすべて合成デモデータにより自動生成されています。
    </footer>
  </div>
</body>
</html>
`;
}

export function resolvePublicBaseUrl(): string | null {
  const raw = process.env.VISUAL_PAGES_BASE_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, '');
}

export function persistVisualRecordAndRebuildSite(
  record: VisualCaseRecordV2,
  orderedCaseIds: readonly string[],
  visualSiteRoot: string = path.resolve(process.cwd(), 'visual-site'),
): VisualManifestV2 {
  const latestDir = path.join(visualSiteRoot, 'latest');
  const casesDir = path.join(latestDir, 'cases');
  fs.mkdirSync(casesDir, { recursive: true });
  fs.writeFileSync(
    path.join(casesDir, `${record.id}.json`),
    `${JSON.stringify(record, null, 2)}\n`,
    'utf8',
  );

  const orderMap = new Map<string, number>(orderedCaseIds.map((id, idx) => [id, idx]));
  const records: VisualCaseRecordV2[] = [];
  for (const entry of fs.readdirSync(casesDir)) {
    if (!entry.endsWith('.json')) continue;
    const raw = fs.readFileSync(path.join(casesDir, entry), 'utf8');
    records.push(JSON.parse(raw) as VisualCaseRecordV2);
  }
  records.sort((a, b) => (orderMap.get(a.id) ?? 999) - (orderMap.get(b.id) ?? 999));

  fs.writeFileSync(path.join(visualSiteRoot, '.nojekyll'), '', 'utf8');

  const manifest = buildVisualManifestV2(records, {
    generatedAt: new Date().toISOString(),
    commitSha: process.env.GITHUB_SHA ?? 'local',
    runId: process.env.GITHUB_RUN_ID ?? 'local',
    runNumber: process.env.GITHUB_RUN_NUMBER ?? 'local',
    repository: process.env.GITHUB_REPOSITORY ?? 'local',
    baseUrl: resolvePublicBaseUrl(),
    expectedCaseIds: orderedCaseIds,
  });

  fs.writeFileSync(
    path.join(latestDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );
  fs.writeFileSync(path.join(visualSiteRoot, 'index.html'), buildVisualGalleryHtml(manifest), 'utf8');
  return manifest;
}
