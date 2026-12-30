/**
 * 実装 D-36: SafeMarkdownDocumentEngine (Rev.1)
 * 参照IF定義書: docs/interfaces/D36-safe-markdown-document-engine.md
 * 所属抽象層: pure-logic-boundary (domain-document)
 *
 * 線形時間・ReDoS耐性・生HTML非解釈・危険URL完全拒否の純粋 Markdown AST パーサー。
 */
import type { Result } from '../common/contracts';
import {
  type MarkdownBlockNode,
  type MarkdownInlineNode,
  type MarkdownListItemNode,
  type MarkdownTableAlignment,
  SAFE_MARKDOWN_MAX_INPUT_CHARS,
  SAFE_MARKDOWN_MAX_NESTING_DEPTH,
  type SafeMarkdownDocument,
  type SafeMarkdownDocumentEngine,
} from './safeMarkdownDocumentEngine.contract';

interface ParseContext {
  neutralizedUnsafeLinkCount: number;
}

function containsControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

const FENCE_OPEN_RE = /^\s*```([^\s`]*)\s*$/;
const FENCE_CLOSE_RE = /^\s*```\s*$/;
const ATX_HEADING_RE = /^\s*(#{1,6})\s+(.*)$/;
const THEMATIC_BREAK_RE = /^\s*(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/;
const BLOCKQUOTE_LINE_RE = /^\s*>\s?(.*)$/;
const UNORDERED_LIST_RE = /^(\s*)[-*+]\s+(.*)$/;
const ORDERED_LIST_RE = /^(\s*)(\d+)\.\s+(.*)$/;
const TABLE_SEPARATOR_CELL_RE = /^:?-{3,}:?$/;

function sanitizeLinkUrlInternal(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') {
    return null;
  }
  if (containsControlChar(rawUrl)) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.startsWith('//')) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function splitTableCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|')) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.split('|').map((cell) => cell.trim());
}

function parseTableSeparator(line: string): MarkdownTableAlignment[] | null {
  if (!line.includes('|') && !line.includes('-')) {
    return null;
  }
  const cells = splitTableCells(line);
  if (cells.length === 0) {
    return null;
  }
  const alignments: MarkdownTableAlignment[] = [];
  for (const cell of cells) {
    if (!TABLE_SEPARATOR_CELL_RE.test(cell)) {
      return null;
    }
    const startsColon = cell.startsWith(':');
    const endsColon = cell.endsWith(':');
    if (startsColon && endsColon) {
      alignments.push('center');
    } else if (startsColon) {
      alignments.push('left');
    } else if (endsColon) {
      alignments.push('right');
    } else {
      alignments.push(null);
    }
  }
  return alignments;
}

function isTableStart(lines: readonly string[], index: number): boolean {
  if (index + 1 >= lines.length) {
    return false;
  }
  const headerLine = lines[index];
  const sepLine = lines[index + 1];
  if (!headerLine.includes('|')) {
    return false;
  }
  const alignments = parseTableSeparator(sepLine);
  if (!alignments) {
    return false;
  }
  const headerCells = splitTableCells(headerLine);
  return headerCells.length === alignments.length && headerCells.length > 0;
}

function isBlockBoundaryStart(lines: readonly string[], index: number): boolean {
  const line = lines[index];
  if (line.trim().length === 0) return true;
  if (FENCE_OPEN_RE.test(line)) return true;
  if (ATX_HEADING_RE.test(line)) return true;
  if (THEMATIC_BREAK_RE.test(line)) return true;
  if (BLOCKQUOTE_LINE_RE.test(line)) return true;
  if (UNORDERED_LIST_RE.test(line)) return true;
  if (ORDERED_LIST_RE.test(line)) return true;
  if (isTableStart(lines, index)) return true;
  return false;
}

function pushText(nodes: MarkdownInlineNode[], text: string): void {
  if (text.length === 0) return;
  const last = nodes[nodes.length - 1];
  if (last && last.kind === 'text') {
    nodes[nodes.length - 1] = { kind: 'text', text: last.text + text };
    return;
  }
  nodes.push({ kind: 'text', text });
}

function parseInline(text: string, ctx: ParseContext, depth = 0): readonly MarkdownInlineNode[] {
  if (text.length === 0) {
    return [];
  }

  const len = text.length;
  const lastBacktick = text.lastIndexOf('`');
  const lastCloseBracket = text.lastIndexOf(']');
  const lastCloseParen = text.lastIndexOf(')');
  const lastStar = text.lastIndexOf('*');
  const lastDoubleStar = text.lastIndexOf('**');
  const lastDoubleTilde = text.lastIndexOf('~~');

  const canNest = depth < SAFE_MARKDOWN_MAX_NESTING_DEPTH;
  const nodes: MarkdownInlineNode[] = [];
  let i = 0;

  while (i < len) {
    const ch = text[i];

    // 1. Hard line break ("  \n")
    if (ch === ' ' && i + 2 < len && text[i + 1] === ' ' && text[i + 2] === '\n') {
      nodes.push({ kind: 'line-break' });
      i += 3;
      continue;
    }

    // 2. Inline code (`...`)
    if (ch === '`' && i < lastBacktick) {
      const closeIdx = text.indexOf('`', i + 1);
      if (closeIdx > i + 1) {
        nodes.push({ kind: 'inline-code', code: text.slice(i + 1, closeIdx) });
        i = closeIdx + 1;
        continue;
      }
    }

    // 3. Markdown link ([label](url))
    if (ch === '[' && i < lastCloseBracket && i < lastCloseParen) {
      // Scan for matching ']' without crossing another '[' (guarantees O(n) on '[[[[...')
      let closeBracket = -1;
      for (let j = i + 1; j <= lastCloseBracket; j += 1) {
        if (text[j] === '[') {
          break;
        }
        if (text[j] === ']') {
          closeBracket = j;
          break;
        }
      }

      if (closeBracket > i && closeBracket + 1 < len && text[closeBracket + 1] === '(') {
        let parenDepth = 1;
        let closeParen = -1;
        for (let j = closeBracket + 2; j <= lastCloseParen; j += 1) {
          if (text[j] === '(') {
            parenDepth += 1;
          } else if (text[j] === ')') {
            parenDepth -= 1;
            if (parenDepth === 0) {
              closeParen = j;
              break;
            }
          }
        }

        if (closeParen > closeBracket + 1) {
          const labelRaw = text.slice(i + 1, closeBracket);
          const urlRaw = text.slice(closeBracket + 2, closeParen);
          const safeHref = sanitizeLinkUrlInternal(urlRaw);
          if (safeHref !== null) {
            const labelChildren = canNest
              ? parseInline(labelRaw, ctx, depth + 1)
              : [{ kind: 'text' as const, text: labelRaw }];
            nodes.push({ kind: 'link', href: safeHref, children: labelChildren });
          } else {
            ctx.neutralizedUnsafeLinkCount += 1;
            pushText(nodes, labelRaw);
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // 4. Bold (**...**)
    if (canNest && ch === '*' && i + 1 < len && text[i + 1] === '*' && i + 2 < lastDoubleStar) {
      if (text[i + 2] !== '*') {
        const closeIdx = text.indexOf('**', i + 2);
        if (closeIdx > i + 2) {
          const inner = text.slice(i + 2, closeIdx);
          nodes.push({ kind: 'strong', children: parseInline(inner, ctx, depth + 1) });
          i = closeIdx + 2;
          continue;
        }
      } else {
        // Consume a long run of '*' as literal text in O(run) to avoid quadratic scans
        let runEnd = i;
        while (runEnd < len && text[runEnd] === '*') {
          runEnd += 1;
        }
        pushText(nodes, text.slice(i, runEnd));
        i = runEnd;
        continue;
      }
    }

    // 5. Strikethrough (~~...~~)
    if (
      canNest &&
      ch === '~' &&
      i + 1 < len &&
      text[i + 1] === '~' &&
      i + 2 < lastDoubleTilde &&
      text[i + 2] !== '~'
    ) {
      const closeIdx = text.indexOf('~~', i + 2);
      if (closeIdx > i + 2) {
        const inner = text.slice(i + 2, closeIdx);
        nodes.push({ kind: 'strikethrough', children: parseInline(inner, ctx, depth + 1) });
        i = closeIdx + 2;
        continue;
      }
    }

    // 6. Emphasis (*...*)
    if (canNest && ch === '*' && text[i + 1] !== '*' && i + 1 < lastStar) {
      let closeIdx = text.indexOf('*', i + 1);
      while (closeIdx !== -1 && closeIdx + 1 < len && text[closeIdx + 1] === '*') {
        closeIdx = text.indexOf('*', closeIdx + 2);
      }
      if (closeIdx > i + 1) {
        const inner = text.slice(i + 1, closeIdx);
        nodes.push({ kind: 'emphasis', children: parseInline(inner, ctx, depth + 1) });
        i = closeIdx + 1;
        continue;
      }
    }

    pushText(nodes, ch);
    i += 1;
  }

  return nodes;
}

function parseBlocks(
  lines: readonly string[],
  depth: number,
  ctx: ParseContext,
): readonly MarkdownBlockNode[] {
  const blocks: MarkdownBlockNode[] = [];
  let i = 0;

  // Enforce max nesting depth gracefully by flattening deep nested content to paragraphs
  if (depth >= SAFE_MARKDOWN_MAX_NESTING_DEPTH) {
    const nonEmpty = lines
      .map((l) => l.replace(/^\s*(?:>\s*)+/, ''))
      .filter((l) => l.trim().length > 0);
    if (nonEmpty.length > 0) {
      blocks.push({
        kind: 'paragraph',
        children: parseInline(nonEmpty.join('\n'), ctx, SAFE_MARKDOWN_MAX_NESTING_DEPTH),
      });
    }
    return blocks;
  }

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (line.trim().length === 0) {
      i += 1;
      continue;
    }

    // 1. Fenced code block
    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const language =
        fenceMatch[1] && fenceMatch[1].trim().length > 0 ? fenceMatch[1].trim() : null;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE_CLOSE_RE.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && FENCE_CLOSE_RE.test(lines[i])) {
        i += 1;
      }
      blocks.push({
        kind: 'code-block',
        language,
        code: codeLines.join('\n'),
      });
      continue;
    }

    // 2. ATX Heading
    const headingMatch = ATX_HEADING_RE.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const headingText = headingMatch[2].replace(/\s+#+\s*$/, '').trim();
      blocks.push({
        kind: 'heading',
        level,
        children: parseInline(headingText, ctx, 0),
      });
      i += 1;
      continue;
    }

    // 3. Thematic break
    if (THEMATIC_BREAK_RE.test(line)) {
      blocks.push({ kind: 'thematic-break' });
      i += 1;
      continue;
    }

    // 4. Blockquote
    if (BLOCKQUOTE_LINE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const match = BLOCKQUOTE_LINE_RE.exec(lines[i]);
        if (!match) break;
        quoteLines.push(match[1]);
        i += 1;
      }
      blocks.push({
        kind: 'blockquote',
        blocks: parseBlocks(quoteLines, depth + 1, ctx),
      });
      continue;
    }

    // 5. GFM Table
    if (isTableStart(lines, i)) {
      const headerCells = splitTableCells(lines[i]);
      const alignments = parseTableSeparator(lines[i + 1]) ?? headerCells.map(() => null);
      const headers = headerCells.map((cell) => parseInline(cell, ctx, 0));
      const rows: (readonly MarkdownInlineNode[])[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().length > 0 && lines[i].includes('|')) {
        const rawCells = splitTableCells(lines[i]);
        const normalizedRow: (readonly MarkdownInlineNode[])[] = [];
        for (let c = 0; c < alignments.length; c += 1) {
          normalizedRow.push(parseInline(rawCells[c] ?? '', ctx, 0));
        }
        rows.push(normalizedRow);
        i += 1;
      }
      blocks.push({
        kind: 'table',
        alignments,
        headers,
        rows,
      });
      continue;
    }

    // 6. Unordered or Ordered List
    const unorderedStart = UNORDERED_LIST_RE.exec(line);
    const orderedStart = unorderedStart ? null : ORDERED_LIST_RE.exec(line);
    if (unorderedStart || orderedStart) {
      const ordered = Boolean(orderedStart);
      const baseIndent = (unorderedStart ? unorderedStart[1] : orderedStart![1]).length;
      const startNum = orderedStart ? Math.max(0, Number.parseInt(orderedStart[2], 10) || 1) : 1;
      const items: MarkdownListItemNode[] = [];

      while (i < lines.length) {
        const currentLine = lines[i];
        const match = ordered
          ? ORDERED_LIST_RE.exec(currentLine)
          : UNORDERED_LIST_RE.exec(currentLine);
        if (!match || match[1].length !== baseIndent) {
          break;
        }
        const itemText = ordered ? match[3] : match[2];
        i += 1;

        const subLines: string[] = [];
        while (i < lines.length) {
          const nextLine = lines[i];
          if (nextLine.trim().length === 0) {
            break;
          }
          const nextIndent = nextLine.length - nextLine.trimStart().length;
          if (nextIndent > baseIndent) {
            subLines.push(nextLine.slice(Math.min(nextIndent, baseIndent + 2)));
            i += 1;
          } else {
            break;
          }
        }

        const subBlocks = subLines.length > 0 ? parseBlocks(subLines, depth + 1, ctx) : undefined;
        items.push({
          children: parseInline(itemText, ctx, 0),
          ...(subBlocks && subBlocks.length > 0 ? { subBlocks } : {}),
        });
      }

      blocks.push({
        kind: 'list',
        ordered,
        start: startNum,
        items,
      });
      continue;
    }

    // 7. Paragraph
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length && !isBlockBoundaryStart(lines, i)) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({
      kind: 'paragraph',
      children: parseInline(paraLines.join('\n'), ctx, 0),
    });
  }

  return blocks;
}

export const safeMarkdownDocumentEngine: SafeMarkdownDocumentEngine = {
  sanitizeLinkUrl(rawUrl: string): string | null {
    return sanitizeLinkUrlInternal(rawUrl);
  },

  parseMarkdown(rawMarkdown: string): Result<SafeMarkdownDocument> {
    if (typeof rawMarkdown !== 'string') {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Markdown 入力は文字列である必要があります。',
          field: 'rawMarkdown',
        },
      };
    }

    if (rawMarkdown.length > SAFE_MARKDOWN_MAX_INPUT_CHARS) {
      return {
        ok: false,
        error: {
          code: 'SIZE_LIMIT_EXCEEDED',
          message: `Markdown 入力サイズが上限（${SAFE_MARKDOWN_MAX_INPUT_CHARS} 文字）を超過しています。`,
          field: 'rawMarkdown',
        },
      };
    }

    if (rawMarkdown.length === 0) {
      return {
        ok: true,
        value: {
          blocks: [],
          rawLength: 0,
          neutralizedUnsafeLinkCount: 0,
        },
      };
    }

    const normalized = rawMarkdown.replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');
    const ctx: ParseContext = { neutralizedUnsafeLinkCount: 0 };
    const blocks = parseBlocks(lines, 0, ctx);

    return {
      ok: true,
      value: {
        blocks,
        rawLength: rawMarkdown.length,
        neutralizedUnsafeLinkCount: ctx.neutralizedUnsafeLinkCount,
      },
    };
  },
};
