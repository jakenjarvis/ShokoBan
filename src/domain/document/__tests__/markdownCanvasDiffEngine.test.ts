/**
 * Phase 4 (Red) テスト: D-10 MarkdownCanvasDiffEngine
 * SSOT: docs/interfaces/D10-markdown-canvas-diff-engine.md
 * テスト設計: docs/test-designs/batch2-identity-evidence-docs-chat.md (D10-C01..C03, D10-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import { markdownCanvasDiffEngine } from '../markdownCanvasDiffEngine';
import type { CanvasDiffHunk } from '../markdownCanvasDiffEngine.contract';

describe('D-10: MarkdownCanvasDiffEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D10-C01: computeHunks と applyHunkDecisions は全 accept で proposed、全 reject で base、部分承認で該当箇所のみ反映する', () => {
      // Arrange
      const base = [
        '# 請求の趣旨',
        '第1項 原文',
        '共通行A',
        '第2項 原文',
        '共通行B',
        '第3項 原文',
      ].join('\n');
      const proposed = [
        '# 請求の趣旨',
        '第1項 AI提案',
        '共通行A',
        '第2項 AI提案',
        '共通行B',
        '第3項 AI提案',
      ].join('\n');

      // Act
      const hunksRes = markdownCanvasDiffEngine.computeHunks(base, proposed);
      expect(hunksRes.ok).toBe(true);
      if (!hunksRes.ok) return;

      const hunks = hunksRes.value;
      expect(hunks).toHaveLength(3);

      const allAccept = markdownCanvasDiffEngine.applyHunkDecisions(
        base,
        hunks,
        hunks.map((hunk: CanvasDiffHunk) => ({ hunkId: hunk.hunkId, action: 'accept' as const })),
      );
      const allReject = markdownCanvasDiffEngine.applyHunkDecisions(
        base,
        hunks,
        hunks.map((hunk: CanvasDiffHunk) => ({ hunkId: hunk.hunkId, action: 'reject' as const })),
      );
      const partial = markdownCanvasDiffEngine.applyHunkDecisions(base, hunks, [
        { hunkId: hunks[0].hunkId, action: 'accept' },
        { hunkId: hunks[1].hunkId, action: 'reject' },
        { hunkId: hunks[2].hunkId, action: 'reject' },
      ]);

      // Assert
      expect(allAccept.ok).toBe(true);
      expect(allReject.ok).toBe(true);
      expect(partial.ok).toBe(true);
      if (allAccept.ok && allReject.ok && partial.ok) {
        expect(allAccept.value).toBe(proposed);
        expect(allReject.value).toBe(base);
        expect(partial.value).toContain('第1項 AI提案');
        expect(partial.value).toContain('第2項 原文');
        expect(partial.value).toContain('第3項 原文');
      }
    });

    it('[Confirmation] D10-C02: validateCitations は解決済IDと未解決IDを正確に分離する', () => {
      // Arrange
      const markdown = '契約書 [E-001#p2] および民法 [LAW-001#art415-p1] を根拠とする。';
      const knownIds = new Set(['E-001', 'LAW-001']);

      // Act
      const result = markdownCanvasDiffEngine.validateCitations(markdown, knownIds);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.citations).toHaveLength(2);
        expect(result.value.unresolvedRawRefs).toEqual([]);
      }
    });

    it('[Confirmation] D10-C03: replaceCitationsForOutput は単一パスで置換し二重置換を起こさない', () => {
      // Arrange
      const markdown = '証拠 [E-001] と既存の 甲第1号証 の記述。';
      const replacementMap = {
        'E-001': '甲第1号証',
        甲第1号証: '誤再置換',
      };

      // Act
      const result = markdownCanvasDiffEngine.replaceCitationsForOutput(markdown, replacementMap);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toBe('証拠 [甲第1号証] と既存の 誤再置換 の記述。');
      }
    });
  });

  describe('[Falsification] 破壊的テスト・重複ハンク・改行混在・未解決参照', () => {
    it('[Falsification #2/#7] D10-F01: 重複範囲ハンク・原文行数超過ハンク・未知 hunkId は INVALID_INPUT を返す', () => {
      // Arrange
      const base = 'line0\nline1';
      const overlapping: readonly CanvasDiffHunk[] = [
        {
          hunkId: 'h1',
          baseStartLine: 0,
          baseEndLine: 2,
          removedLines: ['line0', 'line1'],
          addedLines: ['a'],
        },
        {
          hunkId: 'h2',
          baseStartLine: 1,
          baseEndLine: 2,
          removedLines: ['line1'],
          addedLines: ['b'],
        },
      ];
      const outOfBounds: readonly CanvasDiffHunk[] = [
        { hunkId: 'h1', baseStartLine: 0, baseEndLine: 10, removedLines: [], addedLines: ['x'] },
      ];
      const validHunk: readonly CanvasDiffHunk[] = [
        {
          hunkId: 'h1',
          baseStartLine: 0,
          baseEndLine: 1,
          removedLines: ['line0'],
          addedLines: ['new0'],
        },
      ];

      // Act
      const overlapRes = markdownCanvasDiffEngine.applyHunkDecisions(base, overlapping, [
        { hunkId: 'h1', action: 'accept' },
        { hunkId: 'h2', action: 'accept' },
      ]);
      const oobRes = markdownCanvasDiffEngine.applyHunkDecisions(base, outOfBounds, [
        { hunkId: 'h1', action: 'accept' },
      ]);
      const unknownDecision = markdownCanvasDiffEngine.applyHunkDecisions(base, validHunk, [
        { hunkId: 'h_unknown', action: 'accept' },
      ]);

      // Assert
      for (const failure of [overlapRes, oobRes, unknownDecision]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #3] D10-F02: CRLF/LF混在・空Markdown同士・日本語絵文字でも例外なく決定論的Diffを生成する', () => {
      // Act
      const emptyDiff = markdownCanvasDiffEngine.computeHunks('', '');
      const mixedEol = markdownCanvasDiffEngine.computeHunks('行1\r\n行2⚖️', '行1\n行2⚖️\n行3📄');

      // Assert
      expect(emptyDiff.ok).toBe(true);
      expect(mixedEol.ok).toBe(true);
      if (emptyDiff.ok && mixedEol.ok) {
        expect(emptyDiff.value).toEqual([]);
        expect(mixedEol.value.length).toBeGreaterThanOrEqual(1);
      }
    });

    it('[Falsification #1] D10-F03: 存在しない ID [E-999] は validateCitations で unresolvedRawRefs に必ず列挙される', () => {
      // Arrange
      const markdown = '存在しない証拠 [E-999] と有効証拠 [E-001] の混在。';

      // Act
      const result = markdownCanvasDiffEngine.validateCitations(markdown, new Set(['E-001']));

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.unresolvedRawRefs).toContain('E-999');
        expect(result.value.citations).toHaveLength(1);
      }
    });

    it('[Confirmation] Wave5 D10-C04: buildVisualDiffLines は context/removed/added 判別共用体を削除先行・追加後続・未決定 pending で欠落なく投影する', () => {
      // Arrange
      const base = ['見出し', '旧行A', '共通行', '旧行B'].join('\n');
      const hunks: readonly CanvasDiffHunk[] = [
        {
          hunkId: 'h1',
          baseStartLine: 1,
          baseEndLine: 2,
          removedLines: ['旧行A'],
          addedLines: ['新行A1', '新行A2'],
        },
        {
          hunkId: 'h2',
          baseStartLine: 3,
          baseEndLine: 4,
          removedLines: ['旧行B'],
          addedLines: [],
        },
      ];

      // Act
      const result = markdownCanvasDiffEngine.buildVisualDiffLines(base, hunks, [
        { hunkId: 'h1', action: 'accept' },
      ]);

      // Assert
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toEqual([
        { kind: 'context', lineText: '見出し', baseLineNumber: 1 },
        { kind: 'removed', lineText: '旧行A', baseLineNumber: 2, hunkId: 'h1', decision: 'accept' },
        { kind: 'added', lineText: '新行A1', hunkId: 'h1', decision: 'accept' },
        { kind: 'added', lineText: '新行A2', hunkId: 'h1', decision: 'accept' },
        { kind: 'context', lineText: '共通行', baseLineNumber: 3 },
        {
          kind: 'removed',
          lineText: '旧行B',
          baseLineNumber: 4,
          hunkId: 'h2',
          decision: 'pending',
        },
      ]);
    });

    it('[Confirmation] Wave5 D10-C05: buildVisualDiffLines は未ソート非重複ハンクを昇順整列して投影し、空原文＋空ハンクで ok([]) を返す', () => {
      // Arrange
      const base = 'L1\nL2\nL3';
      const unsortedHunks: readonly CanvasDiffHunk[] = [
        {
          hunkId: 'h2',
          baseStartLine: 2,
          baseEndLine: 3,
          removedLines: ['L3'],
          addedLines: ['L3-new'],
        },
        {
          hunkId: 'h1',
          baseStartLine: 0,
          baseEndLine: 1,
          removedLines: ['L1'],
          addedLines: ['L1-new'],
        },
      ];

      // Act
      const sortedRes = markdownCanvasDiffEngine.buildVisualDiffLines(base, unsortedHunks, [
        { hunkId: 'h2', action: 'reject' },
      ]);
      const emptyRes = markdownCanvasDiffEngine.buildVisualDiffLines('', [], []);

      // Assert
      expect(sortedRes.ok && emptyRes.ok).toBe(true);
      if (sortedRes.ok && emptyRes.ok) {
        expect(sortedRes.value.map((l) => `${l.kind}:${l.lineText}`)).toEqual([
          'removed:L1',
          'added:L1-new',
          'context:L2',
          'removed:L3',
          'added:L3-new',
        ]);
        expect(emptyRes.value).toEqual([]);
      }
    });

    it.each([
      [
        '負数 baseStartLine',
        [{ hunkId: 'h1', baseStartLine: -1, baseEndLine: 1, removedLines: [], addedLines: ['a'] }],
      ],
      [
        '逆転範囲 baseEndLine < baseStartLine',
        [{ hunkId: 'h1', baseStartLine: 2, baseEndLine: 1, removedLines: [], addedLines: ['a'] }],
      ],
      [
        '原文行数超過',
        [{ hunkId: 'h1', baseStartLine: 0, baseEndLine: 9, removedLines: [], addedLines: ['a'] }],
      ],
      [
        '重複範囲',
        [
          {
            hunkId: 'h1',
            baseStartLine: 0,
            baseEndLine: 2,
            removedLines: ['a', 'b'],
            addedLines: [],
          },
          { hunkId: 'h2', baseStartLine: 1, baseEndLine: 2, removedLines: ['b'], addedLines: [] },
        ],
      ],
      [
        'hunks 内重複 hunkId',
        [
          {
            hunkId: 'dup',
            baseStartLine: 0,
            baseEndLine: 1,
            removedLines: ['a'],
            addedLines: ['x'],
          },
          {
            hunkId: 'dup',
            baseStartLine: 1,
            baseEndLine: 2,
            removedLines: ['b'],
            addedLines: ['y'],
          },
        ],
      ],
    ] as const)(
      '[Falsification #2/#4] Wave5 D10-F04: buildVisualDiffLines は不正ハンク (%s) を INVALID_INPUT で拒否する',
      (_label, badHunks) => {
        // Act
        const result = markdownCanvasDiffEngine.buildVisualDiffLines('a\nb', badHunks, []);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #4] Wave5 D10-F05: buildVisualDiffLines および applyHunkDecisions は decisions 内重複 hunkId と未知 hunkId を INVALID_INPUT で拒否する', () => {
      // Arrange
      const hunks: readonly CanvasDiffHunk[] = [
        {
          hunkId: 'h1',
          baseStartLine: 0,
          baseEndLine: 1,
          removedLines: ['old'],
          addedLines: ['new'],
        },
      ];
      const dupDecisions = [
        { hunkId: 'h1', action: 'accept' as const },
        { hunkId: 'h1', action: 'reject' as const },
      ];
      const unknownDecisions = [{ hunkId: 'h_missing', action: 'accept' as const }];

      // Act
      const vDup = markdownCanvasDiffEngine.buildVisualDiffLines('old', hunks, dupDecisions);
      const aDup = markdownCanvasDiffEngine.applyHunkDecisions('old', hunks, dupDecisions);
      const vUnk = markdownCanvasDiffEngine.buildVisualDiffLines('old', hunks, unknownDecisions);

      // Assert
      for (const failure of [vDup, aDup, vUnk]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });
  });
});
