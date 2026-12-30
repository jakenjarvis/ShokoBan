/**
 * Phase 5: Red Tests — MaskedSecretInput パスワード保存提案抑制＆ベース入力欄スタイル (NG-2 / REQ-098)
 *
 * 規約準拠:
 * - AAA パターン・1テスト1責務。
 * - type="text" + CSS disc マスク + autoComplete="off" + 主要パスワードマネージャ抑止属性、
 *   および未指定時でも44px以上のタッチ領域・枠線・角丸・余白・ゼロピル規律を満たすことを検証する。
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MaskedSecretInput } from '../MaskedSecretInput';

describe('MaskedSecretInput (REQ-098 / NG-2 regression)', () => {
  it('[Confirmation] UI-C02: パスワード保存提案抑制属性とCSSマスクに加え、ベース枠線・角丸・44px高さのスタイルを標準装備する', () => {
    const html = renderToStaticMarkup(
      React.createElement(MaskedSecretInput, {
        id: 'test-secret',
        value: 'sk-test-key',
        onChange: vi.fn(),
        ariaLabel: 'APIキー',
        className: 'text-xs font-mono',
      }),
    );

    expect(html).toContain('type="text"');
    expect(html).not.toContain('type="password"');
    expect(html).toContain('autoComplete="off"');
    expect(html).toContain('data-1p-ignore="true"');
    expect(html).toContain('data-lpignore="true"');
    expect(html).toContain('data-bwignore="true"');
    expect(html).toContain('[-webkit-text-security:disc]');

    // Base input styling & >=44px touch target invariant
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('border');
    expect(html).toContain('rounded-lg');
    expect(html).toContain('px-3');
  });

  it('[Falsification] UI-F02: 表示切替ボタンは type="button"（submit防止）であり、ゼロピル規律違反クラスを含まない', () => {
    const html = renderToStaticMarkup(
      React.createElement(MaskedSecretInput, {
        value: 'secret-token',
        onChange: vi.fn(),
      }),
    );

    expect(html).toContain('<button type="button"');
    expect(html).not.toContain('type="submit"');
    expect(html).not.toContain('rounded-full');
    expect(html).not.toContain('border-l-4');
  });
});
