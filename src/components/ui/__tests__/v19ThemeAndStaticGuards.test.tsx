/**
 * v1.9 テーマ連動・@layer utilities・純粋 UI 隔離・静的規約ガード検証（Phase 5 Red）
 * 対象ケース: THEME-C01, THEME-F01（REQ-143, REQ-155, REQ-156）
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

describe('v1.9 テーマ連動・CSS @layer・純粋 UI 隔離・静的規約ガード (REQ-143, REQ-155, REQ-156)', () => {
  it('THEME-C01: src/index.css のカスタムユーティリティ（.pb-safe 等）が @layer utilities 内に収容されている', () => {
    const css = readRepoFile('src/index.css');
    const pbSafeIndex = css.indexOf('.pb-safe');
    expect(pbSafeIndex).toBeGreaterThan(-1);

    const beforePbSafe = css.slice(0, pbSafeIndex);
    const lastLayerStart = beforePbSafe.lastIndexOf('@layer utilities');
    expect(lastLayerStart).toBeGreaterThan(-1);

    // @layer utilities ブロックが閉じる前に .pb-safe が存在すること
    let depth = 0;
    let opened = false;
    for (let i = lastLayerStart; i < pbSafeIndex; i += 1) {
      if (css[i] === '{') {
        depth += 1;
        opened = true;
      } else if (css[i] === '}') {
        depth -= 1;
      }
    }
    expect(opened && depth >= 1).toBe(true);
  });

  it('THEME-C02: AppShell の Privacy Curtain（一時目隠し中）がライトモード固定ダーク背景を使っていない', () => {
    const source = readRepoFile('src/components/AppShell.tsx');
    const curtainIdx = source.indexOf('画面を一時目隠し中');
    expect(curtainIdx).toBeGreaterThan(-1);

    const windowSlice = source.slice(Math.max(0, curtainIdx - 600), curtainIdx + 900);
    expect(windowSlice).not.toMatch(/(?<!dark:)bg-slate-9[05]0(?!\/)|(?<!dark:)\bbg-zinc-950\b/);
    expect(windowSlice).not.toMatch(/(?<!dark:)\btext-white\b(?!.*dark:)/);
    expect(windowSlice).toContain('dark:');
  });

  it('THEME-C03: src/components/pure/*.tsx が store/adapters/orchestrators/暗黙時刻/乱数を一切参照しない', () => {
    const pureDir = path.join(REPO_ROOT, 'src/components/pure');
    const files = fs
      .readdirSync(pureDir)
      .filter((name) => name.endsWith('.tsx') && !name.endsWith('.test.tsx'));
    // v1.9 の 11 部品 + v2.0 の U-12 / U-13 + v2.1 の U-14 + v2.4 の U-15 / U-16 + v2.6 の U-28
    expect(files.length).toBe(17);

    for (const fileName of files) {
      const content = fs.readFileSync(path.join(pureDir, fileName), 'utf8');
      expect(content, fileName).not.toMatch(
        /from\s+['"][^'"]*(\/store\/|\/adapters\/|\/orchestrators\/)/,
      );
      expect(content, fileName).not.toMatch(/\b(Date\.now|Math\.random|new Date\(\s*\))\b/);
      expect(content, fileName).not.toMatch(
        /window\.(alert|confirm|open)\b|dangerouslySetInnerHTML/,
      );
    }
  });

  it('THEME-F01: scripts/check-architecture.mjs の全静的規約ゲートが違反 0 件で通過する', () => {
    const output = execFileSync(process.execPath, ['scripts/check-architecture.mjs'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(output).toContain('Architecture guard passed (0 violations).');
  });
});
