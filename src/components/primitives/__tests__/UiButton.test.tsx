/**
 * U-17 UiButton & UiIconButton 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U17-C01, U17-C02, U17-F01, UXL1-01 (REQ-181)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UiButton, UiIconButton } from '../UiButton';
import type { UiButtonSize, UiButtonVariant } from '../uiButton.contract';

describe('U-17 UiButton & UiIconButton (REQ-181)', () => {
  it('[Confirmation / UXL1-01] U17-C01: 全 5 variant × 3 size・active・icon を 44px 保証・ゼロピル・トークン準拠で描画する', () => {
    const variants: readonly UiButtonVariant[] = [
      'primary',
      'secondary',
      'ghost',
      'danger',
      'accent',
    ];
    const sizes: readonly UiButtonSize[] = ['sm', 'md', 'lg'];

    for (const variant of variants) {
      for (const size of sizes) {
        const html = renderToStaticMarkup(
          <UiButton
            variant={variant}
            size={size}
            active={variant === 'accent'}
            leadingIcon={<span data-testid="lead">+</span>}
            trailingIcon={<span data-testid="trail">v</span>}
            onClick={vi.fn()}
            testId={`btn-${variant}-${size}`}
          >
            保存する
          </UiButton>,
        );
        expect(html, `${variant}/${size}`).toContain('保存する');
        expect(html, `${variant}/${size}`).toContain('min-h-[44px]');
        expect(html, `${variant}/${size}`).not.toContain('rounded-full');
        expect(html, `${variant}/${size}`).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba\(/);
        expect(html, `${variant}/${size}`).toContain(`data-testid="btn-${variant}-${size}"`);
        if (variant === 'accent') {
          expect(html).toContain('aria-pressed="true"');
        }
      }
    }
  });

  it('[Confirmation / UXL1-01] U17-C02: UiIconButton は必須 ariaLabel・44px 領域・badgeCount・active を描画する', () => {
    const html = renderToStaticMarkup(
      <UiIconButton
        variant="ghost"
        size="md"
        icon={<span>⚙</span>}
        ariaLabel="設定を開く"
        badgeCount={3}
        active={true}
        onClick={vi.fn()}
        testId="icon-btn"
      />,
    );
    expect(html).toContain('aria-label="設定を開く 3"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('min-w-[44px]');
    expect(html).toContain('>3<');
    expect(html).not.toContain('rounded-full');
  });

  it('[Falsification #9] U17-F01: disabled / loading 時は disabled 属性と aria-busy を付与し、badgeCount <= 0 ではバッジを非表示にする', () => {
    const disabledHtml = renderToStaticMarkup(
      <UiButton variant="primary" size="md" disabled={true} onClick={vi.fn()}>
        無効ボタン
      </UiButton>,
    );
    expect(disabledHtml).toContain('disabled=""');

    const loadingHtml = renderToStaticMarkup(
      <UiButton variant="primary" size="md" loading={true} onClick={vi.fn()}>
        保存中
      </UiButton>,
    );
    expect(loadingHtml).toContain('disabled=""');
    expect(loadingHtml).toContain('aria-busy="true"');

    for (const count of [0, -1]) {
      const iconHtml = renderToStaticMarkup(
        <UiIconButton
          variant="secondary"
          size="sm"
          icon={<span>!</span>}
          ariaLabel="通知"
          badgeCount={count}
          onClick={vi.fn()}
        />,
      );
      expect(iconHtml).not.toContain('data-ui-badge-count="true"');
    }

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiButton.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random|useCaseStore/);
  });
});
