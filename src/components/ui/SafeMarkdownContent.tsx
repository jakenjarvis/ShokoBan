/**
 * SafeMarkdownContent: D-36 純粋 AST パーサーに基づく安全な Markdown 表示コンポーネント。
 * - 生 HTML 文字列挿入を行わず React 要素へ直接射影する
 * - 生 HTML タグはテキストとして自動エスケープ表示
 * - 危険 URL（javascript: / data: / vbscript: 等）はパーサー側で無害化済み
 * - 許可リンクは target="_blank" rel="noopener noreferrer" を強制付与
 */
import React, { useMemo } from 'react';
import { safeMarkdownDocumentEngine } from '../../domain/document/safeMarkdownDocumentEngine';
import type {
  MarkdownBlockNode,
  MarkdownInlineNode,
  MarkdownTableAlignment,
} from '../../domain/document/safeMarkdownDocumentEngine.contract';

export interface SafeMarkdownContentProps {
  readonly markdown: string;
  readonly className?: string;
}

function inlineNodesFingerprint(nodes: readonly MarkdownInlineNode[]): string {
  return nodes
    .map((n) => {
      switch (n.kind) {
        case 'text':
          return n.text;
        case 'inline-code':
          return n.code;
        case 'link':
          return `${n.href}:${inlineNodesFingerprint(n.children)}`;
        case 'line-break':
          return '\n';
        default:
          return inlineNodesFingerprint(n.children);
      }
    })
    .join('|')
    .slice(0, 48);
}

function buildUniqueKeys<T>(
  items: readonly T[],
  prefix: string,
  fingerprintOf: (item: T) => string,
): readonly string[] {
  const counts = new Map<string, number>();
  return items.map((item) => {
    const base = `${prefix}-${fingerprintOf(item)}`;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return `${base}#${seen}`;
  });
}

function renderInlineNodes(
  nodes: readonly MarkdownInlineNode[],
  keyPrefix: string,
): React.ReactNode {
  const keys = buildUniqueKeys(nodes, `${keyPrefix}-in`, (node) =>
    node.kind === 'text'
      ? `t:${node.text.slice(0, 24)}`
      : node.kind === 'inline-code'
        ? `c:${node.code.slice(0, 24)}`
        : node.kind,
  );
  return nodes.map((node, index) => {
    const key = keys[index] ?? `${keyPrefix}-in`;
    switch (node.kind) {
      case 'text':
        return <React.Fragment key={key}>{node.text}</React.Fragment>;
      case 'strong':
        return (
          <strong key={key} className="font-semibold text-slate-900 dark:text-slate-100">
            {renderInlineNodes(node.children, key)}
          </strong>
        );
      case 'emphasis':
        return (
          <em key={key} className="italic">
            {renderInlineNodes(node.children, key)}
          </em>
        );
      case 'strikethrough':
        return (
          <del key={key} className="line-through opacity-80">
            {renderInlineNodes(node.children, key)}
          </del>
        );
      case 'inline-code':
        return (
          <code
            key={key}
            className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[0.92em] text-slate-900 dark:text-sky-200 break-words"
          >
            {node.code}
          </code>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-sky-500/70 text-brand dark:text-sky-300 hover:text-sky-700 dark:hover:text-sky-200 break-all"
          >
            {renderInlineNodes(node.children, key)}
          </a>
        );
      case 'line-break':
        return <br key={key} />;
      default:
        return null;
    }
  });
}

function tableAlignmentClass(align: MarkdownTableAlignment | undefined): string {
  if (align === 'center') return 'text-center';
  if (align === 'right') return 'text-right';
  return 'text-left';
}

function renderBlockNodes(
  blocks: readonly MarkdownBlockNode[],
  keyPrefix: string,
): React.ReactNode {
  const keys = buildUniqueKeys(blocks, `${keyPrefix}-blk`, (block) => block.kind);
  return blocks.map((block, index) => {
    const key = keys[index] ?? `${keyPrefix}-blk`;
    switch (block.kind) {
      case 'heading': {
        const content = renderInlineNodes(block.children, key);
        if (block.level === 1) {
          return (
            <h1
              key={key}
              className="text-sm font-bold text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 pb-1 mt-2 first:mt-0"
            >
              {content}
            </h1>
          );
        }
        if (block.level === 2) {
          return (
            <h2
              key={key}
              className="text-[13px] font-bold text-slate-900 dark:text-slate-100 mt-2 first:mt-0"
            >
              {content}
            </h2>
          );
        }
        if (block.level === 3) {
          return (
            <h3
              key={key}
              className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1.5 first:mt-0"
            >
              {content}
            </h3>
          );
        }
        return (
          <h4
            key={key}
            className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-1 first:mt-0"
          >
            {content}
          </h4>
        );
      }
      case 'paragraph':
        return (
          <p key={key} className="leading-relaxed break-words">
            {renderInlineNodes(block.children, key)}
          </p>
        );
      case 'code-block':
        return (
          <div
            key={key}
            className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100 overflow-x-auto"
          >
            {block.language && (
              <div className="px-2.5 py-1 text-[10px] font-mono text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                {block.language}
              </div>
            )}
            <pre className="p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre overflow-x-auto">
              <code>{block.code}</code>
            </pre>
          </div>
        );
      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="pl-3 py-1 border-l-2 border-slate-300 dark:border-slate-600 bg-slate-100/60 dark:bg-slate-900/60 rounded-r text-slate-700 dark:text-slate-300 space-y-1"
          >
            {renderBlockNodes(block.blocks, key)}
          </blockquote>
        );
      case 'list': {
        const ListTag = block.ordered ? 'ol' : 'ul';
        const itemKeys = buildUniqueKeys(block.items, `${key}-li`, (item) =>
          inlineNodesFingerprint(item.children),
        );
        return (
          <ListTag
            key={key}
            start={block.ordered ? block.start : undefined}
            className={`pl-5 space-y-1 ${block.ordered ? 'list-decimal' : 'list-disc'}`}
          >
            {block.items.map((item, itemIdx) => {
              const itemKey = itemKeys[itemIdx] ?? `${key}-li`;
              return (
                <li key={itemKey} className="leading-relaxed break-words">
                  <div>{renderInlineNodes(item.children, itemKey)}</div>
                  {item.subBlocks && item.subBlocks.length > 0 && (
                    <div className="mt-1 space-y-1">
                      {renderBlockNodes(item.subBlocks, itemKey)}
                    </div>
                  )}
                </li>
              );
            })}
          </ListTag>
        );
      }
      case 'table': {
        const headerKeys = buildUniqueKeys(block.headers, `${key}-th`, inlineNodesFingerprint);
        const rowKeys = buildUniqueKeys(block.rows, `${key}-tr`, (row) =>
          row.map(inlineNodesFingerprint).join('|'),
        );
        return (
          <div
            key={key}
            className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700"
          >
            <table className="min-w-full border-collapse text-[11px]">
              <thead className="bg-slate-100 dark:bg-slate-800/80">
                <tr>
                  {block.headers.map((cell, cellIdx) => {
                    const cellKey = headerKeys[cellIdx] ?? `${key}-th`;
                    return (
                      <th
                        key={cellKey}
                        className={`px-2 py-1.5 font-semibold border-b border-slate-200 dark:border-slate-700 ${tableAlignmentClass(block.alignments[cellIdx])}`}
                      >
                        {renderInlineNodes(cell, cellKey)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {block.rows.map((row, rowIdx) => {
                  const rowKey = rowKeys[rowIdx] ?? `${key}-tr`;
                  const cellKeys = buildUniqueKeys(row, `${rowKey}-td`, inlineNodesFingerprint);
                  return (
                    <tr key={rowKey}>
                      {row.map((cell, cellIdx) => {
                        const cellKey = cellKeys[cellIdx] ?? `${rowKey}-td`;
                        return (
                          <td
                            key={cellKey}
                            className={`px-2 py-1.5 align-top ${tableAlignmentClass(block.alignments[cellIdx])}`}
                          >
                            {renderInlineNodes(cell, cellKey)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      }
      case 'thematic-break':
        return <hr key={key} className="my-2 border-slate-200 dark:border-slate-700" />;
      default:
        return null;
    }
  });
}

export const SafeMarkdownContent: React.FC<SafeMarkdownContentProps> = ({
  markdown,
  className = '',
}) => {
  const parsed = useMemo(() => safeMarkdownDocumentEngine.parseMarkdown(markdown), [markdown]);

  if (!parsed.ok) {
    return (
      <div className={`whitespace-pre-wrap leading-relaxed break-words ${className}`}>
        {markdown}
      </div>
    );
  }

  return (
    <div className={`space-y-2 text-slate-900 dark:text-slate-100 ${className}`}>
      {renderBlockNodes(parsed.value.blocks, 'md')}
      {parsed.value.neutralizedUnsafeLinkCount > 0 && (
        <div className="text-[10px] font-mono text-amber-800 dark:text-amber-300">
          安全のため危険スキームを含むリンク {parsed.value.neutralizedUnsafeLinkCount}{' '}
          件をテキスト化しました。
        </div>
      )}
    </div>
  );
};
