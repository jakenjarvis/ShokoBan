/**
 * 実装 D-08: RedactionRecipeEngine
 * 参照IF定義書: docs/interfaces/D08-redaction-recipe-engine.md
 * 所属抽象層: pure-logic-boundary (domain-evidence)
 */
import type { EvidenceRedactionSummaryItem, Result } from '../common/contracts';
import type {
  ArrowOverlay,
  NonDestructiveRecipe,
  NormalizedRect,
  PageProcessingPlan,
  RedactionRecipeEngine,
  TextAnnotationOverlay,
} from './redactionRecipeEngine.contract';

const VALID_LAYOUT_MODES = new Set<NonDestructiveRecipe['layoutMode']>([
  'original',
  'a4-sequential-recommended',
  'a4-split',
  'a3-merge',
  'combined-reference-with-warning',
]);

const BOUND_EPSILON = 1e-9;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const MAX_ANNOTATION_LENGTH = 200;

function isUnitCoord(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1 + BOUND_EPSILON;
}

function isValidOptionalColor(colorHex: string | undefined): boolean {
  if (colorHex === undefined) {
    return true;
  }
  return typeof colorHex === 'string' && HEX_COLOR_PATTERN.test(colorHex);
}

function isValidRect(rect: NormalizedRect, totalPages: number): boolean {
  if (!Number.isInteger(rect.pageNumber) || rect.pageNumber < 1 || rect.pageNumber > totalPages) {
    return false;
  }
  if (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height)
  ) {
    return false;
  }
  if (rect.x < 0 || rect.y < 0 || rect.width <= 0 || rect.height <= 0) {
    return false;
  }
  if (rect.x + rect.width > 1 + BOUND_EPSILON || rect.y + rect.height > 1 + BOUND_EPSILON) {
    return false;
  }
  return true;
}

function isValidArrow(arrow: ArrowOverlay, totalPages: number): boolean {
  if (typeof arrow.id !== 'string' || arrow.id.trim().length === 0) {
    return false;
  }
  if (
    !Number.isInteger(arrow.pageNumber) ||
    arrow.pageNumber < 1 ||
    arrow.pageNumber > totalPages
  ) {
    return false;
  }
  if (
    !isUnitCoord(arrow.x1) ||
    !isUnitCoord(arrow.y1) ||
    !isUnitCoord(arrow.x2) ||
    !isUnitCoord(arrow.y2)
  ) {
    return false;
  }
  const dx = arrow.x2 - arrow.x1;
  const dy = arrow.y2 - arrow.y1;
  if (Math.hypot(dx, dy) <= BOUND_EPSILON) {
    return false;
  }
  if (!isValidOptionalColor(arrow.colorHex)) {
    return false;
  }
  return true;
}

function isValidAnnotation(annotation: TextAnnotationOverlay, totalPages: number): boolean {
  if (typeof annotation.id !== 'string' || annotation.id.trim().length === 0) {
    return false;
  }
  if (
    !Number.isInteger(annotation.pageNumber) ||
    annotation.pageNumber < 1 ||
    annotation.pageNumber > totalPages
  ) {
    return false;
  }
  if (!isUnitCoord(annotation.x) || !isUnitCoord(annotation.y)) {
    return false;
  }
  if (typeof annotation.text !== 'string') {
    return false;
  }
  const trimmedText = annotation.text.trim();
  if (trimmedText.length === 0 || trimmedText.length > MAX_ANNOTATION_LENGTH) {
    return false;
  }
  if (!isValidOptionalColor(annotation.colorHex)) {
    return false;
  }
  return true;
}

function areValidBasisLawIds(basisLawIds: readonly string[] | undefined): boolean {
  if (basisLawIds === undefined) {
    return true;
  }
  if (!Array.isArray(basisLawIds)) {
    return false;
  }
  return basisLawIds.every((lawId) => typeof lawId === 'string' && lawId.trim().length > 0);
}

export const redactionRecipeEngine: RedactionRecipeEngine = {
  validateRecipe(recipe: NonDestructiveRecipe, totalPages: number): Result<NonDestructiveRecipe> {
    if (!Number.isInteger(totalPages) || totalPages < 1) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '総ページ数は1以上の整数である必要があります。' },
      };
    }
    if (!recipe || !VALID_LAYOUT_MODES.has(recipe.layoutMode)) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '加工レシピのレイアウトモードが不正です。' },
      };
    }

    for (const redaction of recipe.redactions) {
      if (!isValidRect(redaction, totalPages)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '黒塗り矩形の座標またはページ番号が範囲外です。',
          },
        };
      }
      if (typeof redaction.reason !== 'string' || redaction.reason.trim().length === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '黒塗り箇所には加工理由の記載が必須です。',
          },
        };
      }
      if (!areValidBasisLawIds(redaction.basisLawIds)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '黒塗り根拠法令ID（basisLawIds）に空文字または不正な値が含まれています。',
          },
        };
      }
    }

    for (const highlight of recipe.highlights) {
      if (!isValidRect(highlight, totalPages)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '赤枠強調矩形の座標またはページ番号が範囲外です。',
          },
        };
      }
    }

    if (recipe.arrows !== undefined) {
      if (!Array.isArray(recipe.arrows)) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '矢印注記リストが不正です。' },
        };
      }
      for (const arrow of recipe.arrows) {
        if (!isValidArrow(arrow, totalPages)) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: '矢印注記の座標・長さ・色コードまたはページ番号が不正です。',
            },
          };
        }
      }
    }

    if (recipe.annotations !== undefined) {
      if (!Array.isArray(recipe.annotations)) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'テキスト注釈リストが不正です。' },
        };
      }
      for (const annotation of recipe.annotations) {
        if (!isValidAnnotation(annotation, totalPages)) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message:
                'テキスト注釈の座標・本文（1〜200文字）・色コードまたはページ番号が不正です。',
            },
          };
        }
      }
    }

    return { ok: true, value: recipe };
  },

  planPageProcessingModes(
    recipe: NonDestructiveRecipe,
    totalPages: number,
  ): Result<readonly PageProcessingPlan[]> {
    const validated = this.validateRecipe(recipe, totalPages);
    if (!validated.ok) {
      return validated;
    }

    const arrows = recipe.arrows ?? [];
    const annotations = recipe.annotations ?? [];
    const plans: PageProcessingPlan[] = [];
    for (let page = 1; page <= totalPages; page++) {
      const redactionCount = recipe.redactions.filter((r) => r.pageNumber === page).length;
      const highlightCount = recipe.highlights.filter((h) => h.pageNumber === page).length;
      const arrowCount = arrows.filter((a) => a.pageNumber === page).length;
      const annotationCount = annotations.filter((n) => n.pageNumber === page).length;
      plans.push({
        pageNumber: page,
        mode:
          redactionCount >= 1
            ? 'rasterize-burn-in-no-text-layer'
            : 'preserve-with-transparent-ocr-layer',
        redactionCount,
        highlightCount,
        arrowCount,
        annotationCount,
      });
    }

    return { ok: true, value: plans };
  },

  summarizeForEvidenceDescription(recipe: NonDestructiveRecipe) {
    if (!recipe || !VALID_LAYOUT_MODES.has(recipe.layoutMode)) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '加工レシピが不正です。' },
      };
    }

    const redactionDetails: EvidenceRedactionSummaryItem[] = [];
    for (const redaction of recipe.redactions) {
      if (typeof redaction.reason !== 'string' || redaction.reason.trim().length === 0) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '黒塗り理由が未入力です。' },
        };
      }
      if (!areValidBasisLawIds(redaction.basisLawIds)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '黒塗り根拠法令ID（basisLawIds）に空文字または不正な値が含まれています。',
          },
        };
      }
      redactionDetails.push({
        pageNumber: redaction.pageNumber,
        reason: redaction.reason.trim(),
        basisLawIds: (redaction.basisLawIds ?? []).map((lawId) => lawId.trim()),
      });
    }

    const arrows = recipe.arrows ?? [];
    const annotations = recipe.annotations ?? [];
    for (const annotation of annotations) {
      if (
        typeof annotation.text !== 'string' ||
        annotation.text.trim().length === 0 ||
        annotation.text.trim().length > MAX_ANNOTATION_LENGTH
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'テキスト注釈本文は1〜200文字の非空文字列である必要があります。',
          },
        };
      }
    }

    const parts: string[] = [];
    if (recipe.redactions.length > 0) {
      const uniqueReasons = [...new Set(recipe.redactions.map((r) => r.reason.trim()))];
      parts.push(
        `黒塗り${recipe.redactions.length}箇所（理由: ${uniqueReasons.join('、')}／対象ページは画像焼き込みにより下層テキスト層を物理除去）`,
      );
    }
    if (recipe.highlights.length > 0) {
      parts.push(`赤枠強調${recipe.highlights.length}箇所`);
    }
    if (arrows.length > 0) {
      parts.push(`矢印注記${arrows.length}箇所`);
    }
    if (annotations.length > 0) {
      parts.push(`テキスト注釈${annotations.length}箇所`);
    }
    if (recipe.stripExifOnExport) {
      parts.push('出力時EXIFメタデータ除去');
    }

    const warnings: string[] = [];
    if (recipe.layoutMode === 'combined-reference-with-warning') {
      parts.push('複数スクリーンショット参考結合レイアウト（別記）');
      warnings.push(
        '標準提出は無加工A4連続配置を推奨します。参考結合レイアウトを使用する場合は証拠説明書へ加工理由を明記してください。',
      );
    }

    return {
      ok: true,
      value: {
        summaryText: parts.length > 0 ? parts.join('／') : '原本無加工（そのまま出力）',
        warnings,
        redactionDetails,
      },
    };
  },
};
