/**
 * U-16 UnifiedTemporalExpressionPicker 純粋 UI 部品単体テスト（Phase 5 Red / v2.4）
 * 対象ケース: U16-C01〜C07, U16-F01〜F06, UXL1-02（REQ-170, REQ-173, REQ-174, REQ-178 / GAP-07, GAP-15）
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TemporalExpression } from '../../../domain/common/contracts';
import {
  TEMPORAL_BOUND_KIND_CATALOG,
  TEMPORAL_EXPRESSION_KIND_CATALOG,
} from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import {
  evaluateTemporalExpressionPickerValidation,
  UnifiedTemporalExpressionPicker,
} from '../UnifiedTemporalExpressionPicker';
import {
  CALENDAR_DATE_PRECISIONS,
  type TemporalPickerAnchorOption,
} from '../unifiedTemporalExpressionPicker.contract';

const ANCHORS: readonly TemporalPickerAnchorOption[] = [
  { refId: 'EVT-001', title: '賃貸借契約の締結', kindLabel: '出来事', dateSummary: '2025-04-01' },
  { refId: 'CTX-001', title: '築30年木造の配管状態', kindLabel: '前提・背景', dateSummary: null },
  { refId: 'CLM-001', title: '修繕義務違反の主張', kindLabel: '主張・争点', dateSummary: null },
  { refId: 'DDL-001', title: '回答期限', kindLabel: '法的期限', dateSummary: '2025-11-01' },
  { refId: 'AGR-001', title: '敷金返還合意', kindLabel: '契約・合意', dateSummary: '2025-04-01' },
  { refId: 'TX-001', title: '4月分家賃振込', kindLabel: '金銭取引', dateSummary: '2025-04-27' },
  {
    refId: 'MSG-001',
    title: '管理会社への漏水連絡',
    kindLabel: 'メッセージ',
    dateSummary: '2025-10-15',
  },
  { refId: 'E-001', title: '賃貸借契約書原本', kindLabel: '原本証跡', dateSummary: null },
  { refId: 'DOC-001', title: '解約通知書ドラフト', kindLabel: '作成文書', dateSummary: null },
];

describe('U-16 UnifiedTemporalExpressionPicker (REQ-170, REQ-173, REQ-178)', () => {
  it('[Confirmation] U16-C01: D-33 正本カタログ全 10 種の選択肢をゼロハードコードで描画する', () => {
    const html = renderToStaticMarkup(
      <UnifiedTemporalExpressionPicker
        value={{ kind: 'unknown' }}
        onChange={vi.fn()}
        anchorOptions={ANCHORS}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={false}
        externalValidationError={null}
        compact={false}
      />,
    );

    expect(html).toContain('data-temporal-expression-editor="true"');
    for (const opt of TEMPORAL_EXPRESSION_KIND_CATALOG) {
      expect(html, opt.value).toContain(`value="${opt.value}"`);
      expect(html, opt.value).toContain(opt.label);
    }
    expect(html).toContain('時期未指定');
    expect(html).not.toContain('rounded-full');
  });

  it.each<[TemporalExpression, string]>([
    [{ kind: 'second', dateText: '2025-10-15T09:30:12' }, '2025-10-15T09:30:12'],
    [{ kind: 'minute', dateText: '2025-10-15T09:30' }, '2025-10-15T09:30'],
    [{ kind: 'day', dateText: '2025-10-15' }, '2025-10-15'],
    [{ kind: 'month', dateText: '2025-10' }, '2025-10'],
    [{ kind: 'year', dateText: '2025' }, '2025'],
  ])(
    '[Confirmation] U16-C02: 暦日 5 精度 %j が妥当検証(isValid=true)され入力欄とプレビューを描画する',
    (expr, expectedVal) => {
      const validation = evaluateTemporalExpressionPickerValidation(expr, null);
      expect(validation).toEqual({ isValid: true, errorMessage: null });

      const html = renderToStaticMarkup(
        <UnifiedTemporalExpressionPicker
          value={expr}
          onChange={vi.fn()}
          anchorOptions={ANCHORS}
          expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
          boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
          selfRefId={null}
          disabled={false}
          externalValidationError={null}
          compact={false}
        />,
      );
      expect(html).toContain(expectedVal);
      expect(html).not.toContain('role="alert"');
    },
  );

  it('[Confirmation] U16-C03: between(date × entity) ハイブリッド端点を描画し、暦日 5 精度を CALENDAR_DATE_PRECISIONS で導出しプレビューを表示する', () => {
    const hybrid: TemporalExpression = {
      kind: 'between',
      lower: { kind: 'date', dateText: '2025-04-01', precision: 'day' },
      upper: { kind: 'entity', refId: 'MSG-001' },
    };
    expect(evaluateTemporalExpressionPickerValidation(hybrid, null)).toEqual({
      isValid: true,
      errorMessage: null,
    });

    const html = renderToStaticMarkup(
      <UnifiedTemporalExpressionPicker
        value={hybrid}
        onChange={vi.fn()}
        anchorOptions={ANCHORS}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={false}
        externalValidationError={null}
        compact={false}
      />,
    );

    expect(html).toContain('2025-04-01');
    expect(html).toContain('管理会社への漏水連絡');
    for (const prec of CALENDAR_DATE_PRECISIONS) {
      expect(html).toContain(`value="${prec}"`);
    }
    for (const boundOpt of TEMPORAL_BOUND_KIND_CATALOG) {
      expect(html).toContain(boundOpt.label);
    }
  });

  it('[Confirmation] U16-C04 / U16-C05: after/before/around/unknown が正常描画され、selfRefId を候補から除外しタイトル最優先ラベルを表示する', () => {
    const expressions: readonly TemporalExpression[] = [
      { kind: 'after', lower: { kind: 'entity', refId: 'AGR-001' } },
      { kind: 'before', upper: { kind: 'entity', refId: 'DOC-001' } },
      { kind: 'around', anchor: { kind: 'entity', refId: 'E-001' } },
      { kind: 'unknown' },
    ];
    for (const expr of expressions) {
      expect(evaluateTemporalExpressionPickerValidation(expr, 'EVT-001')).toEqual({
        isValid: true,
        errorMessage: null,
      });
      const html = renderToStaticMarkup(
        <UnifiedTemporalExpressionPicker
          value={expr}
          onChange={vi.fn()}
          anchorOptions={ANCHORS}
          expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
          boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
          selfRefId="EVT-001"
          disabled={false}
          externalValidationError={null}
          compact={false}
        />,
      );
      // 自己 refId が選択肢に混入しないこと
      expect(html, expr.kind).not.toContain('<option value="EVT-001"');
      if (expr.kind !== 'unknown') {
        expect(html, expr.kind).toContain('敷金返還合意（契約・合意）');
        expect(html, expr.kind).not.toContain('[AGR-001]');
      }
    }
  });

  it('[Confirmation] U16-C06 / U16-C07: compact 密度・44px 最小タッチ領域・ゼロピル・externalValidationError の role="alert" 表示を満たす', () => {
    for (const compact of [true, false]) {
      const html = renderToStaticMarkup(
        <UnifiedTemporalExpressionPicker
          value={{ kind: 'after', lower: { kind: 'entity', refId: 'AGR-001' } }}
          onChange={vi.fn()}
          anchorOptions={ANCHORS}
          expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
          boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
          selfRefId={null}
          disabled={false}
          externalValidationError="循環参照が検出されました"
          compact={compact}
        />,
      );
      expect(html).toContain('role="alert"');
      expect(html).toContain('循環参照が検出されました');
      expect(html).toContain('min-h-[44px]');
      expect(html).not.toContain('rounded-full');
    }
  });

  it.each<TemporalExpression>([
    { kind: 'day', dateText: '' },
    { kind: 'day', dateText: '   ' },
    { kind: 'day', dateText: '2025-02-29' },
    { kind: 'day', dateText: '2025-02-30' },
    { kind: 'day', dateText: '2025-13-01' },
    { kind: 'day', dateText: '2025-04-31' },
    { kind: 'month', dateText: '2025-13' },
    { kind: 'year', dateText: 'abcd' },
    { kind: 'second', dateText: '2025-10-01T25:99:00' },
    { kind: 'after', lower: { kind: 'date', dateText: '', precision: 'day' } },
    { kind: 'before', upper: { kind: 'entity', refId: '   ' } },
  ])(
    '[Falsification #1/#3] U16-F01: 不正・空の暦日/端点 %j を isValid=false で確実に拒否する',
    (invalidExpr) => {
      const res = evaluateTemporalExpressionPickerValidation(invalidExpr, null);
      expect(res.isValid).toBe(false);
      expect(res.errorMessage).toBeTruthy();
    },
  );

  it.each<TemporalExpression>([
    {
      kind: 'between',
      lower: { kind: 'date', dateText: '2025-10-20', precision: 'day' },
      upper: { kind: 'date', dateText: '2025-10-10', precision: 'day' },
    },
    {
      kind: 'between',
      lower: { kind: 'date', dateText: '2026', precision: 'year' },
      upper: { kind: 'date', dateText: '2025-12-31', precision: 'day' },
    },
    {
      kind: 'between',
      lower: { kind: 'entity', refId: 'EVT-001' },
      upper: { kind: 'entity', refId: 'EVT-001' },
    },
    {
      kind: 'between',
      lower: { kind: 'entity', refId: '' },
      upper: { kind: 'entity', refId: 'AGR-001' },
    },
  ])(
    '[Falsification #3/#4] U16-F02: between の逆転・異精度逆転・同一記録・片側空 %j を拒否し UI に role="alert" を表示する',
    (invalidBetween) => {
      const res = evaluateTemporalExpressionPickerValidation(invalidBetween, null);
      expect(res.isValid).toBe(false);
      expect(res.errorMessage).toBeTruthy();

      const html = renderToStaticMarkup(
        <UnifiedTemporalExpressionPicker
          value={invalidBetween}
          onChange={vi.fn()}
          anchorOptions={ANCHORS}
          expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
          boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
          selfRefId={null}
          disabled={false}
          externalValidationError={null}
          compact={false}
        />,
      );
      expect(html).toContain('role="alert"');
    },
  );

  it('[Falsification #4] U16-F03: 自己参照（前後空白付き含む）を検証関数が必ず拒否する', () => {
    const cases: readonly TemporalExpression[] = [
      { kind: 'after', lower: { kind: 'entity', refId: 'EVT-001' } },
      { kind: 'after', lower: { kind: 'entity', refId: ' EVT-001 ' } },
      { kind: 'before', upper: { kind: 'entity', refId: 'EVT-001' } },
      { kind: 'around', anchor: { kind: 'entity', refId: 'EVT-001' } },
      {
        kind: 'between',
        lower: { kind: 'entity', refId: 'AGR-001' },
        upper: { kind: 'entity', refId: 'EVT-001' },
      },
    ];
    for (const c of cases) {
      const res = evaluateTemporalExpressionPickerValidation(c, 'EVT-001');
      expect(res.isValid, c.kind).toBe(false);
      expect(res.errorMessage, c.kind).toBeTruthy();
    }
  });

  it('[Falsification #1/#2] U16-F04: 候補 0 件時の明示案内および 150 件超アンカー投入時の安全描画を保証する', () => {
    const emptyHtml = renderToStaticMarkup(
      <UnifiedTemporalExpressionPicker
        value={{ kind: 'after', lower: { kind: 'entity', refId: '' } }}
        onChange={vi.fn()}
        anchorOptions={[]}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={false}
        externalValidationError={null}
        compact={false}
      />,
    );
    expect(emptyHtml).toContain('参照できる記録がまだありません');

    const manyAnchors: TemporalPickerAnchorOption[] = Array.from({ length: 155 }, (_, i) => ({
      refId: `EVT-${String(i + 1).padStart(3, '0')}`,
      title: `出来事記録 ${i + 1}`,
      kindLabel: '出来事',
      dateSummary: null,
    }));
    const largeHtml = renderToStaticMarkup(
      <UnifiedTemporalExpressionPicker
        value={{ kind: 'after', lower: { kind: 'entity', refId: 'EVT-150' } }}
        onChange={vi.fn()}
        anchorOptions={manyAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={false}
        externalValidationError={null}
        compact={false}
      />,
    );
    expect(largeHtml).toContain('出来事記録 150');
  });

  it('[Falsification #5] U16-F05: disabled=true 時にすべての select / input / button が無効化される', () => {
    const html = renderToStaticMarkup(
      <UnifiedTemporalExpressionPicker
        value={{ kind: 'day', dateText: '2025-10-15' }}
        onChange={vi.fn()}
        anchorOptions={ANCHORS}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={true}
        externalValidationError={null}
        compact={false}
      />,
    );
    expect(html).toContain('disabled=""');
  });

  it('[Falsification #11 / UXL1-02] U16-F06: XSS 無害化および実装ソースの純粋性・ゼロハードコード・選択中アンカー保持契約を保証する', () => {
    const html = renderToStaticMarkup(
      <UnifiedTemporalExpressionPicker
        value={{ kind: 'after', lower: { kind: 'entity', refId: 'EVT-XSS' } }}
        onChange={vi.fn()}
        anchorOptions={[
          {
            refId: 'EVT-XSS',
            title: '<script>alert(1)</script>危険な題名',
            kindLabel: '出来事',
            dateSummary: null,
          },
        ]}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId={null}
        disabled={false}
        externalValidationError="<img src=x onerror=alert(1)>エラー"
        compact={false}
      />,
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/UnifiedTemporalExpressionPicker.tsx'),
      'utf8',
    );
    expect(src).toContain('CALENDAR_DATE_PRECISIONS');
    expect(src).not.toMatch(/window\.|document\.|Date\.now\b|new Date\(\)|useVault|useModeless/);
    expect(src).not.toMatch(/rounded-full|#[0-9a-fA-F]{3,8}|rgba\(/);
  });

  it('[Phase 7 White-Box WB-02] 重複 refId 混入アンカーの重複排除・前後空白付き selfRefId の自己参照除外・異精度 between 逆転検証を防御する', () => {
    const duplicatedAnchors: TemporalPickerAnchorOption[] = [
      { refId: 'EVT-DUP', title: '初回通知', kindLabel: '出来事', dateSummary: '2025-04-01' },
      {
        refId: 'EVT-DUP',
        title: '重複通知（除外されるべき）',
        kindLabel: '出来事',
        dateSummary: null,
      },
      { refId: 'EVT-SELF', title: '自己参照候補', kindLabel: '出来事', dateSummary: null },
    ];
    const html = renderToStaticMarkup(
      <UnifiedTemporalExpressionPicker
        value={{ kind: 'after', lower: { kind: 'entity', refId: 'EVT-DUP' } }}
        onChange={vi.fn()}
        anchorOptions={duplicatedAnchors}
        expressionKindOptions={TEMPORAL_EXPRESSION_KIND_CATALOG}
        boundKindOptions={TEMPORAL_BOUND_KIND_CATALOG}
        selfRefId="  EVT-SELF  "
        disabled={false}
        externalValidationError={null}
        compact={true}
      />,
    );
    expect(html).toContain('初回通知');
    expect(html).not.toContain('重複通知（除外されるべき）');
    expect(html).not.toContain('自己参照候補');

    const invertedCrossPrecision = evaluateTemporalExpressionPickerValidation(
      {
        kind: 'between',
        lower: { kind: 'date', precision: 'year', dateText: '2026' },
        upper: { kind: 'date', precision: 'day', dateText: '2025-12-31' },
      },
      null,
    );
    expect(invertedCrossPrecision.isValid).toBe(false);
    expect(invertedCrossPrecision.errorMessage).toBeTruthy();

    const sameEntityEndpoints = evaluateTemporalExpressionPickerValidation(
      {
        kind: 'between',
        lower: { kind: 'entity', refId: 'EVT-DUP' },
        upper: { kind: 'entity', refId: 'EVT-DUP' },
      },
      'EVT-OTHER',
    );
    expect(sameEntityEndpoints.isValid).toBe(false);
    expect(sameEntityEndpoints.errorMessage).toBeTruthy();
  });
});
