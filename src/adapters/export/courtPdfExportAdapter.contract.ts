/**
 * IF契約 B-10: CourtPdfExportAdapter (Rev.2)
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

/** 画面表示・本番オフライン PDF 出力・Vitest 自動テストで 3 者統一する日本語フォントファミリー名（REQ-191） */
export const BIZ_UDP_GOTHIC_FONT_FAMILY = 'BIZ UDPGothic' as const;

/** 本番オフライン PDF 出力および CSS @font-face フォールバックが参照する同梱フォント公開 URL（REQ-191） */
export const BIZ_UDP_GOTHIC_PUBLIC_FONT_URL = '/fonts/BIZUDPGothic-Regular.ttf' as const;

/** Vitest 自動テストが本番と完全同一のフォント資産を読み込むためのリポジトリ相対パス（REQ-191） */
export const BIZ_UDP_GOTHIC_REPO_RELATIVE_PATH = 'public/fonts/BIZUDPGothic-Regular.ttf' as const;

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

/**
 * ブラウザ同梱日本語フォント（既定: BIZ_UDP_GOTHIC_PUBLIC_FONT_URL）を読み込むプロバイダ生成ファクトリ契約。
 * 外部 CDN 通信防止のため、先頭 '/' の同一オリジン相対パス（'//' 除く）以外は fetch せず null を返す。
 */
export type BrowserJapaneseFontProviderFactory = (fontUrl?: string) => PdfUnicodeFontPort;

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
