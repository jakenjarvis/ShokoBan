/**
 * IF契約 D-10: MarkdownCanvasDiffEngine
 * 参照IF定義書: docs/interfaces/D10-markdown-canvas-diff-engine.md
 * 所属抽象層: pure-logic-boundary (domain-document)
 */
import type { Result } from '../common/contracts';
import type { ParsedEntityReference } from '../identity/unifiedIdAndBacklinkEngine.contract';

export interface CanvasDiffHunk {
  readonly hunkId: string;
  readonly baseStartLine: number;
  readonly baseEndLine: number;
  readonly removedLines: readonly string[];
  readonly addedLines: readonly string[];
}

export interface HunkDecision {
  readonly hunkId: string;
  readonly action: 'accept' | 'reject';
}

export interface CitationValidationReport {
  readonly citations: readonly ParsedEntityReference[];
  readonly unresolvedRawRefs: readonly string[];
}

export type CanvasVisualDiffLine =
  | {
      readonly kind: 'context';
      readonly lineText: string;
      readonly baseLineNumber: number;
    }
  | {
      readonly kind: 'removed';
      readonly lineText: string;
      readonly baseLineNumber: number;
      readonly hunkId: string;
      readonly decision: 'accept' | 'reject' | 'pending';
    }
  | {
      readonly kind: 'added';
      readonly lineText: string;
      readonly hunkId: string;
      readonly decision: 'accept' | 'reject' | 'pending';
    };

export interface MarkdownCanvasDiffEngine {
  computeHunks(baseMarkdown: string, proposedMarkdown: string): Result<readonly CanvasDiffHunk[]>;
  applyHunkDecisions(
    baseMarkdown: string,
    hunks: readonly CanvasDiffHunk[],
    decisions: readonly HunkDecision[],
  ): Result<string>;
  buildVisualDiffLines(
    baseMarkdown: string,
    hunks: readonly CanvasDiffHunk[],
    decisions: readonly HunkDecision[],
  ): Result<readonly CanvasVisualDiffLine[]>;
  validateCitations(
    markdown: string,
    knownEntityIds: ReadonlySet<string>,
  ): Result<CitationValidationReport>;
  replaceCitationsForOutput(
    markdown: string,
    replacementMap: Readonly<Record<string, string>>,
  ): Result<string>;
}
