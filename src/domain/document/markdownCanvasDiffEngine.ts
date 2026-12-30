/**
 * 実装 D-10: MarkdownCanvasDiffEngine
 * 参照IF定義書: docs/interfaces/D10-markdown-canvas-diff-engine.md
 * 所属抽象層: pure-logic-boundary (domain-document)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import { unifiedIdAndBacklinkEngine } from '../identity/unifiedIdAndBacklinkEngine';
import type { ParsedEntityReference } from '../identity/unifiedIdAndBacklinkEngine.contract';
import type {
  CanvasDiffHunk,
  CanvasVisualDiffLine,
  CitationValidationReport,
  HunkDecision,
  MarkdownCanvasDiffEngine,
} from './markdownCanvasDiffEngine.contract';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

type EditOp =
  | { readonly type: 'equal'; readonly baseIndex: number; readonly proposedIndex: number }
  | { readonly type: 'delete'; readonly baseIndex: number; readonly line: string }
  | { readonly type: 'insert'; readonly proposedIndex: number; readonly line: string };

const BRACKET_TOKEN_PATTERN = /\[([^[\]\s]+)\]/g;

function normalizeEol(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function splitLines(normalized: string): readonly string[] {
  if (normalized === '') {
    return [];
  }
  return normalized.split('\n');
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface ValidatedHunkPlan {
  readonly baseLines: readonly string[];
  readonly sortedHunks: readonly CanvasDiffHunk[];
  readonly decisionMap: ReadonlyMap<string, 'accept' | 'reject'>;
}

function validateAndSortHunkPlan(
  baseMarkdown: string,
  hunks: readonly CanvasDiffHunk[],
  decisions: readonly HunkDecision[],
): Result<ValidatedHunkPlan> {
  const normalizedBase = normalizeEol(baseMarkdown);
  const baseLines = splitLines(normalizedBase);

  const hunkIdSet = new Set<string>();
  for (const hunk of hunks) {
    if (hunk.hunkId.trim().length === 0 || hunkIdSet.has(hunk.hunkId)) {
      return err('INVALID_INPUT', 'ハンク ID が空または重複しています。');
    }
    hunkIdSet.add(hunk.hunkId);

    if (
      !Number.isInteger(hunk.baseStartLine) ||
      !Number.isInteger(hunk.baseEndLine) ||
      hunk.baseStartLine < 0 ||
      hunk.baseStartLine > hunk.baseEndLine ||
      hunk.baseEndLine > baseLines.length
    ) {
      return err('INVALID_INPUT', `ハンク ${hunk.hunkId} の行範囲が原文行数の範囲外です。`);
    }
  }

  const sortedHunks = [...hunks].sort((left, right) => {
    if (left.baseStartLine !== right.baseStartLine) {
      return left.baseStartLine - right.baseStartLine;
    }
    return left.baseEndLine - right.baseEndLine;
  });

  for (let idx = 1; idx < sortedHunks.length; idx += 1) {
    const prev = sortedHunks[idx - 1];
    const curr = sortedHunks[idx];
    if (!prev || !curr) continue;
    const overlaps =
      prev.baseEndLine > curr.baseStartLine ||
      (prev.baseStartLine === curr.baseStartLine && prev.baseEndLine === curr.baseEndLine);
    if (overlaps) {
      return err(
        'INVALID_INPUT',
        `ハンク ${prev.hunkId} と ${curr.hunkId} の対象範囲が重複しています。`,
      );
    }
  }

  const decisionMap = new Map<string, 'accept' | 'reject'>();
  for (const decision of decisions) {
    if (!hunkIdSet.has(decision.hunkId)) {
      return err('INVALID_INPUT', `未知のハンク ID (${decision.hunkId}) が指定されました。`);
    }
    if (decisionMap.has(decision.hunkId)) {
      return err('INVALID_INPUT', `ハンク ID (${decision.hunkId}) への判定が重複しています。`);
    }
    if (decision.action !== 'accept' && decision.action !== 'reject') {
      return err('INVALID_INPUT', `ハンク ID (${decision.hunkId}) の判定種別が不正です。`);
    }
    decisionMap.set(decision.hunkId, decision.action);
  }

  return ok({ baseLines, sortedHunks, decisionMap });
}

function computeEditOps(
  baseLines: readonly string[],
  proposedLines: readonly string[],
): readonly EditOp[] {
  const baseLen = baseLines.length;
  const proposedLen = proposedLines.length;

  let prefixLen = 0;
  while (
    prefixLen < baseLen &&
    prefixLen < proposedLen &&
    baseLines[prefixLen] === proposedLines[prefixLen]
  ) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < baseLen - prefixLen &&
    suffixLen < proposedLen - prefixLen &&
    baseLines[baseLen - 1 - suffixLen] === proposedLines[proposedLen - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  const midBase = baseLines.slice(prefixLen, baseLen - suffixLen);
  const midProposed = proposedLines.slice(prefixLen, proposedLen - suffixLen);
  const rows = midBase.length;
  const cols = midProposed.length;

  const dp: Int32Array[] = Array.from({ length: rows + 1 }, () => new Int32Array(cols + 1));
  for (let i = rows - 1; i >= 0; i -= 1) {
    const rowCur = dp[i];
    const rowNext = dp[i + 1];
    if (!rowCur || !rowNext) continue;
    for (let j = cols - 1; j >= 0; j -= 1) {
      if (midBase[i] === midProposed[j]) {
        rowCur[j] = (rowNext[j + 1] ?? 0) + 1;
      } else {
        const down = rowNext[j] ?? 0;
        const right = rowCur[j + 1] ?? 0;
        rowCur[j] = Math.max(down, right);
      }
    }
  }

  const ops: EditOp[] = [];
  for (let k = 0; k < prefixLen; k += 1) {
    ops.push({ type: 'equal', baseIndex: k, proposedIndex: k });
  }

  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (midBase[i] === midProposed[j]) {
      ops.push({ type: 'equal', baseIndex: prefixLen + i, proposedIndex: prefixLen + j });
      i += 1;
      j += 1;
    } else {
      const down = dp[i + 1]?.[j] ?? 0;
      const right = dp[i]?.[j + 1] ?? 0;
      if (down >= right) {
        ops.push({ type: 'delete', baseIndex: prefixLen + i, line: midBase[i] ?? '' });
        i += 1;
      } else {
        ops.push({ type: 'insert', proposedIndex: prefixLen + j, line: midProposed[j] ?? '' });
        j += 1;
      }
    }
  }
  while (i < rows) {
    ops.push({ type: 'delete', baseIndex: prefixLen + i, line: midBase[i] ?? '' });
    i += 1;
  }
  while (j < cols) {
    ops.push({ type: 'insert', proposedIndex: prefixLen + j, line: midProposed[j] ?? '' });
    j += 1;
  }

  for (let k = 0; k < suffixLen; k += 1) {
    ops.push({
      type: 'equal',
      baseIndex: baseLen - suffixLen + k,
      proposedIndex: proposedLen - suffixLen + k,
    });
  }

  return ops;
}

export const markdownCanvasDiffEngine: MarkdownCanvasDiffEngine = {
  computeHunks(baseMarkdown, proposedMarkdown): Result<readonly CanvasDiffHunk[]> {
    const normalizedBase = normalizeEol(baseMarkdown);
    const normalizedProposed = normalizeEol(proposedMarkdown);
    if (normalizedBase === normalizedProposed) {
      return ok([]);
    }

    const baseLines = splitLines(normalizedBase);
    const proposedLines = splitLines(normalizedProposed);
    const ops = computeEditOps(baseLines, proposedLines);

    const hunks: CanvasDiffHunk[] = [];
    let currentBaseCursor = 0;
    let hunkStartLine: number | null = null;
    let hunkEndLine = 0;
    let removedLines: string[] = [];
    let addedLines: string[] = [];

    const flushHunk = (): void => {
      if (hunkStartLine === null) {
        return;
      }
      hunks.push({
        hunkId: `hunk-${hunks.length + 1}`,
        baseStartLine: hunkStartLine,
        baseEndLine: hunkEndLine,
        removedLines,
        addedLines,
      });
      hunkStartLine = null;
      removedLines = [];
      addedLines = [];
    };

    for (const op of ops) {
      if (op.type === 'equal') {
        flushHunk();
        currentBaseCursor = op.baseIndex + 1;
        continue;
      }
      if (hunkStartLine === null) {
        hunkStartLine = currentBaseCursor;
        hunkEndLine = currentBaseCursor;
      }
      if (op.type === 'delete') {
        removedLines.push(op.line);
        currentBaseCursor = op.baseIndex + 1;
        hunkEndLine = currentBaseCursor;
      } else {
        addedLines.push(op.line);
      }
    }
    flushHunk();

    return ok(hunks);
  },

  applyHunkDecisions(baseMarkdown, hunks, decisions): Result<string> {
    const planRes = validateAndSortHunkPlan(baseMarkdown, hunks, decisions);
    if (!planRes.ok) {
      return planRes;
    }

    const { baseLines, sortedHunks, decisionMap } = planRes.value;
    const outputLines: string[] = [];
    let cursor = 0;

    for (const hunk of sortedHunks) {
      outputLines.push(...baseLines.slice(cursor, hunk.baseStartLine));
      const action = decisionMap.get(hunk.hunkId) ?? 'reject';
      if (action === 'accept') {
        outputLines.push(...hunk.addedLines);
      } else {
        outputLines.push(...baseLines.slice(hunk.baseStartLine, hunk.baseEndLine));
      }
      cursor = hunk.baseEndLine;
    }
    outputLines.push(...baseLines.slice(cursor));

    return ok(outputLines.join('\n'));
  },

  buildVisualDiffLines(baseMarkdown, hunks, decisions): Result<readonly CanvasVisualDiffLine[]> {
    const planRes = validateAndSortHunkPlan(baseMarkdown, hunks, decisions);
    if (!planRes.ok) {
      return planRes;
    }

    const { baseLines, sortedHunks, decisionMap } = planRes.value;
    if (baseLines.length === 0 && sortedHunks.length === 0) {
      return ok([]);
    }

    const visualLines: CanvasVisualDiffLine[] = [];
    let cursor = 0;

    for (const hunk of sortedHunks) {
      for (let lineIdx = cursor; lineIdx < hunk.baseStartLine; lineIdx += 1) {
        visualLines.push({
          kind: 'context',
          lineText: baseLines[lineIdx] ?? '',
          baseLineNumber: lineIdx + 1,
        });
      }

      const decision = decisionMap.get(hunk.hunkId) ?? 'pending';
      for (let offset = 0; offset < hunk.removedLines.length; offset += 1) {
        visualLines.push({
          kind: 'removed',
          lineText: hunk.removedLines[offset] ?? '',
          baseLineNumber: hunk.baseStartLine + 1 + offset,
          hunkId: hunk.hunkId,
          decision,
        });
      }

      for (const addedLine of hunk.addedLines) {
        visualLines.push({
          kind: 'added',
          lineText: addedLine,
          hunkId: hunk.hunkId,
          decision,
        });
      }

      cursor = hunk.baseEndLine;
    }

    for (let lineIdx = cursor; lineIdx < baseLines.length; lineIdx += 1) {
      visualLines.push({
        kind: 'context',
        lineText: baseLines[lineIdx] ?? '',
        baseLineNumber: lineIdx + 1,
      });
    }

    return ok(visualLines);
  },

  validateCitations(markdown, knownEntityIds): Result<CitationValidationReport> {
    const citations: ParsedEntityReference[] = [];
    const unresolvedRawRefs: string[] = [];

    const matcher = new RegExp(BRACKET_TOKEN_PATTERN.source, 'g');
    let match = matcher.exec(markdown);
    while (match !== null) {
      const rawInner = match[1] ?? '';
      const parsed = unifiedIdAndBacklinkEngine.parseReference(rawInner);
      if (parsed.ok) {
        if (knownEntityIds.has(parsed.value.baseId)) {
          citations.push(parsed.value);
        } else {
          unresolvedRawRefs.push(rawInner);
        }
      }
      match = matcher.exec(markdown);
    }

    return ok({ citations, unresolvedRawRefs });
  },

  replaceCitationsForOutput(markdown, replacementMap): Result<string> {
    const keys = Object.keys(replacementMap)
      .filter((key) => key.length > 0)
      .sort((a, b) => b.length - a.length);

    if (keys.length === 0) {
      return ok(markdown);
    }

    const pattern = new RegExp(keys.map(escapeRegExp).join('|'), 'g');
    const replaced = markdown.replace(pattern, (matched) => replacementMap[matched] ?? matched);
    return ok(replaced);
  },
};
