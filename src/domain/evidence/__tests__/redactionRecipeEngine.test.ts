/**
 * Phase 4 (Red) テスト: D-08 RedactionRecipeEngine
 * SSOT: docs/interfaces/D08-redaction-recipe-engine.md
 * テスト設計: docs/test-designs/batch2-identity-evidence-docs-chat.md (D08-C01..C03, D08-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import { redactionRecipeEngine } from '../redactionRecipeEngine';
import type { NonDestructiveRecipe, RedactionBox } from '../redactionRecipeEngine.contract';

function makeRedaction(overrides: Partial<RedactionBox> = {}): RedactionBox {
  return {
    id: 'red_1',
    pageNumber: 2,
    x: 0.1,
    y: 0.2,
    width: 0.3,
    height: 0.1,
    reason: '第三者口座番号の保護',
    ...overrides,
  };
}

function makeRecipe(overrides: Partial<NonDestructiveRecipe> = {}): NonDestructiveRecipe {
  return {
    redactions: [makeRedaction()],
    highlights: [
      { id: 'hl_1', pageNumber: 1, x: 0.1, y: 0.1, width: 0.4, height: 0.1, label: '争点条項' },
    ],
    stripExifOnExport: true,
    layoutMode: 'a4-sequential-recommended',
    ...overrides,
  };
}

describe('D-08: RedactionRecipeEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D08-C01: validateRecipe は座標 [0,1] 内・理由非空の黒塗り＋赤枠レシピを受け入れる', () => {
      // Arrange
      const recipe = makeRecipe();

      // Act
      const result = redactionRecipeEngine.validateRecipe(recipe, 3);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.redactions).toHaveLength(1);
        expect(result.value.highlights).toHaveLength(1);
      }
    });

    it('[Confirmation] D08-C02: planPageProcessingModes は黒塗りありページのみラスタライズ焼き込みを強制し、非黒塗りページへ透明OCR層を割り当てる', () => {
      // Arrange
      const recipe = makeRecipe({
        redactions: [makeRedaction({ pageNumber: 2 })],
      });

      // Act
      const result = redactionRecipeEngine.planPageProcessingModes(recipe, 3);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(3);
        expect(result.value[0]?.mode).toBe('preserve-with-transparent-ocr-layer');
        expect(result.value[0]?.redactionCount).toBe(0);
        expect(result.value[1]?.mode).toBe('rasterize-burn-in-no-text-layer');
        expect(result.value[1]?.redactionCount).toBe(1);
        expect(result.value[2]?.mode).toBe('preserve-with-transparent-ocr-layer');
        expect(result.value[2]?.redactionCount).toBe(0);
      }
    });

    it('[Confirmation] D08-C03: summarizeForEvidenceDescription は加工理由サマリと combined-reference-with-warning の推奨警告文を生成する', () => {
      // Arrange
      const recipe = makeRecipe({
        layoutMode: 'combined-reference-with-warning',
        stripExifOnExport: true,
      });

      // Act
      const result = redactionRecipeEngine.summarizeForEvidenceDescription(recipe);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.summaryText).toContain('第三者口座番号の保護');
        expect(result.value.summaryText).toContain('EXIF');
        expect(result.value.warnings.length).toBeGreaterThanOrEqual(1);
      }
    });

    it('[Confirmation] D08-C04: validateRecipe は非空 basisLawIds を許可し summarizeForEvidenceDescription は必須 redactionDetails（0件時は []）を返す', () => {
      // Arrange
      const recipeWithLaws = makeRecipe({
        redactions: [
          makeRedaction({
            id: 'red_1',
            pageNumber: 2,
            reason: '第三者口座番号保護',
            basisLawIds: ['個人情報保護法23条', '民訴法92条'],
          }),
          makeRedaction({
            id: 'red_2',
            pageNumber: 3,
            reason: '住所秘匿',
            basisLawIds: ['民訴法133条'],
          }),
        ],
      });
      const emptyRedactionsRecipe = makeRecipe({ redactions: [] });

      // Act
      const validated = redactionRecipeEngine.validateRecipe(recipeWithLaws, 3);
      const summarized = redactionRecipeEngine.summarizeForEvidenceDescription(recipeWithLaws);
      const emptySummarized =
        redactionRecipeEngine.summarizeForEvidenceDescription(emptyRedactionsRecipe);

      // Assert
      expect(validated.ok).toBe(true);
      expect(summarized.ok).toBe(true);
      if (summarized.ok) {
        expect(summarized.value.redactionDetails).toEqual([
          {
            pageNumber: 2,
            reason: '第三者口座番号保護',
            basisLawIds: ['個人情報保護法23条', '民訴法92条'],
          },
          {
            pageNumber: 3,
            reason: '住所秘匿',
            basisLawIds: ['民訴法133条'],
          },
        ]);
      }
      expect(emptySummarized.ok).toBe(true);
      if (emptySummarized.ok) {
        expect(emptySummarized.value.redactionDetails).toEqual([]);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・座標範囲外・ページ範囲外・理由欠落', () => {
    const invalidRectCases: ReadonlyArray<readonly [string, Partial<RedactionBox>]> = [
      ['x < 0', { x: -0.01 }],
      ['y < 0', { y: -0.01 }],
      ['width <= 0', { width: 0 }],
      ['height <= 0', { height: -0.1 }],
      ['x + width > 1', { x: 0.7, width: 0.35 }],
      ['y + height > 1', { y: 0.8, height: 0.25 }],
      ['NaN 座標', { x: Number.NaN }],
      ['Infinity 座標', { width: Number.POSITIVE_INFINITY }],
    ];

    it.each(invalidRectCases)(
      '[Falsification #2] D08-F01: 不正矩形座標 (%s) は validateRecipe で INVALID_INPUT を返す',
      (_label, rectOverrides) => {
        // Arrange
        const recipe = makeRecipe({
          redactions: [makeRedaction(rectOverrides)],
        });

        // Act
        const result = redactionRecipeEngine.validateRecipe(recipe, 3);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it.each([
      ['pageNumber = 0', 0, 3],
      ['pageNumber > totalPages', 4, 3],
      ['totalPages = 0', 1, 0],
      ['totalPages < 0', 1, -1],
    ])(
      '[Falsification #1/#2] D08-F02: 不正ページ指定 (%s) は INVALID_INPUT を返す',
      (_label, pageNumber, totalPages) => {
        // Arrange
        const recipe = makeRecipe({
          redactions: [makeRedaction({ pageNumber })],
          highlights: [],
        });

        // Act
        const result = redactionRecipeEngine.validateRecipe(recipe, totalPages);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it.each(['', '   '])(
      '[Falsification #1] D08-F03: 黒塗り理由が空白 (%j) の場合 INVALID_INPUT で拒否する',
      (emptyReason) => {
        // Arrange
        const recipe = makeRecipe({
          redactions: [makeRedaction({ reason: emptyReason })],
        });

        // Act
        const result = redactionRecipeEngine.validateRecipe(recipe, 3);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it.each([
      ['空文字要素', ['']],
      ['空白のみ要素', ['個人情報保護法23条', '   ']],
    ])(
      '[Falsification #1/#3] D08-F04: basisLawIds に不正要素 (%s) が含まれる場合は validateRecipe・summarizeForEvidenceDescription ともに INVALID_INPUT で拒否する',
      (_label, badLawIds) => {
        // Arrange
        const recipe = makeRecipe({
          redactions: [makeRedaction({ basisLawIds: badLawIds })],
        });

        // Act
        const validated = redactionRecipeEngine.validateRecipe(recipe, 3);
        const summarized = redactionRecipeEngine.summarizeForEvidenceDescription(recipe);

        // Assert
        for (const failure of [validated, summarized]) {
          expect(failure.ok).toBe(false);
          if (!failure.ok) {
            expect(failure.error.code).toBe('INVALID_INPUT');
          }
        }
      },
    );
  });

  describe('[v1.6] 矢印・テキスト注釈オーバーレイ検証＆ページ処理計画（REQ-126）', () => {
    it('[Confirmation] D08-C05: 正規化座標内の arrows と annotations を受理し planPageProcessingModes に件数を反映する', () => {
      // Arrange
      const recipe = makeRecipe({
        redactions: [
          makeRedaction({
            pageNumber: 2,
            basisLawIds: ['LAW-001'],
          }),
        ],
        arrows: [
          {
            id: 'arr_1',
            pageNumber: 1,
            x1: 0.1,
            y1: 0.2,
            x2: 0.6,
            y2: 0.7,
            colorHex: '#DC2626',
            label: '注目箇所',
          },
        ],
        annotations: [
          {
            id: 'ann_1',
            pageNumber: 1,
            x: 0.2,
            y: 0.8,
            text: 'あ'.repeat(200),
            colorHex: '#1D4ED8',
          },
        ],
      });

      // Act
      const validated = redactionRecipeEngine.validateRecipe(recipe, 3);
      const planned = redactionRecipeEngine.planPageProcessingModes(recipe, 3);
      const summarized = redactionRecipeEngine.summarizeForEvidenceDescription(recipe);

      // Assert
      expect(validated.ok).toBe(true);
      expect(planned.ok).toBe(true);
      if (planned.ok) {
        expect(planned.value[0]?.arrowCount).toBe(1);
        expect(planned.value[0]?.annotationCount).toBe(1);
        expect(planned.value[1]?.mode).toBe('rasterize-burn-in-no-text-layer');
        expect(planned.value[1]?.arrowCount).toBe(0);
      }
      expect(summarized.ok).toBe(true);
      if (summarized.ok) {
        expect(summarized.value.redactionDetails[0]?.basisLawIds).toEqual(['LAW-001']);
        expect(summarized.value.summaryText).toContain('矢印');
        expect(summarized.value.summaryText).toContain('注釈');
      }
    });

    it.each([
      [
        'ゼロ長矢印',
        {
          arrows: [{ id: 'arr_zero', pageNumber: 1, x1: 0.3, y1: 0.3, x2: 0.3, y2: 0.3 }],
        },
      ],
      [
        '矢印座標 < 0',
        {
          arrows: [{ id: 'arr_neg', pageNumber: 1, x1: -0.1, y1: 0.2, x2: 0.5, y2: 0.5 }],
        },
      ],
      [
        '矢印座標 > 1',
        {
          arrows: [{ id: 'arr_over', pageNumber: 1, x1: 0.1, y1: 0.2, x2: 1.05, y2: 0.5 }],
        },
      ],
      [
        '矢印座標 NaN',
        {
          arrows: [{ id: 'arr_nan', pageNumber: 1, x1: Number.NaN, y1: 0.2, x2: 0.5, y2: 0.5 }],
        },
      ],
      [
        '矢印不正色コード (#fff)',
        {
          arrows: [
            { id: 'arr_col', pageNumber: 1, x1: 0.1, y1: 0.2, x2: 0.5, y2: 0.5, colorHex: '#fff' },
          ],
        },
      ],
      [
        '矢印不正色コード (red)',
        {
          arrows: [
            { id: 'arr_col2', pageNumber: 1, x1: 0.1, y1: 0.2, x2: 0.5, y2: 0.5, colorHex: 'red' },
          ],
        },
      ],
      [
        '注釈空文字',
        {
          annotations: [{ id: 'ann_empty', pageNumber: 1, x: 0.2, y: 0.3, text: '   ' }],
        },
      ],
      [
        '注釈201文字超過',
        {
          annotations: [{ id: 'ann_long', pageNumber: 1, x: 0.2, y: 0.3, text: 'あ'.repeat(201) }],
        },
      ],
      [
        '注釈不正色コード (#GGGGGG)',
        {
          annotations: [
            { id: 'ann_col', pageNumber: 1, x: 0.2, y: 0.3, text: 'メモ', colorHex: '#GGGGGG' },
          ],
        },
      ],
      [
        '注釈ページ範囲外',
        {
          annotations: [{ id: 'ann_pg', pageNumber: 4, x: 0.2, y: 0.3, text: 'メモ' }],
        },
      ],
    ])(
      '[Falsification #1/#2/#3] D08-F05: 不正な矢印・注釈 (%s) は INVALID_INPUT で拒否する',
      (_label, patch) => {
        // Arrange
        const recipe = makeRecipe(patch);

        // Act
        const result = redactionRecipeEngine.validateRecipe(recipe, 3);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );
  });
});
