/**
 * U-15 HumanFirstEntityTitle 純粋 UI 部品単体テスト（Phase 5 Red / v2.4）
 * 対象ケース: U15-C01〜C04, U15-F01〜F03, UXL1-01（REQ-174, REQ-179 / GAP-12, GAP-15）
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HumanFirstEntityTitle } from '../HumanFirstEntityTitle';
import { HUMAN_FIRST_EMPTY_TITLE_FALLBACK } from '../humanFirstEntityTitle.contract';

describe('U-15 HumanFirstEntityTitle (REQ-174, REQ-179)', () => {
  it('[Confirmation] U15-C01: inline モードで短いタイトルを主表示し、種別ラベルと極小低コントラスト ID を後置する（ゼロピル）', () => {
    const html = renderToStaticMarkup(
      <HumanFirstEntityTitle
        title="賃貸借契約の締結"
        entityId="EVT-20250401-0001"
        kindLabel="出来事"
        displayMode="inline"
        showSubtleId={true}
      />,
    );

    expect(html).toContain('賃貸借契約の締結');
    expect(html).toContain('出来事');
    expect(html).toContain('EVT-20250401-0001');
    // タイトルが ID より先に現れること（タイトル最優先）
    expect(html.indexOf('賃貸借契約の締結')).toBeLessThan(html.indexOf('EVT-20250401-0001'));
    // 極小低コントラスト ID 表現かつ太字・ブランド色強調なし
    expect(html).toContain('text-[10px]');
    expect(html).toContain('font-mono');
    expect(html).not.toMatch(/font-(?:bold|semibold)[^>]*>EVT-20250401-0001/);
    expect(html).not.toContain('rounded-full');
  });

  it('[Confirmation] U15-C02: stacked / compact モードおよび kindLabel=null を安全に描画する', () => {
    const stackedHtml = renderToStaticMarkup(
      <HumanFirstEntityTitle
        title="築30年木造アパートの配管老朽化"
        entityId="CTX-001"
        kindLabel={null}
        displayMode="stacked"
        showSubtleId={true}
      />,
    );
    expect(stackedHtml).toContain('築30年木造アパートの配管老朽化');
    expect(stackedHtml).toContain('CTX-001');
    expect(stackedHtml).toContain('flex-col');
    expect(stackedHtml).not.toContain('rounded-full');

    const compactHtml = renderToStaticMarkup(
      <HumanFirstEntityTitle
        title="非常に長い件名であっても単行省略でレイアウトを崩さないことを確認するためのテストタイトル"
        entityId="E-001"
        kindLabel="原本証跡"
        displayMode="compact"
        showSubtleId={false}
      />,
    );
    expect(compactHtml).toContain('truncate');
    expect(compactHtml).toContain('原本証跡');
    expect(compactHtml).not.toContain('E-001');
  });

  it('[Confirmation] U15-C03: showSubtleId=false 時は entityId を DOM へ一切描画しない', () => {
    const html = renderToStaticMarkup(
      <HumanFirstEntityTitle
        title="内容証明郵便の送付"
        entityId="DOC-2025-0009"
        kindLabel="作成文書"
        displayMode="inline"
        showSubtleId={false}
      />,
    );

    expect(html).toContain('内容証明郵便の送付');
    expect(html).not.toContain('DOC-2025-0009');
  });

  it('[Confirmation] U15-C04: ライブ仮名適用済タイトルをそのまま主表示し生実名や太字 ID 強調を出さない', () => {
    const html = renderToStaticMarkup(
      <HumanFirstEntityTitle
        title="甲氏との立会い協議"
        entityId="EVT-0001"
        kindLabel="出来事"
        displayMode="inline"
        showSubtleId={true}
      />,
    );

    expect(html).toContain('甲氏との立会い協議');
    expect(html).not.toContain('山田太郎');
    expect(html).not.toMatch(/text-(?:blue|indigo|brand)[^>]*>EVT-0001/);
  });

  it.each(['', '   ', '\t\n  '])(
    '[Falsification #1] U15-F01: title=%j のとき entityId を主見出しへ昇格させず「無題の記録」へフォールバックする',
    (blankTitle) => {
      const html = renderToStaticMarkup(
        <HumanFirstEntityTitle
          title={blankTitle}
          entityId="EVT-999"
          kindLabel="出来事"
          displayMode="inline"
          showSubtleId={true}
        />,
      );

      expect(html).toContain(HUMAN_FIRST_EMPTY_TITLE_FALLBACK);
      expect(html.indexOf(HUMAN_FIRST_EMPTY_TITLE_FALLBACK)).toBeLessThan(html.indexOf('EVT-999'));
      expect(html).not.toMatch(/font-(?:bold|semibold)[^>]*>EVT-999/);
    },
  );

  it('[Falsification #1] U15-F01b: entityId が空または空白のみのとき空の ID 要素を描画しない', () => {
    const html = renderToStaticMarkup(
      <HumanFirstEntityTitle
        title="契約書面"
        entityId="   "
        kindLabel={null}
        displayMode="inline"
        showSubtleId={true}
      />,
    );

    expect(html).toContain('契約書面');
    expect(html).not.toContain('data-human-first-subtle-id="true"');
  });

  it('[Falsification #2] U15-F02: 200文字連続長文タイトルでも 3 モードすべて安全描画しゼロピル・トークン規約を満たす', () => {
    const longTitle = 'あ'.repeat(200);
    for (const displayMode of ['inline', 'stacked', 'compact'] as const) {
      const html = renderToStaticMarkup(
        <HumanFirstEntityTitle
          title={longTitle}
          entityId="CLM-001"
          kindLabel="主張"
          displayMode={displayMode}
          showSubtleId={true}
        />,
      );
      expect(html, displayMode).toContain(longTitle);
      expect(html, displayMode).toContain('min-w-0');
      expect(html, displayMode).not.toContain('rounded-full');
      expect(html, displayMode).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba\(/);
    }
  });

  it('[Falsification #11 / UXL1-01] U15-F03: XSS 文字列を安全エスケープし、実装ファイルが純粋部品不変条件（Store/DOM/暗黙時刻ゼロ）を満たす', () => {
    const html = renderToStaticMarkup(
      <HumanFirstEntityTitle
        title="<script>alert(1)</script><img src=x onerror=alert(1)>"
        entityId="javascript:alert(1)"
        kindLabel="<b>出来事</b>"
        displayMode="inline"
        showSubtleId={true}
      />,
    );

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/pure/HumanFirstEntityTitle.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/window\.|document\.|Date\.now\b|new Date\(\)|useVault|useModeless/);
    expect(src).not.toMatch(/rounded-full|#[0-9a-fA-F]{3,8}|rgba\(/);
  });

  it('[Phase 7 White-Box WB-01] 全角空白混入タイトルで ID を主見出しへ昇格させず、空白 entityId かつ showSubtleId=true でも空 ID 要素を描画しない', () => {
    const htmlFullWidthBlank = renderToStaticMarkup(
      <HumanFirstEntityTitle
        title={'\u3000\u3000\t\n '}
        entityId="EVT-SECRET-999"
        kindLabel="出来事"
        displayMode="stacked"
        showSubtleId={true}
      />,
    );
    expect(htmlFullWidthBlank).toContain(HUMAN_FIRST_EMPTY_TITLE_FALLBACK);
    expect(htmlFullWidthBlank.indexOf(HUMAN_FIRST_EMPTY_TITLE_FALLBACK)).toBeLessThan(
      htmlFullWidthBlank.indexOf('EVT-SECRET-999'),
    );

    const htmlBlankId = renderToStaticMarkup(
      <HumanFirstEntityTitle
        title="正式な合意書"
        entityId={'\u3000  '}
        kindLabel="合意"
        displayMode="compact"
        showSubtleId={true}
      />,
    );
    expect(htmlBlankId).toContain('正式な合意書');
    expect(htmlBlankId).not.toContain('data-human-first-subtle-id="true"');
  });

  it('[Confirmation / Falsification / UXL1-19] U15-C01 / U15-F01 (v2.5 Rev.2 REQ-187): 全3モードで60文字超無空白タイトルと100文字URLに overflow-hidden・max-w-full・[overflow-wrap:anywhere]・title全文ホバーを付与する', () => {
    const longUrlTitle = `https://example.com/cases/${'unbroken-legal-document-title-'.repeat(4)}`;
    for (const displayMode of ['inline', 'stacked', 'compact'] as const) {
      const html = renderToStaticMarkup(
        <HumanFirstEntityTitle
          title={longUrlTitle}
          entityId="DOC-LONG"
          kindLabel="作成文書"
          displayMode={displayMode}
          showSubtleId={true}
        />,
      );
      expect(html, displayMode).toContain('overflow-hidden');
      expect(html, displayMode).toContain('max-w-full');
      expect(html, displayMode).toContain('[overflow-wrap:anywhere]');
      expect(html, displayMode).toContain(`title="${longUrlTitle}"`);
      expect(html, displayMode).not.toContain('rounded-full');
    }
  });
});
