/**
 * U-21 UiFormControls (UiTextField / UiTextArea / UiSelect / UiToggle) 純粋基礎 UI 部品テスト（Phase 5 Red / v2.5）
 * 対象ケース: U21-C01, U21-C02, U21-C03, U21-F01, U21-F02, UXL1-05 (REQ-181)
 */
import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogOption } from '../../../domain/config/workspaceFlowAndWindowPolicy.contract';
import {
  resolveCatalogSelectValue,
  UiSelect,
  UiTextArea,
  UiTextField,
  UiToggle,
} from '../UiFormControls';

const KIND_OPTIONS: readonly CatalogOption<'fact' | 'claim'>[] = [
  { value: 'fact', label: '出来事' },
  { value: 'claim', label: '主張・争点' },
];

describe('U-21 UiFormControls (REQ-181)', () => {
  it('[Confirmation / UXL1-05] U21-C01: UiTextField & UiTextArea はラベル・helperText・error(aria-invalid)・44px 領域を描画する', () => {
    const fieldHtml = renderToStaticMarkup(
      <UiTextField
        value="未払賃金"
        onChange={vi.fn()}
        label="タイトル"
        ariaLabel="タイトル"
        helperText="簡潔な見出しを入力"
        error="入力必須です"
        testId="tf"
      />,
    );
    expect(fieldHtml).toContain('タイトル');
    expect(fieldHtml).toContain('aria-invalid="true"');
    expect(fieldHtml).toContain('入力必須です');
    expect(fieldHtml).toContain('min-h-[44px]');
    expect(fieldHtml).not.toContain('rounded-full');

    const areaHtml = renderToStaticMarkup(
      <UiTextArea
        value="詳細説明"
        onChange={vi.fn()}
        label="詳細"
        ariaLabel="詳細"
        error="長すぎます"
        rows={4}
        testId="ta"
      />,
    );
    expect(areaHtml).toContain('詳細');
    expect(areaHtml).toContain('aria-invalid="true"');
    expect(areaHtml).toContain('長すぎます');
    expect(areaHtml).toContain('min-h-[44px]');
  });

  it('[Confirmation / UXL1-05] U21-C02: UiSelect は正本 CatalogOption[] と optionGroups を描画する', () => {
    const html = renderToStaticMarkup(
      <UiSelect
        value="fact"
        onChange={vi.fn()}
        options={KIND_OPTIONS}
        label="記録種別"
        ariaLabel="記録種別"
        testId="sel"
      />,
    );
    expect(html).toContain('記録種別');
    expect(html).toContain('value="fact"');
    expect(html).toContain('value="claim"');
    expect(html).toContain('min-h-[44px]');

    const groupedHtml = renderToStaticMarkup(
      <UiSelect
        value="fact"
        onChange={vi.fn()}
        options={[]}
        optionGroups={[{ groupLabel: '主要記録', options: KIND_OPTIONS }]}
        ariaLabel="グループ選択"
      />,
    );
    expect(groupedHtml).toContain('<optgroup label="主要記録"');
  });

  it('[Confirmation / UXL1-05] U21-C03: UiToggle は checkbox / switch 両バリアントで aria-checked・説明文・44px 領域を描画する', () => {
    const swHtml = renderToStaticMarkup(
      <UiToggle
        checked={true}
        onChange={vi.fn()}
        label="人物ノードを表示"
        description="関係マップに人物を表示します"
        variant="switch"
        testId="tog-sw"
      />,
    );
    expect(swHtml).toContain('role="switch"');
    expect(swHtml).toContain('aria-checked="true"');
    expect(swHtml).toContain('人物ノードを表示');
    expect(swHtml).toContain('min-h-[44px]');
    expect(swHtml).not.toContain('rounded-full');

    const cbHtml = renderToStaticMarkup(
      <UiToggle
        checked={false}
        onChange={vi.fn()}
        label="選択する"
        variant="checkbox"
        testId="tog-cb"
      />,
    );
    expect(cbHtml).toContain('type="checkbox"');
    expect(cbHtml).toContain('選択する');
  });

  it('[Falsification #1/#9/#11] U21-F01 / U21-F02: カタログ外値拒否・空エラー非 invalid・disabled 維持・純粋性検証', () => {
    expect(resolveCatalogSelectValue('fact', KIND_OPTIONS)).toBe('fact');
    expect(resolveCatalogSelectValue('injected-unknown', KIND_OPTIONS)).toBeNull();

    const noErrHtml = renderToStaticMarkup(
      <UiTextField value="" onChange={vi.fn()} ariaLabel="空エラー確認" error="" disabled={true} />,
    );
    expect(noErrHtml).not.toContain('aria-invalid="true"');
    expect(noErrHtml).toContain('disabled=""');

    const disabledToggle = renderToStaticMarkup(
      <UiToggle
        checked={false}
        onChange={vi.fn()}
        label="無効トグル"
        disabled={true}
        variant="switch"
      />,
    );
    expect(disabledToggle).toContain('disabled=""');

    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/primitives/UiFormControls.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/window\.|document\.|localStorage|Date\.now|Math\.random/);
  });
});
