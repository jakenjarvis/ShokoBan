/**
 * U-27 UiBadge & UiSvgClippedText & truncateSvgTextToWidth 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U27-C01〜C03, U27-F01〜F03, UXL1-11 (REQ-181, REQ-187)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { truncateSvgTextToWidth, UiBadge, UiSvgClippedText } from '../UiBadgeAndSvgText';
import type { UiBadgeTone } from '../uiBadgeAndSvgText.contract';

describe('U-27 UiBadge & UiSvgClippedText (REQ-181, REQ-187)', () => {
  it('[Confirmation / UXL1-11] U27-C01: UiBadge 全 6 トーンをゼロピル・トークン準拠で描画する', () => {
    const tones: readonly UiBadgeTone[] = ['neutral', 'brand', 'success', 'warn', 'danger', 'info'];
    for (const tone of tones) {
      const html = renderToStaticMarkup(
        <UiBadge label={`ラベル-${tone}`} tone={tone} title="補足" testId={`badge-${tone}`} />,
      );
      expect(html, tone).toContain(`ラベル-${tone}`);
      expect(html, tone).not.toContain('rounded-full');
      expect(html, tone).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba\(/);
    }
  });

  it('[Confirmation / UXL1-11] U27-C02: truncateSvgTextToWidth は幅内テキストを無変換、超過テキストを安全幅＋末尾「…」へ省略する', () => {
    expect(truncateSvgTextToWidth('契約締結', 200, 12)).toBe('契約締結');
    expect(truncateSvgTextToWidth('ABC', 100, 12)).toBe('ABC');

    const longJa = '賃貸借契約に基づく原状回復費用および敷金返還請求に関する合意書面の締結経緯';
    const truncatedJa = truncateSvgTextToWidth(longJa, 120, 12);
    expect(truncatedJa.endsWith('…')).toBe(true);
    expect(Array.from(truncatedJa).length).toBeLessThan(Array.from(longJa).length);
    expect(Array.from(truncatedJa).length).toBeLessThanOrEqual(11);

    const longAscii = 'https://example.invalid/super-long-document-identifier-1234567890';
    const truncatedAscii = truncateSvgTextToWidth(longAscii, 100, 12);
    expect(truncatedAscii.endsWith('…')).toBe(true);
    expect(truncatedAscii.length).toBeLessThan(longAscii.length);
  });

  it('[Confirmation / UXL1-11] U27-C03: UiSvgClippedText は一意 <clipPath>・省略後テキスト・<title> 全文を SVG 内に描画する', () => {
    const fullText =
      '非常に長い日本語の出来事タイトルであり狭いイベントカード幅から絶対に右側へはみ出さないこと';
    const html = renderToStaticMarkup(
      <svg>
        <title>svg clip test</title>
        <UiSvgClippedText
          text={fullText}
          x={10}
          y={20}
          maxWidthPx={120}
          fontSizePx={12}
          fill="currentColor"
          clipIdPrefix="evt-1"
          testId="clipped-1"
        />
      </svg>,
    );
    expect(html).toContain('<clipPath');
    expect(html).toContain('clip-path="url(#');
    expect(html).toContain('width="120"');
    expect(html).toContain(`<title>${fullText}</title>`);
    expect(html).toContain('…');
  });

  it('[Falsification #1/#2/#3/#11] U27-F01 / U27-F02 / U27-F03: 空文字・0/負幅・極狭幅・絵文字・XSS 文字列の安全処理と純粋性を保証する', () => {
    expect(truncateSvgTextToWidth('', 120, 12)).toBe('');
    expect(truncateSvgTextToWidth('長いタイトル', 0, 12)).toBe('');
    expect(truncateSvgTextToWidth('長いタイトル', -50, 12)).toBe('');
    expect(truncateSvgTextToWidth('長いタイトル', 120, 0)).toBe('');
    expect(truncateSvgTextToWidth('長いタイトル', 10, 12)).toBe('…');

    const emojiXss = '📄⚖️<script>alert(1)</script>' + '長文'.repeat(35);
    const html = renderToStaticMarkup(
      <svg>
        <title>svg xss clip test</title>
        <UiSvgClippedText
          text={emojiXss}
          x={0}
          y={14}
          maxWidthPx={110}
          fontSizePx={12}
          fill="currentColor"
        />
      </svg>,
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiBadgeAndSvgText.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});
