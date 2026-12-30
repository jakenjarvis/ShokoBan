/**
 * Phase 5 (Red) テスト: D-36 SafeMarkdownDocumentEngine (Rev.1)
 * SSOT: docs/interfaces/D36-safe-markdown-document-engine.md
 * テスト設計: docs/TEST_DESIGN.md §31 (D36-C01, D36-F01)
 */
import { describe, expect, it } from 'vitest';
import { safeMarkdownDocumentEngine } from '../safeMarkdownDocumentEngine';
import {
  SAFE_MARKDOWN_MAX_INPUT_CHARS,
  SAFE_MARKDOWN_MAX_NESTING_DEPTH,
} from '../safeMarkdownDocumentEngine.contract';

describe('D-36: SafeMarkdownDocumentEngine (v1.7 REQ-136)', () => {
  describe('[Confirmation] D36-C01: 基本Markdown構文・GFMテーブル・安全リンクのAST化', () => {
    it('見出し・段落・太字・斜体・取消線・インラインコード・コードブロック・引用・リスト・GFMテーブル・水平線・安全リンクを正確にパースする', () => {
      const md = [
        '# 見出し1',
        '### 見出し3',
        '',
        '通常テキストと **太字** と *斜体* と ~~取消~~ と `code()` と [公式](https://example.com/law?a=1#s2)',
        '',
        '```ts',
        'const x = 1 < 2 && 3 > 1;',
        '```',
        '',
        '> 引用行1',
        '> > ネスト引用',
        '',
        '- 箇条書きA',
        '  - ネスト箇条書きA1',
        '- 箇条書きB',
        '',
        '3. 番号付き開始3',
        '4. 番号付き4',
        '',
        '| 項目 | 金額 | 備考 |',
        '| :--- | :---: | ---: |',
        '| 敷金 | 100000 | **返還対象** |',
        '',
        '---',
      ].join('\n');

      const res = safeMarkdownDocumentEngine.parseMarkdown(md);
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(res.value.rawLength).toBe(md.length);
      expect(res.value.neutralizedUnsafeLinkCount).toBe(0);

      const kinds = res.value.blocks.map((b) => b.kind);
      expect(kinds).toContain('heading');
      expect(kinds).toContain('paragraph');
      expect(kinds).toContain('code-block');
      expect(kinds).toContain('blockquote');
      expect(kinds).toContain('list');
      expect(kinds).toContain('table');
      expect(kinds).toContain('thematic-break');

      const heading1 = res.value.blocks[0];
      expect(heading1?.kind === 'heading' && heading1.level).toBe(1);

      const codeBlock = res.value.blocks.find((b) => b.kind === 'code-block');
      expect(codeBlock).toEqual({
        kind: 'code-block',
        language: 'ts',
        code: 'const x = 1 < 2 && 3 > 1;',
      });

      const orderedList = res.value.blocks.find((b) => b.kind === 'list' && b.ordered);
      expect(orderedList?.kind === 'list' && orderedList.start).toBe(3);

      const table = res.value.blocks.find((b) => b.kind === 'table');
      expect(table?.kind === 'table' && table.alignments).toEqual(['left', 'center', 'right']);
      expect(table?.kind === 'table' && table.headers).toHaveLength(3);
      expect(table?.kind === 'table' && table.rows).toHaveLength(1);

      expect(safeMarkdownDocumentEngine.sanitizeLinkUrl('https://elaws.e-gov.go.jp/doc')).toBe(
        'https://elaws.e-gov.go.jp/doc',
      );
      expect(safeMarkdownDocumentEngine.sanitizeLinkUrl('http://example.com')).toBe(
        'http://example.com/',
      );
    });

    it('空文字列は空ASTを返す', () => {
      expect(safeMarkdownDocumentEngine.parseMarkdown('')).toEqual({
        ok: true,
        value: { blocks: [], rawLength: 0, neutralizedUnsafeLinkCount: 0 },
      });
    });
  });

  describe('[Falsification] D36-F01: XSS・危険URLスキーム・生HTML・深ネスト・サイズ超過・ReDoS耐性', () => {
    it.each([
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      '\tjava\nscript:alert(1)',
      'vbscript:msgbox(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'blob:https://example.com/123',
      '//evil.example/phish',
      'https://example.com/\u0000evil',
      '   ',
    ])(
      '危険URLスキーム (%s) を sanitizeLinkUrl が null 拒否し parseMarkdown で無害化カウントする',
      (badUrl) => {
        expect(safeMarkdownDocumentEngine.sanitizeLinkUrl(badUrl)).toBeNull();
        const parsed = safeMarkdownDocumentEngine.parseMarkdown(`[クリック](${badUrl})`);
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(parsed.value.neutralizedUnsafeLinkCount).toBe(1);
        const serialized = JSON.stringify(parsed.value.blocks);
        expect(serialized).not.toContain('"kind":"link"');
      },
    );

    it('生HTMLタグ（script / img onerror / iframe / svg）は解釈せずリテラルテキストとして保持する', () => {
      const rawHtml =
        '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<iframe src="https://evil.example"></iframe>';
      const parsed = safeMarkdownDocumentEngine.parseMarkdown(rawHtml);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.value.blocks.every((b) => b.kind === 'paragraph')).toBe(true);
      const serialized = JSON.stringify(parsed.value.blocks);
      expect(serialized).toContain('<script>alert(1)</script>');
      expect(serialized).not.toContain('"kind":"html"');
    });

    it('ネスト上限（8段超）でもスタックオーバーフローせず、200,000文字境界とReDoS入力へ線形時間で耐える', () => {
      const deepQuote = `${'> '.repeat(SAFE_MARKDOWN_MAX_NESTING_DEPTH + 10)}深部テキスト`;
      const deepRes = safeMarkdownDocumentEngine.parseMarkdown(deepQuote);
      expect(deepRes.ok).toBe(true);

      const exactMax = 'a'.repeat(SAFE_MARKDOWN_MAX_INPUT_CHARS);
      expect(safeMarkdownDocumentEngine.parseMarkdown(exactMax).ok).toBe(true);

      const overMax = 'a'.repeat(SAFE_MARKDOWN_MAX_INPUT_CHARS + 1);
      const overRes = safeMarkdownDocumentEngine.parseMarkdown(overMax);
      expect(overRes.ok).toBe(false);
      if (!overRes.ok) expect(overRes.error.code).toBe('SIZE_LIMIT_EXCEEDED');

      const nonString = safeMarkdownDocumentEngine.parseMarkdown(123 as unknown as string);
      expect(nonString.ok).toBe(false);
      if (!nonString.ok) expect(nonString.error.code).toBe('INVALID_INPUT');

      // ReDoS pathological input must complete in linear time (< 500ms)
      const startMs = Date.now();
      const pathological = `${'*'.repeat(10_000)} ${'['.repeat(4_000)}${'('.repeat(4_000)}`;
      const redosRes = safeMarkdownDocumentEngine.parseMarkdown(pathological);
      const elapsedMs = Date.now() - startMs;
      expect(redosRes.ok).toBe(true);
      expect(elapsedMs).toBeLessThan(500);
    });
  });
});
