/**
 * IF契約 D-36: SafeMarkdownDocumentEngine (Rev.1)
 * 参照IF定義書: docs/interfaces/D36-safe-markdown-document-engine.md
 * 所属抽象層: pure-logic-boundary (domain-document)
 */
import type { Result } from '../common/contracts';

export const SAFE_MARKDOWN_MAX_INPUT_CHARS = 200_000 as const;
export const SAFE_MARKDOWN_MAX_NESTING_DEPTH = 8 as const;

export type MarkdownInlineNode =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'strong'; readonly children: readonly MarkdownInlineNode[] }
  | { readonly kind: 'emphasis'; readonly children: readonly MarkdownInlineNode[] }
  | { readonly kind: 'strikethrough'; readonly children: readonly MarkdownInlineNode[] }
  | { readonly kind: 'inline-code'; readonly code: string }
  | {
      readonly kind: 'link';
      readonly href: string;
      readonly children: readonly MarkdownInlineNode[];
    }
  | { readonly kind: 'line-break' };

export type MarkdownTableAlignment = 'left' | 'center' | 'right' | null;

export interface MarkdownListItemNode {
  readonly children: readonly MarkdownInlineNode[];
  readonly subBlocks?: readonly MarkdownBlockNode[];
}

export type MarkdownBlockNode =
  | {
      readonly kind: 'heading';
      readonly level: 1 | 2 | 3 | 4 | 5 | 6;
      readonly children: readonly MarkdownInlineNode[];
    }
  | {
      readonly kind: 'paragraph';
      readonly children: readonly MarkdownInlineNode[];
    }
  | {
      readonly kind: 'code-block';
      readonly language: string | null;
      readonly code: string;
    }
  | {
      readonly kind: 'blockquote';
      readonly blocks: readonly MarkdownBlockNode[];
    }
  | {
      readonly kind: 'list';
      readonly ordered: boolean;
      readonly start: number;
      readonly items: readonly MarkdownListItemNode[];
    }
  | {
      readonly kind: 'table';
      readonly alignments: readonly MarkdownTableAlignment[];
      readonly headers: readonly (readonly MarkdownInlineNode[])[];
      readonly rows: readonly (readonly (readonly MarkdownInlineNode[])[])[];
    }
  | {
      readonly kind: 'thematic-break';
    };

export interface SafeMarkdownDocument {
  readonly blocks: readonly MarkdownBlockNode[];
  readonly rawLength: number;
  readonly neutralizedUnsafeLinkCount: number;
}

export interface SafeMarkdownDocumentEngine {
  parseMarkdown(rawMarkdown: string): Result<SafeMarkdownDocument>;
  sanitizeLinkUrl(rawUrl: string): string | null;
}
