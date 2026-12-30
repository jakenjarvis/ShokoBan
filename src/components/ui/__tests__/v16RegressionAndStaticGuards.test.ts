/**
 * Phase 5 (Red) テスト: UI-C06 内部ID・開発用語の画面露出ゼロ再発防止静的監査 (REQ-117)
 * SSOT: docs/SPECIFICATION.md REQ-117 / docs/TEST_DESIGN.md §30.3 (UI-C06)
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const FORBIDDEN_UI_COPY_REGEX =
  /\bREQ-\d+\b|\b[DOBA]-\d{2}\b|\bPhase\s*\d+\b|\bSSOT\b|\bRev\.\d+\b|本体/;

function walkTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      results.push(...walkTsxFiles(full));
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      results.push(full);
    }
  }
  return results;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('UI-C06 (REQ-117): 内部仕様ID・開発用語の画面露出ゼロ静的ガード', () => {
  it('[Confirmation] src/components/** および shokobanHelpKnowledgeBase.ts の非コメント文字列に内部ID（REQ-*, D-*, O-*, B-*, A-*, Phase *, SSOT, Rev.*, 本体）が0件である', () => {
    const componentsDir = path.resolve(process.cwd(), 'src/components');
    const helpKbPath = path.resolve(process.cwd(), 'src/domain/ai/shokobanHelpKnowledgeBase.ts');
    const files = [...walkTsxFiles(componentsDir), helpKbPath];

    const violations: string[] = [];
    for (const file of files) {
      const codeOnly = stripComments(fs.readFileSync(file, 'utf8'));
      const lines = codeOnly.split('\n');
      lines.forEach((line, idx) => {
        // Ignore import/export paths and pure TypeScript type annotations
        if (/^\s*(import|export)\s/.test(line)) return;
        const stringLiterals = line.match(/'[^']*'|"[^"]*"|`[^`]*`|>[^<>{]+</g) ?? [];
        for (const lit of stringLiterals) {
          if (FORBIDDEN_UI_COPY_REGEX.test(lit)) {
            violations.push(
              `${path.relative(process.cwd(), file)}:${idx + 1} -> ${lit.trim().slice(0, 100)}`,
            );
          }
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it('[Confirmation] scripts/check-architecture.mjs に REQ-117 内部ID露出検査ゲートが組み込まれている', () => {
    const script = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/check-architecture.mjs'),
      'utf8',
    );
    expect(script).toMatch(/REQ-\\d\+|REQ-117|FORBIDDEN_UI_COPY/);
  });
});
