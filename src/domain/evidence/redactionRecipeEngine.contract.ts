/**
 * IF契約 D-08: RedactionRecipeEngine (Rev.2)
 * 参照IF定義書: docs/interfaces/D08-redaction-recipe-engine.md
 * 所属抽象層: pure-logic-boundary (domain-evidence)
 */
import type { EvidenceRedactionSummaryItem, PageProcessingMode, Result } from '../common/contracts';

export interface NormalizedRect {
  readonly pageNumber: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface RedactionBox extends NormalizedRect {
  readonly id: string;
  readonly reason: string;
  readonly basisLawIds?: readonly string[];
}

export interface HighlightBox extends NormalizedRect {
  readonly id: string;
  readonly label?: string;
}

export interface ArrowOverlay {
  readonly id: string;
  readonly pageNumber: number;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly colorHex?: string;
  readonly label?: string;
}

export interface TextAnnotationOverlay {
  readonly id: string;
  readonly pageNumber: number;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly colorHex?: string;
}

export interface NonDestructiveRecipe {
  readonly redactions: readonly RedactionBox[];
  readonly highlights: readonly HighlightBox[];
  readonly arrows?: readonly ArrowOverlay[];
  readonly annotations?: readonly TextAnnotationOverlay[];
  readonly stripExifOnExport: boolean;
  readonly layoutMode:
    | 'original'
    | 'a4-sequential-recommended'
    | 'a4-split'
    | 'a3-merge'
    | 'combined-reference-with-warning';
}

export interface PageProcessingPlan {
  readonly pageNumber: number;
  readonly mode: PageProcessingMode;
  readonly redactionCount: number;
  readonly highlightCount: number;
  readonly arrowCount?: number;
  readonly annotationCount?: number;
}

export interface RedactionRecipeEngine {
  validateRecipe(recipe: NonDestructiveRecipe, totalPages: number): Result<NonDestructiveRecipe>;
  planPageProcessingModes(
    recipe: NonDestructiveRecipe,
    totalPages: number,
  ): Result<readonly PageProcessingPlan[]>;
  summarizeForEvidenceDescription(recipe: NonDestructiveRecipe): Result<{
    readonly summaryText: string;
    readonly warnings: readonly string[];
    readonly redactionDetails: readonly EvidenceRedactionSummaryItem[];
  }>;
}
