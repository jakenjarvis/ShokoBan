/**
 * IF契約 B-10: CourtPdfExportAdapter
 * 参照IF定義書: docs/interfaces/B10-court-pdf-export-adapter.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import type {
  CopyKind,
  EvidenceDescriptionRow,
  OutputPosition,
  PaperSizeSpec,
  Result,
} from '../../domain/common/contracts';
import type { TextSheetRasterizerPort } from '../media/browserOcrAndPdfInspectAdapter.contract';

export type PdfExhibitPageInput =
  | {
      readonly pageNumber: number;
      readonly processingMode: 'rasterize-burn-in-no-text-layer';
      readonly rasterizedPngBytes: Uint8Array;
      readonly paperSize?: PaperSizeSpec;
    }
  | {
      readonly pageNumber: number;
      readonly processingMode: 'preserve-with-transparent-ocr-layer';
      readonly originalPageImageOrPdfBytes: Uint8Array;
      readonly sourceMimeType?: 'image/png' | 'image/jpeg' | 'application/pdf';
      readonly sourcePdfPageIndex?: number;
      readonly paperSize?: PaperSizeSpec;
      readonly transparentOcrText?: string;
    };

export interface PdfUnicodeFontPort {
  loadJapaneseFontBytes(): Promise<Uint8Array | null>;
}

export interface CourtPdfExportAdapterDeps {
  readonly unicodeFontProvider?: PdfUnicodeFontPort;
  readonly textSheetRasterizer?: TextSheetRasterizerPort;
}

export interface CourtSubmissionPdfInput {
  readonly caseTitle: string;
  readonly position: OutputPosition;
  readonly courtName: string;
  readonly stampFeeYen: number;
  readonly postageHintYen: number;
  readonly postageBreakdownNote?: string;
  readonly originalChecklistItems?: readonly string[];
  readonly evidenceDescriptionRows: readonly EvidenceDescriptionRow[];
  readonly exhibitPages: readonly {
    readonly exhibitLabel: string;
    readonly pages: readonly PdfExhibitPageInput[];
  }[];
  readonly copyKind: CopyKind;
}

export interface MintsExhibitPdfInput {
  readonly exhibitLabel: string;
  readonly pages: readonly PdfExhibitPageInput[];
  readonly paperSize: 'A4' | 'A3';
}

export interface ChartPdfInput {
  readonly title: string;
  readonly subtitle: string;
  readonly svgOrPngBytes: Uint8Array;
  readonly relationSummaryLines: readonly string[];
}

export interface PaymentStatementPdfInput {
  readonly title: string;
  readonly subtitle: string;
  readonly summaryLines: readonly string[];
  readonly tableLines: readonly string[];
  readonly disclaimerNote?: string;
}

export interface CourtPdfExportAdapter {
  generateSubmissionPdf(input: CourtSubmissionPdfInput): Promise<Result<Uint8Array>>;
  generateMintsExhibitPdf(input: MintsExhibitPdfInput): Promise<Result<Uint8Array>>;
  generateChartPdf(input: ChartPdfInput): Promise<Result<Uint8Array>>;
  generatePaymentStatementPdf(input: PaymentStatementPdfInput): Promise<Result<Uint8Array>>;
}
