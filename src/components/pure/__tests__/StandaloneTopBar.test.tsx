/**
 * Phase 5 (Red) 純粋 UI 部品テスト: U-28 StandaloneTopBar (Rev.1)
 * SSOT: docs/interfaces/U28-standalone-top-bar.md
 * テスト設計: docs/test-designs/v26-visual-verify-and-defect-remediation.md (U28-C01..C05, U28-F01..F04, UXL1-01)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DISPLAY_FONT_SIZE_CATALOG } from '../../../domain/config/vaultConfigPolicy.contract';
import { StandaloneTopBar } from '../StandaloneTopBar';
import type { StandaloneTopBarProps } from '../standaloneTopBar.contract';

const REPO_ROOT = process.cwd();

function buildProps(overrides: Partial<StandaloneTopBarProps> = {}): StandaloneTopBarProps {
  return {
    brandTitleFull: '証拠番（ShokoBan）',
    brandTitleCompact: '証拠番',
    brandIconSrc: '/icon.svg',
    brandIconAlt: '証拠番',
    onBrandClick: vi.fn(),
    sectionLabel: '操作ガイド',
    darkMode: false,
    fontSize: 'md',
    onToggleDarkMode: vi.fn(),
    onChangeFontSize: vi.fn(),
    secondaryAction: {
      label: 'ヘルプ',
      compactLabel: 'ヘルプ',
      ariaLabel: '操作ガイドとヘルプを開く',
      onClick: vi.fn(),
      icon: null,
    },
    primaryAction: {
      label: 'はじめる',
      compactLabel: '開始',
      ariaLabel: '金庫を作成して開始',
      onClick: vi.fn(),
      icon: null,
    },
    testIdPrefix: 'landing-topbar',
    ...overrides,
  };
}

describe('U-28: StandaloneTopBar 純粋 UI 部品 (REQ-189, REQ-190)', () => {
  it('[Confirmation / UXL1-01] U28-C01: 全 13 必須 Props で決定論 data-testid 群・PC/モバイル両表記・44px 領域を描画する', () => {
    const html = renderToStaticMarkup(<StandaloneTopBar {...buildProps()} />);

    expect(html).toContain('data-testid="landing-topbar"');
    expect(html).toContain('data-testid="landing-topbar-brand"');
    expect(html).toContain('data-testid="landing-topbar-section-label"');
    expect(html).toContain('data-testid="landing-topbar-theme-toggle"');
    expect(html).toContain('data-testid="landing-topbar-font-size-trigger"');
    expect(html).toContain('data-testid="landing-topbar-secondary-action"');
    expect(html).toContain('data-testid="landing-topbar-primary-action"');
    expect(html).toContain('証拠番（ShokoBan）');
    expect(html).toContain('証拠番');
    expect(html).toContain('操作ガイド');
    expect(html).toContain('はじめる');
    expect(html).toContain('開始');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('min-w-[44px]');
    expect(html).toContain('z-index:40');
  });

  it('[Confirmation / UXL1-01] U28-C02: darkMode=false / true に応じてテーマ切替 aria-label が正確に対称切替する', () => {
    const lightHtml = renderToStaticMarkup(
      <StandaloneTopBar {...buildProps({ darkMode: false })} />,
    );
    const darkHtml = renderToStaticMarkup(<StandaloneTopBar {...buildProps({ darkMode: true })} />);

    expect(lightHtml).toContain('aria-label="ダークモードに切替"');
    expect(darkHtml).toContain('aria-label="ライトモードに切替"');
  });

  it('[Confirmation / UXL1-01] U28-C03: D-30 DISPLAY_FONT_SIZE_CATALOG の全 3 段階が文字サイズポップオーバー実装に完全結線されている', () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/pure/StandaloneTopBar.tsx'),
      'utf8',
    );
    expect(src).toContain('DISPLAY_FONT_SIZE_CATALOG');
    expect(src).toContain('UiPopoverPanel');
    expect(src).toContain('-font-size-popover');
    expect(src).toContain('-font-size-option-');
    expect(src).toContain('onChangeFontSize');
    expect(src).toContain('setFontSizePopoverOpen(false)');

    for (const option of DISPLAY_FONT_SIZE_CATALOG) {
      const html = renderToStaticMarkup(
        <StandaloneTopBar {...buildProps({ fontSize: option.key })} />,
      );
      expect(html).toContain('data-testid="landing-topbar-font-size-trigger"');
      expect(html).toContain('Aa');
    }
  });

  it('[Confirmation / UXL1-01] U28-C04: 副ナビ・主 CTA・クリック可能ブランドそれぞれの aria-label とボタン構造が正しく出力される', () => {
    const html = renderToStaticMarkup(<StandaloneTopBar {...buildProps()} />);

    expect(html).toContain('aria-label="操作ガイドとヘルプを開く"');
    expect(html).toContain('aria-label="金庫を作成して開始"');
    // onBrandClick !== null renders interactive button with testId
    expect(html).toMatch(/<button[^>]*data-testid="landing-topbar-brand"/);
  });

  it('[Confirmation / UXL1-01] U28-C05: onBrandClick / sectionLabel / secondaryAction / primaryAction が null 時は該当領域を非描画としテーマ・文字サイズを維持する', () => {
    const html = renderToStaticMarkup(
      <StandaloneTopBar
        {...buildProps({
          onBrandClick: null,
          sectionLabel: null,
          secondaryAction: null,
          primaryAction: null,
        })}
      />,
    );

    expect(html).toContain('data-testid="landing-topbar"');
    expect(html).toContain('data-testid="landing-topbar-brand"');
    expect(html).not.toMatch(/<button[^>]*data-testid="landing-topbar-brand"/);
    expect(html).not.toContain('data-testid="landing-topbar-section-label"');
    expect(html).not.toContain('data-testid="landing-topbar-secondary-action"');
    expect(html).not.toContain('data-testid="landing-topbar-primary-action"');
    expect(html).toContain('data-testid="landing-topbar-theme-toggle"');
    expect(html).toContain('data-testid="landing-topbar-font-size-trigger"');
  });

  it('[Falsification #1 / UXL1-01] U28-F01: 空白 brandTitleCompact は brandTitleFull へフォールバックし、空白 sectionLabel は非描画となる', () => {
    const html = renderToStaticMarkup(
      <StandaloneTopBar
        {...buildProps({
          brandTitleFull: '証拠番フル表記',
          brandTitleCompact: '   ',
          sectionLabel: '   ',
        })}
      />,
    );

    expect(html).toContain('証拠番フル表記');
    expect(html).not.toContain('data-testid="landing-topbar-section-label"');
  });

  it('[Falsification #3/#11 / UXL1-01] U28-F02: XSS ペイロード文字列が安全に HTML エスケープされ生スクリプトが生成されない', () => {
    const html = renderToStaticMarkup(
      <StandaloneTopBar
        {...buildProps({
          brandTitleFull: '<script>window.__xss=1</script>',
          brandTitleCompact: '<script>x</script>',
          sectionLabel: '<img src=x onerror=alert(1)>',
        })}
      />,
    );

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;window.__xss=1&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('[Falsification #5 / UXL1-01] U28-F03: 長文タイトルでも min-w-0 truncate と whitespace-nowrap により折り返し崩れ・はみ出しを抑止する', () => {
    const longTitle = '原状回復費用の負担区分に関する退去立会い時の合意確認および敷金返還請求書面';
    const html = renderToStaticMarkup(
      <StandaloneTopBar
        {...buildProps({
          brandTitleFull: longTitle,
          sectionLabel: longTitle,
        })}
      />,
    );

    expect(html).toContain('min-w-0');
    expect(html).toContain('truncate');
    expect(html).toContain('whitespace-nowrap');
  });

  it('[Falsification #11 / UXL1-01 / UXL4-04〜07] U28-F04: StandaloneTopBar.tsx に生フォームタグ・ゼロピル違反・生色・生 z-index・外部 I/O・内部管理 ID がすべて 0 件である', () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/pure/StandaloneTopBar.tsx'),
      'utf8',
    );
    const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

    // Foundation-only: zero raw interactive tags
    expect(stripped).not.toMatch(/<(?:button|select|input|textarea)\b/);
    // Zero-pill, raw colors, raw z-index
    expect(stripped).not.toMatch(/\b(?:rounded-full|border-l-4)\b/);
    expect(stripped).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    expect(stripped).not.toMatch(/(?<![A-Za-z0-9_-])z-(?:\[[^\]]+\]|10|20|30|40|50|60)\b/);
    // Pure UI: zero external I/O, store, browser globals
    expect(stripped).not.toMatch(
      /\b(?:localStorage|sessionStorage|window\.|document\.|Date\.now|useVault|useModeless)\b/,
    );
    // Zero internal IDs in string literals
    const literals = stripped.match(/'[^']*'|"[^"]*"|`[^`]*`|>[^<>{]+</g) ?? [];
    for (const lit of literals) {
      expect(lit).not.toMatch(/\bREQ-\d+\b|\b[DOBAU]-\d{2}\b|\bPhase\s*\d+\b|\bSSOT\b/);
    }
    // Must use foundational primitives and WORKSPACE_LAYER_Z_INDEX
    expect(stripped).toContain('UiButton');
    expect(stripped).toContain('UiIconButton');
    expect(stripped).toContain('UiPopoverPanel');
    expect(stripped).toContain('WORKSPACE_LAYER_Z_INDEX.foregroundGlobalNav');
  });

  it('[White-Box Falsification] WB-V26-07: secondaryAction / primaryAction は短縮2文字ラベル＋小文字サイズ(14px)でも 44x44px を割らないよう min-w-[44px] と min-h-[44px] を保持する', () => {
    const html = renderToStaticMarkup(
      <StandaloneTopBar
        {...buildProps({
          fontSize: 'sm',
          secondaryAction: {
            label: '金庫画面へ戻る',
            compactLabel: '戻る',
            ariaLabel: '金庫画面へ戻る',
            onClick: vi.fn(),
            icon: null,
          },
          primaryAction: {
            label: '今すぐ始める',
            compactLabel: '開始',
            ariaLabel: '今すぐ始める',
            onClick: vi.fn(),
            icon: null,
          },
        })}
      />,
    );

    const secondaryBtn = html.match(
      /<button[^>]*data-testid="landing-topbar-secondary-action"[^>]*>/,
    );
    const primaryBtn = html.match(/<button[^>]*data-testid="landing-topbar-primary-action"[^>]*>/);
    expect(secondaryBtn?.[0]).toContain('min-h-[44px]');
    expect(secondaryBtn?.[0]).toContain('min-w-[44px]');
    expect(primaryBtn?.[0]).toContain('min-h-[44px]');
    expect(primaryBtn?.[0]).toContain('min-w-[44px]');
  });
});
