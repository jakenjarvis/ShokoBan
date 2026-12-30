/**
 * Phase 5 (Red) テスト: UI-C04 モーダレスウィンドウ最小化/最大化/リサイズ時の入力ドラフト完全保持 (REQ-111)
 * SSOT: docs/SPECIFICATION.md REQ-111 / docs/TEST_DESIGN.md §30.3 (UI-C04)
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const FRAME_PATH = path.resolve(process.cwd(), 'src/components/modeless/ModelessWindowFrame.tsx');
const UNIFIED_FRAME_PATH = path.resolve(
  process.cwd(),
  'src/components/pure/UnifiedModelessWindowFrame.tsx',
);
const HOST_PATH = path.resolve(process.cwd(), 'src/components/modeless/ModelessWindowHost.tsx');

describe('UI-C04 (REQ-111): モーダレスウィンドウ最小化・最大化時の入力値非破棄不変条件', () => {
  it('[Confirmation] ModelessWindowFrame は最小化時に children を条件分岐アンマウントせず CSS 非表示（hidden / aria-hidden）で DOM 状態を保持する', () => {
    const wrapperSource = fs.readFileSync(FRAME_PATH, 'utf8');
    expect(wrapperSource).toContain('UnifiedModelessWindowFrame');

    const source = fs.readFileSync(UNIFIED_FRAME_PATH, 'utf8');

    // Must NOT conditionally unmount children on !instance.minimized
    expect(source).not.toMatch(/\{!instance\.minimized\s*&&/);
    expect(source).not.toMatch(/instance\.minimized\s*\?\s*null\s*:\s*\(/);

    // Must hide body via CSS class/style while keeping children mounted
    expect(source).toMatch(/aria-hidden=\{instance\.minimized\}/);
    expect(source).toMatch(/instance\.minimized\s*\?\s*['"][^'"]*hidden/);
  });

  it('[Confirmation] ModelessWindowHost は canvas/viewport や最大化切替で React ツリーを別スロットへ付け替えず単一ホストで一貫描画する', () => {
    const source = fs.readFileSync(HOST_PATH, 'utf8');

    // Must render ModelessWindowFrame keyed strictly by win.id without splitting minimized/maximized into separate conditional trees
    expect(source).toContain('key={win.id}');
    expect(source).not.toMatch(/maximizedWindows\.map[\s\S]*regularWindows\.map/);
  });
});
