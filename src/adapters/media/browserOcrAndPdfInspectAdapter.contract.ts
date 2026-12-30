/**
 * IF契約 B-09: BrowserOcrAndPdfInspectAdapter (Rev.2)
 * 参照IF定義書: docs/interfaces/B09-browser-ocr-pdf-inspect-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-media)
 */
import type { PaperSizeSpec, Result } from '../../domain/common/contracts';
import type {
  ArrowOverlay,
  HighlightBox,
  NonDestructiveRecipe,
  RedactionBox,
  TextAnnotationOverlay,
} from '../../domain/evidence/redactionRecipeEngine.contract';

export interface PdfInspectionResult {
  readonly isPasswordProtected: boolean;
  readonly pageCount: number;
  readonly hasEmbeddedTextLayer: boolean;
}

export interface OcrExtractedBlock {
  readonly pageNumber: number;
  readonly text: string;
  readonly confidence: number;
  readonly lowConfidence: boolean;
}

export interface LocalOcrRunnerPort {
  recognize(
    sourceBytes: Uint8Array,
    mimeType: string,
    onProgress?: (percent: number) => void,
  ): Promise<readonly OcrExtractedBlock[]>;
}

export interface RasterizedPngResult {
  readonly pngBytes: Uint8Array;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface EvidencePageLayoutRasterizeInput {
  readonly sourceBytes: Uint8Array;
  readonly mimeType: string;
  readonly pageNumber: number;
  readonly redactions: readonly RedactionBox[];
  readonly highlights: readonly HighlightBox[];
  readonly arrows?: readonly ArrowOverlay[];
  readonly annotations?: readonly TextAnnotationOverlay[];
  readonly exhibitStampLabel?: string;
  readonly dpi?: number;
  readonly paperSize?: PaperSizeSpec;
  readonly layoutMode?: NonDestructiveRecipe['layoutMode'];
}

export interface PageRasterizerPort {
  rasterizeToPng(input: {
    readonly sourceBytes: Uint8Array;
    readonly mimeType: string;
    readonly pageNumber: number;
    readonly redactions: readonly RedactionBox[];
    readonly highlights: readonly HighlightBox[];
    readonly arrows?: readonly ArrowOverlay[];
    readonly annotations?: readonly TextAnnotationOverlay[];
    readonly exhibitStampLabel?: string;
    readonly dpi: number;
    readonly paperSize?: PaperSizeSpec;
  }): Promise<RasterizedPngResult>;
  rasterizeWithLayoutToPages?(input: {
    readonly sourceBytes: Uint8Array;
    readonly mimeType: string;
    readonly pageNumber: number;
    readonly redactions: readonly RedactionBox[];
    readonly highlights: readonly HighlightBox[];
    readonly arrows?: readonly ArrowOverlay[];
    readonly annotations?: readonly TextAnnotationOverlay[];
    readonly exhibitStampLabel?: string;
    readonly dpi: number;
    readonly paperSize: PaperSizeSpec;
    readonly layoutMode: NonDestructiveRecipe['layoutMode'];
  }): Promise<readonly RasterizedPngResult[]>;
}

export interface TextSheetRasterizeInput {
  readonly heading: string;
  readonly subHeading?: string;
  readonly lines: readonly string[];
  readonly dpi?: number;
  readonly maxLinesPerPage?: number;
}

export interface TextSheetRasterizerPort {
  rasterizeTextSheetToPng(input: {
    readonly heading: string;
    readonly subHeading?: string;
    readonly lines: readonly string[];
    readonly dpi: number;
  }): Promise<RasterizedPngResult>;
  rasterizeTextSheetToPages?(input: {
    readonly heading: string;
    readonly subHeading?: string;
    readonly lines: readonly string[];
    readonly dpi: number;
    readonly maxLinesPerPage: number;
  }): Promise<readonly RasterizedPngResult[]>;
}

export interface SvgRasterizeInput {
  readonly svgMarkup: string;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly backgroundHex?: string;
}

export interface SvgRasterizerPort {
  rasterizeSvgToPng(input: {
    readonly svgMarkup: string;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly backgroundHex: string;
  }): Promise<RasterizedPngResult>;
}

export interface PdfPageRenderInput {
  readonly pdfBytes: Uint8Array;
  readonly pageNumber: number;
  readonly dpi?: number;
}

export type StitchableImageMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

export interface StitchImageItemInput {
  readonly sourceBytes: Uint8Array;
  readonly mimeType: StitchableImageMimeType;
  readonly redactions: readonly RedactionBox[];
  readonly highlights: readonly HighlightBox[];
  readonly arrows?: readonly ArrowOverlay[];
  readonly annotations?: readonly TextAnnotationOverlay[];
}

export interface StitchImagesLayoutInput {
  readonly items: readonly StitchImageItemInput[];
  readonly warningHeaderText: string;
  readonly exhibitStampLabel?: string;
  readonly paperSize?: 'A4' | 'A3';
  readonly dpi?: number;
}

export interface PdfPageRendererPort {
  renderPageToPng(input: {
    readonly pdfBytes: Uint8Array;
    readonly pageNumber: number;
    readonly dpi: number;
  }): Promise<RasterizedPngResult>;
}

export interface PdfTextExtractorPort {
  extractPagesText(
    pdfBytes: Uint8Array,
  ): Promise<readonly { readonly pageNumber: number; readonly text: string }[]>;
}

export interface LocalImageOcrPort {
  recognizeImage(
    imageBytes: Uint8Array,
    mimeType: string,
    onProgress?: (percent: number) => void,
  ): Promise<{ readonly text: string; readonly confidence: number }>;
}

export interface ImageStitcherPort {
  stitchImagesToPages(input: {
    readonly items: readonly StitchImageItemInput[];
    readonly warningHeaderText: string;
    readonly exhibitStampLabel?: string;
    readonly paperSize: 'A4' | 'A3';
    readonly dpi: number;
  }): Promise<readonly RasterizedPngResult[]>;
}

export interface BrowserOcrAndPdfInspectAdapterDeps {
  readonly ocrRunner?: LocalOcrRunnerPort;
  readonly pdfPageRenderer?: PdfPageRendererPort;
  readonly pdfTextExtractor?: PdfTextExtractorPort;
  readonly localImageOcr?: LocalImageOcrPort;
  readonly rasterizer?: PageRasterizerPort;
  readonly imageStitcher?: ImageStitcherPort;
  readonly textSheetRasterizer?: TextSheetRasterizerPort;
  readonly svgRasterizer?: SvgRasterizerPort;
}

export interface BrowserOcrAndPdfInspectAdapter {
  inspectPdf(pdfBytes: Uint8Array): Promise<Result<PdfInspectionResult>>;
  extractOcrText(
    sourceBytes: Uint8Array,
    mimeType: string,
    onProgress?: (percent: number) => void,
  ): Promise<Result<readonly OcrExtractedBlock[]>>;
  renderPdfPagePreview(input: PdfPageRenderInput): Promise<Result<RasterizedPngResult>>;
  rasterizePageWithRedactions(input: {
    readonly sourceBytes: Uint8Array;
    readonly mimeType: string;
    readonly pageNumber: number;
    readonly redactions: readonly RedactionBox[];
    readonly highlights: readonly HighlightBox[];
    readonly arrows?: readonly ArrowOverlay[];
    readonly annotations?: readonly TextAnnotationOverlay[];
    readonly exhibitStampLabel?: string;
    readonly dpi?: number;
    readonly paperSize?: PaperSizeSpec;
  }): Promise<Result<RasterizedPngResult>>;
  rasterizePageWithLayout(
    input: EvidencePageLayoutRasterizeInput,
  ): Promise<Result<readonly RasterizedPngResult[]>>;
  stitchImagesWithLayout(
    input: StitchImagesLayoutInput,
  ): Promise<Result<readonly RasterizedPngResult[]>>;
  rasterizeTextSheetToPng(input: TextSheetRasterizeInput): Promise<Result<RasterizedPngResult>>;
  rasterizeTextSheetToPages(
    input: TextSheetRasterizeInput,
  ): Promise<Result<readonly RasterizedPngResult[]>>;
  rasterizeSvgToPng(input: SvgRasterizeInput): Promise<Result<RasterizedPngResult>>;
}
